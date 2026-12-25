use roomtone_acoustic::v2::*;
use serde_json::json;
#[test]
fn gain_search() {
    let mut q: Request = serde_json::from_str(include_str!("../examples/v2/13-tune.json")).unwrap();
    let e = Engine::new();
    let y = e.compute(&q);
    assert_eq!(y["ok"], true, "{y}");
    let r = &y["result"];
    assert_eq!(r["local_resolution_reached"], true);
    assert!(r["improvement"].as_f64().unwrap() > 0.);
    assert!(r["best"]["max_abs_db"].as_f64().unwrap() < 0.01);
    q.input["variables"][0]["max"] = json!(-2);
    assert_eq!(e.compute(&q)["ok"], false);
}
#[test]
fn weighted_test_partition() {
    let x: Request = serde_json::from_str(include_str!("../examples/v2/05-array.json")).unwrap();
    let mut q = Request::new(
        "compare_measurements",
        json!({"predicted_db":[80,83,71,73],"observed_db":[81,84,73,73],"standard_db":[1,1,1,1],"training":[true,true,false,false],"ids":["a","b","c","d"],"evidence":x.input["scene"]["sources"][0]["evidence"]}),
    );
    let y = Engine::new().compute(&q);
    assert_eq!(y["ok"], true, "{y}");
    assert_eq!(y["result"]["test_rmse_db"], 1.);
    q.input["ids"][3] = json!("a");
    assert_eq!(Engine::new().compute(&q)["ok"], false)
}
#[test]
fn fft_and_linear() {
    let mut x = vec![
        C::new(1., 0.),
        C::new(0., 2.),
        C::new(-1., -2.),
        C::new(0., 0.),
    ];
    let input = x.clone();
    signal::fft(&mut x, false).unwrap();
    signal::fft(&mut x, true).unwrap();
    for (a, b) in x.iter().zip(input) {
        assert!((*a - b).norm() < 1e-12)
    }
    let y = Engine::new().compute(&Request::new(
        "transform",
        json!({"kind":"convolve","signal":[1.,2.,3.],"kernel":[1.,-1.]}),
    ));
    assert_eq!(y["ok"], true, "{y}");
    for (a, b) in y["result"]
        .as_array()
        .unwrap()
        .iter()
        .zip([1., 1., 1., -3.])
    {
        assert!((a.as_f64().unwrap() - b).abs() < 1e-12)
    }
}
