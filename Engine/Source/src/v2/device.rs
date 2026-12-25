//! Source drive, receiver calibration, directivity and linear signal paths.
use super::{Air, Context, P0_PA, Result, material::Evidence, numeric::*};
use crate::algorithm::direction;
use serde::{Deserialize, Serialize};
use std::f64::consts::{PI, TAU};

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Pose {
    pub yaw_deg: f64,
    pub pitch_deg: f64,
}
impl Pose {
    pub(crate) fn check(&self) -> Result<()> {
        scalar(self.yaw_deg, -360., 360., "yaw_deg")?;
        scalar(self.pitch_deg, -90., 90., "pitch_deg")
    }
    /// Local forward, left, up (right-handed, +X right at zero yaw).
    pub(crate) fn local(&self, d: Point) -> Point {
        [
            dot(d, direction(self.yaw_deg, self.pitch_deg)).clamp(-1., 1.),
            dot(d, direction(self.yaw_deg - 90., 0.)),
            dot(d, direction(self.yaw_deg, self.pitch_deg + 90.)),
        ]
    }
}
#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case", tag = "kind", deny_unknown_fields)]
pub enum Pattern {
    #[default]
    Omni,
    Cardioid,
    Supercardioid,
    Dipole,
    Horn {
        horizontal_deg: f64,
        vertical_deg: f64,
    },
    /// principal-plane pressure data relative to the acoustic axis, symmetric about each plane
    Polar {
        angles_deg: Vec<f64>,
        horizontal_db: Vec<Vec<f64>>,
        vertical_db: Vec<Vec<f64>>,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Profile {
    pub id: String,
    pub evidence: Evidence,
    pub hz: Vec<f64>,
    pub response_db: Vec<f64>,
    pub phase_deg: Vec<f64>,
    pub pattern: Pattern,
    #[serde(default)]
    pub sensitivity_v_pa: Option<f64>,
    #[serde(default)]
    pub calibration_db: Option<Vec<f64>>,
}
impl Profile {
    pub fn validate(&self, c: &Context) -> Result<()> {
        identifier(&self.id)?;
        self.evidence.check(&self.id, c)?;
        axis(&self.hz, 0.01, 192000., 8192)?;
        let n = self.hz.len();
        for (v, lim, key) in [
            (&self.response_db, 150., "device response"),
            (&self.phase_deg, 1e7, "unwrapped phase"),
        ] {
            count(v.len(), n, n, key)?;
            for &x in v {
                scalar(x, -lim, lim, key)?
            }
        }
        if let Some(u) = self.sensitivity_v_pa {
            scalar(u, 1e-9, 100., "sensitivity_v_pa")?
        }
        if let Some(v) = &self.calibration_db {
            count(v.len(), n, n, "calibration_db")?;
            for &x in v {
                scalar(x, -60., 60., "calibration_db")?
            }
        }
        match &self.pattern {
            Pattern::Horn {
                horizontal_deg,
                vertical_deg,
            } => {
                scalar(*horizontal_deg, 5., 175., "horizontal beam width")?;
                scalar(*vertical_deg, 5., 175., "vertical beam width")?;
            }
            Pattern::Polar {
                angles_deg,
                horizontal_db,
                vertical_db,
            } => {
                axis(angles_deg, 0., 180., 721)?;
                if angles_deg[0] != 0. || angles_deg.last() != Some(&180.) {
                    return Err("polar coverage must span 0..180 deg".into());
                }
                for plane in [horizontal_db, vertical_db] {
                    count(plane.len(), n, n, "polar frequencies")?;
                    for row in plane {
                        count(
                            row.len(),
                            angles_deg.len(),
                            angles_deg.len(),
                            "polar angles",
                        )?;
                        if row[0].abs() > 1e-9 {
                            return Err("polar response on axis must be 0 dB".into());
                        }
                        for &x in row {
                            scalar(x, -180., 30., "polar_db")?
                        }
                    }
                }
                if horizontal_db
                    .iter()
                    .zip(vertical_db)
                    .any(|(a, b)| (a.last().unwrap() - b.last().unwrap()).abs() > 1e-6)
                {
                    return Err("rear axis must agree for both polar planes".into());
                }
                c.limit("two principal planes interpolated in dB by transverse direction weights, symmetric in each plane");
            }
            _ => (),
        }
        Ok(())
    }
    pub(crate) fn on_axis(&self, f: f64) -> C {
        let v = |ys: &[f64]| interp(&self.hz, ys, f, true);
        C::from_polar(
            amp(v(&self.response_db) + self.calibration_db.as_ref().map_or(0., |q| v(q))),
            v(&self.phase_deg).to_radians(),
        )
    }
    pub(crate) fn polar(&self, f: f64, [x, y, z]: Point) -> f64 {
        match &self.pattern {
            Pattern::Omni => 1.,
            Pattern::Cardioid => 0.5 * (1. + x),
            Pattern::Supercardioid => 0.37 + 0.63 * x,
            Pattern::Dipole => x,
            Pattern::Horn {
                horizontal_deg: h,
                vertical_deg: v,
            } => {
                if x <= 0. {
                    return 0.;
                }
                let a = |t: f64, w: f64| {
                    (x / x.hypot(t)).powf(0.5f64.ln() / (w.to_radians() / 2.).cos().ln())
                };
                a(y, *h) * a(z, *v)
            }
            Pattern::Polar {
                angles_deg,
                horizontal_db: h,
                vertical_db: v,
            } => {
                let theta = x.clamp(-1., 1.).acos().to_degrees();
                let (i, j, w, _) = bracket(&self.hz, f, true);
                let part = |p: &[Vec<f64>]| {
                    let a = interp(angles_deg, &p[i], theta, false);
                    a + w * (interp(angles_deg, &p[j], theta, false) - a)
                };
                let t = if y * y + z * z > 1e-24 {
                    z * z / (y * y + z * z)
                } else {
                    0.
                };
                amp((1. - t) * part(h) + t * part(v))
            }
        }
    }
    /// Average squared relative pressure on the sphere.
    pub(crate) fn directivity_mean(&self, f: f64, n: usize) -> f64 {
        match self.pattern {
            Pattern::Omni => 1.,
            Pattern::Cardioid | Pattern::Dipole => 1. / 3.,
            Pattern::Supercardioid => 0.37f64.powi(2) + 0.63f64.powi(2) / 3.,
            _ => {
                (0..n)
                    .map(|j| {
                        let z = 1. - 2. * (j as f64 + 0.5) / n as f64;
                        let r = (1. - z * z).sqrt();
                        let (a, b) = (j as f64 * PI * (3. - 5f64.sqrt())).sin_cos();
                        self.polar(f, [r * b, r * a, z]).powi(2)
                    })
                    .sum::<f64>()
                    / n as f64
            }
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind", deny_unknown_fields)]
pub enum Drive {
    /// Per-tone acoustic power delivered to air after the transducer.
    AcousticW { watts: f64 },
    /// Free-space on-axis source pressure including absorption at reference distance.
    ReferenceSpl { db_spl: f64, distance_m: f64 },
    /// Free-space on-axis sensitivity, reference 1 W at 1 m in the modeled atmosphere.
    ElectricalW {
        watts: f64,
        sensitivity_db_1w_1m: f64,
    },
    /// Complex normalized transfer only, no real-world calibration implied.
    UnitPa,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Source {
    pub id: String,
    pub pos_m: Point,
    pub drive: Drive,
    pub evidence: Evidence,
    #[serde(default)]
    pub profile: Option<String>,
    #[serde(default)]
    pub pose: Pose,
    #[serde(default)]
    pub group: Option<String>,
    #[serde(default)]
    pub shared_fraction: Option<f64>,
    #[serde(default)]
    pub gain_db: f64,
    #[serde(default)]
    pub phase_deg: f64,
    #[serde(default)]
    pub delay_s: f64,
    #[serde(default)]
    pub dsp: Vec<Filter>,
    #[serde(default)]
    pub channel: u16,
    #[serde(default)]
    pub spectrum_db: Option<Vec<f64>>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Receiver {
    pub id: String,
    pub pos_m: Point,
    #[serde(default)]
    pub profile: Option<String>,
    #[serde(default)]
    pub pose: Pose,
    #[serde(default)]
    pub dsp: Vec<Filter>,
}
impl Receiver {
    pub fn omni(id: &str, pos_m: Point) -> Self {
        Self {
            id: id.into(),
            pos_m,
            pose: Pose::default(),
            profile: None,
            dsp: vec![],
        }
    }
}
impl Source {
    pub(crate) fn check(&self, n: usize, fs: usize, c: &Context) -> Result<()> {
        self.evidence.check(&self.id, c)?;
        self.pose.check()?;
        check_dsp(&self.dsp, fs)?;
        if let Some(id) = &self.group {
            identifier(id)?
        }
        if let Some(x) = self.shared_fraction {
            scalar(x, 0., 1., "shared_fraction")?;
            if self.group.is_none() {
                return Err("shared_fraction requires group".into());
            }
        }
        if let Some(v) = &self.spectrum_db {
            count(v.len(), n, n, "source.spectrum_db")?;
            for &x in v {
                scalar(x, -240., 100., "spectrum dB")?
            }
        }
        scalar(self.gain_db, -160., 100., "gain_db")?;
        scalar(self.phase_deg, -1e6, 1e6, "phase_deg")?;
        scalar(self.delay_s, 0., 10., "delay_s")?;
        match self.drive {
            Drive::AcousticW { watts } => scalar(watts, 1e-20, 1e8, "acoustic watts")?,
            Drive::ReferenceSpl { db_spl, distance_m } => {
                scalar(db_spl, -100., 220., "reference SPL")?;
                scalar(distance_m, 0.01, 1000., "reference distance")?
            }
            Drive::ElectricalW {
                watts,
                sensitivity_db_1w_1m: s,
            } => {
                scalar(watts, 1e-12, 1e7, "electrical watts")?;
                scalar(s, -100., 160., "sensitivity")?
            }
            Drive::UnitPa => c.limit("unit source: 1 Pa m, all SPL values nominal only"),
        }
        Ok(())
    }
    pub fn shared(&self) -> f64 {
        self.shared_fraction
            .unwrap_or(if self.group.is_some() { 1. } else { 0. })
    }
    /// Source strength normalized to outgoing monopole Green exp(-ikr)/r (Pa m).
    pub(crate) fn strength(
        &self,
        f: f64,
        air: Air,
        mean: f64,
        profile: Option<&Profile>,
        band_db: f64,
        fs: usize,
    ) -> Result<C> {
        let (x, use_shape) = match self.drive {
            Drive::AcousticW { watts } => {
                ((watts * air.impedance() / (4. * PI * mean)).sqrt(), false)
            }
            Drive::ReferenceSpl {
                db_spl,
                distance_m: d,
            } => (P0_PA * d * amp(db_spl + air.loss(f) * d), true),
            Drive::ElectricalW {
                watts,
                sensitivity_db_1w_1m: s,
            } => (P0_PA * watts.sqrt() * amp(s + air.loss(f)), true),
            Drive::UnitPa => (1., true),
        };
        let mut h = profile.map_or(ONE, |p| p.on_axis(f));
        if !use_shape {
            h = cis(h.arg())
        }
        let y = x
            * h
            * amp(self.gain_db + band_db)
            * cis(self.phase_deg.to_radians() - TAU * f * self.delay_s)
            * chain(&self.dsp, f, fs);
        if !y.is_finite() || y.norm() > 1e30 {
            return Err("numeric: invalid or excessive source strength".into());
        }
        Ok(y)
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "kind", deny_unknown_fields)]
pub enum Filter {
    Gain { db: f64 },
    Delay { seconds: f64 },
    Polarity,
    Lowpass { hz: f64, q: f64 },
    Highpass { hz: f64, q: f64 },
    Peak { hz: f64, q: f64, db: f64 },
    Allpass { hz: f64, q: f64 },
}
pub(crate) fn check_dsp(v: &[Filter], fs: usize) -> Result<()> {
    count(v.len(), 0, 32, "dsp length")?;
    let mut excess = 0.;
    for b in v {
        match *b {
            Filter::Gain { db } | Filter::Peak { db, .. } => {
                scalar(db, -120., 48., "DSP gain")?;
                excess += db.max(0.)
            }
            Filter::Delay { seconds } => scalar(seconds, 0., 10., "DSP delay")?,
            _ => (),
        }
        match *b {
            Filter::Lowpass { hz, q }
            | Filter::Highpass { hz, q }
            | Filter::Peak { hz, q, .. }
            | Filter::Allpass { hz, q } => {
                scalar(hz, 1., 0.499 * fs as f64, "DSP cutoff Hz")?;
                scalar(q, 0.05, 50., "DSP Q")?;
            }
            _ => (),
        }
    }
    scalar(excess, 0., 120., "total positive boost dB")
}
impl Filter {
    pub(crate) fn transfer(&self, f: f64, fs: usize) -> C {
        let (hz, q) = match *self {
            Self::Gain { db } => return ONE * amp(db),
            Self::Polarity => return -ONE,
            Self::Delay { seconds } => return cis(-TAU * f * seconds),
            Self::Lowpass { hz, q }
            | Self::Highpass { hz, q }
            | Self::Peak { hz, q, .. }
            | Self::Allpass { hz, q } => (hz, q),
        };
        let (s, t) = (TAU * hz / fs as f64).sin_cos();
        let a = s / (2. * q);
        let z = cis(-TAU * f / fs as f64);
        let poly = |u: f64, v: f64, w: f64| u + z * (v + z * w);
        let den = poly(1. + a, -2. * t, 1. - a);
        match *self {
            Self::Lowpass { .. } => (1. - t) * 0.5 * (ONE + z) * (ONE + z) / den,
            Self::Highpass { .. } => (1. + t) * 0.5 * (ONE - z) * (ONE - z) / den,
            Self::Peak { db, .. } => {
                let g = amp(db * 0.5);
                poly(1. + a * g, -2. * t, 1. - a * g) / poly(1. + a / g, -2. * t, 1. - a / g)
            }
            Self::Allpass { .. } => poly(1. - a, -2. * t, 1. + a) / den,
            _ => unreachable!(),
        }
    }
}
pub(crate) fn chain(filters: &[Filter], f: f64, fs: usize) -> C {
    filters.iter().map(|b| b.transfer(f, fs)).product()
}
