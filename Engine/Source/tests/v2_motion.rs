use roomtone_acoustic::v2::*;
use serde_json::json;
#[test]
fn motion() {
    let mut x: Request =
        serde_json::from_str(include_str!("../examples/v2/05-array.json")).unwrap();
    x.input["settings"] = json!({"order":0,"method":"geometric"});
    let s = &mut x.input["scene"];
    s["sources"].as_array_mut().unwrap().truncate(1);
    s["sources"][0]["pos_m"] = json!([3, 2, 1]);
    s["receivers"][0]["pos_m"] = json!([3, 3, 1]);
    s["hz"] = json!([1000]);
    let a = json!({"time_s":0,"sources":s["sources"],"receivers":s["receivers"]});
    let mut b = a.clone();
    b["time_s"] = json!(1);
    b["sources"][0]["pos_m"] = json!([3, 1, 1]);
    let mut q = Request::new(
        "motion",
        json!({"model":x.input,"frames":[a,b],"hrtf":{"reference":"analytic gain test","hz":[1000],"max_angle_deg":1,"directions":[{"front_left_up":[1,0,0],"ears":[[[1,0],[0,2]]]}]}}),
    );
    let e = Engine::new();
    let y = e.compute(&q);
    assert_eq!(y["ok"], true, "{y}");
    let z = |v: &serde_json::Value| serde_json::from_value::<C>(v.clone()).unwrap();
    let f = &y["result"]["frames"];
    let a = &f[0]["channels"][0];
    let w = z(&a["foa_wyzx_per_m"][0][0]);
    assert_eq!(
        w,
        z(&e.compute(&x)["result"]["receivers"][0]["bands"][0]["channels"][0]["transfer_per_m"])
    );
    assert_eq!(w, z(&a["lr_per_m"][0][0]));
    assert_eq!(w * C::new(0., 2.), z(&a["lr_per_m"][0][1]));
    assert!((z(&f[1]["channels"][0]["lr_per_m"][0][0]).norm() / w.norm() - 0.5).abs() < 0.001);
    q.input["hrtf"]["directions"][0]["front_left_up"] = json!([0, 1, 0]);
    assert_eq!(e.compute(&q)["ok"], false);
}
#[test]
fn cache() {
    let mut x: Request =
        serde_json::from_str(include_str!("../examples/v2/05-array.json")).unwrap();
    let e = Engine::new();
    let check = |x: &Request, n: usize| {
        let a = e.compute(x);
        assert_eq!(a["ok"], true, "{a}");
        assert_eq!(a["audit"]["run"]["path_cache_hits"], n);
        assert_eq!(a["result"], Engine::new().compute(x)["result"]);
    };
    check(&x, 0);
    check(&x, 2);
    x.input["scene"]["sources"][0]["gain_db"] = json!(3);
    check(&x, 2);
    x.input["scene"]["sources"][0]["pos_m"] = json!([1, 1, 1]);
    check(&x, 1);
    x.input["scene"]["materials"][0]["spectrum"]["alpha"] = json!([0.4, 0.4]);
    check(&x, 0);
}
