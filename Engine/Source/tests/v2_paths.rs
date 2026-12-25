use roomtone_acoustic::v2::*;
use serde_json::{Value, json};
fn request() -> Request {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/01-validate.json")).unwrap();
    q.method = "solve".into();
    q.input["settings"] = json!({"method":"geometric","order":0,"paths":true});
    q.input["scene"]["environment"]["ignore_attenuation"] = json!(true);
    q.input["scene"]["hz"] = json!([1000.]);
    q
}
fn output(q: &Request) -> Value {
    let mut v = Engine::new().compute(q);
    assert_eq!(v["ok"], true, "{v}");
    v["result"]["receivers"][0].take()
}
fn close(a: f64, b: f64, tol: f64) {
    assert!((a - b).abs() < tol, "{a} expected {b} tolerance {tol}")
}
fn db(r: &Value) -> f64 {
    r["bands"][0]["spl_z_db"].as_f64().unwrap()
}
#[test]
fn free_field_delay_power_and_cross_spectrum() {
    let mut q = request();
    q.input["scene"]["sources"][0]["pos_m"] = json!([1, 1, 1]);
    q.input["scene"]["receivers"][0]["pos_m"] = json!([3, 1, 1]);
    let first = output(&q);
    let expected = 80. - 20. * 2f64.log10();
    close(db(&first), expected, 1e-10);
    q.input["scene"]["sources"][0]["group"] = json!("array");
    let mut second = q.input["scene"]["sources"][0].clone();
    second["id"] = json!("s2");
    q.input["scene"]["sources"]
        .as_array_mut()
        .unwrap()
        .push(second);
    close(db(&output(&q)), 80., 1e-10);
    q.input["scene"]["sources"][1]["delay_s"] = json!(0.0005);
    assert!(output(&q)["bands"][0]["mean_square_pa2"].as_f64().unwrap() < 1e-26);
    q.input["scene"]["sources"][1]["group"] = json!("other");
    close(db(&output(&q)), expected + 10. * 2f64.log10(), 1e-10);
    q.input["scene"]["sources"][1]["group"] = json!("array");
    for s in q.input["scene"]["sources"].as_array_mut().unwrap() {
        s["shared_fraction"] = json!(0.5);
    }
    close(db(&output(&q)), expected, 1e-9)
}
#[test]
fn box_enumerators_and_beam_equivalence() {
    let mut q = request();
    q.input["settings"]["order"] = json!(4);
    let mut count = None;
    let mut values = vec![];
    for name in ["auto", "images", "beam"] {
        q.input["settings"]["search"] = json!(name);
        let res = output(&q);
        let p = &res["geometry_by_source"][0];
        assert_eq!(p["paths"].as_array().unwrap().len(), 129);
        if name == "images" {
            count = p["candidates"].as_u64()
        }
        if name == "beam" {
            assert!(p["beam_culled"].as_u64().unwrap() > 0);
            assert!(p["candidates"].as_u64() < count)
        }
        values.push(db(&res));
    }
    for x in values.iter() {
        close(*x, values[0], 1e-9)
    }
}
#[test]
fn nonrectangular_beam_matches_exhaustive() {
    let mut q = request();
    let hull: Value =
        serde_json::from_str(include_str!("../examples/v2/04-validate-hull.json")).unwrap();
    q.input["scene"] = hull["input"]["scene"].clone();
    q.input["settings"].clone_from(&json!({"order":3,"search":"images","paths":true}));
    let a = output(&q);
    q.input["settings"]["search"] = json!("beam");
    let b = output(&q);
    assert_eq!(
        a["geometry_by_source"][0]["paths"],
        b["geometry_by_source"][0]["paths"]
    );
    for (x, y) in a["bands"]
        .as_array()
        .unwrap()
        .iter()
        .zip(b["bands"].as_array().unwrap())
    {
        assert_eq!(x["channels"], y["channels"])
    }
}
#[test]
fn screen_transmission_and_shadow() {
    let mut q = request();
    let base = db(&output(&q));
    q.input["scene"]["room"]["partitions"] = json!([{"id":"wall","material":"surface","vertices_m":[[3,1,0.1],[3,4,0.1],[3,4,2.1],[3,1,2.1]]}]);
    assert!(output(&q)["bands"][0]["spl_z_db"].is_null());
    q.input["settings"]["diffraction"] = json!(true);
    let v = output(&q);
    assert!(db(&v) < base - 6.);
    let d = paths::fresnel_shadow(0.);
    close(d.re, 0.5, 1e-14);
    close(d.im, 0., 1e-14);
    q.input["scene"]["materials"][0]["spectrum"]["tl_db"] = json!([12., 12.]);
    close(db(&output(&q)), base - 12., 1e-10)
}
#[test]
fn modal_owner_and_pole() {
    let mut q = request();
    q.input["scene"]["materials"][0]["spectrum"] =
        json!({"hz":[1,24000],"alpha":[0,0],"scatter":[0,0]});
    q.input["scene"]["hz"] = json!([20, 1000]);
    q.input["settings"] = json!({"method":"auto","order":2,"compare":true});
    let v = output(&q);
    assert_eq!(v["bands"][0]["channels"][0]["owner"], "modal");
    assert_eq!(v["bands"][1]["channels"][0]["owner"], "geometric");
    let mut m = q.clone();
    m.method = "modes".into();
    m.input.as_object_mut().unwrap().remove("settings");
    m.input["max_hz"] = json!(100.);
    let l = Engine::new().compute(&m);
    let pole = l["result"]["modes"][0]["hz"].as_f64().unwrap();
    close(
        pole,
        l["result"]["air"]["speed_m_s"].as_f64().unwrap() / 14.,
        1e-12,
    );
    q.input["scene"]["hz"] = json!([pole]);
    q.input["settings"]["method"] = json!("modal");
    let r = Engine::new().compute(&q);
    assert_eq!(r["error"]["code"], "nonconvergence", "{r}");
    q.input["settings"]["method"] = json!("auto");
    assert_eq!(output(&q)["bands"][0]["channels"][0]["owner"], "geometric");
}
#[test]
fn microphone_does_not_change_physical_pressure() {
    let mut q = request();
    let base = db(&output(&q));
    let mut p = json!({"id":"mic","hz":[1.,24000.],"response_db":[6.,6.],"phase_deg":[0.,0.],"pattern":{"kind":"omni"},"sensitivity_v_pa":0.02});
    p["evidence"] = q.input["scene"]["sources"][0]["evidence"].clone();
    q.input["scene"]["devices"] = json!([p]);
    q.input["scene"]["receivers"][0]["profile"] = json!("mic");
    q.input["scene"]["receivers"][0]["dsp"] = json!([{"kind":"peak","hz":1000,"db":-6.,"q":1.}]);
    let v = output(&q);
    close(db(&v), base, 1e-10);
    close(
        v["bands"][0]["voltage_rms"].as_f64().unwrap(),
        2e-5 * 10f64.powf(base / 20.) * 0.02,
        1e-12,
    )
}
