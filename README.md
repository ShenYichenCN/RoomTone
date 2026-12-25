# RoomTone

**Acoustic Engine 2.0.0 · Studio 1.0.5.1 · 2026.12.26**

RoomTone 是一个可离线运行的房间声学工作台。你可以在平面和三维视图中布置声源、听点、隔断和吸声材料，计算频带声压、反射与低频响应，再用同一组输入比较方案。独立的 Rust 引擎也可用于脚本、实验和批处理。

![Studio 的三维声场和高度切片](docs/sound-field.png)

## 先跑一个例子

**Windows x64 用户**可从 [发布页](https://github.com/pigeon633/RoomTone/releases/tag/v2026.12.26) 下载 Windows 压缩包。将整个包解压到可写目录，保留相邻的组件文件。双击 `Windows/RoomTone.exe` 使用桌面版，或打开 `Windows/RoomTone-Browser.exe` 在浏览器中使用。桌面版需要本机已有的 Microsoft Edge WebView2 Evergreen Runtime。包内未安装系统驱动，没有登录要求。

1. 从左上角的空间库选一个模板，也可以打开 `Examples` 下的 .rtp 工程。
2. 在工作台按「计算声场」，先看 1 kHz 切片，再把听点移离障碍物，比较读数。
3. 进入「声学分析 → 三维采样」，选择 17 点网格，点选切片并复算。注意频带、取样间距和误差提示。精细的画面仍可能漏掉波长更短的干涉。
4. 想导入外壳时，打开「模型与场馆」，从运行包的 `Exchange` 选择 `room.obj`，校验体积应为 144 m³。核对坐标和材料后再计算。

[使用手册](docs/USER_GUIDE.md) · [外部模型与可选图片辅助](docs/EXCHANGE.md) · [方程、精度与验收](docs/VALIDATION.md) · [开发和接口](docs/API.md) · [发布记录](CHANGELOG.md)

## 从源码构建

推荐 Windows 11 x64、PowerShell 7、Rust stable MSVC（本次为 1.100.1）及 Visual Studio C++ Build Tools 与 Windows SDK。桌面构建会调用 .NET Framework 4.x 的 Framework64 编译器。Rust 依赖随源码锁定，默认离线。请先解压完整源码，或克隆后进入根目录。

```powershell
./build.ps1 -Test
./build/Windows/RoomTone.exe
```

「浏览器版」也能从源码直接启动。先完成上面的构建，随后运行 `node Studio/Source/browser/serve.cjs`，访问终端打印的本机地址。Node 入口使用内置模块。宿主进程采样由 Windows 版提供。双击启动器和 Node 不需要同时运行。

只构建引擎时可在 `Engine/Source` 执行以下命令。Cargo 的离线配置从该目录读取。Windows 的 CLI 文件名带 .exe。

```powershell
Set-Location Engine/Source
cargo build --release --frozen
cargo test --release --frozen --all-targets
./target/release/roomtone-engine.exe v2 examples/v2/01-validate.json
./target/release/roomtone-engine.exe serve 19130
```

启动后访问 [独立计算工作台](http://127.0.0.1:19130/v2/)。根路径保留旧版 v1 界面。引擎可以独立运行，无需 Studio、网络音频设备、AI 服务或 Python。未进行 macOS、Linux 或移动平台交付验收。

## 复验

从仓库根目录执行。使用 64 位 Python 3.11+、Node 24+（验收用 26.15）和本机安装的 Chrome、Edge。浏览器测试只额外需要锁定的 playwright-core。使用全新 npm 缓存时需要联网获取此测试依赖。安装后可断网测试。

```powershell
./build.ps1 -Test
python -X utf8 tools/audit.py
python -X utf8 tests/check.py
python -X utf8 tests/replay.py --bench
npm ci --ignore-scripts --no-fund --no-audit
./tests/web.ps1 -Channel chrome -Desktop
```

- `tests/check.py --gpu` 增加 FP64 OpenCL 检查。需要有驱动支持的设备。`--audio` 使用 Edge 静音输出测试约 210 秒，`--soak` 单独追加 1200 秒的批处理稳定性测试。完整记录在 `build/check-*`。
- `tests/web.ps1` 执行工程读写及浏览器分析工作流。`-Desktop` 另建测试宿主，运行 WebView2 和真实浏览器宿主的 25 组回归。运行时请留出本机 19105 至 19124 中至少一个端口。不要并行启动另一份桌面测试。
- 公开验收摘录见 [evidence](evidence)。第三方原始录音和仅限本地研究的数据未分发。结果哈希可核对同一输入，编译器路径、PE 时间戳和设备差异可能改变二进制哈希。

## 目录和适用范围

| 目录 | 用途 |
| --- | --- |
| [Engine/Source](Engine/Source) | Rust 算法、计算协议、SDK、39 个 v2 请求、离线依赖和回归测试 |
| [Studio/Source](Studio/Source) | 网页工作台、Windows 宿主与本机 Node 入口 |
| [Studio/Examples](Studio/Examples) | 42 份可编辑工程 |
| [Studio/Exchange](Studio/Exchange) | 外壳、照片候选、合成 HRIR 和六个模拟场馆 |
| [data](data) | 材料、设备、部件与依赖版本索引 |
| [docs](docs) | 使用、原理、限制和研究来源 |
| [tests](tests) | 独立验收入口 |

**数值预测有适用范围。** 默认数据没有仪器校准。现场验证、专业工程签证、硬件互操作认证和主观音质结论均不随软件提供。Dante 与 AES67 为虚拟路由练习。照片仅供用户在本机核对，可读外部工具生成的候选尺寸。无内置视觉模型，不调用云端，不会自动识别照片。

本版冻结功能范围。维护仅处理严重缺陷、安全和兼容性问题。使用前请阅读 [MIT 许可](LICENSE)、[第三方说明](THIRD_PARTY.md) 与 [许可原文汇编](NOTICE.txt)。
