use super::{
    device::Receiver,
    numeric::*,
    solver::{Model, Settings},
    *,
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    scene: Scene,
    #[serde(default)]
    settings: Settings,
    min_m: Point,
    max_m: Point,
    grid: Option<[usize; 3]>,
    depth: Option<usize>,
    threshold_db: Option<f64>,
    max_points: Option<usize>,
}
type Key = [u64; 3];
struct Samples<'a> {
    model: Model<'a>,
    ctx: &'a Context<'a>,
    memo: HashMap<Key, usize>,
    rows: Vec<(Point, Option<Vec<f64>>)>,
    max: usize,
}
impl Samples<'_> {
    fn sample(&mut self, p: Point) -> Result<usize> {
        let key = p.map(f64::to_bits);
        if let Some(&i) = self.memo.get(&key) {
            return Ok(i);
        }
        let i = self.rows.len();
        if i >= self.max {
            return Err("budget: field point cap exceeded".into());
        }
        let v = sample_pressure(&self.model, self.ctx, p)?;
        self.rows.push((p, v));
        self.memo.insert(key, i);
        self.ctx.step(1);
        Ok(i)
    }
}
fn sample_pressure(model: &Model, ctx: &Context, p: Point) -> Result<Option<Vec<f64>>> {
    ctx.check()?;
    let v = if model.w.contains(p) && model.w.s.sources.iter().all(|s| dist(s.pos_m, p) >= 1e-4) {
        Some(
            model
                .at(&Receiver::omni("field", p), ctx)?
                .bands
                .iter()
                .map(|b| b.mean_square_pa2)
                .collect(),
        )
    } else {
        None
    };
    Ok(v)
}
fn corner(a: Point, b: Point, j: usize) -> Point {
    std::array::from_fn(|k| if j & (1 << k) == 0 { a[k] } else { b[k] })
}
pub fn field(q: Query, c: &Context) -> Result<Value> {
    let a = q.min_m;
    let b = q.max_m;
    for j in 0..3 {
        scalar(a[j], 0., q.scene.room.size_m[j], "min")?;
        scalar(b[j], a[j], q.scene.room.size_m[j], "max")?
    }
    let depth = q.depth.unwrap_or(c.options.level.pick([3, 5, 7]));
    count(depth, 1, 12, "depth")?;
    let threshold = q
        .threshold_db
        .unwrap_or(c.options.level.pick([3., 1., 0.4]));
    scalar(threshold, 0.001, 60., "threshold")?;
    let max = q.max_points.unwrap_or(100000);
    count(max, 9, 1000000, "max points")?;
    let mut settings = q.settings;
    settings.paths = false;
    let mut v = Samples {
        model: Model::new(&q.scene, settings, c)?,
        ctx: c,
        memo: HashMap::new(),
        rows: vec![],
        max,
    };
    let mut leaves = vec![];
    let mut unresolved = 0;
    let mut peak = 0f64;
    if let Some(n) = q.grid {
        for k in 0..3 {
            count(n[k], 1, 4096, "grid extent")?;
            if (n[k] == 1) != (a[k] == b[k]) {
                return Err("fixed axis must have one sample".into());
            }
        }
        let total = n.iter().product::<usize>();
        count(total, 1, max, "grid size")?;
        c.memory(total * (640 + q.scene.hz.len() * 64))?;
        c.begin(total);
        c.used("rectilinear-grid@2");
        // Keep x-fast output order. A regular grid needs no adaptive point hash.
        for k in 0..3 {
            if n[k] > 1 {
                let mut prev = a[k];
                for i in 1..n[k] {
                    let u = a[k] + (b[k] - a[k]) * i as f64 / (n[k] - 1) as f64;
                    if u <= prev {
                        return Err("grid spacing too small".into());
                    }
                    prev = u;
                }
            }
        }
        let workers = if total < 512 {
            1
        } else {
            c.options.parallelism().min(total)
        };
        let chunk = total.div_ceil(workers);
        let model = &v.model;
        let rows = std::thread::scope(|scope| -> Result<Vec<_>> {
            let mut tasks = Vec::new();
            for lo in (0..total).step_by(chunk) {
                let calc = move || -> Result<Vec<_>> {
                    let mut part = Vec::with_capacity(chunk.min(total - lo));
                    for index in lo..(lo + chunk).min(total) {
                        let ijk = [index % n[0], index / n[0] % n[1], index / (n[0] * n[1])];
                        let p = std::array::from_fn(|i| {
                            a[i] + (b[i] - a[i]) * ijk[i] as f64 / (n[i] - 1).max(1) as f64
                        });
                        part.push((p, sample_pressure(model, c, p)?));
                        c.step(1);
                    }
                    Ok(part)
                };
                if workers == 1 {
                    return calc();
                }
                tasks.push(scope.spawn(calc))
            }
            let mut all = Vec::with_capacity(total);
            for t in tasks {
                all.extend(t.join().map_err(|_| "runtime: field worker failed")??)
            }
            Ok(all)
        })?;
        v.rows = rows;
        c.numerical(json!({"regular_grid_workers":workers,"x_fast":true}));
    } else {
        if (0..3).any(|k| b[k] - a[k] < 1e-6) {
            return Err("octree needs nonzero volume".into());
        }
        c.memory(max * (1250 + q.scene.hz.len() * 64))?;
        c.used("adaptive-octree@2");
        c.begin(max);
        let mut queue = VecDeque::from([(a, b, 0usize)]);
        while let Some((lo, hi, d)) = queue.pop_front() {
            let mid = mul(add(lo, hi), 0.5);
            let centre = v.sample(mid)?;
            let mut ids = [0usize; 8];
            for (j, i) in ids.iter_mut().enumerate() {
                *i = v.sample(corner(lo, hi, j))?;
            }
            let valid = ids.iter().filter(|&&i| v.rows[i].1.is_some()).count();
            let mixed = valid != 8 && valid != 0 || ((valid == 8) != v.rows[centre].1.is_some());
            let mut delta = 0f64;
            if valid == 8
                && let Some(actual) = &v.rows[centre].1
            {
                for (k, &e) in actual.iter().enumerate() {
                    let est = ids
                        .iter()
                        .map(|&i| v.rows[i].1.as_ref().unwrap()[k])
                        .sum::<f64>()
                        / 8.;
                    delta = delta.max((10. * (e.max(1e-30) / est.max(1e-30)).log10()).abs())
                }
            }
            let width = dist(lo, hi);
            let near = q.scene.sources.iter().any(|s| dist(s.pos_m, mid) < width);
            let boundary = v
                .model
                .w
                .faces
                .iter()
                .any(|f| f.poly.signed(mid).abs() < width * 0.5 && f.poly.inside(mid, false));
            let wavelength = v.model.w.air.speed_m_s / q.scene.hz.last().unwrap();
            let phase_risk =
                (q.scene.sources.len() > 1 || v.model.order(mid) > 0) && width > wavelength * 0.5;
            let refine =
                delta > threshold || mixed || near || d < 2 || boundary && d < 3 || phase_risk;
            if refine && d < depth && v.rows.len() + 35 * (queue.len() + 1) <= max {
                for j in 0..8 {
                    queue.push_back((corner(lo, mid, j), corner(mid, hi, j), d + 1))
                }
            } else {
                if refine {
                    unresolved += 1
                }
                peak = peak.max(delta);
                leaves.push(json!([lo, hi, centre, ids, d, delta, refine]));
            }
        }
        if unresolved > 0 {
            c.problem("octree depth or sample budget reached with unresolved refinement triggers")
        }
        c.limit("centre vs eight-corner mean energy discrepancy is a local indicator, not a global error bound; no interpolation across masks");
    }
    let masked = v.rows.iter().filter(|r| r.1.is_none()).count();
    c.begin(v.rows.len());
    c.step(v.rows.len());
    let mut out = json!({"hz":q.scene.hz,"grid_xyz":q.grid,"masked":masked,"sample_layout":"[xyz_m, Pa² per frequency or null], regular x fastest","leaf_layout":"[lo,hi,centre index,corner indices,depth,change dB,unresolved]","unresolved":unresolved,"peak_leaf_change_db":peak});
    out["samples"] = val(v.rows)?;
    out["leaves"] = Value::Array(leaves);
    Ok(out)
}
