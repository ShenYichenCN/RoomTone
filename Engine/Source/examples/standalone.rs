use roomtone_acoustic::v2::{Engine, Request};
fn main() {
    let q: Request =
        serde_json::from_str(include_str!("v2/13-tune.json")).expect("example request");
    let record = Engine::new().compute(&q);
    assert!(record["ok"] == true, "{record}");
    println!("{}", record["result"]);
}
