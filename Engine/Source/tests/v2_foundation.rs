use roomtone_acoustic::v2::*;
use serde_json::{Value, json};
fn compute(method: &str, input: Value) -> Value {
    Engine::new().compute(&Request::new(method, input))
}
#[test]
fn audit_and_air() {
    let request = json!({"environment":{"temperature_c":20.,"humidity_pct":70.,"pressure_kpa":101.325},"hz":[125.,1000.,4000.]});
    let a = compute("environment", request.clone());
    let b = compute("environment", request);
    assert_eq!(a["ok"], true, "{a}");
    assert_eq!(a["result"], b["result"]);
    assert_eq!(a["audit"]["result_sha256"], b["audit"]["result_sha256"]);
    let air = &a["result"]["air"];
    assert!((air["speed_m_s"].as_f64().unwrap() - 344.).abs() < 1.);
    assert!((air["density_kg_m3"].as_f64().unwrap() - 1.2).abs() < 0.01);
    assert!((a["result"]["air_db_m"][1].as_f64().unwrap() * 1000. - 5.).abs() < 0.1);
    let d = compute("environment", json!({"environment":{},"hz":[50.]}));
    assert_eq!(
        d["audit"]["run"]["quality"]["warnings"]
            .as_array()
            .unwrap()
            .len(),
        3
    );
    assert_eq!(
        compute(
            "environment",
            json!({"environment":{"pressure_kpa":-1},"hz":[1.]})
        )["ok"],
        false
    );
}
#[test]
fn passive_layers() {
    let mut q = json!({"speed_m_s":343.,"density_kg_m3":1.21,"angles_deg":[0.,45.],"hz":[125.,1000.,4000.],"assembly":{"layers":[{"kind":"air","depth_m":0.1}],"backing":"open","scatter":0.}});
    let r = compute("assembly", q.clone());
    for row in r["result"]["rows"].as_array().unwrap() {
        let t = &row["response"]["transmission"];
        assert!((t[0].as_f64().unwrap().hypot(t[1].as_f64().unwrap()) - 1.).abs() < 1e-12);
        assert!(row["response"]["alpha"].as_f64().unwrap() < 1e-12);
    }
    q["assembly"]["backing"] = json!("rigid");
    q["assembly"]["layers"] = json!([{"kind":"porous","depth_m":0.025,"flow_pa_s_m2":12000.}]);
    let p = compute("assembly", q.clone());
    assert!(
        (p["result"]["rows"][0]["response"]["alpha"]
            .as_f64()
            .unwrap()
            - 0.0024238249751271645)
            .abs()
            < 1e-12
    );
    q["hz"] = json!([10.]);
    assert_eq!(compute("assembly", q)["ok"], false);
}
#[test]
fn envelope_rejects_wrong_schema_or_cancel() {
    let e = Engine::new();
    let q = Request::new("environment", json!({"environment":{},"hz":[50.]}));
    let ctl = Control::default();
    ctl.cancel.store(true, std::sync::atomic::Ordering::Relaxed);
    assert_eq!(e.run(&q, &ctl)["error"]["code"], "cancelled");
    assert_eq!(
        e.json(
            br#"{"schema":"roomtone.compute/1.0","input":{},"method":"validate"}"#,
            &Control::default()
        )["ok"],
        false
    );
    assert_eq!(
        e.json(
            br#"{"schema":"roomtone.compute/2.0","input":{},"method":"validate","typo":0}"#,
            &Control::default()
        )["ok"],
        false
    );
}

#[test]
fn queue_recovers_and_preserves_failure() {
    let s = Scheduler::default();
    for valid in [false, true] {
        let q = Request::new(
            "environment",
            json!({"environment":{},"hz":[if valid {1000.}else{0.}]}),
        );
        let j = s.submit(q).unwrap()["id"].as_u64().unwrap();
        for _ in 0..1000 {
            if s.result(j).is_ok() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
        let r: Value = serde_json::from_slice(&s.result(j).unwrap()).unwrap();
        assert_eq!(r["ok"], valid);
        assert_eq!(
            s.status(j, false).unwrap()["state"],
            if valid { "done" } else { "failed" }
        );
    }
}
