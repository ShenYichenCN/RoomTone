use super::*;
use serde::Deserialize;
use serde_json::{Value, json};
use solver::{Model, Solve};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Response {
    pub model: Solve,
    pub frames: usize,
}
pub fn rir(mut q: Response, c: &Context) -> Result<Value> {
    let n = q.frames;
    let s = &mut q.model.scene;
    let fs = s.sample_rate_hz;
    if !(128..=16384).contains(&n) || !n.is_power_of_two() || fs < n {
        return Err("invalid RIR window".into());
    }
    let samples = n
        .saturating_mul(s.sources.len())
        .saturating_mul(s.receivers.len());
    if samples > 524288 {
        return Err("RIR channel budget".into());
    }
    c.memory(samples * 640)?;
    s.hz = (1..n / 2)
        .map(|i| i as f64 * fs as f64 / n as f64)
        .collect();
    let mut settings = q.model.settings;
    if !settings.regions.is_empty() || settings.method == solver::Method::Modal {
        return Err("RIR requires geometric paths".into());
    }
    settings.method = solver::Method::Geometric;
    settings.paths = true;
    let model = Model::new(s, settings, c)?;
    let speed = s.environment.derive(c)?.speed_m_s;
    c.limit("Periodic band-limited geometric transfer; DC and Nyquist omitted. No diffuse tail. Check wraparound and filter latency.");
    c.used("Hermitian IFFT");
    let mut channels = vec![];
    for r in &s.receivers {
        let p = model.at(r, c)?;
        for (j, a) in s.sources.iter().enumerate() {
            c.check()?;
            if p.geometry_by_source.as_ref().ok_or("missing geometry")?[j]
                .paths
                .iter()
                .any(|path| path.distance_m / speed >= n as f64 / fs as f64)
            {
                return Err("path exceeds RIR window".into());
            }
            let mut h = vec![C::default(); n];
            for (i, b) in p.bands.iter().enumerate() {
                let z = b.channels[j].transfer_per_m;
                h[i + 1] = z;
                h[n - i - 1] = z.conj();
            }
            signal::fft(&mut h, true)?;
            channels.push(json!({"source":a.id,"receiver":r.id,"ir_per_m":h.iter().map(|z|z.re).collect::<Vec<_>>()}));
        }
    }
    Ok(json!({"channels":channels,"sample_rate_hz":fs,"bin_hz":fs as f64/n as f64}))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Design {
    pub baseline: Solve,
    pub alternatives: Vec<Vec<device::Source>>,
    pub target_db: f64,
    pub variance_weight: f64,
    pub max_gain_db: f64,
}
pub fn optimize(mut q: Design, c: &Context) -> Result<Value> {
    if q.alternatives.is_empty()
        || q.alternatives.len() > 256
        || !(0.0..=100.).contains(&q.variance_weight)
        || !(-200.0..=250.).contains(&q.target_db)
    {
        return Err("invalid objective or candidate count".into());
    }
    let s = &mut q.baseline.scene;
    let base = s.sources.clone();
    let mut rows = vec![];
    let mut best = (0, f64::INFINITY);
    let mut initial = 0.;
    for (i, v) in std::iter::once(base.clone())
        .chain(q.alternatives)
        .enumerate()
    {
        c.check()?;
        if v.len() != base.len()
            || v.iter()
                .zip(&base)
                .any(|(a, b)| a.id != b.id || a.gain_db > q.max_gain_db)
        {
            return Err(format!("candidate {i} violates identity/gain constraint"));
        }
        s.sources = v;
        let m = Model::new(s, q.baseline.settings.clone(), c)?;
        let mut levels = vec![];
        for r in &s.receivers {
            levels.push(m.at(r, c)?.distinct_tone_z_db.ok_or("silent receiver")?)
        }
        let mean = levels.iter().sum::<f64>() / levels.len() as f64;
        let var = levels.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / levels.len() as f64;
        let score = (mean - q.target_db).powi(2) + q.variance_weight * var;
        if !score.is_finite() {
            return Err("undefined score".into());
        }
        if i == 0 {
            initial = score
        }
        if score < best.1 {
            best = (i, score)
        }
        rows.push(json!({"db_z":levels,"mean_db":mean,"sd_db":var.sqrt(),"score":score}));
    }
    c.used("constrained finite array search");
    Ok(json!({"best_index":best.0,"improvement":initial-best.1,"candidates":rows}))
}

/// Prepared causal FIR. One instance per output channel, owned by the callback.
pub struct Fir {
    h: Vec<f64>,
    x: Vec<f64>,
    i: usize,
}
impl Fir {
    pub fn prepare(h: Vec<f64>) -> Result<Self> {
        if h.is_empty() || h.len() > 16384 || h.iter().any(|v| !v.is_finite()) {
            return Err("invalid FIR".into());
        }
        Ok(Self {
            x: vec![0.; h.len()],
            h,
            i: 0,
        })
    }
    pub fn tick(&mut self, x: f64) -> f64 {
        self.x[self.i] = x;
        let (a, b) = self.x.split_at(self.i + 1);
        let y = self
            .h
            .iter()
            .zip(a.iter().rev().chain(b.iter().rev()))
            .map(|(u, v)| u * v)
            .sum();
        self.i = (self.i + 1) % self.x.len();
        y
    }
}
