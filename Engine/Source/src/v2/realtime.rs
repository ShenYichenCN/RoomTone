//! Two-bank causal FIR matrix with a shared, continuously advancing input history.
//! Allocate buffers and prepare updates on a control thread. The host owns
//! scheduling and reclamation. No OS or allocator calls on the render path.
use super::Result;
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProcessError {
    Shape,
    NonFinite,
    TransitionBusy,
}
pub struct Bank {
    inputs: usize,
    outputs: usize,
    taps: usize,
    coefficients: Vec<f64>,
}
impl Bank {
    /// Layout [out][in][tap]. tap 0 is current. Zero pad shorter responses.
    pub fn prepare(
        inputs: usize,
        outputs: usize,
        taps: usize,
        coefficients: Vec<f64>,
    ) -> Result<Self> {
        if !(1..=64).contains(&inputs)
            || !(1..=64).contains(&outputs)
            || !(1..=65536).contains(&taps)
            || inputs * outputs * taps > 4_194_304
            || coefficients.len() != inputs * outputs * taps
            || coefficients
                .iter()
                .any(|x| !x.is_finite() || x.abs() > 1e12)
        {
            return Err("invalid FIR bank shape or coefficient".into());
        }
        Ok(Self {
            inputs,
            outputs,
            taps,
            coefficients,
        })
    }
}
/// Fixed dimensions and two resident banks. Retired storage is returned in
/// the caller's bank, so begin_transition cannot free a previous filter.
pub struct Matrix {
    active: Bank,
    spare: Bank,
    history: Vec<f64>,
    cursor: usize,
    remaining: usize,
    fade: usize,
}
impl Matrix {
    pub fn new(bank: Bank) -> Self {
        let spare = Bank {
            inputs: bank.inputs,
            outputs: bank.outputs,
            taps: bank.taps,
            coefficients: vec![0.; bank.coefficients.len()],
        };
        Self {
            history: vec![0.; bank.inputs * bank.taps],
            cursor: 0,
            active: bank,
            spare,
            remaining: 0,
            fade: 0,
        }
    }
    pub fn begin_transition(
        &mut self,
        next: &mut Bank,
        frames: usize,
    ) -> std::result::Result<(), ProcessError> {
        if self.remaining != 0 {
            return Err(ProcessError::TransitionBusy);
        }
        if frames == 0
            || frames > 1 << 24
            || next.inputs != self.active.inputs
            || next.outputs != self.active.outputs
            || next.taps != self.active.taps
        {
            return Err(ProcessError::Shape);
        }
        std::mem::swap(&mut self.spare, next);
        self.remaining = frames;
        self.fade = frames;
        Ok(())
    }
    fn sum(&self, bank: &Bank, o: usize) -> f64 {
        let n = bank.taps;
        let mut sum = 0.;
        for i in 0..bank.inputs {
            let (a, b) = self.history[i * n..(i + 1) * n].split_at(self.cursor + 1);
            let offset = (o * bank.inputs + i) * n;
            let h = &bank.coefficients[offset..offset + n];
            for (x, c) in a.iter().rev().chain(b.iter().rev()).zip(h) {
                sum += x * c;
            }
        }
        sum
    }
    /// Frame-major, no partial consumption on an invalid input block.
    pub fn process(
        &mut self,
        input: &[f64],
        output: &mut [f64],
    ) -> std::result::Result<(), ProcessError> {
        let (ni, no, n) = (self.active.inputs, self.active.outputs, self.active.taps);
        if input.len() % ni != 0 || output.len() % no != 0 || input.len() / ni != output.len() / no
        {
            return Err(ProcessError::Shape);
        }
        if input.iter().any(|v| !v.is_finite() || v.abs() > 1e12) {
            return Err(ProcessError::NonFinite);
        }
        for (src, dst) in input.chunks_exact(ni).zip(output.chunks_exact_mut(no)) {
            for (i, &x) in src.iter().enumerate() {
                self.history[i * n + self.cursor] = x
            }
            for (o, v) in dst.iter_mut().enumerate() {
                let a = self.sum(&self.active, o);
                *v = if self.remaining == 0 {
                    a
                } else {
                    let t = (self.fade - self.remaining + 1) as f64 / self.fade as f64;
                    a * (1. - t) + self.sum(&self.spare, o) * t
                };
            }
            if self.remaining != 0 {
                self.remaining -= 1;
                if self.remaining == 0 {
                    std::mem::swap(&mut self.active, &mut self.spare)
                }
            }
            self.cursor = (self.cursor + 1) % n;
        }
        Ok(())
    }
}
/// Feed-forward linked peak compressor. Unit is full scale, not Pa.
/// Attack/release are exponential gain-reduction time constants.
pub struct Compressor {
    threshold: f64,
    slope: f64,
    attack: f64,
    release: f64,
    reduction: f64,
    channels: usize,
}
impl Compressor {
    pub fn prepare(
        channels: usize,
        fs: usize,
        threshold_dbfs: f64,
        ratio: f64,
        attack_ms: f64,
        release_ms: f64,
    ) -> Result<Self> {
        if !(1..=64).contains(&channels)
            || !(8000..=192000).contains(&fs)
            || !(-150.0..=0.).contains(&threshold_dbfs)
            || !(1.0..=100.).contains(&ratio)
            || [attack_ms, release_ms]
                .iter()
                .any(|x| !(0.01..=60000.).contains(x))
        {
            return Err("invalid compressor parameters".into());
        }
        let coeff = |ms: f64| (-1000. / (ms * fs as f64)).exp();
        Ok(Self {
            channels,
            threshold: threshold_dbfs,
            slope: 1. - 1. / ratio,
            attack: coeff(attack_ms),
            release: coeff(release_ms),
            reduction: 0.,
        })
    }
    pub fn process(&mut self, x: &mut [f64]) -> std::result::Result<(), ProcessError> {
        if x.len() % self.channels != 0 {
            return Err(ProcessError::Shape);
        }
        if x.iter().any(|v| !v.is_finite()) {
            return Err(ProcessError::NonFinite);
        }
        for f in x.chunks_exact_mut(self.channels) {
            let peak = f.iter().map(|x| x.abs()).fold(1e-15, f64::max);
            let target = self.slope * (20. * peak.log10() - self.threshold).max(0.);
            let k = if target > self.reduction {
                self.attack
            } else {
                self.release
            };
            self.reduction = k * self.reduction + (1. - k) * target;
            let g = 10f64.powf(-self.reduction / 20.);
            for v in f {
                *v *= g
            }
        }
        Ok(())
    }
}
