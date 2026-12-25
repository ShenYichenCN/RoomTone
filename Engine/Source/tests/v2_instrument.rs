use roomtone_acoustic::v2::*;
use serde_json::{Value, json};
#[test]
fn weighted_levels() {
    let mut evidence: Value =
        serde_json::from_str(include_str!("../examples/v2/05-array.json")).unwrap();
    let mut meta = evidence["input"]["scene"]["sources"][0]["evidence"].take();
    meta["kind"] = json!("measured");
    meta["reviewed"] = json!(false);
    meta["reference"] =
        json!("numeric fixture only, fictitious instrument metadata for validator test");
    let x = (0..8000)
        .map(|i| [0., 0.25, 0., -0.25][i % 4])
        .collect::<Vec<_>>();
    let mut q = Request::new(
        "calibrate",
        json!({"samples_fs":x,"reference_hz":2000,"sample_rate_hz":8000,"reference_spl_db":94,"standard_uncertainty_db":0.2,"device_id":"fixture","evidence":meta}),
    );
    let e = Engine::new();
    let y = e.compute(&q);
    assert_eq!(y["ok"], true, "{y}");
    let cal = &y["result"]["calibration"];
    let meter = e.compute(&Request::new(
        "meter",
        json!({"samples_fs":x,"sample_rate_hz":8000,"window_ms":125,"calibration":cal}),
    ));
    assert_eq!(meter["ok"], true, "{meter}");
    assert!((meter["result"]["z"]["leq_db"].as_f64().unwrap() - 94.).abs() < 1e-9);
    assert!((meter["result"]["a"]["leq_db"].as_f64().unwrap() - 95.20).abs() < 0.1);
    assert!((meter["result"]["c"]["leq_db"].as_f64().unwrap() - 93.83).abs() < 0.1);
    q.input["samples_fs"][1] = json!(1.);
    assert_eq!(e.compute(&q)["ok"], false);
}
#[test]
fn contract_discovery() {
    let r = Engine::new().compute(&Request::new("catalog", json!({})));
    let a = r["result"]["builtins"].as_array().unwrap();
    let mut names = std::collections::BTreeSet::new();
    for k in a {
        let name = k["method"].as_str().unwrap();
        assert!(names.insert(name));
        assert!(include_str!("../src/v2/api.rs").contains(&format!("\"{name}\" =>")));
    }
    assert!(names.len() >= 28);
}
