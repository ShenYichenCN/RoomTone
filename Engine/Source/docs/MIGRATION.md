# 1.0.1 历史承接表

以下保留上一版的规划背景。1.0.3 实际范围见 README、KNOWN_ISSUES 以及交付包 Compatibility/FEATURE_MIGRATION_MATRIX.tsv。
原路径均相对 RoomTone/05-研发与交付/RoomTone-300-Final/release-3.0.0/clean。表中项目同时含已有能力与用户长期方向，文件存在仅作为后续审计入口。没有证据表明原版已完整交付的方向不列为成熟功能。继续保留原程序和文件。

|能力|已有线索|1.0.1 范围|下次迁移验收|
|---|---|---|---|
|三维空间编辑|src/spatial-view.js、scene-model.js|只支持二维编辑和三向投影|三轴拾取、遮挡和墙面 UV 往返一致|
|音频导入与试听|audio-codec.js、long-audio.js、long-play.js|未迁入音频|格式、时长、声道和原始 PCM 校验|
|实时空间音频|live-audio.js、long-render.js|无实时输出|变动轨迹、块间过渡和设备延迟实录|
|脉冲响应|ir-tools.js、engine.js|仅展示独立路径延时|校准直达起点、采样率、衰减及导出|
|完整频响|acoustic-lab.js、decay-ui.js|三中心带独立能量|复数频响、参考信号、窗口和相位约定|
|多轨时间线|pcm-timeline.js、studio.js，TRK-01 规划|多个点声源，无多轨时间线|对齐、静音、采样率与离线导出|
|工程草稿|drafts.js、recovery.js|按本机浏览器来源保存一份有效草稿|跨会话版本、冲突处理和多草稿恢复|
|测量叠加|measurement-ui.js、onset-review.js|公开数据离线再分析|记录时钟、坐标、原始激励和误差条|
|材料数据库|materials/registry.json、numeric-flat-v1.json|场景内最多 64 种材料|许可、背腔、安装、证据版本与原始频带匹配|
|设备与覆盖|coverage.js、beam-ui.js、DEV-01|方向、分带覆盖、来源|设备标定、版本、极图插值和缺带策略|
|新手与专业模式|app.html、UX-02 规划|统一工作台、示例和读图说明|预设与专业参数同源往返|
|解释与建议|BACKLOG.tsv 中长期方向|只有确定性数值和路径解释|证据引用、置信约束、无依据时拒绝建议|

## 旧格式边界
原项目通过 reference/project-codec.js 与 scene-model.js 验证。只读转换启用的源、主听点、位置和指向、房间气象、屏障 TL、面吸声与逐面散射、贴片投影。重排对象 ID，不保留自定义录音、额外探针、陈设、旧路径可视化、晚声模型或二阶以上反射。gap 和厚度不改变贴片投影。原吸声与散射的证据类型缺失时置 estimated。不能回写 .roomtone。V1 关闭空气，V2 按原开关和气象交 Rust 计算。原文件太大、无启用源、对象超界、素材数或预算溢出时拒绝。验证范围是 reference/legacy 下 8 个原样例。
