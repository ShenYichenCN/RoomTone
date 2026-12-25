use roomtone_acoustic::v2::*;
use serde_json::{Value, json};
fn room() -> Request {
    serde_json::from_str(include_str!("../examples/v2/01-validate.json")).unwrap()
}
fn hull() -> Request {
    serde_json::from_str(include_str!("../examples/v2/04-validate-hull.json")).unwrap()
}
fn ok(q: &Request) -> Value {
    let v = Engine::new().compute(q);
    assert_eq!(v["ok"], true, "{v}");
    v["result"].clone()
}
#[test]
fn closed_shell_volume_and_quality() {
    assert_eq!(ok(&room())["volume_m3"], 147.);
    let mut q = hull();
    let v = ok(&q);
    let p = q.input["scene"]["room"]["shell"][6]["vertices_m"]
        .as_array()
        .unwrap();
    let area = (0..p.len())
        .map(|i| {
            let a = &p[i];
            let b = &p[(i + 1) % p.len()];
            a[0].as_f64().unwrap() * b[1].as_f64().unwrap()
                - a[1].as_f64().unwrap() * b[0].as_f64().unwrap()
        })
        .sum::<f64>()
        / 2.;
    assert!((v["volume_m3"].as_f64().unwrap() - 4. * area).abs() < 1e-10);
    q.input["scene"]["room"]["shell"]
        .as_array_mut()
        .unwrap()
        .pop();
    assert_eq!(Engine::new().compute(&q)["ok"], false);
    let mut q = hull();
    q.input["scene"]["sources"][0]["pos_m"] = json!([7.9, 6., 1.]);
    assert_eq!(Engine::new().compute(&q)["ok"], false);
}
#[test]
fn material_policy() {
    for kind in ["ai_candidate", "estimate", "unverified"] {
        let mut q = room();
        q.input["scene"]["materials"][0]["evidence"]["kind"] = json!(kind);
        assert_eq!(Engine::new().compute(&q)["ok"], false);
    }
    let mut q = room();
    q.input["scene"]["materials"][0]["evidence"]["reviewed"] = json!(false);
    ok(&q);
    q.options.require_reviewed = true;
    assert_eq!(Engine::new().compute(&q)["ok"], false);
    let mut q = room();
    q.input["scene"]["materials"][0]["spectrum"]["tl_db"] = json!([0., 0.]);
    assert_eq!(Engine::new().compute(&q)["ok"], false);
}
