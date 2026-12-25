use roomtone_acoustic::{Control, GridMemo, model::*, solve_cached};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    sync::{Arc, Mutex, atomic::Ordering::Relaxed},
    time::Instant,
};
#[derive(Default)]
pub struct Queue {
    next: u64,
    memo: Arc<GridMemo>,
    jobs: VecDeque<Job>,
}
pub type Store = Arc<Mutex<Queue>>;
pub struct Payload {
    pub json: Vec<u8>,
    pub packed: Option<Vec<u8>>,
}
impl Payload {
    fn len(&self) -> usize {
        self.json.len() + self.packed.as_ref().map_or(0, Vec::len)
    }
    fn encode(mut output: roomtone_acoustic::Output) -> Answer<Self> {
        let json = serde_json::to_vec(&output).map_err(|e| e.to_string())?;
        if json.len() > 64 * 1024 * 1024 {
            return Err("结果超过 64 MiB，请拆分任务".into());
        }
        // Optional RTG1 frame. Small slices and metadata-heavy jobs stay JSON.
        let packed = if output.grid.len() >= 1681 && json.len() <= 24 * 1024 * 1024 {
            let grid = std::mem::take(&mut output.grid);
            let mut buf = Vec::with_capacity(4096 + 73 * grid.len());
            buf.extend_from_slice(b"RTG1");
            buf.extend_from_slice(&[0; 4]);
            buf.extend_from_slice(&(grid.len() as u32).to_le_bytes());
            serde_json::to_writer(&mut buf, &output).map_err(|e| e.to_string())?;
            let len = (buf.len() - 12) as u32;
            buf[4..8].copy_from_slice(&len.to_le_bytes());
            for p in grid {
                buf.push(u8::from(p.is_some()));
                let v = p.unwrap_or_default();
                for x in [v.direct, v.early, v.total].into_iter().flatten() {
                    buf.extend_from_slice(&x.to_le_bytes())
                }
            }
            Some(buf)
        } else {
            None
        };
        Ok(Self { json, packed })
    }
}
struct Job {
    id: u64,
    key: Arc<Vec<u8>>,
    state: &'static str,
    control: Arc<Control>,
    result: Option<Arc<Payload>>,
    error: String,
    elapsed: f64,
    created: Instant,
    queue_ms: f64,
    encode_ms: f64,
    hit: bool,
    priority: u8,
}
impl Job {
    fn value(&self) -> Value {
        json!({"id":self.id,"state":self.state,"done":self.control.done.load(Relaxed),"total":self.control.total.load(Relaxed),"error":self.error,"cache_hit":self.hit,"elapsed_ms":self.elapsed,"priority":self.priority,"queue_ms":self.queue_ms,"encode_ms":self.encode_ms,"grid_hit":self.control.grid_hit.load(Relaxed),"bytes":self.result.as_ref().map_or(0,|b|b.len()),"code":match self.state{"cancelled"=>"cancelled","failed"=>"solver","timed_out"=>"timeout",_=>""}})
    }
    fn active(&self) -> bool {
        matches!(self.state, "queued" | "running")
    }
}
fn expire(q: &mut Queue) {
    for j in &mut q.jobs {
        if j.state == "queued" && j.control.expired() {
            j.queue_ms = j.created.elapsed().as_secs_f64() * 1000.;
            j.state = "timed_out";
            j.error = "排队超时".into();
        }
    }
}
pub fn status(store: &Store, id: u64, cancel: bool) -> Answer<Value> {
    let mut q = store.lock().unwrap();
    expire(&mut q);
    let j = q
        .jobs
        .iter_mut()
        .find(|x| x.id == id)
        .ok_or("任务不存在或已淘汰")?;
    if cancel && j.active() {
        j.control.cancel.store(true, Relaxed);
        if j.state == "queued" {
            j.state = "cancelled"
        }
    }
    Ok(j.value())
}
pub fn result(store: &Store, id: u64) -> Answer<Arc<Payload>> {
    let q = store.lock().unwrap();
    q.jobs
        .iter()
        .find(|x| x.id == id)
        .and_then(|j| j.result.clone())
        .ok_or("没有可读取的结果".into())
}
pub fn submit(store: &Store, body: &[u8], priority: u8, timeout: u64) -> Answer<Value> {
    let created = Instant::now();
    let field = serde_json::from_slice::<Value>(body)
        .ok()
        .and_then(|v| v.get("tones_v1").cloned());
    let scene: Scene = serde_json::from_slice(
        &field
            .as_ref()
            .map(|v| serde_json::to_vec(&v["scene"]).unwrap())
            .unwrap_or_else(|| body.to_vec()),
    )
    .map_err(|e| format!("场景格式错误 {e}"))?;
    scene.validate()?;
    let key = Arc::new(if let Some(f) = field {
        let mut v = vec![0];
        v.extend(serde_json::to_vec(&f).unwrap());
        v
    } else {
        serde_json::to_vec(&scene).unwrap()
    });
    let mut q = store.lock().unwrap();
    expire(&mut q);
    if q.jobs.iter().filter(|j| j.active()).count() >= 8 {
        return Err("任务队列已满".into());
    }
    let cached = q
        .jobs
        .iter()
        .rev()
        .find(|j| j.key == key && j.state == "done")
        .and_then(|j| j.result.clone());
    q.next += 1;
    let id = q.next;
    let hit = cached.is_some();
    let ctl = Arc::new(Control {
        deadline: Some(created + std::time::Duration::from_millis(timeout)),
        ..Default::default()
    });
    let total = if key.first() == Some(&0) {
        let q: roomtone_acoustic::tones::Field =
            serde_json::from_slice(&key[1..]).map_err(|e| e.to_string())?;
        let n = q.n.min(64);
        scene.receivers.len()
            + n * n
            + if q.optimize {
                roomtone_acoustic::tones::CANDIDATES * scene.sources.len()
            } else {
                0
            }
    } else {
        scene.receivers.len() + scene.grid.as_ref().map_or(0, |g| g.n * g.n)
    };
    ctl.total.store(total, Relaxed);
    if hit {
        ctl.done.store(total, Relaxed)
    }
    let j = Job {
        id,
        key,
        state: if hit { "done" } else { "queued" },
        control: ctl,
        result: cached,
        error: String::new(),
        elapsed: 0.,
        created,
        queue_ms: 0.,
        encode_ms: 0.,
        hit,
        priority,
    };
    let ans = j.value();
    q.jobs.push_back(j);
    trim(&mut q);
    drop(q);
    if !hit {
        pump(store.clone())
    }
    Ok(ans)
}
fn bytes(q: &Queue) -> usize {
    let mut seen = std::collections::HashSet::new();
    q.jobs
        .iter()
        .filter_map(|j| j.result.as_ref())
        .filter(|v| seen.insert(Arc::as_ptr(v)))
        .map(|v| v.len())
        .sum()
}
fn trim(q: &mut Queue) {
    while q.jobs.len() > 20 || bytes(q) > 96 * 1024 * 1024 {
        // When the oldest id completes last, evict an earlier completion instead.
        if let Some(i) = q.jobs.iter().position(|j| !j.active()) {
            q.jobs.remove(i);
        } else {
            break;
        }
    }
}
fn pump(store: Store) {
    let mut q = store.lock().unwrap();
    if q.jobs.iter().filter(|j| j.state == "running").count() >= 2 {
        return;
    }
    expire(&mut q);
    let memo = q.memo.clone();
    let Some(j) = q
        .jobs
        .iter_mut()
        .filter(|j| j.state == "queued")
        .max_by_key(|j| (j.priority, std::cmp::Reverse(j.id)))
    else {
        return;
    };
    j.state = "running";
    j.queue_ms = j.created.elapsed().as_secs_f64() * 1000.;
    let (id, key, ctl) = (j.id, j.key.clone(), j.control.clone());
    drop(q);
    std::thread::spawn(move || {
        let started = Instant::now();
        let out = std::panic::catch_unwind(|| -> Answer<(Payload, f64)> {
            if key.first() == Some(&0) {
                let result = roomtone_acoustic::tones::run(
                    serde_json::from_slice(&key[1..]).map_err(|e| e.to_string())?,
                    &ctl,
                )?;
                let start = Instant::now();
                let json = serde_json::to_vec(&result).map_err(|e| e.to_string())?;
                if json.len() > 64 * 1024 * 1024 {
                    return Err("联合结果超过 64 MiB，请减少采样".into());
                }
                return Ok((
                    Payload { json, packed: None },
                    start.elapsed().as_secs_f64() * 1000.,
                ));
            }
            let input = serde_json::from_slice(&key).map_err(|e| e.to_string())?;
            let o = solve_cached(input, &ctl, Some(&memo))?;
            let t = Instant::now();
            let bytes = Payload::encode(o)?;
            Ok((bytes, t.elapsed().as_secs_f64() * 1000.))
        })
        .unwrap_or_else(|_| Err("求解器发生异常".into()));
        let mut q = store.lock().unwrap();
        let idx = q.jobs.iter().position(|x| x.id == id).unwrap();
        let mut j = q.jobs.remove(idx).unwrap();
        j.elapsed = started.elapsed().as_secs_f64() * 1000.;
        if ctl.cancel.load(Relaxed) {
            j.state = "cancelled"
        } else if ctl.expired() {
            j.state = "timed_out";
            j.error = "任务超时".into();
        } else {
            match out {
                Ok((bytes, encode_ms)) => {
                    j.encode_ms = encode_ms;
                    j.result = Some(Arc::new(bytes));
                    j.state = "done"
                }
                Err(e) => {
                    j.error = e;
                    j.state = "failed"
                }
            }
        }
        eprintln!("job {} {} {:.3} ms", id, j.state, j.elapsed);
        q.jobs.push_back(j);
        trim(&mut q);
        drop(q);
        pump(store);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn failed_worker_releases_slot() {
        let q = Store::default();
        {
            let mut lock = q.lock().unwrap();
            lock.next = 1;
            lock.jobs.push_back(Job {
                id: 1,
                key: Arc::new(b"not json".to_vec()),
                state: "queued",
                control: Arc::default(),
                result: None,
                error: String::new(),
                elapsed: 0.,
                created: Instant::now(),
                queue_ms: 0.,
                encode_ms: 0.,
                hit: false,
                priority: 0,
            });
        }
        pump(q.clone());
        let join = |id| {
            for _ in 0..2000 {
                let s = status(&q, id, false).unwrap();
                if s["state"] != "queued" && s["state"] != "running" {
                    return s;
                }
                std::thread::sleep(std::time::Duration::from_millis(1));
            }
            panic!("worker timeout")
        };
        let bad = join(1);
        assert_eq!(bad["state"], "failed");
        assert_eq!(bad["code"], "solver");
        assert!(result(&q, 1).is_err());
        let good = submit(&q, include_bytes!("../examples/screen.json"), 0, 10000).unwrap();
        assert_eq!(join(good["id"].as_u64().unwrap())["state"], "done");
    }
}
