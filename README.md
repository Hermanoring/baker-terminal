# BAKER TERMINAL · 泰拉 / 塔卫二联合交易终端

> 浏览器 / Electron 桌面 / Android 三端一致的本地交易模拟终端。
> 版本：**v19.21.0**（2026-12-16）｜纯静态前端，无后端、无网络请求、零运行时依赖。

![大厅](docs/screenshots/lobby.png)

## 这是什么

BAKER TERMINAL 是一个虚构世界观（泰拉 / 塔卫二）下的**交易模拟游戏**：你在终端里读新闻、看行情、下单、经营公司、管理仓库、做保证金交易，同时推进独立的**剧情模式 2.0《龙门残卷》**——五幕、90 回合、15 个决策节点、14 个目标、6 种结局。

它不是一个真实交易工具；所有行情、公司、国家、新闻均为虚构数据，由确定性随机引擎在本地生成。

## 核心特性

| 模块 | 内容 |
|---|---|
| **大厅与双正式入口** | 「版本卡」记录每个版本的改动；「剧情模式 · 龙角残卷」「自由模式 · 正式入口（v19 稳定线）」固定回写稳定版本；新版本先上大厅列表 |
| **自由模式 · 简易** | v2/v3 完整交易体验：情报驱动、真假难辨、档案留痕 |
| **自由模式 · 复杂** | 全市场机制：央行与宏观、价值传导链、市场需求（库存与消费）、大宗交易、跨期套利、融资融券、五维账本（已实现/浮动/手续费/利息/税费） |
| **剧情模式 2.0《龙门残卷》** | 独立存档（`baker.story2`）、三张开局（押上铺面 / 借来的船票 / 空手的信使）、五幕 90 回合、15 个 CG 插画位、幕间过场、目标驱动、板块随剧情解锁（第一幕不锁信息流） |
| **经典剧情 1.0** | 独立入口归档保留 |
| **终端美术层** | 顶栏 HUD（时钟 / 状态灯 / 净值 / 点阵）、大字报报价、CRT 扫描线 + 雨幕 + 颗粒（三档视效）、Ctrl+K 命令面板、存档盖章动画、生效价/浮盈亏/涨跌平滑 |
| **消息中心** | 固定在上部栏的 `#btn-msg` 未读角标 + `#mc-panel` 面板：全部/关注/风险/情报/系统 筛选、搜索、关注 chips 增删、阈值提醒、置顶、全部已读/清空、WebAudio 提示音 |
| **关注按钮** | 每个可交易条目旁 `+`，一键加入/移出关注；关注行高亮，消息中心实时显示现价与基准涨跌 |
| **事件盘** | 事件债券（暴雷/兑付/展期）与其他事件资产，可直连交易板块 |
| **设置中心** | 界面缩放 90–125%、分辨率档位（桌面）、全屏/无边框/置顶（桌面）、效果档（高/均衡/省电）、减少动态、音量/静音/试听 |
| **实验性入口 · 实时 K 线引擎** | `exp-kline.html`：KlineEngine 1.0.0 独立实验页（大厅顶部卡进入）——模拟行情源（MockFeed）驱动的实时 K 线、MA/EMA/量均线、十字线、滚轮锚点缩放 / 拖拽回看 / 双击复位 / 键盘 / 触屏，暂停恢复、外部 tick 注入、graphite/tbx 主题热切、自检页 73 项 |
| **时间控制** | 开盘默认暂停；手动 / 自动推进、1×–8× 倍速、跳到日终 |
| **存档** | 分命名空间（模式 / 版本 / 单人 / 多人 / 沉浸）自动存档、三槽位手动存档、读档续跑、安卓 WebView 5MB 安全裁剪 |
| **跨端** | 浏览器直接打开；Electron 桌面（NSIS 安装 / 便携）；Android WebView APK（离线全量内置） |

## 截图

| 终端（CRT + 雨幕） | 消息中心 | 设置中心 |
|---|---|---|
| ![终端](docs/screenshots/terminal-crt.png) | ![消息中心](docs/screenshots/msgcenter.png) | ![设置中心](docs/screenshots/settings.png) |

| 剧情 2.0 | 大厅 |
|---|---|
| ![剧情](docs/screenshots/story2.png) | ![大厅](docs/screenshots/lobby.png) |

## 快速开始

```bash
# 浏览器：任意静态服务器
cd web
python -m http.server 8848
# 打开 http://127.0.0.1:8848/index.html
```

| 入口 | 说明 |
|---|---|
| `web/index.html` | 大厅（版本卡 + 双正式入口） |
| `web/app.html` | 自由 / 复杂 / 无限模式终端 |
| `web/story.html` | 剧情模式入口（2.0 稳定线 + 经典 1.0 归档） |
| `web/exp-kline.html` | 实验性入口：实时 K 线引擎（大厅顶部实验卡 / 自检 `exp-kline-selfcheck.html`） |

可选参数：`?mode=complex|simple`、`?seat=solo|multi`、`?imm=1`、`?rt=1`（开盘不暂停）、`?v=19`（稳定线）。

### 桌面版

```bash
cd desktop
pnpm install          # 或 npm install
node build/../main.js # 开发：先用 electron .
# 打包（把 web/ 同步到 desktop/app/ 后）
npx electron-builder --win nsis portable
```

