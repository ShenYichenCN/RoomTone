use roomtone_acoustic::v2::*;
use serde_json::{Value, json};
use std::f64::consts::TAU;

fn run(q: &Request) -> Value {
    let y = Engine::new().compute(q);
    assert_eq!(y["ok"], true, "{}", y["error"]);
    y["result"].clone()
}
fn invalid(q: &Request, part: &str) {
    let y = Engine::new().compute(q);
    assert_eq!(y["ok"], false);
    assert!(
        y["error"]["message"].as_str().unwrap().contains(part),
        "{}",
        y["error"]
    );
}
fn real(x: &Value) -> f64 {
    x.as_f64().unwrap()
}
fn complex(x: &Value) -> C {
    serde_json::from_value(x.clone()).unwrap()
}
#[test]
fn matched_ports_and_passivity() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/18-ports.json")).unwrap();
    let h = |d: f64| C::from_polar(1., -TAU * 40. * d / 340.);
    let a = (h(0.73) + 0.5 * h(5.6 - 0.73)) / (h(0.) + 0.5 * h(5.6));
    for bem in [false, true] {
        q.input["bem"] = json!(bem);
        let r = run(&q);
        let row = &r["bands"][0];
        assert!((complex(&row["pressure_pa"][0]) - a).norm() < 0.015);
        let p = complex(&row["ports"][0]["outgoing_pa"]);
        assert!((real(&row["external_loss_w"]) - 0.75 * p.norm_sqr() / 408.).abs() < 1e-12);
        assert!(real(&row["relative_residual"]) < 1e-12);
    }
    q.input["wave"]["hz"] = json!([171]);
    invalid(&q, "cutoff");
    q.input["wave"]["hz"] = json!([40]);
    let p = q.input["links"][0].clone();
    q.input["links"] = json!([p, p, p]);
    invalid(&q, "active return");
    q.input["ports"] = json!(["box.east", "box.east"]);
    invalid(&q, "unique")
}
#[test]
fn reciprocal_crosslink() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/22-crosslink.json")).unwrap();
    for bem in [false, true] {
        q.input["bem"] = json!(bem);
        let x = run(&q);
        let b = &x["bands"][0];
        let p = &b["ports"];
        assert!(
            (complex(&p[0]["incoming_pa"])
                - complex(&b["return_matrix"][0][1]) * complex(&p[1]["outgoing_pa"]))
            .norm()
                < 1e-11
        );
        assert!((real(&p[0]["net_power_w"]) - real(&p[1]["net_power_w"])).abs() < 1e-11);
        assert!(
            (complex(&b["wave_scattering"][0][1]) - C::from_polar(1., -TAU * 40. * 2. / 340.))
                .norm()
                < 0.015
        );
        assert!(real(&b["external_loss_w"]) > 0.);
    }
}
#[test]
fn nested_resolution() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/19-convergence.json")).unwrap();
    for bem in [false, true] {
        q.input["bem"] = json!(bem);
        let y = run(&q);
        let diff = &y["rows"][0]["change_pa"];
        assert!(real(&diff[1]) < real(&diff[0]));
        let z = complex(&y["steps"][2]["bands"][0]["pressure_pa"][0]);
        assert!((z - C::from_polar(1., -TAU * 40. * 0.73 / 340.)).norm() < 0.003);
    }
    q.options.memory_mib = 8;
    q.input["wave"]["domain"]["divisions"] = json!([32, 20, 20]);
    invalid(&q, "budget");
}
#[test]
fn holdout_and_uncertainty() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/20-uncertainty.json")).unwrap();
    let y = run(&q);
    let row = &y["rows"][0];
    let a = real(&row["within_input_sd_db"]);
    let b = real(&row["between_models_sd_db"]);
    assert!((real(&row["prediction_sd_db"]) - a.hypot(b)).abs() < 1e-10);
    assert!(y["holdout"].is_null());
    assert!(real(&row["monte_carlo_mean_se_db"]) > 0.);
    assert_eq!(y, run(&q));
    q.input["holdout"] = json!({"training_groups":["room1"],"data":[{"receiver":"r1","hz":1000,"group":"room2","observed_db":real(&row["mean_z_db"])-1.5,"meter_sd_db":0.25}],"evidence":q.input["analysis"]["scene"]["materials"][0]["evidence"]});
    let check = run(&q);
    assert!((real(&check["holdout"]["rmse_db"]) - 1.5).abs() < 1e-10);
    assert!(
        (real(&check["rows"][0]["standardized_residual"]) - 1.5 / (a * a + b * b + 0.0625).sqrt())
            .abs()
            < 1e-10
    );
    q.input["holdout"]["training_groups"] = json!(["room2"]);
    invalid(&q, "training");
    q.input["holdout"] = Value::Null;
    q.input["refined"][1]["order"] = json!(1);
    invalid(&q, "refine");
}
fn audio() -> Request {
    serde_json::from_str(include_str!("../examples/v2/21-flythrough.json")).unwrap()
}
#[test]
fn split_matches_whole() {
    let mut q = audio();
    q.input["voices"][0]["samples"] = json!(
        (0..2048)
            .map(|i| (0.01 * i as f64).sin())
            .collect::<Vec<_>>()
    );
    q.input["voices"][0]["source"][1]["time_s"] = json!(0.035);
    let y = run(&q);
    assert!(real(&y["max_residual_m"]) < 1e-10);
    let mut output = vec![];
    for i in (0..2048).step_by(259) {
        q.input["frames"] = json!(259.min(2048 - i));
        q.input["first_frame"] = json!(i);
        output.extend(run(&q)["foa_wyzx"].as_array().unwrap().clone())
    }
    assert_eq!(output.len(), 2048);
    assert_eq!(json!(output), y["foa_wyzx"]);
    q.input["voices"][0]["samples"] = json!([1.5]);
    invalid(&q, "normalized");
    q.input["voices"][0]["source"][1]["time_s"] = json!(0.0001);
    invalid(&q, "Mach");
}
#[test]
fn image_and_direction() {
    let mut q = audio();
    let speed = real(&run(&q)["speed_m_s"]);
    q.input["environment"]["ignore_attenuation"] = json!(true);
    let l = speed / 48000. * 200.;
    let fixed = |x: f64| json!([{"time_s":0,"pos_m":[x,2.,1.]},{"time_s":1,"pos_m":[x,2.,1.]}]);
    q.input["voices"][0]["source"] = fixed(l);
    q.input["receiver"] = fixed(2. * l);
    q.input["reflection"] = json!([-0.5, 0., 0., 0., 0., 0.]);
    let r = run(&q);
    for i in 0..2048 {
        let y = &r["foa_wyzx"][i];
        let expected = match i {
            200 => 1. / l,
            600 => -0.5 / (3. * l),
            _ => 0.,
        };
        for j in 0..4 {
            assert!(
                (real(&y[j]) - if j < 2 { expected } else { 0. }).abs() < 1e-9,
                "{i} {y}"
            )
        }
    }
}
#[test]
fn moving_image_doppler() {
    let mut q = audio();
    let key = |t: f64, x: f64| json!({"time_s":t,"pos_m":[x,2,1]});
    q.input["voices"][0]["source"] = json!([key(-0.1, 1.), key(0.1, 3.)]);
    q.input["receiver"] = json!([key(-0.1, 4.1), key(0.1, 3.9)]);
    q.input["reflection"] = json!([0.7, 0., 0., 0., 0., 0.]);
    let r = run(&q);
    let c = real(&r["speed_m_s"]);
    // west image moves toward negative X, receiver also moves toward negative X.
    assert!((real(&r["doppler_ratio"][0]) - (c + 1.) / (c + 10.)).abs() < 1e-12);
    assert!((real(&r["doppler_ratio"][1]) - (c + 1.) / (c - 10.)).abs() < 1e-12);
    assert!((real(&r["first_delays_samples"][0]) - 48000. * 6. / (c + 10.)).abs() < 1e-10);
}

