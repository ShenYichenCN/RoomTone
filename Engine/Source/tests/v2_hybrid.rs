use roomtone_acoustic::v2::*;
use serde_json::json;
#[test]
fn no_duplicate() {
    let mut q: Request = serde_json::from_str(include_str!("../examples/v2/hybrid.json")).unwrap();
    let e = Engine::new();
    let a = e.compute(&q);
    assert_eq!(a["ok"], true, "{a}");
    let row = &a["result"]["bands"][0]["receivers"][0];
    assert!(row["combined_pa2"].as_f64().unwrap() > row["image_pa2"].as_f64().unwrap());
    q.input["transport"]["order"] = json!(1);
    q.input["transport"]["scene"]["materials"][0]["spectrum"]["scatter"] = json!([0, 0]);
    let b = e.compute(&q);
    assert_eq!(
        b["result"]["bands"][0]["receivers"][0]["mean_square_pa2"],
        0.0
    );
    q.input["transport"]["scene"]["sources"][0]["group"] = json!("g");
    assert_eq!(e.compute(&q)["ok"], false);
}
#[test]
fn visual() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/review_geometry.json")).unwrap();
    let e = Engine::new();
    assert_eq!(
        e.compute(&q)["result"]["annotations"][0]["eligible_for_review"],
        false
    );
    q.input["scene"]["materials"][0]["evidence"]["kind"] = json!("ai_candidate");
    assert_eq!(e.compute(&q)["ok"], false);
}
