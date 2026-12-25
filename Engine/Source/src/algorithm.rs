use crate::{compat::*, geometry::*, model::*};
use serde::Serialize;
pub const DIRECT: &str = "direct@1";
pub const IMAGE2: &str = "image2@1";
pub const IMAGE3: &str = "image3@1";
pub const IMAGE4: &str = "image4@1";
pub const IMAGE: &str = "image1@1";
#[derive(Clone, Copy, Serialize, Debug)]
pub struct Registration {
    pub id: &'static str,
    pub owns: &'static str,
    pub order: u8,
    pub status: &'static str,
}
pub const REGISTRY: [Registration; 5] = [
    Registration {
        id: DIRECT,
        owns: "specular/0",
        order: 0,
        status: "Experimental",
    },
    Registration {
        id: IMAGE,
        owns: "specular/1",
        order: 1,
        status: "Experimental",
    },
    Registration {
        id: IMAGE2,
        owns: "specular/2",
        order: 2,
        status: "Experimental",
    },
    Registration {
        id: IMAGE3,
        owns: "specular/3",
        order: 3,
        status: "Experimental",
    },
    Registration {
        id: IMAGE4,
        owns: "specular/4",
        order: 4,
        status: "Experimental",
    },
];
pub fn plan(ids: &[String]) -> Answer<Vec<Registration>> {
    let mut order = vec![];
    for id in ids {
        let r = REGISTRY
            .iter()
            .find(|x| x.id == id)
            .ok_or_else(|| format!("未启用的算法 {id:.48}"))?;
        if order.iter().any(|x: &Registration| x.owns == r.owns) {
            return Err("同一阶声能不能重复登记".into());
        }
        order.push(*r);
    }
    order.sort_by_key(|x| x.order);
    if order.first().map(|r| r.id) != Some(DIRECT) {
        return Err("必须启用 direct@1".into());
    }
    if order
        .iter()
        .enumerate()
        .any(|(i, r)| usize::from(r.order) != i)
    {
        return Err("镜像反射必须从一阶起连续启用".into());
    }
    Ok(order)
}
pub(crate) fn direction(yaw: f64, pitch: f64) -> V {
    let (s, c) = yaw.to_radians().sin_cos();
    let (t, d) = pitch.to_radians().sin_cos();
    [s * d, -c * d, t]
}
pub(crate) fn polar(dev: Option<&Device>, v: V) -> V {
    let Some(d) = dev else { return [1.; 3] };
    if d.pattern == "omni" || dot(v, v) == 0. {
        return [1.; 3];
    }
    let c = dot(direction(d.yaw, d.pitch), v).clamp(-1., 1.);
    match d.pattern.as_str() {
        "super" => [0.37 + 0.63 * c; 3],
        "speaker" if c <= 0. => [0.; 3],
        "speaker" => {
            let h = dot(direction(d.yaw + 90., 0.), v);
            let z = dot(direction(d.yaw, d.pitch + 90.), v);
            let axis = |v: f64, w: f64| {
                (c / c.hypot(v)).powf(0.5_f64.ln() / (w.to_radians() * 0.5).cos().ln())
            };
            std::array::from_fn(|i| axis(h, d.horizontal[i]) * axis(z, d.vertical[i]))
        }
        _ => [0.5 + 0.5 * c; 3],
    }
}
#[derive(Debug, Serialize, Clone)]
pub struct Bounce {
    pub face: usize,
    pub point: V,
    pub patch: Option<String>,
    pub material: String,
    pub reflection: V,
}
#[derive(Debug, Serialize, Clone)]
pub struct Diagnostic {
    pub hz: u32,
    pub code: &'static str,
    pub log_pressure_db: f64,
}
#[derive(Debug, Serialize, Clone)]
pub struct Path {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub diagnostics: Vec<Diagnostic>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub bounces: Vec<Bounce>,
    pub face: Option<usize>,
    pub via: Option<V>,
    pub geometric_m: f64,
    pub model_m: f64,
    pub delay_ms: f64,
    pub spreading: f64,
    pub hits: u32,
    pub loss_db: V,
    pub pressure: V,
}
#[derive(Debug, Serialize, Clone)]
pub struct Pair {
    pub source: String,
    pub receiver: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contribution: Option<Power>,
    pub direct: Path,
    pub early: Vec<Path>,
}
#[derive(Default, Debug, Serialize, Clone, Copy)]
pub struct Power {
    pub direct: V,
    pub early: V,
    pub total: V,
}
impl Power {
    fn add(&mut self, order: u8, p: V) {
        let dst = if order == 0 {
            &mut self.direct
        } else {
            &mut self.early
        };
        for i in 0..3 {
            dst[i] += p[i] * p[i];
        }
        self.total = std::array::from_fn(|i| self.direct[i] + self.early[i]);
    }
}
pub struct Kernel<'a> {
    pub scene: &'a Scene,
    pub regs: Vec<Registration>,
    pub derived: crate::environment::Derived,
    pub grid_underflow: std::sync::atomic::AtomicUsize,
    tiles: Vec<[i32; 3]>,
    tl: Vec<V>,
    wall: [V; 6],
}
impl<'a> Kernel<'a> {
    pub fn new(scene: &'a Scene) -> Answer<Self> {
        scene.validate()?;
        let tl = scene
            .screens
            .iter()
            .map(|s| scene.material(&s.material).unwrap().tl_db)
            .collect();
        let wall = std::array::from_fn(|i| {
            let m = scene.material(&scene.room.walls[i]).unwrap();
            m.alpha.map(|x| ((1. - x) * (1. - m.scatter)).sqrt())
        });
        let regs = plan(&scene.algorithms)?;
        let n = regs.len() as i32 - 1;
        let mut tiles = vec![];
        for order in 3..=n {
            for x in -order..=order {
                for y in -order..=order {
                    let z = order - x.abs() - y.abs();
                    if z >= 0 {
                        tiles.push([x, y, z])
                    }
                    if z > 0 {
                        tiles.push([x, y, -z])
                    }
                }
            }
        }
        Ok(Self {
            tiles,
            scene,
            derived: scene.environment(),
            regs,
            grid_underflow: Default::default(),
            tl,
            wall,
        })
    }

