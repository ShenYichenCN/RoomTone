# 2026.12.26 版本验收

## 结论和边界

Windows 11 x64 上通过离线构建、数值对照、项目读写和图形工作流检查。**静音音频连续性首次未通过，两次原条件复测通过。** 现场声压、主观听感、真实网音互通及跨平台兼容性没有相应验收。此处列出原始结果摘录和复验入口，便于复查。

- 生产引擎 SHA-256 为 `59963339acb80addea73b94a611cd561dcd6ca11753e4c6b66fc54218e22ea5f`。两个桌面入口使用同一宿主程序，SHA-256 为 `6527e55dcb150c8fef2761e4e14265b1983ae58cc374b2ced307224a8753c8b1`。
- 同机隔离目录、空 CARGO_HOME、Cargo --frozen、Rust 1.100.1 MSVC、Python 3.15.2、Node 26.15、Chrome 159.0.8154.113 和 Edge 159.0.4402.78。测试用 npm 包来自本机缓存。已在含空格和中文的路径构建，发行构建额外映射 Rust 诊断路径。没有重装操作系统。不同编译件以相同输入对照计算输出。
- 证据中的时间为该机观测。构建、算法、操作系统、驱动及现场的不确定性不同。浏览器任务、合成测试与数值测试会覆盖相同方法，请勿把表内条目相加当作独立测试数。

## 代码测试与参考对照

| 检查与分级 | 结果及可核实范围 |
| --- | --- |
| [Rust](../evidence/rust.json) · Code Tested | 默认 79 项通过，另有 1 项硬件测试。启用它后 80 项通过。Intel Graphics 和 NVIDIA GeForce RTX 5060 Laptop GPU 分别运行 FP64 OpenCL，对照 192、144 项时间样本和 3456 个体单元，最大绝对差 0。仅限所列 FDTD 工况。 |
| [独立验收](../evidence/checks.json)与[历史回归](../evidence/legacy.json) · Code Tested | 含 GPU 的公开入口 29 组返回 0，另跑 15 项历史回归全部通过。两套中重叠 14 项。历史 external 依赖单独留存的外部研究档案。 |
| [v2 结果摘要](../evidence/v2-hashes.json) · Reference Matched | 36 个方法、39 个请求。两个目录构建的 CLI 计算摘要完全相同。Chrome 与 Edge 对应的引擎工作台逐例对照，并测试格式错误、取消及恢复。 |
| [v1 API](../evidence/api-jobs.json)和[ABI](../evidence/abi.json) · Code Tested | 任务排队与取消、缓存失效、过期、CLI 对照。C# 与 Python 调用 x64 动态库，11 组标量，批量上限 65536 条和非法输入恢复。 |
| [Chrome](../evidence/chrome-projects.json)与[Edge](../evidence/msedge-projects.json) · Reference Matched | 每端 42 个工程、贴片、默认场景和切片记录一致。另查 XZ、YZ、取消和过期结果。 |
| [Chrome 新工作流](../evidence/chrome.json)与[Windows 浏览器宿主](../evidence/msedge.json) · Code Tested | 每端 41 次操作和 78 项检查，均无页面错误。包括 41³ 网格、探针、等值面、三种外壳各 144 m³、照片草稿、六个模拟场馆、同相叠加、反极性抵消、失锁、模板回滚、HRIR 和多声道输出。 |
| [Studio 历史套件](../evidence/studio-legacy.json)与[WebView2](../evidence/webview-legacy.json) · Code Tested | Windows 宿主 25 组回归通过。含六个工程跨宿主对照。另用[桌面测试宿主](../evidence/webview-studio.json)核对 4913 个样本、4477 个可见体素、12 个听点和音频动作。测试宿主使用同一前端资源，包含自动化入口。 |

曾复现连续编辑时记录测试超过 95 秒、7200 条备注场景结束后立即刷新丢失未提交页。合并面板关闭期间的附带计算，并在提交前保存待写页。原限时和页数下复验通过，见上表 logbook、recovery 等条目。调试中定位器重名、折叠区域未展开的自动化错误另行修正。

## 声场误差与收敛

**解析解对照（Analytical Validated）** 仅适用于给定边界条件。[数值记录](../evidence/numeric.json)保留原始读数。

1. [单源自由场](../Engine/Validation/cartesian6.py)以 1 kHz 零阶直达波、无空气衰减，在 31 × 31 × 9 网格上逐点比较 `p² = (20 µPa × 10^(L/20) × r₀ / r)²`。8649 点最大相对误差 8.88 × 10⁻¹⁶，门槛 10⁻¹⁰。三个固定轴切片分别与 279、279、961 个原样本逐项相同。
2. [40 Hz 直管](../Engine/Validation/scale8.py)为 2 × 1 × 1 m，密度 1.2 kg/m³，声速 340 m/s，入口 1 Pa，终端比阻抗 408 Pa·s/m，侧壁刚性。两个复压探针与 `exp(−j 2π f x / c) Pa` 比较。下面四次均满足误差小于 0.002 Pa、残差不大于 10⁻⁹。残差反映线性系统求解情况，离散化误差需另检验。

