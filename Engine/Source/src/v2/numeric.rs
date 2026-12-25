use super::Result;
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use sha2::{Digest, Sha256};
pub type C = num_complex::Complex64;
pub type Point = [f64; 3];
pub const I: C = C::new(0., 1.);
pub const ONE: C = C::new(1., 0.);
pub const ZERO: C = C::new(0., 0.);
pub use crate::geometry::{dot, sub, unit};
pub fn add(a: Point, b: Point) -> Point {
    std::array::from_fn(|i| a[i] + b[i])
}
pub fn mul(a: Point, k: f64) -> Point {
    a.map(|x| x * k)
}
pub fn cross(a: Point, b: Point) -> Point {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
pub fn norm(a: Point) -> f64 {
    dot(a, a).sqrt()
}
pub fn dist(a: Point, b: Point) -> f64 {
    norm(sub(a, b))
}
pub fn finite(p: Point) -> bool {
    p.iter().all(|x| x.is_finite())
}
pub fn scalar(v: f64, lo: f64, hi: f64, field: &str) -> Result<()> {
    if v.is_finite() && (lo..=hi).contains(&v) {
        Ok(())
    } else {
        Err(format!("{field} must be finite in [{lo},{hi}], got {v}"))
    }
}
pub fn count(n: usize, lo: usize, hi: usize, field: &str) -> Result<()> {
    if (lo..=hi).contains(&n) {
        Ok(())
    } else {
        Err(format!("{field} length {n} outside [{lo},{hi}]"))
    }
}
pub fn identifier(s: &str) -> Result<()> {
    if (1..=80).contains(&s.len())
        && s.bytes()
            .all(|x| x.is_ascii_alphanumeric() || b"-_.".contains(&x))
    {
        Ok(())
    } else {
        Err("non-empty ASCII id (max 80, alphanumeric and - _ .) required".into())
    }
}
pub fn text(s: &str, label: &str) -> Result<()> {
    if s.trim().is_empty() || s.len() > 2048 || s.chars().any(char::is_control) {
        Err(format!("invalid or missing {label}"))
    } else {
        Ok(())
    }
}
pub fn axis(xs: &[f64], lo: f64, hi: f64, max: usize) -> Result<()> {
    count(xs.len(), 1, max, "axis")?;
    if xs.iter().any(|&v| !v.is_finite() || v < lo || v > hi) || xs.windows(2).any(|p| p[0] >= p[1])
    {
        return Err(format!(
            "strictly increasing finite axis required within {lo}..{hi}"
        ));
    }
    Ok(())
}
/// Returns neighboring indices, interpolation weight, and a flag for endpoint hold.
pub fn bracket(xs: &[f64], x: f64, log: bool) -> (usize, usize, f64, bool) {
    let j = xs.partition_point(|&q| q < x);
    if j == xs.len() {
        return (j - 1, j - 1, 0., true);
    }
    if j == 0 || xs[j] == x {
        return (j, j, 0., x < xs[0]);
    }
    let i = j - 1;
    let w = if log {
        (x / xs[i]).ln() / (xs[j] / xs[i]).ln()
    } else {
        (x - xs[i]) / (xs[j] - xs[i])
    };
    (i, j, w, false)
}
pub fn interp(xs: &[f64], ys: &[f64], x: f64, log: bool) -> f64 {
    let (i, j, w, _) = bracket(xs, x, log);
    ys[i] + w * (ys[j] - ys[i])
}
pub fn amp(db: f64) -> f64 {
    10f64.powf(db / 20.)
}
pub fn db(e: f64) -> Option<f64> {
    (e > 0. && e.is_finite()).then(|| 10. * e.log10())
}
pub fn spl(e: f64) -> Option<f64> {
    db(e / super::P0_PA.powi(2))
}
pub fn cis(theta: f64) -> C {
    C::from_polar(1., theta)
}
pub fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
pub fn hash<T: Serialize>(x: &T) -> Result<String> {
    serde_json::to_vec(x)
        .map(|v| digest(&v))
        .map_err(|e| e.to_string())
}
pub fn parse<T: DeserializeOwned>(v: &Value) -> Result<T> {
    T::deserialize(v).map_err(|e| format!("input: {e}"))
}
pub fn val<T: Serialize>(x: T) -> Result<Value> {
    serde_json::to_value(x).map_err(|e| e.to_string())
}
/// Energy weighting for discrete tones. Normalized exactly at 1 kHz.
pub fn weight(f: f64, w: &str) -> Result<f64> {
    let ratio = |hz: f64| {
        let f2 = hz * hz;
        let c = 12194.217_f64.powi(2) * f2
            / ((f2 + 20.598997_f64.powi(2)) * (f2 + 12194.217_f64.powi(2)));
        if w == "a" {
            c * f2 / ((f2 + 107.65265_f64.powi(2)) * (f2 + 737.86223_f64.powi(2))).sqrt()
        } else {
            c
        }
    };
    match w {
        "a" | "c" => Ok((ratio(f) / ratio(1000.)).powi(2)),
        "z" => Ok(1.),
        _ => Err("weighting must be a, c or z".into()),
    }
}
/// Repeatable SplitMix64 for Monte Carlo quadrature only.
pub struct Sequence(pub u64);
impl Sequence {
    pub fn unit(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut x = self.0;
        x = (x ^ (x >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        x = (x ^ (x >> 27)).wrapping_mul(0x94D049BB133111EB);
        ((x ^ (x >> 31)) >> 11) as f64 / 9007199254740992.
    }
}