`desktop/app/` 由 `web/` 同步而来（见 `build/` 与文档里的构建说明）；主进程 `main.js` 读取 `userData/baker-settings.json` 实现无边框 / 置顶 / 尺寸等设置。

### Android 版

`android/` 为标准 Gradle 工程（`applicationId io.baker.terminal`），`app/src/main/assets/www` 即 `web/` 的离线拷贝：

```bash
cd android
gradlew assembleRelease   # 需要本机 JDK 17 + Android SDK
```

发布产物（`release/`）在当前仓库的 **Releases** 页面提供：APK、Windows 安装版、Windows 便携版与 `SHA256` 清单。

## 目录结构

```
web/            纯静态前端（HTML / CSS / JS / 15 张剧情 CG / 资产）
  data-*.js     数据与剧情脚本
  engine*.js    交易引擎 / 剧情引擎 / 目标 / 解锁 / 存档
  ui*.js        终端界面 / 剧情 UI / 终端美术层 / 设置 / 消息中心
  style.css     v3…v19 分层样式（向后兼容）
  sw.js         Service Worker 预缓存（v19.14+）
  docs/         随包文档副本
docs/           设计、版本说明、交接、路线图、验证指南
test/           Node / Edge headless 自动化测试（引擎 297 项、UI 350+ 项、剧情 141 项、终端 29 项等）
desktop/        Electron 壳（main.js / preload.js / package.json）
android/        Android WebView 工程
build/          图标、截图与打包辅助脚本
```

## 文档

- [docs/HANDOFF.md](docs/HANDOFF.md)：基线状态、发版流程（§6.4/§6.5）、坑点（§6.4）、交接
- [docs/v19.21-官方K线引擎.md](docs/v19.21-官方K线引擎.md)：最新版说明（官方 K 线驱动替换为 KlineEngine 1.0 + 空格暂停/继续 + 时间流动增量 push）
- [docs/v19.20-实验性K线引擎.md](docs/v19.20-实验性K线引擎.md)：实验性入口说明（KlineEngine 1.0.0）
- [docs/v19.19-消息中心与设置.md](docs/v19.19-消息中心与设置.md)：上一版说明
- [docs/roadmap.md](docs/roadmap.md)：版本路线
- [docs/v19.14-演出升级.md](docs/v19.14-演出升级.md)：剧情 2.0 演出系统
- [docs/story2-art-guide.md](docs/story2-art-guide.md)：插画槽位与美术指导

## 验证

```bash
node test/story2.js        # 剧情引擎 29 项
node test/story2b.js       # 剧情引擎扩展 48 项
node test/story2c.js       # 剧情 2.0 目标/解锁 110 项
node test/story2ui.js      # 剧情 UI 全流程 141 项（Edge headless）
node test/termui.js        # 终端美术层 29 项
node test/v1918ui.js       # 节奏与观感 112 项
node test/v1919.js         # 事件盘/关注/第一幕解锁 13 项
node test/settings.js      # 设置中心 30 项
node test/msgcenter.js     # 消息中心 63 项
node test/lobby.js         # 大厅入口 11 项
node test/klineexp.js      # 实验性入口 · K 线引擎 23 项（含引擎自检 73/73）
node test/v1921ui.js       # 官方 K 线引擎替换 · 空格暂停/继续 23 项（Edge headless）
```

> 测试脚本自起本地静态服务并驱动 Edge headless（需要本机 Edge 与 Python）；纯引擎测试仅需 Node。

## 版本历史（近期）

- **v19.21.0** 官方 K 线引擎替换：自由/剧情模式 K 线由 KlineEngine 1.0 驱动（蜡烛+MA/EMA+量+十字线+缩放平移），时间流动/手动推进走增量 push，空格键暂停/继续时间流动，旧实现留档 `backup/v19.20.0-kline-legacy/`
- **v19.20.0** 实验性入口：实时 K 线引擎 KlineEngine 1.0.0（`exp-kline.html` / 自检 73 项 / `test/klineexp.js` 23 项）；不改游戏引擎与剧情
- **v19.19.0** 消息中心重写、关注按钮、事件盘修复、第一幕信息流解锁、设置中心；出包 APK / Setup / Portable
- **v19.18.2** 大厅「自由模式 · 正式入口（v19 稳定线）」+ 剧情 2.0 置顶，双正式入口规则写入 HANDOFF
- **v19.18.1** K 线最终价补丁
- **v19.18.0** 开盘默认暂停、开屏单抉择、收起后保留状态、顶栏剧情入口、目标面板、90 回合五幕
- **v19.17.0** 剧情模式接入终端美术层（Design 皮肤 + 视效制作细节）
- **v19.16.0** 美术包 15 张 CG 实装 + 终端美术层（HUD / 大字报 / 点阵 / 雨幕 / CRT）
- **v19.14.0** 剧情 2.0 演出升级（打字机 / 幕间 / 确认框 / 失败 toast / 结局账单）

## 说明与声明

- 本项目为虚构世界观的**同人实验作品**，仅用于学习与娱乐；不构成任何投资建议，与任何真实机构、公司、证券无关。
- 美术资源（剧情 CG 等）由项目自制管线生成，插画槽位规范见 `docs/story2-art-guide.md`。
- 代码以 MIT 许可发布（见仓库 `LICENSE`）。
- 桌面包尚未做代码签名，首次运行 Windows SmartScreen 可能会提示，选择「仍要运行」即可。
