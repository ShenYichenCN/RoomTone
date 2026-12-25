//! Bounded local recording meters. A request acknowledges exactly one input offset.
use crate::{
    model::Answer,
    wave::{BLOCK, Spatial, Transfer},
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex},
    time::Instant,
};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Start {
    rate: usize,
    window_ms: usize,
    pa_per_fs: Option<f64>,
    spatial: Option<Spatial>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Packet {
    stream: String,
    start: Option<Start>,
    #[serde(default)]
    cancel: bool,
    #[serde(default)]
    offset: usize,
    #[serde(default)]
    last: bool,
    #[serde(default)]
    pcm: Vec<Vec<f64>>,
}
struct Session {
    touched: Instant,
    received: usize,
    transfer: Option<Transfer>,
    peak_input: f64,
    gain: f64,
    unit: &'static str,
    n: usize,
    frames: usize,
    energy: f64,
    partial: f64,
    peak: f64,
    lo: f64,
    hi: f64,
}
static LIVE: LazyLock<Mutex<HashMap<String, Session>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
fn db(e: f64) -> Option<f64> {
    (e.is_finite() && e > 0.).then(|| 10. * e.log10())
}
impl Session {
    fn new(q: Start) -> Answer<Self> {
        if q.rate != 48000
            || !matches!(q.window_ms, 50 | 125 | 1000)
            || q.pa_per_fs.is_some_and(|x| !(1e-8..=1e8).contains(&x))
            || q.pa_per_fs.is_some() && q.spatial.is_some()
        {
            return Err("需 48 kHz、有效窗口，录音标定与模拟传播不可混用".into());
        }
        let transfer = q.spatial.map(Spatial::compile).transpose()?;
        let unit = if transfer.is_some() {
            "dB SPL (predicted)"
        } else if q.pa_per_fs.is_some() {
            "dB SPL (user calibration)"
        } else {
            "dBFS"
        };
        Ok(Self {
            touched: Instant::now(),
            received: 0,
            transfer,
            peak_input: 0.,
            gain: q.pa_per_fs.map_or(1., |x| x / 2e-5),
            unit,
            n: 48 * q.window_ms,
            frames: 0,
            energy: 0.,
            partial: 0.,
            peak: 0.,
            lo: f64::INFINITY,
            hi: 0.,
        })
    }
    fn read(&mut self, q: Packet) -> Answer<Value> {
        let len = q.pcm.first().map_or(0, Vec::len);
        if q.offset != self.received
            || len == 0
            || len > BLOCK * 4
            || q.pcm.len() > 2
            || self.transfer.is_none() && q.pcm.len() != 1
            || q.pcm
                .iter()
                .any(|p| p.len() != len || p.iter().any(|x| x.abs() > 8. || !x.is_finite()))
        {
            return Err("声道、样本、振幅或块顺序错误".into());
        }
        for x in q.pcm.iter().flatten() {
            self.peak_input = self.peak_input.max(x.abs())
        }
        let mut values = vec![];
        if let Some(t) = self.transfer.as_mut() {
            for i in (0..len).step_by(BLOCK) {
                let end = (i + BLOCK).min(len);
                let channels: Vec<_> = q.pcm.iter().map(|v| v[i..end].to_vec()).collect();
                values.extend(t.process(&channels, q.last && end == len)?);
            }
        } else {
            values = q.pcm.into_iter().next().unwrap()
        }
        self.received += len;
        self.touched = Instant::now();
        let mut history = vec![];
        let count = values.len();
        for (i, x) in values.into_iter().enumerate() {
            let v = x * self.gain;
            self.frames += 1;
            self.peak = self.peak.max(v.abs());
            self.partial += v * v;
            self.energy += v * v;
            let part = (self.frames - 1) % self.n + 1;
            if part == self.n || q.last && i + 1 == count {
                let avg = self.partial / part as f64;
                self.lo = self.lo.min(avg);
                self.hi = self.hi.max(avg);
                history.push(db(avg));
                self.partial = 0.;
            }
        }
        Ok(
            json!({"schema":"roomtone.stream/1","unit":self.unit,"samples":self.frames,"input_frames":self.received,"rate":48000,"window_frames":self.n,"history":history,"leq":db(self.energy/self.frames.max(1) as f64),"sample_peak":db(self.peak*self.peak),"min":db(self.lo),"max":db(self.hi),"full_scale":self.peak_input>=1.,"prediction":self.transfer.is_some(),"paths":self.transfer.as_ref().map(|t|t.rays),"physical_tail_frames":self.transfer.as_ref().map(|t|t.last_delay),"last":q.last}),
        )
    }
}
pub fn handle(bytes: &[u8]) -> Answer<Value> {
    let q: Packet = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    if !(12..=80).contains(&q.stream.len()) {
        return Err("无效流标识".into());
    }
    let mut live = LIVE.lock().map_err(|_| "请重启服务")?;
    live.retain(|_, s| s.touched.elapsed().as_secs() < 90);
    let id = q.stream.clone();
    if q.cancel {
        live.remove(&id);
        return Ok(json!({"cancelled":true}));
    }
    if let Some(start) = q.start {
        if live.contains_key(&id) || live.len() >= 4 || !q.pcm.is_empty() || q.offset != 0 || q.last
        {
            return Err("流已存在、启动参数错误或超过并发限制".into());
        }
        let session = Session::new(start)?;
        live.insert(id, session);
        return Ok(json!({"ready":true,"max_frames":BLOCK*4}));
    }
    let sess = live.get_mut(&id).ok_or("录音会话已结束或过期")?;
    let last = q.last;
    let r = sess.read(q);
    if last || r.is_err() {
        live.remove(&id);
    }
    r
}
#[test]
fn fragmented_meter() {
    let run = |x: Value| handle(x.to_string().as_bytes());
    let id = "fixture-abc-12345";
    run(json!({"stream":id,"start":{"rate":48000,"window_ms":50}})).unwrap();
    let first = run(json!({"stream":id,"offset":0,"pcm":[vec![0.5;1601]]})).unwrap();
    assert_eq!(first["history"], json!([]));
    let v = run(json!({"stream":id,"offset":1601,"pcm":[vec![0.;850]],"last":true})).unwrap();
    assert_eq!(v["samples"], 2451);
    assert!(v["min"].is_null());
    assert!((v["leq"].as_f64().unwrap() - 10. * (1601f64 / 2451. / 4.).log10()).abs() < 1e-11);
    assert!(run(json!({"stream":id,"offset":2451,"pcm":[[1]]})).is_err());
}
