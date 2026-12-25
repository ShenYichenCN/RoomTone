//! Frequency/region ownership and cross-spectral summation.
//! Source phase is preserved within each propagation channel. Independent
//! residuals and mutually incoherent source groups combine only in Pa².
use super::{
    device::{Drive, Pattern, Profile, Receiver, Source},
    geo::World,
    numeric::*,
    paths::{Paths, Search},
    *,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
#[derive(Copy, Clone, Default, Serialize, Deserialize, Debug, Eq, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Method {
    #[default]
    Auto,
    Geometric,
    Modal,
}
#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Region {
    pub name: String,
    pub min_m: Point,
    pub max_m: Point,
    pub method: Method,
    #[serde(default)]
    pub order: Option<usize>,
}
#[derive(Clone, Default, Serialize, Deserialize, Debug)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub method: Method,
    pub order: Option<usize>,
    pub search: Search,
    pub diffraction: bool,
    pub crossover_hz: Option<f64>,
    pub regions: Vec<Region>,
    pub paths: bool,
    pub compare: bool,
}
impl Settings {
    fn check(&self, w: &World) -> Result<()> {
        count(self.regions.len(), 0, 128, "regions")?;
        if let Some(f) = self.crossover_hz {
            scalar(f, 1., 10000., "crossover_hz")?
        }
        let lattice = w.s.room.walls.is_some()
            && w.s.room.partitions.is_empty()
            && self.search == Search::Auto;
        for n in self
            .order
            .iter()
            .chain(self.regions.iter().filter_map(|r| r.order.as_ref()))
        {
            count(*n, 0, if lattice { 24 } else { 8 }, "order")?
        }
        for (i, r) in self.regions.iter().enumerate() {
            identifier(&r.name)?;
            for a in 0..3 {
                scalar(r.min_m[a], 0., w.s.room.size_m[a], "region min")?;
                scalar(
                    r.max_m[a],
                    r.min_m[a] + 1e-6,
                    w.s.room.size_m[a],
                    "region max",
                )?;
            }
            for rr in &self.regions[..i] {
                if rr.name == r.name
                    || (0..3).all(|j| rr.min_m[j] < r.max_m[j] && rr.max_m[j] > r.min_m[j])
                {
                    return Err("duplicate or overlapping solver regions".into());
                }
            }
        }
        Ok(())
    }
    pub(crate) fn region(&self, p: Point) -> Option<&Region> {
        self.regions
            .iter()
            .find(|r| (0..3).all(|k| p[k] >= r.min_m[k] && p[k] < r.max_m[k]))
    }
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(deny_unknown_fields)]
pub struct Solve {
    pub scene: Scene,
    #[serde(default)]
    pub settings: Settings,
}
#[derive(Serialize, Debug, Clone)]
pub struct Channel {
    pub source: String,
    pub transfer_per_m: C,
    pub pressure_pa: C,
    pub equivalent_mic_pa: C,
    pub mic_v: Option<C>,
    pub first_arrival_s: Option<f64>,
    pub owner: &'static str,
    pub truncation_relative: Option<f64>,
    pub comparison_relative: Option<f64>,
    pub terms: usize,
}
#[derive(Serialize, Debug, Clone)]
pub struct Band {
    pub hz: f64,
    pub mean_square_pa2: f64,
    pub spl_z_db: Option<f64>,
    pub spl_a_db: Option<f64>,
    pub spl_c_db: Option<f64>,
    pub phase_rad: Option<f64>,
    pub groups_pa: BTreeMap<String, C>,
    pub independent_pa2: f64,
    pub indicated_mean_square_pa2: f64,
    pub voltage_rms: Option<f64>,
    pub channels: Vec<Channel>,
}
#[derive(Serialize, Debug)]
pub struct PointResult {
    pub receiver: String,
    pub pos_m: Point,
    pub region: Option<String>,
    pub order: usize,
    pub bands: Vec<Band>,
    pub distinct_tone_z_db: Option<f64>,
    pub distinct_tone_a_db: Option<f64>,
    pub distinct_tone_c_db: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub geometry_by_source: Option<Vec<Paths>>,
}
pub(crate) fn combine<'a>(
    sources: &[Source],
    pressures: impl Iterator<Item = &'a C>,
) -> (f64, f64, BTreeMap<String, C>) {
    let mut groups = BTreeMap::<String, C>::new();
    let mut residual = 0.;
    for (src, &p) in sources.iter().zip(pressures) {
        let g = src.shared();
        residual += (1. - g) * p.norm_sqr();
        if let Some(s) = &src.group
            && g > 0.
        {
            *groups.entry(s.clone()).or_default() += p * g.sqrt();
        }
    }
    (
        residual + groups.values().map(C::norm_sqr).sum::<f64>(),
        residual,
        groups,
    )
}
pub(crate) fn pattern(profile: Option<&Profile>, pose: &device::Pose, d: Point, f: f64) -> f64 {
    profile.map_or(1., |p| p.polar(f, pose.local(d)))
}
fn omni(p: Option<&Profile>) -> bool {
    p.is_none_or(|p| matches!(p.pattern, Pattern::Omni))
}
pub struct Model<'s> {
    pub(crate) w: World<'s>,
    pub(crate) settings: Settings,
    namespace: String,
    strength: Vec<Vec<C>>,
    modal: Vec<bool>,
    cut: f64,
    order: usize,
}
impl<'s> Model<'s> {
    pub fn new(s: &'s Scene, settings: Settings, c: &Context) -> Result<Self> {
        let w = World::new(s, c)?;
        settings.check(&w)?;
        let longest = s.room.size_m.iter().copied().fold(0., f64::max);
        let cut = settings
            .crossover_hz
            .unwrap_or((3. * w.air.speed_m_s / longest).min(250.));
        let modal =
            s.hz.iter()
                .map(|&f| modes::eligible(&w, f))
                .collect::<Vec<_>>();
        let mut order = settings
            .order
            .unwrap_or_else(|| c.options.level.pick([1, 2, 4]));
        if settings.order.is_none() && w.faces.len() > 12 {
            let est = w
                .faces
                .len()
                .saturating_pow(order as u32)
                .saturating_mul(s.receivers.len())
                .saturating_mul(s.sources.len());
            if est as u64 > c.options.max_work / 8 {
                order = if w.faces.len() > 128 { 1 } else { 2 };
                c.warn("complex boundary: automatic reflection order reduced under work budget")
            }
        }
        if settings.diffraction {
            c.limit("single opaque thin partition, shortest interior edge in shadow only; normalized half-plane Fresnel approximation, no wedge or multiple diffraction");
        }
        if settings.method == Method::Auto
            && s.hz.iter().zip(&modal).any(|(&f, &ok)| f <= cut && !ok)
            && !s.room.open
        {
            c.warn("low frequencies use geometric paths where exact rigid-box modal assumptions fail; standing waves may be missing");
        }
        let mut strength = Vec::new();
        c.memory(s.hz.len() * s.sources.len() * 32)?;
        for source in &s.sources {
            let profile = s.profile(&source.profile);
            let mut bands = Vec::with_capacity(s.hz.len());
            for (b, &f) in s.hz.iter().enumerate() {
                let mean = if let Some(p) = profile
                    && matches!(source.drive, Drive::AcousticW { .. })
                {
                    let n = c.options.level.pick([2048, 8192, 32768]);
                    c.work(n as u64)?;
                    let m = p.directivity_mean(f, n);
                    if matches!(p.pattern, Pattern::Horn { .. } | Pattern::Polar { .. }) {
                        let err = (p.directivity_mean(f, n / 2) - m).abs() / m.max(1e-30);
                        c.numerical(json!({"source":source.id,"hz":f,"polar_integral_relative_change":err,"directions":n}));
                        if err > 0.01 {
                            c.problem("sphere quadrature not converged within 1 percent")
                        }
                    }
                    if m < 1e-12 {
                        return Err("directivity integral too small".into());
                    }
                    c.limit("acoustic W is prescribed radiated power before source trim, response magnitude excluded; directivity normalized over sphere");
                    m
                } else {
                    1.
                };
                let db = source.spectrum_db.as_ref().map_or(0., |v| v[b]);
                bands.push(source.strength(f, w.air, mean, profile, db, s.sample_rate_hz)?);
            }
            strength.push(bands);
        }
        c.used("group-cross-spectrum@2");
        c.used("hybrid-owner@2");
        c.limit("one coherent owner per source/receiver/frequency; no independent diffuse tail added to complex pressure");
        c.limit("distinct_tone levels assume simultaneous orthogonal RMS tones; frequency sweeps must be read per bin");
        Ok(Self {
            namespace: hash(&(
                &s.room,
                &s.materials,
                settings.search,
                settings.diffraction,
                c.options.memory_mib,
            ))?,
            w,
            settings,
            strength,
            modal,
            cut,
            order,
        })
    }
    pub fn order(&self, p: Point) -> usize {
        self.settings
            .region(p)
            .and_then(|r| r.order)
            .unwrap_or(self.order)
    }
    fn path_kernel(
        &self,
        src: &Source,
        rx: &Receiver,
        f: f64,
        paths: &Paths,
    ) -> Result<(C, C, f64)> {
        let mut h = ZERO;
        let mut mic = ZERO;
        let mut last = ZERO;
        let tx = self.w.s.profile(&src.profile);
        let dev = self.w.s.profile(&rx.profile);
        let order = self.order(rx.pos_m);
        for p in &paths.paths {
            let part = p.response(&self.w, f)? * pattern(tx, &src.pose, p.departure, f);
            h += part;
            if order > 0 && p.reflections.len() == order {
                last += part
            }
            mic += part * pattern(dev, &rx.pose, p.arrival, f);
        }
        Ok((h, mic, last.norm() / h.norm().max(1e-15)))
    }
    pub(crate) fn trace(&self, s: &Source, rx: &Receiver, c: &Context) -> Result<Paths> {
        let n = self.order(rx.pos_m);
        if dist(s.pos_m, rx.pos_m) < 0.25 {
            c.warn("separation below 0.25 m; point radiators exclude near-field structure");
        }
        let key = hash(&(&self.namespace, s.pos_m, rx.pos_m, n))?;
        let paths = if let Some(p) = c.cache.and_then(|cache| cache.get(&key)) {
            c.work(1)?;
            c.hits.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            p
        } else {
            let fresh = paths::trace(
                &self.w,
                s.pos_m,
                rx.pos_m,
                n,
                self.settings.search,
                self.settings.diffraction,
                c,
            )?;
            if let Some(cache) = c.cache {
                cache.put(key, &fresh)
            }
            fresh
        };
        if paths.edge_excluded > 0 {
            c.warn("simultaneous reflection at box edge excluded as geometrically ambiguous");
        }
        if paths.paths.iter().any(|p| p.knife_edge_m.is_some()) {
            c.used("knife-edge-fresnel@2");
            c.problem("experimental single dominant knife edge")
        }
        if n == 0 || self.w.faces.is_empty() {
            c.used("direct@2")
        } else if self.settings.search == Search::Images {
            c.used("finite-images@2")
        } else if self.settings.search == Search::Auto
            && self.w.s.room.walls.is_some()
            && self.w.s.room.partitions.is_empty()
        {
            c.used("box-lattice@2")
        } else {
            c.used("clipped-beam@2")
        }
        Ok(paths)
    }
    pub fn at(&self, rx: &Receiver, c: &Context) -> Result<PointResult> {
        let s = self.w.s;
        let sf = s.sample_rate_hz;
        let dev = s.profile(&rx.profile);
        let region = self.settings.region(rx.pos_m);
        let method = region.map_or(self.settings.method, |r| r.method);
        let order = self.order(rx.pos_m);
        let mut geometry = vec![];
        let mut channels: Vec<Vec<Channel>> =
            s.hz.iter()
                .map(|_| Vec::with_capacity(s.sources.len()))
                .collect();
        for (index, src) in s.sources.iter().enumerate() {
            let tx = s.profile(&src.profile);
            if dist(src.pos_m, rx.pos_m) < 1e-4 {
                return Err("coincident probe and source".into());
            }
            let omni_pair = omni(tx) && omni(dev);
            let can_wave = |b: usize| omni_pair && self.modal[b];
            let choose = |b: usize| match method {
                Method::Geometric => false,
                Method::Auto => s.hz[b] <= self.cut && can_wave(b),
                Method::Modal => true,
            };
            if method == Method::Modal && (0..s.hz.len()).any(|i| !can_wave(i)) {
                return Err(
                    "unsupported: modal pressure requires rigid empty box and omni source/receiver"
                        .into(),
                );
            }
            if method == Method::Auto && !omni_pair && s.hz[0] <= self.cut && !s.room.open {
                c.warn("directional device requires geometric owner at low frequency")
            }
            let need =
                self.settings.paths || self.settings.compare || (0..s.hz.len()).any(|i| !choose(i));
            let mut rays = if need {
                Some(self.trace(src, rx, c)?)
            } else {
                None
            };
            for (b, &f) in s.hz.iter().enumerate() {
                c.check()?;
                let mut comparison = None;
                let mut wave = None;
                if choose(b) || (self.settings.compare && can_wave(b)) {
                    match modes::green(&self.w, src.pos_m, rx.pos_m, f, c) {
                        Ok((v, d, n)) => {
                            c.used("screened-neumann@2");
                            if d > c.options.level.pick([0.15, 0.05, 0.02]) {
                                c.problem("modal refinement change exceeds requested tolerance")
                            }
                            wave = Some((v, d, n));
                        }
                        Err(e)
                            if method != Method::Modal
                                && c.options.allow_fallback
                                && (e.starts_with("nonconvergence:")
                                    || e.starts_with("budget: modal")) =>
                        {
                            c.problem(&format!(
                                "{e}; geometric owner retained, no wave accuracy claim"
                            ));
                        }
                        Err(e) => return Err(e),
                    }
                }
                let use_wave = choose(b) && wave.is_some();
                let mut geom = None;
                if !use_wave || self.settings.compare {
                    if rays.is_none() {
                        rays = Some(self.trace(src, rx, c)?)
                    }
                    let paths = rays.as_ref().unwrap();
                    c.work((paths.paths.len() * (1 + order)) as u64)?;
                    let g = self.path_kernel(src, rx, f, paths)?;
                    if let Some((v, _, _)) = wave {
                        comparison = Some((v - g.0).norm() / v.norm().max(1e-15));
                    }
                    geom = Some(g)
                }
                let (h, mic_h, owner, change, terms, arrival) = if use_wave {
                    let (v, d, n) = wave.unwrap();
                    (
                        v,
                        v,
                        "modal",
                        Some(d),
                        n,
                        Some(dist(src.pos_m, rx.pos_m) / self.w.air.speed_m_s),
                    )
                } else {
                    let (v, m, d) = geom.unwrap();
                    let pp = &rays.as_ref().unwrap().paths;
                    let t = pp
                        .iter()
                        .map(|p| p.distance_m / self.w.air.speed_m_s)
                        .min_by(f64::total_cmp);
                    (v, m, "geometric", (order > 0).then_some(d), pp.len(), t)
                };
                let strength = self.strength[index][b];
                let p = h * strength;
                let m = mic_h
                    * strength
                    * dev.map_or(ONE, |d| d.on_axis(f))
                    * device::chain(&rx.dsp, f, sf);
                if !p.is_finite() || !m.is_finite() || p.norm() > 1e80 || m.norm() > 1e80 {
                    return Err("numeric: invalid transfer response".into());
                }
                if p != ZERO && p.norm_sqr() == 0. {
                    c.problem("pressure energy underflow");
                }
                channels[b].push(Channel {
                    source: src.id.clone(),
                    transfer_per_m: h,
                    pressure_pa: p,
                    equivalent_mic_pa: m,
                    mic_v: dev.and_then(|v| v.sensitivity_v_pa).map(|k| k * m),
                    first_arrival_s: arrival.map(|t| t + src.delay_s),
                    owner,
                    truncation_relative: change,
                    comparison_relative: comparison,
                    terms,
                });
            }
            if self.settings.paths {
                geometry.push(rays.unwrap())
            }
        }
        let mut totals = [0.; 3];
        let mut bands = Vec::with_capacity(s.hz.len());
        for (&f, channels) in s.hz.iter().zip(channels) {
            let (e, res, groups) = combine(&s.sources, channels.iter().map(|ch| &ch.pressure_pa));
            let indicated = combine(&s.sources, channels.iter().map(|ch| &ch.equivalent_mic_pa)).0;
            let phase = if channels.len() == 1 {
                Some(channels[0].pressure_pa.arg())
            } else if groups.len() == 1 && res == 0. {
                Some(groups.values().next().unwrap().arg())
            } else {
                None
            };
            let power = [e, e * weight(f, "a")?, e * weight(f, "c")?];
            for (x, y) in totals.iter_mut().zip(power) {
                *x += y
            }
            bands.push(Band {
                hz: f,
                mean_square_pa2: e,
                spl_z_db: spl(e),
                spl_a_db: spl(power[1]),
                spl_c_db: spl(power[2]),
                phase_rad: phase.filter(|_| e > 0.),
                groups_pa: groups,
                independent_pa2: res,
                indicated_mean_square_pa2: indicated,
                voltage_rms: dev
                    .and_then(|v| v.sensitivity_v_pa)
                    .map(|x| indicated.sqrt() * x),
                channels,
            });
        }
        Ok(PointResult {
            receiver: rx.id.clone(),
            pos_m: rx.pos_m,
            region: region.map(|r| r.name.clone()),
            order,
            bands,
            distinct_tone_z_db: spl(totals[0]),
            distinct_tone_a_db: spl(totals[1]),
            distinct_tone_c_db: spl(totals[2]),
            geometry_by_source: self.settings.paths.then_some(geometry),
        })
    }
    pub fn solve(&self, c: &Context) -> Result<Value> {
        let s = self.w.s;
        c.memory(
            s.receivers
                .len()
                .saturating_mul(s.hz.len())
                .saturating_mul(2048 + 1600 * s.sources.len()),
        )?;
        if self.settings.paths {
            let n = self.settings.order.unwrap_or(self.order).max(
                self.settings
                    .regions
                    .iter()
                    .filter_map(|r| r.order)
                    .max()
                    .unwrap_or(0),
            );
            let bound = if s.room.walls.is_some() && s.room.partitions.is_empty() {
                (1..=n).map(|k| 4 * k * k + 2).sum::<usize>() + 1
            } else {
                (0..=n)
                    .map(|k| self.w.faces.len().saturating_pow(k as u32))
                    .fold(0usize, usize::saturating_add)
            };
            let estimate = (s.sources.len() * s.receivers.len())
                .saturating_mul(bound.min(100000))
                .saturating_mul(800 + n * 480);
            c.memory(estimate)?;
        }
        let receivers = &s.receivers;
        c.begin(receivers.len());
        let mut results = vec![];
        let workers = c.options.parallelism().min(receivers.len());
        std::thread::scope(|scope| -> Result<()> {
            let mut threads = vec![];
            for part in receivers.chunks(receivers.len().div_ceil(workers)) {
                let run = move || {
                    part.iter()
                        .map(|rx| {
                            c.check()?;
                            let v = self.at(rx, c)?;
                            c.step(1);
                            val(v)
                        })
                        .collect::<Result<Vec<_>>>()
                };
                if workers == 1 {
                    results.extend(run()?)
                } else {
                    threads.push(scope.spawn(run))
                }
            }
            for t in threads {
                results.extend(t.join().map_err(|_| "runtime: point worker panic")??)
            }
            Ok(())
        })?;
        let mut out = json!({"air":self.w.air,"database_versions":s.db_versions(),"crossover_hz":self.cut,"workers":workers,
             "material_order":s.materials.iter().map(|m|&m.id).collect::<Vec<_>>(),"settings":self.settings});
        out["receivers"] = Value::Array(results);
        Ok(out)
    }
}
pub fn solve(q: Solve, c: &Context) -> Result<Value> {
    Model::new(&q.scene, q.settings, c)?.solve(c)
}
