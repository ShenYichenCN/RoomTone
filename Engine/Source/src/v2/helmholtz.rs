//! Time-harmonic interior Helmholtz drivers for P1 tetrahedral FEM and
//! constant-element direct boundary integral collocation. Both use exp(+j omega t).
use super::{numeric::*, *};
use nalgebra::{DMatrix, DVector, Matrix3, Vector3};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    f64::consts::{PI, TAU},
};
#[path = "box_bem.rs"]
mod box_bem;
const EPS: f64 = 1e-9;

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Panel {
    pub nodes: [usize; 3],
    pub tag: String,
}
#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Domain {
    Box {
        size_m: Point,
        divisions: [usize; 3],
    },
    Tetrahedra {
        vertices_m: Vec<Point>,
        elements: Vec<[usize; 4]>,
        #[serde(default)]
        surface: Vec<Panel>,
    },
    Boundary {
        vertices_m: Vec<Point>,
        surface: Vec<Panel>,
    },
}
#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Boundary {
    pub pressure_pa: Option<Vec<C>>,
    pub velocity_out_m_s: Option<Vec<C>>,
    pub impedance_pa_s_m: Option<Vec<C>>,
}
#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Monopole {
    pub pos_m: Point,
    pub strength_pa_m: Vec<C>,
}
#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Problem {
    pub domain: Domain,
    pub hz: Vec<f64>,
    pub speed_m_s: f64,
    pub density_kg_m3: f64,
    pub boundaries: BTreeMap<String, Boundary>,
    #[serde(default)]
    pub sources: Vec<Monopole>,
    pub probes_m: Vec<Point>,
    #[serde(default)]
    pub include_solution: bool,
}
#[derive(Clone, Debug)]
struct Element {
    nodes: [usize; 4],
    vol: f64,
    grad: [Point; 4],
}
#[derive(Clone, Debug)]
struct Face {
    nodes: [usize; 3],
    centre: Point,
    normal: Point,
    area: f64,
    tag: String,
}
struct Mesh {
    v: Vec<Point>,
    elements: Vec<Element>,
    faces: Vec<Face>,
    max_edge: f64,
}
fn sorted(mut key: [usize; 3]) -> [usize; 3] {
    key.sort_unstable();
    key
}
fn box_tets(size: Point, n: [usize; 3]) -> Result<(Vec<Point>, Vec<[usize; 4]>)> {
    for i in 0..3 {
        scalar(size[i], 0.01, 1000., "box size")?;
        count(n[i], 1, 256, "box divisions")?
    }
    count(n.iter().map(|x| x + 1).product(), 8, 100000, "box grid")?;
    let mut v = vec![];
    let mut cells = vec![];
    let shift = [1, n[0] + 1, (n[0] + 1) * (n[1] + 1)];
    for z in 0..=n[2] {
        for y in 0..=n[1] {
            for x in 0..=n[0] {
                let i = v.len();
                v.push(std::array::from_fn(|a| {
                    [x, y, z][a] as f64 * size[a] / n[a] as f64
                }));
                if x == n[0] || y == n[1] || z == n[2] {
                    continue;
                }
                for a in 0..3 {
                    for b in 0..3 {
                        if a != b {
                            cells.push([
                                i,
                                i + shift[a],
                                i + shift[a] + shift[b],
                                i + shift.iter().sum::<usize>(),
                            ])
                        }
                    }
                }
            }
        }
    }
    Ok((v, cells))
}
impl Mesh {
    fn new(domain: &Domain, bem: bool, c: &Context) -> Result<Self> {
        let (v, cells, tags, bounds) = match domain {
            Domain::Box { size_m, divisions } => {
                let [x, y, z] = *divisions;
                if bem && (x as u64).saturating_mul(y as u64) > 4096 {
                    return Err("budget: BEM box face count".into());
                }
                for &a in divisions {
                    count(a, 1, 256, "box divisions")?
                }
                c.memory(6 * x * y * z * 1000 + (x + 1) * (y + 1) * (z + 1) * 512)?;
                let (v, t) = box_tets(*size_m, *divisions)?;
                if bem {
                    count(4 * (x * y + x * z + y * z), 12, 16384, "BEM panels")?
                }
                (v, t, vec![], Some(*size_m))
            }
            Domain::Tetrahedra {
                vertices_m,
                elements,
                surface,
            } => (vertices_m.clone(), elements.clone(), surface.clone(), None),
            Domain::Boundary {
                vertices_m,
                surface,
            } if bem => (vertices_m.clone(), vec![], surface.clone(), None),
            _ => return Err("unsupported: FEM requires a volume mesh".into()),
        };
        count(v.len(), 4, if bem { 100000 } else { 65000 }, "mesh nodes")?;
        count(cells.len(), if bem { 0 } else { 1 }, 360000, "tetrahedra")?;
        count(tags.len(), 0, 20000, "face tags")?;
        c.memory(cells.len() * 1000 + v.len() * 512)?;
        let mut vertices = BTreeSet::new();
        for &p in &v {
            if !finite(p) || norm(p) > 1e5 || !vertices.insert(p.map(|x| (x / EPS).round() as i64))
            {
                return Err("duplicate, nonfinite, or excessive vertex".into());
            }
        }
        let mut user = BTreeMap::new();
        for f in &tags {
            identifier(&f.tag)?;
            if user.insert(sorted(f.nodes), f.tag.clone()).is_some() {
                return Err("duplicate boundary face".into());
            }
        }
        let mut elements = vec![];
        let mut pending = BTreeMap::new();
        let mut internal = BTreeSet::new();
        let mut used = BTreeSet::new();
        let mut max_edge = 0f64;
        let mut minimum_quality = 1f64;
        for (idx, &nodes) in cells.iter().enumerate() {
            if idx % 1024 == 0 {
                c.check()?
            }
            if nodes.iter().any(|&i| i >= v.len()) {
                return Err("tetrahedron index".into());
            }
            used.extend(nodes);
            let p = nodes.map(|i| v[i]);
            let d: Matrix3<f64> =
                Matrix3::from_columns(&[1, 2, 3].map(|i| Vector3::from(sub(p[i], p[0]))));
            let vol = d.determinant().abs() / 6.;
            let mut longest = 0f64;
            for j in 1..4 {
                for i in 0..j {
                    longest = longest.max(dist(p[i], p[j]))
                }
            }
            let quality = vol / longest.powi(3);
            if !quality.is_finite() || quality < 1e-6 {
                return Err("degenerate/sliver tetrahedron".into());
            }
            minimum_quality = minimum_quality.min(quality);
            if !bem {
                max_edge = max_edge.max(longest)
            }
            let inv = d.try_inverse().ok_or("singular tetrahedron")?;
            let mut grad = [[0.; 3]; 4];
            for i in 0..3 {
                grad[i + 1] = [inv[(i, 0)], inv[(i, 1)], inv[(i, 2)]];
                grad[0] = sub(grad[0], grad[i + 1])
            }
            for i in 0..4 {
                let mut t = [nodes[(i + 1) % 4], nodes[(i + 2) % 4], nodes[(i + 3) % 4]];
                let a = t.map(|i| v[i]);
                if dot(sub(p[i], a[0]), cross(sub(a[1], a[0]), sub(a[2], a[0]))) > 0. {
                    t.swap(1, 2)
                }
                let key = sorted(t);
                if internal.contains(&key) {
                    return Err("non-manifold volume face".into());
                }
                if let Some(prev) = pending.remove(&key) {
                    if (0..3).any(|a| prev == [t[a], t[(a + 1) % 3], t[(a + 2) % 3]]) {
                        return Err("overlapping tetrahedra across a shared face".into());
                    }
                    internal.insert(key);
                } else {
                    pending.insert(key, t);
                }
            }
            elements.push(Element { nodes, vol, grad })
        }
        if cells.is_empty() {
            for f in &tags {
                pending.insert(sorted(f.nodes), f.nodes);
            }
        }
        if bem {
            count(
                pending.len(),
                4,
                if bounds.is_some() { 16384 } else { 8192 },
                "BEM panels",
            )?
        }
        let mut all_edges = BTreeSet::new();
        let mut faces = vec![];
        let mut total_vol = 0.;
        for (key, t) in pending {
            if t.iter().any(|&i| i >= v.len()) {
                return Err("boundary vertex index".into());
            }
            used.extend(t);
            let p = t.map(|i| v[i]);
            let centre = mul(add(add(p[0], p[1]), p[2]), 1. / 3.);
            let n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
            let area = 0.5 * norm(n);
            if area < 1e-10 {
                return Err("degenerate boundary".into());
            }
            let normal = mul(n, 0.5 / area);
            total_vol += area * dot(normal, p[0]) / 3.;
            for i in 0..3 {
                let j = (i + 1) % 3;
                max_edge = max_edge.max(dist(p[i], p[j]));
                if !all_edges.insert((t[i], t[j])) {
                    return Err("duplicate or reversed surface".into());
                }
            }
            let tag = if let Some(size) = bounds {
                let f = crate::model::FACES
                    .iter()
                    .position(|&(axis, hi)| {
                        p.iter().all(|point| {
                            (point[axis] - if hi { size[axis] } else { 0. }).abs() < EPS
                        })
                    })
                    .ok_or("box surface label")?;
                geo::BOX_NAMES[f].to_string()
            } else {
                user.remove(&key).unwrap_or_else(|| "wall".into())
            };
            faces.push(Face {
                nodes: t,
                centre,
                normal,
                area,
                tag,
            })
        }
        if used.len() != v.len()
            || total_vol <= EPS
            || !user.is_empty()
            || all_edges.iter().any(|&(a, b)| !all_edges.contains(&(b, a)))
        {
            return Err(
                "inconsistent mesh: verify closed shell, outward triangles, used nodes and tags"
                    .into(),
            );
        }
        if !elements.is_empty()
            && (elements.iter().map(|e| e.vol).sum::<f64>() - total_vol).abs() > 1e-7 * total_vol
        {
            return Err("volume mismatch".into());
        }
        if minimum_quality < 0.005 {
            c.warn("low tetrahedron volume/edge³; conditioning may be poor")
        }
        Ok(Self {
            v,
            elements,
            faces,
            max_edge,
        })
    }
    fn locate(&self, p: Point) -> Option<([usize; 4], [f64; 4])> {
        for e in &self.elements {
            let x = sub(p, self.v[e.nodes[0]]);
            let mut w = e.grad.map(|g| dot(x, g));
            w[0] += 1.;
            if w.iter().all(|&a| (-EPS..=1. + EPS).contains(&a)) {
                return Some((e.nodes, w));
            }
        }
        None
    }
    fn inside(&self, q: Point) -> bool {
        let mut angle = 0.;
        for face in &self.faces {
            let [a, b, c] = face.nodes.map(|i| sub(self.v[i], q));
            let den = norm(a) * norm(b) * norm(c)
                + dot(a, b) * norm(c)
                + dot(b, c) * norm(a)
                + dot(c, a) * norm(b);
            let v = dot(a, cross(b, c));
            if v.abs() < 1e-12 && den <= 0. {
                return false;
            }
            angle += 2. * v.atan2(den)
        }
        (angle.abs() - 4. * PI).abs() < 1e-6
    }
}
#[derive(Clone, Copy, Default)]
struct Condition {
    fixed: Option<C>,
    offset: C,
    ratio: C,
}
impl Boundary {
    fn check(&self, n: usize) -> Result<()> {
        if self.pressure_pa.is_some()
            && (self.velocity_out_m_s.is_some() || self.impedance_pa_s_m.is_some())
        {
            return Err("pressure and velocity/impedance on same panel".into());
        }
        for v in [
            &self.pressure_pa,
            &self.velocity_out_m_s,
            &self.impedance_pa_s_m,
        ]
        .into_iter()
        .flatten()
        {
            count(v.len(), n, n, "boundary frequency data")?;
            if v.iter().any(|x| !x.is_finite() || x.norm() > 1e12) {
                return Err("boundary data invalid".into());
            }
        }
        if self
            .impedance_pa_s_m
            .as_ref()
            .is_some_and(|v| v.iter().any(|z| z.re < 0. || z.norm() < 1e-8))
        {
            return Err(
                "impedance must be passive nonzero; use Dirichlet for pressure release".into(),
            );
        }
        Ok(())
    }
    fn at(&self, b: usize, w_rho: f64) -> Condition {
        let scale = -I * w_rho;
        Condition {
            fixed: self.pressure_pa.as_ref().map(|a| a[b]),
            offset: self
                .velocity_out_m_s
                .as_ref()
                .map_or(ZERO, |a| scale * a[b]),
            ratio: self
                .impedance_pa_s_m
                .as_ref()
                .map_or(ZERO, |a| scale / a[b]),
        }
    }
}
type Matrix = DMatrix<C>;
type Vector = DVector<C>;
fn solve_linear(a: Matrix, b: Vector, c: &Context) -> Result<(Vector, f64, f64)> {
    c.check()?;
    let n = a.nrows();
    let lu = a.clone().lu();
    let u = lu.u();
    let d = (0..n)
        .map(|i| u[(i, i)].norm())
        .fold(f64::INFINITY, f64::min);
    let ratio = d / u.iter().map(|v| v.norm()).fold(0., f64::max);
    if !ratio.is_finite() || ratio < 1e-13 {
        return Err("nonconvergence: near-singular Helmholtz system".into());
    }
    if ratio < 1e-7 {
        c.warn("small LU pivot, inspect resonance and refine mesh")
    }
    let x = lu
        .solve(&b)
        .ok_or("nonconvergence: singular Helmholtz system")?;
    c.check()?;
    let residual = (&a * &x - &b).norm() / (a.norm() * x.norm() + b.norm()).max(1e-30);
    if !residual.is_finite() || residual > 1e-9 || x.iter().any(|z| !z.is_finite()) {
        return Err("nonconvergence: linear solve residual too large".into());
    }
    Ok((x, residual, ratio))
}
struct Solution {
    probes: Vec<C>,
    values: Vec<C>,
    residual: f64,
    pivot: Option<f64>,
}
// Incomplete LU without fill on the sorted, constrained P1 graph.
struct Ilu {
    lu: Vec<(usize, C)>,
    piv: Vec<usize>,
}
impl Ilu {
    fn factor(a: &[(usize, C)], o: &[usize], c: &Context) -> Result<Option<Self>> {
        let mut lu = a.to_vec();
        let mut piv = vec![0usize; o.len() - 1];
        for i in 0..piv.len() {
            if i % 1024 == 0 {
                c.check()?
            }
            let start = o[i];
            let end = o[i + 1];
            let Ok(idx) = lu[start..end].binary_search_by_key(&i, |p| p.0) else {
                return Ok(None);
            };
            piv[i] = start + idx;
            for j in start..piv[i] {
                let row = lu[j].0;
                let scale = lu[j].1 / lu[piv[row]].1;
                lu[j].1 = scale;
                let mut p = j + 1;
                c.work((o[row + 1] - piv[row]) as u64)?;
                for k in piv[row] + 1..o[row + 1] {
                    let (col, y) = lu[k];
                    while p < end && lu[p].0 < col {
                        p += 1
                    }
                    if p == end {
                        break;
                    }
                    if lu[p].0 == col {
                        lu[p].1 -= y * scale;
                    }
                }
            }
            let z = lu[piv[i]].1;
            if !z.is_finite() || z.norm() <= 1e-14 * a[piv[i]].1.norm().max(1e-14) {
                return Ok(None);
            }
        }
        Ok(Some(Self { lu, piv }))
    }
    fn apply(&self, x: &Vector, o: &[usize]) -> Vector {
        let mut y = x.clone();
        for i in 0..x.len() {
            let mut z = y[i];
            for &(j, a) in &self.lu[o[i]..self.piv[i]] {
                z -= a * y[j]
            }
            y[i] = z;
        }
        for i in (0..x.len()).rev() {
            let mut z = y[i];
            for &(j, a) in &self.lu[self.piv[i] + 1..o[i + 1]] {
                z -= a * y[j]
            }
            y[i] = z / self.lu[self.piv[i]].1;
        }
        y
    }
}
fn fem(
    mesh: &Mesh,
    q: &Problem,
    band: usize,
    k: f64,
    bc: &[Condition],
    c: &Context,
) -> Result<Solution> {
    let n = mesh.v.len();
    let mut rows = vec![BTreeMap::<usize, C>::new(); n];
    let mut b = Vector::zeros(n);
    let mut fixed = BTreeMap::new();
    for (element_idx, e) in mesh.elements.iter().enumerate() {
        if element_idx % 512 == 0 {
            c.check()?
        }
        for (i, &u) in e.nodes.iter().enumerate() {
            for (j, &v) in e.nodes.iter().enumerate() {
                rows[u].entry(v).or_default().re +=
                    e.vol * (dot(e.grad[i], e.grad[j]) - k * k * if i == j { 0.1 } else { 0.05 })
            }
        }
    }
    for (f, law) in mesh.faces.iter().zip(bc) {
        for &i in &f.nodes {
            if let Some(p) = law.fixed {
                if fixed.insert(i, p).is_some_and(|x: C| (x - p).norm() > 1e-9) {
                    return Err("inconsistent nodal Dirichlet pressure".into());
                }
            } else {
                b[i] += law.offset * (f.area / 3.);
                for &j in &f.nodes {
                    *rows[i].entry(j).or_default() -=
                        law.ratio * (f.area / if i == j { 6. } else { 12. })
                }
            }
        }
    }
    for src in &q.sources {
        let (indices, w) = mesh.locate(src.pos_m).ok_or("source outside tetrahedra")?;
        for (&i, l) in indices.iter().zip(w) {
            b[i] += src.strength_pa_m[band] * (4. * PI * l)
        }
    }
    for (i, row) in rows.iter_mut().enumerate() {
        if let Some(&p) = fixed.get(&i) {
            row.clear();
            row.insert(i, ONE);
            b[i] = p;
        } else {
            row.retain(|j, v| {
                if let Some(&p) = fixed.get(j) {
                    b[i] -= *v * p;
                    false
                } else {
                    true
                }
            });
        }
    }
    let (x, residual, pivot) = if n <= 1300 {
        let mut a = Matrix::zeros(n, n);
        for (i, row) in rows.into_iter().enumerate() {
            for (j, v) in row {
                a[(i, j)] = v;
            }
        }
        let (x, r, p) = solve_linear(a, b, c)?;
        (x, r, Some(p))
    } else {
        c.used("tetra-csr-gmres@2");
        let mut diag = Vector::zeros(n);
        let mut offsets = vec![0];
        let mut entries = vec![];
        for (i, row) in rows.into_iter().enumerate() {
            diag[i] = row.get(&i).copied().unwrap_or_default();
            entries.extend(row);
            offsets.push(entries.len());
        }
        let apply = |v: &Vector| {
            Vector::from_fn(n, |i, _| {
                entries[offsets[i]..offsets[i + 1]]
                    .iter()
                    .map(|&(j, a)| a * v[j])
                    .sum()
            })
        };
        let (x, r) = if let Some(pre) = Ilu::factor(&entries, &offsets, c)? {
            c.used("tetra-csr-ilu0@1");
            super::krylov::solve(
                &b,
                apply,
                |x| pre.apply(x, &offsets),
                entries.len() * 3,
                entries.len() * 2,
                "right-ILU(0) GMRES",
                c,
            )?
        } else {
            if !c.options.allow_fallback {
                return Err("nonconvergence: ILU pivot breakdown".into());
            }
            c.warn("ILU pivot breakdown, using right Jacobi");
            super::krylov::gmres(&b, &diag, apply, entries.len(), entries.len(), c)?
        };
        (x, r, None)
    };
    let mut probes = vec![];
    for &p in &q.probes_m {
        let (nodes, w) = mesh.locate(p).ok_or("probe outside finite element mesh")?;
        probes.push(nodes.iter().zip(w).map(|(&j, l)| x[j] * l).sum())
    }
    Ok(Solution {
        probes,
        values: x.as_slice().to_vec(),
        residual,
        pivot,
    })
}

