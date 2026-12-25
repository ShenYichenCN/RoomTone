//! Power-normalized scattering feedback for rectangular modal interfaces on tagged meshes.
use super::{
    helmholtz::{self, Boundary, Problem},
    numeric::*,
    *,
};
use nalgebra::{DMatrix, DVector};
use serde::Deserialize;
use serde_json::{Value, json};
use std::f64::consts::TAU;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Link {
    from: String,
    to: String,
    length_m: f64,
    coefficient: Vec<C>,
    loss_db_m: Vec<f64>,
    reference: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    wave: Problem,
    bem: bool,
    ports: Vec<String>,
    links: Vec<Link>,
}
fn read(a: &Value) -> Result<C> {
    serde_json::from_value(a.clone()).map_err(|e| e.to_string())
}
pub fn solve(mut q: Query, c: &Context) -> Result<Value> {
    let w = &mut q.wave;
    let n = q.ports.len();
    count(n, 1, 16, "ports")?;
    count(q.links.len(), 1, 512, "links")?;
    axis(&w.hz, 0.01, 96000., 2048)?;
    let m = w.hz.len();
    c.memory(m * n * n * 512)?;
    c.work((m * (4 * n * n * n + q.links.len())) as u64)?;
    let z = Air::specified(w.speed_m_s, w.density_kg_m3)?.impedance();
    for (i, t) in q.ports.iter().enumerate() {
        identifier(t)?;
        if q.ports[..i].contains(t) || w.boundaries.contains_key(t) {
            return Err("port tags must be unique and reserved".into());
        }
    }
    let ap = helmholtz::apertures(w, q.bem, &q.ports, c)?;
    let scale: Vec<_> = ap.iter().map(|a| (a.area / z).sqrt()).collect();
    if ap.iter().any(|a| w.hz[m - 1] >= a.cutoff) {
        return Err("unsupported: transverse cutoff reached".into());
    }
    let id = |s: &String| {
        q.ports
            .iter()
            .position(|t| t == s)
            .ok_or("unknown link port")
    };
    let mut g = vec![DMatrix::<C>::zeros(n, n); m];
    for link in &q.links {
        let j = id(&link.from)?;
        let i = id(&link.to)?;
        text(&link.reference, "link reference")?;
        c.source(&link.reference);
        scalar(link.length_m, 1e-6, 1e5, "path length")?;
        if link.coefficient.len() != m || link.loss_db_m.len() != m {
            return Err("one coefficient and loss per frequency".into());
        }
        for (b, matrix) in g.iter_mut().enumerate() {
            scalar(link.loss_db_m[b], 0., 1e4, "loss")?;
            scalar(link.coefficient[b].norm(), 0., 1., "passive coefficient")?;
            matrix[(i, j)] += link.coefficient[b]
                * amp(-link.loss_db_m[b] * link.length_m)
                * cis(-TAU * w.hz[b] * link.length_m / w.speed_m_s);
        }
    }
    let gains = g
        .iter()
        .map(|a| a.clone().svd(false, false).singular_values.max())
        .collect::<Vec<_>>();
    if gains.iter().any(|x| !x.is_finite() || *x > 1. + 1e-10) {
        return Err("active return network: singular value exceeds unity".into());
    }
    for tag in &q.ports {
        w.boundaries.insert(
            tag.clone(),
            Boundary {
                impedance_pa_s_m: Some(vec![C::new(z, 0.); m]),
                ..Default::default()
            },
        );
    }
    w.include_solution = true;
    let base = helmholtz::solve(w.clone(), q.bem, c)?;
    let dof = base["unknowns"].as_u64().ok_or("missing wave solution")? as usize;
    c.memory(
        c.largest_estimate() + (dof + w.probes_m.len()) * m * 240 * n + dof * 256 + m * n * n * 512,
    )?;
    let mut test = w.clone();
    test.sources.clear();
    for bc in test.boundaries.values_mut() {
        for x in [&mut bc.velocity_out_m_s, &mut bc.pressure_pa]
            .into_iter()
            .flatten()
        {
            x.fill(ZERO)
        }
    }
    let mut responses = vec![];
    for tag in &q.ports {
        test.boundaries.get_mut(tag).unwrap().velocity_out_m_s = Some(vec![C::new(-2. / z, 0.); m]);
        responses.push(helmholtz::solve(test.clone(), q.bem, c)?);
        test.boundaries.get_mut(tag).unwrap().velocity_out_m_s = None;
    }
    let mut rows = vec![];
    for (b, &hz) in w.hz.iter().enumerate() {
        c.check()?;
        let avg = |v: &Value, i: usize| -> Result<C> {
            let mut p = ZERO;
            for &(l, t) in &ap[i].weights {
                p += read(&v["bands"][b]["solution_pa"][l])? * t;
            }
            Ok(p)
        };
        let mut free = DVector::zeros(n);
        let mut s = DMatrix::zeros(n, n);
        for i in 0..n {
            free[i] = avg(&base, i)? * scale[i];
            for j in 0..n {
                s[(i, j)] = (avg(&responses[j], i)? - if i == j { ONE } else { ZERO })
                    * (scale[i] / scale[j]);
            }
        }
        let sg = s.clone().svd(false, false).singular_values.max();
        if !sg.is_finite() || sg > 1.01 {
            return Err("nonconvergence: non-passive wave port matrix; refine mesh".into());
        }
        if sg > 1. + 1e-8 {
            c.problem("mesh introduces slight wave gain; verify refinement")
        }
        let mat = DMatrix::identity(n, n) - &s * &g[b];
        let sv = mat.clone().svd(false, false).singular_values;
        if sv.min() < 1e-6 {
            return Err("nonconvergence: singular feedback network".into());
        }
        if sv.min() < 0.05 {
            c.problem("near network resonance; refine mesh and links")
        }
        let out = mat
            .clone()
            .lu()
            .solve(&free)
            .ok_or("nonconvergence: feedback solve")?;
        let inc = &g[b] * &out;
        let residual = (&mat * &out - &free).norm() / free.norm().max(1e-30);
        if residual > 1e-9 || !residual.is_finite() {
            return Err("nonconvergence: network residual".into());
        }
        let get = |key: &str, k: usize| -> Result<C> {
            let mut p = read(&base["bands"][b][key][k])?;
            for j in 0..n {
                p += read(&responses[j]["bands"][b][key][k])? * inc[j] / scale[j]
            }
            if !p.is_finite() {
                return Err("numeric: nonfinite port pressure".into());
            }
            Ok(p)
        };
        let mut ports = vec![];
        for i in 0..n {
            let a = out[i] / scale[i];
            let d = inc[i] / scale[i];
            let mut variance = 0.;
            for &(l, t) in &ap[i].weights {
                variance += t * (get("solution_pa", l)? - a - d).norm_sqr()
            }
            let dev = variance.sqrt() / (a.norm() + d.norm()).max(1e-18);
            if dev > 0.05 {
                c.problem("nonuniform port trace; plane return approximation may be invalid")
            }
            ports.push(json!({"tag":q.ports[i],"area_m2":ap[i].area,"cutoff_hz":ap[i].cutoff,"outgoing_pa":a,"incoming_pa":d,"net_power_w":out[i].norm_sqr()-inc[i].norm_sqr(),"nonuniformity":dev}));
        }
        let probes = (0..w.probes_m.len())
            .map(|i| get("pressure_pa", i))
            .collect::<Result<Vec<_>>>()?;
        let matrix = |x: &DMatrix<C>| {
            (0..n)
                .map(|i| (0..n).map(|j| x[(i, j)]).collect::<Vec<_>>())
                .collect::<Vec<_>>()
        };
        rows.push(json!({"hz":hz,"ports":ports,"pressure_pa":probes,"relative_residual":residual,"min_singular_value":sv.min(),"wave_gain":sg,"return_gain":gains[b],"wave_scattering":matrix(&s),"return_matrix":matrix(&g[b]),"external_loss_w":out.norm_squared()-inc.norm_squared()}));
    }
    c.used("power-normalized-multiport@1");
    c.limit("Planar rectangular interfaces, plane mode only. External paths specified in power waves by the user. Local impedance matches other trace components. No general curved or evanescent return.");
    Ok(json!({"bands":rows,"unknowns":dof}))
}
