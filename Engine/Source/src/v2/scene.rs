//! Scene contract. Bounds start at [0,0,0]. Z up, yaw 0 along -Y, positive toward X.
use super::{
    Context, Result,
    device::{self, Profile, Receiver, Source},
    material::Material,
    numeric::*,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Atmosphere {
    pub temperature_c: Option<f64>,
    pub humidity_pct: Option<f64>,
    pub pressure_kpa: Option<f64>,
    pub ignore_attenuation: bool,
    pub outdoor: bool,
}
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Air {
    pub temperature_c: f64,
    pub humidity_pct: f64,
    pub pressure_kpa: f64,
    pub density_kg_m3: f64,
    pub speed_m_s: f64,
    pub ignore_attenuation: bool,
}
impl Atmosphere {
    pub fn derive(&self, c: &Context) -> Result<Air> {
        let t = self.temperature_c.unwrap_or(20.);
        let h = self.humidity_pct.unwrap_or(50.);
        let p = self.pressure_kpa.unwrap_or(101.325);
        scalar(t, -20., 50., "temperature_c")?;
        scalar(h, 0., 100., "humidity_pct")?;
        scalar(p, 70., 110., "pressure_kpa")?;
        for (missing, msg) in [
            (self.temperature_c.is_none(), "assumed 20 deg C"),
            (self.humidity_pct.is_none(), "assumed 50 percent RH"),
            (self.pressure_kpa.is_none(), "assumed 101.325 kPa"),
        ] {
            if missing {
                c.warn(msg)
            }
        }
        if self.outdoor {
            c.limit("outdoor homogeneous still air, no wind gradient, turbulence or meteorological refraction");
        }
        if self.ignore_attenuation {
            c.warn("air attenuation explicitly disabled");
        }
        if h < 10. || t > 40. {
            c.warn("air absorption evaluated outside normal indoor validation envelope");
        }
        let tk = t + 273.15;
        let ps = 101325. * 10f64.powf(4.6151 - 6.8346 * (273.16 / tk).powf(1.261));
        let xv = h * 0.01 * ps / (p * 1000.);
        let molar = (1. - xv) * 0.02896546 + xv * 0.01801528;
        let cp = (1. - xv) * 29.1 + xv * 33.6;
        let r = 8.31446261815324;
        let density = p * 1000. * molar / (r * tk);
        let speed = (cp / (cp - r) * r * tk / molar).sqrt();
        c.used("ideal-moist-air+ISO9613-1@2");
        c.limit("homogeneous ideal gas, constant molar heat capacities; pure-tone air attenuation");
        Ok(Air {
            temperature_c: t,
            humidity_pct: h,
            pressure_kpa: p,
            density_kg_m3: density,
            speed_m_s: speed,
            ignore_attenuation: self.ignore_attenuation,
        })
    }
}
impl Air {
    pub fn specified(speed_m_s: f64, density_kg_m3: f64) -> Result<Self> {
        scalar(speed_m_s, 250., 450., "speed_m_s")?;
        scalar(density_kg_m3, 0.5, 2., "density_kg_m3")?;
        Ok(Self {
            temperature_c: 20.,
            humidity_pct: 50.,
            pressure_kpa: 101.325,
            speed_m_s,
            density_kg_m3,
            ignore_attenuation: true,
        })
    }
    pub fn impedance(self) -> f64 {
        self.density_kg_m3 * self.speed_m_s
    }
    pub fn loss(self, f: f64) -> f64 {
        if self.ignore_attenuation {
            0.
        } else {
            crate::environment::absorption(
                f,
                self.temperature_c,
                self.humidity_pct,
                self.pressure_kpa,
            )
        }
    }
    pub fn propagation(self, f: f64, r: f64) -> C {
        cis(-std::f64::consts::TAU * f * r / self.speed_m_s) * (amp(-r * self.loss(f)) / r)
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Surface {
    pub id: String,
    pub vertices_m: Vec<Point>,
    pub material: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Patch {
    pub id: String,
    pub surface: String,
    pub vertices_m: Vec<Point>,
    pub material: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Screen {
    pub id: String,
    pub pos_m: Point,
    pub size_m: Point,
    pub yaw_deg: f64,
    pub material: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Room {
    pub size_m: Point,
    #[serde(default)]
    pub walls: Option<[String; 6]>,
    #[serde(default)]
    pub shell: Vec<Surface>,
    #[serde(default)]
    pub open: bool,
    #[serde(default)]
    pub partitions: Vec<Surface>,
    #[serde(default)]
    pub patches: Vec<Patch>,
    #[serde(default)]
    pub screens: Vec<Screen>,
}
fn fs_default() -> usize {
    48000
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scene {
    pub schema: String,
    pub revision: String,
    pub room: Room,
    pub materials: Vec<Material>,
    pub sources: Vec<Source>,
    pub receivers: Vec<Receiver>,
    pub hz: Vec<f64>,
    #[serde(default)]
    pub devices: Vec<Profile>,
    #[serde(default)]
    pub environment: Atmosphere,
    #[serde(default = "fs_default")]
    pub sample_rate_hz: usize,
}
impl Scene {
    pub fn profile(&self, id: &Option<String>) -> Option<&Profile> {
        id.as_ref()
            .and_then(|s| self.devices.iter().find(|d| d.id == *s))
    }
    pub(crate) fn basics(&self, c: &Context) -> Result<Air> {
        if self.schema != "roomtone.scene/2.0" {
            return Err("scene requires schema roomtone.scene/2.0".into());
        }
        text(&self.revision, "revision")?;
        let air = self.environment.derive(c)?;
        count(self.sample_rate_hz, 8000, 192000, "sample_rate_hz")?;
        axis(&self.hz, 1., 0.499999 * self.sample_rate_hz as f64, 8192)?;
        if self.hz.last().unwrap() > &20000. {
            c.warn("frequency beyond usual audible-band air and device validation");
        }
        let r = &self.room;
        for a in r.size_m {
            scalar(a, 0.05, 10000., "room dimensions (m)")?
        }
        if usize::from(r.open) + usize::from(r.walls.is_some()) + usize::from(!r.shell.is_empty())
            != 1
        {
            return Err("choose exactly one of room.open, walls or closed shell".into());
        }
        if self.environment.outdoor && !r.open {
            return Err("outdoor scene requires an open domain".into());
        }
        count(self.materials.len(), 0, 2048, "materials")?;
        count(self.devices.len(), 0, 1024, "devices")?;
        count(r.shell.len() + r.partitions.len(), 0, 4096, "finite faces")?;
        count(r.screens.len(), 0, 512, "screens")?;
        count(r.patches.len(), 0, 1024, "patches")?;
        count(self.sources.len(), 1, 512, "sources")?;
        count(self.receivers.len(), 1, 65536, "receivers")?;
        let mut ids = BTreeSet::new();
        for id in self
            .sources
            .iter()
            .map(|s| &s.id)
            .chain(self.receivers.iter().map(|s| &s.id))
            .chain(self.materials.iter().map(|s| &s.id))
            .chain(self.devices.iter().map(|s| &s.id))
            .chain(r.shell.iter().chain(&r.partitions).map(|s| &s.id))
            .chain(r.patches.iter().map(|s| &s.id))
            .chain(r.screens.iter().map(|s| &s.id))
        {
            identifier(id)?;
            if !ids.insert(id) || id.starts_with("box.") {
                return Err(format!("duplicate or reserved ID: {id}"));
            }
        }
        for m in &self.materials {
            m.validate(air, c)?;
            if let Some(s) = &m.spectrum
                && (s.hz[0] > self.hz[0] || s.hz.last() < self.hz.last())
            {
                c.problem(&format!(
                    "{}: spectral endpoint hold outside data range",
                    m.id
                ));
            }
        }
        for d in &self.devices {
            d.validate(c)?;
            if d.hz[0] > self.hz[0] || d.hz.last() < self.hz.last() {
                c.problem(&format!(
                    "{}: device endpoints held outside data range",
                    d.id
                ))
            }
        }
        for s in &self.sources {
            s.check(self.hz.len(), self.sample_rate_hz, c)?;
        }
        for r in &self.receivers {
            r.pose.check()?;
            device::check_dsp(&r.dsp, self.sample_rate_hz)?;
        }
        for (p, id) in self
            .sources
            .iter()
            .map(|s| (s.pos_m, &s.profile))
            .chain(self.receivers.iter().map(|r| (r.pos_m, &r.profile)))
        {
            if !finite(p)
                || p.iter()
                    .enumerate()
                    .any(|(i, &x)| x < 0. || x > r.size_m[i])
            {
                return Err("source or receiver outside bounds".into());
            }
            if id.is_some() && self.profile(id).is_none() {
                return Err("unresolved device profile".into());
            }
        }
        if self
            .sources
            .iter()
            .any(|s| matches!(s.drive, device::Drive::UnitPa))
            && !self
                .sources
                .iter()
                .all(|s| matches!(s.drive, device::Drive::UnitPa))
        {
            return Err("unit transfer probes cannot be mixed with rated sources".into());
        }
        Ok(air)
    }
    pub(crate) fn db_versions(&self) -> BTreeMap<String, String> {
        self.materials
            .iter()
            .map(|m| (format!("material.{}", m.id), m.evidence.revision.clone()))
            .chain(
                self.devices
                    .iter()
                    .map(|m| (format!("device.{}", m.id), m.evidence.revision.clone())),
            )
            .chain(
                self.sources
                    .iter()
                    .map(|m| (format!("source.{}", m.id), m.evidence.revision.clone())),
            )
            .collect()
    }
}
