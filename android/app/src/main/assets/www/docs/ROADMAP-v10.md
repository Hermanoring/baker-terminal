# BAKER TERMINAL · v10 路线与打包落地手册

> 版本对应：当前正式版 v9（`D:\Baker\web\`），测试站 v8 时钟版（`D:\Baker\lab\`）
> 本文分三部分：① PRTS 资料提取与可用数值 ② 更新建议清单（带落盘路径）③ PC / Android 打包可行性与实施步骤

---

## 一、PRTS 资料提取（可直接落地的数值）

来源：[罗德岛基建/贸易站](https://prts.wiki/w/%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%9F%BA%E5%BB%BA/%E8%B4%B8%E6%98%93%E7%AB%99)、[罗德岛基建/制造站](https://prts.wiki/w/%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%9F%BA%E5%BB%BA/%E5%88%B6%E9%80%A0%E7%AB%99)、[基建数据](https://prts.wiki/w/%E5%9F%BA%E5%BB%BA%E6%95%B0%E6%8D%AE)

### 1.1 贸易站等级表（可直接当设施参数）

| 等级 | 消耗电力 | 进驻上限 | 订单上限 | 升级消耗 |
|---|---|---|---|---|
| 1 | 10 | 1 | 6 | 无人机 10 + 基础加固建材 1 |
| 2 | 30 | 2 | 8 | 无人机 60 + 进阶加固建材 3 |
| 3 | 60 | 3 | 10 | 无人机 120 + 高级加固建材 5 |

### 1.2 龙门商法（赤金 → 龙门币）

| 贸易站等级 | 订单需求 | 交付报酬 | 基础获取时间 |
|---|---|---|---|
| 1 | 赤金 2 | 龙门币 1000 | 2:24:00 |
| 2 | 赤金 3 | 龙门币 1500 | 3:30:00 |
| 3 | 赤金 4 | 龙门币 2000 | 4:36:00 |

**关键结论：赤金兑龙门币恒为 500 币/单位**（1000/2 = 1500/3 = 2000/4）。这条可以做成游戏里的硬锚定价，用来校准 `TSE.GLD` 的长期中枢——目前 v9 里赤金 980 是软的，可以改成「980 现货 vs 500 订单价」的价差玩法（订单价低但无风险，现货价高但要承担波动与容量压力）。

**订单品质概率**（贵金属订单）：

| 等级 | 2 赤金 | 3 赤金 | 4 赤金 |
|---|---|---|---|
| 1 | 100% | — | — |
| 2 | 60% | 40% | — |
| 3 | 30% | 50% | 20% |

技能影响（3 级站，α 级需累积在岗 3 小时、β 级 5 小时）：α 级 → 15% / 30% / 55%；β 级 → 5% / 10% / 85%。

### 1.3 开采协力（源石碎片 → 合成玉）

3 级贸易站：源石碎片 2 → 合成玉 20，基础 2:00:00。

### 1.4 效率与心情

- 订单获取效率 = 基础 100% + 每名在岗干员 1% + 后勤技能加成
- 心情消耗默认 1/小时；2 人在岗 −0.05，3 人在岗 −0.1，再叠加技能减免
- 干员心情归零 → 注意力涣散，效率大幅下降（可映射成「员工士气」）

### 1.5 特殊订单（可做成随机事件/干员系统）

| 订单 | 提供者 | 属性 |
|---|---|---|
| 特别独占订单 | 佩佩 | 4:30 固定时长，**0 赤金**，1000 龙门币 |
| 可露希尔特别订单 | 可露希尔 | 2 赤金 → 1200 龙门币 |
| 违约订单 | 但书 | 2/3 赤金订单 +1 赤金 +500 币（α）或 +2 赤金 +1000 币（β） |
| 投资订单 | 龙舌兰 | 4 赤金订单额外 +250/+500 龙门币 |

> 待补：制造站产能数字（赤金/源石碎片每小时产量、电力与心情消耗曲线）尚未抓取，下一轮可补 [制造站](https://prts.wiki/w/%E7%BD%97%E5%BE%B7%E5%B2%9B%E5%9F%BA%E5%BB%BA/%E5%88%B6%E9%80%A0%E7%AB%99) 页面。

---

## 二、更新建议清单（按优先级，含落盘路径）

### P0 · 体验与正确性（建议下一版就做）

| # | 建议 | 落盘路径 |
|---|---|---|
| 1 | **PWA 化**：manifest + Service Worker + 图标，离线可用、可安装 | `web/manifest.webmanifest`、`web/sw.js`、`web/icons/*` |
| 2 | **数据外置**：把 `data.js` / `data9.js` 拆成 JSON + 加载器，便于平衡性调整 | `web/data/*.json`、`web/data-loader.js` |
| 3 | **存档版本迁移链**：`migrate(v)` 逐级升级，避免旧档打不开 | `engine.js` 的 `fromJSON` 前挂 `web/migrate.js` |
| 4 | **移动端布局**：三栏改抽屉 + 底部 Tab，触摸目标 ≥44px | `web/v10.css`、`ui.js` 的 `render()` |
| 5 | **存档导入导出**：JSON 文件下载/上传，摆脱 localStorage 单点 | `ui.js` 的 `save/load` 分支 + `ui9.js` 风格弹窗 |
| 6 | **全局错误边界**：window.onerror → toast，避免白屏 | `web/boot-guard.js` |
| 7 | **右栏常驻日结**：经营日结摘要固定显示，不用翻日志 | `ui8.js` 的 `opsView` |

### P1 · 玩法深度（沿用 PRTS 数值）

| # | 建议 | 落盘路径 |
|---|---|---|
| 8 | **贸易站订单系统**：等级/订单上限/品质概率/获取时间，赤金换龙门币 | `web/engine10.js` → `opsTradeStation()` |
| 9 | **制造站产线**：赤金、源石碎片、作战记录三种产物 | 同上 → `opsManufacture()` |
| 10 | **无人机加速**：电力 → 无人机 → 抵扣订单/生产时间 | 同上 → `droneCharge/droneSpend()` |
| 11 | **干员（人力）系统**：心情、效率、α/β 技能改变订单品质分布 | `web/data10.js` → `OPERATORS` |
| 12 | **特殊订单**：佩佩/可露希尔/但书/龙舌兰四种 | `web/data10.js` → `SPECIAL_ORDERS` |
| 13 | **订单合约**：提前锁量锁价，违约付罚金 | `engine10.js` → `opsContract()` |
| 14 | **设施折旧**：每日 −0.15% 产出，须维护或升级 | `engine9.js` 的 `opsAdvance` 内 |
| 15 | **贷款与信用评级**：额度随还款记录增长，违约降级 | `engine10.js` → `creditDesk()` |
| 16 | **固定工资与士气**：裁员省钱但降情绪，情绪传导到新闻与价格 | `engine9.js` + `engine6.js` 的 `mood` |
| 17 | **期权**：欧式看涨/看跌，用 Black-Scholes 定价，做波动率交易 | `web/engine11.js` → `optQuote/tradeOpt` |
| 18 | **ETF 与申赎套利**：一篮子成分申赎，产生溢价/折价 | `engine8.js` 的基金扩展 |
| 19 | **订单簿**：盘口从「买一/卖一」升级成 5 档深度，冲击更真实 | `engine9.js` 的 `book()` |
| 20 | **多币结算折扣**：用谷地调度券结算享 1.5% 折扣但锁定地区 | `engine9.js` 的 `fxTrade` |
| 21 | **事件链可视化**：新闻的族谱画成 SVG 树 | `ui.js` → `renderChain()` |
| 22 | **新闻回放**：按时间轴重放「当时你怎么想的」 | `ui.js` 的档案库页 |
| 23 | **阵营声望**：罗德岛/龙门/维多利亚，影响订单与情报可信度 | `engine10.js` → `factionRep` |
| 24 | **成就与统计**：命中率、最大回撤、避税额等 20+ 项 | `web/achievements.js` |

### P2 · 工程与发布

| # | 建议 | 落盘路径 |
|---|---|---|
| 25 | **合并引擎**：把 engine.js/6/8/9 打包成单文件，去掉加载顺序的隐性依赖 | `build/` 目录 + esbuild 配置 |
| 26 | **正式测试框架**：手写 `ok()` → `node:test`，加覆盖率 | `test/*.test.js` |
| 27 | **确定性回放**：记录 seed + 操作流，可复现任意一局 | `engine.js` 加 `replay()` |
| 28 | **渲染性能**：canvas 脏矩形重绘，长列表虚拟滚动 | `ui.js` 的 `drawChart/drawEquity` |
| 29 | **i18n**：中/英双语，`t()` + 语言包 | `web/i18n/*.json` |
| 30 | **无障碍**：焦点环、ARIA、快捷键（1-5 切页，B/S 买空） | `app.html` + `v10.css` |
| 31 | **内容白名单**：新闻模板与词库锁定，接入外部模型时必过四道闸 | `engine6.js` 的 `gates()` |

---

## 三、PC / Android 打包：可行性与实施步骤

### 3.1 三条打包路线的本质

你的程序是**纯静态前端**（HTML + JS + Canvas + localStorage），没有后端、没有原生依赖。这意味着：

- 任何「浏览器壳」都能跑它，不需要移植逻辑；
- 唯一要解决的是 **存储**（localStorage 在壳里是否持久）、**离线**（资源是否内置）、**分发**（安装包 + 签名）。

### 3.2 本机现状（已实测）

| 工具 | 状态 |
|---|---|
| Node.js | ✅ v24.21.0（`...\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`） |
| pnpm | ✅ 存在（`...\dependencies\pnpm\bin\pnpm.cjs`，需用 node 调） |
| npm registry | ✅ 可达（`https://registry.npmjs.org/-/ping` 返回 200） |
| git | ✅ `D:\Git\cmd\git.exe` |
| Java / JDK | ❌ 未安装 |
| Android SDK / adb | ❌ 未安装（`ANDROID_HOME` 为空） |
| Rust / cargo | ❌ 未安装 |
| MS C++ Build Tools | ❌ 未安装 |
| Microsoft Edge | ✅ 已安装（可做零依赖壳） |

结论：**PC 走 Electron 今天就能出包；Android 必须先装 Android Studio（约 4–6 GB）**。

### 3.3 PC 端

#### 路线 A：零依赖「伪安装包」（今天，10 分钟）

不需要任何工具链，用 Edge 的 app 模式 + 一个本地静态服务。

```
D:\Baker\dist\Baker.bat
```

```bat
@echo off
start "" msedge --app="http://127.0.0.1:8848/index.html" --window-size=1440,900
```

> 实测：`file:///D:/Baker/web/index.html` 在 Edge 里能正常渲染，但 `file://` 的 localStorage 会落在 `null` 源上、且部分策略下被禁用。**推荐起本地服务**，或直接进入路线 B。

#### 路线 B：Electron 便携版 + 安装版（推荐，1–2 小时）

```bash
cd D:\Baker
npm init -y
npm i -D electron electron-builder
```

`D:\Baker\main.js`：
```js
const { app, BrowserWindow } = require('electron');
const path = require('path');
function create() {
  const w = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700,
    backgroundColor: '#080b10', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  w.loadFile(path.join(__dirname, 'web', 'index.html'));
}
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
```

`D:\Baker\package.json` 的 build 段：
```json
"build": {
  "appId": "io.baker.terminal",
  "productName": "BakerTerminal",
  "files": ["main.js", "web/**/*"],
  "win": { "target": ["nsis", "portable"], "icon": "build/icon.ico" }
}
```

出包：
```bash
npx electron-builder --win nsis portable
```
产物：`dist\BakerTerminal Setup x.y.z.exe`（约 70–90 MB）+ 免安装 exe。

优点：一次配置，Windows/macOS/Linux 通吃；缺点：体积大（每个包都带一份 Chromium）。

#### 路线 C：Tauri 2（体积最小，3–8 MB）

需要先补齐：Rust（`winget install Rustlang.Rustup`）+ MS C++ Build Tools + WebView2（Win10 1803+ 自带）。
官方前置条件见 [Tauri Prerequisites](https://v2.tauri.app/start/prerequisites/)。适合「想发给别人、体积敏感」时再上。

### 3.4 Android 端

#### 路线 A：Capacitor（推荐，官方路线）

Capacitor 9 要求 **Node 24+（你已满足）** + Android Studio（内含 JDK，不必单独装 JDK）+ Android SDK API 26 以上，见 [Capacitor 环境要求](https://capacitorjs.com/docs/getting-started/environment-setup)。

步骤：
```bash
cd D:\Baker
npm i -D @capacitor/cli
npm i @capacitor/core @capacitor/android
npx cap init BakerTerminal io.baker.terminal --web-dir=web
npx cap add android
npx cap sync
cd android && gradlew.bat assembleDebug
```
产物：`android\app\build\outputs\apk\debug\app-debug.apk`

发布版签名：
```bash
keytool -genkey -v -keystore baker.keystore -alias baker -keyalg RSA -keysize 2048 -validity 10000
cd android && gradlew.bat assembleRelease
```
需要 `android/app/build.gradle` 加 `signingConfigs`。

**必须处理的三件事**：
1. 把 `web/` 里的相对路径改成 Capacitor 的 `capacitor://localhost` 兼容（当前都是相对路径，基本没问题）；
2. `localStorage` 在 WebView 里是持久的，但清理数据会丢档 → 建议加「导出存档到文件」；
3. 屏幕比例：1440×900 的三栏在手机上必须降级成抽屉式（对应建议 #4）。

