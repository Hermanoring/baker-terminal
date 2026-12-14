const { app, BrowserWindow, Menu, shell, dialog, ipcMain, screen } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

// 便携版/安装版都把网页放在 app/ 子目录里
const ROOT = path.join(__dirname, 'app');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

let server = null;
let win = null;

// 固定端口：localStorage 按「来源(host:port)」隔离，端口一变存档就会丢
const PORTS = [47318, 47319, 47320, 47321];

/* ── v19.19 窗口设置持久化（设置中心读写同一份 baker-settings.json）──
   frame / width / height / fullscreen / onTop
   只有无边框（frame:false）需要重启生效，其余立刻生效。 */
const WIN_DEFAULTS = { frame: true, width: 1480, height: 940, fullscreen: false, onTop: false };

function settingsPath() {
  return path.join(app.getPath('userData'), 'baker-settings.json');
}

function clampInt(v, lo, hi) {
  const n = Math.round(Number(v) || 0);
  return Math.min(Math.max(n, lo), hi);
}

function readSettings() {
  let o = null;
  try { o = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch (e) { o = null; }
  const s = Object.assign({}, WIN_DEFAULTS);
  if (o && typeof o === 'object') {
    if (typeof o.frame === 'boolean') s.frame = o.frame;
    if (Number.isFinite(Number(o.width))) s.width = clampInt(o.width, 1024, 6000);
    if (Number.isFinite(Number(o.height))) s.height = clampInt(o.height, 680, 4000);
    if (typeof o.fullscreen === 'boolean') s.fullscreen = o.fullscreen;
    if (typeof o.onTop === 'boolean') s.onTop = o.onTop;
  }
  return s;
}

function writeSettings(patch) {
  const next = Object.assign(readSettings(), patch || {});
  try { fs.writeFileSync(settingsPath(), JSON.stringify(next, null, 2), 'utf8'); } catch (e) { /* 只读目录忽略 */ }
  return next;
}

/* ── 渲染进程可调的窗口能力（见 desktop/preload.js → window.bakerShell）── */
let ipcReady = false;

function registerIpc() {
  if (ipcReady) return;
  ipcReady = true;

  // 改窗口尺寸：clamp 到当前显示器工作区，并把尺寸写回配置
  ipcMain.handle('baker:setSize', (e, w, h) => {
    if (!win || win.isDestroyed()) return { ok: false, error: 'no-window' };
    const wa = screen.getDisplayMatching(win.getBounds()).workArea;
    const nw = clampInt(w, 1024, wa.width);
    const nh = clampInt(h, 680, wa.height);
    const b = win.getBounds();
    const nx = clampInt(b.x, wa.x, wa.x + Math.max(0, wa.width - nw));
    const ny = clampInt(b.y, wa.y, wa.y + Math.max(0, wa.height - nh));
    win.setBounds({ x: nx, y: ny, width: nw, height: nh });
    writeSettings({ width: nw, height: nh });
    return { ok: true, width: nw, height: nh, maxWidth: wa.width, maxHeight: wa.height };
  });

  ipcMain.handle('baker:setFullscreen', (e, on) => {
    if (!win || win.isDestroyed()) return { ok: false, error: 'no-window' };
    win.setFullScreen(!!on);
    const cur = win.isFullScreen();
    writeSettings({ fullscreen: cur });
    return { ok: true, fullscreen: cur };
  });

  ipcMain.handle('baker:setOnTop', (e, on) => {
    if (!win || win.isDestroyed()) return { ok: false, error: 'no-window' };
    win.setAlwaysOnTop(!!on);
    const cur = win.isAlwaysOnTop();
    writeSettings({ onTop: cur });
    return { ok: true, onTop: cur };
  });

  // 无边框只写配置：BrowserWindow 的 frame 不能运行期改，重启后 createWindow 才读到
  ipcMain.handle('baker:setFrame', (e, on) => {
    writeSettings({ frame: !!on });
    return { ok: true, frame: !!on, restart: true };
  });

  ipcMain.handle('baker:relaunch', () => {
    // 先回包再退，避免渲染侧 invoke 永远挂着
    setTimeout(() => { try { app.relaunch(); app.quit(); } catch (e) { } }, 30);
    return { ok: true };
  });

  ipcMain.handle('baker:info', () => {
    const cfg = readSettings();
    const alive = !!win && !win.isDestroyed();
    const b = alive ? win.getBounds() : { width: cfg.width, height: cfg.height };
    return {
      ok: true,
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      platform: process.platform,
      frame: cfg.frame,
      fullscreen: alive ? win.isFullScreen() : !!cfg.fullscreen,
      onTop: alive ? win.isAlwaysOnTop() : !!cfg.onTop,
      width: b.width,
      height: b.height,
      userData: app.getPath('userData')
    };
  });
}

function listen(port) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(handler);
    srv.once('error', (err) => { try { srv.close(); } catch (e) {} reject(err); });
    srv.listen(port, '127.0.0.1', () => resolve({ srv, port }));
  });
}

function handler(req, res) {
  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch (e) {
    res.writeHead(400); return res.end('bad request');
  }
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(ROOT, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(filePath, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404 ' + urlPath); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Service-Worker-Allowed': '/'
    });
    res.end(buf);
  });
}

async function startServer() {
  for (const p of PORTS) {
    try {
      const r = await listen(p);
      server = r.srv;
      return r.port;
    } catch (e) { /* 端口占用，试下一个 */ }
  }
  const r = await listen(0);   // 全部占用时退回随机端口（存档会新建一份）
  server = r.srv;
  return r.port;
}

async function createWindow() {
  const port = await startServer();
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'main.log'),
      new Date().toISOString() + ' listen 127.0.0.1:' + port + '\n');
  } catch (e) {}
  const cfg = readSettings();
  win = new BrowserWindow({
    width: cfg.width,
    height: cfg.height,
    minWidth: 1024,
    minHeight: 680,
    frame: cfg.frame !== false,      // 无边框窗口由 baker-settings.json 决定（重启生效）
    backgroundColor: '#080b10',
    autoHideMenuBar: true,
    show: false,
    title: 'BAKER TERMINAL',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  if (cfg.fullscreen) win.setFullScreen(true);
  if (cfg.onTop) win.setAlwaysOnTop(true);
  win.loadURL('http://127.0.0.1:' + port + '/index.html');

  // 外链走系统浏览器，不在壳里开
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://127.0.0.1:' + port)) {
      e.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
  win.webContents.on('render-process-gone', (e, d) => {
    dialog.showMessageBox({ type: 'error', title: '渲染进程异常', message: '界面进程已退出（' + d.reason + '），请重启应用。' });
  });
  win.on('closed', () => { win = null; });

  // 关窗前把真实尺寸/全屏/置顶写回配置，下次启动沿用
  win.on('close', () => {
    if (!win || win.isDestroyed()) return;
    const b = win.getBounds();
    writeSettings({
      width: b.width,
      height: b.height,
      fullscreen: win.isFullScreen(),
      onTop: win.isAlwaysOnTop()
    });
  });
}

// 单实例
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.setAppUserModelId('io.baker.terminal');
  app.whenReady().then(() => { registerIpc(); return createWindow(); }).catch((err) => {
    dialog.showErrorBox('启动失败', String(err && err.stack || err));
    app.quit();
  });
  app.on('window-all-closed', () => {
    if (server) try { server.close(); } catch (e) {}
    app.quit();
  });
}
