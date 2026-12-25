# 集成与复现

全部为 Experimental。先使用源码包根目录。Rust 调用在 sdk/native.rs，执行 `cargo run --frozen --release --example native`。公共入口为 `solve(scene, &Control::default())`。复用切片可传 `solve_cached(scene, &control, Some(&memo))`，每个任务使用自己的 Control。生产调用先校验。内部 Kernel::sample 是已校验点位的低层入口。

在第一个控制台启动 `.\target\release\roomtone-engine.exe serve 18941`。另一个控制台可运行以下示例。Python 无需第三方包，Node 26 支持直接运行使用可擦除类型的 .mts。

```powershell
py -3.15 -B sdk/example.py http://127.0.0.1:18941/
node sdk/example.mjs http://127.0.0.1:18941/
node sdk/example.mts http://127.0.0.1:18941/
```

sdk/client.mjs 提供 calculate，sdk/client.d.mts 仅描述示例消费的字段。已执行 TypeScript 示例，未做全量静态类型检查。HTTP 错误与应用任务错误分开处理，客户端主动放弃后如需停止已提交任务应发送 cancel。服务不承诺跨重启持久化。

C ABI 仍只处理直达的几何距离、限幅距离、延迟和扩散压力。输入与输出结构分别为 10 和 4 个 double，x64 80/32 字节，cdecl、返回值 int32。调用前检查 `roomtone_acoustic_abi_version()==0x00010000`。调用者必须保证传入地址有效、正确对齐、可读写。空指针、房间/温度范围、点位越界、非有限值分别为 −1、−2、−3、−4。内部 panic 捕获码 −127。详见 compat/roomtone_acoustic_v1.h 和 src/compat.rs。不能用该接口求隔断、贴片或网格。

```powershell
$lib = (Resolve-Path .\target\release\roomtone_acoustic.dll).Path
cl.exe /nologo /O2 /Fe:target\c-consumer.exe compat\c_consumer.c
.\target\c-consumer.exe $lib compat\vectors.csv
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 /out:target\consumer.exe compat\ConsumerFix.cs
.\target\consumer.exe $lib compat\vectors.csv
```

C 构建需要 x64 Developer PowerShell 环境。C# 实际调用采用 tools/abi.py 的临时目录布局，将 DLL 和向量复制至测试程序同目录，并传入 DLL 文件名。Python ctypes 布局和 11 组对照见同一脚本。本轮 C 复用既有哈希锁定的测试程序，未安装编译器。运行完整旧 ABI 核对需外部原探针与 C 程序。该段为 1.0.2 基线。Qt 专用绑定、远程 SDK 和动态插件宿主继续保留为规划项。

1.0.2 继续使用原四标量、Rust 和 HTTP 示例。JavaScript 在同源环境中可用 fetch 调用 /v1/analyze，示例和波形比对见 tools/analysis.cjs。完整工程只在工作台打开，SDK 接收 scene。版本见 PROTOCOL.md。

## 1.0.3 批量接口

compat/roomtone_acoustic_v1.h 增加 roomtone_direct_batch_v1。提供 1 到 65536 组互不重叠的已对齐连续输入、输出和 int32 状态数组。调用返回 0 代表已逐行处理。每行检查 status，错误行输出清零。调用层 -1 为空指针、-5 为无效数量、-6 为未对齐。分配长度和指针有效性由调用者负责。库版本仍为 0x10000，兼容旧版时先查符号。四个标量沿用兼容距离、声速和压力约定，不是含隔断的求解器。

Windows PowerShell 中运行 py -3.15 -B sdk/batch.py .\target\release\roomtone_acoustic.dll。C++ 需 MSVC，运行 .\tools\cpp.ps1 -DLL .\target\release\roomtone_acoustic.dll -Build .\check-cpp。C 与 C# 原有标量示例在 compat。批量全场景仍通过 CLI batch 或 HTTP。外部原生插件宿主未实现。
