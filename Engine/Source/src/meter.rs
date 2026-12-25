use serde::Deserialize;
use serde_json::{Value, json};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Input {
    rate: usize,
    pcm: Vec<f64>,
    pa_per_fs: Option<f64>,
    window_ms: usize,
}
pub fn handle(bytes: &[u8]) -> Result<Value, String> {
    let q: Input = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    if !(8000..=192000).contains(&q.rate)
        || q.pcm.is_empty()
        || q.pcm.len() > 960000
        || !matches!(q.window_ms, 50 | 125 | 1000)
        || q.pcm.iter().any(|x| x.abs() > 8.)
        || q.pa_per_fs.is_some_and(|v| !(1e-8..=1e8).contains(&v))
    {
        return Err("采样率、样本数、幅值、窗口或标定系数越界".into());
    }
    let gain = q.pa_per_fs.map_or(1., |v| v / 2e-5);
    let db = |e: f64| (e > 0.).then(|| 10. * e.log10() + 20. * gain.log10());
    let n = (q.rate * q.window_ms + 500) / 1000;
    let mut peak = 0f64;
    let mut sum = 0.;
    let mut history = vec![];
    let mut lo = f64::INFINITY;
    let mut hi = 0f64;
    for block in q.pcm.chunks(n) {
        let mut energy = 0.;
        for x in block {
            peak = peak.max(x.abs());
            energy += x * x
        }
        sum += energy;
        let ms = energy / block.len() as f64;
        lo = lo.min(ms);
        hi = hi.max(ms);
        history.push(db(ms))
    }
    Ok(
        json!({"schema":"roomtone.pcm/1","unit":if q.pa_per_fs.is_some(){"dB SPL (user calibration)"}else{"dBFS"},"samples":q.pcm.len(),"rate":q.rate,"window_frames":n,"history":history,"leq":db(sum/q.pcm.len() as f64),"sample_peak":db(peak*peak),"min":db(lo),"max":db(hi),"full_scale":peak>=1.}),
    )
}
#[test]
fn blocks() {
    let mut pcm = vec![0.5; 400];
    pcm.extend(vec![0.; 200]);
    let mut v = json!({"rate":8000,"pcm":pcm,"window_ms":50});
    let a = handle(v.to_string().as_bytes()).unwrap();
    assert!((a["leq"].as_f64().unwrap() + 7.781512503836437).abs() < 1e-10);
    assert!(a["min"].is_null());
    v["pa_per_fs"] = json!(2.);
    let b = handle(v.to_string().as_bytes()).unwrap();
    assert!((b["sample_peak"].as_f64().unwrap() - 93.97940008672).abs() < 1e-9);
    v["pa_per_fs"] = json!(0);
    assert!(handle(v.to_string().as_bytes()).is_err())
}
