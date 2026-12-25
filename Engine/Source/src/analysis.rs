//! Experimental analysis. Never add statistical energy to the geometric grid.
use crate::{Control, model::*, solve};
use serde::Deserialize;
use serde_json::{Value, json};
use std::f64::consts::{LN_10, PI};

pub fn reverberation(scene: &Scene) -> Answer<V> {
    scene.validate()?;
    let (area, absorbed, _) = absorption(scene);
    let env = scene.environment();
    let volume = scene.room.size.iter().product::<f64>();
    Ok(std::array::from_fn(|i| {
        let loss = -area * (-(absorbed[i] / area).min(1.)).ln_1p()
            + 4. * volume * env.air_db_m[i] * LN_10 / 10.;
        if loss == 0. {
            30.
        } else {
            (24. * LN_10 * volume / (env.speed_m_s * loss)).min(30.)
        }
    }))
}
pub(crate) fn absorption(scene: &Scene) -> (f64, V, [V; 6]) {
    let mut faces = [[0.; 3]; 6];
    let size = scene.room.size;
    let mut area = 0.;
    let mut absorbed = [0.; 3];
    for (f, face) in faces.iter_mut().enumerate() {
        let axes = uv_axes(f);
        let base = scene.material(&scene.room.walls[f]).unwrap();
        let patches: Vec<_> = scene
            .physics
            .iter()
            .flat_map(|e| &e.patches)
            .filter(|p| p.face == f)
            .collect();
        let edges = |i: usize| {
            let limit = size[axes[i]];
            let mut a = vec![0., limit];
            for p in &patches {
                for k in [-0.5, 0.5] {
                    a.push((p.center[i] + k * p.size[i]).clamp(0., limit))
                }
            }
            a.sort_by(f64::total_cmp);
            a.dedup();
            a
        };
        let x = edges(0);
        let y = edges(1);
        area += size[axes[0]] * size[axes[1]];
        for u in x.windows(2) {
            for v in y.windows(2) {
                let mid = [(u[0] + u[1]) / 2., (v[0] + v[1]) / 2.];
                let m = patches
                    .iter()
                    .rev()
                    .find(|p| (0..2).all(|i| (p.center[i] - mid[i]).abs() <= p.size[i] / 2. + 1e-9))
                    .map_or(base, |p| scene.material(&p.material).unwrap());
                for ((a, cell), b) in absorbed.iter_mut().zip(face.iter_mut()).zip(m.alpha) {
                    *cell += (u[1] - u[0]) * (v[1] - v[0]) * b;
                    *a += (u[1] - u[0]) * (v[1] - v[0]) * b;
                }
            }
        }
        *face = face.map(|x| (x / (size[axes[0]] * size[axes[1]])).clamp(0., 1.));
    }
    (area, absorbed, faces)
}
fn modes(size: V, c: f64, s: V, r: V) -> Vec<Value> {
    let step = size.map(|x| c / 2. / x);
    let hi = step.map(|x| (180. / x).floor() as usize);
    let mut rows = Vec::new();
    for x in 0..=hi[0] {
        for y in 0..=hi[1] {
            for z in 0..=hi[2] {
                let ix = [x, y, z];
                let d: V = std::array::from_fn(|i| ix[i] as f64 * step[i]);
                let hz = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
                if hz > 0. && hz <= 180. {
                    rows.push((hz, ix))
                }
            }
        }
    }
    rows.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    rows.into_iter()
        .take(30)
        .map(|(hz, index)| {
            let mut coupling = 1.;
            let mut n = 0;
            for i in 0..3 {
                if index[i] > 0 {
                    n += 1;
                    let k = PI * index[i] as f64 / size[i];
                    coupling *= (k * s[i]).cos() * (k * r[i]).cos()
                }
            }
            if coupling.abs() < 1e-14 {
                coupling = 0.
            }
            json!({"hz":hz,"index":index,"type":(["","轴向","切向","斜向"][n]),"coupling":coupling})
        })
        .collect()
}
fn fit(edc: &[f64], fs: f64, last: usize, upper: f64, lower: f64) -> Option<f64> {
    let start = edc[0] * 10f64.powf(upper / 10.);
    let stop = edc[0] * 10f64.powf(lower / 10.);
    let first = edc[..=last].iter().position(|&e| e <= start)?;
    let (mut n, mut mean, mut yy, mut xy, mut top, mut bottom) = (0., 0., 0., 0., 0., 0.);
    for &e in &edc[first..=last] {
        if e < stop || e <= 0. {
            break;
        }
        let db = 10. * (e / edc[0]).log10();
        if n == 0. {
            top = db
        }
        bottom = db;
        let delta = db - mean;
        xy += n * 0.5 * delta;
        n += 1.;
        mean += delta / n;
        yy += delta * (db - mean)
    }
    if n < 8. || top - bottom < 0.9 * (upper - lower) || yy <= 0. {
        return None;
    }
    let xx = n * (n * n - 1.) / 12.;
    let slope = xy / xx;
    if slope >= 0. || xy * xy / (xx * yy) < 0.95 || -slope * ((last - first + 1) as f64 - n) < 10. {
        return None;
    }
    Some(-60. / (slope * fs))
}
fn metrics(l: &[f64], r: &[f64], fs: f64, ms: f64) -> Value {
    let start = (ms * fs / 1000. + 1e-8).floor() as usize;
    if start >= l.len() {
        return Value::Null;
    }
    let n = l.len() - start;
    let cut = |v: f64| (((ms + v) * fs / 1000. - 1e-8).ceil() as usize).saturating_sub(start);
    let mut edc = vec![0.; n + 1];
    let mut early = [0., 0.];
    let stops = [cut(50.), cut(80.)];
    let mut last = 0;
    for i in (0..n).rev() {
        let j = start + i;
        let e = l[j] * l[j] + r[j] * r[j];
        if e > 0. {
            last = last.max(i)
        }
        edc[i] = edc[i + 1] + e;
        for b in 0..2 {
            if i < stops[b] {
                early[b] += e
            }
        }
    }
    let clarity = |b: usize| -> Option<f64> {
        let a = early[b];
        let t = *edc.get(stops[b])?;
        (a.min(t) > 1e-16 * a.max(t)).then(|| 10. * (a / t).log10())
    };
    let d50 = (edc[0] > 0. && stops[0] <= n).then(|| early[0] / edc[0]);
    json!({"edt":fit(&edc,fs,last,0.,-10.),"t20":fit(&edc,fs,last,-5.,-25.),"c50":clarity(0),"c80":clarity(1),"d50":d50})
}
fn spectrum(l: &[f64], r: &[f64], fs: f64) -> Vec<Value> {
    let high = (fs / 2.).min(20000.);
    let stop = l
        .iter()
        .zip(r)
        .rposition(|(a, b)| *a != 0. || *b != 0.)
        .map_or(0, |x| x + 1);
    let start = l[..stop]
        .iter()
        .zip(&r[..stop])
        .position(|(a, b)| *a != 0. || *b != 0.)
        .unwrap_or(0);
    let l = &l[start..stop];
    let r = &r[start..stop];
    (0..192)
        .map(|i| {
            let hz = if i == 191 {
                high
            } else {
                20. * (high / 20.).powf(i as f64 / 191.)
            };
            let (sin, cos) = (2. * PI * hz / fs).sin_cos();
            let power = |channel: &[f64]| {
                let (mut a, mut b) = (0., 0.);
                for &x in channel {
                    let v = x + 2. * cos * a - b;
                    b = a;
                    a = v;
                }
                (a - cos * b).powi(2) + (sin * b).powi(2)
            };
            json!({"hz":hz,"db":10.*((power(l)+power(r))/2.).max(1e-16).log10()})
        })
        .collect()
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Wave {
    left: Vec<f64>,
    right: Vec<f64>,
    fs: u32,
    #[serde(default)]
    direct_ms: Option<f64>,
    onset_mode: Option<String>,
}
fn inspect(w: &Wave) -> Answer<Value> {
    if w.left.len() != w.right.len()
        || w.left.is_empty()
        || w.left.len() > 480000
        || !(8000..=96000).contains(&w.fs)
        || !w
            .left
            .iter()
            .chain(&w.right)
            .all(|v| v.is_finite() && v.abs() <= 1e12)
    {
        return Err("IR 双通道等长，1–480000 帧，8–96 kHz，幅值不超过 1e12".into());
    }
    let fs = w.fs as f64;
    let onset = crate::onset::inspect(&w.left, &w.right, fs);
    let choice = w.onset_mode.as_deref().unwrap_or("manual");
    let ms = match choice {
        "manual" => w.direct_ms.ok_or("缺少 direct_ms")?,
        "candidate" | "legacy" => {
            onset[choice].as_f64().ok_or("静音无法自动判断起点")? * 1000. / fs
        }
        _ => return Err("起点模式 manual / candidate / legacy".into()),
    };
    range(ms, 0., (w.left.len() - 1) as f64 * 1000. / fs, "起点 ms")?;
    let windows = [1., 0.75, 0.5].map(|a| {
        let n = (w.left.len() as f64 * a) as usize;
        metrics(&w.left[..n], &w.right[..n], fs, ms)
    });
    Ok(
        json!({"schema":"roomtone.ir/1.0","fs":w.fs,"frames":w.left.len(),"direct_ms":ms,"onset":onset,"onset_mode":choice,"metrics":windows[0],"windows":windows,"spectrum":spectrum(&w.left,&w.right,fs)}),
    )
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    scene: Scene,
    source: String,
    receiver: String,
    #[serde(default)]
    fast: bool,
    transport: Option<crate::transport::Config>,
    scatter_override: Option<f64>,
}
fn analyze(mut req: Request) -> Answer<Value> {
    let s = &mut req.scene;
    s.validate()?;
    if let Some(x) = req.scatter_override {
        range(x, 0., 1., "全局散射")?;
        for m in &mut s.materials {
            m.scatter = x
        }
    }
    let src = s
        .sources
        .iter()
        .find(|x| x.id == req.source)
        .ok_or("找不到声源")?
        .clone();
    let rx = s
        .receivers
        .iter()
        .find(|x| x.id == req.receiver)
        .ok_or("找不到听点")?
        .clone();
    s.grid = None;
    s.sources = vec![src.clone()];
    s.receivers = vec![rx.clone()];
    let out = solve(s.clone(), &Control::default())?;
    let pair = &out.pairs[0];
    let fs = 48000.;
    let end = pair
        .early
        .iter()
        .fold(pair.direct.delay_ms, |t, p| t.max(p.delay_ms));
    let n = (((end + 17.) * fs / 1000.).ceil() as usize).max(4800);
    let n = if let Some(cfg) = &req.transport {
        let size = cfg.frames(s)?;
        if size < n {
            return Err(format!("输运窗口过短，完整早期声至少需要 {} 帧", n));
        }
        size
    } else {
        n
    };
    let yaw = rx.device.yaw.to_radians();
    let mut channels = [vec![0.; n], vec![0.; n]];
    let mut dry = [vec![0.; n], vec![0.; n]];
    let mut arrivals = Vec::new();
    for p in std::iter::once(&pair.direct).chain(&pair.early) {
        let target = if arrivals.is_empty() {
            &mut dry
        } else {
            &mut channels
        };
        let q = p
            .bounces
            .last()
            .map(|b| b.point)
            .or(p.via)
            .unwrap_or(src.pos);
        let v = crate::geometry::unit(rx.pos, q);
        let pan = (v[0] * yaw.cos() + v[1] * yaw.sin()).clamp(-1., 1.);
        let itd = 0.00065 * pan;
        let shadow = 0.82 + 0.18 * (1. - pan.abs()).sqrt();
        arrivals.push(json!({"ms":p.delay_ms,"pan":pan,"pressure":p.pressure,"hits":p.hits,"diagnostics":p.diagnostics}));
        for (ear, a) in target.iter_mut().enumerate() {
            let far = if ear == 0 { pan > 0. } else { pan < 0. };
            let sample = (p.delay_ms / 1000. + if far { itd.abs() } else { 0. }) * fs;
            let ix = sample.floor() as usize;
            let frac = sample.fract();
            let (mut lp, mut hp) = (0., 0.);
            let k1 = 1. - (-2. * PI * 350. / fs).exp();
            let k2 = 1. - (-2. * PI * 2200. / fs).exp();
            for j in 0..576 {
                let x = match j {
                    0 => 1. - frac,
                    1 => frac,
                    _ => 0.,
                };
                lp += k1 * (x - lp);
                hp += k2 * (x - hp);
                a[ix + j] += if far { shadow } else { 1. }
                    * (lp * p.pressure[0] + (hp - lp) * p.pressure[1] + (x - hp) * p.pressure[2]);
            }
        }
    }
    let transport = req
        .transport
        .as_ref()
        .map(|cfg| crate::transport::render(s, cfg, &mut channels));
    let energy = |x: &[Vec<f64>; 2]| x.iter().flatten().map(|a| a * a).sum::<f64>();
    let direct = energy(&dry);
    let wet = energy(&channels);
    let drr = (direct > 0. && wet > 0.).then(|| 10. * (direct.log10() - wet.log10()));
    for (x, y) in channels.iter_mut().flatten().zip(dry.iter().flatten()) {
        *x += *y;
    }
    let [left, right] = channels;
    let w = Wave {
        left,
        right,
        fs: 48000,
        direct_ms: Some(pair.direct.delay_ms),
        onset_mode: None,
    };
    let mut ans = json!({"schema":"roomtone.analysis/1.0","source":src.id,"receiver":rx.id,"fs":48000,"scope":"finite early paths only","arrivals":arrivals});
    ans["scatter_override"] = json!(req.scatter_override);
    ans["response_energy"] = json!({"dry":direct,"wet":wet});
    if let Some(info) = transport {
        ans["scope"] = json!("finite early + reciprocal order-limited transport");
        ans["transport"] = info;
        ans["drr_db"] = json!(drr);
    }
    if !req.fast {
        let beam: Vec<_> = (-180..=180)
            .map(|angle| {
                let a = (src.device.yaw + angle as f64).to_radians();
                let p = src.device.pitch.to_radians();
                let horizontal = crate::algorithm::polar(
                    Some(&src.device),
                    [a.sin() * p.cos(), -a.cos() * p.cos(), p.sin()],
                );
                let a = src.device.yaw.to_radians();
                let p = (src.device.pitch + angle as f64).to_radians();
                let vertical = crate::algorithm::polar(
                    Some(&src.device),
                    [a.sin() * p.cos(), -a.cos() * p.cos(), p.sin()],
                );
                json!({"angle":angle,"horizontal":horizontal,"vertical":vertical})
            })
            .collect();
        ans["beam"] = json!(beam);
        ans["rt60_s"] = json!(reverberation(s)?);
        ans["modes"] = json!(modes(
            s.room.size,
            s.environment().speed_m_s,
            src.pos,
            rx.pos
        ));
        ans["ir"] = inspect(&w)?;
    }
    ans["left"] = json!(w.left);
    ans["right"] = json!(w.right);
    Ok(ans)
}
pub fn handle(body: &[u8], ir: bool) -> Answer<Value> {
    if ir {
        inspect(&serde_json::from_slice(body).map_err(|e| e.to_string())?)
    } else {
        analyze(serde_json::from_slice(body).map_err(|e| e.to_string())?)
    }
}
