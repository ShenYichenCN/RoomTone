//! Numerical transforms and measured IR diagnostics. No playback or I/O.
use super::{numeric::*, *};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::f64::consts::{PI, TAU};

pub fn fft(v: &mut [C], inverse: bool) -> Result<()> {
    if !v.len().is_power_of_two() || v.len() > 1 << 23 || v.iter().any(|x| !x.is_finite()) {
        return Err("FFT: require finite complex power-of-two length 1..8388608".into());
    }
    if v.len() == 1 {
        return Ok(());
    }
    // Retain the original transform. num-complex and the ABI both use [re, im].
    let mut buf: Vec<[f64; 2]> = v.iter().map(|z| [z.re, z.im]).collect();
    crate::wave::fft(&mut buf, inverse);
    for (z, [re, im]) in v.iter_mut().zip(buf) {
        *z = C::new(re, im);
        if !z.is_finite() {
            return Err("numeric: FFT overflow".into());
        }
    }
    Ok(())
}
pub(crate) fn real_fft(v: &[f64], n: usize) -> Result<Vec<C>> {
    if v.len() > n {
        return Err("FFT length would truncate signal".into());
    }
    let mut a = vec![ZERO; n];
    for (z, &x) in a.iter_mut().zip(v) {
        z.re = x;
    }
    fft(&mut a, false)?;
    Ok(a)
}
pub(crate) fn conv(a: &[f64], b: &[f64]) -> Result<Vec<f64>> {
    if a.is_empty() || b.is_empty() {
        return Err("empty convolution input".into());
    }
    let len = a.len() + b.len() - 1;
    let n = len.next_power_of_two();
    let mut x = real_fft(a, n)?;
    let y = real_fft(b, n)?;
    for (u, v) in x.iter_mut().zip(y) {
        *u *= v
    }
    fft(&mut x, true)?;
    Ok(x[..len].iter().map(|z| z.re).collect())
}
fn samples(x: &[f64], max: usize) -> Result<()> {
    count(x.len(), 1, max, "signal")?;
    if x.iter().any(|v| !v.is_finite() || v.abs() > 1e12) {
        return Err("invalid or excessive signal level".into());
    }
    Ok(())
}
#[derive(Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Transform {
    Fft {
        values: Vec<C>,
    },
    Ifft {
        values: Vec<C>,
    },
    Convolve {
        signal: Vec<f64>,
        kernel: Vec<f64>,
    },
    Transfer {
        reference: Vec<f64>,
        response: Vec<f64>,
        sample_rate_hz: usize,
        regularization: f64,
    },
}
pub fn transform(q: Transform, c: &Context) -> Result<Value> {
    c.used("radix2-complex@2");
    let inverse = matches!(q, Transform::Ifft { .. });
    match q {
        Transform::Fft { mut values } | Transform::Ifft { mut values } => {
            c.memory(values.len() * 220)?;
            c.work((values.len() * values.len().max(1).ilog2() as usize) as u64)?;
            fft(&mut values, inverse)?;
            val(values)
        }
        Transform::Convolve { signal, kernel } => {
            samples(&signal, 2_000_000)?;
            samples(&kernel, 2_000_000)?;
            let n = (signal.len() + kernel.len() - 1).next_power_of_two();
            c.memory(n * 96)?;
            c.work((n * 3 * n.ilog2() as usize) as u64)?;
            c.used("linear-convolution@2");
            val(conv(&signal, &kernel)?)
        }
        Transform::Transfer {
            reference,
            response,
            sample_rate_hz,
            regularization,
        } => {
            samples(&reference, 500000)?;
            samples(&response, 500000)?;
            count(sample_rate_hz, 100, 384000, "sample rate")?;
            scalar(regularization, 1e-15, 1., "relative regularization")?;
            let n = (reference.len() + response.len() - 1).next_power_of_two();
            c.memory(n * 450)?;
            c.work((n * 3 * n.ilog2() as usize) as u64)?;
            let x = real_fft(&reference, n)?;
            let mut y = real_fft(&response, n)?;
            let peak = x.iter().map(C::norm_sqr).fold(0., f64::max);
            if peak < 1e-30 {
                return Err("insufficient reference excitation".into());
            }
            let reg = peak * regularization;
            let mut valid = vec![];
            for (j, (v, u)) in y.iter_mut().zip(x).enumerate() {
                *v = *v * u.conj() / (u.norm_sqr() + reg);
                if j <= n / 2 {
                    valid.push(u.norm_sqr() >= reg * 10.)
                }
            }
            let spectrum = y[..=n / 2].to_vec();
            fft(&mut y, true)?;
            c.limit("regularized H1-like deterministic deconvolution, not a coherence estimator; invalid bins have insufficient reference energy, inspect wraparound");
            Ok(
                json!({"hz_per_bin":sample_rate_hz as f64/n as f64,"complex":spectrum,"excited":valid,"ir":y.iter().map(|z|z.re).collect::<Vec<_>>()}),
            )
        }
    }
}
#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct IrQuery {
    pub samples: Vec<f64>,
    pub sample_rate_hz: usize,
    pub onset_frame: Option<usize>,
    #[serde(default)]
    pub bands_hz: Vec<f64>,
    #[serde(default)]
    pub return_edc: bool,
    #[serde(default)]
    pub noise_rms: Option<f64>,
}
#[derive(Serialize, Clone, Copy, Debug)]
pub struct Fit {
    pub extrapolated_s: f64,
    pub slope_db_s: f64,
    pub r2: f64,
    pub fit_span_db: f64,
    pub first_frame: usize,
    pub last_frame: usize,
}
#[derive(Debug, Serialize)]
pub struct Metrics {
    pub edt_s: Option<f64>,
    pub t20_s: Option<f64>,
    pub t30_s: Option<f64>,
    pub rt60_s: Option<f64>,
    pub rt60_source: Option<&'static str>,
    pub c50_db: Option<f64>,
    pub c80_db: Option<f64>,
    pub d50: Option<f64>,
    pub ts_s: Option<f64>,
    pub integrated_squared_units_s: f64,
    pub early_50: f64,
    pub late_50: f64,
    pub early_80: f64,
    pub late_80: f64,
    pub fits: [Option<Fit>; 3],
    pub reasons: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub edc_db: Option<Vec<Option<f64>>>,
}
fn fit(
    edc: &[f64],
    signal: &[f64],
    fs: f64,
    top: f64,
    bottom: f64,
    noise: f64,
) -> std::result::Result<Fit, &'static str> {
    let at = |v: f64| edc.partition_point(|&y| y > edc[0] * 10f64.powf(v / 10.));
    let a = at(top);
    let b = at(bottom);
    if b <= a + 7 || b >= edc.len() {
        return Err("insufficient decay span or samples");
    }
    let n = (b - a) as f64;
    let mid = (n - 1.) / 2.;
    let mut xy = 0.;
    let mut sy = 0.;
    let mut sy2 = 0.;
    for (i, &e) in edc[a..b].iter().enumerate() {
        let y = 10. * (e / edc[0]).log10();
        xy += (i as f64 - mid) * y;
        sy += y;
        sy2 += y * y
    }
    let span = 10. * (edc[a] / edc[b - 1]).log10();
    if span < (top - bottom) * 0.90 {
        return Err("decay range crossed by a jump");
    }
    let xx = n * (n * n - 1.) / 12.;
    let yy = sy2 - sy * sy / n;
    let slope = xy / xx;
    let r2 = xy * xy / (xx * yy);
    if !r2.is_finite() || r2 < 0.95 || slope >= 0. {
        return Err("non-linear or non-decaying fit, R² below 0.95");
    }
    let margin = (10. / (-slope)).ceil() as usize;
    if margin > signal.len().saturating_sub(b) || edc[b + margin - 1] < 1e-30 * edc[0] {
        return Err("less than 10 dB of remaining signal support");
    }
    // Regression implies a local mean-square decay rate near the lower endpoint.
    let local_ms = edc[b - 1] * (-slope) * std::f64::consts::LN_10 / 10.;
    if local_ms < 10. * noise * noise {
        return Err("lower fit endpoint too close to measured noise floor");
    }
    Ok(Fit {
        extrapolated_s: -60. / (fs * slope),
        slope_db_s: fs * slope,
        r2,
        fit_span_db: span,
        first_frame: a,
        last_frame: b - 1,
    })
}
pub(crate) fn metrics(x: &[f64], fs: usize, noise: f64, want_edc: bool) -> Metrics {
    let mut edc = vec![0.; x.len() + 1];
    let mut moment = 0.;
    for (i, &v) in x.iter().enumerate().rev() {
        edc[i] = edc[i + 1] + v * v;
        moment += v * v * i as f64;
    }
    let total = edc[0];
    let rate = fs as f64;
    let mut reasons = vec![];
    let fits =
        [("EDT", 0., -10.), ("T20", -5., -25.), ("T30", -5., -35.)].map(|(name, top, bottom)| {
            match fit(&edc, x, rate, top, bottom, noise) {
                Ok(s) => Some(s),
                Err(e) => {
                    reasons.push(format!("{name}: {e}"));
                    None
                }
            }
        });
    let [edt, t20, t30] = fits.map(|f| f.map(|x| x.extrapolated_s));
    let rt60_source = if t30.is_some() {
        Some("T30")
    } else if t20.is_some() {
        Some("T20")
    } else {
        None
    };
    let mut cut = |ms: usize| {
        let n = (fs * ms).div_ceil(1000);
        let late = edc[n.min(x.len())];
        let early = x[..n.min(x.len())].iter().map(|v| v * v).sum::<f64>();
        let complete = n < x.len() && total > 0.;
        let clarity =
            (complete && early.min(late) > total * 1e-16).then(|| 10. * (early / late).log10());
        if clarity.is_none() {
            reasons.push(format!(
                "C{ms}: incomplete window or one energy below range"
            ));
        }
        (
            early / rate,
            late / rate,
            clarity,
            complete.then(|| early / total),
        )
    };
    let (early_50, late_50, c50_db, d50) = cut(50);
    let (early_80, late_80, c80_db, _) = cut(80);
    let edc_db = want_edc.then(|| edc[..x.len()].iter().map(|&v| db(v / total)).collect());
    Metrics {
        edt_s: edt,
        t20_s: t20,
        t30_s: t30,
        rt60_s: t30.or(t20),
        rt60_source,
        c50_db,
        c80_db,
        d50,
        ts_s: (total > 0.).then(|| moment / total / rate),
        integrated_squared_units_s: total / rate,
        early_50,
        late_50,
        early_80,
        late_80,
        fits,
        reasons,
        edc_db,
    }
}
/// Symmetric Hann-windowed sinc, centered at each reported sample. Not an IEC filter bank.
fn octave(samples: &[f64], fs: usize, f: f64) -> Result<Vec<f64>> {
    let rate = fs as f64;
    let half = (4. * rate / f).ceil() as i32;
    let lo = f / 2f64.sqrt() / rate;
    let hi = f * 2f64.sqrt() / rate;
    let mut h: Vec<f64> = (-half..=half)
        .map(|i| {
            let x = i as f64;
            let value = if i == 0 {
                2. * (hi - lo)
            } else {
                ((TAU * hi * x).sin() - (TAU * lo * x).sin()) / (PI * x)
            };
            value * 0.5 * (1. + (PI * x / half as f64).cos())
        })
        .collect();
    let gain = h
        .iter()
        .enumerate()
        .map(|(i, v)| v * (TAU * f / rate * (i as f64 - half as f64)).cos())
        .sum::<f64>();
    for x in &mut h {
        *x /= gain
    }
    let y = conv(samples, &h)?;
    Ok(y[half as usize..half as usize + samples.len()].to_vec())
}
fn estimate_floor(x: &[f64]) -> f64 {
    let n = (x.len() / 10).max(1);
    (x[x.len() - n..].iter().map(|v| v * v).sum::<f64>() / n as f64).sqrt()
}
pub fn analyze(q: IrQuery, c: &Context) -> Result<Value> {
    let x = &q.samples;
    let fs = q.sample_rate_hz;
    samples(x, 1_000_000)?;
    count(fs, 8000, 192000, "sample_rate_hz")?;
    if let Some(x) = q.noise_rms {
        scalar(x, 0., 1e12, "noise_rms")?
    }
    if !q.bands_hz.is_empty() {
        axis(&q.bands_hz, 20., 0.34 * fs as f64, 32)?
    }
    let n = (x.len()
        + 2 * (4. * fs as f64 / q.bands_hz.first().copied().unwrap_or(1000.)).ceil() as usize)
        .next_power_of_two();
    c.work((x.len() + q.bands_hz.len() * 3 * n * n.ilog2() as usize) as u64)?;
    c.memory(
        x.len() * if q.return_edc { 110 } else { 48 }
            + if q.bands_hz.is_empty() { 0 } else { n * 64 },
    )?;
    let onset = if let Some(i) = q.onset_frame {
        i
    } else {
        c.warn(
            "automatically estimated onset using RC3 prefix MAD/10 percent rule; verify arrival",
        );
        crate::onset::inspect(x, x, fs as f64)["candidate"]
            .as_u64()
            .ok_or("silence: no onset")? as usize
    };
    if onset >= x.len() {
        return Err("onset_frame outside sample window".into());
    }
    let floor = q.noise_rms.unwrap_or_else(|| estimate_floor(&x[onset..]));
    let m = metrics(&x[onset..], fs, floor, q.return_edc);
    if m.integrated_squared_units_s == 0. {
        return Err("no response after onset".into());
    }
    if !m.reasons.is_empty() {
        c.warn("some impulse metrics unavailable; inspect reasons")
    }
    if q.noise_rms.is_none() {
        c.limit("RMS of final 10% used as conservative noise proxy, no tail subtraction")
    }
    if floor * floor * ((x.len() - onset) as f64) > 0.01 * m.integrated_squared_units_s * fs as f64
    {
        c.warn("tail energy may materially bias clarity and centre time");
    }
    c.used("schroeder-reverse-integration@2");
    c.limit("RT60 is a slope extrapolation. Supplied time window, onset and noise floor constrain all metrics; no ISO certification.");
    let mut bands = vec![];
    for &f in &q.bands_hz {
        c.check()?;
        let filtered = octave(x, fs, f)?;
        let noise = estimate_floor(&filtered[onset..]);
        let b = metrics(&filtered[onset..], fs, noise, false);
        bands.push(json!({"hz":f,"noise_proxy_rms":noise,"metrics":b}));
    }
    if !bands.is_empty() {
        c.used("octave-hann-fir@2");
        c.limit("centred non-causal one-octave diagnostic FIR; pre-ringing and finite window affect early energy")
    }
    Ok(
        json!({"onset_frame":onset,"sample_rate_hz":fs,"frames":x.len(),"noise_rms":floor,"broadband":m,"bands":bands}),
    )
}
