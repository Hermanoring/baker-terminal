/* v19.18.2 · 大厅双正式入口验收（Edge headless + CDP）
   用法：<node> test/lobby.js        （脚本自己拉起 8848 静态服务）
   检查：剧情正式入口 / 自由正式入口 / story 2.0 三张开局 / 入口 URL 200 / 发版规则文案 / 无 JS 错误 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PY = 'D:\\DSH\\resources\\runtime\\primary-runtime\\dependencies\\python\\python.exe';
const PORT = 9357;
const HTTP_PORT = 8848;
const WEBROOT = path.join(__dirname, '..', 'web');
const BASE = 'http://127.0.0.1:' + HTTP_PORT + '/';
const PROFILE = path.join(os.tmpdir(), 'baker-lobby-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + extra : '')); }
  else console.log('  ok ' + name + (extra ? '  ' + extra : ''));
}
function plain(who) { return who === 'stderr' ? '  ' : '  '; }

function get(url) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { try { req.destroy(); } catch (e) { } resolve({ status: 0 }); }, 4000);
    const req = http.get(url, (res) => {
      clearTimeout(t);
      let n = 0;
      res.on('data', (c) => { n += c.length; if (n > 400000) { res.destroy(); } });
      res.on('end', () => resolve({ status: res.statusCode, bytes: n }));
      res.on('error', () => resolve({ status: res.statusCode, bytes: n }));
    });
    req.on('error', () => { clearTimeout(t); resolve({ status: 0 }); });
  });
}

(async function main() {
  /* 1) 静态服务 */
  let up = (await get(BASE + 'index.html')).status === 200;
  let srv = null;
  if (!up) {
    srv = spawn(PY, ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1', '--directory', WEBROOT], { stdio: 'ignore' });
    for (let i = 0; i < 40; i++) {
      await sleep(200);
      if ((await get(BASE + 'index.html')).status === 200) { up = true; break; }
    }
  }
  ok('静态服务 8848 可用', up);

  /* 2) 文件级断言 */
  const idx = fs.readFileSync(path.join(WEBROOT, 'index.html'), 'utf8');
  const st = fs.readFileSync(path.join(WEBROOT, 'story.html'), 'utf8');
  ok('大厅有「自由模式 · 正式入口」', /自由模式 · 正式入口/.test(idx));
  ok('剧情正式入口指向 story.html', /进入剧情模式[^]*?href="story\.html"/.test(idx));
  ok('自由入口固定 v=19', /app\.html\?mode=complex&amp;seat=solo&amp;v=19/.test(idx) && /app\.html\?mode=simple&amp;seat=solo&amp;v=19/.test(idx));
  ok('大厅写明发版规则', /发版规则/.test(idx) && /正式入口/.test(idx));
  ok('story 2.0 三张开局都在', /start=mortgage/.test(st) && /start=loan/.test(st) && /start=courier/.test(st));
  ok('story 2.0 标了正式线', /正式线 v19\.18\.2/.test(st) && /经典 1\.0（归档）/.test(st));

  /* 3) 入口 URL 全部 200 */
  const urls = [
    'index.html',
    'story.html',
    'app.html?mode=complex&seat=solo&v=19',
    'app.html?mode=complex&seat=multi&v=19',
    'app.html?mode=complex&seat=solo&imm=1&v=19',
    'app.html?mode=simple&seat=solo&v=19'
  ];
  const codes = [];
  for (const u of urls) codes.push((await get(BASE + u)).status);
  ok('六个入口 URL 全部 200', codes.every((c) => c === 200), JSON.stringify(codes));

  /* 4) Edge 打开大厅：无 JS 错误 */
  const proc = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, 'about:blank'
  ], { stdio: 'ignore' });
  let version = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try { version = await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json(); break; } catch (e) { }
  }
  ok('Edge DevTools 就绪', !!version);
  const targets = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
    }
  };
  function send(method, params) {
    const id = ++seq;
    return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  }
  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  }
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: BASE + 'index.html' });
  await sleep(3500);
  const got = await evaluate(`({
    entry: !!document.querySelector('a[href="story.html"]'),
    free: document.querySelectorAll('a[href*="v=19"]').length,
    boot: !!document.getElementById('ef-boot')
  })`);
  ok('大厅渲染出正式入口', got.entry === true && got.free >= 4, JSON.stringify(got));
  const err = errors.filter((e) => !/favicon|NotAllowedError|service worker|net::ERR/i.test(e));
  ok('大厅无 JS 运行时错误', err.length === 0, err.slice(0, 2).join(' | '));

  console.log('');
  if (fail) { console.log('FAILED ' + fail + ' 项'); proc.kill(); if (srv) srv.kill(); process.exit(1); }
  console.log('ALL OK');
  proc.kill();
  if (srv) srv.kill();
})().catch((e) => { console.log('x 崩溃: ' + (e && e.message)); process.exit(1); });
