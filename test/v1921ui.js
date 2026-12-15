/* v19.21 · 正式版 K 线驱动替换（自由 + 剧情）与空格暂停/继续 验收（Edge headless + CDP）
   用法：<node> test/v1921ui.js   （脚本自己拉起 8848 静态服务）
   检查：app.html 加载 KlineEngine / 自由模式 K 线走引擎 / 增量 pushBar 不重置视图 /
        空格切换时间流动 / 实验页空格暂停行情 / 剧情模式 K 线走引擎 / 无 JS 错误 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PY = 'C:\\Users\\88628\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const PORT = 9366;
const HTTP_PORT = 8848;
const WEBROOT = path.join(__dirname, '..', 'web');
const BASE = 'http://127.0.0.1:' + HTTP_PORT + '/';
const PROFILE = path.join(os.tmpdir(), 'baker-v1921ui-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra !== undefined ? '  -> ' + String(extra).slice(0, 200) : '')); }
  else console.log('  ok ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 120) : ''));
}
function get(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); res.on('end', () => resolve({ status: res.statusCode })); });
    req.on('error', () => resolve({ status: 0 }));
    req.setTimeout(4000, () => { try { req.destroy(); } catch (e) { } resolve({ status: 0 }); });
  });
}

(async function main() {
  /* 1) 静态文件断言 */
  const app = fs.readFileSync(path.join(WEBROOT, 'app.html'), 'utf8');
  const ui = fs.readFileSync(path.join(WEBROOT, 'ui193k.js'), 'utf8');
  const exp = fs.readFileSync(path.join(WEBROOT, 'exp-kline.html'), 'utf8');
  ok('app.html 先加载 exp-kline-engine.js 再加载 ui193k.js', app.indexOf('exp-kline-engine.js') > 0 && app.indexOf('exp-kline-engine.js') < app.indexOf('ui193k.js'));
  ok('ui193k.js 使用 KlineEngine.Chart', /KlineEngine/.test(ui) && /new\s+KE\.Chart/.test(ui));
  ok('ui193k.js 使用 pushBar 增量模式', /pushBar/.test(ui));
  ok('ui193k.js 绑定空格暂停/继续', /keydown/.test(ui) && /paused\s*=/.test(ui));
  ok('exp-kline.html 空格暂停说明与处理', /空格/.test(exp) && /keydown/.test(exp));

  /* 2) 静态服务 */
  let up = (await get(BASE + 'index.html')).status === 200;
  let srv = null;
  if (!up) {
    srv = spawn(PY, ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1', '--directory', WEBROOT], { stdio: 'ignore' });
    for (let i = 0; i < 40; i++) { await sleep(200); if ((await get(BASE + 'index.html')).status === 200) { up = true; break; } }
  }
  ok('静态服务 8848 可用', up);

  /* 3) Edge CDP */
  const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT, '--window-size=1600,1000',
    '--user-data-dir=' + PROFILE, 'about:blank'], { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 40; i++) {
    try { ver = await (await new Promise((res, rej) => { const q = http.get('http://127.0.0.1:' + PORT + '/json/version', (r) => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }); q.on('error', rej); })); break; }
    catch (e) { await sleep(250); }
  }
  if (!ver) { console.log('x Edge 未就绪'); proc.kill(); if (srv) srv.kill(); process.exit(1); }
  const list = await new Promise((res, rej) => { const q = http.get('http://127.0.0.1:' + PORT + '/json/list', (r) => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }); q.on('error', rej); });
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
  };
  const send = (method, params) => { const id = ++seq; return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); }); };
  async function ev(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  }
  async function waitFor(expr, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 12000)) { try { if (await ev(expr)) return true; } catch (e) { } await sleep(200); }
    return false;
  }
  async function keySpace() {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(250);
  }
  const CLOSE = `(function(){
    ['.v17m','.g17','.g17-hole','.v14-modal','#modal','.d182mask','.o18modal','#pwa-install','#ef-boot'].forEach(function(sel){ document.querySelectorAll(sel).forEach(function(el){ el.remove(); }); });
    return 1; })()`;

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });

  /* ══ A 自由模式：K 线走 KlineEngine + 增量推进 + 空格 ══ */
  await send('Page.navigate', { url: BASE + 'app.html?v=19&mode=complex&seat=solo&imm=1&rt=1' });
  ok('自由模式启动', await waitFor('!!(window.__E && window.__baker && document.querySelector("#btn-next"))'));
  await ev(CLOSE);
  await sleep(300);
  await ev(`(function(){ var t=document.querySelector('[data-tab="kline"]'); if(t) t.click(); return 1; })()`);
  await sleep(600);
  ok('KlineEngine 已加载', await ev('!!(window.KlineEngine && typeof KlineEngine.Chart === "function")'));
  const kFree = await ev(`(function(){
    var K=BakerKlineUI, c=K && K.chart;
    return { hasK: !!K, chart: !!c, isEng: !!(c && window.KlineEngine && c instanceof KlineEngine.Chart),
      series: (c && c.series && c.series.length) || 0, cv: !!document.querySelector('#pane-kline #k193cv') };
  })()`);
  ok('自由模式 K 线图由 KlineEngine.Chart 驱动', kFree.hasK && kFree.chart && kFree.isEng && kFree.cv, JSON.stringify(kFree));
  await ev('(function(){ if(window.__E && __E.k193Minutes) __E.k193Minutes(240); if(BakerKlineUI) BakerKlineUI.render(); return 1; })()');
  await sleep(400);
  const before = await ev(`(function(){ var c=BakerKlineUI.chart; return { len: c.series.length, off: c.state.offset }; })()`);
  ok('推进后引擎序列有数据', before.len > 0, JSON.stringify(before));
  /* 拖动平移，验证视图偏移 */
  await ev(CLOSE); await sleep(100);
  const rect = await ev(`(function(){var r=document.querySelector('#k193cv').getBoundingClientRect(); return {l:r.left,t:r.top,w:r.width,h:r.height};})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.l + 120, y: rect.t + 150, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 8; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.l + 120 + i * 20, y: rect.t + 150, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(25);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.l + 280, y: rect.t + 150, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(300);
  const afterDrag = await ev('BakerKlineUI.chart.state.offset');
  ok('拖动产生偏移（引擎视图）', afterDrag > 0, 'offset=' + afterDrag);
  /* 再推进数据：incremental pushBar 不应重置用户平移视图 */
  const len0 = await ev('BakerKlineUI.chart.series.length');
  await ev('(function(){ if(window.__E && __E.k193Minutes) __E.k193Minutes(120); BakerKlineUI.render(); return 1; })()');
  await sleep(400);
  const inc = await ev(`(function(){ var c=BakerKlineUI.chart; return { len: c.series.length, off: c.state.offset }; })()`);
  ok('时间推进走增量 pushBar（序列增长/末根更新）', inc.len >= len0, len0 + ' -> ' + inc.len);
  ok('增量更新不重置用户视图（offset 保留）', inc.off > 0, 'offset=' + inc.off);

  /* 空格：暂停 / 继续 时间流动 */
  const rt0 = await ev(`({ on: !!(window.__rt && __rt.on), paused: !!(window.__rt && __rt.paused) })`);
  await keySpace();
  const rt1 = await ev(`({ paused: !!(window.__rt && __rt.paused), txt: (document.querySelector('[data-act="rt-toggle"]')||{}).textContent || '' })`);
  ok('空格切换时间流动 paused', rt0.on && rt1.paused !== rt0.paused, JSON.stringify({ before: rt0, after: rt1 }));
  await keySpace();
  const rt2 = await ev(`({ paused: !!(window.__rt && __rt.paused), txt: (document.querySelector('[data-act="rt-toggle"]')||{}).textContent || '' })`);
  ok('再按空格恢复原状态', rt2.paused === rt0.paused, JSON.stringify({ after1: rt1, after2: rt2 }));
  ok('时间流动按钮文案同步', /继续|开始|暂停/.test(rt2.txt || ''), rt2.txt);

  /* ══ B 剧情模式：同一 K 线驱动 ══ */
  errors.length = 0;
  await send('Page.navigate', { url: BASE + 'app.html?v=19&mode=complex&seat=solo&imm=1&rt=0&story2=1&start=mortgage' });
  ok('剧情模式启动', await waitFor('!!(window.__E && window.BakerKlineUI && window.KlineEngine)', 15000));
  await sleep(500);
  await ev(`(function(){ var t=document.querySelector('[data-tab="kline"]'); if(t) t.click(); if(window.BakerKlineUI) BakerKlineUI.render(); return 1; })()`);
  await sleep(600);
  const kStory = await ev(`(function(){
    var K=BakerKlineUI, c=K && K.chart;
    return { hasK: !!K, chart: !!c, isEng: !!(c && window.KlineEngine && c instanceof KlineEngine.Chart), series: (c && c.series && c.series.length) || 0 };
  })()`);
  ok('剧情模式 K 线图由 KlineEngine.Chart 驱动', kStory.hasK && kStory.chart && kStory.isEng, JSON.stringify(kStory));

  /* ══ C 实验页：空格暂停/继续行情 ══ */
  errors.length = 0;
  await send('Page.navigate', { url: BASE + 'exp-kline.html' });
  ok('实验页启动', await waitFor('!!(window.KlineEngine && document.querySelector("#stage canvas") && document.getElementById("btn-pause"))', 12000));
  await sleep(900);
  const b0 = await ev('document.getElementById("m-link").textContent');
  await keySpace();
  const b1 = await ev(`({ link: document.getElementById('m-link').textContent, txt: document.getElementById('btn-pause').textContent })`);
  ok('实验页空格暂停行情', b1.link === 'PAUSED' && b1.txt === '继续行情', JSON.stringify({ before: b0, after: b1 }));
  await keySpace();
  const b2 = await ev(`({ link: document.getElementById('m-link').textContent, txt: document.getElementById('btn-pause').textContent })`);
  ok('实验页再按空格恢复行情', b2.link === 'SIM' && b2.txt === '暂停行情', JSON.stringify(b2));

  const err = errors.filter(e => !/favicon|NotAllowedError|service worker|net::ERR|ERR_INTERNET/i.test(e));
  ok('无 JS 运行时错误', err.length === 0, err.slice(0, 3).join(' | '));

  console.log('');
  try { ws.close(); } catch (e) { }
  proc.kill();
  if (srv) try { srv.kill(); } catch (e) { }
  if (fail) { console.log('FAILED ' + fail + ' 项'); process.exit(1); }
  console.log('ALL OK');
})().catch((e) => { console.log('x 崩溃: ' + e.message); process.exit(1); });
