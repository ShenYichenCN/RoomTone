# 数据协议与本地 API · 1.1 Experimental

## 兼容性

HTTP 主路径仍是 /v1。1.0 场景继续输出 roomtone.result/1.0，不序列化新增派生量、逐反射命中和逐源能量。1.1 场景用 roomtone.scene/1.1，输出 roomtone.result/1.1。版本字符串精确匹配，结构拒绝未知键。新增结果键需由客户端容忍，未知场景版本不自动降级。旧版不读 1.1。旧 Rust 源码若用结构体字面量必须补可选字段。C ABI 号独立，仍为 0x00010000。

## 输入

UTF-8 JSON，参考 examples/screen.json 与 examples/patches.json。除注明可缺省者，字段全部必填。拒绝非有限数值、溢出和越界。除科学记数法舍入至 f64 外，求解不自动修补用户输入。极小能量下溢至 0，零功率在 Web 显示 −∞。频率固定三元组，禁止任意采样频率或不完整频带。坐标、轴向、角度、各算法的真实用途见 ARCHITECTURE.md。

|对象|类型、范围和语义|
|---|---|
|schema|roomtone.scene/1.0 或 roomtone.scene/1.1|
|room|shape 为 box，size=[X,Y,Z]，X/Y 各 1–60，Z 1–20 m。temperature_c 为 −10 至 40 °C。air_db_m 三元组 0–5 dB/m，1.0 恒固定，1.1 非 fixed 时仅作备用。walls 为六个材料 ID，顺序 X0、Xmax、Ymax、Y0、Z0、Zmax|
|physics|1.1 必填，1.0 不启用。air_mode 为 auto、off 或 fixed。humidity_pct 0–100%，pressure_kpa 80–110 kPa，三模式均需合法气象值。patches 可为空，最多 96 个|
|patch|id、face 整数 0–5、center=[u,v]、size=[宽,高]、material。UV 分别为 YZ、XZ、XY，单位 m，矩形不越界，每边至少 0.001 m。优先序为数组顺序，末项优先|
|materials|最多 64 条。id、name、origin、kind、confidence 0–1、alpha 三元组 0–0.98、scatter 标量 0–1、tl_db 三元组 0–120。kind 是 measured、manufacturer、theory、estimated。1.1 可加 conditions。来源可信度是用户声明，不参与系数运算。文本非空，最多 256 UTF-8 字节，无控制符|
|sources|1–16 条。id、pos、device、level_db 在 −120 至 120，spectrum_db 三元组在 −60 至 60。是相对增益，无声功率标定|
|receivers|1–1024 条。id、pos、device。源与听点各坐标距墙至少 0.15 m，不得在屏内或屏表面。两者可重合，按近距限幅|
|device|pattern 为 omni、cardioid、super、speaker，yaw ±360°、pitch ±90°，horizontal 和 vertical 均为三元组 10–170° 全覆盖角，origin 必填|
|screens|最多 24 条。id、pos 中心、size 三轴 0.001–100 m、yaw ±360°、material。旋转后的外包范围不能出房间|
|grid|可缺省或 null，无切片。非空时 plane 为 xy/xz/yz，fixed 是第三轴米数，边距同听点，n 为 5–201 整数，每轴 n 点|
|algorithms|字符串数组，必须含 direct@1，允许 image1@1。1.1 支持从 image1@1 到 image4@1 连续启用，第三与第四阶要求引擎 1.0.2。重复或跳阶拒绝|
|threads|整数 1–8，线程上限。显式源点乘积最多 4096，二阶时最多 1024 且 n² × 源数 ≤180000。三或四阶时最多 192 组合且 n² × 源数 ≤50000|

ID 统一全局唯一，为 1–48 个字母、数字、连字符或下划线，限 ASCII。所引用材料必须存在。工作台新场景默认温度取 studio 示例的 20°C，50% RH 与 101.325 kPa 为约定参考值，非本地气象观测。旧 1.0 导入维持固定系数，另存时升级 1.1。无切片输入在 Web 会补 XY、41 点每轴、Z 居中。旧 V1 关闭空气，V2 使用原气象开关。内置 12 dB 样例固定全零空气。示例材料为推算或理论输入。

## 结果

输入快照 input、算法名和能量归属 active、频率 frequencies_hz、engine、units、model_limit、precision、uncertainty、generated_unix_ms、compute_ms、workers 和 box mesh 随结果保存。uncertainty 为 null 表示未知。缓存重读保留原时间，任务信息另取。1.1 的 derived 给出有效 air_mode、air_db_m 和 speed_m_s。pairs 按听点再声源排列，direct 和 early 返回几何距离、模型距离、到达 ms、扩散因子、穿屏数、损失 dB、各频带带符号压力。反射中 face、via 对应第一次命中。1.1 的 bounces 依次记录 face、point、patch 或 null、material 和反射振幅 reflection。contribution 是该源在该听点的 direct / early / total 相对压力平方和。receivers 为全源汇总，grid 同量纲，隔断格为 null。grid 只有全源总图，不能直接读取单源分解。

