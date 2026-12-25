//! All transports enter this dispatcher. Evidence and units travel with the numerical output.
use super::{numeric::*, *};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::panic::{AssertUnwindSafe, catch_unwind};

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    pub schema: String,
    pub method: String,
    pub input: Value,
    #[serde(default)]
    pub options: Options,
    #[serde(default)]
    pub include_request: bool,
}
impl Request {
    pub fn new(method: &str, input: Value) -> Self {
        Self {
            schema: SCHEMA.into(),
            method: method.into(),
            input,
            options: Options::default(),
            include_request: false,
        }
    }
    pub fn check(&self) -> Result<()> {
        if self.schema != SCHEMA {
            return Err(format!("expected schema {SCHEMA}"));
        }
        identifier(&self.method)?;
        self.options.check()
    }
}
#[derive(Default)]
pub struct Engine {
    cache: super::cache::Cache,
    pub plugins: plugin::Registry,
}
impl Engine {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn compute(&self, request: &Request) -> Value {
        self.run(request, &Control::default())
    }
    pub fn json(&self, raw: &[u8], ctl: &Control) -> Value {
        if raw.len() > MAX_BYTES {
            return failure("budget: maximum 32 MiB input".into());
        }
        match serde_json::from_slice::<Request>(raw) {
            Ok(q) => self.run(&q, ctl),
            Err(e) => failure(format!("invalid request: {e}")),
        }
    }
    pub fn run(&self, request: &Request, ctl: &Control) -> Value {
        if let Err(e) = request.check() {
            return failure(e);
        }
        let now = crate::now_ms();
        let mut c = match Context::new(ctl, &request.options) {
            Ok(c) => c,
            Err(e) => return failure(e),
        };
        c.cache = Some(&self.cache);
        let mut audit = json!({"opencl_device_filter":std::env::var("ROOMTONE_OPENCL_MATCH").ok(),"unix_ms":now,"request_sha256":hash(request).ok(),"input_sha256":hash(&request.input).ok(),
           "options":request.options,"profile":request.options.level.profile(),"target":{"arch":std::env::consts::ARCH,"os":std::env::consts::OS,
           "processors":std::thread::available_parallelism().ok().map(|x|x.get()),"cpu":std::env::var("PROCESSOR_IDENTIFIER").ok()},
           "units":"m s Hz Pa RMS W kg rad unless suffixed, exp(+j*omega*t), complex [re,im], dB SPL re 20 uPa; X right Y back Z up"});
        if let Some(s) = request
            .input
            .get("scene")
            .or_else(|| request.input.pointer("/analysis/scene"))
            .or_else(|| request.input.pointer("/model/scene"))
            .or_else(|| request.input.pointer("/baseline/scene"))
            .or_else(|| request.input.pointer("/transport/scene"))
            .or_else(|| (request.method.starts_with("ext_")).then_some(&request.input))
        {
            audit["scene_sha256"] = json!(hash(s).ok());
            audit["scene_revision"] = s["revision"].clone();
            for k in ["materials", "devices"] {
                audit[format!("{k}_sha256")] = json!(hash(&s[k]).ok())
            }
        }
        if request.include_request {
            audit["request"] = json!(request)
        }
        let outcome = catch_unwind(AssertUnwindSafe(|| {
            self.dispatch(&request.method, &request.input, &c)
        }))
        .unwrap_or_else(|_| Err("runtime: caught solver panic".into()))
        .and_then(|v| {
            c.check()?;
            Ok(v)
        });
        let mut record =
            json!({"schema":RECORD,"version":VERSION,"method":request.method,"ok":outcome.is_ok()});
        match outcome {
            Ok(result) => {
                audit["result_sha256"] = json!(hash(&result).ok());
                record["result"] = result;
            }
            Err(e) => record["error"] = json!(RunError::new(e)),
        }
        audit["run"] = c.evidence(record["ok"] == true);
        record["audit"] = audit;
        record
    }
    fn dispatch(&self, method: &str, input: &Value, c: &Context) -> Result<Value> {
        match method {
            "uncertainty" => quality::budget(parse(input)?, c),
            "self_echo" => quality::echo(parse(input)?, c),
            "convergence" => quality::convergence(parse(input)?, c),
            "flythrough" => flythrough::run(parse(input)?, c),
            "ports" => ports::solve(parse(input)?, c),
            "coupled" => coupled::solve(parse(input)?, c),
            "travel" => travel::solve(parse(input)?, c),
            "ensemble" => ensemble::compute(parse(input)?, c),
            "tune" => tune::optimize(parse(input)?, c),
            "catalog" => Ok(
                json!({"schema":SCHEMA,"version":VERSION,"builtins":serde_json::from_str::<Value>(include_str!("catalog.json")).map_err(|e|e.to_string())?,"plugins":self.plugins.list()}),
            ),
            "extensions" => Ok(self.plugins.list()),
            n if n.starts_with("ext_") => self.plugins.run(n, input, c),
            "field" => field::field(parse(input)?, c),
            "meter" => measurement::meter(parse(input)?, c),
            "calibrate" => measurement::calibrate(parse(input)?, c),
            "compare_measurements" => measurement::compare(parse(input)?, c),
            "transform" => signal::transform(parse(input)?, c),
            "ir_metrics" => signal::analyze(parse(input)?, c),
            "fem" => helmholtz::solve(parse(input)?, false, c),
            "bem" => helmholtz::solve(parse(input)?, true, c),
            "fdtd" => fdtd::solve(parse(input)?, c),
            "rays" => rays::calculate(parse(input)?, c),
            "statistics" => statistics::room(parse(input)?, c),
            "zones" => statistics::zones(parse(input)?, c),
            "hybrid" => hybrid::hybrid(parse(input)?, c),
            "review_geometry" => hybrid::review(parse(input)?, c),
            "motion" => motion::render(parse(input)?, c),
            "rir" => spatial::rir(parse(input)?, c),
            "echogram" => echogram::compute(parse(input)?, c),
            "sensitivity" => sensitivity::calculate(parse(input)?, c),
            "design" => design::search(parse(input)?, c),
            "optimize" => spatial::optimize(parse(input)?, c),
            "solve" => solver::solve(parse(input)?, c),
            "modes" => modes::list(parse(input)?, c),
            "environment" => {
                #[derive(Deserialize)]
                #[serde(deny_unknown_fields)]
                struct Input {
                    environment: Atmosphere,
                    hz: Vec<f64>,
                }
                let q: Input = parse(input)?;
                let air = q.environment.derive(c)?;
                axis(&q.hz, 1., 96000., 8192)?;
                let db_m: Vec<f64> = q.hz.iter().map(|&f| air.loss(f)).collect();
                Ok(json!({"air":air,"z0_pa_s_m":air.impedance(),"hz":q.hz,"air_db_m":db_m}))
            }
            "assembly" => material::sweep(parse(input)?, c),
            "validate" => {
                #[derive(Deserialize)]
                #[serde(deny_unknown_fields)]
                struct Input {
                    scene: Scene,
                }
                let Input { scene } = parse(input)?;
                Ok(geo::World::new(&scene, c)?.audit())
            }
            _ => Err(format!("unsupported: unknown method {method}")),
        }
    }
}
pub const MAX_BYTES: usize = 32 * 1024 * 1024;
pub fn failure(message: String) -> Value {
    json!({"schema":RECORD,"version":VERSION,"ok":false,"error":RunError::new(message),"unix_ms":crate::now_ms()})
}
