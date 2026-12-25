use roomtone_acoustic::{Control, GridMemo, model::*, solve, solve_cached};
fn example() -> Scene {
    let mut s: Scene = serde_json::from_str(include_str!("../examples/patches.json")).unwrap();
    s.algorithms.extend(["image3@1".into(), "image4@1".into()]);
    s.grid.as_mut().unwrap().n = 9;
    s
}
#[test]
fn budgets_and_gaps() {
    let mut s = example();
    s.algorithms.remove(3);
    assert!(s.validate().is_err());
    let mut s = example();
    s.algorithms.push("image4@1".into());
    assert!(s.validate().is_err());
    let mut s = example();
    s.grid.as_mut().unwrap().n = 201;
    let mut a = s.sources[0].clone();
    a.id = "S2".into();
    s.sources.push(a);
    assert!(s.validate().unwrap_err().contains("高阶预算"));
    let mut s = example();
    s.physics = None;
    s.schema = SCHEMA.into();
    assert!(s.validate().is_err());
}
#[test]
fn high_order_cache_and_paths() {
    let mut s = example();
    let cache = GridMemo::default();
    let a = solve_cached(s.clone(), &Control::default(), Some(&cache)).unwrap();
    let ctl = Control::default();
    s.algorithms.pop();
    let b = solve_cached(s.clone(), &ctl, Some(&cache)).unwrap();
    assert!(!ctl.grid_hit.load(std::sync::atomic::Ordering::Relaxed));
    assert!(a.pairs[0].early.len() > b.pairs[0].early.len());
    assert!(a.pairs[0].early.iter().any(|p| p.bounces.len() == 4
        && p.hits == 5
        && p.bounces.iter().all(|b| b.patch.is_some())));
    for p in &a.pairs[0].early {
        let mut previous = [2., 4., 1.5];
        let mut length = 0.;
        for q in p
            .bounces
            .iter()
            .map(|b| b.point)
            .chain(std::iter::once([6., 4., 1.5]))
        {
            let d = (0..3)
                .map(|j| (q[j] - previous[j]).powi(2))
                .sum::<f64>()
                .sqrt();
            assert!(d > 1e-10);
            length += d;
            previous = q;
        }
        assert!((p.geometric_m - length).abs() < 1e-12);
    }
    s.algorithms.push("image4@1".into());
    s.threads = 1;
    let c = solve(s, &Control::default()).unwrap();
    assert_eq!(
        serde_json::to_vec(&a.grid).unwrap(),
        serde_json::to_vec(&c.grid).unwrap()
    );
    assert!(a.grid.iter().any(Option::is_none));
}