// 8 point Gauss-Legendre on [0,1].
const GL: [(f64, f64); 8] = [
    (0.0198550717512319, 0.0506142681451881),
    (0.1016667612931866, 0.1111905172266872),
    (0.2372337950418355, 0.1568533229389437),
    (0.4082826787521751, 0.1813418916891810),
    (0.5917173212478249, 0.1813418916891810),
    (0.7627662049581645, 0.1568533229389437),
    (0.8983332387068134, 0.1111905172266872),
    (0.9801449282487681, 0.0506142681451881),
];
/// Surface Jacobian is 2 A u. A Duffy map at the collocation point cancels 1/r.
fn kernels(x: Point, face: &Face, v: &[Point], k: f64, own: bool) -> (C, C) {
    let mut s = ZERO;
    let mut d = ZERO;
    let p = face.nodes.map(|i| v[i]);
    let mut integrate = |a: Point, b: Point, z: Point, jac: f64| {
        let height = if own { 0. } else { dot(sub(a, x), face.normal) };
        for &(t, tw) in &GL {
            let delta = add(mul(sub(b, a), 1. - t), mul(sub(z, a), t));
            for &(u, uw) in &GL {
                let y = add(sub(a, x), mul(delta, u));
                let r = norm(y);
                let g = cis(-k * r) * (jac * u * uw * tw / (4. * PI * r));
                s += g;
                if !own {
                    d -= g * (I * k + 1. / r) * (height / r)
                }
            }
        }
    };
    if own {
        for i in 0..3 {
            integrate(x, p[i], p[(i + 1) % 3], face.area * 2. / 3.)
        }
    } else {
        integrate(p[0], p[1], p[2], 2. * face.area)
    }
    (s, d)
}
fn bem(
    mesh: &Mesh,
    q: &Problem,
    band: usize,
    k: f64,
    bc: &[Condition],
    c: &Context,
) -> Result<Solution> {
    let n = mesh.faces.len();
    let incident = |p: Point| {
        q.sources
            .iter()
            .map(|s| {
                let r = dist(p, s.pos_m);
                s.strength_pa_m[band] * cis(-k * r) / r
            })
            .sum::<C>()
    };
    let (x, residual, pivot) = if n > 1200 && matches!(q.domain, Domain::Box { .. }) {
        let b = Vector::from_fn(n, |i, _| incident(mesh.faces[i].centre));
        let (x, r) = box_bem::run(mesh, q, bc, k, b, c)?;
        (x, r, None)
    } else {
        let mut a = Matrix::zeros(n, n);
        let mut b = Vector::zeros(n);
        for (i, f) in mesh.faces.iter().enumerate() {
            c.check()?;
            b[i] = incident(f.centre);
            for (j, g) in mesh.faces.iter().enumerate() {
                let (s, mut d) = kernels(f.centre, g, &mesh.v, k, i == j);
                if i == j {
                    d += 0.5
                }
                if let Some(p) = bc[j].fixed {
                    a[(i, j)] = -s;
                    b[i] -= d * p
                } else {
                    a[(i, j)] = d - s * bc[j].ratio;
                    b[i] += s * bc[j].offset
                }
            }
        }
        let (x, residual, pivot) = if n <= 1200 {
            let (x, r, p) = solve_linear(a, b, c)?;
            (x, r, Some(p))
        } else {
            c.used("panel-gmres@1");
            let apply = |v: &Vector| &a * v;
            let (x, r) = super::krylov::gmres(&b, &a.diagonal(), apply, n * n, n * n, c)?;
            (x, r, None)
        };
        (x, residual, pivot)
    };
    let mut values = vec![];
    let mut flux = vec![];
    for (i, &cond) in bc.iter().enumerate() {
        if let Some(p) = cond.fixed {
            values.push(p);
            flux.push(x[i]);
        } else {
            values.push(x[i]);
            flux.push(cond.offset + cond.ratio * x[i]);
        }
    }
    let mut probes = vec![];
    for &p in &q.probes_m {
        c.check()?;
        let mut y = incident(p);
        for (i, f) in mesh.faces.iter().enumerate() {
            let h = dot(sub(p, f.centre), f.normal);
            if h.abs() < 0.25 * f.area.sqrt() && dist(p, f.centre) < 2. * f.area.sqrt() {
                c.warn("near-panel BEM probe: fixed quadrature may lose accuracy; refine locally");
            }
            let (s, d) = kernels(p, f, &mesh.v, k, false);
            y += s * flux[i] - d * values[i]
        }
        if !y.is_finite() {
            return Err("numeric: BEM probe singularity".into());
        }
        probes.push(y)
    }
    Ok(Solution {
        probes,
        values,
        residual,
        pivot,
    })
}
pub fn solve(q: Problem, boundary_only: bool, c: &Context) -> Result<Value> {
    let air = Air::specified(q.speed_m_s, q.density_kg_m3)?;
    let mesh = Mesh::new(&q.domain, boundary_only, c)?;
    let n = if boundary_only {
        mesh.faces.len()
    } else {
        mesh.v.len()
    };
    let m = q.hz.len();
    axis(&q.hz, 0.01, 96000., 2048)?;
    count(q.probes_m.len(), 1, 65536, "probes")?;
    count(q.sources.len(), 0, 512, "monopoles")?;
    let iterative = n > if boundary_only { 1200 } else { 1300 };
    let structured = boundary_only && iterative && matches!(q.domain, Domain::Box { .. });
    let matrix = if !iterative {
        112 * n * n
    } else if structured {
        5200 * n
    } else if boundary_only {
        16 * n * n + 4096 * n
    } else {
        6144 * n + mesh.elements.len() * 1200
    };
    c.memory(matrix + (q.probes_m.len() + n) * m * 200 + mesh.elements.len() * 450)?;
    c.work(
        ((if iterative { 0 } else { n * n * n / 3 }
            + if boundary_only {
                n * 64 * (if structured { 0 } else { n } + q.probes_m.len())
            } else {
                mesh.elements.len() * (q.probes_m.len() + q.sources.len() + 16)
            }) as u64)
            .saturating_mul(m as u64),
    )?;
    c.begin(m);
    for (key, law) in &q.boundaries {
        if !mesh.faces.iter().any(|f| f.tag == *key) {
            return Err(format!("unknown surface tag {key}"));
        }
        law.check(m)?
    }
    if q.sources.is_empty()
        && !q
            .boundaries
            .values()
            .any(|v| v.pressure_pa.is_some() || v.velocity_out_m_s.is_some())
    {
        return Err("provide at least one physical excitation".into());
    }
    for s in &q.sources {
        if s.strength_pa_m.len() != m
            || s.strength_pa_m
                .iter()
                .any(|z| !z.is_finite() || z.norm() > 1e9)
        {
            return Err("monopole strengths: one finite value per frequency".into());
        }
        if q.probes_m.iter().any(|&p| dist(p, s.pos_m) < 1e-5) {
            return Err("probe at monopole singularity".into());
        }
    }
    for &p in q.probes_m.iter().chain(q.sources.iter().map(|s| &s.pos_m)) {
        if !finite(p) || !mesh.inside(p) {
            return Err(format!("interior source/probe required {p:?}"));
        }
    }
    c.used(if boundary_only {
        "helmholtz-bem@2"
    } else {
        "helmholtz-fem@2"
    });
    c.limit("lossless homogeneous fluid, outward normal velocity, unlisted faces rigid. Linear residual measures algebraic error only. Validate mesh and frequency refinement separately.");
    if boundary_only {
        c.limit("experimental constant triangular collocation, Duffy self integral, fixed quadrature elsewhere. Interior only; unsuitable near singular or nearly touching panels.")
    } else {
        c.limit("P1 tetrahedra, consistent mass; point-source singularities and mesh pollution require local refinement.")
    }
    let mut results = vec![];
    for (band, &f) in q.hz.iter().enumerate() {
        let k = TAU * f / air.speed_m_s;
        let ppw = air.speed_m_s / (mesh.max_edge * f);
        if ppw < 5. {
            return Err(format!(
                "unsupported: only {ppw:.2} elements per wavelength, refine mesh (minimum 5)"
            ));
        }
        if ppw < c.options.level.pick([6., 10., 16.]) {
            c.problem("edge length exceeds target for requested precision")
        }
        let bc = mesh
            .faces
            .iter()
            .map(|g| {
                q.boundaries.get(&g.tag).map_or(Condition::default(), |v| {
                    v.at(band, TAU * f * q.density_kg_m3)
                })
            })
            .collect::<Vec<_>>();
        let sol = if boundary_only {
            bem(&mesh, &q, band, k, &bc, c)?
        } else {
            fem(&mesh, &q, band, k, &bc, c)?
        };
        c.numerical(json!({"hz":f,"residual":sol.residual,"residual_definition":if iterative{"norm(Ax-b)/norm(b)"}else{"norm(Ax-b)/(norm(A)*norm(x)+norm(b))"},"min_to_max_lu_pivot":sol.pivot,"wavelength_over_max_edge":ppw}));
        let mut row = json!({"hz":f,"pressure_pa":sol.probes,"spl_z_db":sol.probes.iter().map(|z|spl(z.norm_sqr())).collect::<Vec<_>>(),
            "residual":sol.residual,"min_to_max_lu_pivot":sol.pivot,"ppw":ppw});
        if q.include_solution {
            row["solution_pa"] = val(sol.values)?
        }
        results.push(row);
        c.step(1);
    }
    let mut output = json!({"linear_solver":if iterative{"gmres"}else{"lu"},"unknowns":n,"max_edge_m":mesh.max_edge,"panels":mesh.faces.len(),"tetrahedra":mesh.elements.len(),
        "sampling":if boundary_only{"panel centroids"}else{"volume vertices"}});
    output["bands"] = Value::Array(results);
    if q.include_solution {
        output["solution_positions_m"] = if boundary_only {
            val(mesh.faces.iter().map(|f| f.centre).collect::<Vec<_>>())?
        } else {
            val(mesh.v)?
        }
    }
    Ok(output)
}

