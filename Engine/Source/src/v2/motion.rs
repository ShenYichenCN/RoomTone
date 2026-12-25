use super::*;
use serde::Deserialize;
use serde_json::{Value, json};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Direction {
    pub front_left_up: Point,
    pub ears: Vec<[C; 2]>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Head {
    pub reference: String,
    pub hz: Vec<f64>,
    pub max_angle_deg: f64,
    pub directions: Vec<Direction>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Frame {
    pub time_s: f64,
    pub sources: Vec<device::Source>,
    pub receivers: Vec<device::Receiver>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Motion {
    pub model: solver::Solve,
    pub frames: Vec<Frame>,
    pub hrtf: Option<Head>,
}
pub fn render(mut q: Motion, c: &Context) -> Result<Value> {
    let s = &mut q.model.scene;
    let settings = &mut q.model.settings;
    if settings.method == solver::Method::Modal || !settings.regions.is_empty() {
        return Err("directional rendering requires geometric paths".into());
    }
    settings.method = solver::Method::Geometric;
    settings.paths = true;
    let mut prev = -1.;
    numeric::count(q.frames.len(), 1, 1024, "frame count")?;
    let size = [
        q.frames.len(),
        s.sources.len(),
        s.receivers.len(),
        s.hz.len(),
    ]
    .into_iter()
    .fold(1usize, usize::saturating_mul);
    if size > 100000 {
        return Err("budget: split spatial sequence".into());
    }
    c.memory(size * 4096)?;
    if let Some(h) = &q.hrtf {
        numeric::text(&h.reference, "HRTF source")?;
        numeric::scalar(h.max_angle_deg, 0., 180., "maximum mismatch")?;
        if h.hz != s.hz
            || h.directions.is_empty()
            || h.directions.iter().any(|d| {
                !numeric::finite(d.front_left_up)
                    || (numeric::norm(d.front_left_up) - 1.).abs() > 1e-7
                    || d.ears.len() != s.hz.len()
                    || d.ears.iter().flatten().any(|z| !z.is_finite())
            })
        {
            return Err("invalid HRTF grid or direction".into());
        }
        c.source(&h.reference);
        c.limit("HRTF supplied by caller, nearest measured direction without interpolation");
    }
    c.limit("Frozen poses without Doppler. FOA is far-field ACN/SN3D. Ear transfer excludes receiver DSP.");
    c.used("path-resolved spatial snapshots");
    let mut output = vec![];
    let mut worst = 0f64;
    for frame in q.frames {
        if frame.time_s < 0.
            || frame.time_s <= prev
            || !frame
                .sources
                .iter()
                .map(|x| &x.id)
                .eq(s.sources.iter().map(|x| &x.id))
            || !frame
                .receivers
                .iter()
                .map(|x| &x.id)
                .eq(s.receivers.iter().map(|x| &x.id))
        {
            return Err("invalid timestamp or changed channel identity".into());
        }
        prev = frame.time_s;
        s.sources = frame.sources;
        s.receivers = frame.receivers;
        let m = solver::Model::new(s, settings.clone(), c)?;
        let mut rows = vec![];
        for r in &s.receivers {
            let solved = m.at(r, c)?;
            let paths = solved.geometry_by_source.ok_or("missing paths")?;
            for (j, a) in s.sources.iter().enumerate() {
                let mut foa = vec![[C::default(); 4]; s.hz.len()];
                let mut ears = q.hrtf.as_ref().map(|_| vec![[C::default(); 2]; s.hz.len()]);
                for p in &paths[j].paths {
                    let [x, y, z] = r.pose.local(p.arrival);
                    c.work(
                        s.hz.len() as u64
                            + q.hrtf.as_ref().map_or(0, |h| h.directions.len() as u64),
                    )?;
                    let dir = if let Some(h) = &q.hrtf {
                        let (cos, d) = h
                            .directions
                            .iter()
                            .map(|d| {
                                (
                                    d.front_left_up
                                        .iter()
                                        .zip([x, y, z])
                                        .map(|(u, v)| u * v)
                                        .sum::<f64>(),
                                    d,
                                )
                            })
                            .max_by(|a, b| a.0.total_cmp(&b.0))
                            .ok_or("empty grid")?;
                        let angle = cos.clamp(-1., 1.).acos().to_degrees();
                        if angle > h.max_angle_deg + 1e-6 {
                            return Err("HRTF directional coverage exceeded".into());
                        }
                        worst = worst.max(angle);
                        Some(d)
                    } else {
                        None
                    };
                    for (b, &f) in s.hz.iter().enumerate() {
                        let part = p.response(&m.w, f)?
                            * solver::pattern(s.profile(&a.profile), &a.pose, p.departure, f);
                        for (v, k) in foa[b].iter_mut().zip([1., y, z, x]) {
                            *v += part * k
                        }
                        if let (Some(e), Some(d)) = (&mut ears, dir) {
                            for k in 0..2 {
                                e[b][k] += part * d.ears[b][k]
                            }
                        }
                    }
                }
                if foa
                    .iter()
                    .flatten()
                    .chain(ears.iter().flatten().flatten())
                    .any(|z| !z.is_finite())
                {
                    return Err("spatial overflow".into());
                }
                rows.push(
                    json!({"source":a.id,"receiver":r.id,"foa_wyzx_per_m":foa,"lr_per_m":ears}),
                );
            }
        }
        output.push(json!({"time_s":prev,"channels":rows}));
    }
    Ok(json!({"hz":s.hz,"frames":output,"worst_angle_deg":q.hrtf.map(|_|worst)}))
}
