use roomtone_acoustic::v2::*;
use serde_json::{Value, json};
fn scene() -> Value {
    let mut s: Value =
        serde_json::from_str(include_str!("../examples/v2/01-validate.json")).unwrap();
    let mut s = s["input"]["scene"].take();
    s["environment"]["ignore_attenuation"] = json!(true);
    s["hz"] = json!([1000]);
    s
}
fn solve(method: &str, v: Value) -> Value {
    let mut r = Engine::new().compute(&Request::new(method, v));
    assert_eq!(r["ok"], true, "{r}");
    r["result"].take()
}
#[test]
fn sabine_eyring_and_ms() {
    let q = solve("statistics", json!({"scene":scene()}));
    let b = &q["bands"][0];
    let area = 2. * (42. + 3.5 * 13.);
    let k = 24. * 10f64.ln() * 147. / (q["air"]["speed_m_s"].as_f64().unwrap() * area);
    for (key, refval) in [
        ("sabine_s", k / 0.2),
        ("eyring_s", k / -0.8f64.ln()),
        ("millington_sette_s", k / -0.8f64.ln()),
    ] {
        assert!((b[key].as_f64().unwrap() - refval).abs() < 1e-12)
    }
    let mut s = scene();
    s["materials"][0]["spectrum"]["alpha"] = json!([0., 0.]);
    let q = solve("statistics", json!({"scene":s}));
    assert_eq!(q["bands"][0]["eyring_s"], Value::Null);
}
#[test]
fn conservative_exchange() {
    let q = solve(
        "zones",
        json!({"environment":{"ignore_attenuation":true},"hz":[1000],"times_s":[0.,0.2,2.,20.],
 "zones":[{"id":"a","volume_m3":100,"loss_area_m2":[0],"initial_j":[1],"source_w":[0]},
 {"id":"b","volume_m3":200,"loss_area_m2":[0],"initial_j":[0],"source_w":[0]}],
 "links":[{"a":"a","b":"b","area_m2":2.,"transmission":[0.5]}]}),
    );
    let c = q["air"]["speed_m_s"].as_f64().unwrap();
    for r in q["bands"][0]["frames"].as_array().unwrap() {
        let t = r["time_s"].as_f64().unwrap();
        let a = 1. / 3. + 2. / 3. * (-1.5 * c * t / 400.).exp();
        assert!(
            (r["energy_j"][0].as_f64().unwrap() - a).abs() < 1e-12,
            "{r}"
        );
        assert!((r["total_j"].as_f64().unwrap() - 1.).abs() < 1e-12)
    }
}
#[test]
fn rays_budget_and_replay() {
    for sampling in ["fibonacci", "monte_carlo"] {
        let mut s = scene();
        s["sources"][0]["drive"] = json!({"kind":"acoustic_w","watts":2.0});
        let q = json!({"scene":s,"sampling":sampling,"rays":4096,"order":8,"radius_m":0.35,"duration_s":1.,"bin_s":0.002});
        let a = solve("rays", q.clone());
        let b = solve("rays", q);
        assert_eq!(a, b);
        let l = &a["bands"][0]["power_ledger"];
        assert!((l["launched_w"].as_f64().unwrap() - 2.).abs() < 1e-10);
        assert!((l["order_limited_w"].as_f64().unwrap() - 2. * 0.8f64.powi(8)).abs() < 1e-10);
        assert!(a["bands"][0]["relative_balance_residual"].as_f64().unwrap() < 1e-11);
        assert!(l["diffuse_events"].as_u64().unwrap() > 0);
    }
}
#[test]
fn rays_converge_to_free_field_receiver_average() {
    let mut s = scene();
    s["room"] = json!({"size_m":[7,6,3.5],"open":true});
    s["sources"][0]["pos_m"] = json!([1., 1., 1.]);
    s["receivers"][0]["pos_m"] = json!([4., 1., 1.]);
    let q = json!({"scene":s,"sampling":"fibonacci","rays":131072,"order":0,"radius_m":0.4,"duration_s":0.03,"bin_s":0.001});
    let a = solve("rays", q);
    let level = a["bands"][0]["receivers"][0]["spl_z_db"].as_f64().unwrap();
    assert!((level - (80. - 20. * 3f64.log10())).abs() < 0.08, "{level}");
}
