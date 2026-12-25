use roomtone_acoustic::v2::*;
use serde_json::json;
#[test]
fn coupled_duct() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/15-coupled.json")).unwrap();
    let k = std::f64::consts::TAU * 40. / 340.;
    let h = |d: f64| C::from_polar(1., -k * d);
    let expected = (h(0.73) + 0.5 * h(5.6 - 0.73)) / (h(0.) + 0.5 * h(5.6));
    for bem in [false, true] {
        q.input["bem"] = json!(bem);
        let rec = Engine::new().compute(&q);
        assert_eq!(rec["ok"], true, "{rec}");
        let row = &rec["result"]["bands"][0];
        let z: C = serde_json::from_value(row["pressure_pa"][0].clone()).unwrap();
        println!("coupled bem={bem} error={} Pa {row}", (z - expected).norm());
        assert!((z - expected).norm() < 0.015);
        assert!(row["loop_residual_pa"].as_f64().unwrap() < 1e-12);
        assert!(row["net_power_w"].as_f64().unwrap() > 0.);
    }
    q.input["reflection"] = json!([[1.01, 0.]]);
    assert_eq!(Engine::new().compute(&q)["ok"], false);
}
#[test]
fn travel() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/16-travel.json")).unwrap();
    let e = Engine::new();
    let a = e.compute(&q);
    assert_eq!(a["ok"], true, "{}", a["error"]);
    let v = a["result"]["air"]["speed_m_s"].as_f64().unwrap();
    for (i, row) in a["result"]["frames"].as_array().unwrap().iter().enumerate() {
        let t = 0.5 + i as f64 / 48000.;
        assert!(
            (row["emission_s"].as_f64().unwrap() - ((v + 1.) * t - 100.) / (v - 10.)).abs() < 1e-11
        );
        assert!((row["observed_hz"].as_f64().unwrap() - 1000. * (v + 1.) / (v - 10.)).abs() < 1e-8);
    }
    q.input["start_s"] = json!(0.01);
    assert_eq!(e.compute(&q)["ok"], false);
}
#[test]
fn ensemble() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/17-ensemble.json")).unwrap();
    let e = Engine::new();
    let r = e.compute(&q);
    assert_eq!(r["ok"], true, "{}", r["error"]);
    assert_eq!(r["result"], e.compute(&q)["result"]);
    q.input["models"].as_array_mut().unwrap().truncate(1);
    q.input["models"][0]["weight"] = json!(1);
    q.input["scene"]["sources"][0]["spectrum_db"] = json!([0.]);
    q.input["correlation"] = json!([[1, 1], [1, 1]]);
    q.input["factors"][1]["path"] = json!("/sources/0/phase_deg");
    q.input["samples"] = json!(2048);
    let a = e.compute(&q);
    assert_eq!(a["ok"], true, "{}", a["error"]);
    let row = &a["result"]["rows"][0];
    println!("ensemble {row}");
    assert!((row["prediction_sd_db"].as_f64().unwrap() - 0.5).abs() < 0.04);
    q.input["correlation"] = json!([[1, 1.1], [1.1, 1]]);
    assert_eq!(e.compute(&q)["ok"], false)
}

#[test]
fn fractional_block() {
    let mut line = delay::Line::new(16).unwrap();
    let x = (0..4096).map(|i| i as f64).collect::<Vec<_>>();
    let d = x.iter().map(|v| 3.25 + v / 1024.).collect::<Vec<_>>();
    let mut y = vec![0.; x.len()];
    for ((i, j), out) in x.chunks(61).zip(d.chunks(61)).zip(y.chunks_mut(61)) {
        line.render(i, j, &[1.; 61][..i.len()], out).unwrap()
    }
    for i in 12..x.len() {
        assert!((y[i] - (x[i] - d[i])).abs() < 1e-9)
    }
}