pub(crate) fn port_weights(q: &Problem, bem: bool, c: &Context) -> Result<Vec<(usize, f64)>> {
    let mesh = Mesh::new(&q.domain, bem, c)?;
    let mut weights = BTreeMap::new();
    let mut area = 0.;
    for (i, f) in mesh.faces.iter().enumerate() {
        if f.tag != "box.east" {
            continue;
        }
        area += f.area;
        if bem {
            weights.insert(i, f.area);
        } else {
            for &j in &f.nodes {
                *weights.entry(j).or_insert(0.) += f.area / 3.;
            }
        }
    }
    if area <= 0. {
        return Err("empty port".into());
    }
    Ok(weights.into_iter().map(|(i, v)| (i, v / area)).collect())
}

// Port quadrature is exact for the constant BEM basis and linear FEM trace.
// Require one connected planar rectangle. Never infer a cutoff for an arbitrary tag.
pub(crate) struct Aperture {
    pub weights: Vec<(usize, f64)>,
    pub area: f64,
    pub cutoff: f64,
}
pub(crate) fn apertures(
    q: &Problem,
    bem: bool,
    tags: &[String],
    c: &Context,
) -> Result<Vec<Aperture>> {
    let mesh = Mesh::new(&q.domain, bem, c)?;
    let mut out = vec![];
    for tag in tags {
        let mut edge = BTreeSet::new();
        let mut weights = BTreeMap::new();
        let mut area = 0.;
        let face = mesh
            .faces
            .iter()
            .find(|f| &f.tag == tag)
            .ok_or("port tag missing")?;
        let n = face.normal;
        for (i, f) in mesh.faces.iter().enumerate().filter(|(_, f)| &f.tag == tag) {
            if norm(sub(n, f.normal)) > 1e-7 || dot(n, sub(f.centre, face.centre)).abs() > 1e-8 {
                return Err("port must be oriented and planar".into());
            }
            for j in 0..3 {
                let pair = (f.nodes[j], f.nodes[(j + 1) % 3]);
                if !edge.remove(&(pair.1, pair.0)) {
                    edge.insert(pair);
                }
            }
            area += f.area;
            if bem {
                weights.insert(i, f.area);
            } else {
                for j in f.nodes {
                    *weights.entry(j).or_insert(0.) += f.area / 3.;
                }
            }
        }
        let &(a, b) = edge.first().ok_or("missing port rim")?;
        let origin = mesh.v[a];
        let side = sub(mesh.v[b], origin);
        let u = mul(side, 1. / norm(side));
        let v = cross(n, u);
        let extent = |dir| {
            let mut lo = 0f64;
            let mut hi = 0f64;
            for &(j, _) in &edge {
                let d = dot(sub(mesh.v[j], origin), dir);
                lo = lo.min(d);
                hi = hi.max(d);
            }
            hi - lo
        };
        let x = extent(u);
        let y = extent(v);
        if (x * y - area).abs() > area * 1e-7 || !x.is_finite() || !y.is_finite() {
            return Err("unsupported: require one rectangular port per tag".into());
        }
        out.push(Aperture {
            weights: weights.into_iter().map(|(i, w)| (i, w / area)).collect(),
            area,
            cutoff: q.speed_m_s / (2. * x.max(y)),
        });
    }
    Ok(out)
}
