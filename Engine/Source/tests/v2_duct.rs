use roomtone_acoustic::v2::*;
use serde_json::json;
#[test]
fn matched_duct() {
    for method in ["fem", "bem"] {
        let mut prior = 1.;
        for n in [2, 4, 6] {
            let q = Request::new(
                method,
                json!({"domain":{"kind":"box","size_m":[2,1,1],"divisions":[2*n,n,n]},"speed_m_s":340,"density_kg_m3":1.2,"hz":[40],"boundaries":{"box.west":{"pressure_pa":[[1,0]]},"box.east":{"impedance_pa_s_m":[[408,0]]}},"probes_m":[[0.73,0.5,0.5]]}),
            );
            let r = Engine::new().compute(&q);
            assert_eq!(r["ok"], true, "{r}");
            let z: C =
                serde_json::from_value(r["result"]["bands"][0]["pressure_pa"][0].clone()).unwrap();
            let err = (z - C::from_polar(1., -std::f64::consts::TAU * 40. * 0.73 / 340.)).norm();
            println!("{method} {n} {z} {err}");
            assert!(err < prior);
            prior = err;
        }
        assert!(prior < 0.03);
    }
}
