//! Neumann cuboid Green function. Subtract a Yukawa resolvent and two
//! derivatives before modal truncation (absolutely summable O(k_n^-8) tail).
use super::{Context, Result, geo::World, numeric::*};
use serde::Deserialize;
use serde_json::{Value, json};
use std::f64::consts::{PI, TAU};

pub(crate) fn eligible(w: &World, f: f64) -> bool {
    let r = &w.s.room;
    let Some(walls) = &r.walls else { return false };
    if !(r.patches.is_empty() && r.screens.is_empty() && r.partitions.is_empty()) {
        return false;
    }
    walls.iter().all(|id| {
        let m = w.s.materials.iter().find(|m| &m.id == id).unwrap();
        m.assembly.is_none()
            && m.at(f, 1., w.air)
                .is_ok_and(|b| (b.specular - ONE).norm() < 1e-12 && b.transmission.norm() < 1e-12)
    })
}
fn frequencies(size: Point, index: [usize; 3], speed: f64) -> f64 {
    norm(std::array::from_fn(|i| {
        index[i] as f64 * speed / (2. * size[i])
    }))
}
fn enumerate(size: Point, max_hz: f64, speed: f64, cap: usize) -> Result<[usize; 3]> {
    let n = size.map(|x| (2. * max_hz * x / speed).floor() as usize);
    if n.iter()
        .try_fold(1usize, |a, &b| a.checked_mul(b.saturating_add(1)))
        .is_none_or(|x| x > cap)
    {
        return Err("budget: modal box too large for cut-off".into());
    }
    Ok(n)
}
pub(crate) fn coupling(size: Point, j: [usize; 3], s: Point, r: Point) -> f64 {
    (0..3)
        .map(|i| {
            let k = PI * j[i] as f64 / size[i];
            (k * s[i]).cos() * (k * r[i]).cos()
        })
        .product()
}
/// Coefficients sum the infinite space and all its reflected screened copies.
fn screened(size: Point, s: Point, r: Point, kappa: f64, c: &Context) -> Result<[f64; 3]> {
    let mut v = [0.; 3];
    // r >= (order-3) min(L)/sqrt(3); kappa min(L)=5
    for n in 0..=18 {
        let count = if n == 0 { 1 } else { 4 * n * n + 2 };
        c.work(count as u64)?;
        for idx in 0..count {
            let t = crate::transport::tile(n, idx);
            let image = std::array::from_fn(|i| {
                if t[i] % 2 == 0 {
                    t[i] as f64 * size[i] + s[i]
                } else {
                    (t[i] + 1) as f64 * size[i] - s[i]
                }
            });
            let d = dist(image, r);
            if d < 1e-6 {
                return Err("coincident modal singularity".into());
            }
            let e = (-kappa * d).exp();
            v[0] += e / d;
            v[1] += e / (2. * kappa);
            v[2] += e * (1. + kappa * d) / (8. * kappa.powi(3));
        }
    }
    Ok(v)
}
pub(crate) fn green(w: &World, s: Point, r: Point, f: f64, c: &Context) -> Result<(C, f64, usize)> {
    let size = w.s.room.size_m;
    let speed = w.air.speed_m_s;
    let min = size.into_iter().fold(f64::INFINITY, f64::min);
    let level = c.options.level;
    let base = f.max(speed / min);
    let cutoff = level.pick([2.5, 3., 4.]) * base;
    let refined = cutoff * level.pick([1.25, 1.5, 2.]);
    let n = enumerate(size, refined, speed, 2_000_000)?;
    let kappa = 5. / min;
    let k = C::new(
        TAU * f / speed,
        -w.air.loss(f) * std::f64::consts::LN_10 / 20.,
    );
    let a = k * k + kappa * kappa;
    let coeff = screened(size, s, r, kappa, c)?;
    let mut total = coeff[0] + a * coeff[1] + a * a * coeff[2];
    let mut tail = ZERO;
    let mut used = 0;
    let scale = 4. * PI / w.volume.unwrap();
    for x in 0..=n[0] {
        c.work(((n[1] + 1) * (n[2] + 1)) as u64)?;
        for y in 0..=n[1] {
            for z in 0..=n[2] {
                let j = [x, y, z];
                let hz = frequencies(size, j, speed);
                if hz > refined {
                    break;
                }
                let kn2 = (TAU * hz / speed).powi(2);
                let den = kn2 - k * k;
                if den.norm() < (kn2 + 1.) * 1e-12 {
                    return Err("nonconvergence: lossless Neumann pole".into());
                }
                let mult = (1usize << j.iter().filter(|&&i| i != 0).count()) as f64;
                let part =
                    scale * mult * coupling(size, j, s, r) * (a / (kn2 + kappa * kappa)).powi(3)
                        / den;
                total += part;
                if hz > cutoff {
                    tail += part
                }
                used += 1;
            }
        }
    }
    if !total.is_finite() {
        return Err("numeric: modal overflow".into());
    }
    Ok((total, tail.norm() / total.norm().max(1e-15), used))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModeQuery {
    pub scene: super::Scene,
    pub max_hz: f64,
    #[serde(default)]
    pub include_dc: bool,
}
pub fn list(q: ModeQuery, c: &Context) -> Result<Value> {
    let w = World::new(&q.scene, c)?;
    if q.scene.room.walls.is_none() {
        return Err("unsupported: analytical modes require cuboid".into());
    }
    if !eligible(&w, q.max_hz) {
        c.warn("modes are rigid empty-box reference values only; actual lining and interior objects omitted")
    }
    scalar(q.max_hz, 1., 20000., "max_hz")?;
    let size = q.scene.room.size_m;
    let n = enumerate(size, q.max_hz, w.air.speed_m_s, 1_000_000)?;
    let pairs = q.scene.sources.len() * q.scene.receivers.len();
    let total = n.iter().map(|x| x + 1).product::<usize>();
    c.work((total * pairs) as u64)?;
    c.memory(total.saturating_mul(800 + 48 * pairs))?;
    let mut rows = vec![];
    for x in 0..=n[0] {
        c.check()?;
        for y in 0..=n[1] {
            for z in 0..=n[2] {
                let j = [x, y, z];
                let hz = frequencies(size, j, w.air.speed_m_s);
                if hz > q.max_hz {
                    break;
                }
                if hz == 0. && !q.include_dc {
                    continue;
                }
                let values: Vec<_> = q
                    .scene
                    .sources
                    .iter()
                    .flat_map(|s| {
                        q.scene
                            .receivers
                            .iter()
                            .map(move |r| coupling(size, j, s.pos_m, r.pos_m))
                    })
                    .collect();
                rows.push((hz,json!({"index":j,"hz":hz,"class":(["uniform","axial","tangential","oblique"][j.iter().filter(|&&i|i>0).count()]),"source_major_coupling":values})));
            }
        }
    }
    rows.sort_by(|a, b| a.0.total_cmp(&b.0));
    c.used("neumann-modes@2");
    c.limit("eigenfrequencies and unnormalized pressure mode products for an ideal rigid box");
    let mut v = json!({"air":w.air,"count":rows.len()});
    v["modes"] = Value::Array(rows.into_iter().map(|v| v.1).collect());
    Ok(v)
}
