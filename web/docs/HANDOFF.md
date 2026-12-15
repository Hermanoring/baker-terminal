# BAKER TERMINAL · 项目交接书

> 生成时间：2026-12-15（v19.20.0）｜ 基线版本：**v19.20.0**（实验性入口：实时 K 线引擎 KlineEngine 模板实装；上一版：**v19.19.0** 消息中心 / 关注按钮 / 事件盘修复 / 设置中心）｜ 工作目录：`D:\Baker`
> 用途：**新会话开箱即用**。读完本文应能在不看其它文档的前提下继续开发。
> 本文是"现状 + 规矩 + 待办"的总账；规划细节在 `docs/plan-v18-master.md`，历次变更在 `docs/roadmap.md`。

---

## 0. 一分钟上手

```powershell
# 1) 起本地静态服务（纯前端项目，没有任何后端）
$py = 'D:\DSH\resources\runtime\primary-runtime\dependencies\python\python.exe'   # 旧机: C:\Users\88628\.dsh\dsh-runtimes\...\python.exe
Start-Process -FilePath $py -ArgumentList '-m','http.server','8848','--bind','127.0.0.1','--directory','D:\Baker\web'

# 2) 浏览器打开
#    大厅        http://127.0.0.1:8848/index.html
#    直接进游戏  http://127.0.0.1:8848/app.html?mode=complex&seat=solo&imm=1
#    剧情模式    http://127.0.0.1:8848/story.html
#    金融生态    http://127.0.0.1:8848/app.html?mode=complex&seat=solo&v=185
#    运营补全    http://127.0.0.1:8848/app.html?mode=complex&seat=solo&v=184
#    运营板块    http://127.0.0.1:8848/app.html?mode=complex&seat=solo&v=183
#    百科        http://127.0.0.1:8848/codex.html

# 3) Node（做语法检查和冒烟测试用，系统没有装 node）
$node = 'D:\DSH\resources\runtime\primary-runtime\dependencies\node\bin\node.exe'  # 旧机: C:\Users\88628\.dsh\...
& $node --check D:\Baker\web\engine18.js
& $node D:\Baker\test\v18smoke.js      # 期望最后一行 ALL OK
& $node D:\Baker\test\v183smoke.js     # v18.3 运营板块
& $node D:\Baker\test\v184smoke.js     # v18.4 运营补全（合同/品牌/城市/渠道）
& $node D:\Baker\test\v185story.js     # v18.5 剧情模式（9 场/5 万/shock/存档隔离）
& $node D:\Baker\test\v185spot.js      # v18.5 现货（12 品种/买卖/额度/转产线）
& $node D:\Baker\test\v185kline.js     # K 线引擎（时间桶/倍速映射/补齐/落盘）`r`n& $node D:\Baker\test\v191ui.js        # v19.1 K 线面板 UI（需 tasklist 无 msedge）
& $node D:\Baker\test\v185fx.js        # v18.5 订单簿（28 品种/10 档/冲击/日终回写）
```

> 端口 8848 可能被上一次会话的服务占用；`Invoke-WebRequest http://127.0.0.1:8848/` 能通就不用重启。
> 会话环境里系统 python/node 是 Microsoft Store 占位符，**必须用上面两个内置运行时**。

---

## 0.5 最新状态：v19.20.0（实验性入口 · 实时 K 线引擎）（2026-12-15）

