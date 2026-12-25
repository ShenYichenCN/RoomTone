use super::*;
use serde::Deserialize;
use serde_json::{Value, json};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Variant {
    walls: Option<[String; 6]>,
    gains_db: Option<Vec<f64>>,
    delays_s: Option<Vec<f64>>,
    positions_m: Option<Vec<Point>>,
    poses: Option<Vec<device::Pose>>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Search {
    clarity: Option<echogram::Target>,
    baseline: solver::Solve,
    variants: Vec<Variant>,
    target_z_db: f64,
    target_rt_s: Vec<f64>,
    level_scale_db: f64,
    spread_scale_db: f64,
    rt_scale_s: f64,
    max_gain_db: f64,
}
pub fn search(q: Search, c: &Context) -> Result<Value> {
    numeric::count(q.variants.len(), 1, 256, "variants")?;
    for v in [q.level_scale_db, q.spread_scale_db, q.rt_scale_s] {
        numeric::scalar(v, 1e-6, 1000., "objective scale")?
    }
    let base = &q.baseline.scene;
    if q.target_rt_s.len() != base.hz.len()
        || q.target_rt_s.iter().any(|v| *v <= 0.)
        || base.room.walls.is_none()
        || !base.room.screens.is_empty()
    {
        return Err(
            "require positive RT targets for every band and a closed box without screens".into(),
        );
    }
    let mut rows = vec![];
    let mut best = (0, f64::INFINITY);
    let mut start = 0.;
    let mean = |x: &[f64]| x.iter().sum::<f64>() / x.len() as f64;
    for (i, v) in std::iter::once(None)
        .chain(q.variants.iter().map(Some))
        .enumerate()
    {
        c.check()?;
        let mut s = base.clone();
        if let Some(v) = v {
            if let Some(w) = &v.walls {
                s.room.walls = Some(w.clone())
            }
            macro_rules! change {
                ($key:ident,$field:ident) => {
                    if let Some(values) = &v.$key {
                        if values.len() != s.sources.len() {
                            return Err("incomplete source array".into());
                        }
                        for (a, b) in s.sources.iter_mut().zip(values) {
                            a.$field = b.clone()
                        }
                    }
                };
            }
            change!(gains_db, gain_db);
            change!(delays_s, delay_s);
            change!(positions_m, pos_m);
            change!(poses, pose);
        }
        if s.sources.iter().any(|a| a.gain_db > q.max_gain_db) {
            return Err(format!("gain limit exceeded at {i}"));
        }
        let model = solver::Model::new(&s, q.baseline.settings.clone(), c)?;
        let rt = statistics::decay(&model.w, c)?
            .iter()
            .map(|x| x.eyring_s.ok_or("Eyring unavailable".to_string()))
            .collect::<Result<Vec<_>>>()?;
        let mut levels = vec![];
        for r in &s.receivers {
            levels.push(
                model
                    .at(r, c)?
                    .distinct_tone_z_db
                    .ok_or("silent receiver")?,
            )
        }
        let avg = mean(&levels);
        let spread = mean(&levels.iter().map(|x| (x - avg).powi(2)).collect::<Vec<_>>()).sqrt();
        let rms = mean(
            &rt.iter()
                .zip(&q.target_rt_s)
                .map(|(a, b)| (a - b).powi(2))
                .collect::<Vec<_>>(),
        )
        .sqrt();
        let score = ((avg - q.target_z_db) / q.level_scale_db).powi(2)
            + (spread / q.spread_scale_db).powi(2)
            + (rms / q.rt_scale_s).powi(2);
        let (loss, clarity) = if let Some(t) = &q.clarity {
            echogram::cost(&s, t, c)?
        } else {
            (0., Value::Null)
        };
        let score = score + loss;
        if !score.is_finite() {
            return Err("numeric: invalid score".into());
        }
        if i == 0 {
            start = score
        }
        if score < best.1 {
            best = (i, score)
        }
        rows.push(json!({"index":i,"score":score,"clarity":clarity,"clarity_loss":loss,"z_db":levels,"mean_db":avg,"sd_db":spread,"eyring_s":rt,"rt_rms_s":rms,"scene_sha256":numeric::hash(&s)?}));
    }
    c.used("finite joint room and array search");
    c.limit(
        "Diffuse Eyring target and discrete tone SPL scored separately. Candidate optimum only.",
    );
    Ok(json!({"best_index":best.0,"improvement":start-best.1,"rows":rows}))
}
