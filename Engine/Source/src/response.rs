//! Reference conditions for the joint SPL and waveform paths.
use crate::{
    algorithm::{Pair, direction, polar},
    environment::Derived,
    geometry::{dot, unit},
    model::*,
};
use serde::Deserialize;

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Profile {
    schema: String,
    attribution: String,
    hz: Vec<f64>,
    response_db: Vec<f64>,
    angles_deg: Vec<f64>,
    polar_db: Vec<Vec<f64>>,
}
#[derive(Clone, Deserialize)]
pub struct Drive {
    pub id: String,
    pub spl: f64,
    #[serde(default)]
    pub scene_trim: bool,
    pub m: f64,
    pub phase: f64,
    pub delay: f64,
    pub invert: bool,
    #[serde(default)]
    pub origin: String,
    #[serde(default)]
    pub condition: String,
    #[serde(default)]
    axis: f64,
    #[serde(default)]
    elevation: f64,
    watts: Option<f64>,
    ref_hz: Option<f64>,
    pub profile: Option<Profile>,
    #[serde(skip)]
    calibration: V,
    #[serde(skip)]
    forward: V,
}
fn span(v: &[f64], value: f64, log: bool) -> (usize, f64) {
    let i = v.partition_point(|x| *x < value).clamp(1, v.len() - 1) - 1;
    let weight = if log {
        (value / v[i]).ln() / (v[i + 1] / v[i]).ln()
    } else {
        (value - v[i]) / (v[i + 1] - v[i])
    };
    (i, weight.clamp(0., 1.))
}
fn lerp(a: f64, b: f64, t: f64) -> f64 {
    a * (1. - t) + b * t
}
fn interpolate(v: V, f: f64) -> f64 {
    let (i, w) = span(&[125., 1000., 4000.], f, true);
    lerp(v[i], v[i + 1], w)
}
impl Profile {
    fn check(&self) -> Answer<()> {
        let axis = |v: &[f64], lo, hi, n| {
            (2..=n).contains(&v.len())
                && v[0] == lo
                && v[v.len() - 1] == hi
                && v.windows(2).all(|s| s[1] - s[0] >= 0.001)
        };
        if self.schema != "roomtone.polar/1"
            || self.attribution.trim().is_empty()
            || self.attribution.len() > 512
            || !axis(&self.hz, 20., 4000., 512)
            || !axis(&self.angles_deg, 0., 180., 181)
            || self.hz.len() * self.angles_deg.len() > 16384
            || self.response_db.len() != self.hz.len()
            || self.response_db.iter().any(|x| x.abs() > 100.)
            || self.polar_db.len() != self.hz.len()
            || self.polar_db.iter().any(|r| {
                r.len() != self.angles_deg.len()
                    || r[0].abs() > 1e-9
                    || r.iter().any(|x| !(-120. ..=24.).contains(x))
            })
        {
            return Err("频响或极坐标格式错误，需注明来源、升序 20–4000 Hz、0–180°、逐频等长 dB 行及轴上 0 dB".into());
        }
        Ok(())
    }
    fn gain(&self, f: f64, angle: f64) -> f64 {
        let (i, w) = span(&self.hz, f, true);
        let (j, t) = span(&self.angles_deg, angle, false);
        let at =
            |k: usize| self.response_db[k] + lerp(self.polar_db[k][j], self.polar_db[k][j + 1], t);
        lerp(at(i), at(i + 1), w)
    }
}
pub fn prepare(s: &mut Scene, drives: &mut [Drive]) -> Answer<()> {
    s.validate()?;
    if drives.len() != s.sources.len() {
        return Err("声源与参考条件数量不符".into());
    }
    for (a, d) in s.sources.iter_mut().zip(drives) {
        if a.id != d.id
            || !(0.7..=100.).contains(&d.m)
            || d.phase.abs() > 360.
            || !(0. ..=1000.).contains(&d.delay)
            || !(0. ..=160.).contains(&d.spl)
            || d.ref_hz.is_some_and(|f| !(20. ..=4000.).contains(&f))
            || d.condition.len() > 1024
            || d.origin.len() > 100
        {
            return Err("参考参数越界或声源不匹配".into());
        }
        if d.axis.abs() > 180. || d.elevation.abs() > 90. {
            return Err("参考角度超限".into());
        }
        let w = d.watts.unwrap_or(1.);
        if !(1e-6..=1e5).contains(&w) {
            return Err("功率越界".into());
        }
        if !d.scene_trim {
            a.level_db = 0.;
        }
        d.forward = direction(a.device.yaw, a.device.pitch);
        let reference = direction(d.axis, d.elevation);
        if let Some(p) = &d.profile {
            p.check()?;
            if d.condition.trim().is_empty()
                || !matches!(
                    d.origin.as_str(),
                    "厂家" | "现场导入" | "校准实测" | "理论" | "模拟"
                )
            {
                return Err("请填写数据来源与工况".into());
            }
            let f = d.ref_hz.ok_or("指向性表缺少参考频率")?;
            let angle = (-reference[1]).clamp(-1., 1.).acos().to_degrees();
            let offset = p.gain(f, angle);
            if p.gain(f, 0.) - offset > 60. {
                return Err("参考方向接近零点".into());
            }
            // Replace the analytic device exactly once. The raw scene is never mutated.
            a.device.pattern = "omni".into();
            a.spectrum_db = [0.; 3];
            d.calibration = [w.sqrt() * 10f64.powf(-offset / 20.); 3];
        } else {
            let mut local = a.device.clone();
            local.yaw = 0.;
            local.pitch = 0.;
            let ratios = polar(Some(&local), reference);
            if ratios.iter().any(|x| !x.is_finite() || x.abs() < 0.001) {
                return Err("参考方向接近零点，请更换参考条件".into());
            }
            let normal = d.ref_hz.map_or(1., |f| {
                interpolate(a.spectrum_db.map(|x| 10f64.powf(x / 20.)), f)
            });
            d.calibration = ratios.map(|v| w.sqrt() / v.abs() / normal);
        }
    }
    Ok(())
}
pub struct Ray<'a> {
    pub delay_s: f64,
    pub phase_rad: f64,
    gain: V,
    angle: f64,
    profile: Option<&'a Profile>,
}
impl Ray<'_> {
    pub fn amplitude(&self, f: f64) -> f64 {
        let g = interpolate(self.gain, f);
        self.profile
            .map_or(g, |p| g * 10f64.powf(p.gain(f, self.angle) / 20.))
    }
}
pub fn rays<'a>(a: &Source, d: &'a Drive, p: &Pair, pos: V, env: Derived) -> Answer<Vec<Ray<'a>>> {
    let scale: V = std::array::from_fn(|i| {
        d.m * d.calibration[i]
            * 10f64.powf((d.spl + d.m * env.air_db_m[i]) / 20.)
            * if d.invert { -1. } else { 1. }
    });
    std::iter::once(&p.direct)
        .chain(&p.early)
        .map(|path| {
            if !path.diagnostics.is_empty() {
                return Err("路径数值下溢，检查透射损失".into());
            }
            let gain: V = std::array::from_fn(|i| {
                path.pressure[i] * scale[i] / path.spreading / path.geometric_m.max(0.7)
            });
            if gain
                .iter()
                .enumerate()
                .any(|(i, x)| !x.is_finite() || (path.pressure[i] != 0. && x.abs() < 1e-145))
            {
                return Err("路径能量超出可靠数值范围".into());
            }
            let angle = if d.profile.is_some() && path.geometric_m > 0. {
                dot(d.forward, unit(a.pos, path.via.unwrap_or(pos)))
                    .clamp(-1., 1.)
                    .acos()
                    .to_degrees()
            } else {
                0.
            };
            Ok(Ray {
                gain,
                angle,
                profile: d.profile.as_ref(),
                delay_s: path.geometric_m / env.speed_m_s + d.delay / 1000.,
                phase_rad: d.phase.to_radians(),
            })
        })
        .collect()
}
pub fn phasor(rays: &[Ray], f: f64) -> (f64, f64) {
    let (mut u, mut v) = (0., 0.);
    for ray in rays {
        let (sn, cs) = (ray.phase_rad - std::f64::consts::TAU * f * ray.delay_s).sin_cos();
        let amp = ray.amplitude(f);
        u += amp * cs;
        v += amp * sn;
    }
    (u, v)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn log_frequency_and_angle() {
        let p = Profile {
            schema: "roomtone.polar/1".into(),
            attribution: "fixture".into(),
            hz: vec![20., 1000., 4000.],
            response_db: vec![0., 0., 6.],
            angles_deg: vec![0., 90., 180.],
            polar_db: vec![
                vec![0., -3., -6.],
                vec![0., -6., -12.],
                vec![0., -12., -24.],
            ],
        };
        p.check().unwrap();
        assert!((p.gain(2000., 45.) + 1.5).abs() < 1e-12);
        assert_eq!(p.gain(4000., 180.), -18.);
    }
}
