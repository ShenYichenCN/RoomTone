use roomtone_acoustic::{model::*, *};
fn sample() -> Scene {
    let mut s: Scene = serde_json::from_str(include_str!("../examples/patches.json")).unwrap();
    s.grid = None;
    s.physics.as_mut().unwrap().air_mode = "off".into();
    s
}
fn run(s: &Scene) -> Output {
    solve(s.clone(), &Control::default()).unwrap()
}
fn eq(a: f64, b: f64) {
    assert!((a - b).abs() < 1e-12, "{a} != {b}")
}
#[test]
fn air_and_modes() {
    let mut s = sample();
    s.room.air_db_m = [1.; 3];
    let a = run(&s);
    let e = a.derived.unwrap();
    assert_eq!(e.air_db_m, [0.; 3]);
    s.physics.as_mut().unwrap().air_mode = "fixed".into();
    let b = run(&s);
    eq(
        b.pairs[0].direct.pressure[1] / a.pairs[0].direct.pressure[1],
        10f64.powf(-4. / 20.),
    );
    s.physics.as_mut().unwrap().air_mode = "auto".into();
    let c = run(&s);
    let v = c.derived.unwrap().air_db_m;
    assert!(v[0] > 0. && v[0] < v[1] && v[1] < v[2]);
    s.room.temperature_c = 35.;
    let d = run(&s);
    assert!(d.pairs[0].direct.delay_ms < c.pairs[0].direct.delay_ms);
    assert_ne!(v, d.derived.unwrap().air_db_m);
    s.physics.as_mut().unwrap().humidity_pct = 80.;
    let e = run(&s).derived.unwrap();
    assert_ne!(e.air_db_m, d.derived.unwrap().air_db_m);
    s.physics.as_mut().unwrap().pressure_kpa = 85.;
    assert_ne!(e.air_db_m, s.environment().air_db_m);
}
#[test]
fn two_bounces_three_crossings() {
    let mut s = sample();
    s.materials[0].scatter = 0.;
    let o = run(&s);
    let p = o.pairs[0]
        .early
        .iter()
        .find(|p| p.bounces.iter().map(|v| v.face).eq([1, 0]))
        .unwrap();
    assert_eq!(p.hits, 3);
    assert_eq!(p.loss_db, [18., 36., 54.]);
    eq(p.geometric_m, 20.);
    eq(p.pressure[1], 0.25 / 20. * 10f64.powf(-36. / 20.));
    assert_eq!(p.bounces[0].patch.as_deref(), Some("T1"));
    assert_eq!(p.bounces[1].patch.as_deref(), Some("T0"));
    let mut t = s.screens[0].clone();
    t.id = "K".into();
    t.pos[0] = 5.;
    s.screens.push(t);
    let x = run(&s);
    eq(x.pairs[0].direct.pressure[1], 0.25 * 10f64.powf(-24. / 20.));
    s.screens[1].pos[0] = 4.;
    s.screens[1].yaw = 30.;
    assert_eq!(run(&s).pairs[0].direct.hits, 2);
}
#[test]
fn edge_exclusion_and_degeneracy() {
    let mut s = sample();
    s.screens.clear();
    s.sources[0].pos = [1.; 3];
    s.receivers[0].pos = [2.; 3];
    let has = |s: &Scene| {
        run(s).pairs[0].early.iter().any(|p| {
            p.bounces.iter().map(|b| b.face).eq([0, 3])
                || p.bounces.iter().map(|b| b.face).eq([3, 0])
        })
    };
    assert!(!has(&s));
    s.receivers[0].pos[0] += 1e-7;
    assert!(has(&s));
    for dx in [0., 1e-14, 0.1] {
        s.receivers[0].pos = [1. + dx, 1., 1.];
        let out = run(&s);
        let p = &out.pairs[0].direct;
        eq(p.model_m, 0.25);
        eq(p.pressure[0], 2.);
        assert!(out.receivers[0].total.iter().all(|x| x.is_finite()));
    }
}
#[test]
fn analytic_energy_and_direction() {
    let mut s = sample();
    s.screens.clear();
    s.physics.as_mut().unwrap().patches.clear();
    s.materials[0].scatter = 0.;
    let a = run(&s);
    eq(a.pairs[0].early[0].pressure[1], 0.8 / 8.);
    s.receivers[0].pos[0] = 4.;
    let b = run(&s);
    eq(
        b.pairs[0].direct.pressure[0] / a.pairs[0].direct.pressure[0],
        2.,
    );
    let mut t = s.sources[0].clone();
    t.id = "S2".into();
    s.sources.push(t);
    eq(run(&s).receivers[0].total[1], 2. * b.receivers[0].total[1]);
    s.receivers[0].device.pattern = "cardioid".into();
    eq(run(&s).receivers[0].direct[1], 0.);
    s.receivers[0].device.yaw = -90.;
    eq(run(&s).receivers[0].direct[1], 0.5);
    s.algorithms.pop();
    assert!(run(&s).receivers[0].early[1] < 2. * b.receivers[0].early[1]);
}
#[test]
fn budgets_invalid_and_extremes() {
    for i in 0..16 {
        let mut s = sample();
        let env = s.physics.as_mut().unwrap();
        match i {
            0 => env.patches[0].center[0] = 0.,
            1 => env.patches[0].face = 6,
            2 => env.patches[0].size[0] = 0.,
            3 => env.patches[0].id = "R1".into(),
            4 => env.pressure_kpa = 79.,
            5 => env.humidity_pct = f64::INFINITY,
            6 => s.sources.clear(),
            7 => s.receivers.clear(),
            8 => s.algorithms.remove(1).clear(),
            9 => s.schema = SCHEMA.into(),
            10 => s.materials[0].tl_db[1] = -1.,
            11 => s.room.air_db_m[0] = f64::NAN,
            12 => s.screens[0].size[0] = 0.,
            13 => s.sources[0].pos[0] = 3.95,
            14 => env.air_mode = "old".into(),
            _ => {
                s.grid = Some(Grid {
                    plane: "xy".into(),
                    fixed: 1.,
                    n: 201,
                });
                for i in 1..5 {
                    let mut t = s.sources[0].clone();
                    t.id = format!("N{i}");
                    s.sources.push(t)
                }
            }
        }
        assert!(s.validate().is_err(), "case {i}");
    }
    for (size, t, g) in [([1.; 3], -10., -120.), ([60., 60., 20.], 40., 120.)] {
        let mut s = sample();
        s.room.size = size;
        s.room.temperature_c = t;
        s.sources[0].pos = [0.15; 3];
        s.sources[0].level_db = g;
        s.sources[0].spectrum_db = [g / 2.; 3];
        s.receivers[0].pos = size.map(|x| x - 0.15);
        s.screens.clear();
        s.physics.as_mut().unwrap().patches.clear();
        let o = run(&s);
        assert!(
            o.receivers[0]
                .total
                .iter()
                .all(|x| x.is_finite() && *x > 0.)
        );
    }
}
#[test]
fn strict_protocol_and_mask() {
    let mut s = sample();
    for plane in ["xy", "xz", "yz"] {
        s.grid = Some(Grid {
            n: 9,
            plane: plane.into(),
            fixed: 1.5,
        });
        let o = run(&s);
        assert_eq!(o.grid.len(), 81);
        s.threads = 1;
        assert_eq!(
            serde_json::to_string(&o.grid).unwrap(),
            serde_json::to_string(&run(&s).grid).unwrap()
        );
    }
    let t = include_str!("../examples/screen.json");
    assert!(serde_json::from_str::<Scene>(&t.replace("20,", "1e999,")).is_err());
    let r = run(&serde_json::from_str(t).unwrap());
    let v = serde_json::to_value(r).unwrap();
    assert!(
        v.get("derived").is_none()
            && v["input"].get("physics").is_none()
            && v["pairs"][0]["early"][0].get("bounces").is_none()
    );
}
