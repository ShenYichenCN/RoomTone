use roomtone_acoustic::v2::*;
use serde_json::{Value, json};
fn run(method: &str, x: Value) -> Value {
    let a = Engine::new().compute(&Request::new(method, x));
    assert_eq!(a["ok"], true, "{}", a["error"]);
    a["result"].clone()
}
fn close(a: &Value, b: f64, t: f64) {
    assert!((a.as_f64().unwrap() - b).abs() < t, "{a}, {b}")
}
#[test]
fn known_decay() {
    let samples = (0..16000)
        .map(|i| 10f64.powf(-3. * i as f64 / 4000.))
        .collect::<Vec<_>>();
    let x = run(
        "ir_metrics",
        json!({"samples":samples,"sample_rate_hz":8000,"onset_frame":0,"noise_rms":0.}),
    );
    for k in ["t20_s", "t30_s", "rt60_s", "edt_s"] {
        close(&x["broadband"][k], 0.5, 0.0001)
    }
    let y = run(
        "ir_metrics",
        json!({"samples":[1.,0.,0.,0.],"sample_rate_hz":8000,"onset_frame":0}),
    );
    assert!(y["broadband"]["t30_s"].is_null());
    assert!(y["broadband"]["c50_db"].is_null());
}
#[test]
fn two_arrivals() {
    let mut x = vec![0.; 8000];
    x[0] = 1.;
    x[640] = 0.5;
    let y = run(
        "ir_metrics",
        json!({"samples":x,"sample_rate_hz":8000,"onset_frame":0,"noise_rms":0.}),
    );
    let b = &y["broadband"];
    close(&b["d50"], 0.8, 1e-10);
    close(&b["ts_s"], 0.016, 1e-9);
    close(&b["c50_db"], 10. * 4f64.log10(), 1e-8);
    close(&b["c80_db"], 10. * 4f64.log10(), 1e-8);
}
#[test]
fn silence_and_relative_meter() {
    let x = run(
        "meter",
        json!({"samples_fs":[0.,0.,0.,0.],"sample_rate_hz":8000,"window_ms":25.}),
    );
    assert!(x["z"]["leq_db"].is_null());
    let y = run(
        "meter",
        json!({"samples_fs":[0.5,-0.5,0.5,-0.5],"sample_rate_hz":8000,"window_ms":25.}),
    );
    close(&y["z"]["leq_db"], 20. * 0.5f64.log10(), 1e-10);
    assert!(y["unit"].as_str().unwrap().contains("dBFS"));
}
#[test]
fn independent_error_gate() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/10-sensitivity.json")).unwrap();
    let e = Engine::new();
    close(&e.compute(&q)["result"]["input_standard_db"][0], 0.25, 1e-9);
    let v = q.input["independent"][0].clone();
    q.input["independent"].as_array_mut().unwrap().push(v);
    assert_eq!(e.compute(&q)["ok"], false)
}
#[test]
fn ray_clarity_guard() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/12-clarity.json")).unwrap();
    q.input["clarity"]["config"]["order"] = json!(2);
    q.input["clarity"]["config"]["rays"] = json!(128);
    let y = Engine::new().compute(&q);
    assert_eq!(y["ok"], false);
    assert_eq!(y["error"]["code"], "nonconvergence", "{y}")
}
