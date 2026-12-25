use crate::jobs::*;
use roomtone_acoustic::{VERSION, algorithm::REGISTRY};
use serde_json::{Value, json};
use std::{
    io::{self, Read, Write},
    net::{TcpListener, TcpStream},
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering::SeqCst},
    },
    time::Duration,
};
const JSON: &str = "application/json; charset=utf-8";
fn send(stream: &mut TcpStream, status: &str, kind: &str, bytes: &[u8]) -> io::Result<()> {
    write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'\r\n\r\n",
        bytes.len()
    )?;
    stream.write_all(bytes)
}
fn reply(stream: &mut TcpStream, ans: Result<Value, String>) -> io::Result<()> {
    match ans {
        Ok(x) => send(stream, "200 OK", JSON, x.to_string().as_bytes()),
        Err(e) => send(
            stream,
            "400 Bad Request",
            JSON,
            json!({"code":match e.as_str(){"任务队列已满"=>"queue_full","任务不存在或已淘汰"=>"expired","没有可读取的结果"=>"not_ready",_=>"invalid_input"},"error":e}).to_string().as_bytes(),
        ),
    }
}
fn serve(mut sock: TcpStream, host: &str, store: Store) -> io::Result<()> {
    sock.set_nodelay(true)?;
    sock.set_read_timeout(Some(Duration::from_secs(5)))?;
    sock.set_write_timeout(Some(Duration::from_secs(12)))?;
    let mut raw = vec![];
    let mut buf = [0; 4096];
    let offset = loop {
        let n = sock.read(&mut buf)?;
        if n == 0 {
            return Ok(());
        }
        raw.extend_from_slice(&buf[..n]);
        if let Some(i) = raw.windows(4).position(|s| s == b"\r\n\r\n") {
            break i + 4;
        }
        if raw.len() > 16384 {
            return send(
                &mut sock,
                "431 Too Large",
                JSON,
                br#"{"code":"header_limit","error":"431 Too Large"}"#,
            );
        }
    };
    let Ok(text) = std::str::from_utf8(&raw[..offset]) else {
        return Ok(());
    };
    let mut lines = text.lines();
    let mut line = lines.next().unwrap_or("").split_whitespace();
    let method = line.next().unwrap_or("");
    let path = line.next().unwrap_or("").to_string();
    let post = method == "POST";
    let header = |key: &str| {
        lines
            .clone()
            .filter_map(|l| l.split_once(':'))
            .find(|(k, _)| k.eq_ignore_ascii_case(key))
            .map(|(_, v)| v.trim())
    };
    if header("host") != Some(host)
        || header("origin").is_some_and(|v| v != format!("http://{host}"))
        || header("sec-fetch-site") == Some("cross-site")
        || header("transfer-encoding").is_some()
    {
        return send(
            &mut sock,
            "403 Forbidden",
            JSON,
            br#"{"code":"origin","error":"403 Forbidden"}"#,
        );
    }
    static V2: std::sync::LazyLock<roomtone_acoustic::v2::Scheduler> =
        std::sync::LazyLock::new(Default::default);
    if method == "GET" && path == "/v2/sdk.mjs" {
        return send(
            &mut sock,
            "200 OK",
            "text/javascript",
            include_bytes!("../sdk/v2.mjs"),
        );
    }
    if let Some(route) = path.strip_prefix("/v2/jobs/") {
        let (key, op) = route.split_once('/').unwrap_or((route, ""));
        if let Ok(id) = key.parse() {
            if (method == "GET" && op.is_empty()) || (post && op == "cancel") {
                return reply(&mut sock, V2.status(id, post));
            }
            if method == "GET" && op == "result" {
                return match V2.result(id) {
                    Ok(v) => send(&mut sock, "200 OK", JSON, &v),
                    Err(e) => reply(&mut sock, Err(e)),
                };
            }
        }
    }
    if method == "GET" {
        let data = match path.as_str() {
            "/v2" | "/v2/" => Some(("text/html; charset=utf-8", include_str!("../web/rc7.html"))),
            "/v2/ui.mjs" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/rc7.mjs"),
            )),
            "/v2/examples.json" => Some((JSON, include_str!("../web/rc7.json"))),
            "/v2/sdk.d.mts" => Some(("text/plain; charset=utf-8", include_str!("../sdk/v2.d.mts"))),
            "/" => Some((
                "text/html; charset=utf-8",
                include_str!("../web/index.html"),
            )),
            "/brand.svg" => Some(("image/svg+xml", include_str!("../web/brand.svg"))),
            "/style.css" => Some(("text/css; charset=utf-8", include_str!("../web/style.css"))),
            "/project-codec.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../reference/project-codec.js"),
            )),
            "/field.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../reference/field.js"),
            )),
            "/scene-model.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../reference/scene-model.js"),
            )),
            "/patches.json" => Some((JSON, include_str!("../examples/patches.json"))),
            "/convert.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/convert.js"),
            )),
            "/tasks.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/tasks.js"),
            )),
            "/editor.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/editor.js"),
            )),
            "/view.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/view.js"),
            )),
            "/project.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/project.js"),
            )),
            "/audio-codec.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/audio-codec.js"),
            )),
            "/pcm-timeline.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/pcm-timeline.js"),
            )),
            "/long-audio.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/long-audio.js"),
            )),
            "/pcm-fft.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/pcm-fft.js"),
            )),
            "/pcm-voice.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/pcm-voice.js"),
            )),
            "/long-play.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/long-play.js"),
            )),
            "/long-render.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/long-render.js"),
            )),
            "/recordings.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/recordings.js"),
            )),
            "/audio.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/audio.js"),
            )),
            "/space.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/space.js"),
            )),
            "/products.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/products.js"),
            )),
            "/study.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/study.js"),
            )),
            "/workspace.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/workspace.js"),
            )),
            "/meter.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/meter.js"),
            )),
            "/tones.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/tones.js"),
            )),
            "/ui.js" => Some((
                "text/javascript; charset=utf-8",
                include_str!("../web/ui.js"),
            )),
            "/studio.json" => Some((JSON, include_str!("../examples/studio.json"))),
            "/screen.json" => Some((JSON, include_str!("../examples/screen.json"))),
            "/v1/info" => {
                return reply(
                    &mut sock,
                    Ok(
                        json!({"engine":VERSION,"algorithms":REGISTRY,"api":"1.1","tones":"roomtone.tones/1","polar":"roomtone.polar/1","stream":"roomtone.stream/1","pcm":"roomtone.pcm/1","scene":"roomtone.scene/1.0","scenes":["roomtone.scene/1.0","roomtone.scene/1.1"],"status":"Experimental","max_input_bytes":1048576,"analysis":"roomtone.analysis/1.0","ir":"roomtone.ir/1.0","ir_max_bytes":25165824,"transport":"roomtone.transport/1.0","batch_direct":"roomtone_direct_batch_v1","coverage":"roomtone.coverage/1.0"}),
                    ),
                );
            }
            _ => None,
        };
        if let Some((kind, data)) = data {
            return send(&mut sock, "200 OK", kind, data.as_bytes());
        }
    } else if !post {
        return send(
            &mut sock,
            "405 Method Not Allowed",
            JSON,
            br#"{"code":"method","error":"405 Method Not Allowed"}"#,
        );
    }
    if post {
        if header("content-type").and_then(|v| v.split(';').next()) != Some("application/json") {
            return send(
                &mut sock,
                "415 Unsupported",
                JSON,
                br#"{"code":"content_type","error":"415 Unsupported"}"#,
            );
        }
        let len = header("content-length")
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(usize::MAX);
        let max = if path == "/v2/jobs" {
            roomtone_acoustic::v2::api::MAX_BYTES
        } else if path == "/v1/ir" || path == "/v1/pcm" || path == "/v1/stream" {
            24 * 1024 * 1024
        } else {
            1024 * 1024
        };
        if len > max {
            return send(
                &mut sock,
                "413 Too Large",
                JSON,
                json!({"error":format!("Maximum {} MiB",max/1048576),"code":"size"})
                    .to_string()
                    .as_bytes(),
            );
        }
        let mut body = vec![0; len];
        let initial = (raw.len() - offset).min(len);
        body[..initial].copy_from_slice(&raw[offset..offset + initial]);
        sock.read_exact(&mut body[initial..])?;
        if path == "/v2/jobs" {
            return reply(
                &mut sock,
                serde_json::from_slice(&body)
                    .map_err(|e| e.to_string())
                    .and_then(|q| V2.submit(q)),
            );
        }
        if path == "/v1/stream" {
            return reply(&mut sock, roomtone_acoustic::stream::handle(&body));
        }
        if path == "/v1/pcm" {
            return reply(&mut sock, roomtone_acoustic::meter::handle(&body));
        }
        if path == "/v1/coverage" {
            return reply(&mut sock, roomtone_acoustic::coverage::handle(&body));
        }
        if path == "/v1/analyze" || path == "/v1/ir" {
            return reply(
                &mut sock,
                roomtone_acoustic::analysis::handle(&body, path == "/v1/ir"),
            );
        }
        if path == "/v1/validate" {
            let v = serde_json::from_slice::<roomtone_acoustic::model::Scene>(&body)
                .map_err(|e| e.to_string())
                .and_then(|s| s.validate())
                .map(|_| json!({"valid":true}));
            return reply(&mut sock, v);
        }
        if path == "/v1/jobs" {
            let priority = header("x-priority")
                .and_then(|s| s.parse::<u8>().ok())
                .unwrap_or(0)
                .min(2);
            let timeout = match header("x-timeout-ms").unwrap_or("120000").parse::<u64>() {
                Ok(t @ 1..=600000) => t,
                _ => return reply(&mut sock, Err("X-Timeout-Ms 取 1 至 600000".into())),
            };
            return reply(&mut sock, submit(&store, &body, priority, timeout));
        }
    }
    if let Some(route) = path.strip_prefix("/v1/jobs/") {
        let (key, suffix) = route.split_once('/').unwrap_or((route, ""));
        if let Ok(id) = key.parse() {
            match (post, suffix) {
                (false, "") | (true, "cancel") => {
                    return reply(&mut sock, status(&store, id, post));
                }
                (false, "result") => {
                    return match result(&store, id) {
                        Ok(b) => {
                            if header("accept") == Some("application/vnd.roomtone.rtg1")
                                && let Some(bytes) = &b.packed
                            {
                                send(&mut sock, "200 OK", "application/vnd.roomtone.rtg1", bytes)
                            } else {
                                send(&mut sock, "200 OK", JSON, &b.json)
                            }
                        }
                        Err(e) => reply(&mut sock, Err(e)),
                    };
                }
                _ => {}
            }
        }
    }
    send(
        &mut sock,
        "404 Not Found",
        JSON,
        br#"{"error":"Unknown route","code":"route"}"#,
    )
}
pub fn start(port: u16, open: bool) -> Result<(), String> {
    let listener = TcpListener::bind(("127.0.0.1", port)).map_err(|e| e.to_string())?;
    let host = listener.local_addr().unwrap().to_string();
    let url = if open {
        format!("http://{host}/v2/")
    } else {
        format!("http://{host}/")
    };
    println!("{url}");
    let _ = io::stdout().flush();
    eprintln!("RoomTone Acoustic Engine {VERSION} | Ctrl+C to stop");
    if open && cfg!(windows) {
        let _ = std::process::Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn();
    }
    let store = Store::default();
    let count = Arc::new(AtomicUsize::new(0));
    for sock in listener.incoming().flatten() {
        if count.load(SeqCst) >= 24 {
            continue;
        }
        count.fetch_add(1, SeqCst);
        let wrap = count.clone();
        let addr = host.clone();
        let q = store.clone();
        std::thread::spawn(move || {
            let _ = serve(sock, &addr, q);
            wrap.fetch_sub(1, SeqCst);
        });
    }
    Ok(())
}

/// Loopback transport for embedded clients. A closed parent stdin ends
/// acceptance. Only use after pending jobs have been drained.
pub fn session() -> Result<(), String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    let addr = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .to_string();
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let store = Store::default();
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let _ = io::stdin().read_line(&mut line);
        let _ = tx.send(());
    });
    println!("http://{addr}/");
    io::stdout().flush().map_err(|e| e.to_string())?;
    while matches!(rx.try_recv(), Err(std::sync::mpsc::TryRecvError::Empty)) {
        match listener.accept() {
            Ok((sock, _)) => {
                sock.set_nonblocking(false).map_err(|e| e.to_string())?;
                let _ = serve(sock, &addr, store.clone());
            }
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                std::thread::sleep(std::time::Duration::from_millis(2))
            }
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(())
}
