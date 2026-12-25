//! Read-only arrival review for deconvolved stereo IR, following reference/onset.js.
use serde_json::{Value, json};
fn median(a: &mut [f64]) -> f64 {
    a.sort_by(f64::total_cmp);
    let m = a.len() / 2;
    if a.len().is_multiple_of(2) {
        (a[m - 1] + a[m]) * 0.5
    } else {
        a[m]
    }
}
pub fn inspect(l: &[f64], r: &[f64], fs: f64) -> Value {
    let env = |i: usize| l[i].abs().max(r[i].abs());
    let mut frame = 0;
    for i in 0..l.len() {
        if env(i) > env(frame) {
            frame = i
        }
    }
    let peak = env(frame);
    if peak == 0. {
        return Value::Null;
    }
    let legacy = (0..=frame).find(|&i| env(i) >= peak * 0.1).unwrap();
    let head = legacy.min((0.020 * fs).round() as usize);
    let long = head >= (0.004 * fs).ceil() as usize;
    let mut noise = 0f64;
    let mut offset = 0f64;
    if long {
        for x in [l, r] {
            let mut a = x[..head].to_vec();
            let m = median(&mut a);
            offset = offset.max(m.abs());
            for v in &mut a {
                *v = (*v - m).abs()
            }
            noise = noise.max(median(&mut a) * 1.4826022185)
        }
    }
    let threshold = (peak * 0.001).max(8. * noise + offset);
    let mut flags = vec![];
    if !long {
        flags.push("short-prefix")
    }
    if offset > 0.01 * peak {
        flags.push("dc-offset")
    }
    if noise * 8. + offset >= peak * 0.05 {
        flags.push("high-floor")
    }
    let candidate = if flags.is_empty() {
        (0..legacy).find(|&i| env(i) >= threshold).unwrap_or(legacy)
    } else {
        legacy
    };
    if candidate < (0.002 * fs).ceil() as usize && long {
        flags.push("early-boundary")
    }
    if candidate < legacy {
        if (legacy - candidate) as f64 >= fs * 0.001 {
            flags.push("earlier-event")
        }
        if (candidate..l.len().min(candidate + (0.0008 * fs).ceil() as usize))
            .filter(|&i| env(i) >= threshold * 0.5)
            .count()
            < 2
        {
            flags.push("isolated")
        }
    }
    if (l.len() - candidate) as f64 / fs < 0.1 {
        flags.push("short-window")
    }
    let db = |x: f64| (x > 0.).then(|| 20. * (x / peak).log10());
    json!({"legacy":legacy,"candidate":candidate,"peakFrame":frame,"peak":peak,"flags":flags,"method":if candidate==legacy{"peak-10pct"}else{"prefix-mad"},"fs":fs,"headFrames":head,"noiseDb":db(noise),"offsetDb":db(offset),"gateDb":db(threshold),"shiftMs":(legacy-candidate)as f64*1000./fs})
}
