//! Model-form scenario mixture with conditional input covariance.
use super::*;
use nalgebra::{DMatrix, SymmetricEigen};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Factor {
    pub path: String,
    pub sigma: f64,
    pub reference: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Alternative {
    pub settings: solver::Settings,
    pub weight: f64,
    pub reference: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub scene: Scene,
    pub models: Vec<Alternative>,
    pub factors: Vec<Factor>,
    pub correlation: Vec<Vec<f64>>,
    pub samples: usize,
    pub independent_meter_sigma_db: Option<f64>,
}
fn variable(path: &str) -> bool {
    let f = path.split('/').collect::<Vec<_>>();
    let index = |x: &str| x.parse::<usize>().is_ok();
    match f.as_slice() {
        [
            "",
            "environment",
            "temperature_c" | "humidity_pct" | "pressure_kpa",
        ] => true,
        ["", "sources", i, "gain_db" | "phase_deg" | "delay_s"] => index(i),
        ["", "sources" | "receivers", i, "pos_m", j] => index(i) && index(j),
        [
            "",
            "sources" | "receivers",
            i,
            "pose",
            "yaw_deg" | "pitch_deg",
        ] => index(i),
        [
            "",
            "materials",
            i,
            "spectrum",
            "alpha" | "scatter" | "tl_db",
            j,
        ] => index(i) && index(j),
        ["", "devices", i, "response_db" | "phase_deg", j] => index(i) && index(j),
        ["", "room", "size_m", j] => index(j),
        ["", "sources", i, "spectrum_db", j] => index(i) && index(j),
        ["", "room", "screens", i, "pos_m" | "size_m", j] => index(i) && index(j),
        ["", "room", "screens", i, "yaw_deg"] => index(i),
        _ => false,
    }
}
pub fn compute(q: Query, c: &Context) -> Result<Value> {
    let n = q.factors.len();
    let k = q.models.len();
    numeric::count(n, 1, 32, "factor count")?;
    numeric::count(k, 1, 8, "model count")?;
    numeric::count(q.samples, 16, 65536, "samples")?;
    if let Some(s) = q.independent_meter_sigma_db {
        numeric::scalar(s, 0., 100., "meter sigma")?
    }
    if q.correlation.len() != n || q.correlation.iter().any(|v| v.len() != n) {
        return Err("correlation dimensions".into());
    }
    let r = DMatrix::from_fn(n, n, |i, j| q.correlation[i][j]);
    for i in 0..n {
        if (r[(i, i)] - 1.).abs() > 1e-12 {
            return Err("correlation diagonal".into());
        }
        for j in 0..n {
            if r[(i, j)].abs() > 1. || (r[(i, j)] - r[(j, i)]).abs() > 1e-12 {
                return Err("invalid correlation".into());
            }
        }
    }
    let e = SymmetricEigen::new(r);
    if e.eigenvalues.min() < -1e-10 {
        return Err("indefinite correlation".into());
    }
    let l = e.eigenvectors * DMatrix::from_diagonal(&e.eigenvalues.map(|v| v.max(0.).sqrt()));
    let mut a = serde_json::to_value(&q.scene).map_err(|e| e.to_string())?;
    let mut base = vec![];
    for (i, v) in q.factors.iter().enumerate() {
        if !variable(&v.path) || q.factors[..i].iter().any(|o| o.path == v.path) {
            return Err("unsupported or repeated uncertainty parameter".into());
        }
        numeric::scalar(v.sigma, 1e-12, 1e6, "sigma")?;
        numeric::text(&v.reference, "source")?;
        c.source(&v.reference);
        base.push(
            a.pointer(&v.path)
                .and_then(Value::as_f64)
                .ok_or("missing nominal parameter")?,
        );
    }
    let mut sum = 0.;
    for m in &q.models {
        numeric::scalar(m.weight, 1e-15, 1., "weight")?;
        sum += m.weight;
        numeric::text(&m.reference, "model reference")?;
        c.source(&m.reference);
        solver::Model::new(&q.scene, m.settings.clone(), c)?;
    }
    if (sum - 1.).abs() > 1e-10 {
        return Err("model weights must sum to one".into());
    }
    let b = q.scene.receivers.len() * q.scene.hz.len();
    if b * k > 65536 || b == 0 {
        return Err("budget: split uncertainty probes".into());
    }
    c.memory(b * k * 1800 + serde_json::to_vec(&a).map_err(|e| e.to_string())?.len() * 12)?;
    let mut means = vec![0.; b * k];
    let mut m2 = means.clone();
    let mut half = means.clone();
    // Common random draws correlate model outputs. Compute the standard error
    // of the weighted mean from the paired draws, not independent estimates.
    let mut paired_mean = vec![0.; b];
    let mut paired_m2 = vec![0.; b];
    let mut paired = vec![0.; b];
    let mut rng = numeric::Sequence(c.options.seed);
    c.begin(q.samples);
    for draw in 1..=q.samples {
        c.work((n * n + b * k) as u64)?;
        let z = nalgebra::DVector::from_fn(n, |_, _| {
            (-2. * rng.unit().max(1e-16).ln()).sqrt() * (std::f64::consts::TAU * rng.unit()).cos()
        });
        let delta = &l * z;
        for (i, v) in q.factors.iter().enumerate() {
            *a.pointer_mut(&v.path).ok_or("invalid factor")? = json!(base[i] + delta[i] * v.sigma)
        }
        paired.fill(0.);
        let s: Scene = numeric::parse(&a)?;
        for (j, m) in q.models.iter().enumerate() {
            let model = solver::Model::new(&s, m.settings.clone(), c)
                .map_err(|x| format!("draw {draw} rejected without clipping: {x}"))?;
            let mut idx = b * j;
            for rx in &s.receivers {
                for band in model.at(rx, c)?.bands {
                    let x = band
                        .spl_z_db
                        .ok_or("numeric: null pressure in level ensemble")?;
                    paired[idx % b] += m.weight * x;
                    let d = x - means[idx];
                    means[idx] += d / draw as f64;
                    m2[idx] += d * (x - means[idx]);
                    idx += 1;
                }
            }
        }
        for i in 0..b {
            let d = paired[i] - paired_mean[i];
            paired_mean[i] += d / draw as f64;
            paired_m2[i] += d * (paired[i] - paired_mean[i]);
        }
        if draw == q.samples / 2 {
            half.clone_from(&means)
        }
        c.step(1);
    }
    let mut rows = vec![];
    for i in 0..b {
        let avg = q
            .models
            .iter()
            .enumerate()
            .map(|(j, m)| m.weight * means[j * b + i])
            .sum::<f64>();
        let mut input = 0.;
        let mut between = 0.;
        let mut change = 0.;
        for (j, m) in q.models.iter().enumerate() {
            let idx = j * b + i;
            input += m.weight * m2[idx] / (q.samples - 1) as f64;
            between += m.weight * (means[idx] - avg).powi(2);
            change += m.weight * (means[idx] - half[idx]).abs();
        }
        let total = input + between;
        rows.push(json!({"mean_z_db":avg,"monte_carlo_mean_se_db":(paired_m2[i]/((q.samples-1)*q.samples) as f64).sqrt(),"within_input_sd_db":input.sqrt(),"between_models_sd_db":between.sqrt(),"prediction_sd_db":total.sqrt(),"comparison_sd_db":q.independent_meter_sigma_db.map(|x|(total+x*x).sqrt()),"half_sample_mean_change_db":change}));
    }
    c.used("correlated-gaussian-ensemble@1");
    c.limit("Gaussian input assumptions, common draws across models, law of total variance in dB. User weights are hypotheses. No model bias correction, numerical error bound or confidence interval. Invalid draws fail the request.");
    c.input_error(json!({"samples":q.samples,"factors":q.factors}));
    Ok(
        json!({"order":"receiver-major then frequency","rows":rows,"model_means_db":means.chunks(b).collect::<Vec<_>>(),"seed":c.options.seed}),
    )
}