## HTTP

仅 127.0.0.1，使用进程输出的完整来源。Host 和浏览器 Origin 按来源匹配，拒绝跨站及 Transfer-Encoding。POST 限 application/json、已知 Content-Length、常规 1 MiB，/v1/ir 为 24 MiB。命令行 solve 接受 UTF-8 BOM，HTTP 用无 BOM。

|方法和路径|返回|
|---|---|
|GET /v1/info|版本、登记算法、scenes 支持列表和旧 scene 字段|
|POST /v1/validate|场景有效时 valid 为 true|
|POST /v1/jobs|直接传场景。X-Priority 默认 0，最高 2。X-Timeout-Ms 整数 1–600000，默认 120000，含排队、计算与编码|
|GET /v1/jobs/{id}|queued、running、done、failed、cancelled 或 timed_out。done 和 total 计听点与网格采样点数，含遮罩。queue_ms、elapsed_ms、encode_ms 为排队、服务执行和其中编码耗时。bytes 为驻留结果字节，含可选帧。cache_hit 表示全量命中，grid_hit 表示复用切片|
|POST /v1/jobs/{id}/cancel|传空对象。排队可立即取消。运行中轮询至终态，取消与超时不会抢占正在编码的数据|
|GET /v1/jobs/{id}/result|默认完整 JSON。未完成或淘汰时返回错误，需查询状态或重提|

业务拒绝保持 HTTP 400 + error 字符串，并有 code 如 invalid_input、expired、not_ready、queue_full。请求层另有 403、404、405、413、415、431。无效连接或连接超限可直接断开。超时是协作式，排队在调度、查询或提交时检查。已完成缓存立即返回 done。最多 24 个连接，8 活跃任务、2 同时执行，优先级相同按提交先后，不能抢占。保留最多 20 个任务或 96 MiB 不重复的编码结果，单份 JSON 超 64 MiB 任务失败。数值切片、键、进行中的编码与 HTTP 正在发送的引用不含在该限额内。

## 可选 RTG1

仅在 /result 发送精确的 Accept 值 application/vnd.roomtone.rtg1。至少 1681 格且原 JSON 不超过 24 MiB 时返回同名 MIME 类型，否则返回 JSON。先查 Content-Type。头部 4 字节 ASCII RTG1，随后两个小端 u32 分别为 UTF-8 元数据长度和格点数。元数据为完整 JSON 但 grid 为空数组。每个点 73 字节，首字节 0 表示 null，1 表示有效。随后 9 个小端 f64，依次为 direct、early、total 的低中高三带。遮罩填充 0 但必须读为 null。总长度为 12+元数据字节数+73n²。工作台恢复完整数组，再按 JSON 导出。

## 引擎 1.0.2 的增量接口

- GET /v1/info 枚举支持的镜像阶数，id 必须完整匹配。新增算法是能力扩展，API 仍为 1.1。1.0.1 客户端应查询能力，不发送未知阶数。数值结果只比较 input、derived、pairs、receivers、grid，时间与并发元数据可能不同。
- 路径 diagnostics 可缺省。每项给出 hz、code、log_pressure_db。pressure_underflow 表示相对声压在 f64 下归零，power_underflow 表示平方后归零。grid_underflow_bands 统计各有效点各源各路径各频带的此类事件数，并非格点数。指向性严格零和表面全散射不计作该类事件。
- POST /v1/analyze 传 {scene, source, receiver, fast?}。ID 取场景中存在的一对收发对象。同步返回 roomtone.analysis/1.0，fs=48000，left、right 为相对压力采样，arrivals 按路径枚举含 ms、pan、pressure、hits 和 diagnostics。fast 为 true 时跳过额外分析，否则带 rt60_s、modes 和 ir。默认有限阶早期声，响应帧数取 4800 与末次到达加 17 ms 的较大值。
- POST /v1/ir 传 {left,right,fs,direct_ms}。双数组等长，1–480000 帧，采样绝对值 ≤1e12，8–96 kHz，起点从 0 到末采样。返回 roomtone.ir/1.0，metrics 为 edt、t20（秒）、c50、c80（dB）、d50（比例）。windows 对应全长、75%、50% 窗。缺乏拟合条件、静音或起点越窗可返回 null。spectrum 为 192 个 Hz/dB 点，图按各自峰值显示。此两端点独立于作业，不提供取消或缓存。
- Web 专有 roomtone.project/1.0 保存 scene 与 project。后者含 title、imported、notes、muted、names、clips、furniture、presets、bookmarks。checksum 为对除自身外按写入键序 JSON.stringify 的 UTF-8 数据取 SHA256，防误损，不认证来源。不要调整键序。媒体采用内嵌 Base64、旧快照 legacyIndex 或 rt-file-blocks-v1 身份描述。草稿按来源本地保存，下载 .rtp 便于换端。未携带外部文件和计算缓存。roomtone.device/1.0 只保存 name 与 device，导入前用场景校验。


