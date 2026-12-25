//! 3-D cell-centred leapfrog wave equation, rigid voxel obstacles and
//! real locally reacting outer wall admittance. Neumann ghost faces use zero flux.
use super::{numeric::*, *};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::f64::consts::PI;
use wide::f64x4;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(deny_unknown_fields)]
pub struct VoxelBox {
    pub offset: [usize; 3],
    pub extent: [usize; 3],
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Excitation {
    Mode {
        index: [usize; 3],
        initial_pa: f64,
    },
    Gaussian {
        centre_m: Point,
        width_m: f64,
        initial_pa: f64,
    },
    Flow {
        cell: [usize; 3],
        derivative_m3_s2: Vec<f64>,
    },
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub cells: [usize; 3],
    pub step_m: f64,
    pub dt_s: f64,
    pub steps: usize,
    pub speed_m_s: f64,
    pub density_kg_m3: f64,
    pub excitation: Excitation,
    pub probes: Vec<[usize; 3]>,
    pub max_hz: f64,
    #[serde(default)]
    pub obstacles: Vec<VoxelBox>,
    #[serde(default)]
    pub normalized_admittance: [f64; 6],
    #[serde(default)]
    pub final_volume: bool,
    #[serde(default)]
    pub scalar_reference: bool,
}
pub(crate) struct Grid {
    pub n: [usize; 3],
    pub ncell: usize,
    pub beta: Vec<f64>,
    pub mask: Vec<u32>,
    pub current: Vec<f64>,
    pub previous: Vec<f64>,
    pub lambda2: f64,
    pub source: u32,
    pub injection: Vec<f64>,
    pub probes: Vec<u32>,
    pub irregular: Vec<usize>,
    pub dims_m: Point,
}
pub(crate) struct Output {
    pub samples: Vec<f64>,
    pub last: Vec<f64>,
    pub device: String,
}
impl Grid {
    fn create(q: &Query, c: &Context) -> Result<Self> {
        for n in q.cells {
            count(n, 3, 4096, "cells per axis")?
        }
        count(q.steps, 1, 250000, "steps")?;
        count(q.probes.len(), 1, 4096, "probes")?;
        count(q.obstacles.len(), 0, 1024, "obstacles")?;
        scalar(q.step_m, 1e-5, 20., "step_m")?;
        scalar(q.dt_s, 1e-10, 0.05, "dt_s")?;
        let air = Air::specified(q.speed_m_s, q.density_kg_m3)?;
        let lambda = q.speed_m_s * q.dt_s / q.step_m;
        if lambda > 1. / 3f64.sqrt() {
            return Err("3D CFL exceeded: c*dt/h must be <= 1/sqrt(3)".into());
        }
        scalar(q.max_hz, 0.01, 0.5 / q.dt_s, "max_hz")?;
        let ppw = q.speed_m_s / (q.step_m * q.max_hz);
        if ppw < 6. {
            return Err("fewer than 6 cells per shortest declared wavelength".into());
        }
        if ppw < c.options.level.pick([6., 10., 16.]) {
            c.problem("max_hz below requested spatial resolution in cells/wavelength")
        }
        for &y in &q.normalized_admittance {
            scalar(y, 0., 10., "normalized wall admittance")?
        }
        let n = q.cells;
        let ncell = n.iter().product::<usize>();
        count(ncell, 27, 12_000_000, "voxels")?;
        let total = q.steps * q.probes.len();
        c.memory(ncell * (if q.final_volume { 112 } else { 64 }) + total * 88 + q.steps * 32)?;
        c.work(ncell as u64 * q.steps as u64 + total as u64)?;
        let dims_m = n.map(|k| k as f64 * q.step_m);
        let index = |p: [usize; 3]| -> Result<usize> {
            if (0..3).any(|i| p[i] >= n[i]) {
                return Err("index outside voxel grid".into());
            }
            Ok(p[0] + n[0] * (p[1] + n[1] * p[2]))
        };
        let mut solid = vec![false; ncell];
        for o in &q.obstacles {
            if (0..3).any(|i| {
                o.extent[i] == 0 || o.offset[i] >= n[i] || o.extent[i] > n[i] - o.offset[i]
            }) {
                return Err("solid outside voxel grid".into());
            }
            c.work(o.extent.iter().product::<usize>() as u64)?;
            for z in o.offset[2]..o.offset[2] + o.extent[2] {
                for y in o.offset[1]..o.offset[1] + o.extent[1] {
                    let a = index([o.offset[0], y, z])?;
                    solid[a..a + o.extent[0]].fill(true);
                }
            }
        }
        let point = |p: [usize; 3]| -> Result<u32> {
            let i = index(p)?;
            if solid[i] {
                Err("voxel in rigid obstacle".into())
            } else {
                Ok(i as u32)
            }
        };
        let probes = q
            .probes
            .iter()
            .map(|&p| point(p))
            .collect::<Result<Vec<_>>>()?;
        let mut injection = vec![0.; q.steps];
        let mut source = u32::MAX;
        match &q.excitation {
            Excitation::Flow {
                cell,
                derivative_m3_s2: v,
            } => {
                source = point(*cell)?;
                count(v.len(), 1, q.steps, "flow derivative history")?;
                for (&x, y) in v.iter().zip(&mut injection) {
                    scalar(x, -1e6, 1e6, "volume acceleration")?;
                    *y = x * air.density_kg_m3 * (q.speed_m_s * q.dt_s).powi(2) / q.step_m.powi(3);
                }
                c.limit("cell source samples dQ/dt at n*dt; source spectrum is caller controlled, above-band energy not suppressed");
            }
            Excitation::Mode {
                index: m,
                initial_pa,
            } => {
                if !q.obstacles.is_empty() || q.normalized_admittance != [0.; 6] {
                    return Err("mode excitation requires an unobstructed rigid box".into());
                }
                scalar(*initial_pa, -1e6, 1e6, "initial_pa")?;
                if (0..3).any(|j| m[j] >= n[j]) {
                    return Err("mode above grid Nyquist".into());
                }
                let f = norm(std::array::from_fn(|i| m[i] as f64 / dims_m[i])) * q.speed_m_s * 0.5;
                if f > q.max_hz {
                    return Err("initial mode outside declared bandwidth".into());
                }
            }
            Excitation::Gaussian {
                centre_m,
                width_m,
                initial_pa,
            } => {
                scalar(*width_m, q.step_m * 1.5, 1e5, "Gaussian width")?;
                scalar(*initial_pa, -1e6, 1e6, "initial_pa")?;
                for k in 0..3 {
                    scalar(centre_m[k], 0., dims_m[k], "Gaussian centre")?
                }
                c.limit("initial Gaussian at rest; energy beyond declared bandwidth may disperse");
            }
        }
        let mut mask = vec![0; ncell];
        let mut current = vec![0.; ncell];
        let mut beta = vec![0.; ncell];
        let mut irregular = vec![];
        let shift = [1, n[0], n[0] * n[1]];
        for z in 0..n[2] {
            c.check()?;
            for y in 0..n[1] {
                for x in 0..n[0] {
                    let abc = [x, y, z];
                    let i = index(abc)?;
                    if solid[i] {
                        mask[i] = 64;
                        irregular.push(i);
                        continue;
                    }
                    for k in 0..3 {
                        if abc[k] == 0 {
                            beta[i] += q.normalized_admittance[[0, 3, 4][k]] * lambda * 0.5
                        } else if !solid[i - shift[k]] {
                            mask[i] |= 1 << (2 * k)
                        }
                        if abc[k] + 1 == n[k] {
                            beta[i] += q.normalized_admittance[[1, 2, 5][k]] * lambda * 0.5
                        } else if !solid[i + shift[k]] {
                            mask[i] |= 2 << (2 * k)
                        }
                    }
                    if mask[i] != 63 {
                        irregular.push(i)
                    }
                    let p = abc.map(|k| (k as f64 + 0.5) * q.step_m);
                    current[i] = match q.excitation {
                        Excitation::Mode {
                            index: m,
                            initial_pa,
                        } => {
                            initial_pa
                                * (0..3)
                                    .map(|k| (PI * m[k] as f64 * p[k] / dims_m[k]).cos())
                                    .product::<f64>()
                        }
                        Excitation::Gaussian {
                            centre_m,
                            width_m,
                            initial_pa,
                        } => initial_pa * (-0.5 * (dist(p, centre_m) / width_m).powi(2)).exp(),
                        Excitation::Flow { .. } => 0.,
                    }
                }
            }
        }
        let mut grid = Self {
            n,
            ncell,
            beta,
            mask,
            current,
            previous: vec![0.; ncell],
            lambda2: lambda * lambda,
            source,
            injection,
            probes,
            irregular,
            dims_m,
        };
        // Initial velocity is zero. Nonzero forcing at t=0 contributes half a step.
        for i in 0..ncell {
            let force = if i == source as usize {
                grid.injection[0]
            } else {
                0.
            };
            grid.previous[i] = grid.current[i] + 0.5 * (grid.lambda2 * grid.laplace(i) + force)
        }
        Ok(grid)
    }
    fn laplace(&self, i: usize) -> f64 {
        let mut l = 0.;
        let mask = self.mask[i];
        let p = &self.current;
        for (axis, d) in [1, self.n[0], self.n[0] * self.n[1]]
            .into_iter()
            .enumerate()
        {
            if mask & (1 << (2 * axis)) != 0 {
                l += p[i - d] - p[i]
            }
            if mask & (2 << (2 * axis)) != 0 {
                l += p[i + d] - p[i]
            }
        }
        l
    }
    fn scalar(&mut self, i: usize) {
        let beta = self.beta[i];
        self.previous[i] = (2. * self.current[i] - (1. - beta) * self.previous[i]
            + self.lambda2 * self.laplace(i))
            / (1. + beta);
    }
    fn simd(&mut self) {
        // Only update complete runs of four interior voxels. No relay through solid cells.
        let end = self.ncell;
        let n = self.n[0];
        let plane = n * self.n[1];
        let mut start = 0;
        for k in 0..=self.irregular.len() {
            let stop = self.irregular.get(k).copied().unwrap_or(end);
            let mut i = start;
            while i + 4 <= stop {
                let load = |p: &[f64], j: usize| f64x4::new(p[j..j + 4].try_into().unwrap());
                let p = &self.current;
                let u = load(p, i);
                let mut lap = f64x4::splat(0.);
                for d in [1, n, plane] {
                    lap += load(p, i - d) - u;
                    lap += load(p, i + d) - u;
                }
                let v = u * 2. - load(&self.previous, i) + lap * self.lambda2;
                self.previous[i..i + 4].copy_from_slice(&v.to_array());
                i += 4;
            }
            for j in i..(stop + 1).min(end) {
                self.scalar(j)
            }
            start = stop + 1;
        }
    }
    fn cpu(&mut self, scalar: bool, c: &Context) -> Result<Output> {
        let mut samples = Vec::with_capacity(self.probes.len() * self.injection.len());
        let device = if scalar {
            "cpu-scalar-f64"
        } else {
            "cpu-wide-f64x4"
        };
        c.backend(device);
        for k in 0..self.injection.len() {
            c.check()?;
            if scalar {
                for j in 0..self.ncell {
                    self.scalar(j)
                }
            } else {
                self.simd()
            }
            if self.source != u32::MAX {
                let i = self.source as usize;
                self.previous[i] += self.injection[k] / (1. + self.beta[i]);
            }
            std::mem::swap(&mut self.previous, &mut self.current);
            for &i in &self.probes {
                samples.push(self.current[i as usize])
            }
            c.step(1);
        }
        Ok(Output {
            samples,
            last: std::mem::take(&mut self.current),
            device: device.into(),
        })
    }
}
pub fn solve(q: Query, c: &Context) -> Result<Value> {
    let mut g = Grid::create(&q, c)?;
    c.begin(q.steps);
    c.used("leapfrog-fdtd-3d@2");
    c.limit("second order, cell-centred staircase obstacles; time-independent real wall admittance, no atmospheric dispersion; time samples after each step; x fastest");
    let output = if c.options.backend == Backend::Cpu || q.scalar_reference {
        if q.scalar_reference && c.options.backend == Backend::Gpu {
            return Err("scalar_reference conflicts with GPU request".into());
        }
        g.cpu(q.scalar_reference, c)?
    } else {
        match gpu::solve(&g, c) {
            Ok(v) => {
                c.backend(&v.device);
                v
            }
            Err(e) if c.options.allow_fallback => {
                c.check()?;
                c.warn(&format!(
                    "OpenCL unavailable, recomputed from initial state on CPU: {e}"
                ));
                c.begin(q.steps);
                g.cpu(false, c)?
            }
            Err(e) => return Err(e),
        }
    };
    if output
        .samples
        .iter()
        .chain(&output.last)
        .any(|x| !x.is_finite())
    {
        return Err("numeric: FDTD non-finite solution".into());
    }
    let lambda = q.speed_m_s * q.dt_s / q.step_m;
    let kh = 2. * PI * q.max_hz * q.step_m / q.speed_m_s;
    let phase_ratio = 2. * (lambda * (kh / 2.).sin()).asin() / (lambda * kh);
    c.numerical(json!({"cfl_3d":lambda*3f64.sqrt(),"ppw_at_declared_max":2.*PI/kh,"axis_phase_speed_ratio":phase_ratio}));
    let mut v = json!({"device":output.device,"time_origin_s":q.dt_s,"dt_s":q.dt_s,"dimensions_m":g.dims_m,
        "probe_count":q.probes.len(),"samples_pa_time_major":output.samples,"peak_final_pa":output.last.iter().map(|x|x.abs()).fold(0.,f64::max)});
    if q.final_volume {
        v["volume_pa"] = Value::Array(
            output
                .last
                .into_iter()
                .zip(&g.mask)
                .map(|(x, &m)| if m == 64 { Value::Null } else { json!(x) })
                .collect(),
        )
    }
    Ok(v)
}
