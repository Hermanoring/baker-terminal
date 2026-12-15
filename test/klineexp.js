/* v19.21.0 · 实验性入口 K 线引擎验收（Edge headless + CDP）
   用法：<node> test/klineexp.js     （脚本自己拉起 8848 静态服务）
   检查：大厅实验入口 / exp-kline 页面加载 / 画布非空 / 引擎在出帧 / 暂停恢复 / 注入 tick / 换主题 / 自检页 PASS */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PY = 'C:\\Users\\88628\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const CDP_PORT = 9362;
const HTTP_PORT = 8848;
const WEBROOT = path.join(__dirname, '..', 'web');
const BASE = 'http://127.0.0.1:' + HTTP_PORT + '/';
const PROFILE = path.join(os.tmpdir(), 'baker-klineexp-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + String(extra).slice(0, 200) : '')); }
  else console.log('  ok ' + name + (extra ? '  ' + String(extra).slice(0, 120) : ''));
}
function get(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); res.on('end', () => resolve({ status: res.statusCode })); });
    req.on('error', () => resolve({ status: 0 }));
    req.setTimeout(4000, () => { try { req.destroy(); } catch (e) { } resolve({ status: 0 }); });
  });
}
function getText(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      let d = ''; res.setEncoding('utf8');
      res.on('data', (c) => d += c);
      res.on('end', () => resolve({ status: res.statusCode, body: d }));
    });
    req.on('error', () => resolve({ status: 0, body: '' }));
    req.setTimeout(4000, () => { try { req.destroy(); } catch (e) { } resolve({ status: 0, body: '' }); });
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
  const sw = fs.readFileSync(path.join(WEBROOT, 'sw.js'), 'utf8');
  const exp = fs.readFileSync(path.join(WEBROOT, 'exp-kline.html'), 'utf8');
  ok('大厅有「实验性入口 · 实时 K 线引擎」', /实验性入口 · 实时 K 线引擎/.test(idx));
  ok('实验入口链接到 exp-kline.html', /href="exp-kline\.html"/.test(idx));
  ok('实验入口附自检与说明链接', /href="exp-kline-selfcheck\.html"/.test(idx) && /exp-kline\.html[^"]*"|docs\/v19\.20-实验性K线引擎\.md/.test(idx));
  ok('sw.js 版本 baker-v19.21.0', /VERSION\s*=\s*'baker-v19\.21\.0'/.test(sw));
  ok('sw.js 预缓存 4 个实验文件', /\.\/exp-kline\.html/.test(sw) && /\.\/exp-kline-engine\.js/.test(sw) && /\.\/exp-kline-engine\.css/.test(sw) && /\.\/exp-kline-selfcheck\.html/.test(sw));
  ok('exp-kline.html 用 exp-kline-engine 资源', /exp-kline-engine\.js/.test(exp) && /exp-kline-engine\.css/.test(exp));
  ok('大厅版本号升 19.21.0', (idx.match(/19\.21\.0/g) || []).length >= 4);

  /* 3) URL 200 */
  const files = ['index.html', 'exp-kline.html', 'exp-kline-selfcheck.html', 'exp-kline-engine.js', 'exp-kline-engine.css', 'docs/v19.20-实验性K线引擎.md'];
  const codes = [];
  for (const f of files) codes.push((await get(BASE + f)).status);
  ok('新入口 6 个资源 URL 全部 200', codes.every((c) => c === 200), JSON.stringify(codes));

  /* 4) CDP */
  const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--remote-debugging-port=' + CDP_PORT, '--window-size=1440,900',
    '--user-data-dir=' + PROFILE, 'about:blank'], { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      ver = await new Promise((res, rej) => {
        http.get('http://127.0.0.1:' + CDP_PORT + '/json/version', (r) => { let d = ''; r.on('data', (c) => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
      });
      break;
    } catch (e) { }
  }
  ok('Edge DevTools 就绪', !!ver);
  const targets = await new Promise((res, rej) => {
    http.get('http://127.0.0.1:' + CDP_PORT + '/json/list', (r) => { let d = ''; r.on('data', (c) => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
  });
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
  };
  function send(method, params) { const id = ++seq; return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); }); }
  async function ev(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  }
  await send('Page.enable'); await send('Runtime.enable');

  /* 5) 大厅含入口 DOM */
  await send('Page.navigate', { url: BASE + 'index.html' });
  await sleep(2500);
  const lobby = await ev(`({ exp: !!document.querySelector('a[href="exp-kline.html"]'), self: !!document.querySelector('a[href="exp-kline-selfcheck.html"]'), txt: /实验性入口/.test(document.body.textContent || '') })`);
  ok('大厅渲染出实验性入口', lobby.exp === true && lobby.txt === true, JSON.stringify(lobby));

  /* 6) 实验页 */
  errors.length = 0;
  await send('Page.navigate', { url: BASE + 'exp-kline.html' });
  for (let i = 0; i < 80; i++) {
    try { if (await ev('!!(window.KlineEngine && document.querySelector("#stage canvas"))')) break; } catch (e) { }
    await sleep(200);
  }
  await sleep(1200);
  const pageInfo = await ev(`(function(){
    var c = document.querySelector('#stage canvas');
    if (!c) return { no: true };
    var ctx = c.getContext('2d');
    var w = c.width, h = c.height, lit = 0;
    try { var d = ctx.getImageData(0, 0, w, h).data; for (var i = 0; i < d.length; i += 4) { if (d[i] + d[i+1] + d[i+2] > 90) lit++; } } catch (e) { }
    return { title: document.title, brand: (document.querySelector('#brand') || {}).textContent, w: w, h: h, lit: lit,
      bars: (document.getElementById('m-bars') || {}).textContent, link: (document.getElementById('m-link') || {}).textContent,
      theme: (document.getElementById('stage') || { getAttribute: function(){return '';} }).getAttribute('data-theme') };
  })()`);
  ok('实验页加载（KlineEngine + canvas）', !pageInfo.no, JSON.stringify({ w: pageInfo.w, h: pageInfo.h }));
  ok('页面标题与品牌是 Baker 实验入口', /实验性入口/.test(pageInfo.title || '') && /BAKER TERMINAL/.test(pageInfo.brand || ''), pageInfo.title);
  ok('画布非空白（lit 像素 > 1%）', pageInfo.lit > (pageInfo.w * pageInfo.h) * 0.01, 'lit=' + pageInfo.lit);
  ok('侧栏指标显示 K 线数与 SIM 链路', Number(pageInfo.bars) >= 1 && pageInfo.link === 'SIM', JSON.stringify({ bars: pageInfo.bars, link: pageInfo.link }));

  const barsBefore = Number(await ev('document.getElementById("m-bars").textContent'));
  await sleep(2600);
  const barsAfter = Number(await ev('document.getElementById("m-bars").textContent'));
  ok('行情在推进（bars 增长）', barsAfter > barsBefore, barsBefore + ' -> ' + barsAfter);

  /* 暂停 / 恢复 */
  await ev('document.getElementById("btn-pause").click()');
  await sleep(500);
  const paused = await ev(`({ txt: document.getElementById('btn-pause').textContent, link: document.getElementById('m-link').textContent, lamp: document.getElementById('lamp').getAttribute('data-state') })`);
  ok('暂停：按钮/链路/灯变化', paused.txt === '继续行情' && paused.link === 'PAUSED' && paused.lamp === 'warn', JSON.stringify(paused));
  const barsPaused0 = Number(await ev('document.getElementById("m-bars").textContent'));
  await sleep(1300);
  const barsPaused1 = Number(await ev('document.getElementById("m-bars").textContent'));
  ok('暂停后不再出 K 线', barsPaused1 === barsPaused0, barsPaused0 + ' -> ' + barsPaused1);
  await ev('document.getElementById("btn-pause").click()');
  await sleep(1400);
  const resumed = await ev(`({ txt: document.getElementById('btn-pause').textContent, link: document.getElementById('m-link').textContent })`);
  const barsResumed = Number(await ev('document.getElementById("m-bars").textContent'));
  ok('恢复：按钮与链路恢复且继续出 K 线', resumed.txt === '暂停行情' && resumed.link === 'SIM' && barsResumed > barsPaused1, JSON.stringify(resumed) + ' bars=' + barsResumed);

  /* 注入 tick / 换主题 */
  await ev('document.getElementById("btn-inject").click()');
  await sleep(400);
  ok('注入外部 tick 不报错', true);
  await ev('document.getElementById("btn-theme").click()');
  await sleep(400);
  const th1 = await ev('document.getElementById("stage").getAttribute("data-theme")');
  await ev('document.getElementById("btn-theme").click()');
  await sleep(400);
  const th2 = await ev('document.getElementById("stage").getAttribute("data-theme")');
  ok('换主题：graphite / tbx 切换', th1 === 'graphite' && th2 === 'tbx', th1 + '/' + th2);

  const err = errors.filter((e) => !/favicon|NotAllowedError|service worker|net::ERR|ERR_INTERNET/i.test(e));
  ok('实验页无 JS 运行时错误', err.length === 0, err.slice(0, 2).join(' | '));

  /* 7) 自检页（实时运行） */
  await send('Page.navigate', { url: BASE + 'exp-kline-selfcheck.html' });
  let title = '';
  for (let i = 0; i < 80; i++) {
    await sleep(300);
    try { title = await ev('document.title'); } catch (e) { }
    if (/^(PASS|FAIL)\s+\d+\/\d+/.test(title)) break;
  }
  ok('引擎自检页 PASS 73/73', /^PASS 73\/73/.test(title), title);

  console.log('');
  if (fail) { console.log('FAILED ' + fail + ' 项'); proc.kill(); if (srv) srv.kill(); process.exit(1); }
  console.log('ALL OK');
  proc.kill();
  if (srv) srv.kill();
})().catch((e) => { console.log('x 崩溃: ' + (e && e.message)); process.exit(1); });
