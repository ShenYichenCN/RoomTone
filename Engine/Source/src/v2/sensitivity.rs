//! Local sensitivity analysis with explicitly declared independent input errors.
//! Also report the nonlinear excursion at each end of each parameter interval.
use super::*;
use serde::Deserialize;
use serde_json::{Value, json};
#[derive(Clone, Copy, Deserialize, serde::Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Parameter {
    GainDb,
    DelayS,
    PhaseDeg,
    YawDeg,
    PitchDeg,
    XM,
    YM,
    ZM,
}
#[derive(Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Variation {
    pub source: String,
    pub parameter: Parameter,
    pub standard: f64,
    pub reference: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub model: solver::Solve,
    pub independent: Vec<Variation>,
}
pub fn calculate(q: Query, c: &Context) -> Result<Value> {
    let s = &q.model.scene;
    numeric::count(q.independent.len(), 1, 64, "independent perturbations")?;
    let size = [s.receivers.len(), s.hz.len(), q.independent.len()]
        .into_iter()
        .fold(1usize, usize::saturating_mul);
    if size > 200000 {
        return Err("budget: split sensitivity calculation".into());
    }
    c.memory(size * 512)?;
    let evaluate = |scene: &Scene| -> Result<Vec<f64>> {
        let m = solver::Model::new(scene, q.model.settings.clone(), c)?;
        let mut z = Vec::new();
        for r in &scene.receivers {
            c.check()?;
            for band in m.at(r, c)?.bands {
                z.push(
                    band.spl_z_db
                        .ok_or("numeric: null pressure invalidates dB sensitivity")?,
                );
            }
        }
        Ok(z)
    };
    let center = evaluate(s)?;
    let mut rss = vec![0.; center.len()];
    let mut terms = vec![];
    c.begin(2 * q.independent.len());
    for (i, v) in q.independent.iter().enumerate() {
        if q.independent[..i]
            .iter()
            .any(|p| p.source == v.source && p.parameter == v.parameter)
        {
            return Err("duplicate input uncertainty".into());
        }
        numeric::text(&v.reference, "standard uncertainty reference")?;
        numeric::scalar(v.standard, 1e-12, 1e5, "standard uncertainty")?;
        c.source(&v.reference);
        let step = |sign: f64| -> Result<Vec<f64>> {
            let mut copy = s.clone();
            let a = copy
                .sources
                .iter_mut()
                .find(|x| x.id == v.source)
                .ok_or("unknown perturbed source")?;
            use Parameter::*;
            let dst = match v.parameter {
                GainDb => &mut a.gain_db,
                DelayS => &mut a.delay_s,
                PhaseDeg => &mut a.phase_deg,
                YawDeg => &mut a.pose.yaw_deg,
                PitchDeg => &mut a.pose.pitch_deg,
                XM => &mut a.pos_m[0],
                YM => &mut a.pos_m[1],
                ZM => &mut a.pos_m[2],
            };
            *dst += sign * v.standard;
            let z = evaluate(&copy)?;
            c.step(1);
            Ok(z)
        };
        let minus = step(-1.)?;
        let plus = step(1.)?;
        let mut max_bend = 0f64;
        for k in 0..rss.len() {
            let d = (plus[k] - minus[k]) * 0.5;
            let bend = ((plus[k] + minus[k]) * 0.5 - center[k]).abs();
            max_bend = max_bend.max(bend);
            if bend > 0.05f64.max(0.1 * d.abs()) {
                c.problem("nonlinear input response; first order uncertainty unreliable")
            }
            rss[k] += d * d;
        }
        terms.push(json!({"parameter":v,"minus_z_db":minus,"plus_z_db":plus,"max_midpoint_shift_db":max_bend}));
    }
    for e in &mut rss {
        *e = e.sqrt()
    }
    c.input_error(json!({"independent_linearized_rss_db":rss}));
    c.limit("Symmetric one-standard-deviation perturbations. Uncorrelated declared inputs only. Excludes numerical, model, sensor and omitted parameter errors. No confidence interval.");
    c.used("local-central-difference@1");
    Ok(
        json!({"order":"receiver-major, frequency minor","receivers":s.receivers.iter().map(|r|&r.id).collect::<Vec<_>>(),"hz":s.hz,"z_db":center,"terms":terms,"input_standard_db":rss}),
    )
}