#[test]
fn same_point_reflection_only() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/17-ensemble.json")).unwrap();
    let mut s = q.input["scene"].clone();
    s["room"]["size_m"] = json!([4, 4, 4]);
    s["sources"][0]["pos_m"] = json!([2, 2, 2]);
    s["receivers"][0]["pos_m"] = json!([2, 2, 2]);
    s["environment"]["ignore_attenuation"] = json!(true);
    for k in ["alpha", "scatter"] {
        s["materials"][0]["spectrum"][k] = json!([0., 0.]);
    }
    q.method = "solve".into();
    q.input = json!({"scene":s});
    invalid(&q, "coincident");
    q.method = "self_echo".into();
    q.input["order"] = json!(1);
    let y = run(&q);
    let row = &y["rows"][0];
    assert_eq!(row["reflections"], 6);
    assert!((real(&row["magnitude_per_m"][0]) - 1.5).abs() < 1e-10);
    q.input["order"] = json!(0);
    invalid(&q, "order");
}

#[test]
fn regular_parallel_identity() {
    let mut q: Request =
        serde_json::from_str(include_str!("../examples/v2/web-field.json")).unwrap();
    q.input["grid"] = json!([13, 12, 9]);
    q.input["min_m"] = json!([0., 0.2, 0.3]);
    q.input["max_m"] = json!([6., 5., 3.]);
    q.options.workers = 1;
    let x = run(&q);
    q.options.workers = 6;
    assert_eq!(x, run(&q));
    assert_eq!(x["masked"], 108);
}
