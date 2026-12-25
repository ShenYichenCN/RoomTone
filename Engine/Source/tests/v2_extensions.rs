use roomtone_acoustic::v2::*;
use serde_json::json;
#[test]
fn fir_wrap() {
    let mut f = spatial::Fir::prepare(vec![1., 2., 3.]).unwrap();
    for i in 0..1000000 {
        assert_eq!(
            f.tick(if i % 5 == 0 { 1. } else { 0. }),
            [1., 2., 3., 0., 0.][i % 5]
        );
    }
}
#[test]
fn extension_contract() {
    let mut e = Engine::new();
    let d = plugin::Descriptor {
        name: "ext_power".into(),
        version: "1".into(),
        conditions: "same as Model".into(),
        accuracy: "model dependent".into(),
        validation: "test".into(),
        hz: [100., 8000.],
        work: 1,
        bytes: 65536,
    };
    e.plugins
        .register(d.clone(), |s, c| {
            let m = solver::Model::new(s, Default::default(), c)?;
            let mut y = vec![];
            for r in &s.receivers {
                y.extend(m.at(r, c)?.bands.iter().map(|x| x.mean_square_pa2))
            }
            Ok(y)
        })
        .unwrap();
    assert!(e.plugins.register(d.clone(), |_, _| Ok(vec![])).is_err());
    e.plugins
        .register(
            plugin::Descriptor {
                name: "ext_bad".into(),
                ..d
            },
            |_, _| Ok(vec![-1.; 6]),
        )
        .unwrap();
    let x: Request = serde_json::from_str(include_str!("../examples/v2/05-array.json")).unwrap();
    let mut q = Request::new("ext_power", x.input["scene"].clone());
    let a = e.compute(&q);
    assert_eq!(a["ok"], json!(true), "{a}");
    assert_eq!(
        a["result"]["mean_square_pa2"][0],
        e.compute(&x)["result"]["receivers"][0]["bands"][0]["mean_square_pa2"]
    );
    q.method = "ext_bad".into();
    assert_eq!(e.compute(&q)["ok"], false);
}
