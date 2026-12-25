//! Bounded pattern search. No random restarts or differentiability assumption.
//! Use the same full model for every trial and preserve independent band targets.
use super::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Axis {
    GainDb,
    DelayS,
    X,
    Y,
    Z,
    YawDeg,
    PitchDeg,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Knob {
    pub id: String,
    pub axis: Axis,
    pub min: f64,
    pub max: f64,
    pub step: f64,
    pub resolution: f64,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub model: solver::Solve,
    pub variables: Vec<Knob>,
    pub target_db: Vec<f64>,
    pub spread_weight: f64,
    pub max_evaluations: usize,
}
fn slot<'a>(s: &'a mut Scene, k: &Knob) -> Result<&'a mut f64> {
    let a = s
        .sources
        .iter_mut()
        .find(|a| a.id == k.id)
        .ok_or("unknown source")?;
    use Axis::*;
    Ok(match k.axis {
        GainDb => &mut a.gain_db,
        DelayS => &mut a.delay_s,
        X => &mut a.pos_m[0],
        Y => &mut a.pos_m[1],
        Z => &mut a.pos_m[2],
        YawDeg => &mut a.pose.yaw_deg,
        PitchDeg => &mut a.pose.pitch_deg,
    })
}
#[derive(Serialize)]
struct Evaluation {
    loss: f64,
    mean_db: Vec<f64>,
    spread_db: Vec<f64>,
    levels_db: Vec<Vec<f64>>,
    max_abs_db: f64,
}
fn evaluate(s: &Scene, q: &Query, c: &Context) -> Result<Evaluation> {
    c.check()?;
    let m = solver::Model::new(s, q.model.settings.clone(), c)?;
    let mut levels = vec![];
    for r in &s.receivers {
        let row = m
            .at(r, c)?
            .bands
            .into_iter()
            .map(|b| {
                b.spl_z_db
                    .ok_or("numeric: null pressure in log objective".to_string())
            })
            .collect::<Result<Vec<_>>>()?;
        levels.push(row);
    }
    if levels.is_empty() {
        return Err("no probes".into());
    }
    let mut mean_db = vec![];
    let mut spread_db = vec![];
    let mut loss = 0.;
    let mut max_abs_db = 0f64;
    for (i, &target) in q.target_db.iter().enumerate() {
        let mean = levels.iter().map(|v| v[i]).sum::<f64>() / levels.len() as f64;
        let var = levels.iter().map(|v| (v[i] - mean).powi(2)).sum::<f64>() / levels.len() as f64;
        for row in &levels {
            max_abs_db = max_abs_db.max((row[i] - target).abs())
        }
        loss += (mean - target).powi(2) + q.spread_weight * var;
        mean_db.push(mean);
        spread_db.push(var.sqrt());
    }
    loss /= q.target_db.len() as f64;
    if !loss.is_finite() {
        return Err("numeric: invalid objective".into());
    }
    c.step(1);
    Ok(Evaluation {
        loss,
        mean_db,
        spread_db,
        levels_db: levels,
        max_abs_db,
    })
}
pub fn optimize(q: Query, c: &Context) -> Result<Value> {
    numeric::count(q.variables.len(), 1, 48, "variable count")?;
    numeric::count(q.max_evaluations, 3, 4096, "evaluation budget")?;
    numeric::scalar(q.spread_weight, 0., 1000., "spread weight")?;
    let mut s = q.model.scene.clone();
    if s.hz.len() != q.target_db.len()
        || q.target_db.is_empty()
        || q.target_db.iter().any(|v| !(-250.0..=250.).contains(v))
    {
        return Err("supply a target in dB per band".into());
    }
    c.memory(
        s.hz.len()
            .saturating_mul(s.receivers.len())
            .saturating_mul(320)
            .saturating_add(q.max_evaluations * 1400),
    )?;
    let mut steps = vec![];
    let mut start = vec![];
    for (i, k) in q.variables.iter().enumerate() {
        if q.variables[..i]
            .iter()
            .any(|v| v.axis == k.axis && v.id == k.id)
        {
            return Err("duplicate optimization variable".into());
        }
        let v = *slot(&mut s, k)?;
        if !(k.min < k.max
            && k.step >= k.resolution
            && k.resolution > 0.
            && k.step <= k.max - k.min
            && (k.min..=k.max).contains(&v))
        {
            return Err("invalid bounds, step, resolution or initial value".into());
        }
        for bound in [k.min, k.max] {
            let mut probe = s.clone();
            *slot(&mut probe, k)? = bound;
            solver::Model::new(&probe, q.model.settings.clone(), c)?;
        }
        steps.push(k.step);
        start.push(v)
    }
    c.begin(q.max_evaluations);
    let mut best = evaluate(&s, &q, c)?;
    let initial = json!(&best);
    let first = best.loss;
    let mut trace = vec![];
    let mut n = 1;
    let mut done = false;
    'outer: loop {
        let mut changed = false;
        for (j, k) in q.variables.iter().enumerate() {
            let before = *slot(&mut s, k)?;
            let mut keep = before;
            for sign in [-1., 1.] {
                let next = (before + sign * steps[j]).clamp(k.min, k.max);
                if next == before {
                    continue;
                }
                if n == q.max_evaluations {
                    *slot(&mut s, k)? = keep;
                    break 'outer;
                }
                *slot(&mut s, k)? = next;
                n += 1;
                let trial = evaluate(&s, &q, c)?;
                if trial.loss < best.loss {
                    keep = next;
                    changed = true;
                    trace.push(json!({"evaluation":n,"variable":j,"value":next,"loss":trial.loss}));
                    best = trial
                }
            }
            *slot(&mut s, k)? = keep;
        }
        if !changed {
            if steps
                .iter()
                .zip(&q.variables)
                .all(|(x, k)| *x <= k.resolution)
            {
                done = true;
                break;
            }
            for (x, k) in steps.iter_mut().zip(&q.variables) {
                *x = (*x * 0.5).max(k.resolution)
            }
        }
    }
    if !done {
        c.warn("evaluation limit before local resolution reached")
    }
    let end = q
        .variables
        .iter()
        .map(|k| slot(&mut s, k).map(|v| *v))
        .collect::<Result<Vec<_>>>()?;
    c.used("bounded-coordinate-search@1");
    c.limit("Local feasible search only. Band targets in dB re 20 uPa, variance in dB squared. No amplifier, installation or mechanical safety model. Invalid trials fail closed.");
    Ok(
        json!({"variables":q.variables,"initial":initial,"initial_values":start,"best":best,"values":end,"improvement":first-best.loss,"evaluations":n,"local_resolution_reached":done,"trace":trace,"adjusted_sources":s.sources,"scene_sha256":numeric::hash(&s)?}),
    )
}
