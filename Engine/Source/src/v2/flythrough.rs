//! Bounded block rendering. Absolute sample indices make random access and
//! concatenation independent of host callback boundaries. All allocations off callback.
use super::{numeric::*, travel::Key, *};
use serde::Deserialize;
use serde_json::{Value, json};
use std::f64::consts::PI;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Voice {
    pub source: Vec<Key>,
    pub samples: Vec<f64>,
    pub start_frame: i64,
    pub gain_db: f64,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Render {
    pub environment: Atmosphere,
    pub size_m: Point,
    pub reflection: [f64; 6],
    pub reference_hz: f64,
    pub reference: String,
    pub receiver: Vec<Key>,
    #[serde(default)]
    pub pose: device::Pose,
    pub sample_rate_hz: usize,
    pub first_frame: i64,
    pub frames: usize,
    pub voices: Vec<Voice>,
}
fn mirror(mut p: Point, wall: usize, size: Point) -> Point {
    if wall < 6 {
        let (a, high) = crate::model::FACES[wall];
        p[a] = if high { 2. * size[a] } else { 0. } - p[a]
    }
    p
}
fn point(track: &[Key], t: f64) -> (Point, Point) {
    if t < track[0].time_s {
        return (track[0].pos_m, [0.; 3]);
    }
    if t >= track.last().unwrap().time_s {
        return (track.last().unwrap().pos_m, [0.; 3]);
    }
    travel::at(track, t)
}
fn path(track: &[Key], t: f64, rx: Point, v: Point, speed: f64) -> Result<(f64, Point, f64, f64)> {
    // Find last knot whose wavefront has arrived. Extend endpoints at rest.
    let j = track.partition_point(|p| dist(p.pos_m, rx) <= speed * (t - p.time_s));
    let p = &track[j.saturating_sub(1)];
    let vs = if j == 0 || j == track.len() {
        [0.; 3]
    } else {
        travel::velocity(p, &track[j])
    };
    // d = |s(t)-r - vs*d/c|, with s(t) extrapolated on the emission segment.
    let w = add(sub(p.pos_m, rx), mul(vs, t - p.time_s));
    let beta = mul(vs, 1. / speed);
    let h = dot(w, beta);
    let a = 1. - dot(beta, beta);
    let d = ((h * h + a * dot(w, w)).sqrt() - h) / a;
    if d < 1e-4 || !d.is_finite() {
        return Err("unsupported: receiver too close to moving source".into());
    }
    let direction = mul(sub(w, mul(beta, d)), 1. / d);
    let ratio = (speed + dot(direction, v)) / (speed + dot(direction, vs));
    let err = (dist(point(track, t - d / speed).0, rx) - d).abs();
    Ok((d, direction, ratio, err))
}
// Symmetric Hann-windowed sinc with a local bandwidth limit for approaching paths.
fn read(x: &[f64], idx: f64, ratio: f64) -> f64 {
    const R: i64 = 12;
    let k = idx.floor() as i64;
    if k < -R || k >= x.len() as i64 + R {
        return 0.;
    }
    let cutoff = 1. / ratio.max(1.);
    if cutoff == 1. && (idx - idx.round()).abs() < 1e-10 {
        return x.get(idx.round() as i64 as usize).copied().unwrap_or(0.);
    }
    let mut sum = 0.;
    let mut mass = 0.;
    for j in k - R + 1..=k + R {
        let d = PI * (idx - j as f64);
        let w = (0.5 + 0.5 * (d / R as f64).cos())
            * if d.abs() < 1e-12 {
                cutoff
            } else {
                (cutoff * d).sin() / d
            };
        sum += w * x.get(j as usize).copied().unwrap_or(0.);
        mass += w;
    }
    sum / mass
}
pub fn run(q: Render, c: &Context) -> Result<Value> {
    let air = q.environment.derive(c)?;
    let speed = air.speed_m_s;
    count(q.voices.len(), 1, 32, "voices")?;
    count(q.frames, 1, 262144, "frames per block")?;
    count(q.sample_rate_hz, 8000, 192000, "sample rate")?;
    let fs = q.sample_rate_hz as f64;
    scalar(q.reference_hz, 1., fs * 0.499, "reference frequency")?;
    scalar(q.first_frame as f64, -1e10, 1e10, "first frame")?;
    for l in q.size_m {
        scalar(l, 0.01, 10000., "dimension")?
    }
    for r in q.reflection {
        scalar(r, -1., 1., "reflection")?
    }
    q.pose.check()?;
    text(&q.reference, "reflection provenance")?;
    c.source(&q.reference);
    let check = |t: &[Key]| -> Result<()> {
        travel::check(t, speed)?;
        if t.iter()
            .any(|k| (0..3).any(|a| k.pos_m[a] <= 0. || k.pos_m[a] >= q.size_m[a]))
        {
            return Err("track must be inside room".into());
        }
        Ok(())
    };
    check(&q.receiver)?;
    let loss = air.loss(q.reference_hz);
    let paths = 1 + q.reflection.iter().filter(|&&r| r != 0.).count();
    c.memory(
        q.frames * 640
            + q.voices
                .iter()
                .map(|v| v.samples.len() * 8 + v.source.len() * paths * 48)
                .sum::<usize>(),
    )?;
    let mut channels = vec![];
    for voice in &q.voices {
        check(&voice.source)?;
        scalar(voice.start_frame as f64, -1e10, 1e10, "source start")?;
        scalar(voice.gain_db, -180., 80., "gain")?;
        count(voice.samples.len(), 1, 2_000_000, "input frames")?;
        if voice.samples.iter().any(|s| !s.is_finite() || s.abs() > 1.) {
            return Err("normalized mono PCM required".into());
        }
        for wall in 0..=6 {
            let gain = if wall == 6 { 1. } else { q.reflection[wall] } * amp(voice.gain_db);
            if gain == 0. {
                continue;
            }
            let track = voice
                .source
                .iter()
                .map(|p| Key {
                    time_s: p.time_s,
                    pos_m: mirror(p.pos_m, wall, q.size_m),
                })
                .collect::<Vec<_>>();
            channels.push((voice, track, gain));
        }
    }
    c.memory(
        q.frames * 640
            + channels.iter().map(|(_, t, _)| t.len() * 48).sum::<usize>()
            + q.voices.iter().map(|v| v.samples.len() * 8).sum::<usize>(),
    )?;
    c.begin(q.frames);
    let mut output = Vec::with_capacity(q.frames);
    let mut err = 0f64;
    let mut peak = 0f64;
    let mut ratio_min = f64::MAX;
    let mut ratio_max = 0f64;
    let mut arrivals = vec![];
    for i in 0..q.frames {
        if i % 128 == 0 {
            c.work(((q.frames - i).min(128) * channels.len() * 128) as u64)?;
        }
        let frame = q.first_frame + i as i64;
        let t = frame as f64 / fs;
        let (r, v) = point(&q.receiver, t);
        let mut y = [0.; 4];
        for (voice, track, gain) in &channels {
            let (d, u, ratio, res) = path(track, t, r, v, speed)?;
            if i == 0 {
                arrivals.push(d * fs / speed)
            }
            err = err.max(res);
            ratio_min = ratio_min.min(ratio);
            ratio_max = ratio_max.max(ratio);
            let s = read(
                &voice.samples,
                (frame - voice.start_frame) as f64 - d * fs / speed,
                ratio,
            );
            let [front, left, up] = q.pose.local(u);
            let a = s * gain * amp(-d * loss) / d;
            for (z, g) in y.iter_mut().zip([1., left, up, front]) {
                *z += a * g
            }
        }
        for z in y {
            if !z.is_finite() {
                return Err("numeric: invalid audio sample".into());
            }
            peak = peak.max(z.abs());
        }
        output.push(y);
        if (i + 1) % 128 == 0 {
            c.step(128)
        }
    }
    c.step(q.frames % 128);
    if err > 1e-6 {
        return Err("nonconvergence: inconsistent reflected retarded time".into());
    }
    if ratio_max > 1.5 || ratio_min < 0.67 {
        c.problem("large time scaling: verify alias rejection with band-limited inputs")
    }
    if peak > 1. {
        c.warn("output exceeds full scale; reduce gain before playback")
    }
    c.used("retarded-image-foa@1");
    c.limit("Offline blocks, ACN/SN3D W Y Z X local front-left-up. Omnidirectional sources, stationary receiver orientation. Linear motion held outside track; zero PCM padding. Direct plus first-order specular rectangular images, real pressure reflection and air loss at reference frequency. No partitions, diffraction, convective gain, HRTF, late reverb or hardware timing validation.");
    Ok(
        json!({"first_frame":q.first_frame,"sample_rate_hz":q.sample_rate_hz,"speed_m_s":speed,"frames":q.frames,"foa_wyzx":output,"max_abs":peak,"max_residual_m":err,"doppler_ratio":[ratio_min,ratio_max],"first_delays_samples":arrivals}),
    )
}
