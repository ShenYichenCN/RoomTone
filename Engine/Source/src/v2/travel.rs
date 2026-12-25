//! Monotone retarded-time roots for a moving monopole and moving receiver.
use super::{numeric::*, *};
use serde::Deserialize;
use serde_json::{Value, json};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Key {
    pub time_s: f64,
    pub pos_m: Point,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Motion {
    pub environment: Atmosphere,
    pub source: Vec<Key>,
    pub receiver: Vec<Key>,
    pub sample_rate_hz: usize,
    pub start_s: f64,
    pub frames: usize,
    pub hz: f64,
}
pub(super) fn velocity(a: &Key, b: &Key) -> Point {
    mul(sub(b.pos_m, a.pos_m), 1. / (b.time_s - a.time_s))
}
pub(super) fn check(v: &[Key], speed: f64) -> Result<()> {
    count(v.len(), 2, 65536, "track")?;
    for p in v {
        scalar(p.time_s, -1e5, 1e5, "timestamp")?;
        if !finite(p.pos_m) || norm(p.pos_m) > 1e5 {
            return Err("invalid position".into());
        }
    }
    for a in v.windows(2) {
        if a[1].time_s - a[0].time_s < 1e-6 || norm(velocity(&a[0], &a[1])) >= 0.95 * speed {
            return Err("timestamps must increase, motion must remain below Mach 0.95".into());
        }
    }
    Ok(())
}
pub(super) fn at(v: &[Key], t: f64) -> (Point, Point) {
    let j = v.partition_point(|p| p.time_s <= t).clamp(1, v.len() - 1);
    let a = &v[j - 1];
    let d = velocity(a, &v[j]);
    (add(a.pos_m, mul(d, t - a.time_s)), d)
}
pub fn solve(q: Motion, c: &Context) -> Result<Value> {
    let air = q.environment.derive(c)?;
    let speed = air.speed_m_s;
    check(&q.source, speed)?;
    check(&q.receiver, speed)?;
    count(q.frames, 1, 200000, "frames")?;
    count(q.sample_rate_hz, 8000, 192000, "rate")?;
    scalar(q.hz, 1., 0.499 * q.sample_rate_hz as f64, "frequency")?;
    c.memory(q.frames * 1500)?;
    c.begin(q.frames);
    let mut rows = vec![];
    let mut peak = 0f64;
    for i in 0..q.frames {
        c.work(65 * (1 + q.source.len().ilog2() as u64))?;
        let t = q.start_s + i as f64 / q.sample_rate_hz as f64;
        scalar(
            t,
            q.receiver[0].time_s,
            q.receiver.last().unwrap().time_s,
            "receiver time",
        )?;
        let (r, vr) = at(&q.receiver, t);
        let mut lo = q.source[0].time_s;
        let mut hi = t.min(q.source.last().unwrap().time_s);
        let residual = |u: f64| dist(r, at(&q.source, u).0) - speed * (t - u);
        if hi < lo || residual(lo) > 1e-8 || residual(hi) < -1e-8 {
            return Err("source history does not bracket emission".into());
        }
        for _ in 0..56 {
            let mid = (lo + hi) * 0.5;
            if residual(mid) < 0. {
                lo = mid
            } else {
                hi = mid
            }
        }
        let u = (lo + hi) * 0.5;
        let (s, vs) = at(&q.source, u);
        let d = dist(r, s);
        if d < 1e-4 {
            return Err("source at receiver".into());
        }
        let direction = mul(sub(s, r), 1. / d);
        let ratio = (speed + dot(direction, vr)) / (speed + dot(direction, vs));
        if q.hz * ratio >= 0.5 * q.sample_rate_hz as f64 {
            return Err("unsupported: Doppler exceeds Nyquist".into());
        }
        peak = peak.max(residual(u).abs());
        rows.push(json!({"delay_samples":(t-u)*q.sample_rate_hz as f64,"emission_s":u,"observed_hz":q.hz*ratio,"arrival":direction,"spreading_per_m":amp(-air.loss(q.hz)*d)/d}));
        c.step(1);
    }
    if peak > 1e-6 {
        return Err("nonconvergence: retarded-time residual".into());
    }
    c.used("subsonic-direct-retarded-time@1");
    c.limit("Per-frame direct path in still air, linear trajectory segments, right derivative at knots. Geometric spreading only, no convective amplitude, wind or reflected Doppler.");
    Ok(json!({"air":air,"max_residual_m":peak,"frames":rows}))
}