## 1.0.3 增量字段

POST /v1/analyze 保持默认早期模式。可选 transport 为 {rays,orders,seconds,seed}，对应整数 16–8192，整数 5–96，0.1–4 秒和 u32 种子（默认 0）。必须连续启用到 image4@1，且窗口能容纳最后早期路径及其 17 ms 尾部。rays × orders × (1 + 屏数 × orders) 上限 32000000。顶层 scatter_override 可覆盖分析副本的整面散射比例 0–1。原场景不变。用 examples/transport-request.json 直接提交，不要作为 scene 打开。

输出 transport.schema 为 roomtone.transport/1.0。earlyByOrder[1..4] 为混合项，byOrder[5..] 为统计能量。mirror、scattered、estimates 分别为高阶镜面、混合和两个方向的估计。上述均含空气、不含源电平。bin_energy、before_crossover 已乘源分频能量增益。directional_relative_gap = 2|F−R|/(F+R)，都为零时定为 0。truncated 仅标识时间窗截断，order_limited 恒为真。screen_air_underflows 为隔断段与空气入格的下溢事件数。response_energy 含 dry 和 wet，统计模式给出 drr_db。非 fast 模式 beam 每 1° 给出水平、垂直有符号分频压力，角度从 −180 至 +180。

POST /v1/ir 可加 onset_mode。manual 需要 direct_ms，candidate 和 legacy 由引擎选择，无可用信号时拒绝自动选择。onset 返回候选、峰值、传统帧号与风险标记，不裁剪原始信号。Web 的 roomtone.project/1.0 增加可选 response、furnPresets、initialMaterials、legacyMap。roomtone.history/1.0 含 rows，每项含 id、parent、time、branch、data，data 复用 .rtp 校验。历史索引不用于认证来源。

POST /v1/coverage 使用 {scene,source,receiver,point,probe_only?}，point 为房间内距边界至少 0.15 m 的 XYZ 米坐标。roomtone.coverage/1.0 返回 probe 和 42×28 个 cell，probe_only 为 true 时 cells 为空。使用所选接收设备指向，屏内点按旧定义计算并标注 inside，禁止应用为听点。levels 为三带直达相对 dB，loss 为三带透射损失 dB。CSV 使用旧 14 列，顶部为 +Y，第一行为探针。未提供停用源的独立覆盖。

## 1.0.3 工作台交换格式

- roomtone.project/1.0 延续 .rtp。可选 project.response 保存响应模式、射线数、阶数、时间窗、种子与散射覆盖值。未设置时使用早期响应。旧工程的逐面散射映射到边界材料，只有全局值时预填至“双向输运”的散射比例。旧单向晚场、专有参数和屏障开关保存在原始快照。阶数仅在 5–96 时预填原值，其他采用界面默认值 36，迁入说明会列明。旧版镜像上限和网格结果不随此设置变化。
- roomtone.part/1.0 物件交换文件包括 kind、item、material 和 checksum。kind 取 screen、patch、visual。后者 material 必须为空，前两者必须自带对应材料。导入上限 64 KiB。复制时重新分配 ID，保持原坐标、朝向与物性。整场校验失败不提交。工程内的陈设副本按钮会适配房间，跨工程物件导入则拒绝越界。
- roomtone.history/1.0 按 rows 保存各版本的 id、parent、time、branch 和完整 data。读取历史将条目显示在列表中，选择后方可恢复。上限 128 MiB。当前与上代本地草稿按 draftSeq 排序，IndexedDB 与 localStorage 分开处理写入失败。校验和为去除 checksum 后按原字段顺序 JSON.stringify 再对 UTF-8 字节取 SHA256，用于发现意外损坏，不能证明文件来源。切勿手工重排。
- 原始快照导出为原 JSON 对象另存的 .roomtone，不含迁入后编辑，也不保证源文件空白和换行。保存编辑请使用 .rtp。外部录音使用文件名和 rt-file-blocks-v1 身份引用，重连时按字节数和内容摘要核验，不自动访问旧路径。
