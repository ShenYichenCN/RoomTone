//! Direct-only legacy sampling coordinates, independent of the primary grid.
use crate::{algorithm::Kernel, model::*};
use serde::Deserialize;
use serde_json::{Value, json};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Query {
    scene: Scene,
    source: String,
    receiver: String,
    point: V,
    #[serde(default)]
    probe_only: bool,
}
pub fn handle(body: &[u8]) -> Answer<Value> {
    let q: Query = serde_json::from_slice(body).map_err(|e| e.to_string())?;
    let s = &q.scene;
    let kernel = Kernel::new(s)?;
    let src = s
        .sources
        .iter()
        .find(|a| a.id == q.source)
        .ok_or("覆盖声源不存在")?;
    let rx = s
        .receivers
        .iter()
        .find(|a| a.id == q.receiver)
        .ok_or("覆盖听点不存在")?;
    let size = s.room.size;
    for (i, limit) in size.iter().enumerate() {
        range(q.point[i], 0.15, limit - 0.15, "探针 m")?
    }
    let at = |point: V| {
        let p = kernel.path(src, point, Some(&rx.device), &[], true);
        let levels = p.pressure.map(|x| (x != 0.).then(|| 20. * x.abs().log10()));
        let status = if p.diagnostics.iter().any(|d| d.code == "pressure_underflow") {
            "underflow"
        } else if levels.iter().all(Option::is_none) {
            "null"
        } else {
            "ok"
        };
        json!({"point":point,"levels":levels,"loss":p.loss_db,"distance":p.geometric_m,"delayMs":p.delay_ms,"hits":p.hits,"status":status,"inside":s.screens.iter().any(|o|o.inside(point))})
    };
    let mut cells = Vec::new();
    if !q.probe_only {
        for j in 0..28 {
            for i in 0..42 {
                cells.push(at([
                    0.15 + (i as f64 + 0.5) / 42. * (size[0] - 0.3),
                    size[1] - 0.15 - (j as f64 + 0.5) / 28. * (size[1] - 0.3),
                    q.point[2],
                ]))
            }
        }
    }
    Ok(
        json!({"schema":"roomtone.coverage/1.0","source":src.id,"receiver":rx.id,"probe":at(q.point),"cols":42,"rows":28,"cells":cells}),
    )
}