| 离散模型 | 未知量 | 最大探针误差 Pa | 残差 |
| --- | ---: | ---: | ---: |
| [FEM 粗](../evidence/fem-20.json) | 18081 | 0.00019061 | 8.58 × 10⁻¹¹ |
| [FEM 细](../evidence/fem-28.json) | 47937 | 0.00009947 | 9.74 × 10⁻¹¹ |
| [BEM 粗](../evidence/bem-14.json) | 3920 | 0.00144514 | 5.92 × 10⁻¹¹ |
| [BEM 细](../evidence/bem-21.json) | 8820 | 0.00074291 | 8.34 × 10⁻¹¹ |

**自适应与显示（Reference Matched）** 在[无障碍单源 250 Hz 算例](../Engine/Validation/volume.py)中，以 100 个独立坐标直接求解作基准。八叉树深度 1、2、3 的采样数为 35、189、1241，角点均方声压三线性插值的平均绝对声级差依次为 1.146、0.149、0.031 dB。深度 3 最大差 0.193 dB，仍有 511 个叶节点未满足 0.001 dB 的局部细化条件。该指标不能充当普遍误差上界。

规则等值面每格分六个四面体，在边上对 Pa² 线性插值。声级用 `10 log₁₀(p² / (20 µPa)²)` 换算。掩蔽点和可能跨越隔板、屏障或外壳的单元保守排除，可造成边缘缺口。方向、反射阶数、相干性、波长和局部梯度均会改变结果。最高分辨率也应以移动探针、加密和独立网格复算检查。A、C、Z 只对请求的离散频带合成。

## 音频、实测数据与听感

- [PCM 标定检查](../evidence/pcm.json)用 48 kHz、1 kHz 人工正弦，数字 RMS −9.03 dBFS，设置 2 Pa 标度后为 90.97 dB。合成校准只检验公式。
- [首次连续性检查](../evidence/audio-failed.json)在 Edge 静音输出观察 30 秒干声和 180 秒湿声。湿声记录两处 128 帧时钟跳变，独立振荡器在同一位置也记录了重复及跳过。未见空块。证据不足以归因到具体驱动、浏览器或代码。保留失败结论。
- [同条件复测一](../evidence/audio-repeat1.json)和[复测二](../evidence/audio-repeat2.json)都通过原断言。各自有效干声 1,415,936 帧，最大样本差 7.45 × 10⁻⁸，湿声 8,615,936 帧，200 次切换至修订 201。跳变与空块均为零。监测点位于浏览器内部，未覆盖真实声卡和扬声器。此项没有零掉帧保证。
- 对 [TU Berlin GRAS](https://doi.org/10.14279/depositonce-6726) 场景 9 至 11 的 9 条单声道实录脉冲响应进行[回顾性重分析](../evidence/gras-protocol.json)。与独立计算对照，[最大绝对差](../evidence/gras-metrics.json)为 T20 9.33 × 10⁻¹⁵ s、C50 5.51 × 10⁻¹⁴ dB。该结果仅说明两种指标分析实现一致。没有从几何盲预测这些录音。
- RIR、BRIR 的假设、FOA 编码和扬声器通道见[试听说明](USER_GUIDE.md)。模型预测精度尚未完成受控实验（Experimental Validated）或现场验收（Field Validated）。没有组织听音评分，也没有验证真实 Dante、AES67、PTP 或外部 AI 服务。

## 性能与复验

[三维采样](../evidence/grid-times.json)在 80 × 55 × 18 m、8 声源、3 个频带、1 阶反射及 9216 点下比较。每种配置先预热一次，随后五次内核中位耗时，旧开发构建 396.49 ms，发行构建单线程 409.52 ms、四线程 215.12 ms。完整结果相同。四线程相对本版单线程用时减少 47.5%。[4056 面几何校验](../evidence/geometry.json)预热一次后三次中位耗时从 445.69 降至 33.68 ms，结果摘要相同。缺面、重叠和交叉均被拒绝。[v1 负载与缓存](../evidence/api-performance.json)另记单线程和四线程数据。

[连续运行记录](../evidence/soak.json)覆盖一个 JSONL 进程的 1200.03 秒。28,406 个有效请求的输出摘要与预热基准一致，711 个非法请求正确拒绝，后续调用正常。预热后私有内存净增 454,656 字节，低于 16 MiB 限制。工作集峰值为 14,536,704 字节，正常退出。该项只覆盖给定负载和时长。

[Windows 成品解压复验](../evidence/win-unpacked.json)覆盖 74 个包内文件，逐文件哈希一致。两个宿主入口均通过组件检查。使用解压后的浏览器宿主重跑 78 项交互检查，页面错误数为零。

按[构建与复验说明](../README.md)启动。以下命令分别用于增补检查，建议按顺序单独运行，先确认所需显卡、浏览器和测试依赖可用。默认的 `tests/check.py` 也会运行 SDK、复杂网格和全部六个模拟场地。

```powershell
python -X utf8 tests/replay.py --bench
python -X utf8 tests/check.py --gpu --audio --soak
node Engine/Validation/ui.cjs ./build/Windows/roomtone-engine.exe ./build/ui chrome
node Engine/Validation/ui.cjs ./build/Windows/roomtone-engine.exe ./build/ui edge
```

`tests/replay.py` 严格比较计算结果摘要，不比较请求时间和运行机器信息。处理器、数学库或编译器改变后如有差异，应核查具体物理量与误差，保留差异记录。相关资料见[文献目录](references/sources.tsv)、[外部数据来源](references/external.tsv)、[W3C 音频滤波器](https://www.w3.org/TR/audio-eq-cookbook/)和[Ambisonics 声道约定](https://www.rfc-editor.org/info/rfc8486/)。
