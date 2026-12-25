//! Incoherent transport with a track-length receiver estimator. No synthetic pressure or phase.
//! Ray power is in W. Each receiver integrates intensity over a sphere volume.
use super::{
    device::{Drive, Source},
    geo::{EPS, World},
    numeric::*,
    solver::pattern,
    *,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::f64::consts::{LN_10, PI, TAU};
#[derive(Copy, Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Sampling {
    Fibonacci,
    MonteCarlo,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct RayQuery {
    pub scene: Scene,
    pub sampling: Sampling,
    pub rays: Option<usize>,
    pub order: usize,
    pub radius_m: f64,
    pub bin_s: f64,
    pub duration_s: f64,
    #[serde(default)]
    pub skip_specular_through: Option<usize>,
}
#[derive(Debug, Default, Serialize)]
struct Balance {
    launched_w: f64,
    absorbed_w: f64,
    air_w: f64,
    escaped_w: f64,
    order_limited_w: f64,
    time_limited_w: f64,
    diffuse_events: usize,
    transmitted_events: usize,
}
fn radical(mut n: u64, base: u64) -> f64 {
    let mut w = 1.;
    let mut x = 0.;
    while n > 0 {
        w /= base as f64;
        x += w * (n % base) as f64;
        n /= base
    }
    x
}
struct Sampler {
    seq: Sequence,
    deterministic: bool,
}
impl Sampler {
    fn next(&mut self, j: u64, base: u64) -> f64 {
        if self.deterministic {
            radical(j, base)
        } else {
            self.seq.unit()
        }
    }
}
fn cosine_sample(normal: Point, u: f64, v: f64) -> Point {
    let t = if normal[0].abs() < 0.8 {
        [1., 0., 0.]
    } else {
        [0., 1., 0.]
    };
    let a = unit([0.; 3], cross(normal, t));
    let b = cross(normal, a);
    let (sn, cs) = (TAU * v).sin_cos();
    add(
        mul(normal, (1. - u).sqrt()),
        mul(add(mul(a, cs), mul(b, sn)), u.sqrt()),
    )
}
/// Integral from distance a to b, energy loss coefficient per metre.
fn decay_integral(a: f64, b: f64, loss: f64) -> f64 {
    if loss == 0. {
        return b - a;
    }
    (-loss * a).exp() * (-(-loss * (b - a)).exp_m1()) / loss
}
struct Band<'a, 's> {
    w: &'a World<'s>,
    q: &'s RayQuery,
    loss: f64,
    hz: f64,
    bins: Vec<Vec<f64>>,
    ledger: Balance,
}
impl Band<'_, '_> {
    fn deposit(&mut self, start: Point, d: Point, len: f64, time_s: f64, power: f64) {
        let r = self.q.radius_m;
        let volume = 4. * PI * r.powi(3) / 3.;
        let c = self.w.air.speed_m_s;
        let scale = power * self.w.air.impedance() / volume;
        for (receiver, hist) in self.w.s.receivers.iter().zip(&mut self.bins) {
            let a = sub(receiver.pos_m, start);
            let t = dot(a, d);
            let r2 = r * r - dot(a, a) + t * t;
            if r2 <= 0. {
                continue;
            }
            let dt = r2.sqrt();
            let lo = (t - dt).max(0.);
            let hi = (t + dt).min(len);
            if hi <= lo {
                continue;
            }
            let first = ((time_s + lo / c) / self.q.bin_s).floor() as usize;
            let last = ((time_s + hi / c) / self.q.bin_s).floor() as usize;
            for (j, v) in hist.iter_mut().enumerate().take(last + 1).skip(first) {
                let x = (j as f64 * self.q.bin_s - time_s) * c;
                let y = x + self.q.bin_s * c;
                if y.min(hi) > lo.max(x) {
                    *v += scale * decay_integral(lo.max(x), hi.min(y), self.loss)
                }
            }
        }
    }
    fn launch(
        &mut self,
        s: &Source,
        b: usize,
        n: usize,
        sampler: &mut Sampler,
        c: &Context,
    ) -> Result<()> {
        let w = self.w;
        let air = w.air;
        let f = self.hz;
        let prof = w.s.profile(&s.profile);
        let pol = |d: Point| pattern(prof, &s.pose, d, f).powi(2);
        let mean = prof.map_or(1., |p| p.directivity_mean(f, 8192));
        let src = s.strength(
            f,
            air,
            mean,
            prof,
            s.spectrum_db.as_ref().map_or(0., |v| v[b]),
            w.s.sample_rate_hz,
        )?;
        let w_iso = 4. * PI * src.norm_sqr() / air.impedance();
        let mut cursor = 1u64;
        let delay = s.delay_s
            + s.dsp
                .iter()
                .map(|g| {
                    if let device::Filter::Delay { seconds } = g {
                        *seconds
                    } else {
                        0.
                    }
                })
                .sum::<f64>();
        for i in 0..n {
            if i % 64 == 0 {
                c.check()?
            }
            let (z, phi) = if sampler.deterministic {
                (
                    1. - 2. * (i as f64 + 0.5) / n as f64,
                    i as f64 * PI * (3. - 5f64.sqrt()),
                )
            } else {
                (1. - 2. * sampler.seq.unit(), TAU * sampler.seq.unit())
            };
            let radial = (1. - z * z).sqrt();
            let mut d = [radial * phi.cos(), radial * phi.sin(), z];
            let mut power = w_iso * pol(d) / n as f64;
            self.ledger.launched_w += power;
            let mut time = delay;
            let mut p = s.pos_m;
            let mut scattered = false;
            for j in 0..=self.q.order {
                if power == 0. {
                    break;
                }
                let left = (self.q.duration_s - time) * air.speed_m_s;
                if left <= EPS {
                    self.ledger.time_limited_w += power;
                    break;
                }
                let hit = w.nearest(p, d, f64::INFINITY);
                let len = hit.map_or(left, |h| h.1.min(left));
                if scattered || self.q.skip_specular_through.is_none_or(|k| j > k) {
                    self.deposit(p, d, len, time, power)
                }
                let after = power * (-self.loss * len).exp();
                let Some((idx, t, q)) = hit else {
                    // Escapes along a free half-line. Attribute all residual power at the last vertex.
                    self.ledger.escaped_w += power;
                    break;
                };
                self.ledger.air_w += power - after;
                power = after;
                if t >= left {
                    self.ledger.time_limited_w += power;
                    break;
                }
                if j == self.q.order {
                    self.ledger.order_limited_w += power;
                    break;
                }
                let face = &w.faces[idx];
                let mu = dot(face.poly.n, d);
                let mat = &w.s.materials[face.material(q)];
                let response = mat.at(f, mu.abs(), air)?;
                if !response.in_domain && mat.assembly.is_some() {
                    return Err("out-of-domain porous boundary in ray".into());
                }
                let reflected = response.reflection.norm_sqr();
                let transmitted = response.transmission.norm_sqr();
                self.ledger.absorbed_w += power * response.alpha;
                power *= reflected + transmitted;
                if power == 0. {
                    break;
                }
                let pick = sampler.next(cursor, 2) * (reflected + transmitted);
                if pick < transmitted {
                    self.ledger.transmitted_events += 1;
                    if idx < w.enclosing {
                        self.ledger.escaped_w += power;
                        break;
                    }
                } else if pick < transmitted + response.scattered_fraction {
                    let normal = mul(face.poly.n, -mu.signum());
                    d = cosine_sample(normal, sampler.next(cursor, 3), sampler.next(cursor, 5));
                    self.ledger.diffuse_events += 1;
                    scattered = true;
                } else {
                    d = sub(d, mul(face.poly.n, 2. * mu))
                }
                cursor += 1;
                p = q;
                time += t / air.speed_m_s;
            }
            c.step(1)
        }
        if matches!(s.drive, Drive::AcousticW { .. }) && prof.is_some() {
            c.limit("directional source power by spherical quadrature, compare launched W to commanded W before interpretation")
        }
        Ok(())
    }
}
pub fn calculate(q: RayQuery, c: &Context) -> Result<Value> {
    let w = World::new(&q.scene, c)?;
    let n = q
        .rays
        .unwrap_or_else(|| c.options.level.pick([512, 4096, 16384]));
    count(n, 16, 2_000_000, "rays")?;
    count(q.order, 0, 512, "order")?;
    scalar(q.radius_m, 0.0001, 50., "receiver radius")?;
    scalar(q.bin_s, 0.00001, 0.1, "bin_s")?;
    scalar(q.duration_s, q.bin_s, 30., "duration_s")?;
    if !w.screens.is_empty() {
        return Err(
            "unsupported: ray transport requires thin partitions instead of lumped solid screens"
                .into(),
        );
    }
    if w.s.sources.iter().any(|s| s.shared() > 0.) {
        return Err("unsupported: incoherent transport requires independent source drive".into());
    }
    for r in &w.s.receivers {
        if r.profile.is_some() || !r.dsp.is_empty() {
            return Err("unsupported: track-length receivers must be omni pressure probes".into());
        }
        for f in &w.faces {
            let z = f.poly.signed(r.pos_m);
            let nearest = sub(r.pos_m, mul(f.poly.n, z));
            if z.abs() < q.radius_m
                && (f.poly.inside(nearest, false)
                    || geo::edges(&f.poly.p).any(|(a, b)| {
                        let d = unit(a, b);
                        dist(
                            r.pos_m,
                            add(a, mul(d, dot(d, sub(r.pos_m, a)).clamp(0., dist(a, b)))),
                        ) < q.radius_m
                    }))
            {
                return Err("receiver sphere overlaps a panel".into());
            }
        }
        if w.s
            .sources
            .iter()
            .any(|s| dist(s.pos_m, r.pos_m) <= q.radius_m)
        {
            return Err("receiver sphere encloses source".into());
        }
    }
    let bins = (q.duration_s / q.bin_s).ceil() as usize;
    let total = n * w.s.sources.len() * w.s.hz.len();
    c.work(
        (total as u64)
            .saturating_mul((q.order + 1) as u64)
            .saturating_mul(w.s.receivers.len() as u64 + w.faces.len().max(1).ilog2() as u64 + 1),
    )?;
    c.memory((bins * w.s.receivers.len()).saturating_mul(96 * w.s.hz.len()))?;
    c.begin(total);
    let deterministic = matches!(q.sampling, Sampling::Fibonacci);
    c.used(if deterministic {
        "fibonacci-rays@2"
    } else {
        "monte-carlo-rays@2"
    });
    c.limit("finite receiver sphere track lengths; bin sums in Pa² for steady energy per time-of-flight gate, no phase; convergence in radius, packet count and path order must be checked");
    let mut sampler = Sampler {
        seq: Sequence(c.options.seed),
        deterministic,
    };
    let mut results = vec![];
    for (b, &f) in w.s.hz.iter().enumerate() {
        let mut band = Band {
            w: &w,
            q: &q,
            loss: w.air.loss(f) * LN_10 / 10.,
            hz: f,
            bins: vec![vec![0.; bins]; w.s.receivers.len()],
            ledger: Default::default(),
        };
        for s in &w.s.sources {
            band.launch(s, b, n, &mut sampler, c)?;
        }
        let l = &band.ledger;
        let balance = l.launched_w
            - l.absorbed_w
            - l.air_w
            - l.escaped_w
            - l.order_limited_w
            - l.time_limited_w;
        let residual = balance.abs() / l.launched_w.max(1e-30);
        if residual > 1e-8 {
            return Err(format!("numeric: ray energy ledger residual {residual}"));
        }
        if l.order_limited_w + l.time_limited_w > 0.05 * l.launched_w {
            c.warn("more than 5% emitted ray power remains at cutoff");
        }
        let rx=band.bins.iter().zip(&w.s.receivers).map(|(h,r)|{
            let e=h.iter().sum::<f64>();
            if e==0.{c.warn("no receiver hits in one or more bins summed over the full gate: not a demonstrated acoustic null")}
            json!({"receiver":r.id,"mean_square_pa2":e,"spl_z_db":spl(e),"by_arrival_pa2":h})
        }).collect::<Vec<_>>();
        results.push(
            json!({"hz":f,"power_ledger":l,"relative_balance_residual":residual,"receivers":rx}),
        );
    }
    Ok(
        json!({"rays_per_source_frequency":n,"order":q.order,"radius_m":q.radius_m,"sampling":q.sampling,"bin_s":q.bin_s,
         "skip_specular_through":q.skip_specular_through,"bands":results}),
    )
}
