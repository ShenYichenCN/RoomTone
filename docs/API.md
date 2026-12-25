# 开发和数据协议

交付单位为一棵可独立构建的源码树，Windows 桌面、浏览器、研究接口共用本机计算核心。入口 `build.ps1` 从 Engine/Source 的离线配置读取依赖，保留 Cargo.lock 和 vendor 字节。桌面宿主使用编译时嵌入的网页和组件 SHA-256。Node 直接读取 Studio/Source/web 与本次构建生成的 Studio/Engine/engine.sha256。请勿混装其他版本的引擎和宿主。

## 生成 Windows 便携包

执行 `./build.ps1 -Test` 后运行 `python -X utf8 tools/package.py`。脚本仅收录明确列出的运行组件、兼容头文件和动态库、示例、资料和使用手册，在 `build/packages` 生成带校验清单的 Windows ZIP。需要 Rust 工具链内的 COPYRIGHT-library.html。已有同名目录时请另选输出目录作为第一个参数，第二个可选参数为构建目录。`python tools/audit.py` 检查源码依赖与资料索引。分发前应在解压目录复验。

## 入口

在仓库根目录执行 `./build.ps1`。下例读入固定版本请求，标准输出为 UTF-8 JSON。

```powershell
./build/cargo/release/roomtone-engine.exe v2 Engine/Source/examples/v2/05-array.json
./build/cargo/release/roomtone-engine.exe v2 Studio/Exchange/sim-church.json
./build/cargo/release/roomtone-engine.exe serve 19130
```

`v2 -` 读取一个标准输入文档。`v2-batch` 按行读写并复用路径缓存，每行是独立请求。`serve 0` 选择本机空闲端口，第一行输出地址。`serve-session` 可由父进程通过关闭标准输入结束服务。服务仅用于本机回环，请勿直接暴露到公网。

| 动作 | 方法和路径 | 行为 |
| --- | --- | --- |
| 提交 | POST /v2/jobs | JSON 请求，返回 id、state 和进度 |
| 进度 | GET /v2/jobs/{id} | queued、running 或终态 |
| 取消 | POST /v2/jobs/{id}/cancel | JSON 空对象，协作取消 |
| 读回 | GET /v2/jobs/{id}/result | 获取结果或结构化错误。完成后尽快保存 |
| SDK | GET /v2/sdk.mjs | 独立引擎提供的客户端 |
| 示例 | GET /v2/examples.json | 与独立工作台同源 |

```javascript
// 在仓库根目录用 Node ESM 运行。先启动 19130 端口的独立引擎。
import {readFileSync} from 'node:fs'
import {client} from './Engine/Source/sdk/v2.mjs'
const q = JSON.parse(readFileSync('Engine/Source/examples/v2/05-array.json'))
const result = await client('http://127.0.0.1:19130/').compute(
  q.method, q.input, {level:'L2', backend:'cpu', workers:4})
if (!result.ok) throw new Error(result.error.message)
console.log(result.audit.result_sha256, result.result.receivers[0].bands)
```

独立 Rust 库提供 `v2::Engine::compute`、带控制对象的 `run` 和 `json`。详见 [分发器](../Engine/Source/src/v2/api.rs)、[JS 类型](../Engine/Source/sdk/v2.d.mts) 与 [Rust 示例](../Engine/Source/examples/standalone.rs)。v1 兼容层沿用 [旧版协议](../Engine/Source/docs/PROTOCOL.md)、[SDK](../Engine/Source/docs/SDK.md) 与 [C 头文件](../Engine/Source/compat/roomtone_acoustic_v1.h)。v1 文档中的版本和参考结果仅描述相应的历史协议。

## 请求、数据与错误

顶层字段为 `schema = roomtone.compute/2.0`、`method`、`input`、可选 `options` 和 `include_request`。完整场景用 `roomtone.scene/2.0`。输入按类型校验，拒绝未知字段。不要把 .rtp 当作引擎请求，也不要直接改动工程校验和。Studio 的 `studio7.js` 负责投影重叠贴片、屏障、方向和材料转换，`engine-lab.js` 统一管理取消、任务时序及导出。

- 坐标采用右手系，X 向右、Y 向后、Z 向上。默认单位为 m、s、Hz、Pa RMS，声压级基准 20 µPa。复数为 [实部, 虚部]，时间因子为 exp(+jωt)。带 _deg 的角度为度。房间尺寸、源与听点用 `size_m` 和 `pos_m`。
- 规则墙面 `walls` 顺序为 X 低端、X 高端、Y 高端、Y 低端、地面、顶面。`walls`、`shell` 和 `open=true` 三选一。另有有限隔板 `partitions`、实体屏障 `screens` 和局部贴片 `patches`。
- 一个场景可有 1 至 512 个声源、1 至 65536 个听点。具体问题还受工作量、超时与内存约束。默认 4 个工作线程、120000 ms、256 MiB 算法预算。工作线程上限 32。输入上限 32 MiB，异步结果上限 64 MiB。调度队列最多 12 个活跃任务，已完成结果可淘汰。请检查 `ok`、`error.code` 和 `error.message`。
- `audit` 记录算法、单位、输入、结果摘要、预算与质量信息。导出请求可能包含设备、机器和音频数据。`require_reviewed=true` 用于排除未核验的资料。估值和未核验项不能声明已复审，`ai_candidate` 物性会被拒绝。
- 常用 `solve` 设置为 `{method:"geometric",order:1}`。`modal` 和 `auto` 仅在几何与边界满足相应条件时使用。`regions` 可对局部区域覆盖方法和阶次。几何合成在组内按复压相加，组间按独立能量相加。
- `field` 的 `grid` 以 X 为最快索引，固定轴须为 1。`samples` 每项为 [三维坐标, 各频带均方声压]，无效点为 null。八叉树模式省略 grid，指定 `depth`、`threshold_db` 和 `max_points`。`leaves` 记录范围、中心和八角索引、深度、中心与角点估计差以及剩余细化标记。

## 36 个方法

[方法元数据](../Engine/Source/src/v2/catalog.json)与[39 个可直接运行的请求](../Engine/Source/examples/v2)提供精确字段。内核位于 [src/v2](../Engine/Source/src/v2)。

| 分组 | 方法 |
| --- | --- |
| 建模与审查 | validate、review_geometry、environment、assembly、catalog、extensions |
| 声场与空间统计 | solve、field、modes、statistics、zones、rays、hybrid、echogram、self_echo |
| 波动与耦合 | fdtd、fem、bem、coupled、ports、convergence |
| 信号与空间响应 | transform、ir_metrics、meter、motion、rir、travel、flythrough |
| 校准和优化 | calibrate、compare_measurements、optimize、design、tune、sensitivity、ensemble、uncertainty |

SDK 支持扩展注册，核心和 Studio 不加载外部 AI 模型。设备模拟的 `roomtone.virtual-mixer/1` 模板包含 mode、rate、delay、domain、clock、outputs、mics。每条输出含 id、bus、mute、polarity、gain、delay、eqHz、eqDb、q、cross、hz。话筒项含 id、pattern、sensitivity、gain、high。详见 [模板生成与校验](../Studio/Source/web/engine-mix.js)。照片与 HRIR 格式见[模型交换](EXCHANGE.md)和[使用手册](USER_GUIDE.md)。
