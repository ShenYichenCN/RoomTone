//! Uncertainty components have different units, provenance and estimands.
//! Do not quadratically combine an observed truncation difference with a standard deviation.
use super::{numeric::*, *};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeSet;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Observation {
    receiver: String,
    hz: f64,
    observed_db: f64,
    meter_sd_db: f64,
    group: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Comparison {
    data: Vec<Observation>,
    evidence: material::Evidence,
    training_groups: Vec<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Budget {
    analysis: ensemble::Query,
    refined: Vec<solver::Settings>,
    holdout: Option<Comparison>,
}
pub fn budget(q: Budget, c: &Context) -> Result<Value> {
    let a = q.analysis;
    let s = &a.scene;
    let n = s.receivers.len().saturating_mul(s.hz.len());
    count(n, 1, 65536, "receiver bands")?;
    count(a.models.len(), 1, 8, "models")?;
    if q.refined.len() != a.models.len() || n * q.refined.len() > 65536 {
        return Err("one refinement per model and at most 65536 bands across models".into());
    }
    let mut changes = vec![0f64; n];
    let mut deltas = vec![];
    for (m, high) in a.models.iter().zip(q.refined) {
        let mut low = m.settings.clone();
        let (Some(r), Some(p)) = (low.order, high.order) else {
            return Err("explicit reflection orders required".into());
        };
        low.order = Some(p);
        if p <= r
            || low.method != solver::Method::Geometric
            || !low.regions.is_empty()
            || val(low)? != val(&high)?
        {
            return Err("refine only geometric order, no change of physical model".into());
        }
        let levels = |settings| -> Result<Vec<f64>> {
            let model = solver::Model::new(s, settings, c)?;
            let mut y = vec![];
            for rx in &s.receivers {
                for band in model.at(rx, c)?.bands {
                    y.push(band.spl_z_db.ok_or("numeric: null nominal pressure")?);
                }
            }
            Ok(y)
        };
        let coarse = levels(m.settings.clone())?;
        let fine = levels(high)?;
        let diff: Vec<_> = fine.iter().zip(&coarse).map(|(y, x)| y - x).collect();
        for (j, d) in diff.iter().enumerate() {
            changes[j] += m.weight * d * d
        }
        deltas.push(diff);
    }
    let mut ids = vec![];
    for r in &s.receivers {
        for &hz in &s.hz {
            ids.push((r.id.clone(), hz))
        }
    }
    let mut output = ensemble::compute(a, c)?;
    let rows = output["rows"].as_array_mut().ok_or("invalid ensemble")?;
    for (j, row) in rows.iter_mut().enumerate() {
        row["receiver"] = json!(ids[j].0);
        row["hz"] = json!(ids[j].1);
        row["order_sensitivity_rms_db"] = json!(changes[j].sqrt());
        row["holdout_residual_db"] = Value::Null;
    }
    let mut validation = Value::Null;
    if let Some(obs) = q.holdout {
        obs.evidence.check("validation", c)?;
        count(obs.data.len(), 1, n, "holdout")?;
        let mut seen = BTreeSet::new();
        let mut groups = BTreeSet::new();
        let mut sum = 0.;
        let mut sum2 = 0.;
        let mut expected = 0.;
        for entry in &obs.data {
            identifier(&entry.group)?;
            if obs.training_groups.contains(&entry.group) {
                return Err("group used for training cannot enter holdout".into());
            }
            groups.insert(&entry.group);
            let i = ids
                .iter()
                .position(|(id, hz)| *id == entry.receiver && *hz == entry.hz)
                .ok_or("unmatched receiver or frequency")?;
            if !seen.insert(i) {
                return Err("repeated holdout receiver-band".into());
            }
            scalar(entry.observed_db, -500., 500., "level")?;
            scalar(entry.meter_sd_db, 0., 100., "meter standard deviation")?;
            let row = &mut rows[i];
            let d = row["mean_z_db"].as_f64().ok_or("missing mean")? - entry.observed_db;
            let sd = row["prediction_sd_db"]
                .as_f64()
                .ok_or("missing SD")?
                .hypot(entry.meter_sd_db);
            row["holdout_residual_db"] = json!(d);
            row["holdout_combined_sd_db"] = json!(sd);
            row["standardized_residual"] = if sd > 1e-12 {
                json!(d / sd)
            } else {
                Value::Null
            };
            sum += d;
            sum2 += d * d;
            expected += sd * sd;
        }
        let count = seen.len() as f64;
        let bias = sum / count;
        validation = json!({"evidence":obs.evidence,"groups":groups.len(),"rows":seen.len(),"bias_db":bias,"rmse_db":(sum2/count).sqrt(),"centered_rms_db":(sum2/count-bias*bias).max(0.).sqrt(),"expected_variance_db2":expected/count,"excess_mean_square_db2":(sum2-expected)/count});
        c.measurement(validation.clone());
    } else {
        c.problem("no held-out observations: physical discrepancy unknown")
    }
    output["holdout"] = validation;
    output["refined_minus_nominal_db"] = json!(deltas);
    c.used("paired-model-budget@1");
    c.limit("Order sensitivity is a nominal convergence indicator, not a variance. MC SE concerns the mean only. Holdout residual = predicted minus observed. Negative excess is possible. Group independence and declared provenance need external review; no tuning or bias subtraction.");
    Ok(output)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Convergence {
    wave: helmholtz::Problem,
    bem: bool,
}
pub fn convergence(mut q: Convergence, c: &Context) -> Result<Value> {
    let mut pressure = vec![];
    let mut steps = vec![];
    q.wave.include_solution = false;
    for level in 0..3 {
        let helmholtz::Domain::Box { divisions, .. } = &mut q.wave.domain else {
            return Err("unsupported: use nested structured box meshes".into());
        };
        if level > 0 {
            for d in divisions {
                *d *= 2
            }
        }
        let y = helmholtz::solve(q.wave.clone(), q.bem, c)?;
        let mut p = vec![];
        for b in y["bands"].as_array().ok_or("missing wave outputs")? {
            p.extend(parse::<Vec<C>>(&b["pressure_pa"])?)
        }
        pressure.push(p);
        steps.push(y);
    }
    let mut rows = vec![];
    for (i, &z) in pressure[2].iter().enumerate() {
        let d1 = pressure[1][i] - pressure[0][i];
        let d2 = z - pressure[1][i];
        let a = d1.norm();
        let b = d2.norm();
        let h = if b > 1e-14 && a > 1e-14 {
            Some((a / b).log2())
        } else {
            None
        };
        let cosine = if h.is_some() {
            Some((d1 * d2.conj()).re / (a * b))
        } else {
            None
        };
        let estimate = h
            .filter(|p| *p >= 0.25 && *p <= 4. && cosine.is_some_and(|x| x > 0.95))
            .map(|p| b / (p.exp2() - 1.));
        if estimate.is_none() {
            c.problem("mesh trend too weak, oscillatory or unresolved; no extrapolation")
        }
        rows.push(json!({"hz":q.wave.hz[i/q.wave.probes_m.len()],"probe":i%q.wave.probes_m.len(),"change_pa":[a,b],"observed_order":h,"direction_cosine":cosine,"estimated_remaining_pa":estimate}));
    }
    c.used("nested-mesh-helmholtz@1");
    c.limit("Complex-pressure differences at fixed probes and 2x refinement. Richardson estimate conditional on one asymptotic power law; three meshes do not establish a rigorous bound.");
    Ok(json!({"steps":steps,"rows":rows}))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Echo {
    scene: Scene,
    order: usize,
}
/// Scattered transfer at the source itself. The free-space Green term has no finite value here.
pub fn echo(q: Echo, c: &Context) -> Result<Value> {
    let w = geo::World::new(&q.scene, c)?;
    c.begin(q.scene.sources.len());
    let mut rows = vec![];
    c.memory(q.scene.sources.len() * q.scene.hz.len() * 480)?;
    for src in &q.scene.sources {
        let paths = paths::echo(&w, src.pos_m, q.order, c)?;
        let mut h = vec![ZERO; q.scene.hz.len()];
        let mut first = None;
        for ray in &paths.paths {
            c.work(q.scene.hz.len() as u64)?;
            if ray.reflections.is_empty() || ray.distance_m <= 0. {
                return Err("numeric: singular self path".into());
            }
            let t = ray.distance_m / w.air.speed_m_s;
            first = Some(first.map_or(t, |x: f64| x.min(t)));
            for (j, &f) in q.scene.hz.iter().enumerate() {
                h[j] += ray.response(&w, f)?
                    * solver::pattern(q.scene.profile(&src.profile), &src.pose, ray.departure, f);
            }
        }
        if h.iter().any(|x| !x.is_finite()) {
            return Err("numeric: invalid echo response".into());
        }
        if paths.edge_excluded > 0 {
            c.warn("simultaneous edge hits excluded")
        }
        rows.push(json!({"source":src.id,"position_m":src.pos_m,"reflections":paths.paths.len(),"first_geometric_s":first,"transfer_per_m":h,"magnitude_per_m":h.iter().map(|x|x.norm()).collect::<Vec<_>>(),"excluded_edges":paths.edge_excluded}));
        c.step(1)
    }
    c.used("coincident-scattered-field@1");
    c.limit("Point-source scattered field only, one source at a time. Omni observation at source, transmitter directivity, no source DSP, drive, direct Green term, diffraction or diffuse tail. First time is geometric even for an absorbing wall.");
    Ok(json!({"hz":q.scene.hz,"rows":rows}))
}
