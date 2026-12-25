use roomtone_acoustic::{Control, model::Scene, solve};

fn main() -> Result<(), String> {
    let scene: Scene = serde_json::from_str(include_str!("../examples/patches.json"))
        .map_err(|e| e.to_string())?;
    let result = solve(scene, &Control::default())?;
    let path = result.pairs[0]
        .early
        .iter()
        .find(|p| p.hits == 3 && p.bounces.len() == 2)
        .ok_or("expected two reflections and three transmissions")?;
    assert_eq!(path.loss_db[1], 36.);
    assert_eq!(result.grid.len(), 1681);
    println!("{} {:?} {:?}", result.schema, path.loss_db, path.pressure);
    Ok(())
}
