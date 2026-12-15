# BAKER TERMINAL · v19.20.0 K 线遗留驱动留档（v19.21.0 改造前）

留档时间：2026-12-16
原因：v19.21.0 将正式版（自由模式 + 剧情模式）K 线面板的绘制/交互驱动替换为 KlineEngine（exp-kline-engine.js），
本目录保存替换前（v19.20.0）的原始实现，便于回滚与对照。

## 文件
- ui193k.js   v19.3 官方 K 线面板（自绘 Canvas + MA/量 + 拖动/滚轮/十字线，原驱动）
- v193k.js    BakerK193 数据引擎（官方分钟 K 线生成/聚合/存档，保留不变）
- v193.css    行情面板样式（v19.3，保留，v19.21.0 追加 --klx-* 主题变量）
- exp-kline-engine.js / .css  KlineEngine 1.0.0 模板（v19.20.0 实验入口移植版）
- app.html / ui.js  替换前的应用外壳参考

## 回滚
把本目录 ui193k.js / app.html / ui.js 覆盖回 web\ 同名文件即可（同时把 v193.css 中 v19.21.0 段落删除或还原）。
