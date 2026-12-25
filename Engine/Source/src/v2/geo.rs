//! Convex planar panels in arbitrary orientation. Closed shells may be concave.
//! Geometric tolerances apply to positions in metres, not angles or pressures.
use super::{Air, Context, Result, Scene, numeric::*, scene::Surface};
use serde_json::{Value, json};
use std::collections::BTreeMap;
pub const EPS: f64 = 1e-8;
pub const BOX_NAMES: [&str; 6] = [
    "box.west",
    "box.east",
    "box.back",
    "box.front",
    "box.floor",
    "box.ceiling",
];

#[derive(Clone, Debug)]
pub struct Polygon {
    pub p: Vec<Point>,
    pub n: Point,
    pub area: f64,
    pub material: usize,
    pub id: String,
}
pub fn edges(p: &[Point]) -> impl Iterator<Item = (Point, Point)> + '_ {
    p.iter().copied().zip(p.iter().copied().cycle().skip(1))
}
impl Polygon {
    fn new(id: &str, p: &[Point], mat: usize, size: Point) -> Result<Self> {
        count(p.len(), 3, 64, "panel vertices")?;
        for a in p {
            if !finite(*a) || (0..3).any(|i| a[i] < -EPS || a[i] > size[i] + EPS) {
                return Err(format!("{id}: vertex outside bounds"));
            }
        }
        let centre = p[0];
        let normal = edges(p).fold([0.; 3], |s, (a, b)| {
            add(s, cross(sub(a, centre), sub(b, centre)))
        });
        let twice = norm(normal);
        if twice < 2e-9 {
            return Err(format!("{id}: zero area"));
        }
        let n = mul(normal, 1. / twice);
        for (i, (a, b)) in edges(p).enumerate() {
            if dot(n, sub(centre, a)).abs() > EPS || dist(a, b) < 1e-5 {
                return Err(format!("{id}: nonplanar or very short edge"));
            }
            let side = cross(n, unit(a, b));
            for (j, &v) in p.iter().enumerate() {
                if j != i && j != (i + 1) % p.len() && dot(sub(v, a), side) < EPS {
                    return Err(format!(
                        "{id}: split concave, self-crossing or collinear polygon into convex faces"
                    ));
                }
            }
        }
        Ok(Self {
            id: id.into(),
            p: p.to_vec(),
            n,
            area: twice * 0.5,
            material: mat,
        })
    }
    pub fn signed(&self, q: Point) -> f64 {
        dot(self.n, sub(q, self.p[0]))
    }
    pub fn mirror(&self, q: Point) -> Point {
        sub(q, mul(self.n, 2. * self.signed(q)))
    }
    pub fn inside(&self, q: Point, strict: bool) -> bool {
        let tol = if strict { EPS } else { -EPS };
        edges(&self.p).all(|(a, b)| dot(cross(sub(b, a), sub(q, a)), self.n) >= tol * dist(a, b))
    }
    pub fn hit(&self, start: Point, d: Point, limit: f64, strict: bool) -> Option<(f64, Point)> {
        let dn = dot(d, self.n);
        if dn.abs() < 1e-12 {
            return None;
        }
        let t = -self.signed(start) / dn;
        if t <= EPS || t >= limit - EPS {
            return None;
        }
        let q = add(start, mul(d, t));
        self.inside(q, strict).then_some((t, q))
    }
    fn volume(&self) -> f64 {
        self.area * dot(self.n, self.p[0]) / 3.
    }
    fn solid_angle(&self, q: Point) -> f64 {
        let a = sub(self.p[0], q);
        self.p[1..]
            .windows(2)
            .map(|edge| {
                let b = sub(edge[0], q);
                let c = sub(edge[1], q);
                let denom = norm(a) * norm(b) * norm(c)
                    + dot(a, b) * norm(c)
                    + dot(b, c) * norm(a)
                    + dot(c, a) * norm(b);
                2. * dot(a, cross(b, c)).atan2(denom)
            })
            .sum()
    }
}
#[derive(Debug)]
pub struct Face {
    pub poly: Polygon,
    pub patches: Vec<Polygon>,
}
impl Face {
    pub fn material(&self, q: Point) -> usize {
        self.patches
            .iter()
            .rev()
            .find(|p| p.inside(q, false))
            .map_or(self.poly.material, |p| p.material)
    }
}
/// One immutable acceleration structure for paths, rays, and probes.
struct Tree {
    min: Point,
    max: Point,
    members: Vec<usize>,
    children: Option<Box<[Tree; 2]>>,
}
impl Tree {
    fn make(f: &[Face], mut ids: Vec<usize>) -> Self {
        let (mut min, mut max) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
        for &j in &ids {
            for p in &f[j].poly.p {
                for i in 0..3 {
                    min[i] = min[i].min(p[i] - EPS);
                    max[i] = max[i].max(p[i] + EPS)
                }
            }
        }
        let children = if ids.len() > 6 {
            let axis = (0..3)
                .max_by(|&i, &j| (max[i] - min[i]).total_cmp(&(max[j] - min[j])))
                .unwrap();
            let mid = |idx: usize| {
                let p = &f[idx].poly.p;
                p.iter().map(|v| v[axis]).sum::<f64>() / p.len() as f64
            };
            ids.sort_by(|&i, &j| mid(i).total_cmp(&mid(j)));
            let right = ids.split_off(ids.len() / 2);
            Some(Box::new([
                Self::make(f, std::mem::take(&mut ids)),
                Self::make(f, right),
            ]))
        } else {
            None
        };
        Self {
            min,
            max,
            members: ids,
            children,
        }
    }
    fn visit<F: FnMut(usize)>(&self, a: Point, d: Point, t: f64, callback: &mut F) {
        let (mut lo, mut hi) = (0f64, t);
        for i in 0..3 {
            if d[i].abs() < 1e-14 {
                if a[i] < self.min[i] || a[i] > self.max[i] {
                    return;
                }
            } else {
                let x = (self.min[i] - a[i]) / d[i];
                let y = (self.max[i] - a[i]) / d[i];
                lo = lo.max(x.min(y));
                hi = hi.min(x.max(y));
                if lo > hi {
                    return;
                }
            }
        }
        if let Some(b) = &self.children {
            b[0].visit(a, d, t, callback);
            b[1].visit(a, d, t, callback)
        } else {
            for &j in &self.members {
                callback(j)
            }
        }
    }
}
pub struct World<'s> {
    pub s: &'s Scene,
    pub air: Air,
    pub faces: Vec<Face>,
    pub enclosing: usize,
    pub volume: Option<f64>,
    pub screens: Vec<(crate::model::Screen, usize)>,
    tree: Tree,
}
fn box_faces(size: Point, walls: &[String; 6]) -> Vec<Surface> {
    let m = crate::model::Room {
        shape: "box".into(),
        size,
        temperature_c: 20.,
        air_db_m: [0.; 3],
        walls: walls.clone(),
    }
    .mesh();
    m.faces
        .into_iter()
        .enumerate()
        .map(|(i, f)| Surface {
            id: BOX_NAMES[i].into(),
            material: walls[i].clone(),
            vertices_m: f.iter().map(|&k| m.vertices[k]).collect(),
        })
        .collect()
}
fn manifold(faces: &[Face]) -> Result<()> {
    let key = |a: Point| a.map(|v| (v / EPS).round() as i64);
    let mut map = BTreeMap::new();
    for f in faces {
        for (a, b) in edges(&f.poly.p) {
            let pair = (key(a), key(b));
            if map.insert(pair, &f.poly.id).is_some() {
                return Err("shell duplicate or wrongly oriented edge".into());
            }
        }
    }
    if map.keys().any(|&(u, v)| !map.contains_key(&(v, u))) {
        return Err(
            "shell is not watertight: every directed edge needs exactly one inverse".into(),
        );
    }
    Ok(())
}
fn overlap(a: &Polygon, b: &Polygon) -> bool {
    [a, b].iter().all(|u| {
        edges(&u.p).all(|(p, q)| {
            let n = cross(u.n, unit(p, q));
            let interval = |r: &Polygon| {
                r.p.iter()
                    .map(|&v| dot(v, n))
                    .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), x| {
                        (lo.min(x), hi.max(x))
                    })
            };
            let x = interval(a);
            let y = interval(b);
            x.1.min(y.1) > x.0.max(y.0) + EPS
        })
    })
}
impl<'s> World<'s> {
    pub fn new(s: &'s Scene, c: &Context) -> Result<Self> {
        let air = s.basics(c)?;
        let r = &s.room;
        let material = |id: &str| {
            s.materials
                .iter()
                .position(|m| m.id == id)
                .ok_or_else(|| format!("material not found: {id}"))
        };
        let shell = if let Some(w) = &r.walls {
            box_faces(r.size_m, w)
        } else {
            r.shell.clone()
        };
        let enclosing = shell.len();
        let mut faces = Vec::new();
        for item in shell.iter().chain(&r.partitions) {
            faces.push(Face {
                poly: Polygon::new(
                    &item.id,
                    &item.vertices_m,
                    material(&item.material)?,
                    r.size_m,
                )?,
                patches: vec![],
            })
        }
        let volume = if r.open {
            None
        } else {
            manifold(&faces[..enclosing])?;
            let vol = faces[..enclosing]
                .iter()
                .map(|f| f.poly.volume())
                .sum::<f64>();
            if vol < 1e-6 || vol > r.size_m.iter().product::<f64>() * (1. + EPS) {
                return Err("invalid signed volume; orient shell normals outwards".into());
            }
            Some(vol)
        };
        for patch in &r.patches {
            let face = faces
                .iter_mut()
                .find(|x| x.poly.id == patch.surface)
                .ok_or("missing parent panel")?;
            let p = Polygon::new(
                &patch.id,
                &patch.vertices_m,
                material(&patch.material)?,
                r.size_m,
            )?;
            if p.p
                .iter()
                .any(|&q| face.poly.signed(q).abs() > EPS || !face.poly.inside(q, false))
            {
                return Err(format!("patch {} outside its parent", p.id));
            }
            if face.patches.iter().any(|prev| overlap(prev, &p)) {
                return Err(
                    "overlapping patches: partition into disjoint pieces for unique area ownership"
                        .into(),
                );
            }
            face.patches.push(p)
        }
        let mut screens = Vec::new();
        for screen in &r.screens {
            scalar(screen.yaw_deg, -360., 360., "screen yaw")?;
            for a in screen.size_m {
                scalar(a, 1e-5, 10000., "screen size")?
            }
            let (sn, cs) = screen.yaw_deg.to_radians().sin_cos();
            let [x, y, z] = screen.size_m;
            let ext = [cs.abs() * x + sn.abs() * y, sn.abs() * x + cs.abs() * y, z];
            for (i, d) in ext.iter().enumerate() {
                scalar(
                    screen.pos_m[i],
                    d * 0.5 - EPS,
                    r.size_m[i] - d * 0.5 + EPS,
                    "screen bounds",
                )?
            }
            screens.push((
                crate::model::Screen {
                    id: screen.id.clone(),
                    pos: screen.pos_m,
                    size: screen.size_m,
                    yaw: screen.yaw_deg,
                    material: screen.material.clone(),
                },
                material(&screen.material)?,
            ));
        }
        if !screens.is_empty() {
            c.limit("solid masks use a lumped normal-incidence transmission per crossing; no internal rays or specular screen reflection. Use partitions for reflecting sheets");
        }
        let tree = Tree::make(&faces, (0..faces.len()).collect());
        let w = Self {
            s,
            air,
            faces,
            enclosing,
            volume,
            screens,
            tree,
        };
        if !r.shell.is_empty() || !r.partitions.is_empty() {
            // Reject coincident overlaps, shell self-intersections and unsplit crossing panels.
            // Broad phase for imported meshes. Keep the original work budget and
            // all near-contact tests. An intersection belongs to both closed boxes.
            let boxes: Vec<_> = w
                .faces
                .iter()
                .map(|f| {
                    let mut lo = [f64::INFINITY; 3];
                    let mut hi = [f64::NEG_INFINITY; 3];
                    for p in &f.poly.p {
                        for k in 0..3 {
                            lo[k] = lo[k].min(p[k] - 4.0 * EPS);
                            hi[k] = hi[k].max(p[k] + 4.0 * EPS);
                        }
                    }
                    (lo, hi)
                })
                .collect();
            for (i, face) in w.faces.iter().enumerate() {
                c.work(i as u64)?;
                let a = &face.poly;
                let (lo, hi) = boxes[i];
                for (j, other) in w.faces[..i].iter().enumerate() {
                    let (min, max) = boxes[j];
                    if (0..3).any(|k| max[k] < lo[k] || hi[k] < min[k]) {
                        continue;
                    }
                    let b = &other.poly;
                    if dot(a.n, b.n).abs() > 1. - 1e-12 {
                        if a.signed(b.p[0]).abs() <= EPS && overlap(a, b) {
                            return Err(format!("panels {} and {} overlap", a.id, b.id));
                        }
                    } else {
                        for (from, to) in [(a, b), (b, a)] {
                            if edges(&from.p)
                                .any(|(u, v)| to.hit(u, unit(u, v), dist(u, v), true).is_some())
                            {
                                return Err(format!(
                                    "panels {} and {} cross; split at their intersection",
                                    a.id, b.id
                                ));
                            }
                        }
                    }
                }
            }
        }
        c.work(
            ((s.sources.len() + s.receivers.len()) * (w.faces.len() + w.screens.len() + 1)) as u64,
        )?;
        for p in s
            .sources
            .iter()
            .map(|s| s.pos_m)
            .chain(s.receivers.iter().map(|r| r.pos_m))
        {
            if !w.contains(p) {
                return Err(format!(
                    "point {p:?} outside air region or on a solid surface"
                ));
            }
        }
        if !r.shell.is_empty() {
            for face in &w.faces[enclosing..] {
                if !w.in_shell(face.poly.p[0]) && face.poly.p.iter().all(|&q| !w.in_shell(q)) {
                    return Err(
                        "partition outside shell or all vertices on shell; split/inset it".into(),
                    );
                }
            }
        }
        c.used("finite-panels+bvh@2");
        Ok(w)
    }
    fn in_shell(&self, p: Point) -> bool {
        self.s.room.shell.is_empty()
            || self.faces[..self.enclosing]
                .iter()
                .map(|f| f.poly.solid_angle(p))
                .sum::<f64>()
                .abs()
                > std::f64::consts::TAU
    }
    pub fn contains(&self, p: Point) -> bool {
        finite(p)
            && (0..3).all(|i| p[i] >= 0. && p[i] <= self.s.room.size_m[i])
            && self.in_shell(p)
            && !self.screens.iter().any(|(s, _)| s.inside(p))
            && !self
                .faces
                .iter()
                .any(|f| f.poly.signed(p).abs() < EPS && f.poly.inside(p, false))
    }
    pub fn segment<F: FnMut(usize, f64, Point)>(&self, a: Point, d: Point, limit: f64, mut f: F) {
        if self.faces.is_empty() {
            return;
        }
        self.tree.visit(a, d, limit, &mut |k| {
            if let Some((t, q)) = self.faces[k].poly.hit(a, d, limit, false) {
                f(k, t, q)
            }
        })
    }
    pub fn nearest(&self, a: Point, d: Point, limit: f64) -> Option<(usize, f64, Point)> {
        let mut best = None;
        let mut t = limit;
        self.segment(a, d, limit, |i, u, p| {
            if u < t {
                best = Some((i, u, p));
                t = u
            }
        });
        best
    }
    pub fn audit(&self) -> Value {
        json!({"air":self.air,"database_versions":self.s.db_versions(),"valid":true,"volume_m3":self.volume,
         "panels":self.faces.iter().map(|x|json!({"id":x.poly.id,"normal":x.poly.n,"area_m2":x.poly.area})).collect::<Vec<_>>()})
    }
}
