//! Versioned local boundary data and plane-wave transfer matrices.
//! alpha is dissipated power only. R, T are pressure ratios in the same surrounding fluid.
use super::{Air, Context, Result, numeric::*};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::f64::consts::TAU;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Origin {
    Measured,
    Literature,
    Manufacturer,
    Theory,
    Estimate,
    Unverified,
    AiCandidate,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Evidence {
    pub kind: Origin,
    pub reference: String,
    pub method: String,
    pub conditions: String,
    pub applicability: String,
    pub revision: String,
    pub history: Vec<String>,
    pub rights: String,
    pub reviewed: bool,
    #[serde(default)]
    pub uncertainty_db: Option<f64>,
}
impl Evidence {
    pub fn check(&self, id: &str, c: &Context) -> Result<()> {
        for (s, n) in [
            (&self.reference, "reference"),
            (&self.method, "method"),
            (&self.conditions, "conditions"),
            (&self.applicability, "applicability"),
            (&self.revision, "revision"),
            (&self.rights, "rights"),
        ] {
            text(s, n)?
        }
        count(self.history.len(), 1, 64, "history")?;
        for s in &self.history {
            text(s, "revision entry")?
        }
        if self.kind == Origin::AiCandidate {
            return Err("AI appearance candidates cannot enter physical data".into());
        }
        if self.reviewed && matches!(self.kind, Origin::Unverified | Origin::Estimate) {
            return Err("unverified or estimated data cannot assert reviewed status".into());
        }
        if !self.reviewed {
            if c.options.require_reviewed {
                return Err(format!("unreviewed record {id} excluded by policy"));
            }
            c.problem(&format!("{id}: unreviewed evidence"));
        }
        c.source(&format!(
            "{}@{} {:?}: {}",
            id, self.revision, self.kind, self.reference
        ));
        if let Some(u) = self.uncertainty_db {
            scalar(u, 0., 120., "uncertainty_db")?;
            let v = json!({"id":id,"standard_db":u,"reference":self.reference});
            if self.kind == Origin::Measured {
                c.measurement(v)
            } else {
                c.input_error(v)
            }
        }
        Ok(())
    }
    pub fn theoretical(reference: &str, method: &str, conditions: &str) -> Self {
        Self {
            kind: Origin::Theory,
            reference: reference.into(),
            method: method.into(),
            conditions: conditions.into(),
            applicability: "specified ideal model only".into(),
            revision: "1".into(),
            history: vec!["model definition".into()],
            rights: "model parameters of this scene".into(),
            reviewed: false,
            uncertainty_db: None,
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Spectrum {
    pub hz: Vec<f64>,
    #[serde(default)]
    pub alpha: Option<Vec<f64>>,
    #[serde(default)]
    pub reflection: Option<Vec<C>>,
    #[serde(default)]
    pub impedance_pa_s_m: Option<Vec<C>>,
    pub scatter: Vec<f64>,
    #[serde(default)]
    pub tl_db: Option<Vec<f64>>,
    #[serde(default)]
    pub transmission_phase_deg: Option<Vec<f64>>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Layer {
    Air {
        depth_m: f64,
    },
    Porous {
        depth_m: f64,
        flow_pa_s_m2: f64,
    },
    Sheet {
        mass_kg_m2: f64,
        resistance_pa_s_m: f64,
    },
    Fluid {
        depth_m: f64,
        density_kg_m3: f64,
        speed_m_s: f64,
        loss_db_m: f64,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Backing {
    Rigid,
    Open,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Assembly {
    pub layers: Vec<Layer>,
    pub backing: Backing,
    pub scatter: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Material {
    pub id: String,
    pub name: String,
    pub category: String,
    pub evidence: Evidence,
    pub mounting: String,
    pub substrate: String,
    #[serde(default)]
    pub density_kg_m3: Option<f64>,
    #[serde(default)]
    pub thickness_m: Option<f64>,
    #[serde(default)]
    pub rating_rw_db: Option<f64>,
    #[serde(default)]
    pub spectrum: Option<Spectrum>,
    #[serde(default)]
    pub assembly: Option<Assembly>,
}
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Response {
    pub reflection: C,
    pub transmission: C,
    pub alpha: f64,
    pub scatter: f64,
    pub specular: C,
    pub scattered_fraction: f64,
    pub impedance_pa_s_m: Option<C>,
    pub admittance_m_pa_s: Option<C>,
    pub determinant_error: Option<f64>,
    pub in_domain: bool,
}
fn response(r: C, t: C, s: f64, q: f64, det: Option<f64>, in_domain: bool) -> Result<Response> {
    let a = 1. - r.norm_sqr() - t.norm_sqr();
    if !r.is_finite()
        || !t.is_finite()
        || !a.is_finite()
        || a < -1e-8
        || a > 1.00000001
        || !q.is_finite()
        || det.is_some_and(|d| !d.is_finite())
    {
        return Err(format!(
            "numeric: passive boundary failed, 1-|R|²-|T|² = {a}"
        ));
    }
    Ok(Response {
        reflection: r,
        transmission: t,
        alpha: a.max(0.),
        scatter: s,
        specular: r * (1. - s).sqrt(),
        scattered_fraction: r.norm_sqr() * s,
        impedance_pa_s_m: ((ONE - r).norm() > 1e-14).then(|| q * (ONE + r) / (ONE - r)),
        admittance_m_pa_s: ((ONE + r).norm() > 1e-14).then(|| (ONE - r) / (q * (ONE + r))),
        determinant_error: det,
        in_domain,
    })
}
impl Spectrum {
    fn validate(&self) -> Result<()> {
        axis(&self.hz, 0.01, 192000., 8192)?;
        let n = self.hz.len();
        let check = |x: &[f64], lo, hi, name| -> Result<()> {
            count(x.len(), n, n, name)?;
            for &a in x {
                scalar(a, lo, hi, name)?
            }
            Ok(())
        };
        check(&self.scatter, 0., 1., "scatter")?;
        if let Some(x) = &self.alpha {
            check(x, 0., 1., "alpha")?
        }
        if let Some(x) = &self.tl_db {
            check(x, 0., 300., "tl_db")?
        }
        if let Some(x) = &self.transmission_phase_deg {
            if self.tl_db.is_none() {
                return Err("phase requires transmission loss".into());
            }
            check(x, -1e6, 1e6, "transmission_phase_deg")?
        }
        if self.alpha.is_some() as u8
            + self.reflection.is_some() as u8
            + self.impedance_pa_s_m.is_some() as u8
            != 1
        {
            return Err(
                "choose exactly one primary representation: alpha, reflection or impedance_pa_s_m"
                    .into(),
            );
        }
        for x in [&self.reflection, &self.impedance_pa_s_m]
            .into_iter()
            .flatten()
        {
            count(x.len(), n, n, "complex axis")?;
            if x.iter().any(|z| !z.is_finite() || z.norm() > 1e12) {
                return Err("complex value out of range".into());
            }
        }
        if self
            .impedance_pa_s_m
            .as_ref()
            .is_some_and(|x| x.iter().any(|z| z.re < 0.))
        {
            return Err("non-passive impedance".into());
        }
        Ok(())
    }
    fn eval(&self, f: f64, mu: f64, z0: f64) -> Result<Response> {
        let (i, j, w, held) = bracket(&self.hz, f, true);
        let part = |v: &[f64]| v[i] + w * (v[j] - v[i]);
        let zpart = |v: &[C]| v[i] + w * (v[j] - v[i]);
        let q = z0 / mu.max(1e-8);
        let t = self.tl_db.as_ref().map_or(ZERO, |tl| {
            C::from_polar(
                amp(-part(tl)),
                self.transmission_phase_deg
                    .as_ref()
                    .map_or(0., |v| part(v).to_radians()),
            )
        });
        let r = if let Some(v) = &self.reflection {
            zpart(v)
        } else if let Some(v) = &self.impedance_pa_s_m {
            let z = zpart(v);
            (z - q) / (z + q)
        } else {
            let remainder =
                1. - part(self.alpha.as_ref().ok_or("missing boundary")?) - t.norm_sqr();
            if remainder < -1e-10 {
                return Err("dissipation plus transmission exceeds incident energy".into());
            }
            C::new(remainder.max(0.).sqrt(), 0.)
        };
        response(r, t, part(&self.scatter), q, None, !held)
    }
}
impl Assembly {
    pub fn validate(&self) -> Result<()> {
        scalar(self.scatter, 0., 1., "scatter")?;
        count(self.layers.len(), 1, 24, "layers")?;
        for layer in &self.layers {
            match *layer {
                Layer::Sheet {
                    mass_kg_m2,
                    resistance_pa_s_m,
                } => {
                    scalar(mass_kg_m2, 0., 5000., "sheet mass")?;
                    scalar(resistance_pa_s_m, 0., 1e9, "resistance")?
                }
                Layer::Air { depth_m } => scalar(depth_m, 1e-6, 50., "air gap")?,
                Layer::Porous {
                    depth_m,
                    flow_pa_s_m2,
                } => {
                    scalar(depth_m, 1e-6, 10., "depth")?;
                    scalar(flow_pa_s_m2, 100., 1e7, "flow resistivity")?
                }
                Layer::Fluid {
                    depth_m,
                    density_kg_m3,
                    speed_m_s,
                    loss_db_m,
                } => {
                    scalar(depth_m, 1e-6, 50., "depth")?;
                    scalar(density_kg_m3, 0.01, 3e4, "density")?;
                    scalar(speed_m_s, 1., 12000., "wave speed")?;
                    scalar(loss_db_m, 0., 5000., "layer loss")?
                }
            }
        }
        Ok(())
    }
    fn eval(&self, f: f64, mu: f64, air: Air) -> Result<Response> {
        let w = TAU * f;
        let k = w / air.speed_m_s;
        let z0 = air.impedance();
        let q = z0 / mu.max(1e-8);
        let kt2 = k * k * (1. - mu * mu);
        let mut valid = true;
        let mut m = nalgebra::Matrix2::<C>::identity();
        for l in &self.layers {
            let layer = if let Layer::Sheet {
                mass_kg_m2,
                resistance_pa_s_m,
            } = *l
            {
                nalgebra::Matrix2::new(ONE, C::new(resistance_pa_s_m, w * mass_kg_m2), ZERO, ONE)
            } else {
                let (d, kp, z) = match *l {
                    Layer::Air { depth_m } => (depth_m, ONE * k, ONE * z0),
                    Layer::Porous {
                        depth_m,
                        flow_pa_s_m2,
                    } => {
                        let x = air.density_kg_m3 * f / flow_pa_s_m2;
                        valid &= (0.01..=1.).contains(&x);
                        (
                            depth_m,
                            C::new(1. + 0.0978 * x.powf(-0.7), -0.189 * x.powf(-0.595)) * k,
                            C::new(1. + 0.0571 * x.powf(-0.754), -0.087 * x.powf(-0.732)) * z0,
                        )
                    }
                    Layer::Fluid {
                        depth_m,
                        density_kg_m3,
                        speed_m_s,
                        loss_db_m,
                    } => {
                        let kp = C::new(w / speed_m_s, -loss_db_m * std::f64::consts::LN_10 / 20.);
                        (depth_m, kp, density_kg_m3 * w / kp)
                    }
                    _ => unreachable!(),
                };
                let mut kn = (kp * kp - kt2).sqrt();
                if kn.im > 0. {
                    kn = -kn
                }
                let a = kn * d;
                if a.im.abs() > 50. {
                    return Err("numeric: transfer matrix evanescent growth, use a thinner layer or lower loss".into());
                }
                let sinc = if a.norm() < 1e-8 {
                    ONE - a * a / 6.
                } else {
                    a.sin() / a
                };
                nalgebra::Matrix2::new(
                    a.cos(),
                    I * z * kp * d * sinc,
                    I * kn * kn * d * sinc / (z * kp),
                    a.cos(),
                )
            };
            m *= layer;
        }
        let (a, b, c, d) = (m[(0, 0)], m[(0, 1)], m[(1, 0)], m[(1, 1)]);
        let (r, t) = match self.backing {
            Backing::Rigid => ((a - c * q) / (a + c * q), ZERO),
            Backing::Open => {
                let front = a + b / q;
                let rear = c * q + d;
                ((front - rear) / (front + rear), 2. / (front + rear))
            }
        };
        response(
            r,
            t,
            self.scatter,
            q,
            Some((a * d - b * c - ONE).norm()),
            valid,
        )
    }
}
impl Material {
    pub fn validate(&self, air: Air, c: &Context) -> Result<()> {
        identifier(&self.id)?;
        self.evidence.check(&self.id, c)?;
        for (s, key) in [
            (&self.name, "material name"),
            (&self.category, "category"),
            (&self.mounting, "mounting"),
            (&self.substrate, "substrate"),
        ] {
            text(s, key)?
        }
        if let Some(x) = self.thickness_m {
            scalar(x, 1e-6, 100., "thickness")?
        }
        if let Some(x) = self.density_kg_m3 {
            scalar(x, 0.01, 30000., "density")?
        }
        if let Some(x) = self.rating_rw_db {
            scalar(x, -20., 180., "Rw")?
        }
        match (&self.spectrum, &self.assembly) {
            (Some(s), None) => {
                s.validate()?;
                for &f in &s.hz {
                    s.eval(f, 1., air.impedance())?;
                }
                if s.alpha.is_some() {
                    c.limit("alpha-only surface assumes zero pressure reflection phase");
                }
                if s.tl_db.is_some() && s.transmission_phase_deg.is_none() {
                    c.limit("TL without phase assumes zero transmission phase");
                }
            }
            (None, Some(a)) => {
                a.validate()?;
                c.used("transfer-matrix@2");
            }
            _ => return Err("material requires spectrum xor assembly".into()),
        }
        Ok(())
    }
    pub(crate) fn at(&self, f: f64, mu: f64, air: Air) -> Result<Response> {
        match (&self.spectrum, &self.assembly) {
            (Some(s), None) => s.eval(f, mu.clamp(1e-8, 1.), air.impedance()),
            (None, Some(a)) => a.eval(f, mu.clamp(1e-8, 1.), air),
            _ => Err("ambiguous or missing material".into()),
        }
    }
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Sweep {
    pub assembly: Assembly,
    pub hz: Vec<f64>,
    pub angles_deg: Vec<f64>,
    pub speed_m_s: f64,
    pub density_kg_m3: f64,
    #[serde(default)]
    pub diagnostic_only: bool,
}
pub fn sweep(req: Sweep, c: &Context) -> Result<Value> {
    req.assembly.validate()?;
    axis(&req.hz, 0.01, 96000., 8192)?;
    axis(&req.angles_deg, 0., 89.99, 361)?;
    let air = Air::specified(req.speed_m_s, req.density_kg_m3)?;
    let n = req.hz.len() * req.angles_deg.len();
    c.work((n * req.assembly.layers.len()) as u64)?;
    c.memory(n * 2600)?;
    let mut rows = Vec::with_capacity(n);
    c.used("transfer-matrix@2");
    c.limit("plane waves in laterally infinite equivalent-fluid layers; no structural flanking or finite-size corrections");
    for f in req.hz {
        c.check()?;
        for &angle in &req.angles_deg {
            let r = req.assembly.eval(f, angle.to_radians().cos(), air)?;
            if !r.in_domain {
                if !req.diagnostic_only {
                    return Err("Delany-Bazley rho*f/sigma outside 0.01..1".into());
                }
                c.problem("out-of-range rows for diagnostics only")
            }
            if r.determinant_error.unwrap_or_default() > 1e-6 {
                c.problem("ill-conditioned transfer matrix; inspect determinant residual")
            }
            rows.push(json!({"hz":f,"angle_deg":angle,"response":r}));
        }
    }
    Ok(json!({"rows":rows,"z0_pa_s_m":air.impedance()}))
}
