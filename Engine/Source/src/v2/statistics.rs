//! Diffuse-field estimates and a reciprocal, power-conserving SEA network.
use super::{geo::World, numeric::*, *};
use nalgebra::{DMatrix, DVector, SymmetricEigen};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::f64::consts::LN_10;

#[derive(Serialize, Clone, Debug)]
pub struct DecayBand {
    pub hz: f64,
    pub area_m2: f64,
    pub absorption_area_m2: f64,
    pub air_area_m2: f64,
    pub mean_loss: f64,
    pub sabine_s: Option<f64>,
    pub eyring_s: Option<f64>,
    pub millington_sette_s: Option<f64>,
}
pub(crate) fn decay(w: &World, c: &Context) -> Result<Vec<DecayBand>> {
    let v = w
        .volume
        .ok_or("unsupported: open domain has no diffuse reverberation time")?;
    let n = c.options.level.pick([8, 24, 64]);
    let mut entries = vec![];
    for (idx, face) in w.faces.iter().enumerate() {
        let outside = idx < w.enclosing;
        let factor = if outside { 1. } else { 2. };
        let a = face.poly.area - face.patches.iter().map(|p| p.area).sum::<f64>();
        if a > EPS_AREA {
            entries.push((factor * a, face.poly.material, outside))
        }
        entries.extend(
            face.patches
                .iter()
                .map(|p| (factor * p.area, p.material, outside)),
        );
    }
    if !w.screens.is_empty() {
        c.warn("lumped transmission screens excluded from diffuse room volume and absorption")
    }
    c.limit("diffuse isotropic energy, sufficient mixing, no position information; internal partitions use two exposed sides and only dissipation");
    c.used("sabine+eyring+millington-sette@2");
    let mut result = vec![];
    for &f in &w.s.hz {
        c.work((entries.len() * n) as u64)?;
        let mut sab = 0.;
        let mut ms = 0.;
        let mut area = 0.;
        for &(a, j, outside) in &entries {
            let mat = &w.s.materials[j];
            let mut loss = 0.;
            for i in 0..n {
                // Uniform in mu² integrates 2 mu dmu over incident solid angle.
                let mu = ((i as f64 + 0.5) / n as f64).sqrt();
                let b = mat.at(f, mu, w.air)?;
                if !b.in_domain && mat.assembly.is_some() {
                    return Err("statistical boundary out of domain".into());
                }
                loss += b.alpha
                    + if outside {
                        b.transmission.norm_sqr()
                    } else {
                        0.
                    }
            }
            loss /= n as f64;
            area += a;
            sab += a * loss;
            ms -= a * (-loss).ln_1p();
        }
        let avg = sab / area;
        let air = 4. * v * w.air.loss(f) * LN_10 / 10.;
        let t = |loss: f64| {
            let denom = loss + air;
            (denom > 0. && denom.is_finite()).then(|| 24. * LN_10 * v / (w.air.speed_m_s * denom))
        };
        if avg > 0.3 {
            c.warn("high mean loss: small-loss Sabine approximation may be biased")
        }
        if !ms.is_finite() || avg >= 1. || sab + air <= 0. {
            c.warn("singular diffuse estimate returned null")
        }
        result.push(DecayBand {
            hz: f,
            area_m2: area,
            absorption_area_m2: sab,
            air_area_m2: air,
            mean_loss: avg,
            sabine_s: t(sab),
            eyring_s: t(-area * (-avg).ln_1p()),
            millington_sette_s: t(ms),
        });
    }
    Ok(result)
}
const EPS_AREA: f64 = 1e-10;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RoomQuery {
    pub scene: Scene,
}
pub fn room(q: RoomQuery, c: &Context) -> Result<Value> {
    let w = World::new(&q.scene, c)?;
    Ok(json!({"volume_m3":w.volume,"air":w.air,"bands":decay(&w,c)?}))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Zone {
    id: String,
    volume_m3: f64,
    loss_area_m2: Vec<f64>,
    initial_j: Vec<f64>,
    source_w: Vec<f64>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Coupling {
    a: String,
    b: String,
    area_m2: f64,
    transmission: Vec<f64>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Zones {
    environment: Atmosphere,
    hz: Vec<f64>,
    times_s: Vec<f64>,
    zones: Vec<Zone>,
    links: Vec<Coupling>,
}
pub fn zones(q: Zones, c: &Context) -> Result<Value> {
    let n = q.zones.len();
    let bands = q.hz.len();
    count(n, 1, 128, "zones")?;
    count(q.links.len(), 0, 16384, "zone links")?;
    axis(&q.hz, 1., 96000., 256)?;
    axis(&q.times_s, 0., 86400., 10000)?;
    c.work((n * n * (n + q.times_s.len()) * bands + q.links.len() * bands) as u64)?;
    c.memory(bands * q.times_s.len() * (512 + 160 * n))?;
    let air = q.environment.derive(c)?;
    let idx = |name: &str| {
        q.zones
            .iter()
            .position(|z| z.id == name)
            .ok_or("unknown zone")
    };
    for (i, z) in q.zones.iter().enumerate() {
        identifier(&z.id)?;
        if idx(&z.id)? != i {
            return Err("duplicate zone".into());
        }
        scalar(z.volume_m3, 0.001, 1e12, "zone volume")?;
        for v in [&z.loss_area_m2, &z.initial_j, &z.source_w] {
            count(v.len(), bands, bands, "zone bands")?;
            for &x in v {
                scalar(x, 0., 1e10, "zone input")?
            }
        }
    }
    let links = q
        .links
        .iter()
        .map(|link| {
            let (a, b) = (idx(&link.a)?, idx(&link.b)?);
            if a == b {
                return Err("self link".into());
            }
            scalar(link.area_m2, 0., 1e9, "link area")?;
            count(link.transmission.len(), bands, bands, "transmission")?;
            for &x in &link.transmission {
                scalar(x, 0., 1., "transmission")?
            }
            Ok((a, b, link))
        })
        .collect::<Result<Vec<_>>>()?;
    c.limit("well-mixed zones; initial energy J, continuous input W, link transmission is a power fraction; loss areas must exclude link exchange");
    c.used("reciprocal-sea@2");
    let root = DVector::from_iterator(n, q.zones.iter().map(|z| z.volume_m3.sqrt()));
    let mut result = vec![];
    for (b, &hz) in q.hz.iter().enumerate() {
        c.check()?;
        let mut l = DMatrix::<f64>::zeros(n, n);
        let mut initial = DVector::zeros(n);
        let mut input = DVector::zeros(n);
        for (i, z) in q.zones.iter().enumerate() {
            l[(i, i)] = air.speed_m_s
                * (z.loss_area_m2[b] / (4. * z.volume_m3) + air.loss(hz) * LN_10 / 10.);
            initial[i] = z.initial_j[b] / root[i];
            input[i] = z.source_w[b] / root[i];
        }
        for &(i, j, link) in &links {
            let g = air.speed_m_s * link.transmission[b] * link.area_m2 / 4.;
            l[(i, i)] += g / root[i].powi(2);
            l[(j, j)] += g / root[j].powi(2);
            l[(i, j)] -= g / (root[i] * root[j]);
            l[(j, i)] = l[(i, j)];
        }
        let spec = SymmetricEigen::try_new(l.clone(), 1e-14, 300 * n)
            .ok_or("nonconvergence: SEA eigensystem")?;
        let u = spec.eigenvectors;
        let rates = spec.eigenvalues;
        let residual = (&l * &u - &u * DMatrix::from_diagonal(&rates)).norm() / l.norm().max(1.);
        if residual > 1e-8 || rates.min() < -1e-10 * l.norm().max(1.) {
            return Err("numeric: SEA spectral residual or passivity".into());
        }
        let a = u.transpose() * initial;
        let p = u.transpose() * input;
        let mut frames = vec![];
        for &t in &q.times_s {
            let x = DVector::from_iterator(
                n,
                (0..n).map(|i| {
                    let d = rates[i].max(0.);
                    a[i] * (-d * t).exp() + p[i] * if d == 0. { t } else { -(-d * t).exp_m1() / d }
                }),
            );
            let mut e = (&u * x).component_mul(&root);
            let scale = e.amax().max(1e-15);
            if e.min() < -1e-8 * scale {
                return Err("numeric: negative zone energy".into());
            }
            for x in e.iter_mut() {
                *x = x.max(0.)
            }
            let pa2: Vec<_> = e
                .iter()
                .zip(&q.zones)
                .map(|(e, z)| e / z.volume_m3 * air.density_kg_m3 * air.speed_m_s.powi(2))
                .collect();
            frames.push(
                json!({"time_s":t,"energy_j":e.as_slice(),"total_j":e.sum(),"mean_square_pa2":pa2}),
            );
        }
        result.push(json!({"hz":hz,"rates_s_inv":rates.as_slice(),"spectral_residual":residual,"frames":frames}))
    }
    Ok(
        json!({"zone_ids":q.zones.iter().map(|z|&z.id).collect::<Vec<_>>(),"air":air,"bands":result}),
    )
}
