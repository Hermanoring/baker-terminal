/* v19.19 冒烟：事件盘不锁死 / 关注按钮 / 剧情第一幕不锁信息流
 * 用法：<node> test/v1919.js  （自带 8848 静态服务）
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PY = 'C:\\Users\\88628\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const ROOT = path.join(__dirname, '..');
const WEBROOT = path.join(ROOT, 'web');
const PORT = 9355;
const BASE = 'http://127.0.0.1:8848/';
const SHOT = path.join(ROOT, 'shot-ef', 'v1919');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra).slice(0, 240) : '')); }
  else console.log('  ok ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra).slice(0, 140) : ''));
}
function httpJson(urlStr) {
  return new Promise((res, rej) => {
    const u = new URL(urlStr);
    const rq = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, timeout: 2500 }, (r) => {
      let b = '';
      r.setEncoding('utf8');
      r.on('data', (d) => { b += d; });
      r.on('end', () => {
        if (r.statusCode !== 200) return rej(new Error('http ' + r.statusCode));
        try { res(JSON.parse(b)); } catch (e) { res(b); }
      });
    });
    rq.on('error', rej);
    rq.on('timeout', () => { rq.destroy(new Error('timeout')); });
    rq.end();
  });
}
const httpOk = (u) => httpJson(u).then(() => true).catch(() => false);

(async function main() {
  fs.mkdirSync(SHOT, { recursive: true });
  let up = false;
  try { up = await httpOk(BASE + 'app.html'); } catch (e) { }
  let srv = null;
  if (!up) {
    srv = spawn(PY, ['-m', 'http.server', '8848', '--bind', '127.0.0.1', '--directory', WEBROOT], { stdio: 'ignore' });
    for (let i = 0; i < 30; i++) {
      try { if (await httpOk(BASE + 'app.html')) { up = true; break; } } catch (e) { }
      await sleep(200);
    }
  }
  ok('静态服务 8848 可用', up);
  if (!up) { if (srv) srv.kill(); process.exit(1); }

  const PROFILE = path.join(os.tmpdir(), 'baker-v1919-' + Date.now());
  const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT, '--window-size=1440,900',
    '--user-data-dir=' + PROFILE, 'about:blank'], { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 40; i++) {
    try { ver = await httpJson('http://127.0.0.1:' + PORT + '/json/version'); break; } catch (e) { await sleep(250); }
  }
  if (!ver) { console.log('x Edge 未就绪'); proc.kill(); if (srv) srv.kill(); process.exit(1); }
  const targets = await httpJson('http://127.0.0.1:' + PORT + '/json/list');
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
  };
  function send(method, params) { const id = ++seq; return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); }); }
  async function ev(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  }
  async function shot(name) {
    try {
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(SHOT, name), Buffer.from(r.data, 'base64'));
    } catch (e) { }
  }
  async function goto(url) {
    await send('Page.navigate', { url: /^https?:/.test(url) ? url : BASE + url });
    for (let i = 0; i < 80; i++) {
      try { if (await ev('!!(window.__E && document.querySelector("#pane-market"))')) return true; } catch (e) { }
      await sleep(200);
    }
    return false;
  }
  function killOverlays() {
    ['#guide', '#bng', '#welcome', '#s2ask', '#ef-boot', '#boot'].forEach((s) => {
      const n = document.querySelector(s);
      if (n && n.parentNode) n.parentNode.removeChild(n);
    });
    const bs = document.querySelectorAll('button');
    for (let i = 0; i < bs.length; i++) {
      const t = (bs[i].textContent || '').trim();
      if (/^(跳过|知道了|关闭|跳过引导|收起|继续 →)$/.test(t) && bs[i].offsetParent !== null) bs[i].click();
    }
    const pop = document.querySelector('#pwa-pop,#install-bar');
    if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
    return 1;
  }
  /* 按 dataset 切板块，避开引号转义 */
  function clickMkt(m) {
    return ev('(function(){var bs=document.querySelectorAll("#pane-market .mktabs [data-act=mkt]");'
      + 'var b=null;for(var i=0;i<bs.length;i++){if(bs[i].dataset.m==="' + m + '"){b=bs[i];break;}}'
      + 'if(!b)return 0;b.click();return 1;})()');
  }
  const hasMkt = (m) => ev('(function(){var a=document.querySelectorAll("[data-act=mkt]");for(var i=0;i<a.length;i++){if(a[i].dataset.m==="' + m + '")return true;}return false;})()');

  await send('Page.enable'); await send('Runtime.enable');
  /* ══ A 事件盘不锁死 ══ */
  ok('终端页启动', await goto('app.html?v=1919&mode=complex&seat=solo&imm=1&rt=0'));
  const KILL = '(' + killOverlays.toString() + ')()';
  await sleep(600); await ev(KILL); await sleep(300);
  ok('事件盘按钮存在', await hasMkt('bin'));
  ok('点击事件盘', (await clickMkt('bin')) === 1);
  await sleep(400);
  const binState = await ev('({on:!!document.querySelector("[data-act=mkt][data-m=bin].on"),body:!!document.querySelector("#v16-bin"),txt:(document.querySelector("#pane-market")||{}).textContent.slice(0,50)})');
  ok('进入事件盘', binState.on === true && binState.body === true, binState);
  await shot('01-bin.png');
  ok('切到股票', (await clickMkt('stk')) === 1);
  await sleep(500);
  const stkState = await ev('({on:!!document.querySelector("[data-act=mkt][data-m=stk].on"),bin:!!document.querySelector("#v16-bin"),txt:(document.querySelector("#pane-market")||{}).textContent.slice(0,30)})');
  ok('事件盘→股票板块可切', stkState.on === true && stkState.bin === false, stkState);
  ok('切回期货', (await clickMkt('fut')) === 1);
  await sleep(400);
  ok('期货已激活', await ev('!!document.querySelector("[data-act=mkt][data-m=fut].on")'));
  await clickMkt('bin'); await sleep(300);
  ok('事件盘→经营板块可切', (await clickMkt('ops')) === 1 && (await sleep(400), await ev('!!document.querySelector("[data-act=mkt][data-m=ops].on") && !document.querySelector("#v16-bin")')));

  /* ══ B 关注按钮 ══ */
  await clickMkt('fut'); await sleep(500);
  const wadd0 = await ev('document.querySelectorAll("#pane-market .qtable .wadd").length');
  ok('每个可交易行都有 + 按钮', wadd0 >= 8, 'count=' + wadd0);
  await ev('(function(){var b=document.querySelector("#pane-market .qtable .wadd"); if(!b) return 0; b.click(); return 1;})()');
  await sleep(500);
  const watch1 = await ev('({n:(window.BAKER_ALERTS&&window.BAKER_ALERTS.watch)?window.BAKER_ALERTS.watch.length:-1,on:!!document.querySelector("#pane-market .qtable .wadd.on"),row:!!document.querySelector("#pane-market .qtable tr.watched")})');
  ok('点 + 后关注生效', watch1.n === 1 && watch1.on === true && watch1.row === true, watch1);
  await shot('02-watch.png');
  await ev('(function(){var b=document.querySelector("#pane-market .qtable .wadd.on"); if(b) b.click(); return 1;})()');
  await sleep(400);
  ok('再点取消关注', (await ev('window.BAKER_ALERTS.watch.length')) === 0);

  /* ══ C 剧情第一幕不锁信息流 ══ */
  ok('剧情页启动', await goto('app.html?v=1919&mode=complex&seat=solo&imm=1&rt=0&story2=1&start=mortgage'));
  await sleep(800); await ev(KILL); await sleep(1500);
  const act1 = await ev('(function(){'
    + 'var info=[].slice.call(document.querySelectorAll(".tabs[data-group=info] button[data-tab]"));'
    + 'var side=[].slice.call(document.querySelectorAll(".tabs[data-group=side] button[data-tab]"));'
    + 'return {info:info.length,infoLocked:info.filter(function(b){return b.classList.contains("locked");}).map(function(b){return b.dataset.tab;}),sideLocked:side.filter(function(b){return b.classList.contains("locked");}).length};})()');
  ok('第一幕信息流全开', act1.info > 0 && act1.infoLocked.length === 0, act1);
  ok('第一幕仍锁交易侧板块', act1.sideLocked > 0, 'sideLocked=' + act1.sideLocked);
  await shot('03-act1-unlock.png');

  const err = errors.filter(e => !/favicon|NotAllowedError|service worker|beforeinstallprompt|PWA/i.test(e));
  ok('无 JS 运行时错误', err.length === 0, err.slice(0, 3));

  console.log('');
  if (srv) try { srv.kill(); } catch (e) { }
  proc.kill();
  if (fail) { console.log('FAILED ' + fail + ' 项'); process.exit(1); }
  console.log('ALL OK');
})().catch((e) => { console.log('x 崩溃: ' + e.message); process.exit(1); });
