//! Prepared per-path fractional delay. One line per path. No allocation on render.
use super::Result;
pub struct Line {
    history: Vec<f64>,
    cursor: usize,
    last: Option<f64>,
}
impl Line {
    pub fn new(max_samples: usize) -> Result<Self> {
        if !(2..=4000000).contains(&max_samples) {
            return Err("invalid delay capacity".into());
        }
        Ok(Self {
            history: vec![0.; max_samples + 4],
            cursor: 0,
            last: None,
        })
    }
    /// Four-point causal Lagrange interpolation, with a one-sample minimum.
    /// Controls are evaluated at the receiver sample clock, including across blocks.
    pub fn render(
        &mut self,
        input: &[f64],
        delays: &[f64],
        gains: &[f64],
        dst: &mut [f64],
    ) -> std::result::Result<(), super::realtime::ProcessError> {
        use super::realtime::ProcessError::*;
        let n = self.history.len();
        if input.len() != dst.len() || input.len() != gains.len() || input.len() != delays.len() {
            return Err(Shape);
        }
        let mut last = self.last;
        for ((&x, &g), &d) in input.iter().zip(gains).zip(delays) {
            if !x.is_finite() || x.abs() > 1e12 || !g.is_finite() || g.abs() > 1e12 {
                return Err(NonFinite);
            }
            if !(1.0..=(n - 4) as f64).contains(&d) || last.is_some_and(|v| d - v >= 1.) {
                return Err(Shape);
            }
            last = Some(d)
        }
        for j in 0..input.len() {
            self.history[self.cursor] = input[j];
            let d = delays[j];
            let k = d.floor() as usize;
            let f = d - k as f64;
            let get = |i: usize| self.history[(self.cursor + n + 1 - k - i) % n];
            let y = -get(0) * f * (f - 1.) * (f - 2.) / 6.
                + get(1) * (f + 1.) * (f - 1.) * (f - 2.) / 2.
                - get(2) * (f + 1.) * f * (f - 2.) / 2.
                + get(3) * (f + 1.) * f * (f - 1.) / 6.;
            dst[j] = gains[j] * y;
            self.cursor = (self.cursor + 1) % n;
        }
        self.last = last;
        Ok(())
    }
}
