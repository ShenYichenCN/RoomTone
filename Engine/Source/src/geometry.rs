//! Formal field.js open-segment conventions, evaluated in each screen's local coordinates.
use crate::model::{Screen, V};
pub fn sub(a: V, b: V) -> V {
    std::array::from_fn(|i| a[i] - b[i])
}
pub fn dot(a: V, b: V) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
pub fn unit(a: V, b: V) -> V {
    let d = sub(b, a);
    // Scaled, compensated sum as in the reference Math.hypot normalizer.
    // A one-ulp angular difference can be significant near polar nulls.
    let scale = d.into_iter().map(f64::abs).fold(0., f64::max);
    if scale == 0. {
        return d;
    }
    let mut sum = 0f64;
    let mut compensation = 0.;
    for x in d {
        let v = x / scale;
        let term = v * v - compensation;
        let next = sum + term;
        compensation = (next - sum) - term;
        sum = next;
    }
    let n = scale * sum.sqrt();
    if n == 0. { d } else { d.map(|x| x / n) }
}
impl Screen {
    pub(crate) fn local(&self, p: V) -> V {
        let [x, y, z] = sub(p, self.pos);
        let (s, c) = self.yaw.to_radians().sin_cos();
        [c * x + s * y, -s * x + c * y, z]
    }
    pub fn inside(&self, p: V) -> bool {
        let a = self.local(p);
        (0..3).all(|i| a[i].abs() <= self.size[i] / 2. + 1e-9)
    }
    pub fn crosses(&self, p: V, q: V) -> bool {
        let a = self.local(p);
        let d = sub(self.local(q), a);
        let (mut lo, mut hi) = (0f64, 1f64);
        for i in 0..3 {
            let half = self.size[i] / 2.;
            if d[i].abs() < 1e-10 {
                if a[i].abs() >= half - 1e-12 {
                    return false;
                }
            } else {
                let t = (-half - a[i]) / d[i];
                let u = (half - a[i]) / d[i];
                lo = lo.max(t.min(u));
                hi = hi.min(t.max(u));
                if hi - lo < 1e-8 {
                    return false;
                }
            }
        }
        hi - lo > 1e-8 && dot(d, d).sqrt() > 1e-8
    }
}
