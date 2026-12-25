use super::*;
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;
#[derive(Clone, Serialize)]
pub struct Descriptor {
    pub name: String,
    pub version: String,
    pub conditions: String,
    pub accuracy: String,
    pub validation: String,
    pub hz: [f64; 2],
    pub work: u64,
    pub bytes: usize,
}
pub type Algorithm = fn(&Scene, &Context) -> Result<Vec<f64>>;
#[derive(Default)]
pub struct Registry(BTreeMap<String, (Descriptor, Algorithm)>);
impl Registry {
    pub fn register(&mut self, d: Descriptor, f: Algorithm) -> Result<()> {
        numeric::identifier(&d.name)?;
        if !d.name.starts_with("ext_")
            || self.0.contains_key(&d.name)
            || [&d.version, &d.conditions, &d.accuracy, &d.validation]
                .iter()
                .any(|x| x.trim().is_empty())
            || !(d.hz[0] > 0. && d.hz[1] >= d.hz[0] && d.hz[1].is_finite())
            || d.work == 0
            || d.bytes == 0
        {
            return Err("invalid or duplicate descriptor".into());
        }
        self.0.insert(d.name.clone(), (d, f));
        Ok(())
    }
    pub fn list(&self) -> Value {
        json!({"input":"roomtone.scene/2.0 SI x right y back z up","output":"receiver-major Pa² per Hz sample","extensions":self.0.values().map(|x|&x.0).collect::<Vec<_>>()})
    }
    pub(crate) fn run(&self, name: &str, v: &Value, c: &Context) -> Result<Value> {
        let (d, f) = self
            .0
            .get(name)
            .ok_or("unsupported: unregistered extension")?;
        let s: Scene = serde_json::from_value(v.clone()).map_err(|e| e.to_string())?;
        geo::World::new(&s, c)?;
        if s.hz.iter().any(|x| *x < d.hz[0] || *x > d.hz[1]) {
            return Err("extension frequency domain".into());
        }
        c.memory(d.bytes)?;
        c.work(d.work)?;
        c.used(name);
        c.limit("trusted host extension; validation claims supplied by author");
        let y = f(&s, c)?;
        if y.len() != s.receivers.len() * s.hz.len() || y.iter().any(|x| !x.is_finite() || *x < 0.)
        {
            return Err("invalid extension result".into());
        }
        Ok(json!({"descriptor":d,"mean_square_pa2":y}))
    }
}
