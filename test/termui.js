/* v19.16 终端美术层验收（Edge headless + CDP）—— 针对包内 BakerFX 实现
 * 用法：<node> test/termui.js   （脚本自己拉起 8848 静态服务）
 * 覆盖：HUD（时钟/三灯/FX 按钮）、大盘（代码/大字价/方向）、点阵脉搏、行入场、
 *       存档盖章、命令面板、视效三档、动效冻结、推进回合同步、无 JS 错误。
 */
'use strict';
const { spawn } = require('child_process');
const http = require('http');

/* CDP 探活走核心 http：Node 24 的 undici fetch 在 DevTools「响应后立即 FIN」时会随机抛 ERR_ASSERTION */
function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers: { Connection: 'close' } }, (r) => {
      let b = '';
      r.setEncoding('utf8');
      r.on('data', (c) => { b += c; });
      r.on('end', () => resolve({ ok: r.statusCode >= 200 && r.statusCode < 300, status: r.statusCode, text: b }));
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('http timeout ' + url)));
  });
}
const fs = require('fs');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PY = 'D:\\DSH\\resources\\runtime\\primary-runtime\\dependencies\\python\\python.exe';
const PORT = 9347;
const BASE = 'http://127.0.0.1:8848/app.html';
const WEBROOT = path.join(__dirname, '..', 'web');
const PROFILE = path.join(os.tmpdir(), 'baker-termui-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const SHOT = path.join(__dirname, '..', 'shot-ef', 'v1916');
fs.mkdirSync(SHOT, { recursive: true });

let fail = 0, pass = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra !== undefined ? '  -> ' + String(extra).slice(0, 160) : '')); }
  else { pass++; console.log('  ok ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 120) : '')); }
}

let srv = null;
function cleanup() { try { if (srv) srv.kill(); } catch (e) { } }

(async function main() {
  let up = false;
  try { const r = await httpGet(BASE); up = r.ok; } catch (e) { }
  if (!up) {
    srv = spawn(PY, ['-m', 'http.server', '8848', '--bind', '127.0.0.1', '--directory', WEBROOT], { stdio: 'ignore' });
    for (let i = 0; i < 40; i++) {
      try { const r = await httpGet(BASE); if (r.ok) { up = true; break; } } catch (e) { }
      await sleep(150);
    }
  }
  ok('静态服务 8848 可用', up);

  const proc = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--hide-scrollbars', '--window-size=1440,900',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, 'about:blank'
  ], { stdio: 'ignore' });

  let version = null;
  for (let i = 0; i < 60; i++) {
    try { version = JSON.parse((await httpGet('http://127.0.0.1:' + PORT + '/json/version')).text); break; }
    catch (e) { await sleep(250); }
  }
  if (!version) { console.log('x Edge DevTools 未就绪'); proc.kill(); cleanup(); process.exit(1); }

  const targets = JSON.parse((await httpGet('http://127.0.0.1:' + PORT + '/json/list')).text);
  const page = targets.find(t => t.type === 'page');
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
      const d = m.params.exceptionDetails;
      errors.push((d.exception || {}).description || d.text);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
    }
  };
  function send(method, params) {
    const id = ++seq;
    return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  }
  async function ev(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  }
  async function shot(name) {
    await ev(`(function(){
      var g=document.querySelector('.g17 [data-g="skip"]'); if(g) g.click();
      var m=document.getElementById('modal'); if(m && !m.classList.contains('hide')) m.classList.add('hide');
      if(document.body) document.body.classList.remove('modalopen');
    })()`);
    await sleep(220);
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT, name), Buffer.from(r.data, 'base64'));
  }
  async function waitReady(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 15000)) {
      try {
        if (await ev('!!(window.__baker && window.BakerFX && document.querySelector("#tbx-hud") && document.querySelector(".tbx-board"))')) return true;
      } catch (e) { }
      await sleep(200);
    }
    return false;
  }

  await send('Page.enable');
  await send('Runtime.enable');
  try {
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: "try{localStorage.setItem('baker.guide17','done');localStorage.removeItem('tbx.fx');localStorage.removeItem('tbx.motion')}catch(e){}"
    });
  } catch (e) { }
  await send('Page.navigate', { url: BASE + '?v=1916&mode=complex&seat=solo&imm=1&rt=0' });
  ok('终端页启动（含 HUD 与大盘）', await waitReady());

  await sleep(500);
  await ev(`(function(){
    var x=document.querySelector('#v17m [data-v17=close]'); if(x)x.click();
    var y=document.querySelector('#pwa-install button'); if(y)y.click();
    var g=document.querySelector('.g17 [data-g="skip"]'); if(g)g.click();
    var m=document.getElementById('modal'); if(m)m.classList.add('hide');
  })()`);
  await sleep(400);

  /* 切到期货标签，大盘才有单一报价可读 */
  await ev(`(function(){var b=document.querySelector('#pane-market [data-m="fut"]'); if(b)b.click();})()`);
  await sleep(900);

  /* ── 1. HUD ── */
  const hud = await ev(`(function(){
    var h=document.getElementById('tbx-hud');
    if(!h) return {hud:false};
    var clock=(h.querySelector('.tbx-clock')||{}).textContent||'';
    var lamps=Array.prototype.map.call(h.querySelectorAll('.tbx-lamp'),function(e){return e.getAttribute('data-state')});
    var r=h.getBoundingClientRect();
    var top=document.getElementById('top');
    return {hud:true, clock:clock, lamps:lamps,
      h:Math.round(r.height), right:Math.round(r.right),
      wrap: top.scrollWidth > top.clientWidth+2,
      fx: !!h.querySelector('.tbx-fx'), btn: !!document.getElementById('btn-next')};
  })()`);
  ok('顶栏 HUD 注入 + 贴右', hud.hud && hud.right > 1200, JSON.stringify(hud).slice(0, 120));
  ok('时钟：D 回合 · 时分秒', /^D\d{2} · \d{2}:\d{2}:\d{2}$/.test(hud.clock || ''), hud.clock);
  ok('状态灯三个且有状态', (hud.lamps || []).length === 3 && hud.lamps.every(s => /off|run|warn|hot|pass/.test(s)), JSON.stringify(hud.lamps));
  ok('HUD 高度 < 40px', hud.h > 0 && hud.h < 40, hud.h);
  ok('顶栏不换行', hud.wrap === false);
  ok('FX 按钮存在', hud.fx === true);
  const t1 = (await ev(`(document.querySelector('.tbx-clock')||{}).textContent||''`)).slice(-8);
  await sleep(1300);
  const t2 = (await ev(`(document.querySelector('.tbx-clock')||{}).textContent||''`)).slice(-8);
  ok('时钟每秒走字', t1 !== t2, t1 + ' -> ' + t2);

  /* ── 2. 大盘 ── */
  const board = await ev(`(function(){
    var r=document.getElementById('tbx-rate'); var bk=document.getElementById('tbx-bk');
    var rv=document.getElementById('tbx-rv');
    return {rate:(r||{}).textContent||'', k:(bk||{}).textContent||'', dir:rv?rv.getAttribute('data-dir'):'',
            dot:!!document.getElementById('tbx-dotcv')};
  })()`);
  ok('大盘大字价是数字', /^[\d,]+\.\d$/.test((board.rate || '').trim()), board.rate);
  ok('大盘左上写代码/品种', (board.k || '').length > 1, board.k);
  ok('方向已标注', /up|down|flat/.test(board.dir || ''), board.dir);
  ok('点阵画布在位', board.dot === true);

  /* ── 3. 点阵是否画了东西 ── */
  const lit = await ev(`(function(){
    var cv=document.getElementById('tbx-dotcv'); if(!cv) return -1;
    var g=cv.getContext('2d'); if(!g) return -2;
    var d=g.getImageData(0,0,cv.width,cv.height).data, n=0;
    for(var i=3;i<d.length;i+=4) if(d[i]>20) n++;
    return n;
  })()`);
  ok('点阵画布非空白', lit > 200, 'lit=' + lit);

  /* ── 4. 行入场 ── */
  const rows = await ev(`(function(){
    var t=document.querySelector('#pane-market .qtable')||document.querySelector('#pane-market table');
    if(!t) return {ok:false};
    var trs=t.querySelectorAll('tbody tr');
    var a0=trs[0]?getComputedStyle(trs[0]).animationDelay:'';
    var a1=trs[1]?getComputedStyle(trs[1]).animationDelay:'';
    var an=trs[0]?getComputedStyle(trs[0]).animationName:'';
    return {ok:true, cls:t.className, n:trs.length, a0:a0, a1:a1, an:an};
  })()`);
  ok('行情表挂了 .tbx-stagger', /tbx-stagger/.test(rows.cls || ''));
  ok('行延迟递增（0ms → 22ms）', rows.a0 === '0s' && rows.a1 === '0.022s', rows.a0 + ',' + rows.a1);
  ok('行入场动画定义存在', rows.an && rows.an !== 'none', rows.an);

  /* ── 5. 盖章 ── */
  await ev(`(function(){var b=document.querySelector('[data-tbx-save]'); if(b)b.click();})()`);
  await sleep(160);
  const seal = await ev(`(function(){var s=document.querySelector('.tbx-seal'); return {t:(s||{}).textContent||'', on:!!s&&s.classList.contains('on')};})()`);
  ok('存档盖章触发', seal.on && /已存档 · D\d+/.test(seal.t), seal.t);

  /* ── 6. 命令面板 ── */
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`);
  await sleep(220);
  const cmdk = await ev(`(function(){
    var p=document.querySelector('.tbx-cmdk');
    if(!p) return {open:false};
    var items=p.querySelectorAll('.tbx-cmdk__it');
    return {open:true, items:items.length, vis:getComputedStyle(p).display};
  })()`);
  ok('Ctrl+K 打开命令面板', cmdk.open && cmdk.items >= 8, JSON.stringify(cmdk));
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(180);
  const cmdkClosed = await ev(`!document.querySelector('.tbx-cmdk') || getComputedStyle(document.querySelector('.tbx-cmdk')).display==='none'`);
  ok('Esc 关闭命令面板', cmdkClosed === true);

  /* ── 7. 视效三档 ── */
  const fx1 = await ev(`(function(){document.querySelector('.tbx-fx').click(); return {rain:document.body.classList.contains('tbx-on-rain'), crt:document.body.classList.contains('tbx-on-crt'), lv:localStorage.getItem('tbx.fx')};})()`);
  await sleep(120);
  ok('视效第一档：雨幕', fx1.rain === true && fx1.crt === false, JSON.stringify(fx1));
  await shot('01-terminal-home.png');
  const fx2 = await ev(`(function(){document.querySelector('.tbx-fx').click(); return {rain:document.body.classList.contains('tbx-on-rain'), crt:document.body.classList.contains('tbx-on-crt'), lv:localStorage.getItem('tbx.fx')};})()`);
  ok('视效第二档：雨幕 + CRT', fx2.rain === true && fx2.crt === true && fx2.lv === '2', JSON.stringify(fx2));
  await sleep(400);
  await shot('02-terminal-crt.png');
  const fx0 = await ev(`(function(){document.querySelector('.tbx-fx').click(); return {rain:document.body.classList.contains('tbx-on-rain'), crt:document.body.classList.contains('tbx-on-crt'), lv:localStorage.getItem('tbx.fx')};})()`);
  ok('视效第三档：关', fx0.rain === false && fx0.crt === false && fx0.lv === '0', JSON.stringify(fx0));

  /* ── 8. 推进一回合 ── */
  const before = await ev(`(window.__E && window.__E.turn) || 0`);
  await ev(`document.getElementById('btn-next').click()`);
  await sleep(1200);
  const after = await ev(`(function(){
    var h=document.querySelector('.tbx-clock');
    return {turn: (window.__E&&window.__E.turn)||0, clock:(h||{}).textContent||'', rate:(document.getElementById('tbx-rate')||{}).textContent||''};
  })()`);
  ok('推进回合正常', after.turn === before + 1, before + ' -> ' + after.turn);
  ok('回合数同步进时钟', after.clock.indexOf('D' + String(after.turn).padStart(2, '0')) === 0, after.clock);
  await shot('03-terminal-turn.png');

  /* ── 9. 动效冻结 ── */
  const off = await ev(`(function(){BakerFX.setMotion(false); var l=document.querySelector('.tbx-lamp'); return {off:document.body.classList.contains('tbx-motion-off'), anim:getComputedStyle(l).animationName};})()`);
  ok('低动效：冻结类 + 灯不呼吸', off.off === true && (off.anim === 'none' || off.anim === ''), JSON.stringify(off));
  await ev(`BakerFX.setMotion(true)`);

  const err = errors.filter(e => !/favicon|NotAllowedError|service worker|Failed to load resource/i.test(e));
  ok('无 JS 运行时错误', err.length === 0, err.slice(0, 2).join(' | '));

  console.log('\n' + (fail ? 'FAILED ' + fail + ' 项' : 'ALL OK') + ' (' + (pass + fail) + ' checks)');
  try { proc.kill(); } catch (e) { }
  cleanup();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x 崩溃: ' + (e && e.message)); cleanup(); process.exit(1); });
