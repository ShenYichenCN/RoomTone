//! Bounded local work queue. Queue time counts toward the caller's deadline.
use super::{
    Control, Engine, Request, Result,
    api::{MAX_BYTES, failure},
    numeric::*,
};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    sync::{Arc, Mutex, atomic::Ordering::Relaxed},
    time::{Duration, Instant},
};
#[derive(Clone)]
pub struct Scheduler {
    engine: Arc<Engine>,
    jobs: Arc<Mutex<State>>,
    slots: usize,
}
#[derive(Default)]
struct State {
    serial: u64,
    entries: VecDeque<Entry>,
}
struct Entry {
    id: u64,
    priority: u8,
    ctl: Arc<Control>,
    start: Instant,
    started: Option<Instant>,
    duration: Option<Duration>,
    state: &'static str,
    request: Option<Request>,
    payload: Option<Arc<Vec<u8>>>,
    error: Option<Value>,
}
impl Entry {
    fn active(&self) -> bool {
        matches!(self.state, "queued" | "running")
    }
    fn status(&self) -> Value {
        json!({"id":self.id,"priority":self.priority,"state":self.state,"error":self.error,
        "done":self.ctl.done.load(Relaxed),"total":self.ctl.total.load(Relaxed),
        "elapsed_ms":self.duration.unwrap_or_else(||self.start.elapsed()).as_secs_f64()*1000.,
        "queue_ms":self.started.map_or_else(||self.duration.unwrap_or_else(||self.start.elapsed()),|t|t.duration_since(self.start)).as_secs_f64()*1000.,
        "bytes":self.payload.as_ref().map_or(0,|v|v.len())})
    }
    fn finish(&mut self, record: Value, body: Option<Vec<u8>>) {
        self.request = None;
        self.duration = Some(self.start.elapsed());
        let state = match record["error"]["code"].as_str() {
            Some("cancelled") => "cancelled",
            Some("timeout") => "timed_out",
            Some(_) => "failed",
            None => "done",
        };
        self.state = state;
        if state != "done" {
            self.error = Some(record["error"].clone());
        }
        self.payload =
            Some(Arc::new(body.unwrap_or_else(|| {
                serde_json::to_vec(&record).expect("finite JSON")
            })));
    }
}
impl State {
    fn expire(&mut self) {
        for entry in &mut self.entries {
            if entry.state == "queued" && entry.ctl.expired() {
                entry.finish(failure("deadline exceeded".into()), None)
            }
        }
    }
    fn trim(&mut self) {
        while self.entries.len() > 32
            || self
                .entries
                .iter()
                .filter_map(|e| e.payload.as_ref())
                .map(|v| v.len())
                .sum::<usize>()
                > 128 * 1048576
        {
            if let Some(i) = self.entries.iter().position(|e| !e.active()) {
                self.entries.remove(i);
            } else {
                break;
            }
        }
    }
}
impl Default for Scheduler {
    fn default() -> Self {
        Self::new(Arc::new(Engine::new()), 2).expect("valid slot count")
    }
}
impl Scheduler {
    pub fn new(engine: Arc<Engine>, slots: usize) -> Result<Self> {
        count(slots, 1, 8, "scheduler slots")?;
        Ok(Self {
            engine,
            slots,
            jobs: Default::default(),
        })
    }
    pub fn engine(&self) -> &Engine {
        &self.engine
    }
    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.jobs.lock().unwrap_or_else(|e| e.into_inner())
    }
    pub fn submit(&self, q: Request) -> Result<Value> {
        q.check()?;
        if serde_json::to_vec(&q).map_err(|e| e.to_string())?.len() > MAX_BYTES {
            return Err("budget: request too large".into());
        }
        let mut jobs = self.lock();
        jobs.expire();
        if jobs.entries.iter().filter(|j| j.active()).count() >= 12 {
            return Err("budget: queue full".into());
        }
        jobs.serial += 1;
        let start = Instant::now();
        let ctl = Arc::new(Control {
            deadline: Some(start + Duration::from_millis(q.options.timeout_ms)),
            ..Default::default()
        });
        let e = Entry {
            id: jobs.serial,
            priority: q.options.priority,
            ctl,
            start,
            started: None,
            duration: None,
            state: "queued",
            request: Some(q),
            payload: None,
            error: None,
        };
        let result = e.status();
        jobs.entries.push_back(e);
        jobs.trim();
        drop(jobs);
        self.pump();
        Ok(result)
    }
    pub fn status(&self, id: u64, cancel: bool) -> Result<Value> {
        let mut jobs = self.lock();
        jobs.expire();
        let entry = jobs
            .entries
            .iter_mut()
            .find(|e| e.id == id)
            .ok_or("unknown or expired job")?;
        if cancel && entry.active() {
            entry.ctl.cancel.store(true, Relaxed);
            if entry.state == "queued" {
                entry.finish(failure("cancelled".into()), None)
            }
        }
        Ok(entry.status())
    }
    /// Failed/cancelled jobs also have a record. Completed records are bounded and may be evicted.
    pub fn result(&self, id: u64) -> Result<Arc<Vec<u8>>> {
        self.lock()
            .entries
            .iter()
            .find(|e| e.id == id)
            .ok_or("unknown or expired job")?
            .payload
            .clone()
            .ok_or_else(|| "job not ready".into())
    }
    fn pump(&self) {
        let mut state = self.lock();
        state.expire();
        if state
            .entries
            .iter()
            .filter(|e| e.state == "running")
            .count()
            >= self.slots
        {
            return;
        }
        let Some(index) = state
            .entries
            .iter()
            .enumerate()
            .filter(|(_, e)| e.state == "queued")
            .max_by_key(|(_, j)| (j.priority, std::cmp::Reverse(j.id)))
            .map(|(i, _)| i)
        else {
            return;
        };
        let job = &mut state.entries[index];
        job.state = "running";
        job.started = Some(Instant::now());
        let (id, q, ctl) = (
            job.id,
            job.request.take().expect("queued request"),
            job.ctl.clone(),
        );
        drop(state);
        let queue = self.clone();
        let start = std::thread::Builder::new()
            .name(format!("rt-compute-{id}"))
            .stack_size(8 * 1048576)
            .spawn(move || {
                let mut record = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    queue.engine.run(&q, &ctl)
                }))
                .unwrap_or_else(|_| failure("runtime: worker panic".into()));
                let mut bytes = serde_json::to_vec(&record).ok();
                let mut jobs = queue.lock();
                if let Some(pos) = jobs.entries.iter().position(|e| e.id == id) {
                    let mut e = jobs.entries.remove(pos).unwrap();
                    let reason = if ctl.cancel.load(Relaxed) {
                        Some("cancelled")
                    } else if ctl.expired() {
                        Some("deadline exceeded")
                    } else if bytes.as_ref().is_none_or(|v| v.len() > 64 * 1048576) {
                        Some("budget: job output exceeds 64 MiB")
                    } else {
                        None
                    };
                    if let Some(reason) = reason {
                        let mut failed = failure(reason.into());
                        failed["audit"] = record["audit"].take();
                        failed["method"] = json!(q.method);
                        record = failed;
                        bytes = None;
                    }
                    e.finish(record, bytes);
                    jobs.entries.push_back(e);
                }
                jobs.trim();
                drop(jobs);
                queue.pump();
            });
        if let Err(e) = start {
            if let Some(entry) = self.lock().entries.iter_mut().find(|e| e.id == id) {
                entry.finish(failure(format!("runtime: {e}")), None)
            }
            self.pump()
        }
    }
}
