pub mod algorithm;
pub mod analysis;
pub mod compat;
pub mod coverage;
pub mod environment;
mod geometry;
pub mod model;
mod onset;
mod response;
pub mod stream;
mod transport;
mod wave;
use algorithm::{Kernel, Pair, Power, Registration};
use model::*;
use serde::Serialize;
use std::{
    sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed},
    time::{Instant, SystemTime, UNIX_EPOCH},
};
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
#[derive(Default)]
pub struct Control {
    pub cancel: AtomicBool,
    pub deadline: Option<Instant>,
    pub grid_hit: AtomicBool,
    pub done: AtomicUsize,
    pub total: AtomicUsize,
}
impl Control {
    pub fn expired(&self) -> bool {
        self.deadline.is_some_and(|d| Instant::now() >= d)
    }
    fn check(&self) -> Answer<()> {
        if self.cancel.load(Relaxed) {
            Err("cancelled".into())
        } else if self.expired() {
            Err("deadline exceeded".into())
        } else {
            Ok(())
        }
    }
}
/// A single validated, omni slice. Receivers do not affect its samples.
#[derive(Default)]
pub struct GridMemo(std::sync::Mutex<Option<GridEntry>>);
struct GridEntry {
    key: Vec<u8>,
    values: Vec<Option<Power>>,
    warnings: usize,
}
#[derive(Serialize, Debug)]
pub struct Output {
    pub schema: &'static str,
    pub engine: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub derived: Option<environment::Derived>,
    pub active: Vec<Registration>,
    pub frequencies_hz: [u32; 3],
    pub units: &'static str,
    pub model_limit: &'static str,
    pub precision: &'static str,
    pub uncertainty: Option<f64>,
    pub generated_unix_ms: u64,
    pub compute_ms: f64,
    pub workers: usize,
    pub mesh: Mesh,
    #[serde(skip_serializing_if = "is_zero")]
    pub grid_underflow_bands: usize,
    pub pairs: Vec<Pair>,
    pub receivers: Vec<Power>,
    pub grid: Vec<Option<Power>>,
    pub input: Scene,
}
fn is_zero(x: &usize) -> bool {
    *x == 0
}
pub fn solve(scene: Scene, ctl: &Control) -> Answer<Output> {
    solve_cached(scene, ctl, None)
}
pub fn solve_cached(scene: Scene, ctl: &Control, memo: Option<&GridMemo>) -> Answer<Output> {
    let start = Instant::now();
    ctl.done.store(0, Relaxed);
    ctl.grid_hit.store(false, Relaxed);
    ctl.check()?;
    let k = Kernel::new(&scene)?;
    let count = scene.grid.as_ref().map_or(0, |g| g.n * g.n);
    ctl.total.store(count + scene.receivers.len(), Relaxed);
    let mut pairs = vec![];
    let mut receivers = vec![];
    for r in &scene.receivers {
        ctl.check()?;
        receivers.push(k.sample(r.pos, Some(r), Some(&mut pairs)));
        ctl.done.fetch_add(1, Relaxed);
    }
    let mut key = Vec::new();
    let mut grid = Vec::new();
    if let Some(cache) = memo
        && count > 0
    {
        let mut probe = scene.clone();
        probe.receivers.clear();
        key = serde_json::to_vec(&probe).map_err(|e| e.to_string())?;
        if let Some(hit) = cache.0.lock().unwrap().as_ref().filter(|e| e.key == key) {
            grid = hit.values.clone();
            k.grid_underflow.store(hit.warnings, Relaxed);
            ctl.done.fetch_add(count, Relaxed);
            ctl.grid_hit.store(true, Relaxed);
        }
    }
    let mut workers = 1;
    if let Some(g) = &scene.grid
        && grid.is_empty()
    {
        grid.resize(count, None);
        workers = scene
            .threads
            .min(std::thread::available_parallelism().map_or(1, usize::from))
            .min(count.div_ceil(128));
        let chunk = count.div_ceil(workers);
        std::thread::scope(|scope| {
            for (part, points) in grid.chunks_mut(chunk).enumerate() {
                let kernel = &k;
                let mut process = move || {
                    for (q, v) in points.iter_mut().enumerate() {
                        if ctl.check().is_err() {
                            break;
                        }
                        let pos = g.point(kernel.scene.room.size, part * chunk + q);
                        if !kernel.scene.screens.iter().any(|s| s.inside(pos)) {
                            *v = Some(kernel.sample(pos, None, None))
                        }
                        ctl.done.fetch_add(1, Relaxed);
                    }
                };
                if workers > 1 {
                    scope.spawn(process);
                } else {
                    process();
                }
            }
        });
    }
    ctl.check()?;
    if let Some(cache) = memo
        && !key.is_empty()
        && !ctl.grid_hit.load(Relaxed)
    {
        *cache.0.lock().unwrap() = Some(GridEntry {
            key,
            values: grid.clone(),
            warnings: k.grid_underflow.load(Relaxed),
        })
    }
    Ok(Output {
        schema: if scene.physics.is_some() {
            "roomtone.result/1.1"
        } else {
            "roomtone.result/1.0"
        },
        derived: scene.physics.as_ref().map(|_| k.derived),
        engine: VERSION,
        active: k.regs,
        frequencies_hz: HZ,
        units: "m, ms, deg, dB relative to unit pressure at 1 m; pressure signed; power relative squared pressure",
        model_limit: "Independent path powers. Grid omni. No phase, diffuse tail, diffraction or SPL calibration.",
        precision: "f64",
        uncertainty: None,
        generated_unix_ms: now_ms(),
        compute_ms: start.elapsed().as_secs_f64() * 1000.,
        workers,
        mesh: scene.room.mesh(),
        grid_underflow_bands: k.grid_underflow.load(Relaxed),
        pairs,
        receivers,
        grid,
        input: scene,
    })
}
pub mod meter;
pub mod tones;
/// Versioned, SI-based engine API. Independent from the legacy UI.
pub mod v2;