| 项 | 值 |
|---|---|
| 版本 | **v19.20.0**（`web/sw.js` / `desktop/app/sw.js` / `android …/www/sw.js` = `baker-v19.20.0`；安卓 `versionCode 19200` / `versionName "19.20.0"`；`desktop/package.json` 19.20.0） |
| **v19.20 实验性入口 · 实时 K 线引擎** | 独立实验入口 `exp-kline.html`（大厅顶部「实验性入口 · 实时 K 线引擎」卡 + 31 号版本卡；配套 `exp-kline-selfcheck.html` 73 项自检、`test/klineexp.js` 23 项验收）：KlineEngine 1.0.0（模板 `kline/` 搬入为 `web/exp-kline-engine.js` + `exp-kline-engine.css`），`KlineEngine.createPanel()` + MockFeed 模拟行情、暂停/恢复（链路 SIM/PAUSED + 状态灯）、`panel.pushTick` 外部注入、graphite/tbx 主题切换、十字线/滚轮缩放/拖拽平移/键盘操作；模板 `_pulseDue` 与 `_render` 加 `pulseAge>=0` 防护避免负半径 `IndexSizeError`；**不改 `app.html` 游戏引擎与剧情模式** |
| **v19.19 消息中心与设置** | 顶栏固定「消息中心」：tabs 筛选（全部/关注/风险/情报/系统）+ 搜索 + 关注 chips（增删）+ 阈值 + 置顶/已读/清空 + WebAudio 提示音；每个可交易条目旁 `＋` 一键关注并整行高亮；事件盘改为 `ui.js` 一等板块（修「进去出不来」：根因是 v16 自绘板块栏覆盖了 `data-act=mkt` 委托）；剧情第一幕 `unlock.js` 放开信息流（`infoTabs()` 合并进第一幕解锁集）；新增设置中心（缩放/分辨率/全屏/无边框/置顶/画质档/减少动态/音量/试听/恢复默认，`baker.settings.v1`）；桌面壳加 `preload.js` + `ipcMain` 六通道（`setSize/setFullscreen/setOnTop/setFrame/relaunch/info`），`desktop/main.js` 读 `baker-settings.json` 决定初始窗口 |
| **v19.18.1 补丁** | **F4 修复**：`writeText()` 每帧覆盖 `rec.toText`，跳帧时末值停在前一档；改为「DOM 纯写 + `landText()` 落目标」，`tick()/flush()` 收尾写目标文本。回归项 `test/pricemotion.js` 新 12 节（阻塞主线程 260ms 后断言末值 `101.23`）。**测试底座**：`test/termui.js` 的 CDP 探活从 `fetch` 换成核心 `httpGet`，规避 Node 24 undici 在 DevTools FIN 上的随机 `ERR_ASSERTION` |
| **v19.18 节奏与观感** | 默认时间暂停（`rt=1` 开局 `paused=true` + 底栏「⏸ 已暂停」胶囊）；开屏只放第一个抉择、可收起（收起只关 DOM 不重置，入口带未读角标）；目标驱动推进（五幕 **90 回合** / 15 个节点 / 14 个目标，目标没清空不放行）；板块逐步解锁（首幕 4 块 `ops,spot,kline,log`，其余 20 个上锁 + toast）与一次性引导卡（落盘 `tip_<panel>`）；价格读数 220ms 插值去闪动；`index.html` / `app.html` 开屏动画补收尾（渐隐 440ms + 可跳过） |
| 入口 | 剧情 2.0：`story.html`（存档 `baker.story2`，与自由模式隔离）或 `app.html?mode=complex&seat=solo&imm=1&v=19&rt=1&story2=1`；剧情一章旧入口 `story.html?story=1`（`baker.v18s.story.*`）；自由模式 `app.html?mode=complex&seat=solo&imm=1&v=19&rt=1` |
| 新增文件（v19.15 CG 美术包） | `web/assets/story2/cg/`（15 张 1600×900 WebP + `manifest.json`）、`tools/cg-web.py`、`test/story2art.js`、`docs/v19.15-美术包实装.md`；v19.14 新增的 `web/data-story2-art.js`、`web/story2-art.css`、`docs/story2-art-guide.md`、`test/story2b.js`、`test/story2ui.js` 保留 |
| 改动文件（v19.15） | `web/ui-story2.js`（`paintArt()` 真图接线 / 切幕预取 / 幕间 open CG / 结局 close CG / 角标「本场 · subject」）、`web/story2-art.css`（双图层 600ms 交叉淡入 / 三套 Ken Burns / `data-hasimg` 兜底 / 260px 高）、`web/story2.css`（角标覆盖 + 账单 80ms 逐行 72–95 行）、`web/engine-story2.js`（spot 归 trade / 合同按 code 预检补挂 / 情报按 id·kind 预检 / `fx.cash` 封底）、`web/data-story2.js`（9 处 kind / 4 处 `days:30` / 现金额度 / 2 条回血 / 结局阈值 / 开局线索 12）、`web/sw.js`（VERSION + 15 张 CG PRECACHE + `/assets/story2/` 运行时缓存）、`web/index.html`（26 号卡 v19.15）、`test/story2b.js`、`test/story2ui.js` |
| 终端层（v19.16） | `web/terminal-fx.js`（16.8KB，美术包 `ui/` 内实现直接接线，仅补 `dotInit` 导出）、`web/terminal-ui.css`（17.3KB，工业铭牌皮肤）、`web/terminal-app.js`（新增，适配层：生成 HUD / `.tbx-board` / `.tbx-dot` / `.tbx-seal` / `.tbx-fx-layer` 脚手架并驱动 `BakerFX`）、`test/termui.js`（27 项）、`docs/v19.16-终端美实施装.md`、`docs/v19.16-视效制作指南.md`；`web/app.html` 加 css + 末尾两脚本（只守卫 `#pane-market`，剧情页不加载） |
| 界面（v19.15 图层） | 五幕 15 张 CG 真图层：同 art 不重绘、异 art 交叉淡入 600ms、`open` 26s/`turn` 22s/`close` 26s Ken Burns；幕间黑卡吃该幕 open（blur 18px + 55% 压暗）、结局吃 close（`brightness .3`）；`prefers-reduced-motion` 全降级；`data-hasimg=0` 回退渐变点阵无黑框；结局账单 7 行 80ms 逐行 |
| 测试 | `lobby` 11、`v1918ui` **112**、`termui` 27、`story2` 29、`story2b` 48、`story2goals` 93、`story2art` 48、`story2c` 110、`story2ui` 141、`pricemotion` **48**（含 F4 回归）、`.t4check/verify` 40、`.t4check/skip` —— 11 套全部 ALL OK（`node -r ./.t5check/fetch-shim.js …`；CDP 探活已改核心 http） |
| 发布物 | `release\` 下 `BAKER-TERMINAL-19.20.0.apk` / `BakerTerminal-Setup-19.20.0.exe` / `BakerTerminal-Portable-19.20.0.exe`，byte 数与 SHA256 见 `release\SHA256-19.20.0.txt`（另有 `apk-sha256.txt` 单行）；三处版本号一致（`sw.js` ×3 = `baker-v19.19.0`、gradle `19190 / 19.19.0`、`package.json` 19.19.0） |

**下一步**：v20 规划见 `docs/plan-v20-master.md`；CG 仍是程序化占位图，画师按同名覆盖 `web/assets/story2/cg/*.webp` 后重跑 `python tools/cg-web.py --check` 即可，代码零改动。遗留项见 §8。

---

## 0.6 双正式入口与发版流程（v19.18.2 立规）

大厅顶部只有两条「正式入口」，其余都只是版本卡。**规则：每次发版先在大厅列表加版本卡；等该版本稳定实装（回归全绿 + 独立验收通过）后，再把两个模式的正式入口回写到这条稳定线。**

| 入口 | 位置 | 指向 | 稳定线 |
|---|---|---|---|
| 剧情模式 · 正式入口 | `web/index.html` 剧情卡 →「进入剧情模式」 | `story.html`（2.0 卡置顶，三张开局 + 继续 2.0） | 2.0 稳定线（当前 v19.18.2） |
| 自由模式 · 正式入口 | 同页剧情卡下方「自由模式 · 正式入口」 | `app.html?mode=complex&seat=solo&v=19`（另有多人/沉浸/简易） | 19.x 稳定线，存档命名空间 `baker.v19…` 不漂移 |

发版检查单：

1. `test/lobby.js` 11 项全绿（两入口存在、href 正确、六个入口 URL 200、无 JS 错误）；
2. 版本号三处一致（`sw.js` ×3 / gradle `versionCode+versionName` / `desktop/package.json`）；
3. 大厅新增版本卡，标签写「实装」；卡片内 `试一局` 链接钉 `v=19`；
4. 稳定后回写两处正式入口（本文 §0.6 就是回写目标），并把上一版卡片标「归档」；
5. 重建 APK 与桌面包、更新 `release\SHA256-<版本>.txt`、同步 `web/docs` 与两个外壳目录。

---
---

## 1. 这个项目是什么

一个**纯前端、零构建、零依赖**的单页交易模拟游戏，题材是《明日方舟》+《终末地》同人（泰拉 / 塔卫二联合交易终端）。玩家扮演经纪人/管理员，在一个回合制市场里交易期货、股票、基金、外汇与代币，读新闻、辨真假、经营产线、积累名声。

核心设计三句话：

1. **押信息不押数字**——价格是"市场相信了什么"的函数，不是真实价值的函数。
2. **新闻永远不碰现货**——事件改真值，新闻只改"预期溢价"，到期交割时由真值把价格拉回。
3. **一切都有代价**——核实要钱、收买要留把柄、打假要结仇、扩产要压价。

存档用 `localStorage`，键名由 `web/save.js` 统一生成：`baker.<v18|182|183|184|185|v18s>.<complex|simple>.<solo|multi>.<std|imm>[.<难度>].<auto|slot1..3>`；剧情模式固定 `baker.v18s.story.auto`，清空剧情只删 `baker.v18s.` 前缀；旧键 `baker.auto|slotN` 只在模式完全一致时迁移（保留旧键）。

---

## 2. 目录与文件地图

```
D:\Baker
├─ web\            ★ 全部游戏代码（唯一的源码目录）
├─ android\        Android 壳（WebView + assets\www 是 web 的镜像）
├─ desktop\        Electron 壳（main.js + app\ 是 web 的镜像）
├─ release\        发布产物（apk / exe / SHA256 清单）
├─ docs\           设计与规划文档（见 §12）
├─ test\           零散的 Node 冒烟测试（见 §8）
├─ tools\          gradle 8.7 + jdk17（构建用）
├─ lab\ test2\ backup\ build\  历史实验目录，**不要动**
└─ handoff\        自动生成的 handoff（内容是坏的，忽略）
```

### 2.1 `web\` 关键文件（60+ 个文件，按职责）

| 文件 | 职责 |
|---|---|
| `index.html` | 大厅：模式卡片 + 版本入口 |
| `app.html` | 主界面骨架：顶栏 / 左栏 7 页签 / 中栏市场 / 右栏 7 页签 / 底栏推进 |
| `codex.html` `codex.js` `codex.css` | 百科信息库（90 条辞条） |
| `data.js` | 基础数据：`COMMODITIES`(8)、`SOURCES`(7)、`COMPANIES`(8)、`STOCK_TPL`、`VERIFY_TIERS`、`CHANNELS`、`MACRO`、`SECTORS` |
| `data9/11/12/13*/17/18.js` | 各版本新增数据（13x/13y/13z 是百科辞条） |
| `engine.js` (83KB) | 主引擎：回合、订单、持仓、结算、价格链、`SAVE_FIELDS`、`serialize/fromJSON` |
| `engine6.js` | 事件层与新闻管线（`makeDraft/commitDraft/makeNews`，8 处插入点） |
| `engine8/9/11/12.js` | 银行股票 / 经营产线 / 双轨世界 / 媒体立场 |
| `engine18.js` | **v18 媒体生态**：稿件生成、口径漂移、转载、打假、台账 |
| `engine18b.js` | **v18.3 运营方法层**：`ops18init/ops18project/ops18ledger/ops18setRoute/ops18buyRnd/ops18setStaff/ops18audit/ops18compliance/ops18digest/ops18view/ops18Enabled`，不改 engine11 公式 |
| `data18b.js` `ui18b.js` `v18b.css` | v18.3 数据（8 步/4 路线/10 研发/8 劳资事件）、7 子页视图、独立样式（全部 `.ops18-` 前缀） |
| `engine18c.js` | **v18.4 市场层**：`ops184init/ops184City/ops184Channel/ops184Market/ops184GenBoard/ops184Offers/ops184Sign/ops184Decline/ops184Cancel/ops184stats/ops184after`；合同板走 engine11 `ops11Contract`，自建履约/违约判定 |
| `data18c.js` `ui18c.js` `v18c.css` | v18.4 数据（8 城 24 线并入 `ROUTES`、4 渠道、合同参数）、10 子页视图（动作 `ops4-*`）、独立样式 |
| `story.html` `data18n.js` `v18n.js` `v18n.css` | v18.5 剧情大厅、3 章 9 场数据、叙事运行时（`{turn,flag}` 触发、舞台/选项、shock 改写行情）、样式 |
| `data18s.js` `engine18s.js` `ui18s.js` `v18s.css` | v18.5 现货：12 品种、买入/卖出/转产线/额度、左栏「现货」面板 |
| `data18f.js` `engine18f.js` `ui18f.js` `v18f.css` | v18.5 订单簿生态：28 品种双边 10 档、撮合/冲击/情绪→资金流/日终回写、左栏「交易所」面板（动作 `fxo-*`） |
| `v18k.js` `ui18k.js` | v18.5 K 线引擎（周期聚合/倍速映射/历史单独存档）与「行情」面板 |
| `ui.js` (73KB) | 主渲染：`renderAll/renderNews/renderPositions/renderRisk/renderOps` + `[data-act]` 事件委托 |
| `ui8/9/11/12.js` | 各版本面板渲染 |
| `ui18.js` | v18「舆论」页整页渲染 + 情报流徽章装饰 |
| `v10/14/15/16/17.js` | 调试页 / 新手链 / 期权 ETF 外汇 / 事件合约公司主体 / 记者收买章年 |
| `v16ops.js` | 沉浸模式（扮演管理员） |
| `style.css` + `v3/5/8/9/10/11/12/14/15/16/17/18.css` + `mobile.css` | 样式，逐版追加，**不改老文件** |
| `sw.js` | Service Worker；`VERSION` 必须随发版自增 |
| `pwa.js` | 注册 SW、安装提示 |
| `alerts.js` `alerts-style.css` | 提醒中心 |
| `story2.html` `engine-story2.js` `data-story2.js` `ui-story2.js` `story2.css` | v19.13 剧情 2.0：独立叙事状态机（暗值/旗标/筛选/动作/结局/账单）+ 五幕 53 场数据 + 舞台 UI + 样式（`?story2=1` / `story.html`） |
| `data-story2-art.js` `story2-art.css` | v19.14 插画槽位（53 场 / 15 art / 5 幕色）+ v19.15 真 CG 图层（双层交叉淡入 / Ken Burns / `data-hasimg` 兜底） |
| `assets/story2/cg/*.webp` + `manifest.json` | **v19.15 剧情美术包**：15 张 1600×900 WebP（1,658.9 KB）；**只进剧情模式**，自由/无限模式零引用（`test/story2art.js` 守） |
| `story2-bridge.js` | 剧情 → 自由模式单向带出（`Bridge.apply`，幂等 `s.transferred`） |

### 2.2 `app.html` 的加载顺序（**改这里前先看**）

```html
样式：style.css → v3 → v5 → v8 → v9 → mobile → v10 → v11 → v12 → v15 → v16 → v14 → v17 → v18 → v182 → v18b → v18c
脚本：data → data9 → data11 → data12
     → engine → engine6 → engine8 → engine9 → engine11 → engine12
     → save → ui8 → alerts → ui9 → ui → v10 → ui11 → v15 → v16
     → data17 → data182 → data18b → data18c → data18n → v17 → v16ops → v14 → ui12 → pwa
     → data18 → engine18 → engine18b → engine18c → engine18s → engine18f → v18k
     → ui18 → v182 → ui18b → ui18c → ui18s → ui18k → ui18f → v18n
```

**新版本文件一律排在同类最后**（data18c 紧跟 data18b、engine18c 紧跟 engine18b、ui18c 最后）。v18.5 的硬约束：`engine18s/18f` 必须在 `engine18c` 之后（包装 advance/tick），`v18k` 在 `engine18f` 之后，`v18n` 必须最后（剧情舞台只装饰不改渲染）。

---

## 3. 架构与不可破坏的约定

### 3.1 定价链（碰了就是事故）

```
事件(真值层, 隐藏) → 现货中枢 spot → 每合约未来预期 premium → 期货价 → 成交
                                        ↑
                          新闻/媒体口径（只允许改这里）
```

- 新闻**永远不碰 `spot`**；只改 `premium`。
- 事件层的旋钮只有四个：`truth`（真值）、`chain.demand/capacity`（供需产能）、`macro.policy/spread`（政策/利差）、`premium`（预期）。
- 交割时由真值把价格拉回，这是"假消息最终会破"的机制来源。

### 3.2 模块注入范式（新文件照抄）

```js
(function (root) {
  'use strict';
  var BE = root.BakerEngine; if (!BE) return;
  var P = BE.prototype;
  if (P.v18init) return;                       // ← 幂等守卫，必须有
  var old = P.advance;
  P.advance = function () { /* 前置 */ var r = old.apply(this, arguments); /* 后置 */ return r; };
  P.v18init = function () { /* 构造期补字段 */ };
})(typeof window !== 'undefined' ? window : this);
```

Hook 点：`P.advance`（回合）、`P.resolveNews`（新闻落地）、`P.serialize`/`P.fromJSON`（存档）。

### 3.3 存档兼容

- 新增字段**必须**进 `engine.js` 的 `SAVE_FIELDS`，否则老存档读进来是 `undefined`，会炸。**例外**：整块子对象（如 v18.3 的 `ops18`）可在包装 `Engine.prototype.serialize` 里追加、在 `fromJSON` 里自动拷贝，避免动 83KB 的 `SAVE_FIELDS` 数组。
- 键名由 `web/save.js` 统一生成：`baker.<v18|182|183|184>.<complex|simple>.<solo|multi>.<std|imm>[.<难度>].<auto|slot1..3>`；**不要再直接读写 `baker.auto`**，用 `BakerSave.read/write/remove`。
- 旧键 `baker.auto|slot1/2/3` 由 `BakerSave.migrate()` 在开局时迁移：只有模式（complex/simple、solo/multi、std/imm）完全一致才复制，旧键保留不删。
- 载入走 `BakerEngine.fromJSON(json)`（不是 `E.fromJSON`）；读档后 UI 会强制 `endless=true`、`maxTurn>=1e6`，旧终局自动 `revive()`。
- 每个版本引擎在自己的 `serialize` 里写 `__v` 版本标记（v18 写 `__v: 18`）。

### 3.4 编码纪律（血泪）

- 所有 `web/*.html|js|css` 必须是 **UTF-8 无 BOM**。
- **禁止**用 PowerShell 默认编码批量改写这些文件：v17 曾因 GBK 往返把 `<` 写成 `?`，界面出现 `閳?/span>`，靠从 `android\...\assets\www\app.html` 的干净副本恢复。
- 安全写法：编辑工具，或
  `[IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($false)))`。
- 校验：`Select-String -Path web\*.html -Pattern '\?'` 看有没有 `?/span>` 这类残渣。

### 3.5 Service Worker

改完 `web/` 里任何被缓存的资源，**必须**把 `web/sw.js` 的 `VERSION` 自增（`baker-v18.0.1` → 下一个版本号），并把新文件加进 `PRECACHE`。否则玩家端（尤其安卓 WebView）看到的是旧缓存——这是历史上最常踩的坑。

---

## 4. 版本演进（一句话一版）

| 版本 | 主题 | 留下的东西 |
|---|---|---|
| v1–v3 | 期货 + 信息传导 | 8 品种、3 交割、真假新闻、档案 |
| v4–v6 | 订单簿 / 事件合约 / 新闻渲染 | `engine6` 事件管线 |
| v7–v8 | 实时 tick / 银行股票基金 | `engine8`、`ui8` |
| v9 | 经营产线 + 四币外汇 + 沉浸模式 | `engine9`、`v16ops` 前身 |
| v10 | 无限回合 + 手机适配 | `v10.js` 调试页、`v10.css` |
| v11 | 双轨世界（事件隐藏 / 新闻显性） | `engine11`、`v11-双轨系统.md` |
| v12 | 媒体立场漂移 / 跨资产 / 季报 | `engine12`、`ui12` |
| v13 | 百科信息库 | `data13*`、`codex.html` |
| v14 | 新手任务链 / 键盘 / 结算摘要 | `v14.js` |
| v15 | 期权 ETF 外汇 / 回购 / 分红 | `v15.js`（40KB，最大单文件） |
| v16 | 资金成本 / 事件合约 / 公司主体 / 沉浸 | `v16.js`、`v16ops.js` |
| v17 | 记者 / 转载 / 收买 / 五章 / 无限回合+季度结算 / 新手引导 13 步 | `data17.js`、`v17.js` |
| **v18** | **媒体生态 2.0 + 信息分层** | `data18.js`、`engine18.js`、`ui18.js`、`v18.css` |
| **v18.1** | **无限推进兜底 + 存档分流** | `web/save.js`、`applyBan/compactMemory/revive`、`test/v181smoke.js`、`test/uismoke.js` |
| **v18.2** | **实时浮动 + 四难度（实验 `?v=182`）** | `web/data182.js`、`web/v182.js`、`web/v182.css`、`test/v182smoke.js`、`test/v182ui.js` |
| v18.3 / v18.4 | 运营板块 / 运营补全 | `engine184.js`、`ui184.js`、`v184.css` |
| v18.5 | 剧情一章 + 现货与金融生态 | `story.html`、`story.js`、`data185.js` |
| v19.0–v19.1 | 城市经济 / 行情引擎（`?v=19`） | `engine19.js`、`city19.js`、`data19.js` |
| v19.2–v19.7 | 撮合 2.0 / 行情三改 / 情报资产 / 商会 / 把柄与二级市场 | `engine195.js`、`data195.js`、`engine196.js`、`data196.js` |
| v19.11–v19.13 | 多视图 / 多视图二 / **剧情 2.0（五幕 53 场）** | `engine-story2.js`、`data-story2.js`、`ui-story2.js`、`story2.css`、`story2.html` |
| **v19.14** | **剧情演出升级** | `data-story2-art.js`、`story2-art.css`、`test/story2b.js`、`test/story2ui.js` |
| **v19.15** | **剧情 2.0 美术包实装（15 张 CG 真图层 + 遗留时点错位修复）** | `web/assets/story2/cg/*.webp`、`tools/cg-web.py`、`test/story2art.js`、`docs/v19.15-美术包实装.md` |
| **v19.16** | 终端美术层（HUD / 大字报 / 点阵 / 雨幕·CRT） | terminal-fx.js、terminal-ui.css、terminal-app.js、test/termui.js |
| **v19.17** | 剧情终端皮肤（切角 / 黄黑条 / 状态灯 / 清单行 / SYS 页脚） | story2.css（v19.17 段）、docs/v19.17-视效制作细节.md |
| **v19.18** | 剧情节奏与终端观感（默认暂停 / 开屏单抉择可收起 / 目标驱动 90 回合 / 板块解锁 + 一次性引导 / 价格去闪动 / 开屏收尾） | `web/unlock.js`、`web/fx-price.js`、`web/fx-price.css`、`test/v1918ui.js`、`test/story2c.js`、`docs/v19.18-演出节奏.md` |
| **v19.18.1** | 补丁：价格末帧落地（F4）+ 测试底座（CDP 核心 http） | `web/fx-price.js`（`landText`）、`test/pricemotion.js`（F4 回归）、`test/termui.js` |
| **v19.19** | 消息中心 / 关注按钮 / 事件盘修复 / 剧情第一幕信息流 / 设置中心（`settings.js` + `settings.css` + `desktop/preload.js`） | `web/alerts.js`、`web/ui.js`、`web/v16.js`、`web/unlock.js`、`web/v16.css`、`web/settings.js`、`web/settings.css`、`web/app.html`、`desktop/preload.js`、`desktop/main.js`、`desktop/package.json`、`test/v1919.js`、`test/settings.js`、`test/msgcenter.js` |
| **v19.18.2** | 双正式入口：剧情 2.0 正式线 + 自由 19.x 稳定线（`v=19`）；发版规则写进 §0.6 | `web/index.html`（自由入口卡 / 30 号卡）、`web/story.html`（2.0 置顶 / 1.0 归档）、`test/lobby.js` |

---

## 5. v18 详解（当前版本）

### 5.1 五项用户决策的落地

| # | 决策 | 落地方式 |
|---|---|---|
| 1 | 新增一级页签 | 保留「舆论」页签并整页重做为媒体生态页（运营页签按计划排到 v18.1） |
| 2 | 官方型 | 协议通讯社 AA 归 `wire`，事实稿占 70%，记者"照本宣科" |
| 3 | 两套并行 | 旧口径（7 信源 + cred/truthy）与新口径（12 机构 + 四类稿）同时跑，互不覆盖 |
| 4 | 占位 | 运营一级页签只留设计文档与字段位 |
| 5 | 暂不影响 | 版面节奏只改信息密度，**不参与结算** |

### 5.2 媒体生态结构

- **12 家机构**（`data18.OUTLETS`）：AA 协议通讯社、EI 终末地内刊、LN 龙门商业联合会、RI 罗德岛简报、2P 企鹅物流快报、T2 塔卫二观察者、BM 黑市暗语、JH 龙门晚报、TD 塔卫二地方台、HX 星火财经周刊、VK 维多利亚工业观察、SD 晒网自媒体。
- 每家字段：`type`（wire/institution/finance/general/underground）、`line`（口径 −0.85…+0.85）、`base`（口径基线）、`reach`（传播半径）、`acc/acc0`（当前/初始准确率）、`sensational`（耸动度）、`drift`（漂移系数）、`beats`（条线）、`published/hits/misses/debunked/grudge`（台账）。
- **口径漂移**每回合：`line = clamp(line*0.92 + (hits−misses)*0.004 + (base−line)*0.02 + 噪声, −0.85, 0.85)`。
- **准确率**：命中 `acc*0.96+0.04`；错报 `acc*0.94`；被玩家打假 `×0.90`。
- **转载**：`reach ≥ 0.35` 的其他机构有概率搬稿，带 `repostOf` 与「转载」标。

### 5.3 四类稿件与词表闸

| 类型 | 来源模板 | 写法约束 |
|---|---|---|
| `fact` 事实 | `FACT_TPL`(12) | 正文禁止判断词，命中 `LEXICON.factBlack`(28 词) → 自动降级为 `verdict` 并记 `bad` |
| `verdict` 判断 | `VERDICT_TPL`(10) | 可带判断，需依据 |
| `forecast` 预测 | `FORECAST_TPL`(8) | 必须给方向 + 依据 |
| `rumor` 传闻 | `RUMOR_TPL`(8) | 无来源、无责任人 |

- 模板按 `dir`（偏多/偏空/中性）分池挑选，股票类只走 `finance/society` 口径（避免"龙门银行装船"式串味）。
- 每条稿件带 `claims`（≥2 条可核验原子事实：交易代码 / 现价 / 见报时段）。

### 5.4 版面节奏

`dense` 6 篇/回合 ｜ `normal` 3 ｜ `calm` 1。超出额度的稿件 `brief=true`（只出标题）。存 `this.s18.pace`，进存档。

### 5.5 台账

`this.s18.ledger` 记录证伪与玩家打假；`v18Stats()` 只回最近 8 条（`slice(-8).reverse()`）。

### 5.6 接口速查

```js
E.v18init()                       // 幂等初始化（构造函数里已调用）
E.v18Stats()                      // {articles, kinds, pace, outlets[], ledger[], debunked}
E.v18Feed(limit)                  // 稿件流
E.v18Pace('dense'|'normal'|'calm')
E.v18Debunk(newsId)               // 公开打假 → {ok, msg}
E.v18Outlet(code) / E.v18PickJournalist(code) / E.v18KindOf(news)
E.s18 = {ver, outs, jr, articles[], ledger[], pace, seqArt, seqLed}
```

### 5.7 v18.2 实验版（`?v=182`，与 v18 入口分离）

新增文件：`web/data182.js`（四难度参数 + 教学裁剪）、`web/v182.js`（选择器 / 难度应用 / 实时条接管）、`web/v182.css`、`docs/v18.2-实时浮动与难度.md`。

- 入口：`app.html?v=182&mode=complex&seat=solo&rt=1`；不带 `dif` 先弹四难度选择器，选择后 `location.replace` 补参数。
- 难度参数：`E.diff`、`E.susLimits`（默认 100/200/300，按难度缩放）、`Engine.prototype.diffPnL`（盈利/亏损倍率）、起始资金倍率只乘一次（`E.diffApplied` 落盘）。
- 教学：`data182.applyGuide()` 仅在 `?v=182` 时把 `window.BAKER_DATA17.GUIDE` 裁成 15/9/6/6 步（管理员含词条全解+特权清单；面对现实把「时间不会停」放第一步），**v18 入口读到的仍是原 13 步**。
- 实时：`ui.js` 的 `rt`（5s/时、8 时/天）现在由 `v182.setupRt()` 接管；普通难度开局暂停，点「▶ 开始」；「面对现实」无暂停按钮、条上显示「⏳ 时间锁」，只能 1×/2×/4×/8× 与跳到日终。
- 存档：`baker.v182.<complex|simple>.<solo|multi>.<std|imm>[.dif].<auto|slot1..3>`，四个难度各自独立；v18/v18.1 存档键不变。
- 测试：`test/v182smoke.js`（逻辑）、`test/v182ui.js`（headless Edge + CDP）。


---

## 6. 构建与发布

### 6.1 版本号要改三处（**最容易漏**）

| 位置 | 字段 |
|---|---|
| `desktop\package.json` | `"version": "19.18.2"` |
| `android\app\build.gradle` | `versionCode 19182` + `versionName "19.18.2"` |
| `web\sw.js` + `desktop\app\sw.js` + 安卓 `assets\www\sw.js` | `VERSION = 'baker-v19.18.2'`（`PRECACHE` 记得补 `./fx-price.js`、`./unlock.js`、`./story2-art.css`、`./data-story2-art.js`、`./story2-bridge.js`、15 条 `./assets/story2/cg/*.webp`、`./terminal-ui.css`、`./terminal-fx.js`、`./terminal-app.js`） |
| `web\index.html` | 车头 `sub` 与 footer 版本号 + 大厅版块（新增 `<div class="tag">N</div>` 段） |

> `desktop\app\sw.js` 是 `web\sw.js` 的同步副本，改一处要同步另一处，否则桌面包里的 SW 版本对不上。

### 6.2 同步 web → 壳工程

```powershell
robocopy D:\Baker\web D:\Baker\android\app\src\main\assets\www /MIR /XF _*.html
robocopy D:\Baker\web D:\Baker\desktop\app /MIR /XF _*.html
# 返回码 1 = 有文件复制成功，属正常；不要当失败
```

`_*.html` 是调试用的临时页面（iframe 截图壳、冒烟页），不要打进包里。

### 6.3 安卓

```powershell
cd D:\Baker\android
$env:JAVA_HOME='D:\Baker\tools\jdk17\jdk-17.0.21.1+2'
& 'D:\Baker\tools\gradle-8.7\gradle-8.7\bin\gradle.bat' assembleRelease --console=plain
# 产物 app\build\outputs\apk\release\app-release.apk（约 1MB）
```

签名：`android\baker-release.jks`（已在 `build.gradle` 里配好，`applicationId = ai.baker.terminal`）。

### 6.4 桌面

```powershell
cd D:\Baker\desktop
# electron-builder 内部要调 node，必须先把内置 node 放进 PATH
$env:PATH = "D:\DSH\resources\runtime\primary-runtime\dependencies\node\bin;" + $env:PATH   # PS5.1 下 electron-builder.CMD 可能找不到 node，直接 node cli.js 更稳：
& 'D:\DSH\resources\runtime\primary-runtime\dependencies\node\bin\node.exe' '.\node_modules\electron-builder\cli.js' --win nsis portable --publish never
```

坑：① `dist` 目录被上一次的安装包占用会报 `Can't open output file`——换输出目录或先删旧的；② PS5.1 用 `electron-builder.CMD` 偶发找不到 node（`无法将…node.exe 项识别`），改用上面的 `node cli.js` 直调；③ pnpm 结构下 asar 校验工具在 `node_modules\.pnpm\@electron+asar@3.4.1\node_modules\@electron\asar\bin\asar.js`；④ 首次构建若卡在 `winCodeSign-2.6.0.7z` 解压报 `Cannot create symbolic link : 客户端没有所需的特权`，是 7z 里的 darwin 符号链接没权限——手动把缓存里的 `winCodeSign\*.7z` 解到 `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0\` 并加 `-x!darwin*`，再重跑即可；⑤ 旧进程占着 `dist\win-unpacked\resources\app.asar` 时删不掉，直接用 `-c.directories.output=dist1914` 换输出目录。

**v19.15 这轮的三条实测补充**（都在 §6.3/§6.4 命令之外）：

- **别用 PowerShell 改 gradle 文件**。PS5.1 的 `Set-Content -Encoding utf8` 会写 UTF-8 BOM，gradle 直接炸 `Could not compile build file ... Unexpected character: '?' @ line 1`（上次靠 `_stripbom.js` 救回）。改 `build.gradle` 用编辑工具，改完验首字节必须是 `70 6C 75`（`plu`），不是 `EF BB BF`。
- **`--config.win.signAndEditExecutable=false`**：不签名就不必解 winCodeSign，绕开 ④ 的 darwin 符号链接权限问题（本轮全程没碰 7z）。
- **输出目录写进命令里**：`--config.directories.output=dist1915`（照旧别信默认 `dist`）。asar 校验用 `asar extract-file` 抽 `app\sw.js` 与 15 张 CG 再比对哈希。

- **换输出目录要用 `--config.directories.output=`**，不是 `-c.` —— 后者会被 CLI 当成配置文件路径，报 `ENOENT ...\.directories.output=dist1916`。本轮 `dist` 里的 `app.asar` 被占，就是靠 `dist1916` 绕开的。
- **APK 校验用 `7za.exe x`**：`Expand-Archive` 不认 `.apk` 扩展名（`.zip` 才行），且会把中文文件名解成乱码；win x64 的 `7za` 在 `desktop\node_modules\.pnpm\7zip-bin@5.2.0\node_modules\7zip-bin\win\x64\`。
- **v19.16 这轮的 asar**：203 文件，`app/terminal-fx.js`、`app/terminal-app.js`、`app/terminal-ui.css` 均在，`app/sw.js` = `baker-v19.16.0`；APK `assets/www` 193 文件、24 份 docs、16 个 CG 条目。

- **v19.18 这轮的两条**：
- **BOM**：`build.gradle` / `package.json` / `sw.js` / `index.html` / `*.md` 一律用 node `fs.writeFileSync(p, t, { encoding: 'utf8' })` 改（或编辑工具），**不要**用 PowerShell `Set-Content -Encoding utf8` —— 它写 UTF-8 BOM，gradle 首行直接 `Unexpected character: '?' @ line 1`。改完复查：`node -e "const b=require('fs').readFileSync('android/app/build.gradle');console.log(b[0]===0xef?'BOM!':'ok')"`（本轮 6 个文件全 `ok`）。顺带：`web/sw.js` 是 CRLF/LF 混排、`web/index.html` 全 CRLF、`docs/roadmap.md` 全 LF，脚本里按文件取 EOL，别一律 `\n`。
- **端口争用**：连续跑 CDP 套件前先清残留 —— 8848（`python -m http.server`）/ 9353（headless Edge 调试口）被上一轮占用时，下一次 `Runtime.evaluate` 会**静默挂起**（脚本不退出、无报错），本轮因此误判过一次「静默截断」。跑前 `Get-Process node,python -ErrorAction SilentlyContinue | Stop-Process -Force`；出包前还要确认没有 Portable / 旧 Electron 在跑（占着 `dist*\win-unpacked\resources\app.asar` 会删不掉，只能换输出目录）。

### 6.5 发布产物

```
release\BAKER-TERMINAL-19.20.0.apk                  byte 数 / sha256 见 release\SHA256-19.20.0.txt
release\BakerTerminal-Setup-19.20.0.exe             byte 数 / sha256 见 release\SHA256-19.20.0.txt
release\BakerTerminal-Portable-19.20.0.exe          byte 数 / sha256 见 release\SHA256-19.20.0.txt
release\SHA256-19.20.0.txt                         apk / setup / portable 三行
release\apk-sha256.txt                             APK 单行哈希（最新版：19.20.0）
```

> v19.18 核对：APK `aapt2 dump badging` = `versionCode 19182` / `versionName '19.18.2'`；`assets\www\sw.js` = `baker-v19.18.1`，`assets\www\fx-price.js` / `assets\www\unlock.js` 在包内；asar 内 `app\sw.js` = `baker-v19.18.1`，`app\index.html` 第 29 张卡与 `app\docs\v19.18-演出节奏.md` 齐全；桌面包仍未签名，首次运行 SmartScreen 会提示。

> 19.17 及更早的产物仍在 `release\` 下（`BAKER-TERMINAL-19.17.0.apk` 3,900,436 B / Setup 83,997,081 B / Portable 83,771,466 B，哈希见 `SHA256-19.17.0.txt`），历史 asar 核对记录见本文旧版。

---

## 7. 测试与验收

### 7.1 语法

```powershell
Get-ChildItem D:\Baker\web\*.js | ForEach-Object { & $node --check $_.FullName }
```

### 7.2 引擎冒烟（无浏览器）

`test\v18smoke.js` 是最完整的模板：自带最小 DOM / localStorage / canvas 桩，然后 `eval` 加载
`data* → engine* → v15 → v16 → data17 → v17 → v16ops → v14 → data18 → engine18`，
构造引擎后逐个 `X.init()`，跑 40 回合并断言。

```powershell
& $node D:\Baker\test\v18smoke.js
```

期望输出末尾：`ALL OK`（1. 注入与数据 / 2. 跑 40 回合 / 3. 打假与节奏 / 4. 存档往返）。

**照抄它写新版本测试**：`test\v16smoke.js` 是没有 DOM 桩的简版（只 `global.window = global`）。

### 7.3 版面截图

用 iframe 壳 + Edge headless（会话里的共享浏览器视口只有 450px 宽，不适合看桌面布局）：

```powershell
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
& $edge --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 `
  --user-data-dir=$env:TEMP\edge_x --virtual-time-budget=25000 --window-size=1440,1000 `
  --screenshot=$env:TEMP\shot.png 'http://127.0.0.1:8848/_v18shot.html#run=26&tab=media'
```

壳页面的套路（v18 版本已删，重建照这个写）：iframe 载 `app.html`，`localStorage.clear()`，
等 `iframe.contentWindow.__baker` 就绪 → 跑 N 回合 → 点掉 `.v17m .v17m-x` 弹窗 → 点 `[data-tab=xxx]` → 截图。

### 7.4 冒烟脚本清单

`test\` 下有 `v3smoke / v5smoke / v10test / v11smoke / v12smoke / v14smoke / v15smoke / v16smoke / v18smoke / v181smoke / v182smoke / v183smoke / v184smoke`，以及 `uismoke.js`、`v182ui.js`、`v184ui.js`（Edge headless + CDP 驱动真实 UI）。**维护状态**：`v18smoke`、`v181smoke`、`v182smoke`、`v183smoke`、`v184smoke`、`uismoke`、`v182ui`、`v184ui`、`story2`、`story2b`、`story2art`、`story2ui`；其余是历史存档。

```powershell
& $node D:\Baker\test\v18smoke.js     # 媒体生态基线
& $node D:\Baker\test\v181smoke.js    # 600 回合 / 监察冻结 / 存档隔离 / 迁移 / 裁剪
& $node D:\Baker\test\v182smoke.js    # 四难度 / 教学分层 / 盈亏倍率 / 监察阈值 / 难度命名空间
& $node D:\Baker\test\v183smoke.js    # v18.3 运营：数据层 / 八步流水 / 路线 / 研发 / 人力审计合规 / 推演只读
& $node D:\Baker\test\v184smoke.js    # v18.4 运营补全：城市/渠道/合同/履约/存档/V18.3 回归
& $node D:\Baker\test\uismoke.js      # v18 入口 UI；需 8848 服务在跑；自动起 headless Edge
& $node D:\Baker\test\v182ui.js       # v18.2 入口：选择器 / 徽标 / 实时条 / 时间锁 / 存档键
& $node D:\Baker\test\v184ui.js       # v18.4 入口：10 子页 / 建厂 / 合同签约 / 城市渠道 / 推演
& $node D:\Baker\test\story2.js       # 剧情 2.0 引擎：开局/筛选/守卫/动作失败/结局/账单/序列化（29 项）
& $node D:\Baker\test\story2b.js      # 保证金口径 / why 透传 / legacy / bridge / 时点错位（48 项）
& $node D:\Baker\test\story2art.js    # 美术包：15 张 CG 规格与映射 / 自由模式零引用 / sw 预缓存（47 项）
& $node D:\Baker\test\story2ui.js     # 剧情 2.0 真 UI：真 CG 演出/弹窗/toast/三开局 60 回合/存档（126 项，需 8848 空闲 + Edge headless）
```

`story2art.js` 是纯 Node 静态断言（无需服务、无需浏览器），改 `assets/story2/`、`data-story2-art.js`、`sw.js` 后先跑它最划算；它会扫「自由模式 94 个文件不引用 `assets/story2/`」，所以**首页/文档里也别写这个路径**（v19.15 发布时踩过一次）。

`story2ui.js` 会自己起 Edge headless（CDP 9341）与临时 8848，跑完截图落到 `shot-ef/v1915/`；机器上已有 8848 在跑时会直接失败，先关掉。

---

## 8. 已知问题与技术债

| 级别 | 问题 | 建议 |
|---|---|---|
| ~~P0~~ | ~~大厅 `index.html` 没有 v18 卡片~~ | **已在 v18.0.1 修复**（大厅第 11 张卡，三个入口都带 `v=18`） |
| ~~P0~~ | ~~安卓长局 300 回合后自动结算~~ | **已在 v18.1 修复**：根因是监察 300 的永久禁入，改为强制清算 + 罚款 + 冻结 15 回合，`state` 不再变 `over` |
| ~~P0~~ | ~~剧情/沉浸/单人/多人共用 `baker.auto`，互相覆盖~~ | **已在 v18.1 修复**：`web/save.js` 按模式分桶，旧档严格同模式迁移 |
| P1 | 长局 serialize 仍需 0.3~0.8s（D600 左右） | 已加 220ms 防抖 + 每 5 回合落盘 + 每 10 回合 `compactMemory()`；再快需移进 Worker |
| P1 | 舆论页在 1440 宽下机构卡为 2 列，卡片文字偏挤 | `v18.css` 的 `.outlets` 网格降到 `minmax(120px,1fr)` 或改 1 列 |
| P1 | 打假台账只回最近 8 条，完整历史没落地 | `s18.ledger` 全量保留，`v18Stats` 用 `slice(0,8)` 只做展示裁剪 |
| P2 | 节奏档不影响结算（用户拍板"暂不影响"） | 等运营板块上线后再解冻，见 plan §13 第 5 条 |
| P2 | `web\_dbg18.js` 是调试残file | 直接删 |
| P2 | `web\` 里还留着 v1 时代的 `sim.js` / `app.js`（未被任何页面引用） | 确认无引用后归档到 `backup\` |
| P2 | 没有统一测试 runner，脚本各写各的 | 可加 `test\run-all.js` 串起来 |
| P3 | 稿件 `claims` 只生成不展示 | 情报流卡片可加"核验点"折叠区 |
| P3 | 桌面端每次打包都要手动把 node 加进 PATH | 写进 `desktop\build.ps1` |
| P2 | v18.2 实时推进只在页面可见时跑（后台标签页被节流） | 后续可换 `Worker` + 时间戳补偿；「面对现实」也没有关页继续走 |
| P2 | v18.2 与 v18 共用同一份 `app.html`/引擎，只是 URL 参数不同 | 回滚只需从大厅移除 `?v=182` 入口；实验参数都在 `data182.js`/`v182.js` |
| P3 | 移动端实时条刚恢复显示（900px 以下），未做真机手势回归 | 用 `debug-localhost-page` 在 390px 视口点一遍开始/暂停/倍速 |
| P1 | v18.3 `ops18` 每回合写 `ledger`（上限 900 行）+ `traces`（40 回合），存档多 ~0.3MB | 已并入 v18.1 的 220ms 防抖 + 每 5 回合落盘；如需再瘦身可把 ledger 改成按线聚合 |
| P2 | **Windows PowerShell 5.1 的 `Get-Content -Raw` 按 ANSI 读 UTF-8**，`Set-Content` 会写出乱码（v18.3 期间 index.html 与 v18.3 文档各坏过一次） | 中文文件只用编辑工具或 `[IO.File]::WriteAllText(..., UTF8Encoding($false))`；校验用 node `readFileSync(...,'utf8')` 看中文 |
| P2 | Service Worker 会让开发中的改动"看不见"（旧缓存先给） | 改 web 后先 devtools → Application → Service Workers → Unregister，或勾 Bypass for network；发版必须自增 `sw.js` VERSION |

---

## 9. 下一步路线

### 9.1 已完成（v18.1 + v18.2 + v18.3 + v18.4，2026-12-09）

1. **v18.1 无限推进兜底**：监察 300 不再终局 → 强制清算 + 罚款 + 禁入 15 回合；`revive()` 兼容旧终局存档；`compactMemory()` 每 10 回合节流内存。
2. **v18.1 存档分流**：`web/save.js` 按「版本 / 剧情或简易 / 单人或多人的 / 标准或沉浸 / 难度」分桶；旧档严格同模式迁移；写入裁剪 + 配额兜底；UI 显示当前存档区。
3. **v18.2 实验版**：实时浮动（开始/暂停/1×/2×/4×/8×/跳到日终）+ 四难度（管理员/纳斯达克/大 A/面对现实）+ 教学分层 + 难度独立存档；入口 `?v=182`，与 v18 完全分离。
4. **v18.3 运营板块**：8 步回合序 + 两列账、4 条物流路线、10 个研发项目、人力/士气/罢工、合规分与内部审计、6 回合只读推演；独立入口 `?v=183`、独立存档；`E.ops18Enabled(false)` 可整层关闭，原经营公式未改。
5. **v18.4 运营补全**：合同板（engine11 长协 + 自建履约/违约判定）、品牌资产与营销、8 城 24 城际线（并入 `ROUTES`，共 28 条）、4 条渠道与城市需求、区域风险事故；10 个子页（`ops4-*`）；独立入口 `?v=184`、独立存档。
6. 测试：`test/v181smoke.js`、`test/uismoke.js`、`test/v182smoke.js`、`test/v182ui.js`、`test/v183smoke.js`、`test/v184smoke.js`、`test/v184ui.js` 全绿；APK 与桌面包 18.4.0 已构建并进 `release\`。

### 9.2 下一步（v18.5 / v19，详见 `docs/plan-v19-master.md`）——**v19.11–v19.15 已全部交付，本节为历史计划**

1. **v18.5 合同议价 + 平台市场**：5 档议价（中标率公式）、城市盘口与需求曲线、6 家 NPC 贸易商；平台成交只写城市库存，不再调 `opsRealPrice`（避免双重压价）。
2. **v18.6 把柄（v17.1 补票）**：scandal 泄漏 0.12×条数、曝光新闻 XZ、季度巡视（把柄 ≥3 → 5% 罚款 + 费率 +0.02% 两季度）。
3. **v18.7 叙事引擎「五幕」**：`data18n.js` 15 场 / 120 拍、`v18n.js` 白名单运行时、五幕目标接 `ops18/ops184`、3 种失败幕；`test/narrcheck.js` 0 错。
4. **v18.8 AI 外接骨架**（默认关闭）：`BakerAI` 契约、四道闸、L2→L1→L0 降级、1200ms 超时、每回合 6 次/6000 tokens。
5. **v18.9 情报资产**：情报市场/卷宗/信息税/NPC 分析师/双学派。
6. **v19 城市经济**：拥堵/仓储/保险/港口事件/跨城套利自动填平；v20 前先做确定性引擎（种子 PRNG + 状态哈希）。

### 9.3 长期

`docs/roadmap-v18-20-plan.md`：v19 双学派与失败叙事、v20 世界种子与多局重开；真联机延到 v21+。

### 9.4 v19.15 之后

- v19.11–v19.15 已交付并发布（多视图 / 剧情 2.0 / 演出升级 / 美术包实装 + 遗留时点修复），`release\` 有全套产物与哈希。
- **下一步是 `docs/plan-v20-master.md`**：v20.0 地基版（统一 `test/run.js` + `tools/build.ps1` + 存档迁移表）→ v20.1 剧情第二章 → v20.2 动效/音频 → v20.3 盘口…
- 基线数字（与计划书的差异、产物实测、阈值现值）已整理在 `docs/v19.15-baseline.md`，改计划书前先读它。

---

## 10. 给下一个 AI 的操作守则

**必须**：
1. 一次只做一个 v18.x，做完立刻跑 `test\v18smoke.js` + 截图 + 打包。
2. 新功能一律新建 `data18x/engine18x/ui18x/v18x` 文件，用幂等守卫挂原型；排队尾加载。
3. 改完 web 就 `robocopy` 同步到两个壳工程，再改三处版本号，再自增 `sw.js`。
4. 数值改动先用 `test\v16smoke.js` / `v18smoke.js` 观察分布，再进界面看。

**绝对不要**：
1. 让新闻直接改 `spot`（定价链是地基）。
2. 用 PowerShell 默认编码批量改写 `web/*.js`（v17 GBK 事故）。
3. 新增字段不进 `SAVE_FIELDS`（老存档直接崩）；整块新子对象例外——见 §3.3，用 `serialize` 包装追加。
4. 把宽表格塞进固定宽度容器（v17.0.1 刚修的"平仓按钮被挤出屏幕"）。
5. 改 `SOURCES` 里既有的 7 个信源代码（会被历史存档和文案引用），只能加字段。
6. 相信 `handoff\` 目录里那个自动生成的 md（内容是坏的）。

---

## 11. 术语表

| 术语 | 含义 |
|---|---|
| 真值 truth | 事件实际影响的基本面数值，玩家看不见 |
| 溢价 premium | 市场对未来价格的预期偏离，新闻**只**改这里 |
| 三时钟 | 事件发生 / 新闻见报 / 价格反应 三个不同回合 |
| 口径 line | 媒体的多空倾向，−1 极空 … +1 极多 |
| 报道类型 | 事实 fact / 判断 verdict / 预测 forecast / 传闻 rumor |
| claims | 稿件里可核验的原子事实 |
| 把柄 scandal | v17 收买媒体留下的可曝光证据 |
| 打假 debunk | 玩家公开指出假稿，代价是与该机构结仇 |
| 版面节奏 pace | 每回合上版面的稿件数（dense 6 / normal 3 / calm 1） |
| 推演视图 | 运营板块里"未来 6 回合价格影响"的只读模拟（v18.3 已实装，`E.ops18project`） |

---

## 12. 文档索引

- `docs/v19.20-实验性K线引擎.md`：本版改点（实验性入口 / KlineEngine 1.0.0 模板实装 / 自检 73 / 验收 23 / 已知限制）
- `docs/v19.19-消息中心与设置.md`：上一版改点（事件盘根因 / 关注 / 消息中心 / 第一幕信息流 / 设置中心 / 桌面壳 IPC / 验收）
- `docs/v19.18.2-双正式入口.md`：本版改点（双入口 / 发版规则 / 验收 / 产物）

| 文档 | 用途 |
|---|---|
| `docs\roadmap.md` | 主路线图 + 全量更新日志（含 v1→v18 每版条目） |
| `docs\plan-v19-master.md` | **v18.5→v21 执行计划书**（现状对照/缺口矩阵/逐版公式与验收/排期/反模式，当前最该先读） |
| `docs\plan-v18-master.md` | v18 初版计划（设计原意 + §0.3 实际执行对照），已被上一份接续 |
| `docs\roadmap-v18-20-plan.md` | v17.1→v20 版本规划与五幕设计 |
| `docs\compare-market.md` | 与市面模拟器的对比、创新点/痛点 |
| `docs\v18-媒体生态2.0.md` | v18 实现细节 |
| `docs\v18.2-实时浮动与难度.md` | v18.2 实验版：四难度参数、实时浮动、教学分层、存档隔离、验收 |
| `docs\v18.3-运营板块.md` | v18.3：8 步账、公式、`ops18` 存档结构、接口表、7 子页、测试与限制 |
| `docs\v18.4-运营补全.md` | v18.4：城市/渠道表、24 城际线、合同公式、履约/违约判定、10 子页、测试与限制 |
| `docs\v19.14-演出升级.md` | v19.14：打字机/插画位/幕间黑卡/确认弹窗/失败态/结局账单/存档两修 |
| `docs\v19.15-美术包实装.md` | **v19.15：15 张 CG 资源清单、双图层与 Ken Burns 规格、缓存策略、三处时点错位修复、平衡重标定、验收与产物** |
| `docs\story2-art-guide.md` | 画师交付规格（构图/色调/命名/替换流程），CG 就按它画 |
| `docs\v17-世界与叙事.md` | 记者、收买、五章、引导 |
| `docs\v15-金融深化.md` / `v16-*.md` | 金融与资金面 |
| `docs\v11-双轨系统.md` | 双轨世界与信息分层 |

---

## 13. 本次会话的收尾状态

- 代码：**v19.20.0**（实验性入口 · 实时 K 线引擎 KlineEngine 1.0.0）；v19.19.0（消息中心 · 关注 · 事件盘修复 · 第一幕信息流 · 设置中心）；v19.18.2（双正式入口）、v19.18.1（F4 补丁）、v19.18.0（节奏与观感）、v19.17（剧场景观皮/视效细则）、v19.16（终端美术层）、v19.15（剧情美术包）保留。
- v19.20 改动：① 大厅新增实验性入口（顶部「实验性入口 · 实时 K 线引擎」卡 + 31 号版本卡，`href="exp-kline.html"` / `exp-kline-selfcheck.html` / `docs/v19.20-实验性K线引擎.md`）；② 模板 KlineEngine 1.0.0 以 `exp-kline-engine.js`（58.6KB）+ `exp-kline-engine.css`（8.4KB）实装，实验页 MockFeed 行情、暂停/恢复、tick 注入、graphite/tbx 主题、侧栏指标、顶栏时钟与状态灯；③ 模板 `_pulseDue` / `_render` 增加 `pulseAge>=0` 防护；④ `sw.js` VERSION + PRECACHE 4 个实验文件；⑤ 版本号 19.20.0 全同步；`test/klineexp.js` 23/23、`test/lobby.js` 11/11
- v19.19 改动：① 消息中心重写（`web/alerts.js` 1030 行：顶栏 `#btn-msg` 未读角标、`#mc-panel` 固定面板、5 筛选 tab + 搜索、关注 chips 增删、阈值、置顶/已读/清空、WebAudio 提示音、旧存档迁移）；② 关注 ＋（`web/ui.js` 行情/股票表、`web/v16.js` 事件盘两表、`.wadd.on` + `tr.watched` 行高亮，唯一数据源 `BAKER_ALERTS.watch`）；③ 事件盘收编 `ui.js` 一等板块（`state.mkt` 取 `bin` 时走 `data-m="bin"` 委托，修「进去出不来」：根因是 v16 自绘板块栏缺 `data-act=mkt`）；④ 剧情第一幕信息流全开（`web/unlock.js` 的 `infoTabs()` / `inFirstAct()`，`BAKER_UNLOCKS` 发布值仍等于 `unlockList(open)`）；⑤ 设置中心（`web/settings.js` + `web/settings.css`：缩放/分辨率/全屏/无边框/置顶/画质/减少动态/音量/恢复默认，`baker.settings.v1`；`desktop/preload.js` + `main.js` 的 ipc 六通道 `setSize/setFullscreen/setOnTop/setFrame/relaunch/info`，读 `baker-settings.json`）。
- 测试（本轮实跑）：`klineexp` 23 全绿；`settings` 30、`msgcenter` 63、`v1919` 16、`v1918ui` 112、`lobby` 11、`story2ui` 141 全绿；其余 `termui` 27、`story2` 29、`story2b` 48、`story2goals` 93、`story2art` 48、`story2c` 110、`pricemotion` 48 未改动、按上版记录仍绿。
- 产物：`release\BAKER-TERMINAL-19.20.0.apk` + `BakerTerminal-Setup-19.20.0.exe` + `BakerTerminal-Portable-19.20.0.exe`（三件 byte 数与 sha256 见 `release\SHA256-19.19.0.txt`）+ `SHA256-19.19.0.txt`；三处版本号一致（`sw.js` ×3 = `baker-v19.19.0`、gradle `19190 / 19.19.0`、`package.json` 19.19.0）；`0.5` 表与 `docs\v19.19-消息中心与设置.md` 已回填。
- 踩坑记录（本轮新增）：① 中文文档一律用 `write` 工具或 node `fs` 写，PowerShell here-string 会按 GBK 落盘造成 mojibake；② 本机没有 `pwsh` 7，脚本走 `powershell -NoProfile -ExecutionPolicy Bypass -File`；③ gradle 的 javac 弃用提示走 stderr，会让 `Tee-Object` 流水线 exit 1，但 APK 已正常产出；④ APK 里的中文 docs 文件名用 python `zipfile` 看是 cp437 乱码（历史现象），Android AssetManager 读取正常；⑤ electron-builder 的 asar 里仍残留 `_dbg18.js` / `_s2run.html` / `_tbx-demo.html` 等 4 个开发文件（`/MIR` 不删被 `/XF` 排除的旧文件），下版用白名单清理；⑥ 桌面壳启动前必须清掉环境变量 `ELECTRON_RUN_AS_NODE`，否则 Electron 以 Node 模式秒退。
- 未做：移动端消息面板 `top:46px` 在窄屏会压住换行顶栏；股票类新闻结案不入消息中心（沿用旧层约定）；设置中心浏览器态无窗口尺寸能力（置灰提示）。

## 14. 新会话开场白（复制即用）

> 我在 `D:\Baker` 继续做 BAKER TERMINAL（泰拉/塔卫二同人交易模拟游戏，纯前端零依赖）。
> 当前基线 v19.20.0（实验性入口 · 实时 K 线引擎 KlineEngine 1.0.0；自由入口 v=19 稳定线，剧情 2.0 独立存档）
> 起服务用内置 python：`D:\DSH\resources\runtime\primary-runtime\dependencies\python\python.exe -m http.server 8848 --bind 127.0.0.1 --directory D:\Baker\web`；
> 语法检查与测试用内置 node：`D:\DSH\resources\runtime\primary-runtime\dependencies\node\bin\node.exe`（不在 PATH），剧情四件套 `test/story2.js`、`test/story2b.js`、`test/story2art.js`（静态 47 项）、`test/story2ui.js` 126 项（自带 Edge headless + 8848，CDP 端口 9341）。
> 规矩：纯前端零依赖、新模块用幂等守卫挂原型、不改定价链（新闻只改 premium 不碰 spot）、新增字段必进 `SAVE_FIELDS`（剧情状态走 `serialize` 里的 `s2`）、存档读写只走 `BakerSave`（剧情 2.0 用 `baker.story2`）、改完必须同步两个壳工程 + 改三处版本号 + 自增 `sw.js` 的 VERSION、所有 web 文件 UTF-8 无 BOM（别用 PowerShell 写中文文件）、新文档记得复制进 `web\docs`。
> 下一步默认是 v20（按 `docs/plan-v20-master.md`；CG 占位图等画师交付后同名覆盖），再按 `docs/roadmap.md` 清剩余项。
