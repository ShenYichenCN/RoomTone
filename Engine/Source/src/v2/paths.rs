//! Finite image paths and polygonal beam tracing. The same final visibility
//! check is used by both. A deterministic lattice enumerator serves boxes.
use super::{
    Context, Result,
    geo::{EPS, World, edges},
    numeric::*,
};
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;
#[derive(Copy, Clone, Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Search {
    #[default]
    Auto,
    Images,
    Beam,
}
#[derive(Clone, Debug, Serialize)]
pub struct Interaction {
    pub panel: String,
    pub pos_m: Point,
    pub cosine: f64,
    pub material: usize,
}
#[derive(Clone, Debug, Serialize)]
pub struct Path {
    pub distance_m: f64,
    pub departure: Point,
    pub arrival: Point,
    pub reflections: Vec<Interaction>,
    pub transmissions: Vec<Interaction>,
    pub knife_edge_m: Option<Point>,
    pub unobstructed_distance_m: f64,
}
#[derive(Clone, Debug, Default, Serialize)]
pub struct Paths {
    pub paths: Vec<Path>,
    pub candidates: u64,
    pub beam_culled: u64,
    pub blocked: u64,
    pub edge_excluded: u64,
}
impl Path {
    pub fn response(&self, world: &World, f: f64) -> Result<C> {
        let mut h = world.air.propagation(f, self.unobstructed_distance_m);
        if self.knife_edge_m.is_some() {
            let excess = (self.distance_m - self.unobstructed_distance_m).max(0.);
            let v = (4. * f * excess / world.air.speed_m_s).sqrt();
            h *= fresnel_shadow(v) * amp(-world.air.loss(f) * excess)
        }
        for x in &self.reflections {
            let b = world.s.materials[x.material].at(f, x.cosine, world.air)?;
            if !b.in_domain && world.s.materials[x.material].assembly.is_some() {
                return Err("porous layer outside qualified domain".into());
            }
            if b.determinant_error.is_some_and(|d| d > 1e-6) {
                return Err("numeric: poorly conditioned assembly on reflection".into());
            }
            h *= b.specular;
        }
        for x in &self.transmissions {
            let m = &world.s.materials[x.material];
            let b = m.at(f, x.cosine, world.air)?;
            if (!b.in_domain && m.assembly.is_some())
                || b.determinant_error.is_some_and(|d| d > 1e-6)
            {
                return Err("numeric: unqualified transmission model".into());
            }
            h *= b.transmission
        }
        Ok(h)
    }
}
/// Normalized half-plane Fresnel integral in the shadow. At tangency D(0)=1/2.
/// The asymptotic form includes the phase of the excess path, so do not add it twice.
pub fn fresnel_shadow(v: f64) -> C {
    if v >= 4. {
        let mut term = ONE;
        let mut series = ONE;
        for n in 1..=12 {
            term *= I * ((2 * n - 1) as f64 / (PI * v * v));
            series += term;
        }
        return (ONE + I) * 0.5 * cis(-PI * v * v * 0.5) * series / (I * PI * v);
    }
    let n = 128 + 2 * (v * v * 48.).ceil() as usize;
    let h = v / n as f64;
    let integral = (0..=n)
        .map(|i| {
            let x = i as f64 * h;
            cis(-PI * x * x * 0.5)
                * if i == 0 || i == n {
                    1.
                } else if i % 2 == 0 {
                    2.
                } else {
                    4.
                }
        })
        .sum::<C>()
        * (h / 3.);
    ONE * 0.5 - (ONE + I) * 0.5 * integral
}
fn can_transmit(w: &World, m: usize) -> bool {
    let mat = &w.s.materials[m];
    mat.spectrum.as_ref().is_some_and(|v| v.tl_db.is_some())
        || mat
            .assembly
            .as_ref()
            .is_some_and(|v| v.backing == super::material::Backing::Open)
}
/// Return indices of opaque obstructions. A coplanar seam is assigned once.
fn segment(w: &World, a: Point, b: Point, trans: &mut Vec<Interaction>) -> Vec<usize> {
    let dir = unit(a, b);
    let len = dist(a, b);
    let mut blocks = Vec::new();
    if w.faces.len() > w.enclosing || !w.s.room.shell.is_empty() {
        let mut events = vec![];
        w.segment(a, dir, len, |id, t, p| events.push((t, id, p)));
        events.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
        let mut last = -1.;
        for (t, i, p) in events {
            if i < w.enclosing {
                blocks.push(i);
                continue;
            }
            if (t - last).abs() <= EPS {
                continue;
            }
            last = t;
            let face = &w.faces[i];
            let m = face.material(p);
            if can_transmit(w, m) {
                trans.push(Interaction {
                    panel: face.poly.id.clone(),
                    pos_m: p,
                    cosine: dot(dir, face.poly.n).abs(),
                    material: m,
                })
            } else {
                blocks.push(i)
            }
        }
    }
    for (i, (s, m)) in w.screens.iter().enumerate() {
        if s.crosses(a, b) {
            if can_transmit(w, *m) {
                let u = s.local(a);
                let v = sub(s.local(b), u);
                let mut enter = 0f64;
                for k in 0..3 {
                    if v[k].abs() > 1e-12 {
                        let mid = -u[k] / v[k];
                        let r = s.size[k] * 0.5 / v[k].abs();
                        enter = enter.max(mid - r);
                    }
                }
                trans.push(Interaction {
                    panel: s.id.clone(),
                    pos_m: add(a, mul(sub(b, a), enter)),
                    cosine: 1.,
                    material: *m,
                })
            } else {
                blocks.push(w.faces.len() + i)
            }
        }
    }
    blocks
}
fn knife(w: &World, a: Point, b: Point, id: usize) -> Option<Path> {
    if id < w.enclosing || id >= w.faces.len() {
        return None;
    }
    let f = &w.faces[id].poly;
    let mut best = None;
    let mut shortest = f64::INFINITY;
    for (x, y) in edges(&f.p) {
        let u = unit(x, y);
        let foot = |p: Point| {
            let d = sub(p, x);
            (dot(d, u), norm(cross(d, u)))
        };
        let (s, h) = foot(a);
        let (r, z) = foot(b);
        if h + z < EPS {
            continue;
        }
        let v = (s * z + r * h) / (h + z);
        if v <= EPS || v >= dist(x, y) - EPS {
            continue;
        }
        let q = add(x, mul(u, v));
        let length = dist(a, q) + dist(b, q);
        if length >= shortest {
            continue;
        }
        let mut transmissions = vec![];
        if !segment(w, a, q, &mut transmissions).is_empty()
            || !segment(w, q, b, &mut transmissions).is_empty()
        {
            continue;
        }
        best = Some(Path {
            distance_m: length,
            unobstructed_distance_m: dist(a, b),
            departure: unit(a, q),
            arrival: unit(b, q),
            knife_edge_m: Some(q),
            reflections: vec![],
            transmissions,
        });
        shortest = length;
    }
    best
}
/// Clip a convex aperture by the half-space dot(p-o,n) >= 0.
fn clip(poly: &[Point], o: Point, n: Point) -> Vec<Point> {
    let mut dst = Vec::new();
    for (a, b) in edges(poly) {
        let x = dot(sub(a, o), n);
        let y = dot(sub(b, o), n);
        if x >= -EPS {
            dst.push(a)
        }
        if (x >= -EPS) != (y >= -EPS) {
            let q = add(a, mul(sub(b, a), (x / (x - y)).clamp(0., 1.)));
            if dist(q, a) > EPS && dist(q, b) > EPS {
                dst.push(q)
            }
        }
    }
    dst
}
fn aperture(origin: Point, previous: &[Point], plane: Point, mut target: Vec<Point>) -> Vec<Point> {
    let centre = mul(
        previous.iter().copied().fold([0.; 3], add),
        1. / previous.len() as f64,
    );
    let mut n = plane;
    if dot(n, sub(origin, centre)) > 0. {
        n = mul(n, -1.)
    }
    target = clip(&target, centre, n);
    for (a, b) in edges(previous) {
        if target.len() < 3 {
            break;
        }
        let mut n = cross(sub(a, origin), sub(b, origin));
        let length = norm(n);
        if length < 1e-14 {
            continue;
        }
        n = mul(n, 1. / length);
        if dot(n, sub(centre, origin)) < 0. {
            n = mul(n, -1.)
        }
        target = clip(&target, origin, n);
    }
    target
}
struct Tracer<'a, 's> {
    w: &'a World<'s>,
    c: &'a Context<'a>,
    source: Point,
    rx: Point,
    out: Paths,
    limit: usize,
    beam: bool,
}
impl Tracer<'_, '_> {
    fn push(&mut self, reflections: Vec<Interaction>, diffraction: bool) -> Result<()> {
        let mut trans = vec![];
        let mut length = 0.;
        let mut start = self.source;
        for q in reflections
            .iter()
            .map(|x| x.pos_m)
            .chain(std::iter::once(self.rx))
        {
            if dist(start, q) < EPS {
                return Ok(());
            }
            let blocks = segment(self.w, start, q, &mut trans);
            if !blocks.is_empty() {
                self.out.blocked += 1;
                if diffraction
                    && reflections.is_empty()
                    && blocks.len() == 1
                    && let Some(p) = knife(self.w, self.source, self.rx, blocks[0])
                {
                    self.out.paths.push(p)
                }
                return Ok(());
            }
            length += dist(start, q);
            start = q;
        }
        let departure = unit(
            self.source,
            reflections.first().map_or(self.rx, |x| x.pos_m),
        );
        let arrival = unit(self.rx, reflections.last().map_or(self.source, |x| x.pos_m));
        self.out.paths.push(Path {
            distance_m: length,
            unobstructed_distance_m: length,
            departure,
            arrival,
            reflections,
            transmissions: trans,
            knife_edge_m: None,
        });
        if self.out.paths.len() > self.limit {
            return Err("budget: per-pair path storage exceeded".into());
        }
        Ok(())
    }
    fn images(
        &mut self,
        seq: &mut Vec<(usize, Point)>,
        image: Point,
        ap: &[Point],
        order: usize,
    ) -> Result<()> {
        if seq.len() >= order {
            return Ok(());
        }
        self.c.work((self.w.faces.len() * (1 + seq.len())) as u64)?;
        for idx in 0..self.w.faces.len() {
            if seq.last().is_some_and(|x| x.0 == idx) {
                continue;
            }
            let face = &self.w.faces[idx].poly;
            let z = face.signed(image);
            if z.abs() < EPS || idx < self.w.enclosing && self.w.s.room.walls.is_some() && z > 0. {
                continue;
            }
            let mut next = Vec::new();
            if self.beam {
                next = if let Some(&(j, _)) = seq.last() {
                    aperture(image, ap, self.w.faces[j].poly.n, face.p.clone())
                } else {
                    face.p.clone()
                };
                if next.len() < 3 {
                    self.out.beam_culled += 1;
                    continue;
                }
            }
            let im = face.mirror(image);
            seq.push((idx, im));
            self.out.candidates += 1;
            let mut q = self.rx;
            let mut nodes = Vec::with_capacity(seq.len());
            for &(i, p) in seq.iter().rev() {
                let f = &self.w.faces[i];
                let dir = unit(q, p);
                if let Some((_, hit)) = f.poly.hit(q, dir, dist(q, p), true) {
                    nodes.push(Interaction {
                        panel: f.poly.id.clone(),
                        pos_m: hit,
                        cosine: dot(dir, f.poly.n).abs(),
                        material: f.material(hit),
                    });
                    q = hit;
                } else {
                    break;
                }
            }
            if nodes.len() == seq.len() {
                nodes.reverse();
                self.push(nodes, false)?
            }
            self.images(seq, im, &next, order)?;
            seq.pop();
        }
        Ok(())
    }
    fn lattice(&mut self, order: usize) -> Result<()> {
        let size = self.w.s.room.size_m;
        let mut cuts = Vec::with_capacity(order);
        for k in 1..=order {
            let n = 4 * k * k + 2;
            self.c.work((n * k * (1 + self.w.screens.len())) as u64)?;
            for j in 0..n {
                self.out.candidates += 1;
                let tile = crate::transport::tile(k, j);
                let image = std::array::from_fn(|i| {
                    if tile[i] % 2 == 0 {
                        tile[i] as f64 * size[i] + self.source[i]
                    } else {
                        (tile[i] + 1) as f64 * size[i] - self.source[i]
                    }
                });
                let d = sub(image, self.rx);
                let len = norm(d);
                cuts.clear();
                for (axis, &t) in tile.iter().enumerate() {
                    for h in 0..t.abs() {
                        let edge = if t > 0 { h + 1 } else { -h };
                        let u = (edge as f64 * size[axis] - self.rx[axis]) / d[axis];
                        cuts.push((u, axis, edge));
                    }
                }
                cuts.sort_unstable_by(|a, b| b.0.total_cmp(&a.0));
                if cuts.windows(2).any(|v| (v[0].0 - v[1].0) * len <= EPS) {
                    self.out.edge_excluded += 1;
                    continue;
                }
                let mut nodes = Vec::with_capacity(k);
                for &(t, axis, edge) in &cuts {
                    let high = edge % 2 != 0;
                    let face = if high {
                        [1, 2, 5][axis]
                    } else {
                        [0, 3, 4][axis]
                    };
                    let point = std::array::from_fn(|i| {
                        if i == axis {
                            if high { size[i] } else { 0. }
                        } else {
                            let x = (self.rx[i] + t * d[i]).rem_euclid(2. * size[i]);
                            x.min(2. * size[i] - x)
                        }
                    });
                    let p = &self.w.faces[face];
                    nodes.push(Interaction {
                        panel: p.poly.id.clone(),
                        pos_m: point,
                        cosine: (d[axis] / len).abs(),
                        material: p.material(point),
                    })
                }
                self.push(nodes, false)?;
            }
        }
        Ok(())
    }
}
pub fn trace(
    w: &World,
    a: Point,
    b: Point,
    order: usize,
    search: Search,
    diffraction: bool,
    c: &Context,
) -> Result<Paths> {
    if dist(a, b) < 1e-4 {
        return Err(
            "coincident source and receiver or separation <0.1 mm; point source singularity".into(),
        );
    }
    collect_paths(w, a, b, order, search, diffraction, c)
}
pub(super) fn echo(w: &World, p: Point, order: usize, c: &Context) -> Result<Paths> {
    count(
        order,
        1,
        if w.s.room.walls.is_some() && w.s.room.partitions.is_empty() {
            24
        } else {
            8
        },
        "echo order",
    )?;
    collect_paths(w, p, p, order, Search::Auto, false, c)
}
fn collect_paths(
    w: &World,
    a: Point,
    b: Point,
    order: usize,
    search: Search,
    diffraction: bool,
    c: &Context,
) -> Result<Paths> {
    let lattice =
        search == Search::Auto && w.s.room.walls.is_some() && w.s.room.partitions.is_empty();
    count(order, 0, if lattice { 24 } else { 8 }, "reflection order")?;
    let limit = ((c.options.memory_mib * 1048576) / (2 * (256 + order * 160))).min(100000);
    let mut tracer = Tracer {
        w,
        c,
        source: a,
        rx: b,
        limit,
        beam: search != Search::Images,
        out: Paths::default(),
    };
    c.work(1 + w.screens.len() as u64)?;
    if a != b {
        tracer.push(vec![], diffraction)?;
    }
    if order > 0 {
        if lattice {
            tracer.lattice(order)?
        } else {
            tracer.images(&mut vec![], a, &[], order)?
        }
    }
    Ok(tracer.out)
}
