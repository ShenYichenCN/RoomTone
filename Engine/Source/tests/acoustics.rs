use roomtone_acoustic::{model::Scene, *};
fn case() -> Scene {
    serde_json::from_str(include_str!("../examples/screen.json")).unwrap()
}
fn calc(s: Scene) -> Output {
    solve(s, &Control::default()).unwrap()
}
#[test]
fn screen_12_db() {
    let mut s = case();
    let a = calc(s.clone());
    assert_eq!(a.pairs[0].direct.hits, 1);
    assert!((a.pairs[0].direct.pressure[1] - 0.0627971607877395).abs() < 1e-14);
    s.screens.clear();
    assert_eq!(calc(s).pairs[0].direct.pressure, [0.25; 3]);
}
#[test]
fn material_order() {
    let mut s = case();
    let a = calc(s.clone());
    s.materials[0].scatter = 1.;
    let b = calc(s);
    assert_eq!(a.receivers[0].direct, b.receivers[0].direct);
    assert_eq!(b.receivers[0].early, [0.; 3]);
    assert!(a.receivers[0].early[1] > 0.);
    assert_eq!(a.pairs[0].early.len(), 6);
}
#[test]
fn boundaries() {
    let mut s = case();
    s.sources[0].pos[1] = 6.;
    s.receivers[0].pos[1] = 6.;
    assert_eq!(calc(s.clone()).pairs[0].direct.hits, 0);
    s.sources[0].pos[1] -= 1e-6;
    assert_eq!(calc(s.clone()).pairs[0].direct.hits, 1);
    s.sources[0].pos[0] = 0.1;
    assert!(s.validate().is_err());
}
#[test]
fn masks_and_threads() {
    let mut s = case();
    let a = calc(s.clone());
    s.threads = 1;
    let b = calc(s);
    assert!(a.grid.iter().any(Option::is_none));
    assert_eq!(
        serde_json::to_vec(&a.grid).unwrap(),
        serde_json::to_vec(&b.grid).unwrap()
    );
}
#[test]
fn screen_endpoints_on_solid_are_rejected() {
    let mut s = case();
    s.screens[0].yaw = 90.;
    assert!(s.validate().unwrap_err().contains("位于隔断"));
}
#[test]
fn reject() {
    for i in 0..10 {
        let mut s = case();
        match i {
            0 => s.algorithms.push("direct@1".into()),
            1 => s.room.size[2] = 30.,
            2 => s.screens[0].pos[0] = 8.,
            3 => s.materials[0].alpha[0] = 1.1,
            4 => s.sources[0].pos = s.screens[0].pos,
            5 => s.receivers[0].id = "S1".into(),
            6 => s.algorithms.push("fdn@1".into()),
            7 => s.room.temperature_c = f64::NAN,
            8 => s.grid.as_mut().unwrap().n = 300,
            _ => s.room.walls[1] = "unknown".into(),
        }
        assert!(s.validate().is_err(), "{i}");
    }
}
#[test]
fn stop() {
    let c = Control::default();
    c.cancel.store(true, std::sync::atomic::Ordering::Relaxed);
    assert_eq!(solve(case(), &c).unwrap_err(), "cancelled");
}
#[test]
fn baseline277() {
    let raw: Vec<[f64; 10]> =
        serde_json::from_str(include_str!("../reference/cases.json")).unwrap();
    assert_eq!(raw.len(), 277);
    let mut s = case();
    s.screens.clear();
    s.grid = None;
    s.algorithms.truncate(1);
    for a in raw {
        s.room.size = [a[0], a[1], a[2]];
        s.sources[0].pos = [a[3], a[4], a[5]];
        s.receivers[0].pos = [a[6], a[7], a[8]];
        s.room.temperature_c = a[9];
        assert!(calc(s.clone()).pairs[0].direct.delay_ms > 0.);
    }
}
