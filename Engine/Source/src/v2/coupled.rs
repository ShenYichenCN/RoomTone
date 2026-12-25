//! Plane-wave port feedback by linear superposition. The outer section is
//! a rigid constant-section extension carrying a single axial specular ray.
use super::{
    helmholtz::{Boundary, Domain, Problem},
    numeric::*,
    *,
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::f64::consts::TAU;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub wave: Problem,
    pub bem: bool,
    pub extension_m: f64,
    pub reflection: Vec<C>,
    pub attenuation_db_m: Vec<f64>,
    pub reference: String,
}
pub fn solve(mut q: Query, c: &Context) -> Result<Value> {
    let w = &mut q.wave;
    let m = w.hz.len();
    let Domain::Box { size_m, .. } = &w.domain else {
        return Err("unsupported: rectangular east port only".into());
    };
    if w.boundaries.contains_key("box.east")
        || q.reflection.len() != m
        || q.attenuation_db_m.len() != m
    {
        return Err("reserve box.east and specify termination data at all frequencies".into());
    }
    scalar(q.extension_m, 1e-4, 1e4, "extension length")?;
    text(&q.reference, "termination provenance")?;
    c.source(&q.reference);
    let cutoff = w.speed_m_s / (2. * size_m[1].max(size_m[2]));
    for j in 0..m {
        if w.hz[j] >= cutoff || !q.reflection[j].is_finite() || q.reflection[j].norm() > 1. {
            return Err("unsupported: passive plane mode below transverse cutoff required".into());
        }
        scalar(q.attenuation_db_m[j], 0., 1000., "propagation loss")?;
    }
    let z = w.density_kg_m3 * w.speed_m_s;
    let mesh = helmholtz::port_weights(w, q.bem, c)?;
    w.include_solution = true;
    let matched = Boundary {
        impedance_pa_s_m: Some(vec![C::new(z, 0.); m]),
        ..Default::default()
    };
    w.boundaries.insert("box.east".into(), matched);
    let base = helmholtz::solve(w.clone(), q.bem, c)?;
    let mut test = w.clone();
    test.sources.clear();
    for law in test.boundaries.values_mut() {
        for vec in [&mut law.velocity_out_m_s, &mut law.pressure_pa]
            .into_iter()
            .flatten()
        {
            vec.fill(ZERO)
        }
    }
    test.boundaries
        .get_mut("box.east")
        .unwrap()
        .velocity_out_m_s = Some(vec![C::new(-2. / z, 0.); m]);
    let unit = helmholtz::solve(test, q.bem, c)?;
    let read = |v: &Value| serde_json::from_value::<C>(v.clone()).map_err(|e| e.to_string());
    let mut rows = vec![];
    for (j, &f) in w.hz.iter().enumerate() {
        let a = &base["bands"][j];
        let b = &unit["bands"][j];
        let average = |v: &Value| -> Result<C> {
            let mut p = ZERO;
            for &(i, t) in &mesh {
                p += read(&v["solution_pa"][i])? * t
            }
            Ok(p)
        };
        let free = average(a)?;
        let back = average(b)? - ONE;
        let g = q.reflection[j]
            * cis(-2. * TAU * f * q.extension_m / w.speed_m_s)
            * amp(-2. * q.extension_m * q.attenuation_db_m[j]);
        let denom = ONE - g * back;
        if denom.norm() < 1e-6 || !denom.is_finite() {
            return Err("nonconvergence: port feedback pole".into());
        }
        if back.norm() > 1.01 {
            return Err("nonconvergence: non-passive wave return".into());
        }
        if denom.norm() < 0.05 {
            c.problem("near feedback resonance; refine mesh")
        }
        let outgoing = free / denom;
        let incoming = g * outgoing;
        let p = outgoing + incoming;
        let v = (outgoing - incoming) / z;
        let power = (p * v.conj()).re * size_m[1] * size_m[2];
        let mut probes = vec![];
        for i in 0..w.probes_m.len() {
            probes.push(read(&a["pressure_pa"][i])? + incoming * read(&b["pressure_pa"][i])?)
        }
        let residual = (free + back * incoming - outgoing).norm();
        let mut variance = 0.;
        for &(i, t) in &mesh {
            variance += t
                * (read(&a["solution_pa"][i])? + incoming * read(&b["solution_pa"][i])? - p)
                    .norm_sqr()
        }
        let variation = variance.sqrt() / (outgoing.norm() + incoming.norm()).max(1e-20);
        if variation > 0.05 {
            c.problem("nonuniform port field; omitted higher modes may be significant")
        }
        rows.push(json!({"hz":f,"pressure_pa":probes,"matched_out_pa":free,"wave_return":back,"geometric_return":g,"outgoing_pa":outgoing,"incoming_pa":incoming,"port_velocity_m_s":v,"net_power_w":power,"port_nonuniformity":variation,"loop_residual_pa":residual,"pole_distance":denom.norm()}));
    }
    c.used("two-way-plane-port@1");
    c.limit("Single plane mode only. Uniform east port at equal cross section. Other transverse components matched locally. No duct evanescent return or free-field spreading.");
    Ok(json!({"cutoff_hz":cutoff,"bands":rows}))
}
