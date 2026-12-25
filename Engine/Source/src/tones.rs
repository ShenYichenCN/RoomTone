use crate::{Control, algorithm::Kernel, model::*};
use serde::Deserialize;
use serde_json::{Value, json};
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Field {
    pub scene: Scene,
    #[serde(default)]
    pub optimize: bool,
    #[serde(default)]
    pub objective: Objective,
    pub rho: f64,
    pub drives: Vec<Drive>,
    pub n: usize,
    pub z: f64,
    pub history: Vec<[f64; 2]>,
}
#[derive(Clone, Copy, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Objective {
    #[default]
    Minimum,
    Uniformity,
}
pub use crate::response::Drive;
use crate::response::{phasor, prepare, rays};
fn db(x: f64) -> Option<f64> {
    (x > 0.).then(|| 10. * x.log10())
}
fn mix(base: f64, x: f64, y: f64, r: f64) -> f64 {
    (1. - r) * base + r * (x * x + y * y)
}
pub const CANDIDATES: usize = 16;
pub fn run(q: Field, c: &Control) -> Answer<Value> {
    if q.optimize && matches!(q.objective, Objective::Uniformity) && q.scene.receivers.len() < 2 {
        return Err("均匀度优化至少需要两个听点".into());
    }
    let mut out = evaluate(&q, c, false)?;
    if !q.optimize {
        return Ok(out);
    }
    let count = q.scene.receivers.len();
    let levels = |v: &Value| -> Vec<f64> {
        v["rows"]
            .as_array()
            .unwrap()
            .iter()
            .take(count)
            .flat_map(|r| {
                r["bands"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|b| b["z"].as_f64().unwrap_or(-300.))
            })
            .collect()
    };
    let baseline = levels(&out);
    let minimum = |v: &[f64]| v.iter().copied().fold(f64::INFINITY, f64::min);
    let spread = |v: &[f64]| -> V {
        std::array::from_fn(|i| {
            let vals: Vec<_> = v.iter().skip(i).step_by(3).copied().collect();
            vals.iter().copied().fold(f64::NEG_INFINITY, f64::max) - minimum(&vals)
        })
    };
    let score = |v: &[f64]| match q.objective {
        Objective::Minimum => minimum(v),
        Objective::Uniformity => -spread(v).into_iter().fold(0., f64::max),
    };
    let mut best = baseline.clone();
    let mut plan = q.clone();
    let mut trials = 0;
    for idx in 0..q.drives.len() {
        let seed = plan.clone();
        for op in 0..CANDIDATES {
            c.check()?;
            let mut candidate = seed.clone();
            let a = &mut candidate.scene.sources[idx];
            let d = &mut candidate.drives[idx];
            let sign = if op % 2 == 0 { 1. } else { -1. };
            match op {
                0 | 1 => a.pos[0] += sign * 0.25,
                2 | 3 => a.pos[1] += sign * 0.25,
                4 | 5 => a.device.yaw = (a.device.yaw + sign * 15.).rem_euclid(360.),
                6 | 7 => d.delay += sign * 0.25,
                8 | 9 => d.delay += sign * 1.,
                10 => d.invert = !d.invert,
                12 | 13 => a.device.yaw = (a.device.yaw + sign * 5.).rem_euclid(360.),
                14 | 15 => a.device.yaw = (a.device.yaw + sign * 10.).rem_euclid(360.),
                _ => {
                    a.pos[0] += 0.25;
                    a.device.yaw = (a.device.yaw + 15.).rem_euclid(360.);
                    d.delay += 0.25
                }
            }
            if !(0. ..=1000.).contains(&d.delay) || candidate.scene.validate().is_err() {
                c.done.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                continue;
            }
            let result = evaluate(&candidate, c, true)?;
            trials += 1;
            c.done.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let scores = levels(&result);
            if score(&scores) > score(&best) + 0.1
                && !scores.contains(&-300.)
                && scores.iter().zip(&baseline).all(|(a, b)| a + 1. >= *b)
            {
                best = scores;
                plan = candidate
            }
        }
    }
    out["optimization"] = json!({"spread_before":spread(&baseline),"spread_after":spread(&best),"before":baseline,"after":best,"trials":trials,"settings":plan.scene.sources.iter().zip(&plan.drives).map(|(a,d)|json!([a.id,a.pos,a.device.yaw,d.delay,d.invert])).collect::<Vec<_>>()});
    Ok(out)
}
fn evaluate(input: &Field, c: &Control, trial: bool) -> Answer<Value> {
    let mut q = input.clone();
    let s = &mut q.scene;
    prepare(s, &mut q.drives)?;
    if !(0. ..=1.).contains(&q.rho)
        || !(2..=64).contains(&q.n)
        || !(0.15..=s.room.size[2] - 0.15).contains(&q.z)
        || q.drives.len() != s.sources.len()
        || s.receivers.is_empty()
        || s.receivers.len() * s.sources.len() > 512
        || q.history.len() > 4096
        || s.sources.len() * (q.n * q.n + s.receivers.len()) > 20000
    {
        return Err("检查相关系数、声源、听点、采样规模与高度".into());
    }
    let k = Kernel::new(s)?;
    let mut probe = s.receivers[0].clone();
    probe.device.pattern = "omni".into();
    let mut points: Vec<_> = s.receivers.iter().map(|r| r.pos).collect();
    for i in 0..if trial { 0 } else { q.n * q.n } {
        points.push([
            0.151 + (i % q.n) as f64 * (s.room.size[0] - 0.302) / (q.n - 1) as f64,
            0.151 + (i / q.n) as f64 * (s.room.size[1] - 0.302) / (q.n - 1) as f64,
            q.z,
        ]);
    }
    use std::sync::atomic::Ordering::Relaxed;
    if !trial {
        c.total.store(
            points.len()
                + if q.optimize {
                    CANDIDATES * q.drives.len()
                } else {
                    0
                },
            Relaxed,
        );
    }
    let mut rows = vec![];
    for pos in points {
        c.check()?;
        let mut paths = vec![];
        if s.screens.iter().any(|a| a.inside(pos)) {
            rows.push(json!({"pos":pos,"invalid":"screen","bands":[],"sweep":[]}));
            c.done.fetch_add(1, Relaxed);
            continue;
        }
        probe.pos = pos;
        k.sample(pos, Some(&probe), Some(&mut paths));
        let propagation = paths
            .iter()
            .zip(&q.drives)
            .zip(&s.sources)
            .map(|((p, d), a)| rays(a, d, p, pos, k.derived))
            .collect::<Answer<Vec<_>>>()?;
        let mut bands = vec![];
        let mut sweep = vec![];
        if !trial && rows.len() < s.receivers.len() {
            for step in 0..=398 {
                c.check()?;
                let f = if step == 0 {
                    20.
                } else {
                    20. + step as f64 * 10.
                };
                let (mut x, mut y, mut base) = (0., 0., 0.);
                let mut sources = vec![];
                for path in &propagation {
                    let (u, v) = phasor(path, f);
                    sources.push([
                        db(u * u + v * v),
                        if u == 0. && v == 0. {
                            None
                        } else {
                            Some(v.atan2(u).to_degrees())
                        },
                    ]);
                    x += u;
                    y += v;
                    base += u * u + v * v;
                }
                let power = mix(base, x, y, q.rho);
                sweep.push(json!([
                    f,
                    db(power),
                    db(power / base),
                    sources,
                    base > 0. && power < base * 0.25
                ]));
            }
        }
        for (i, hz) in HZ.into_iter().enumerate() {
            let (mut x, mut y, mut base) = (0., 0., 0.);
            let mut vectors = vec![];
            let mut parts = vec![];
            for (p, path) in paths.iter().zip(&propagation) {
                let (u, v) = phasor(path, hz as f64);
                vectors.push((u, v));
                x += u;
                y += v;
                base += u * u + v * v;
                parts.push(json!([
                    db(u * u + v * v),
                    (u != 0. || v != 0.).then(|| v.atan2(u).to_degrees()),
                    p.direct.geometric_m,
                    path[0].delay_s * 1000.
                ]));
            }
            let power = mix(base, x, y, q.rho);
            let (a, b) = [(-16.1, -0.2), (0., 0.), (1., -0.8)][i];
            let level = db(power);
            let flipped: Vec<_> = vectors
                .iter()
                .map(|&(u, v)| db(mix(base, x - 2. * u, y - 2. * v, q.rho)))
                .collect();
            bands.push(json!({"flip":flipped,"z":level,"a":level.map(|l|l+a),"c":level.map(|l|l+b),"delta":db(power/base),"parts":parts,"peak":level.filter(|_|q.rho==1.||paths.len()==1).map(|l|l+10.*2f64.log10())}));
        }
        rows.push(json!({"pos":pos,"bands":bands,"sweep":sweep}));
        if !trial {
            c.done.fetch_add(1, Relaxed);
        }
    }
    let (mut t, mut e) = (0., 0.);
    let mut envelopes = vec![];
    let mut state = [0.; 2];
    for [sec, l] in q.history {
        if !(0.001..=86400.).contains(&sec) || l.abs() > 500. {
            return Err("工况记录超限".into());
        }
        let energy = 10f64.powf(l / 10.);
        for (i, tau) in [0.125, 1.].into_iter().enumerate() {
            state[i] = if t == 0. {
                energy
            } else {
                state[i] * (-sec / tau).exp() - energy * (-sec / tau).exp_m1()
            };
        }
        t += sec;
        envelopes.push([t, db(state[0]).unwrap(), db(state[1]).unwrap()]);
        e += sec * 10f64.powf(l / 10.);
    }
    Ok(
        json!({"schema":"roomtone.tones/1","inputs":q.drives.iter().map(|d|json!([d.id,d.origin,d.condition])).collect::<Vec<_>>(),"prediction":true,"rows":rows,"frequency_hz":HZ,"environment":k.derived,"envelopes":envelopes,"leq":db(e/t)}),
    )
}
#[test]
fn correlation() {
    assert_eq!(mix(2., 2., 0., 1.), 4.);
    assert_eq!(mix(2., 0., 0., 1.), 0.);
    assert_eq!(mix(2., 2., 0., 0.), 2.);
    assert_eq!(mix(2., 2., 0., 0.5), 3.);
}