    fn image(&self, mut q: V, f: usize) -> V {
        let (a, hi) = FACES[f];
        q[a] = (if hi { 2. * self.scene.room.size[a] } else { 0. }) - q[a];
        q
    }
    // Intersect an unfolded image ray with the open finite rectangle. Exclude
    // simultaneous edge/corner contacts with no well-defined reflection order.
    fn hit(&self, p: V, image: V, f: usize) -> Option<V> {
        let (a, hi) = FACES[f];
        let d = sub(image, p);
        let bound = if hi { self.scene.room.size[a] } else { 0. };
        if d[a].abs() < 1e-12 {
            return None;
        }
        let t = (bound - p[a]) / d[a];
        if !(0. < t && t < 1.) {
            return None;
        }
        let mut q: V = std::array::from_fn(|i| p[i] + d[i] * t);
        q[a] = bound;
        uv_axes(f)
            .iter()
            .all(|&i| q[i] > 0. && q[i] < self.scene.room.size[i])
            .then_some(q)
    }
    // Third/fourth order. Each integer tile is visited exactly once. Trace
    // receiver -> image across cell seams, then reverse the physical vertices.
    fn folded(&self, src: V, rx: V, tile: [i32; 3], nodes: &mut [(usize, V); 4]) -> usize {
        let size = self.scene.room.size;
        let image = std::array::from_fn(|i| {
            let t = tile[i];
            if t % 2 == 0 {
                f64::from(t) * size[i] + src[i]
            } else {
                f64::from(t + 1) * size[i] - src[i]
            }
        });
        let ray = sub(image, rx);
        let length = dot(ray, ray).sqrt();
        let mut cuts = [(0., 0usize, 0i32); 4];
        let mut n = 0;
        for (axis, &step) in tile.iter().enumerate() {
            for k in 0..step.abs() {
                let edge = if step > 0 { k + 1 } else { -k };
                let u = (f64::from(edge) * size[axis] - rx[axis]) / ray[axis];
                if !(0. < u && u < 1.) {
                    return 0;
                }
                cuts[n] = (u, axis, edge);
                n += 1;
            }
        }
        cuts[..n].sort_unstable_by(|a, b| b.0.total_cmp(&a.0));
        let tol = 64. * f64::EPSILON * size.into_iter().fold(length, f64::max);
        for (j, &(u, axis, edge)) in cuts[..n].iter().enumerate() {
            if j > 0 && (cuts[j - 1].0 - u) * length <= tol {
                return 0;
            }
            let high = edge % 2 != 0;
            let face = if high {
                [1, 2, 5][axis]
            } else {
                [0, 3, 4][axis]
            };
            let q = std::array::from_fn(|i| {
                if i == axis {
                    return if high { size[i] } else { 0. };
                }
                let x = rx[i] + u * ray[i];
                let t = (x / size[i]).floor();
                let v = x - t * size[i];
                (if (t as i32) % 2 == 0 { v } else { size[i] - v }).clamp(0., size[i])
            });
            nodes[j] = (face, q);
        }
        // When two bounces almost coincide, subtracting their rounded world
        // coordinates can dominate the direction error. Keep the two planes
        // and the common tangent fixed, reconstruct the free normal offsets.
        // Accept only roundoff-sized changes; never merge or move a hit off a face.
        for j in 1..n {
            let (_, a, _) = cuts[j - 1];
            let (_, b, _) = cuts[j];
            if a == b || (cuts[j - 1].0 - cuts[j].0) * length > length * f64::EPSILON.cbrt() * 2. {
                continue;
            }
            let k = 3 - a - b;
            if ray[k].abs() < length * 0.01 {
                continue;
            }
            let prev = nodes[j - 1].1;
            let cur = nodes[j].1;
            let dt = (prev[k] - cur[k]).abs() / ray[k].abs();
            let offset = |base: f64, axis: usize| {
                if base == 0. {
                    dt * ray[axis].abs()
                } else {
                    size[axis] - dt * ray[axis].abs()
                }
            };
            let qa = offset(prev[a], a);
            let qb = offset(cur[b], b);
            if qa > 0.
                && qa < size[a]
                && qb > 0.
                && qb < size[b]
                && (qa - cur[a]).abs().max((qb - prev[b]).abs()) <= tol
            {
                nodes[j].1[a] = qa;
                nodes[j - 1].1[b] = qb;
            }
        }
        n
    }
    fn surface(&self, f: usize, q: V, details: bool, bounces: &mut Vec<Bounce>) -> V {
        let Some(env) = &self.scene.physics else {
            return self.wall[f];
        };
        let axes = uv_axes(f);
        let patch = env.patches.iter().rev().find(|p| {
            p.face == f && (0..2).all(|i| (q[axes[i]] - p.center[i]).abs() <= p.size[i] / 2. + 1e-9)
        });
        let base = &self.scene.room.walls[f];
        let mat = patch.map_or(base, |p| &p.material);
        let r = if patch.is_some() {
            let scatter = self.scene.material(base).unwrap().scatter;
            self.scene
                .material(mat)
                .unwrap()
                .alpha
                .map(|a| ((1. - a) * (1. - scatter)).sqrt())
        } else {
            self.wall[f]
        };
        if details {
            bounces.push(Bounce {
                face: f,
                point: q,
                material: mat.clone(),
                patch: patch.map(|p| p.id.clone()),
                reflection: r,
            })
        }
        r
    }
    pub(crate) fn path(
        &self,
        s: &Source,
        p: V,
        rec: Option<&Device>,
        nodes: &[(usize, V)],
        details: bool,
    ) -> Path {
        let room = &self.scene.room;
        let [x, y, z] = s.pos;
        let [xx, yy, zz] = p;
        let [a, b, c] = room.size;
        let face = nodes.first().map(|x| x.0);
        let via = nodes.first().map(|x| x.1);
        let mut bounces = Vec::new();
        let mut wall = [1.; 3];
        let mut img = s.pos;
        for &(f, q) in nodes {
            img = self.image(img, f);
            let r = self.surface(f, q, details, &mut bounces);
            for i in 0..3 {
                wall[i] *= r[i];
            }
        }
        let (d, model, delay, spread) = if nodes.is_empty() {
            let r = direct_v1(RoomtoneDirectInputV1 {
                size_x_m: a,
                size_y_m: b,
                size_z_m: c,
                source_x_m: x,
                source_y_m: y,
                source_z_m: z,
                listener_x_m: xx,
                listener_y_m: yy,
                listener_z_m: zz,
                temperature_c: room.temperature_c,
            })
            .expect("validated point");

            (
                r.geometric_distance_m,
                r.model_distance_m,
                r.delay_ms,
                r.relative_pressure,
            )
        } else {
            let ray = sub(img, p);
            let d = dot(ray, ray).sqrt();
            (d, d, d / self.derived.speed_m_s * 1000., 1. / d.max(0.7))
        };
        let emit = polar(Some(&s.device), unit(s.pos, via.unwrap_or(p)));
        let recv = polar(rec, unit(p, nodes.last().map_or(s.pos, |x| x.1)));
        let mut hits = 0;
        let mut loss = [0.; 3];
        for (screen, tl) in self.scene.screens.iter().zip(&self.tl) {
            let mut from = s.pos;
            let mut count = 0;
            for to in nodes.iter().map(|n| n.1).chain(std::iter::once(p)) {
                count += u32::from(screen.crosses(from, to));
                from = to;
            }
            hits += count;
            for i in 0..3 {
                loss[i] += tl[i] * count as f64;
            }
        }
        let pressure = std::array::from_fn(|i| {
            let gain = 10f64.powf(
                (s.level_db + s.spectrum_db[i] - loss[i] - d * self.derived.air_db_m[i]) / 20.,
            );
            spread * wall[i] * emit[i] * recv[i] * gain
        });
        let mut diagnostics = vec![];
        for i in 0..3 {
            if pressure[i].abs() < 1.6e-162
                && emit[i] != 0.
                && recv[i] != 0.
                && wall[i] != 0.
                && pressure[i] * pressure[i] == 0.
            {
                if rec.is_none() {
                    self.grid_underflow
                        .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                } else {
                    let log_pressure_db =
                        s.level_db + s.spectrum_db[i] - loss[i] - d * self.derived.air_db_m[i]
                            + 20.
                                * (spread.log10()
                                    + wall[i].log10()
                                    + emit[i].abs().log10()
                                    + recv[i].abs().log10());
                    diagnostics.push(Diagnostic {
                        hz: HZ[i],
                        code: if pressure[i] == 0. {
                            "pressure_underflow"
                        } else {
                            "power_underflow"
                        },
                        log_pressure_db,
                    });
                }
            }
        }
        Path {
            diagnostics,
            bounces,
            face,
            via,
            geometric_m: d,
            model_m: model,
            delay_ms: delay,
            spreading: spread,
            hits,
            loss_db: loss,
            pressure,
        }
    }
    pub fn sample(
        &self,
        p: V,
        receiver: Option<&Receiver>,
        mut details: Option<&mut Vec<Pair>>,
    ) -> Power {
        let mut sums = Power::default();
        for s in &self.scene.sources {
            let mut early = Vec::new();
            let device = receiver.map(|r| &r.device);

            let verbose = details.is_some();
            let direct = self.path(s, p, device, &[], false);
            sums.add(0, direct.pressure);
            let mut individual = Power::default();
            if verbose {
                individual.add(0, direct.pressure);
            }
            let mut combine = |nodes: &[(usize, V)]| {
                let path = self.path(s, p, device, nodes, verbose);
                sums.add(nodes.len() as u8, path.pressure);
                if verbose {
                    individual.add(nodes.len() as u8, path.pressure);
                    early.push(path)
                }
            };
            if self.regs.len() >= 2 {
                for a in 0..6 {
                    let image = self.image(s.pos, a);
                    if let Some(q) = self.hit(p, image, a) {
                        combine(&[(a, q)])
                    }
                }
            }
            if self.regs.len() >= 3 {
                for a in 0..6 {
                    let first = self.image(s.pos, a);
                    for b in 0..6 {
                        if a == b {
                            continue;
                        }
                        if let Some(v) = self.hit(p, self.image(first, b), b)
                            && let Some(u) = self.hit(v, first, a)
                        {
                            let sep = sub(u, v);
                            let ray = sub(p, self.image(first, b));
                            let tol = 64.
                                * f64::EPSILON
                                * self
                                    .scene
                                    .room
                                    .size
                                    .into_iter()
                                    .fold(dot(ray, ray).sqrt(), f64::max);
                            if dot(sep, sep) > tol * tol {
                                combine(&[(a, u), (b, v)])
                            }
                        }
                    }
                }
            }
            for &tile in &self.tiles {
                let mut nodes = [(0, [0.; 3]); 4];
                let n = self.folded(s.pos, p, tile, &mut nodes);
                if n > 0 {
                    combine(&nodes[..n]);
                }
            }
            if let (Some(r), Some(list)) = (receiver, details.as_deref_mut()) {
                list.push(Pair {
                    source: s.id.clone(),
                    receiver: r.id.clone(),
                    contribution: self.scene.physics.as_ref().map(|_| individual),
                    direct,
                    early,
                })
            }
        }
        sums
    }
}
