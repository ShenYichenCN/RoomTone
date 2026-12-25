use serde::{Deserialize, Serialize};
use std::collections::HashSet;
pub type V = [f64; 3];
pub const HZ: [u32; 3] = [125, 1000, 4000];
pub const FACES: [(usize, bool); 6] = [
    (0, false),
    (0, true),
    (1, true),
    (1, false),
    (2, false),
    (2, true),
];
pub const SCHEMA: &str = "roomtone.scene/1.0";
pub type Answer<T> = Result<T, String>;
macro_rules! data {
 ($name:ident { $($(#[$a:meta])* $k:ident : $v:ty),* $(,)? })=>{
 #[derive(Clone,Debug,Serialize,Deserialize)]
 #[serde(deny_unknown_fields)]
 pub struct $name { $($(#[$a])* pub $k:$v),* }
 };
}
data!(Scene {schema:String,room:Room,materials:Vec<Material>,sources:Vec<Source>,receivers:Vec<Receiver>,screens:Vec<Screen>,grid:Option<Grid>,algorithms:Vec<String>,threads:usize,
#[serde(skip_serializing_if="Option::is_none")] physics:Option<Physics>});
pub const SCHEMA11: &str = "roomtone.scene/1.1";
data!(Physics { air_mode:String, humidity_pct:f64, pressure_kpa:f64, patches:Vec<Patch> });
data!(Patch {
    id: String,
    face: usize,
    center: [f64; 2],
    size: [f64; 2],
    material: String
});
pub fn uv_axes(face: usize) -> [usize; 2] {
    match face {
        0 | 1 => [1, 2],
        2 | 3 => [0, 2],
        _ => [0, 1],
    }
}
data!(Room {
    shape: String,
    size: V,
    temperature_c: f64,
    air_db_m: V,
    walls: [String; 6]
});
data!(Material {
    id: String,
    name: String,
    alpha: V,
    scatter: f64,
    tl_db: V,
    kind: String,
    origin: String,
    confidence: f64,
    #[serde(skip_serializing_if="Option::is_none")] conditions:Option<String>
});
data!(Device {
    pattern: String,
    yaw: f64,
    pitch: f64,
    horizontal: V,
    vertical: V,
    origin: String
});
data!(Source {
    id: String,
    pos: V,
    device: Device,
    level_db: f64,
    spectrum_db: V
});
data!(Receiver {
    id: String,
    pos: V,
    device: Device
});
data!(Screen {
    id: String,
    pos: V,
    size: V,
    yaw: f64,
    material: String
});
data!(Grid {
    plane: String,
    fixed: f64,
    n: usize
});
data!(Mesh {
    vertices: [V; 8],
    edges: [[usize; 2]; 12],
    faces: [[usize; 4]; 6]
});
impl Room {
    pub fn mesh(&self) -> Mesh {
        let [x, y, z] = self.size;
        Mesh {
            vertices: [
                [0., 0., 0.],
                [x, 0., 0.],
                [x, y, 0.],
                [0., y, 0.],
                [0., 0., z],
                [x, 0., z],
                [x, y, z],
                [0., y, z],
            ],
            edges: [
                [0, 1],
                [1, 2],
                [2, 3],
                [3, 0],
                [4, 5],
                [5, 6],
                [6, 7],
                [7, 4],
                [0, 4],
                [1, 5],
                [2, 6],
                [3, 7],
            ],
            faces: [
                [0, 4, 7, 3],
                [1, 2, 6, 5],
                [3, 7, 6, 2],
                [0, 1, 5, 4],
                [0, 3, 2, 1],
                [4, 5, 6, 7],
            ],
        }
    }
}
impl Grid {
    pub fn axes(&self) -> Answer<[usize; 3]> {
        match self.plane.as_str() {
            "xy" => Ok([0, 1, 2]),
            "xz" => Ok([0, 2, 1]),
            "yz" => Ok([1, 2, 0]),
            _ => Err("grid.plane 仅支持 xy / xz / yz".into()),
        }
    }
    pub fn point(&self, size: V, i: usize) -> V {
        let [u, v, w] = self.axes().expect("validated plane");
        let mut pos = [0.; 3];
        pos[w] = self.fixed;
        for (a, k) in [(u, i % self.n), (v, i / self.n)] {
            pos[a] = (0.15 + k as f64 / (self.n - 1) as f64 * (size[a] - 0.3)).min(size[a] - 0.15);
        }
        pos
    }
}
pub fn range(x: f64, lo: f64, hi: f64, label: &str) -> Answer<()> {
    if x.is_finite() && (lo..=hi).contains(&x) {
        Ok(())
    } else {
        Err(format!("{label} 值 {x} 超出 {lo} 至 {hi}"))
    }
}
fn trip(values: V, lo: f64, hi: f64, label: &str) -> Answer<()> {
    for x in values {
        range(x, lo, hi, label)?;
    }
    Ok(())
}
fn text(s: &str) -> bool {
    !s.trim().is_empty() && s.len() <= 256 && !s.chars().any(char::is_control)
}
impl Device {
    fn validate(&self) -> Answer<()> {
        if !matches!(
            self.pattern.as_str(),
            "omni" | "cardioid" | "super" | "speaker"
        ) || !text(&self.origin)
        {
            return Err("设备指向性或来源无效".into());
        }
        range(self.yaw, -360., 360., "yaw")?;
        range(self.pitch, -90., 90., "pitch")?;
        trip(self.horizontal, 10., 170., "水平覆盖角")?;
        trip(self.vertical, 10., 170., "垂直覆盖角")
    }
}
impl Scene {
    pub fn material(&self, id: &str) -> Option<&Material> {
        self.materials.iter().find(|m| m.id == id)
    }
    pub fn validate(&self) -> Answer<()> {
        if self.room.shape != "box"
            || !matches!(
                (self.schema.as_str(), self.physics.is_some()),
                (SCHEMA, false) | (SCHEMA11, true)
            )
        {
            return Err("仅支持 box，scene/1.0 无 physics，scene/1.1 必须含 physics".into());
        }
        if let Some(env) = &self.physics {
            range(env.humidity_pct, 0., 100., "相对湿度 %")?;
            range(env.pressure_kpa, 80., 110., "气压 kPa")?;
            if !matches!(env.air_mode.as_str(), "auto" | "fixed" | "off") {
                return Err("air_mode 应为 auto / fixed / off".into());
            }
            if env.patches.len() > 96 {
                return Err("贴片超过 96".into());
            }
            for patch in &env.patches {
                if patch.face >= 6 || self.material(&patch.material).is_none() {
                    return Err("贴片面号或材料无效".into());
                }
                for (i, a) in uv_axes(patch.face).into_iter().enumerate() {
                    let n = self.room.size[a];
                    range(patch.size[i], 0.001, n + 1e-9, "贴片尺寸 m")?;
                    let h = patch.size[i] * 0.5;
                    range(patch.center[i], h - 1e-9, n - h + 1e-9, "贴片中心 m")?;
                }
            }
        } else if self.algorithms.iter().any(|v| {
            matches!(
                v.as_str(),
                crate::algorithm::IMAGE2 | crate::algorithm::IMAGE3 | crate::algorithm::IMAGE4
            )
        }) {
            return Err("二至四阶反射需要 scene/1.1".into());
        }
        if !(1..=16).contains(&self.sources.len())
            || !(1..=1024).contains(&self.receivers.len())
            || self.screens.len() > 24
            || self.materials.len() > 64
            || !(1..=8).contains(&self.threads)
        {
            return Err("限 1–16 源、1–1024 听点、24 块隔断、64 种材料、1–8 线程".into());
        }
        let mut ids = HashSet::new();
        for id in self
            .materials
            .iter()
            .map(|v| &v.id)
            .chain(self.sources.iter().map(|v| &v.id))
            .chain(self.receivers.iter().map(|v| &v.id))
            .chain(self.screens.iter().map(|v| &v.id))
            .chain(
                self.physics
                    .iter()
                    .flat_map(|e| e.patches.iter())
                    .map(|p| &p.id),
            )
        {
            if id.is_empty()
                || id.len() > 48
                || !id
                    .bytes()
                    .all(|x| x.is_ascii_alphanumeric() || x == b'-' || x == b'_')
                || !ids.insert(id)
            {
                return Err(format!("ID 重复或格式不符 {id:.48}"));
            }
        }
        let size = self.room.size;
        for (a, d) in size.iter().enumerate() {
            range(*d, 1., if a == 2 { 20. } else { 60. }, "房间尺寸 m")?;
        }
        range(self.room.temperature_c, -10., 40., "温度 °C")?;
        trip(self.room.air_db_m, 0., 5., "空气衰减 dB/m")?;
        for m in &self.materials {
            if m.conditions
                .as_ref()
                .is_some_and(|c| self.physics.is_none() || !text(c))
                || !text(&m.name)
                || !text(&m.origin)
                || !matches!(
                    m.kind.as_str(),
                    "measured" | "manufacturer" | "theory" | "estimated"
                )
            {
                return Err("材料名、来源或证据类型无效".into());
            }
            trip(m.alpha, 0., 0.98, "吸声系数")?;
            range(m.scatter, 0., 1., "散射")?;
            range(m.confidence, 0., 1., "来源可信度")?;
            trip(m.tl_db, 0., 120., "隔断透射损失 dB")?;
        }
        for id in self
            .room
            .walls
            .iter()
            .chain(self.screens.iter().map(|s| &s.material))
        {
            if self.material(id).is_none() {
                return Err(format!("找不到材料 {id:.48}"));
            }
        }
        for s in &self.screens {
            trip(s.size, 0.001, 100., "隔断尺寸")?;
            range(s.yaw, -360., 360., "隔断 yaw")?;
            let (sin, cos) = s.yaw.to_radians().sin_cos();
            let [x, y, z] = s.size;
            let ext = [
                cos.abs() * x + sin.abs() * y,
                sin.abs() * x + cos.abs() * y,
                z,
            ];
            for a in 0..3 {
                range(
                    s.pos[a],
                    ext[a] * 0.5 - 1e-10,
                    size[a] - ext[a] * 0.5 + 1e-10,
                    "旋转后隔断中心 m",
                )?;
            }
        }
        for (id, pos, dev) in self
            .sources
            .iter()
            .map(|s| (&s.id, s.pos, &s.device))
            .chain(self.receivers.iter().map(|s| (&s.id, s.pos, &s.device)))
        {
            dev.validate()?;
            for i in 0..3 {
                range(
                    pos[i],
                    0.15,
                    size[i] - 0.15,
                    &format!("{id} 的 {} 坐标 m", ["X", "Y", "Z"][i]),
                )?;
            }
            if self.screens.iter().any(|s| s.inside(pos)) {
                return Err(format!("{id} 位于隔断内部或表面，请移动点位"));
            }
        }
        for s in &self.sources {
            range(s.level_db, -120., 120., "声源相对增益")?;
            trip(s.spectrum_db, -60., 60., "频带增益")?;
        }
        if let Some(g) = &self.grid {
            let [_, _, w] = g.axes()?;
            if !(5..=201).contains(&g.n) {
                return Err("切片每轴采样数为 5–201".into());
            }
            range(g.fixed, 0.15, size[w] - 0.15, "切片坐标")?;
        }
        if self.receivers.len() * self.sources.len() > 4096 {
            return Err("显式源点组合超过 4096".into());
        }
        let plan = crate::algorithm::plan(&self.algorithms)?;
        if plan.len() >= 4
            && (self.sources.len() * self.receivers.len() > 192
                || self
                    .grid
                    .as_ref()
                    .is_some_and(|g| g.n * g.n * self.sources.len() > 50000))
        {
            return Err("高阶预算超限，显式组合最多 192，网格点 × 源最多 50000".into());
        }
        if plan.len() == 3
            && (self.sources.len() * self.receivers.len() > 1024
                || self
                    .grid
                    .as_ref()
                    .is_some_and(|g| g.n * g.n * self.sources.len() > 180000))
        {
            return Err("二阶预算超限，显式组合最多 1024，网格点 × 源最多 180000".into());
        }
        trip(self.environment().air_db_m, 0., 5., "派生空气衰减")?;
        Ok(())
    }
}
