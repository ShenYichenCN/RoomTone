//! Calibrated file/array level analysis. Uses linear weighting over an entire
//! zero-padded record, not a real-time or instrument-class weighting filter.
use super::{material::Evidence, numeric::*, *};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Calibration {
    pub device_id: String,
    pub evidence: Evidence,
    pub pa_per_fs: f64,
    pub standard_uncertainty_db: f64,
    #[serde(default)]
    pub frequency_hz: Vec<f64>,
    #[serde(default)]
    pub correction_db: Vec<f64>,
}
impl Calibration {
    fn check(&self, c: &Context) -> Result<()> {
        identifier(&self.device_id)?;
        self.evidence.check(&self.device_id, c)?;
        if !matches!(
            self.evidence.kind,
            material::Origin::Measured | material::Origin::Manufacturer
        ) {
            return Err("calibrated measurement requires measured or manufacturer input".into());
        }
        scalar(self.pa_per_fs, 1e-10, 1e10, "pa_per_fs")?;
        scalar(
            self.standard_uncertainty_db,
            0.,
            100.,
            "standard_uncertainty_db",
        )?;
        if !self.frequency_hz.is_empty() {
            axis(&self.frequency_hz, 1., 96000., 8192)?
        }
        if self.frequency_hz.len() != self.correction_db.len() {
            return Err("calibration axis mismatch".into());
        }
        for &v in &self.correction_db {
            scalar(v, -100., 100., "correction_db")?
        }
        c.measurement(json!({"reference":self.device_id,"standard_uncertainty_db":self.standard_uncertainty_db,"scope":"shared absolute calibration, not a coverage interval"}));
        Ok(())
    }
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Reference {
    pub samples_fs: Vec<f64>,
    pub reference_spl_db: f64,
    pub reference_hz: f64,
    pub sample_rate_hz: usize,
    pub standard_uncertainty_db: f64,
    pub device_id: String,
    pub evidence: Evidence,
}
pub fn calibrate(q: Reference, c: &Context) -> Result<Value> {
    count(q.sample_rate_hz, 8000, 384000, "sample rate")?;
    scalar(
        q.reference_hz,
        10.,
        0.45 * q.sample_rate_hz as f64,
        "reference_hz",
    )?;
    scalar(q.reference_spl_db, 0., 175., "reference_spl_db")?;
    let n = q.samples_fs.len();
    count(
        n,
        (10. * q.sample_rate_hz as f64 / q.reference_hz).ceil() as usize,
        1500000,
        "calibration frames",
    )?;
    if q.samples_fs.iter().any(|x| !x.is_finite() || x.abs() >= 1.) {
        return Err("nonfinite or clipped reference recording".into());
    }
    let dc = q.samples_fs.iter().sum::<f64>() / n as f64;
    let ms = q.samples_fs.iter().map(|x| (x - dc).powi(2)).sum::<f64>() / n as f64;
    if ms < 1e-16 {
        return Err("missing calibration signal".into());
    }
    let tone = q
        .samples_fs
        .iter()
        .enumerate()
        .map(|(i, v)| {
            (v - dc)
                * cis(-std::f64::consts::TAU * q.reference_hz * i as f64 / q.sample_rate_hz as f64)
        })
        .sum::<C>();
    let ratio = 2. * tone.norm_sqr() / (n as f64).powi(2) / ms;
    if ratio < 0.90 {
        return Err("reference tone contributes less than 90 percent of energy; check frequency and background".into());
    }
    let cal = Calibration {
        device_id: q.device_id,
        evidence: q.evidence,
        pa_per_fs: P0_PA * amp(q.reference_spl_db) / ms.sqrt(),
        standard_uncertainty_db: q.standard_uncertainty_db,
        frequency_hz: vec![],
        correction_db: vec![],
    };
    cal.check(c)?;
    c.used("single-tone-calibration@2");
    c.limit("single sensitivity point after removing DC; flat response elsewhere unless separate correction supplied");
    Ok(
        json!({"calibration":cal,"dc_fs":dc,"reference_tone_fraction":ratio,"reference_rms_fs":ms.sqrt(),"reference_hz":q.reference_hz,"reference_spl_db":q.reference_spl_db}),
    )
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Meter {
    pub samples_fs: Vec<f64>,
    pub sample_rate_hz: usize,
    pub window_ms: f64,
    pub calibration: Option<Calibration>,
    #[serde(default)]
    pub remove_dc: bool,
    #[serde(default)]
    pub instantaneous: bool,
}
pub fn meter(q: Meter, c: &Context) -> Result<Value> {
    count(q.sample_rate_hz, 8000, 384000, "sample_rate_hz")?;
    scalar(q.window_ms, 1., 60000., "window_ms")?;
    let n = q.samples_fs.len();
    let fs = q.sample_rate_hz as f64;
    let window = (fs * q.window_ms / 1000.).round() as usize;
    count(n, 1, 1_500_000, "samples_fs")?;
    let m = (n * 2).next_power_of_two();
    c.memory(72 * m + n.div_ceil(window) * 3000 + if q.instantaneous { 180 * n } else { 0 })?;
    c.work((m * 4 * m.ilog2() as usize) as u64)?;
    if q.samples_fs.iter().any(|x| !x.is_finite() || x.abs() > 8.) {
        return Err("invalid normalized input".into());
    }
    if q.samples_fs.iter().any(|x| x.abs() >= 1.) {
        c.problem("full-scale or clipped input")
    }
    if let Some(k) = &q.calibration {
        k.check(c)?;
    }
    let scale = q.calibration.as_ref().map_or(1., |a| a.pa_per_fs / P0_PA);
    let dc = if q.remove_dc {
        q.samples_fs.iter().sum::<f64>() / n as f64
    } else {
        0.
    };
    let x: Vec<_> = q.samples_fs.iter().map(|v| (v - dc) * scale).collect();
    let spectrum = signal::real_fft(&x, m)?;
    let mut out = json!({"unit":if q.calibration.is_some(){"dB re 20 uPa, supplied calibration"}else{"dBFS re unit RMS"},
                "samples":n,"sample_rate_hz":fs,"window_frames":window,"dc_removed_fs":dc,"duration_s":n as f64/fs});
    for name in ["a", "c", "z"] {
        c.check()?;
        let mut v = spectrum.clone();
        let shaped = q
            .calibration
            .as_ref()
            .filter(|k| !k.frequency_hz.is_empty());
        for (i, a) in v.iter_mut().enumerate() {
            let f = i.min(m - i) as f64 * fs / m as f64;
            let correction = if let Some(k) = shaped {
                amp(interp(&k.frequency_hz, &k.correction_db, f, true))
            } else {
                1.
            };
            *a *= weight(f, name)?.sqrt() * correction
        }
        if shaped.is_some() {
            c.limit("frequency calibration uses dB vs log-Hz interpolation and endpoint hold");
        }
        signal::fft(&mut v, true)?;
        let mut min = f64::INFINITY;
        let mut max = 0f64;
        let mut total = 0.;
        let mut peak = 0f64;
        let mut state = [0.; 2];
        let a = [0.125, 1.].map(|t| -(-1. / (fs * t)).exp_m1());
        let mut points = vec![];
        let mut instant = vec![];
        for (j, chunk) in v[..n].chunks(window).enumerate() {
            let mut sum = 0.;
            for (i, z) in chunk.iter().enumerate() {
                let y = if name == "z" && shaped.is_none() {
                    x[j * window + i]
                } else {
                    z.re
                };
                let e = y * y;
                sum += e;
                peak = peak.max(e);
                if q.instantaneous {
                    instant.push(db(e))
                }
                for k in 0..2 {
                    state[k] += a[k] * (e - state[k])
                }
            }
            total += sum;
            let mean = sum / chunk.len() as f64;
            max = max.max(mean);
            min = min.min(mean);
            points.push(json!({"end_s":(j*window+chunk.len())as f64/fs,"n":chunk.len(),"leq_db":db(mean),"fast_db":db(state[0]),"slow_db":db(state[1])}));
        }
        let mut b = json!({"leq_db":db(total/n as f64),"max_window_db":db(max),"min_window_db":db(min),"sample_peak_db":db(peak),"curve":points});
        if q.instantaneous {
            b["instantaneous_db"] = val(instant)?
        }
        out[name] = b
    }
    c.used("file-meter-acz@2");
    c.limit("whole-record zero-phase frequency weighting with zero padding; boundary transients. Fast/slow power states start at zero. Sample peak is not true peak.");
    if q.calibration.is_none() {
        c.warn("no calibration: relative digital levels only")
    }
    Ok(out)
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Match {
    pub predicted_db: Vec<f64>,
    pub observed_db: Vec<f64>,
    pub standard_db: Vec<f64>,
    pub training: Vec<bool>,
    pub ids: Vec<String>,
    pub evidence: Evidence,
}
/// Fit one common level offset by weighted least squares and evaluate separate test locations.
pub fn compare(q: Match, c: &Context) -> Result<Value> {
    let n = q.predicted_db.len();
    count(n, 2, 100000, "pairs")?;
    c.memory(n * 1800)?;
    if [
        q.observed_db.len(),
        q.standard_db.len(),
        q.training.len(),
        q.ids.len(),
    ]
    .iter()
    .any(|&k| k != n)
    {
        return Err("measurement columns disagree".into());
    }
    q.evidence.check("comparison", c)?;
    let mut seen = std::collections::BTreeSet::new();
    let mut w = 0.;
    let mut weighted = 0.;
    for i in 0..n {
        scalar(q.standard_db[i], 1e-6, 100., "standard_db")?;
        for v in [q.observed_db[i], q.predicted_db[i]] {
            scalar(v, -500., 500., "level")?
        }
        identifier(&q.ids[i])?;
        if !seen.insert(&q.ids[i]) {
            return Err("duplicate measurement id across splits".into());
        }
        if q.training[i] {
            let wi = q.standard_db[i].powi(-2);
            w += wi;
            weighted += wi * (q.observed_db[i] - q.predicted_db[i])
        }
    }
    if w == 0. || q.training.iter().all(|&x| x) {
        return Err("need separate training and held-out points".into());
    }
    let offset = weighted / w;
    let mut diffs = vec![];
    let mut rows = vec![];
    for i in 0..n {
        let raw = q.predicted_db[i] - q.observed_db[i];
        let d = raw + offset;
        if !q.training[i] {
            diffs.push(d)
        }
        rows.push(json!({"id":q.ids[i],"training":q.training[i],"raw_error_db":raw,"calibrated_error_db":d}));
    }
    let test = diffs.len() as f64;
    let rmse = (diffs.iter().map(|x| x * x).sum::<f64>() / test).sqrt();
    let avg = diffs.iter().sum::<f64>() / test;
    c.used("weighted-offset-holdout@2");
    c.measurement(json!({"conditional_offset_standard_db":1./w.sqrt(),"assumptions":"independent supplied standard errors, single global offset only"}));
    c.limit("IDs must denote independent samples; correlated groups and measurement conditions require external review");
    Ok(
        json!({"offset_db":offset,"test_rmse_db":rmse,"test_bias_db":avg,"test_count":diffs.len(),"errors":rows}),
    )
}
