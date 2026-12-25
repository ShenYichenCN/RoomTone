//! Reciprocal energy estimator, port of RoomTone 3 transport.js and folded-loss.js.
//! Never feeds the geometric SPL grid. Only mixed paths and specular orders >4.
use crate::{algorithm::polar, geometry::dot, model::*};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    array::from_fn as arr,
    f64::consts::{LN_10, PI},
};
const LOW: [usize; 3] = [0, 3, 4];
const HIGH: [usize; 3] = [1, 2, 5];
type Tile = [i32; 3];
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    pub rays: usize,
    pub orders: usize,
    pub seconds: f64,
    #[serde(default)]
    pub seed: u32,
}
impl Config {
    pub fn frames(&self, scene: &Scene) -> Answer<usize> {
        if !(16..=8192).contains(&self.rays)
            || !(5..=96).contains(&self.orders)
            || !(0.1..=4.).contains(&self.seconds)
        {
            return Err("输运范围 16–8192 射线，5–96 阶，0.1–4 s".into());
        }
        let work = self.rays * self.orders * (1 + scene.screens.len() * self.orders);
        if work > 32_000_000 {
            return Err("折叠路径工作量过大，减少隔断、射线或阶数".into());
        }
        if scene.algorithms.len() != 5 {
            return Err("统计输运要求早期镜像连续启用至 4 阶".into());
        }
        Ok((self.seconds * 48000.).round() as usize)
    }
}
struct Random(u32);
impl Random {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6d2b79f5);
        let mut x = self.0;
        x = (x ^ (x >> 15)).wrapping_mul(x | 1);
        x ^= x.wrapping_add((x ^ (x >> 7)).wrapping_mul(x | 61));
        (x ^ (x >> 14)) as f64 / 4294967296.
    }
}
fn count(k: usize) -> usize {
    if k == 0 { 1 } else { 4 * k * k + 2 }
}
pub(crate) fn tile(k: usize, i: usize) -> Tile {
    let k = k as i32;
    if i < 2 {
        return [if i == 0 { -k } else { k }, 0, 0];
    }
    let h = k.min(((1. + ((i - 1) as f64).sqrt()) * 0.5) as i32);
    let u = i as i32 - 2 - 4 * h * (h - 1);
    let v = u % (4 * h);
    let a = v % h;
    let (y, z) = [(h - a, a), (-a, h - a), (a - h, -a), (a, a - h)][(v / h) as usize];
    [if u >= 4 * h { h - k } else { k - h }, y, z]
}
fn delta(t: Tile, size: V, to: V, from: V) -> V {
    arr(|i| {
        let a = t[i];
        (if a % 2 == 0 {
            a as f64 * size[i] + to[i]
        } else {
            (a + 1) as f64 * size[i] - to[i]
        }) - from[i]
    })
}
fn reversed(t: Tile, d: V) -> V {
    arr(|i| if t[i] % 2 == 0 { -d[i] } else { d[i] })
}
fn margin(s: V, p: V) -> f64 {
    (0..3)
        .map(|i| p[i].min(s[i] - p[i]))
        .fold(f64::INFINITY, f64::min)
        .powi(2)
}
struct Geometry<'a> {
    lost: std::cell::Cell<[usize; 3]>,
    s: V,
    boxes: Vec<(&'a Screen, V)>,
    reflect: [V; 6],
    scatter: [f64; 6],
}
impl Geometry<'_> {
    fn lost_band(&self, i: usize) {
        let mut v = self.lost.get();
        v[i] += 1;
        self.lost.set(v)
    }
    fn segment(&self, a: V, b: V, e: &mut V, prior: u32) -> u32 {
        let mut next = 0;
        for (j, (screen, gain)) in self.boxes.iter().enumerate() {
            if !screen.crosses(a, b) {
                continue;
            }
            if prior & (1 << j) == 0 {
                for i in 0..3 {
                    let before = e[i];
                    e[i] *= gain[i];
                    if before > 0. && e[i] == 0. {
                        self.lost_band(i)
                    }
                }
            }
            let local = screen.local(b);
            if (0..3).all(|i| local[i].abs() <= screen.size[i] / 2. + 1e-12) {
                next |= 1 << j
            }
        }
        next
    }
    fn fold(&self, mut a: V, mut v: V, e: &mut V, mut mask: u32) {
        if self.boxes.is_empty() {
            return;
        }
        let mut next: V = arr(|i| {
            if v[i] == 0. {
                f64::INFINITY
            } else {
                ((if v[i] > 0. { self.s[i] } else { 0. }) - a[i]) / v[i]
            }
        });
        let step: V = arr(|i| self.s[i] / v[i].abs());
        let mut u = 0.;
        loop {
            let t = next.into_iter().fold(1., f64::min);
            let b = arr(|i| {
                if next[i] <= t + 1e-14 {
                    next[i] += step[i];
                    v[i] = -v[i];
                    if v[i] < 0. { self.s[i] } else { 0. }
                } else {
                    a[i] + (t - u) * v[i]
                }
            });
            if t > u {
                mask = self.segment(a, b, e, mask)
            }
            if t >= 1. || *e == [0.; 3] {
                break;
            }
            u = t;
            a = b;
        }
    }
    fn loss(&self, t: Tile) -> (V, f64) {
        let mut power = [1.; 3];
        let mut keep = 1.;
        for i in 0..3 {
            let n = t[i].abs();
            for (face, m) in [
                (LOW[i], n / 2 + if t[i] < 0 { n % 2 } else { 0 }),
                (HIGH[i], n / 2 + if t[i] > 0 { n % 2 } else { 0 }),
            ] {
                keep *= (1. - self.scatter[face]).powi(m);
                for (v, r) in power.iter_mut().zip(self.reflect[face]) {
                    *v *= r.powi(m)
                }
            }
        }
        (power, keep)
    }
}
#[derive(Clone, Copy, Default)]
struct Hit {
    pos: V,
    energy: V,
    face: usize,
    mask: u32,
    length: f64,
}
pub fn render(scene: &Scene, cfg: &Config, ch: &mut [Vec<f64>; 2]) -> Value {
    let src = &scene.sources[0];
    let mic = &scene.receivers[0];
    let s = scene.room.size;
    let n = ch[0].len();
    let max = cfg.orders;
    let rays = cfg.rays;
    let env = scene.environment();
    let limit = n as f64 / 48000. * env.speed_m_s;
    let scatter: [f64; 6] = arr(|f| scene.material(&scene.room.walls[f]).unwrap().scatter);
    let uneven = scatter.iter().any(|&v| v != scatter[0]);
    let sc = if uneven {
        scatter.iter().sum::<f64>() / 6.
    } else {
        scatter[0]
    };
    // Keep the sampling proposal away from rounded 0/1 at heterogeneous
    // extremes. Physical weights continue to use unmodified face data.
    let sc = if uneven {
        sc.clamp(f64::EPSILON, 1. - f64::EPSILON)
    } else {
        sc
    };
    let log = (-sc).ln_1p();
    let geom = Geometry {
        lost: Default::default(),
        s,
        scatter,
        reflect: crate::analysis::absorption(scene)
            .2
            .map(|a| a.map(|x| 1. - x)),
        boxes: scene
            .screens
            .iter()
            .filter_map(|o| {
                let tl = scene.material(&o.material)?.tl_db;
                (tl != [0.; 3]).then(|| (o, tl.map(|x| 10f64.powf(-x / 10.))))
            })
            .collect(),
    };
    let gain: V = arr(|i| 10f64.powf((src.level_db + src.spectrum_db[i]) / 10.));
    let a = margin(s, mic.pos);
    let forward = a / (a + margin(s, src.pos));
    let mut truncated = false;
    let mut start: Option<f64> = None;
    let mut totals = [[0.; 3]; 2];
    let mut orders = vec![[0.; 3]; max + 1];
    let mut early = [[0.; 3]; 5];
    let mut mirror = [0.; 3];
    let mut mixed = [0.; 3];
    let mut hist = vec![(n, [0.; 3]); n.div_ceil(96)];
    let mut record = |k: usize, d: f64, mut energy: V, side: usize, p: V, q: V, mask: u32| {
        if d >= limit {
            truncated = true;
            return;
        }
        geom.fold(p, q, &mut energy, mask);
        let w = [forward, 1. - forward, 1.][side];
        let ms = 1000. * d / env.speed_m_s;
        let frame = ((ms * 48.).ceil() as usize).min(n - 1);
        let bin = &mut hist[frame / 96];
        bin.0 = bin.0.min(frame);
        for i in 0..3 {
            let v = energy[i] * (-LN_10 * 0.1 * d * env.air_db_m[i]).exp();
            let deposit = v * w * gain[i];
            if energy[i] > 0. && w > 0. && deposit == 0. {
                geom.lost_band(i)
            }
            bin.1[i] += deposit;
            if k <= 4 {
                early[k][i] += v * w;
                continue;
            }
            if v > 0. {
                start = Some(start.map_or(ms, |t| t.min(ms)))
            }
            if side == 2 {
                mirror[i] += v;
                totals[0][i] += v;
                totals[1][i] += v
            } else {
                totals[side][i] += v;
                mixed[i] += v * w
            }
            orders[k][i] += v * w;
        }
    };
    let mut random = Random(0x2893a5 ^ cfg.seed);
    for k in 5..=max {
        let size = count(k);
        let ns = rays.min(size);
        for i in 0..ns {
            let mut t = tile(
                k,
                if ns == size {
                    i
                } else {
                    ((i as f64 + random.next()) * size as f64 / ns as f64) as usize
                },
            );
            if src.pos > mic.pos {
                for v in &mut t {
                    if *v % 2 == 0 {
                        *v = -*v
                    }
                }
            }
            let (loss, keep) = geom.loss(t);
            if keep == 0. {
                continue;
            }
            let q = delta(t, s, src.pos, mic.pos);
            let d = dot(q, q).sqrt();
            let dir = q.map(|x| x / d);
            let tx = polar(Some(&src.device), reversed(t, dir));
            let rx = polar(Some(&mic.device), dir);
            let w = keep * size as f64 / (ns as f64 * d * d);
            record(
                k,
                d,
                arr(|i| w * loss[i] * (tx[i] * rx[i]).powi(2)),
                2,
                mic.pos,
                q,
                0,
            );
        }
    }
    let mut cut = false;
    let mut paths = Vec::new();
    let mut hits = vec![Hit::default(); max + 1];
    let patches: Vec<_> = scene
        .physics
        .iter()
        .flat_map(|x| &x.patches)
        .map(|p| (p, scene.material(&p.material).unwrap().alpha))
        .collect();
    let base: [V; 6] = arr(|f| scene.material(&scene.room.walls[f]).unwrap().alpha);
    for (side, (from, to, tx, rx)) in [
        (src.pos, mic.pos, &src.device, &mic.device),
        (mic.pos, src.pos, &mic.device, &src.device),
    ]
    .into_iter()
    .enumerate()
    {
        if sc == 0. {
            break;
        }
        for ri in 0..rays {
            let key = (ri + 1) as u32;
            let mut rng = Random(0x524f4f4d ^ cfg.seed ^ key.wrapping_mul(2654435761));
            let key = cfg.seed ^ key.wrapping_mul(2246822519);
            let mut conn = Random(0x39a5c31b ^ key);
            let mut pre = Random(0x73ad1b ^ key);
            let z = 1. - 2. * (ri as f64 + 0.5) / rays as f64;
            let r = (1. - z * z).sqrt();
            let phi = ri as f64 * (PI * (3. - 5f64.sqrt())) + cfg.seed as f64 * 1.46291808e-9;
            let mut dir = [r * phi.cos(), r * phi.sin(), z];
            let mut last = 0;
            hits[0] = Hit {
                pos: from,
                energy: polar(Some(tx), dir).map(|v| v * v),
                ..Default::default()
            };
            if hits[0].energy == [0.; 3] {
                continue;
            }
            for j in 1..=max {
                let old = hits[j - 1];
                let mut dt = f64::INFINITY;
                let mut axis = 0;
                for i in 0..3 {
                    if dir[i].abs() < 1e-14 {
                        continue;
                    }
                    let t = ((if dir[i] > 0. { s[i] } else { 0. }) - old.pos[i]) / dir[i];
                    if t > 0. && t < dt {
                        dt = t;
                        axis = i
                    }
                }
                let length = old.length + dt;
                if length >= limit {
                    cut = true;
                    break;
                }
                let f = if dir[axis] > 0. {
                    HIGH[axis]
                } else {
                    LOW[axis]
                };
                let pos = arr(|i| {
                    if i == axis {
                        if dir[i] > 0. { s[i] } else { 0. }
                    } else {
                        (old.pos[i] + dt * dir[i]).clamp(0., s[i])
                    }
                });
                if (0..3).any(|i| i != axis && (pos[i] == 0. || pos[i] == s[i])) {
                    break;
                }
                let uv = uv_axes(f);
                let alpha = patches
                    .iter()
                    .rev()
                    .find(|(p, _)| {
                        p.face == f
                            && (0..2)
                                .all(|i| (pos[uv[i]] - p.center[i]).abs() <= p.size[i] / 2. + 1e-9)
                    })
                    .map_or(base[f], |x| x.1);
                let mut energy = arr(|i| old.energy[i] * (1. - alpha[i]));
                let mask = geom.segment(old.pos, pos, &mut energy, old.mask);
                hits[j] = Hit {
                    pos,
                    energy,
                    mask,
                    face: f,
                    length,
                };
                last = j;
                if rng.next() < scatter[f] {
                    let u = rng.next();
                    let angle = 2. * PI * rng.next();
                    let r = u.sqrt();
                    dir[axis] = (if f == HIGH[axis] { -1. } else { 1. }) * (1. - u).sqrt();
                    dir[(axis + 1) % 3] = r * angle.cos();
                    dir[(axis + 2) % 3] = r * angle.sin()
                } else {
                    dir[axis] *= -1.
                }
            }
            if side == 0 && last > 0 && (ri + 1) * 64 / rays != ri * 64 / rays {
                paths.push(
                    hits[..=last.min(11)]
                        .iter()
                        .map(|h| h.pos)
                        .collect::<Vec<_>>(),
                )
            }
            for k in 1..=max {
                let rand = if k <= 4 { &mut pre } else { &mut conn };
                let u = rand.next();
                let mix = -(log * k as f64).exp_m1();
                let l = if uneven && u < 0.25 {
                    (4. * u * k as f64) as usize
                } else {
                    let u = if uneven { (u - 0.25) / 0.75 } else { u };
                    (((-u * mix).ln_1p() / log) as usize).min(k - 1)
                };
                let j = k - l;
                if j > last {
                    continue;
                }
                let h = hits[j];
                let f = h.face;
                let axis = f / 2;
                let size = count(l);
                let t = tile(l, (rand.next() * size as f64) as usize);
                let (loss, keep) = geom.loss(t);
                let share = if uneven {
                    scatter[f] * keep / (0.25 / k as f64 + 0.75 * sc * (log * l as f64).exp() / mix)
                } else {
                    mix
                };
                if share <= 0. {
                    continue;
                }
                let q = delta(t, s, to, h.pos);
                let height = q[axis] * (if f == HIGH[axis] { -1. } else { 1. });
                if height <= 0. {
                    continue;
                }
                let d = dot(q, q).sqrt();
                let receiver = polar(Some(rx), reversed(t, q.map(|x| x / d)));
                let w = share * size as f64 * 4. * height / (rays as f64 * d * d * d);
                record(
                    k,
                    h.length + d,
                    arr(|i| w * h.energy[i] * receiver[i].powi(2) * loss[i]),
                    side,
                    h.pos,
                    q,
                    h.mask,
                );
            }
        }
    }
    truncated |= cut;
    // Air and source gain are already in the bins. Each band/ear conserves
    // bin energy before crossover. There is no extra Eyring tail.
    let mut noise = Random(0x3522dd ^ cfg.seed);
    let mut state = [[0.; 4]; 2];
    let lo = 1. - (-2. * PI * 350. / 48000.).exp();
    let hi = 1. - (-2. * PI * 2200. / 48000.).exp();
    let mut frames = [[[0.; 3]; 2]; 96];
    let mut hist_total = [0.; 3];
    let mut synthesized = [[0.; 3]; 2];
    for (j, (first, energy)) in hist.into_iter().enumerate() {
        let offset = j * 96;
        let end = n.min(offset + 96);
        frames.fill([[0.; 3]; 2]);
        if first < end {
            for b in 0..3 {
                hist_total[b] += energy[b];
                let amp = (energy[b] / (end - first) as f64).sqrt();
                for frame in &mut frames[first - offset..end - offset] {
                    for ear in 0..2 {
                        frame[ear][b] = if noise.next() < 0.5 { -amp } else { amp };
                        synthesized[ear][b] += amp * amp;
                    }
                }
            }
        }
        for i in offset..end {
            for ear in 0..2 {
                let [l, m, h] = frames[i - offset][ear];
                let a = &mut state[ear];
                a[0] += lo * (l - a[0]);
                a[1] += lo * (m - a[1]);
                a[2] += hi * (m - a[2]);
                a[3] += hi * (h - a[3]);
                let fade = if truncated && n - i <= 1440 {
                    0.5 - 0.5 * (PI * (n - 1 - i) as f64 / 1440.).cos()
                } else {
                    1.
                };
                ch[ear][i] += (a[0] + 0.75 * (a[2] - a[1]) + h - a[3]) * fade;
            }
        }
    }
    let difference: V = arr(|i| {
        let x = totals[0][i];
        let y = totals[1][i];
        if x + y == 0. {
            0.
        } else {
            2. * (x - y).abs() / (x + y)
        }
    });
    json!({"schema":"roomtone.transport/1.0","settings":cfg,"forward":forward,"earlyByOrder":early,"byOrder":orders,"mirror":mirror,"scattered":mixed,"estimates":totals,"directional_relative_gap":difference,"truncated":truncated,"late_start_ms":start,"rays":paths,"bin_energy":hist_total,"before_crossover":synthesized,"face_scatter":scatter,"order_limited":true,"screen_air_underflows":geom.lost.get()})
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn complete_lattice_shells() {
        for k in 0..=32 {
            let mut set = std::collections::HashSet::new();
            for i in 0..count(k) {
                let p = tile(k, i);
                assert_eq!(
                    p.iter().map(|x| x.unsigned_abs() as usize).sum::<usize>(),
                    k
                );
                assert!(set.insert(p));
            }
        }
    }
}
