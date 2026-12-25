use super::{Control, Result, numeric::*};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::BTreeSet,
    sync::{
        Mutex,
        atomic::{AtomicU64, AtomicUsize, Ordering::Relaxed},
    },
    time::Instant,
};
#[derive(Default, Debug, Copy, Clone, Serialize, Deserialize, Eq, PartialEq)]
pub enum Level {
    L1,
    #[default]
    L2,
    L3,
}
impl Level {
    pub fn pick<T: Copy>(self, three: [T; 3]) -> T {
        three[self as usize]
    }
    pub fn profile(self) -> Value {
        json!({"max_early_order_default":self.pick([1,2,4]),"field_db_trigger":self.pick([3.,1.,0.4]),"field_depth":self.pick([3,5,7]),"ray_count":self.pick([512,4096,16384]),"modal_refine_ratio":self.pick([1.25,1.5,2.]),"modal_relative_gate":self.pick([0.15,0.05,0.02]),"note":"resolution policy only. inspect residuals, truncation and input provenance"})
    }
}
#[derive(Default, Debug, Copy, Clone, Serialize, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Backend {
    #[default]
    Cpu,
    Auto,
    Gpu,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Options {
    pub level: Level,
    pub seed: u64,
    pub workers: usize,
    pub timeout_ms: u64,
    pub max_work: u64,
    pub memory_mib: usize,
    pub priority: u8,
    pub backend: Backend,
    pub require_reviewed: bool,
    pub allow_fallback: bool,
}
impl Default for Options {
    fn default() -> Self {
        Self {
            level: Level::L2,
            seed: 20261224,
            workers: 4,
            timeout_ms: 120000,
            max_work: 500_000_000,
            memory_mib: 256,
            priority: 1,
            backend: Backend::Cpu,
            require_reviewed: false,
            allow_fallback: true,
        }
    }
}
impl Options {
    pub fn check(&self) -> Result<()> {
        count(self.workers, 1, 32, "workers")?;
        count(self.memory_mib, 8, 1024, "memory_mib")?;
        if !(1..=1800000).contains(&self.timeout_ms)
            || !(1..=20_000_000_000).contains(&self.max_work)
            || self.priority > 3
            || self.seed > 9_007_199_254_740_991
        {
            return Err("timeout_ms 1..1800000, max_work 1..20000000000, priority 0..3, JS-safe seed required".into());
        }
        Ok(())
    }
    pub fn parallelism(&self) -> usize {
        self.workers
            .min(std::thread::available_parallelism().map_or(1, usize::from))
    }
}
#[derive(Debug, Serialize, Clone)]
pub struct RunError {
    pub code: &'static str,
    pub message: String,
}
impl RunError {
    pub fn new(e: String) -> Self {
        let code = match e.as_str() {
            "cancelled" => "cancelled",
            "deadline exceeded" => "timeout",
            s if s.starts_with("budget:") => "budget",
            s if s.starts_with("unsupported:") => "unsupported",
            s if s.starts_with("nonconvergence:") => "nonconvergence",
            s if s.starts_with("numeric:") => "numeric",
            s if s.starts_with("plugin:") => "plugin",
            s if s.starts_with("runtime:") => "runtime",
            _ => "invalid_input",
        };
        Self { code, message: e }
    }
}
#[derive(Default)]
struct Notes {
    owners: BTreeSet<String>,
    warnings: BTreeSet<String>,
    limits: BTreeSet<String>,
    sources: BTreeSet<String>,
    problems: BTreeSet<String>,
    backend: BTreeSet<String>,
    numerical: Vec<Value>,
    measurement: Vec<Value>,
    input: Vec<Value>,
}
/// Shared per-run admission and evidence, never used from an audio callback.
pub struct Context<'a> {
    pub ctl: &'a Control,
    pub options: &'a Options,
    pub start: Instant,
    work: AtomicU64,
    planned_bytes: AtomicUsize,
    pub(crate) cache: Option<&'a super::cache::Cache>,
    pub(crate) hits: AtomicU64,
    notes: Mutex<Notes>,
}
impl<'a> Context<'a> {
    pub fn new(ctl: &'a Control, options: &'a Options) -> Result<Self> {
        options.check()?;
        ctl.done.store(0, Relaxed);
        ctl.total.store(0, Relaxed);
        let ctx = Self {
            ctl,
            options,
            start: Instant::now(),
            work: Default::default(),
            planned_bytes: Default::default(),
            cache: None,
            hits: Default::default(),
            notes: Default::default(),
        };
        ctx.check()?;
        Ok(ctx)
    }
    pub fn check(&self) -> Result<()> {
        self.ctl.check()?;
        if self.start.elapsed().as_millis() >= self.options.timeout_ms as u128 {
            Err("deadline exceeded".into())
        } else {
            Ok(())
        }
    }
    pub fn work(&self, n: u64) -> Result<()> {
        self.check()?;
        let used = self.work.fetch_add(n, Relaxed);
        if used.saturating_add(n) > self.options.max_work {
            Err("budget: operation limit exceeded; split scene, reduce discretization or raise max_work".into())
        } else {
            Ok(())
        }
    }
    pub(crate) fn largest_estimate(&self) -> usize {
        self.planned_bytes.load(Relaxed)
    }
    pub fn memory(&self, bytes: usize) -> Result<()> {
        self.planned_bytes.fetch_max(bytes, Relaxed);
        if bytes > self.options.memory_mib * 1048576 {
            Err(format!(
                "budget: estimated kernel allocation {bytes} bytes exceeds memory_mib"
            ))
        } else {
            Ok(())
        }
    }
    pub fn begin(&self, total: usize) {
        self.ctl.done.store(0, Relaxed);
        self.ctl.total.store(total, Relaxed)
    }
    pub fn step(&self, n: usize) {
        self.ctl.done.fetch_add(n, Relaxed);
    }
    fn notes(&self) -> std::sync::MutexGuard<'_, Notes> {
        self.notes.lock().unwrap_or_else(|e| e.into_inner())
    }
    pub fn used(&self, x: &str) {
        self.notes().owners.insert(x.into());
    }
    pub fn warn(&self, x: &str) {
        self.notes().warnings.insert(x.into());
    }
    pub fn limit(&self, x: &str) {
        self.notes().limits.insert(x.into());
    }
    pub fn problem(&self, x: &str) {
        self.notes().problems.insert(x.into());
    }
    pub fn backend(&self, x: &str) {
        self.notes().backend.insert(x.into());
    }
    pub fn source(&self, x: &str) {
        self.notes().sources.insert(x.into());
    }
    pub fn numerical(&self, v: Value) {
        let mut n = self.notes();
        if n.numerical.len() < 256 {
            n.numerical.push(v)
        }
    }
    pub fn measurement(&self, v: Value) {
        let mut n = self.notes();
        if n.measurement.len() < 256 {
            n.measurement.push(v)
        }
    }
    pub fn input_error(&self, v: Value) {
        let mut n = self.notes();
        if n.input.len() < 256 {
            n.input.push(v)
        }
    }
    pub(crate) fn evidence(&self, success: bool) -> Value {
        let n = self.notes();
        let grade = if !success {
            "failed"
        } else if !n.problems.is_empty() {
            "restricted"
        } else if !n.warnings.is_empty() {
            "conditional"
        } else {
            "within_documented_model"
        };
        let hw = if n.backend.is_empty() {
            json!(["cpu-f64"])
        } else {
            json!(n.backend)
        };
        json!({"algorithms":n.owners,"sources":n.sources,"quality":{"grade":grade,"limits":n.limits,"warnings":n.warnings,"restrictions":n.problems,
           "numeric_diagnostics":n.numerical,"measurement_uncertainty":n.measurement,"input_uncertainty":n.input,
           "model_error":"not quantified unless an independent comparison is given","confidence_interval":null,
           "interpretation":"Empty uncertainty arrays mean unknown, never zero. Individual runs confer no field validation."},
           "elapsed_ms":self.start.elapsed().as_secs_f64()*1e3,"path_cache_hits":self.hits.load(Relaxed),"estimated_work":self.work.load(Relaxed),
           "largest_kernel_estimate_bytes":self.planned_bytes.load(Relaxed),"worker_limit":self.options.parallelism(),"backends":hw,
           "progress":[self.ctl.done.load(Relaxed),self.ctl.total.load(Relaxed)]})
    }
}
