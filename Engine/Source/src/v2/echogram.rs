//! Finite-window, phase-randomized band-energy diagnostic.
//! For each source use one time origin at direct arrival. Specular paths
//! through order k are discrete events. Only their disjoint residual is
//! integrated by stochastic ray transport, with no invented phase.
use super::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    pub rays: usize,
    pub order: usize,
    pub image_order: usize,
    pub radius_m: f64,
    pub duration_ms: usize,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub scene: Scene,
    pub config: Config,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    pub config: Config,
    pub c50_db: f64,
    pub c80_db: f64,
    pub scale_db: f64,
    pub max_change_db: f64,
}
fn clarity(early: f64, total: f64) -> Option<f64> {
    if early <= 0. || total <= early {
        return None;
    }
    numeric::db(early / (total - early))
}
fn one(
    s: &Scene,
    g: &Config,
    n: usize,
    c: &Context,
    full: bool,
) -> Result<(Vec<Value>, Vec<Option<f64>>, bool)> {
    if g.order < g.image_order
        || g.image_order > 8
        || !(150..=3000).contains(&g.duration_ms)
        || !s.room.shell.is_empty()
        || s.room.walls.is_none()
        || !s.room.partitions.is_empty()
        || !s.room.screens.is_empty()
        || s.sources.len() != 1
    {
        return Err("unsupported: single-source closed box, no internal obstacles, 150..3000 ms and image order <= min(8,order)".into());
    }
    let m = solver::Model::new(
        s,
        solver::Settings {
            method: solver::Method::Geometric,
            order: Some(g.image_order),
            ..Default::default()
        },
        c,
    )?;
    let a = &s.sources[0];
    if a.profile.is_some() || a.delay_s != 0. || a.shared() > 0. || !a.dsp.is_empty() {
        return Err("unsupported: energy response requires one independent omni source without delay or filters".into());
    }
    let speed = m.w.air.speed_m_s;
    let direct = s
        .receivers
        .iter()
        .map(|r| numeric::dist(a.pos_m, r.pos_m) / speed)
        .collect::<Vec<_>>();
    let duration =
        (g.duration_ms as f64 * 0.001 + direct.iter().copied().fold(0., f64::max) + 0.002).min(30.);
    if direct
        .iter()
        .any(|t| *t + g.duration_ms as f64 * 0.001 > duration)
    {
        return Err("unsupported: travel time exceeds analysis horizon".into());
    }
    let cells = [
        s.hz.len(),
        s.receivers.len(),
        (duration * 1000.).ceil() as usize,
    ]
    .into_iter()
    .fold(1usize, usize::saturating_mul);
    if cells > 800000 {
        return Err("budget: split time record by receivers or bands".into());
    }
    c.memory(cells * 220)?;
    let y = rays::calculate(
        rays::RayQuery {
            scene: s.clone(),
            sampling: rays::Sampling::Fibonacci,
            rays: Some(n),
            order: g.order,
            radius_m: g.radius_m,
            bin_s: 0.001,
            duration_s: duration,
            skip_specular_through: Some(g.image_order),
        },
        c,
    )?;
    let mut rows = vec![];
    let mut values = vec![];
    let mut qualified = true;
    for (ri, r) in s.receivers.iter().enumerate() {
        let paths = m.trace(a, r, c)?;
        if paths.edge_excluded > 0 {
            qualified = false;
            c.problem("ambiguous edge path excluded from echogram")
        }
        for (bi, &hz) in s.hz.iter().enumerate() {
            c.work((paths.paths.len() + g.duration_ms) as u64)?;
            let strength = a.strength(
                hz,
                m.w.air,
                1.,
                None,
                a.spectrum_db.as_ref().map_or(0., |v| v[bi]),
                s.sample_rate_hz,
            )?;
            let mut bins = vec![0.; g.duration_ms];
            for p in &paths.paths {
                let j = ((p.distance_m / speed - direct[ri]) * 1000. + 1e-9)
                    .floor()
                    .max(0.) as usize;
                if let Some(v) = bins.get_mut(j) {
                    *v += (strength * p.response(&m.w, hz)?).norm_sqr()
                }
            }
            let band = &y["bands"][bi];
            let ledger = &band["power_ledger"];
            let number = |key: &str| ledger[key].as_f64().ok_or("numeric: invalid ledger");
            let emitted = number("launched_w")?;
            if emitted <= 0. {
                return Err("numeric: zero launched power".into());
            }
            let lost = (number("order_limited_w")? + number("time_limited_w")?) / emitted;
            if lost > 0.05 {
                qualified = false;
                c.warn("ray cutoff exceeds 5% of power")
            }
            let hist = band["receivers"][ri]["by_arrival_pa2"]
                .as_array()
                .ok_or("invalid ray histogram")?;
            let mut tail = 0.;
            for (j, e) in hist.iter().enumerate() {
                let v = e.as_f64().ok_or("numeric: nonfinite bin")?;
                let t = j as f64 - direct[ri] * 1000.;
                let k = t.floor();
                let frac = t - k;
                for (b, w) in [(k, 1. - frac), (k + 1., frac)] {
                    if let Some(dst) = bins.get_mut(b.max(0.) as usize) {
                        *dst += w * v;
                        tail += w * v
                    }
                }
            }
            let total = bins.iter().sum::<f64>();
            if total <= 0. || !total.is_finite() {
                return Err("numeric: invalid echogram".into());
            }
            let early = |ms: usize| bins[..ms].iter().sum::<f64>();
            let (e50, e80) = (early(50), early(80));
            let (c50, c80) = (clarity(e50, total), clarity(e80, total));
            if c50.is_none() || c80.is_none() {
                qualified = false;
                c.warn("insufficient late arrivals for clarity")
            }
            let mut row = json!({"receiver":r.id,"hz":hz,"direct_s":direct[ri],"c50_db":c50,"c80_db":c80,"d50":e50/total,"total_pa2":total,"ray_pa2":tail,"early_50_pa2":e50,"early_80_pa2":e80,"cutoff_power_fraction":lost});
            if full {
                row["bins_pa2"] = Value::Array(bins.into_iter().map(Value::from).collect())
            }
            rows.push(row);
            values.extend([c50, c80]);
        }
    }
    c.used("incoherent-arrival-energy@1");
    c.limit("Experimental finite-window band energy. Random phase between paths, spherical receiver spread radius/c plus 1 ms binning. No coherent addition or bandpass IR. A convergence check does not qualify physical accuracy.");
    Ok((rows, values, qualified))
}
pub fn compute(q: Query, c: &Context) -> Result<Value> {
    numeric::count(q.config.rays, 32, 2000000, "rays")?;
    let (_, lo, ok1) = one(&q.scene, &q.config, q.config.rays / 2, c, false)?;
    let (rows, hi, ok2) = one(&q.scene, &q.config, q.config.rays, c, true)?;
    let err = lo
        .iter()
        .zip(&hi)
        .map(|(a, b)| Some((a.as_ref()? - b.as_ref()?).abs()))
        .collect::<Option<Vec<_>>>()
        .map(|v| v.into_iter().fold(0., f64::max));
    c.numerical(json!({"max_clarity_change_db":err,"ray_counts":[q.config.rays/2,q.config.rays]}));
    if !ok1 || !ok2 || err.is_none() {
        c.problem("unqualified energy estimates; disabled for optimization")
    }
    Ok(json!({"bin_ms":1,"rows":rows,"max_change_db":err,"complete_windows":ok1&&ok2}))
}
pub fn cost(s: &Scene, t: &Target, c: &Context) -> Result<(f64, Value)> {
    numeric::scalar(t.scale_db, 0.001, 120., "clarity scale")?;
    numeric::scalar(t.max_change_db, 0.001, 3., "convergence tolerance")?;
    let mut result = compute(
        Query {
            scene: s.clone(),
            config: t.config.clone(),
        },
        c,
    )?;
    if result["complete_windows"] != true
        || result["max_change_db"]
            .as_f64()
            .is_none_or(|e| e > t.max_change_db)
    {
        return Err("nonconvergence: clarity precision requirement not met".into());
    }
    let rows = result["rows"].as_array_mut().ok_or("missing rows")?;
    let mut loss = 0.;
    for r in rows.iter_mut() {
        r.as_object_mut()
            .ok_or("missing result")?
            .remove("bins_pa2");
        for (k, x) in [("c50_db", t.c50_db), ("c80_db", t.c80_db)] {
            loss += ((r[k].as_f64().ok_or("missing clarity")? - x) / t.scale_db).powi(2);
        }
    }
    Ok((loss / (2 * rows.len()) as f64, result))
}
