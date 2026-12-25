use super::*;
use serde::Deserialize;
use serde_json::{Value, json};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Hybrid {
    pub transport: rays::RayQuery,
    pub image_order: usize,
}
pub fn hybrid(mut q: Hybrid, c: &Context) -> Result<Value> {
    let t = &mut q.transport;
    let s = &t.scene;
    if t.skip_specular_through.is_some()
        || t.order < q.image_order
        || s.room.open
        || !s.room.partitions.is_empty()
        || !s.room.screens.is_empty()
        || s.sources
            .iter()
            .any(|a| a.shared() > 0. || !a.dsp.is_empty() || a.delay_s != 0.)
    {
        return Err("hybrid requires independent undelayed sources, closed room without internal transmission, ray order >= image order and automatic exclusion".into());
    }
    let m = solver::Model::new(
        s,
        solver::Settings {
            method: solver::Method::Geometric,
            order: Some(q.image_order),
            paths: true,
            ..Default::default()
        },
        c,
    )?;
    let mut early = vec![];
    for r in &s.receivers {
        let p = m.at(r, c)?;
        if p.geometry_by_source
            .as_ref()
            .ok_or("missing geometry")?
            .iter()
            .flat_map(|a| &a.paths)
            .any(|p| p.distance_m >= m.w.air.speed_m_s * t.duration_s)
        {
            return Err("ray time horizon shorter than image response".into());
        }
        early.push(
            p.bands
                .iter()
                .map(|b| b.mean_square_pa2)
                .collect::<Vec<_>>(),
        );
    }
    t.skip_specular_through = Some(q.image_order);
    let mut y = rays::calculate(q.transport, c)?;
    for (b, band) in y["bands"]
        .as_array_mut()
        .ok_or("missing bands")?
        .iter_mut()
        .enumerate()
    {
        for (r, row) in band["receivers"]
            .as_array_mut()
            .ok_or("missing receivers")?
            .iter_mut()
            .enumerate()
        {
            let total = early[r][b] + row["mean_square_pa2"].as_f64().ok_or("invalid residual")?;
            if !total.is_finite() {
                return Err("numeric: hybrid overflow".into());
            }
            row["image_pa2"] = json!(early[r][b]);
            row["combined_pa2"] = json!(total);
            row["combined_z_db"] = json!(numeric::spl(total));
        }
    }
    c.used("disjoint image and stochastic residual");
    c.limit("Image pressures coherent per source. Ray residual assumes random phase and finite receiver volume. Arrival bins contain residual only; no synthesized phase.");
    Ok(y)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Candidate {
    pub surface: String,
    pub label: String,
    pub database_id: Option<String>,
    pub confirmed: bool,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Import {
    pub scene: Scene,
    pub candidates: Vec<Candidate>,
}
pub fn review(q: Import, c: &Context) -> Result<Value> {
    let w = geo::World::new(&q.scene, c)?;
    let mut suggestions = vec![];
    for x in q.candidates {
        numeric::text(&x.label, "candidate label")?;
        if !w.faces.iter().any(|f| f.poly.id == x.surface) {
            return Err("unknown face".into());
        }
        let eligible = q
            .scene
            .materials
            .iter()
            .find(|m| Some(&m.id) == x.database_id.as_ref())
            .is_some_and(|m| m.evidence.reviewed && x.confirmed);
        suggestions.push(json!({"surface":x.surface,"label":x.label,"material":x.database_id,"eligible_for_review":eligible}));
    }
    c.limit("Visual labels are annotations only. Database and confirmation assertions require independent review.");
    Ok(json!({"geometry":w.audit(),"annotations":suggestions}))
}
