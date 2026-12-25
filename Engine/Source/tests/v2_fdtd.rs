use roomtone_acoustic::v2::*;
use serde_json::{Value, json};
fn mode(n: usize) -> Request {
    let h = 4. / n as f64;
    Request::new(
        "fdtd",
        json!({"cells":[n,n/2,n/2],"step_m":h,"speed_m_s":343.,"density_kg_m3":1.21,"dt_s":h*0.5/343.,
 "steps":3*n,"excitation":{"kind":"mode","index":[1,0,0],"initial_pa":1.},"probes":[[0,0,0],[n-1,0,0]],"max_hz":50.}),
    )
}
fn output(q: &Request) -> Value {
    let mut o = Engine::new().compute(q);
    assert_eq!(o["ok"], true, "{o}");
    o["result"].take()
}
#[test]
fn second_order_convergence_and_cfl() {
    let mut prev = 1.;
    let mut q = mode(16);
    for n in [12, 24, 48] {
        let q = mode(n);
        let r = output(&q);
        let p = r["samples_pa_time_major"].as_array().unwrap();
        let err = p[p.len() - 2].as_f64().unwrap().abs();
        println!("N={n}, axial error={err}");
        assert!(err < prev / 3.8);
        prev = err;
    }
    q.input["dt_s"] = json!(0.03);
    assert_eq!(Engine::new().compute(&q)["ok"], false);
}
fn obstacle() -> Request {
    let mut q = mode(24);
    q.input["excitation"] =
        json!({"kind":"flow","cell":[2,4,5],"derivative_m3_s2":[1.,-0.25,-0.75]});
    q.input["obstacles"] = json!([{"offset":[6,0,0],"extent":[2,10,9]}]);
    q.input["normalized_admittance"] = json!([0.2, 0.1, 0.3, 0.5, 0., 0.]);
    q.input["final_volume"] = json!(true);
    q
}
#[test]
fn scalar_simd_exact() {
    let mut q = obstacle();
    let a = output(&q);
    q.input["scalar_reference"] = json!(true);
    let b = output(&q);
    assert_eq!(a["volume_pa"], b["volume_pa"]);
    assert_eq!(a["samples_pa_time_major"], b["samples_pa_time_major"]);
    assert!(a["peak_final_pa"].as_f64().unwrap() > 1e-8);
}
#[test]
fn rigid_dc_stays_constant() {
    let mut q = mode(12);
    q.input["excitation"]["index"] = json!([0, 0, 0]);
    let a = output(&q);
    assert!(
        a["samples_pa_time_major"]
            .as_array()
            .unwrap()
            .iter()
            .all(|v| v == &json!(1.))
    );
}
#[test]
#[ignore = "requires an OpenCL FP64 GPU; run explicitly in hardware verification"]
fn fp64_hardware() {
    for mut q in [mode(32), obstacle()] {
        let cpu = output(&q);
        q.options.backend = Backend::Gpu;
        q.options.allow_fallback = false;
        let gpu = output(&q);
        assert!(gpu["device"].as_str().unwrap().contains("opencl-fp64"));
        for key in ["samples_pa_time_major", "volume_pa"] {
            if cpu[key].is_null() {
                continue;
            }
            let a = cpu[key].as_array().unwrap();
            let b = gpu[key].as_array().unwrap();
            assert_eq!(a.len(), b.len());
            let mut max = 0f64;
            for (x, y) in a.iter().zip(b) {
                assert_eq!(x.is_null(), y.is_null());
                if let Some(v) = x.as_f64() {
                    max = max.max((v - y.as_f64().unwrap()).abs());
                }
            }
            println!("{} {key} {} cells max abs {max}", gpu["device"], a.len());
            assert!(max < 1e-10);
        }
    }
}
