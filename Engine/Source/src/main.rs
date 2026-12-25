mod jobs;
mod server;
use roomtone_acoustic::{Control, VERSION, model::*, solve};
use std::io::{BufRead, Read, Write};
fn engine_v2(file: Option<&String>, batch: bool) -> Answer<()> {
    use roomtone_acoustic::v2::{
        Engine,
        api::{MAX_BYTES, failure},
    };
    let reader: Box<dyn Read> = match file.map(String::as_str) {
        Some(p) if p != "-" => Box::new(std::fs::File::open(p).map_err(|e| e.to_string())?),
        _ => Box::new(std::io::stdin()),
    };
    let mut reader = std::io::BufReader::new(reader);
    let mut output = std::io::BufWriter::new(std::io::stdout().lock());
    let engine = Engine::new();
    let io = |e: std::io::Error| e.to_string();
    loop {
        let mut raw = Vec::new();
        let mut limited = Read::by_ref(&mut reader).take(MAX_BYTES as u64 + 3);
        if batch {
            if limited.read_until(b'\n', &mut raw).map_err(io)? == 0 {
                break;
            }
            if raw.len() == MAX_BYTES + 3 && !raw.ends_with(b"\n") {
                reader.skip_until(b'\n').map_err(io)?;
            }
            if raw.ends_with(b"\n") {
                raw.pop();
            }
            if raw.ends_with(b"\r") {
                raw.pop();
            }
        } else {
            limited.read_to_end(&mut raw).map_err(io)?;
        }
        let value = if raw.len() > MAX_BYTES {
            failure("budget: request exceeds 32 MiB".into())
        } else {
            engine.json(
                raw.strip_prefix(&[239, 187, 191]).unwrap_or(&raw),
                &Control::default(),
            )
        };
        serde_json::to_writer(&mut output, &value).map_err(|e| e.to_string())?;
        output
            .write_all(b"\n")
            .and_then(|_| output.flush())
            .map_err(io)?;
        if !batch {
            if value["ok"] != true {
                return Err(value["error"]["message"]
                    .as_str()
                    .unwrap_or("request failed")
                    .into());
            }
            break;
        }
    }
    Ok(())
}
fn once(raw: &[u8]) -> Answer<Vec<u8>> {
    let scene: Scene = serde_json::from_slice(raw).map_err(|e| e.to_string())?;
    let output = solve(scene, &Control::default())?;
    serde_json::to_vec(&output).map_err(|e| e.to_string())
}
fn run() -> Answer<()> {
    let a: Vec<_> = std::env::args().skip(1).collect();
    match a.first().map(String::as_str) {
        Some("v2") => engine_v2(a.get(1), false),
        Some("v2-batch") => engine_v2(a.get(1), true),
        None => server::start(18941, true).or_else(|_| server::start(0, true)),
        Some("serve-session") => server::session(),
        Some("serve") => server::start(
            a.get(1)
                .map_or(Ok(0), |v| v.parse::<u16>().map_err(|_| "端口无效"))?,
            false,
        ),
        Some("solve") => {
            let reader: Box<dyn Read> = match a.get(1).map(|s| s.as_str()) {
                Some(p) if p != "-" => Box::new(std::fs::File::open(p).map_err(|e| e.to_string())?),
                _ => Box::new(std::io::stdin()),
            };
            let mut raw = vec![];
            reader
                .take(1048577)
                .read_to_end(&mut raw)
                .map_err(|e| e.to_string())?;
            if raw.len() > 1048576 {
                return Err("最大 1 MiB".into());
            }
            let data = once(raw.strip_prefix(&[239, 187, 191]).unwrap_or(&raw))?;
            std::io::stdout()
                .write_all(&data)
                .map_err(|e| e.to_string())
        }
        Some("batch") => {
            let mut out = std::io::BufWriter::new(std::io::stdout().lock());
            let mut input = std::io::stdin().lock();
            loop {
                let mut line = Vec::new();
                let n = Read::by_ref(&mut input)
                    .take(1048579)
                    .read_until(b'\n', &mut line)
                    .map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                if n == 1048579 && !line.ends_with(b"\n") {
                    input.skip_until(b'\n').map_err(|e| e.to_string())?;
                }
                if line.ends_with(b"\n") {
                    line.pop();
                }
                if line.ends_with(b"\r") {
                    line.pop();
                }
                let answer = if line.len() > 1048576 {
                    Err("最大 1 MiB".into())
                } else {
                    once(&line)
                };
                let data = answer
                    .unwrap_or_else(|e| serde_json::json!({"error":e}).to_string().into_bytes());
                out.write_all(&data)
                    .and_then(|_| out.write_all(b"\n"))
                    .and_then(|_| out.flush())
                    .map_err(|e| e.to_string())?;
            }
            Ok(())
        }
        Some("--help" | "--version") => {
            println!(
                "RoomTone Acoustic Engine {VERSION}\nroomtone-engine [v2 [FILE|-] | v2-batch [FILE|-] | serve [PORT] | solve [FILE|-] | batch]\nNo arguments: open the Acoustic Engine 2.0 workbench at /v2/. Legacy UI at /."
            );
            Ok(())
        }
        _ => Err("Unknown command. Use --help".into()),
    }
}
fn main() {
    if let Err(e) = run() {
        eprintln!("{}", serde_json::json!({"error":e}));
        std::process::exit(2)
    }
}
