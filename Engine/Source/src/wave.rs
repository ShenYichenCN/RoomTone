//! Finite early response for known waveforms. All channels use the same pressure reference.
use crate::{
    algorithm::Kernel,
    model::*,
    response::{Drive, prepare, rays},
};
use serde::Deserialize;
use std::f64::consts::TAU;
const FS: f64 = 48000.;
const TAPS: usize = 8192;
pub const BLOCK: usize = 48000;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Spatial {
    scene: Scene,
    drives: Vec<Drive>,
    pos: V,
    rms_fs: f64,
    channels: Vec<usize>,
}
type C = [f64; 2];
fn mul([a, b]: C, [x, y]: C) -> C {
    [a * x - b * y, b * x + a * y]
}

pub(crate) fn fft(x: &mut [C], inverse: bool) {
    let n = x.len();
    debug_assert!(n.is_power_of_two());
    for i in 0..n {
        let j = i.reverse_bits() >> (usize::BITS - n.trailing_zeros());
        if j > i {
            x.swap(i, j)
        }
    }
    let mut half = 1;
    while half < n {
        let (s, c) = ((if inverse { 1. } else { -1. }) * TAU / (half * 2) as f64).sin_cos();
        for row in x.chunks_exact_mut(half * 2) {
            let (a, b) = row.split_at_mut(half);
            let mut w = [1., 0.];
            for (lo, hi) in a.iter_mut().zip(b) {
                let [re, im] = mul(*hi, w);
                *hi = [lo[0] - re, lo[1] - im];
                lo[0] += re;
                lo[1] += im;
                w = mul(w, [c, s]);
            }
        }
        half *= 2;
    }
    if inverse {
        for z in x {
            z[0] /= n as f64;
            z[1] /= n as f64
        }
    }
}
pub struct Transfer {
    filters: Vec<Vec<C>>,
    tail: Vec<f64>,
    skip: usize,
    pub rays: usize,
    pub last_delay: usize,
}
impl Spatial {
    pub fn compile(mut self) -> Answer<Transfer> {
        let scene = &mut self.scene;
        prepare(scene, &mut self.drives)?;
        if !(1e-6..=1.).contains(&self.rms_fs)
            || self.channels.len() != self.drives.len()
            || self.channels.iter().any(|&x| x > 1)
            || !self.channels.contains(&0)
        {
            return Err("需提供有效参考 RMS 和每源声道 0 或 1".into());
        }
        let mut probe = scene.receivers[0].clone();
        probe.pos = self.pos;
        probe.device.pattern = "omni".into();
        scene.receivers = vec![probe.clone()];
        scene.grid = None;
        let k = Kernel::new(scene)?;
        let mut pairs = vec![];
        k.sample(self.pos, Some(&probe), Some(&mut pairs));
        let mut ir = vec![vec![]; 1 + usize::from(self.channels.contains(&1))];
        let (mut count, mut last) = (0, 0);
        for (((pair, a), d), ch) in pairs
            .iter()
            .zip(&scene.sources)
            .zip(&self.drives)
            .zip(self.channels)
        {
            for ray in rays(a, d, pair, self.pos, k.derived)? {
                let delay = ray.delay_s * FS;
                let n = delay.floor() as usize;
                last = last.max(delay.ceil() as usize);
                count += 1;
                let mut fir = vec![[0., 0.]; TAPS];
                for i in 0..=TAPS / 2 {
                    let f = FS * i as f64 / TAPS as f64;
                    let amp = ray.amplitude(f.clamp(20., 4000.)) / self.rms_fs;
                    let (s, c) = (ray.phase_rad
                        - TAU * i as f64 * (delay.fract() + TAPS as f64 / 2.) / TAPS as f64)
                        .sin_cos();
                    fir[i] = [c * amp, 0.];
                    if i > 0 && i < TAPS / 2 {
                        fir[i][1] = s * amp;
                        fir[TAPS - i] = [c * amp, -s * amp]
                    }
                }
                fft(&mut fir, true);
                if ir[ch].len() < n + TAPS {
                    ir[ch].resize(n + TAPS, 0.)
                }
                for (i, v) in fir.iter().enumerate() {
                    let window = 0.5 - 0.5 * (TAU * i as f64 / TAPS as f64).cos();
                    ir[ch][n + i] += window * v[0]
                }
            }
        }
        let length = last + TAPS;
        let size = (length + BLOCK - 1).next_power_of_two();
        if size > 262144 {
            return Err("传播长度超出分块预算".into());
        }
        let filters = ir
            .into_iter()
            .map(|h| {
                let mut f = vec![[0., 0.]; size];
                for (a, v) in f.iter_mut().zip(h) {
                    a[0] = v
                }
                fft(&mut f, false);
                f
            })
            .collect();
        Ok(Transfer {
            filters,
            tail: vec![0.; length - 1],
            skip: TAPS / 2,
            rays: count,
            last_delay: last,
        })
    }
}
impl Transfer {
    pub fn process(&mut self, pcm: &[Vec<f64>], last: bool) -> Answer<Vec<f64>> {
        if pcm.len() != self.filters.len() {
            return Err("声道映射不符".into());
        }
        let frames = pcm[0].len();
        let n = self.filters[0].len();
        let mut mixed = vec![[0., 0.]; n];
        for (samples, h) in pcm.iter().zip(&self.filters) {
            let mut buffer = vec![[0., 0.]; n];
            for (x, &v) in buffer.iter_mut().zip(samples) {
                x[0] = v
            }
            fft(&mut buffer, false);
            for ((x, &v), &k) in mixed.iter_mut().zip(&buffer).zip(h) {
                let [a, b] = mul(v, k);
                x[0] += a;
                x[1] += b
            }
        }
        fft(&mut mixed, true);
        for (x, &v) in mixed.iter_mut().zip(&self.tail) {
            x[0] += v
        }
        for (v, x) in self.tail.iter_mut().zip(&mixed[frames..]) {
            *v = x[0]
        }
        // Discard common filter latency, never discard physical propagation delay.
        let end = frames + if last { self.last_delay + TAPS / 2 } else { 0 };
        let start = self.skip.min(end);
        self.skip -= start;
        Ok(mixed[start..end].iter().map(|x| x[0]).collect())
    }
}
#[test]
fn spectrum_roundtrip() {
    let mut x: Vec<_> = (0..1024)
        .map(|i| [(i as f64).sin(), i as f64 / 1000.])
        .collect();
    let y = x.clone();
    fft(&mut x, false);
    fft(&mut x, true);
    for (a, b) in x.iter().zip(y) {
        assert!((a[0] - b[0]).abs().max((a[1] - b[1]).abs()) < 1e-12)
    }
}
