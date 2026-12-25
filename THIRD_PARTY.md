# 第三方许可和数据边界

本仓库的自有代码、示例、模型和自编说明按 [MIT](LICENSE) 发布。外部组件保留各自作者、商标和原许可。MIT 允许商业使用、修改、再分发和闭源集成，须保留版权和许可声明。

## 运行和构建

- [38 个 Rust 依赖](data/dependencies.json) 以 Cargo.lock 固定。索引记录上游入口、版本、归档 SHA-256 和许可。vendor 保留上游分发文件，含 libloading 的两个极小测试 DLL，它们不装入产品。每一份随附文件均由 Cargo 校验，额外可用 `python tools/audit.py` 离线核对。依赖提供多种许可时，默认选 MIT，wide 采用 Zlib，ryu 采用 BSL-1.0，unicode-ident 另含 Unicode-3.0。只有 Apache-2.0 的包遵循 Apache-2.0，libloading 采用 ISC。所有随附许可集中于 [NOTICE.txt](NOTICE.txt)。
- [Microsoft.Web.WebView2 1.0.3967.48](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3967.48) 的三个 SDK DLL 和 [BSD 三条款原文](Studio/Source/desktop/webview2/LICENSE.txt) 与官方包逐字节核对。见 [来源及摘要](evidence/WebView2.json)。不分发 Evergreen 运行时、OpenCL 驱动、Windows、浏览器、Node、Python 或 Rust 工具链。
- 可选开发测试依赖 playwright-core 1.66.1 使用 Apache-2.0。安装走 npm 锁文件，源码和运行包均不含 node_modules。构建和生产运行无需 npm 安装。
- Rust 标准库与工具链按 [Rust 许可](https://www.rust-lang.org/policies/licenses) 分发，链接到的系统组件由操作系统提供。发布包另附所用 Rust 工具链许可文件。

## 研究与材料

[内置目录](data/catalog.json) 是 RoomTone 合成、理论或设计估计，材料、指向性和设备参数没有厂家或现场认证。外部导入数据由使用者自行确认权利。历史研究中来源不完备的 97 条材料记录仅保留在本地研究档案，未合并为默认数据。

[TU Berlin GRAS](https://doi.org/10.14279/depositonce-6726) 页面列明 CC BY-SA 4.0。公开树仅存方法、论文入口和汇总误差，不含音频、原始样本或衍生音频。第三方示例模型、厂家数据库和其他权利不清的素材均未打包。docs/references 只列参考项目、引用信息和研究笔记，不向读者授予其内容许可。

Blender、Dante、AES67、Windows 和产品名用于说明格式、工作流或平台，无关联、认可或互操作认证。
