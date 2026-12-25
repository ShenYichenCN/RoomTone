use roomtone_acoustic::{Control, GridMemo, model::*, solve, solve_cached};
#[test]
fn extreme() {
    let mut s: Scene = serde_json::from_str(include_str!("../examples/patches.json")).unwrap();
    s.screens = (0..24)
        .map(|i| {
            let mut a = s.screens[0].clone();
            a.id = format!("X{i}");
            a.size[0] = 0.01;
            a.pos[0] = 3. + i as f64 * 0.08;
            a
        })
        .collect();
    s.materials[1].tl_db = [120., 60., 0.];
    s.grid.as_mut().unwrap().n = 11;
    let cache = GridMemo::default();
    let a = solve_cached(s.clone(), &Control::default(), Some(&cache)).unwrap();
    let p = a.pairs[0].early.iter().find(|p| p.hits == 72).unwrap();
    assert_eq!(p.diagnostics.len(), 2);
    assert_eq!(p.diagnostics[0].code, "pressure_underflow");
    assert_eq!(p.diagnostics[1].code, "power_underflow");
    assert!(p.diagnostics[0].log_pressure_db < -8640.);
    assert!(a.grid_underflow_bands > 0);
    s.receivers[0].pos[1] += 0.1;
    let b = solve_cached(s.clone(), &Control::default(), Some(&cache)).unwrap();
    assert_eq!(a.grid_underflow_bands, b.grid_underflow_bands);
    s.sources[0].device.pattern = "speaker".into();
    s.sources[0].device.yaw = -90.;
    let x = solve(s, &Control::default()).unwrap();
    assert!(x.pairs[0].direct.diagnostics.is_empty())
}
