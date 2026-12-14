/* 终末地主题视觉验收：CDP 关闭引导弹层 → 推进回合 → 截图
   用法：<node> test/efshot.js <url> <outfile> [tab] */
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9351;
const URL = process.argv[2] || 'http://127.0.0.1:8848/app.html?v=19&mode=complex&seat=solo&rt=1';
const OUT = process.argv[3] || 'D:/Baker/shot-ef/clean.png';
const TAB = process.argv[4] || '';
const PROFILE = path.join(os.tmpdir(), 'baker-efshot-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async function main() {
  const proc = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, 'about:blank'
  ], { stdio: 'ignore' });

  let version = null;
  for (let i = 0; i < 40; i++) {
    try { version = await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json(); break; }
    catch (e) { await sleep(250); }
  }
  if (!version) { console.log('x Edge not ready'); proc.kill(); process.exit(1); }

  const targets = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id); pending.delete(m.id);
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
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
  async function shot(file) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    console.log('  shot -> ' + file);
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL });

  let ready = false;
  for (let i = 0; i < 60; i++) {
    await sleep(200);
    try { ready = await evaluate('!!(window.__E && window.BakerSave && document.querySelector("#btn-next"))'); } catch (e) { }
    if (ready) break;
  }
  console.log('  ready=' + ready);

  // 关掉所有引导/弹层
  await evaluate(`(function(){
    ['.v17m','.g17','.v14-modal','#modal','.d182mask','.o18modal'].forEach(function(sel){
      document.querySelectorAll(sel).forEach(function(el){ el.classList.add('hide'); el.style.display='none'; });
    });
    document.querySelectorAll('.g17-hole').forEach(function(el){ el.style.display='none'; });
    return 1;
  })()`);

  if (TAB) {
    await evaluate('(function(){var b=document.querySelector("[data-tab=' + TAB + ']"); if(b) b.click(); return 1;})()');
    await sleep(700);
  }

  // 推进几回合，让图表有数据
  for (let i = 0; i < 3; i++) {
    await evaluate('(function(){var b=document.getElementById("btn-next"); if(b) b.click(); return 1;})()');
    await sleep(500);
  }
  await evaluate(`(function(){
    ['.v17m','.g17','.v14-modal','#modal','.d182mask','.o18modal'].forEach(function(sel){
      document.querySelectorAll(sel).forEach(function(el){ el.classList.add('hide'); el.style.display='none'; });
    });
    return 1;
  })()`);
  await sleep(500);

  await shot(OUT);
  console.log(errors.length ? ('  JS errors: ' + errors.slice(0,3).join(' | ')) : '  no JS errors');
  try { ws.close(); } catch (e) { }
  proc.kill();
  process.exit(0);
})();