#### 路线 B：PWABuilder（零工具链，最快拿到可安装包）

先完成建议 #1（manifest + service worker），部署到任意 HTTPS 地址（本机可用 cloudflared / cpolar 临时隧道），然后到 [pwabuilder.com](https://www.pwabuilder.com/) 填 URL，直接下载已签名的 `.apk` / `.aab`。适合「先上手机试试手感」，不适合正式分发（包名、图标、签名受模板限制）。

#### 路线 C：Tauri 2 mobile

同样需要 Android Studio + NDK + `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`，包体最小（3–6 MB），但工具链最重。

### 3.5 建议的推进顺序

1. **本周**：PWA 化（manifest + sw + 图标）→ 手机上用 Chrome「添加到主屏幕」，先验证触摸布局
2. **接着**：PC 用 Electron 出便携版，先自己用
3. **然后**：装 Android Studio，Capacitor 出 debug APK 装机试玩
4. **最后**：签名、图标、自动更新（electron-updater）、崩溃日志

### 3.6 打包前必须先解决的技术债

| 风险 | 说明 | 对应建议 |
|---|---|---|
| localStorage 单点 | 卸载/清缓存即丢档 | #5 导出导入 |
| 加载顺序脆弱 | `engine9.js` 依赖 `BAKER_V8` 在 ui8 之前定义，改一次顺序就崩 | #25 合并引擎 |
| 无离线能力 | 断网打开会白屏（现在全靠本地服务） | #1 Service Worker |
| 手机布局 | 三栏在 390px 宽下不可用 | #4 响应式 |
| 存档不兼容 | v9 的档在 v10 打不开 | #3 迁移链 |

---

## 四、下一条命令

如果现在就要动手，最短路径是：

```powershell
cd D:\Baker
npm init -y
npm i -D electron electron-builder
# 写入 main.js 与 package.json 的 build 段
npx electron-builder --win portable
```

产出免安装 exe，双击即用；Android 等 Android Studio 装好后再走 Capacitor。
