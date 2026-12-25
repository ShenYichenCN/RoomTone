use super::paths::Paths;
use std::{
    collections::{HashMap, VecDeque},
    sync::Mutex,
};
#[derive(Default)]
struct Entries {
    fifo: VecDeque<String>,
    map: HashMap<String, (usize, Paths)>,
    bytes: usize,
}
#[derive(Default)]
pub(crate) struct Cache(Mutex<Entries>);
impl Cache {
    pub fn get(&self, key: &str) -> Option<Paths> {
        self.0.lock().ok()?.map.get(key).map(|v| v.1.clone())
    }
    pub fn put(&self, key: String, p: &Paths) {
        let bytes = 512
            + p.paths
                .iter()
                .map(|a| {
                    256 + (a
                        .transmissions
                        .iter()
                        .chain(&a.reflections)
                        .map(|r| 128 + r.panel.len())
                        .sum::<usize>())
                })
                .sum::<usize>();
        if bytes > 524288 {
            return;
        }
        if let Ok(mut e) = self.0.lock() {
            if e.map.contains_key(&key) {
                return;
            }
            while e.bytes + bytes > 33554432 {
                let Some(old) = e.fifo.pop_front() else {
                    return;
                };
                if let Some((n, _)) = e.map.remove(&old) {
                    e.bytes -= n
                }
            }
            e.bytes += bytes;
            e.fifo.push_back(key.clone());
            e.map.insert(key, (bytes, p.clone()));
        }
    }
}
