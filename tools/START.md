# RoomTone · Windows x64 · 2026.12.26

请将整个文件夹解压到可写目录。桌面版需要已安装 Microsoft Edge WebView2 Evergreen Runtime。两个入口都在本机运行，首次运行无需下载模型。

1. 双击 Windows/RoomTone.exe。若希望使用本机浏览器，改为双击 Windows/RoomTone-Browser.exe。保持同目录的引擎及 DLL 完整。
2. 打开 Examples 中的「04-Hi-Fi 听音室.rtp」。先计算初始声场，在「声学分析 → 三维采样」选择切片，再移动听点比较变化。
3. 试用 Exchange/room.obj 时应得到 144 m³。确认尺寸、单位、吸声材料和源位置。自有录音试听前请降低音量，导出前检查隐私和使用权。
4. 参考 USER_GUIDE.md 了解虚拟路由和试听，EXCHANGE.md 介绍模型、图片辅助和场馆。SDK 只提供可选的 x64 v1 直达计算接口。

所有示例均为模拟。尚未进行现场精度、设备互操作或主观音质验收。静音连续性测试中一次出现时钟跳变，同条件复测两次通过。需要真实设备的场合请先在目标环境验证。

[许可](../LICENSE) · [源码和构建](https://github.com/pigeon633/RoomTone/tree/v2026.12.26) · [数值证据与限制](https://github.com/pigeon633/RoomTone/blob/v2026.12.26/docs/VALIDATION.md)

运行包内许可文件在 Windows 目录，根目录 SHA256SUMS.txt 记录解压后的文件校验值。请从正式发布页取得独立的压缩包校验值。
