//! ISO 9613-1 centre tones. See reference/acoustic-lab.js and docs/PROTOCOL.md.
use crate::model::*;
use serde::Serialize;
#[derive(Serialize, Clone, Copy, Debug)]
pub struct Derived {
    pub speed_m_s: f64,
    pub air_db_m: V,
    pub air_mode: &'static str,
}
impl Scene {
    pub fn environment(&self) -> Derived {
        let t = self.room.temperature_c;
        let (air_mode, air_db_m) = match &self.physics {
            Some(e) if e.air_mode == "auto" => (
                "auto",
                HZ.map(|f| absorption(f as f64, t, e.humidity_pct, e.pressure_kpa)),
            ),
            Some(e) if e.air_mode == "off" => ("off", [0.; 3]),
            _ => ("fixed", self.room.air_db_m),
        };
        Derived {
            speed_m_s: 331.3 + 0.606 * t,
            air_mode,
            air_db_m,
        }
    }
}
pub(crate) fn absorption(f: f64, temp: f64, rh: f64, p: f64) -> f64 {
    let t = temp + 273.15;
    let tr = t / 293.15;
    let pr = p / 101.325;
    let h = rh * 10_f64.powf(4.6151 - 6.8346 * (273.16 / t).powf(1.261)) / pr;
    let o = pr * (24. + 40400. * h * (0.02 + h) / (0.391 + h));
    let n = pr / tr.sqrt() * (9. + 280. * h * (-4.17 * (tr.powf(-1. / 3.) - 1.)).exp());
    let v = tr.powf(-2.5)
        * (0.01275 * (-2239.1 / t).exp() / (o + f * f / o)
            + 0.1068 * (-3352. / t).exp() / (n + f * f / n));
    8.686 * f * f * (1.84e-11 * tr.sqrt() / pr + v)
}
