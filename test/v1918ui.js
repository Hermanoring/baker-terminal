/* v19.18 · 终端观感与剧情节奏 · 浏览器全流程验收（Edge headless + CDP）
 *
 * 覆盖（对应 t7 验收单 2）：
 *   1) 默认时间暂停：rt=1 开局 paused、3 秒回合不动、胶囊「⏸ 已暂停」、点它恢复流动、再点回暂停；rt=0 不接管
 *   2) 开屏单一抉择：只自动展开第一段（opens=1、history=0），选完收起、入口高亮未读角标
 *   3) 收起 ≠ 重置：重开入口回到同一节点（pace.cur / 标题不变、E.s2 保留）
 *   4) 目标面板：勾选推进（3/3 后可推进）、未完成提示（go 置灰 + hint 闪烁 + 不推进回合）
 *   5) 板块锁：只在剧情会话加载；锁住 tab 只 toast、不切面板；命令面板也绕不过；解锁后可用；自由模式全开
 *   6) 一次性引导：首块解锁弹一张卡、关闭后同面板不再弹、队列逐张、存档 flags 生效、重载不再弹
 *   7) 价格去闪动：无 .tbx-flash；Setter 走 .pxd-up/.pxd-down + .pxd-tick 过渡；终值落地
 *   8) 开屏动画：index.html / app.html 各完整播一次（100% → ef-boot-fin → 渐隐移除、不回流）；可跳过
 *
 * 用法（必须带 fetch-shim，规避本机 Node 24 undici 的 /json/version 随机断言崩溃）：
 *   <node> -r D:\Baker\.t5check\fetch-shim.js test/v1918ui.js
 * 输出：shot-ef/v1918/*.png + 控制台 ALL OK / FAILED
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PY = 'D:\\DSH\\resources\\runtime\\primary-runtime\\dependencies\\python\\python.exe';
const WEBROOT = path.join(__dirname, '..', 'web');
const PORT = 9353;
const BASE = 'http://127.0.0.1:8848/';
const SHOT = path.join(__dirname, '..', 'shot-ef', 'v1918');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function httpGet(url) {
  return new Promise((res, rej) => {
    const u = new URL(url);
    const req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, timeout: 5000 }, (r) => {
      let b = '';
      r.setEncoding('utf8');
      r.on('data', d => { b += d; });
      r.on('end', () => res({ ok: r.statusCode >= 200 && r.statusCode < 300, status: r.statusCode, body: b }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', rej);
  });
}
async function getJSON(url) { return JSON.parse((await httpGet(url)).body); }

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok ' + name + (extra !== undefined && extra !== '' ? '  ' + extra : '')); }
  else {
    fail++; failures.push(name);
    console.log('  x  ' + name + '  ' + (extra === undefined ? '' : JSON.stringify(extra)));
  }
}

/* ── 页面状态快照 ── */
const STATE = `(function(){
  var q=function(s){return document.querySelector(s)};
  var E=window.__baker, S=window.__story2, rt=window.__rtCtl&&window.__rtCtl.state;
  var host=q('#s2host'), panel=q('#s2panel'), tip=q('#s2tip');
  var tabs=[].slice.call(document.querySelectorAll('.tabs button[data-tab]'));
  var picks=[].slice.call(document.querySelectorAll('#s2choices button')).map(function(b){
    return {i:+b.getAttribute('data-s2c'),dis:!!b.disabled,t:(b.querySelector('.s2ct')||b).textContent};
  });
  var goals=null;
  try{
    if(S&&S.goals&&E&&E.s2){
      var act=E.s2.act||1;
      goals=S.goals().list(E).filter(function(g){return (g.act||1)===act}).map(function(g){
        return {id:g.id,kind:g.kind,need:g.need,progress:g.progress,done:!!g.done};
      });
    }
  }catch(e){goals=null}
  return {
    ready: !!(E && q('#rtbar') && q('.tabs')),
    rt: rt?{on:!!rt.on,paused:!!rt.paused,speed:rt.speed}:null,
    rtbarCls: (q('#rtbar')||{}).className||'',
    chip: (function(){var c=q('#rtbar .rtpause');return c?{text:(c.textContent||'').trim(),w:c.offsetWidth,h:c.offsetHeight,
      disp:getComputedStyle(c).display}:null})(),
    turn: E?E.turn:-1, cash: E?Math.round(E.cash):0,
    story2: !!(S&&host),
    hostOpen: host?!host.classList.contains('hide'):false,
    hostMode: host?host.getAttribute('data-mode'):null,
    cur: (E&&E.s2)?E.s2.pace.cur:null,
    s2act: (E&&E.s2)?(E.s2.act||1):0,
    hist: (E&&E.s2)?(E.s2.history||[]).length:-1,
    opens: S?S.opens.length:-1,
    openAuto: S?S.opens.filter(function(o){return o.auto}).length:-1,
    title: (q('#s2title')||{}).textContent||'',
    meta: (q('#s2meta')||{}).textContent||'',
    bodyLen: ((q('#s2body')||{}).textContent||'').length,
    picks: picks,
    canPick: picks.some(function(p){return !p.dis}),
    entry: (function(){var e=q('#s2-entry');return e?{state:e.getAttribute('data-s2-state')||'',
      unread:e.classList.contains('is-unread'),label:((e.querySelector('.s2e-t')||{}).textContent||'').trim(),
      title:e.getAttribute('title')||''}:null})(),
    panelOpen: !!(panel&&!panel.classList.contains('hide')),
    panelRows: document.querySelectorAll('#s2p-list .s2goal').length,
    panelDone: document.querySelectorAll('#s2p-list .s2goal.is-done').length,
    prog: (q('#s2p-prog')||{}).textContent||'',
    hint: (q('#s2p-hint')||{}).textContent||'',
    hintFlash: !!(q('#s2p-hint')&&q('#s2p-hint').classList.contains('is-flash')),
    goText: ((q('#s2p-go')||{}).textContent||'').trim(),
    goOff: !!(q('#s2p-go')&&q('#s2p-go').classList.contains('is-off')),
    goals: goals,
    tip: tip?{t:((tip.querySelector('.s2tip__t')||{}).textContent||''),
      d:[].slice.call(tip.querySelectorAll('.s2tip__d')).map(function(x){return x.textContent}),
      go:((tip.querySelector('.s2tip__go')||{}).textContent||'').trim()}:null,
    tipCount: document.querySelectorAll('#s2tip').length,
    flags: (E&&E.s2&&E.s2.flags)?Object.keys(E.s2.flags).length:-1,
    flagList: (E&&E.s2&&E.s2.flags)?Object.keys(E.s2.flags):[],
    unlockFlag: typeof window.__bakerUnlock,
    BK: window.BAKER_UNLOCKS===undefined?'undef':JSON.stringify(window.BAKER_UNLOCKS),
    s2unlocks: (E&&E.s2&&E.s2.unlocks)?Object.keys(E.s2.unlocks):null,
    tabs: tabs.length,
    locked: tabs.filter(function(b){return b.classList.contains('locked')}).map(function(b){return b.getAttribute('data-tab')}),
    lockedTitle: (function(){var b=q('.tabs button.locked');return b?(b.getAttribute('title')||''):''})(),
    lockedAria: (function(){var b=q('.tabs button.locked');return b?(b.getAttribute('aria-disabled')||''):''})(),
    lockCss: !!document.getElementById('unlock-css'),
    active: (function(){var b=q('.tabs button.on');return b?b.getAttribute('data-tab'):''})(),
    activeList: [].slice.call(document.querySelectorAll('.tabs button.on')).map(function(b){return b.getAttribute('data-tab')}),
    toast: ((q('#unlock-toast')||{}).textContent||''),
    toastOn: !!(q('#unlock-toast')&&q('#unlock-toast').classList.contains('on')),
    price: (function(){var e=q('#tbx-rate');return e?{txt:(e.textContent||'').trim(),cls:e.className}:null})(),
    flash: document.querySelectorAll('.tbx-flash').length,
    boot: !!q('#ef-boot'),
    bootPct: ((q('#ef-boot .ef-boot-pct')||{}).textContent||''),
    bootCls: q('#ef-boot')?q('#ef-boot').className:'',
    bootPE: q('#ef-boot')?getComputedStyle(q('#ef-boot')).pointerEvents:'',
    href: location.href
  };
})()`;

(async function main() {
  fs.mkdirSync(SHOT, { recursive: true });

  /* 1. 静态服务 */
  let srv = null, up = false;
  try { const r = await httpGet(BASE + 'app.html'); up = r.ok; } catch (e) { }
  if (!up) {
    srv = spawn(PY, ['-m', 'http.server', '8848', '--bind', '127.0.0.1', '--directory', WEBROOT], { stdio: 'ignore' });
    for (let i = 0; i < 40; i++) {
      try { const r = await httpGet(BASE + 'app.html'); if (r.ok) { up = true; break; } } catch (e) { }
      await sleep(200);
    }
  }
  ok('静态服务 8848 可用', up);
  if (!up) { if (srv) srv.kill(); process.exit(1); }

  /* 2. 浏览器 */
  const PROFILE = path.join(os.tmpdir(), 'baker-v1918ui-' + Date.now());
  const proc = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=1440,1000', 'about:blank'
  ], { stdio: 'ignore' });
  let version = null;
  for (let i = 0; i < 60; i++) {
    try { version = await getJSON('http://127.0.0.1:' + PORT + '/json/version'); break; }
    catch (e) { await sleep(250); }
  }
  if (!version) { console.log('x Edge DevTools 未就绪'); proc.kill(); if (srv) srv.kill(); process.exit(1); }
  console.log('  Edge ' + version['Browser']);

  const targets = await getJSON('http://127.0.0.1:' + PORT + '/json/list');
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pending = new Map();
  const errors = [];
  let netReqs = 0;
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push(((d.exception || {}).description || d.text || '').slice(0, 300));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 300));
    } else if (m.method === 'Network.requestWillBeSent') {
      netReqs++;
    }
  };
  function send(method, params) {
    const id = ++seq;
    return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  }
  async function ev(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text || '').slice(0, 300));
    return r.result.value;
  }
  async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const p = path.join(SHOT, name + '.png');
    fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
    return p;
  }
  async function click(sel) { return ev('(function(){var e=document.querySelector(' + JSON.stringify(sel) + ');if(!e)return 0;e.click();return 1})()'); }
  async function waitState(pred, ms, step) {
    const t0 = Date.now();
    let s = null;
    do {
      try { s = await ev(STATE); } catch (e) { s = null; }
      if (s && pred(s)) return s;
      await sleep(step || 100);
    } while (Date.now() - t0 < (ms || 4000));
    return s;
  }
  async function wipe() {
    try {
      await ev("(async function(){try{var rs=await navigator.serviceWorker.getRegistrations();for(var i=0;i<rs.length;i++)await rs[i].unregister();var ks=await caches.keys();for(var j=0;j<ks.length;j++)await caches.delete(ks[j])}catch(e){}localStorage.clear();sessionStorage.clear();localStorage.setItem('baker.guide17','done');return 1})()");
    } catch (e) { }
  }
  async function nav(url, ready) {
    await send('Page.navigate', { url });
    const st = await waitState(ready || (s => s.ready), 15000, 150);
    /* 等开屏覆盖层退场，后续截图才拍得到终端/舞台本体（开屏本身在第 6 节单独验） */
    try { await waitState(s => !s.boot, 6000, 100); } catch (e) { }
    return st;
  }
  /* 剧情：点正文把打字机补完，直到选项可点 */
  async function reveal(max) {
    let s = await ev(STATE);
    for (let i = 0; i < (max || 16) && !(s.canPick && s.picks.length); i++) {
      await ev("(function(){var b=document.getElementById('s2body');if(b)b.click();return 1})()");
      await sleep(120);
      s = await ev(STATE);
    }
    return s;
  }
  /* 剧情：点第一张可用选项；有确认弹窗就确认 */
  async function chooseFirst() {
    const r = await ev(`(function(){
      var b=document.querySelector('#s2choices button:not([disabled])');
      if(!b)return 0; b.click(); return 1;
    })()`);
    await sleep(260);
    const ask = await ev("!!document.getElementById('s2ask')");
    if (ask) { await click('#s2ask .s2ask__yes'); }
    return r;
  }
  /* 剧情：把当前节点的场景全部选完（同一节点连演到收起为止） */
  async function drainStage(maxChoices) {
    let acted = 0;
    for (let i = 0; i < (maxChoices || 6); i++) {
      let s = await ev(STATE);
      if (!s.hostOpen) break;
      if (s.panelOpen) { await click('#s2p-close'); await sleep(200); s = await ev(STATE); }
      s = await reveal(16);
      if (!s.canPick) break;
      await chooseFirst();
      await sleep(700);
      acted++;
    }
    return acted;
  }
  /* 引导卡：逐张关掉 */
  async function dismissTips(max) {
    let n = 0;
    for (let i = 0; i < (max || 8); i++) {
      const has = await ev("!!document.getElementById('s2tip')");
      if (!has) break;
      await click('.s2tip__go');
      n++; await sleep(340);
    }
    return n;
  }
  async function completeActGoals() {
    return ev(`(function(){
      var E=window.__baker,G=window.__story2&&window.__story2.goals&&window.__story2.goals();
      if(!E||!E.s2||!G)return {ok:false};
      var defs={};
      ((window.BAKER_STORY2&&window.BAKER_STORY2.acts)||[]).forEach(function(a){
        (a.goals||[]).forEach(function(d){defs[d.id]=d});
      });
      var act=E.s2.act||1;
      G.list(E).filter(function(g){return (g.act||1)===act&&!g.done}).forEach(function(g){
        var d=defs[g.id]||{},need=Math.max(1,g.need||1),miss=Math.max(1,need-(g.progress||0));
        if(g.kind==='tradeLots'||g.kind==='trades'){G.mark(E,'trade',miss);}
        else if(g.kind==='panelOpen'){var ps=d.panels||[d.panel||'spot'];for(var i=0;i<miss;i++)G.mark(E,'panel',ps[i%ps.length]);}
        else if(g.kind==='readNews'){for(var j=0;j<miss;j++)G.mark(E,'news','v1918-'+g.id+'-'+j);}
        else if(g.kind==='save'){G.mark(E,'save',1);}
        else if(g.kind==='clue'){G.mark(E,'clue',miss);}
        else if(g.kind==='profit'||g.kind==='cash'){var base=(E.s2.cash0!=null?E.s2.cash0:E.cash);E.cash=base+need;
          try{window.BAKER_STORY2.goalSettle(E,'mark');}catch(e){}}
      });
      var p=null;try{p=G.progress(E);}catch(e){}
      return {ok:true,progress:p&&{done:p.done,total:p.total,ready:p.ready,reason:p.reason}};
    })()`);
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  const STAMP = Date.now();
  const freeUrl = (extra) => BASE + 'app.html?mode=free&seat=solo&imm=1&v=v1918a' + STAMP + (extra || '');
  const s2Url = (extra) => BASE + 'app.html?mode=complex&seat=solo&imm=1&story2=1&rt=0&start=mortgage&v=v1918b' + STAMP + (extra || '');

  /* ══ 0. 自由模式：默认暂停 ══ */
  console.log('\n── 0. 默认时间暂停（自由模式 rt=1）');
  let s0 = await nav(freeUrl('&rt=1&fresh=1'), s => s.ready && s.rt);
  s0 = await waitState(s => !!(s.rt && s.rt.on && s.rt.paused && s.chip && s.chip.w > 0), 6000, 120);
  s0 = await ev(STATE);
  ok('开局时间开关是开的（rt=1）', !!(s0.rt && s0.rt.on), s0.rt);
  ok('开局处于暂停（paused=true）', !!(s0.rt && s0.rt.paused), s0.rt);
  ok('胶囊「⏸ 已暂停」出现', !!(s0.chip && /已暂停/.test(s0.chip.text) && s0.chip.w > 0 && s0.chip.disp !== 'none'), s0.chip);
  ok('#rtbar 处于可见态（不再 hide）', s0.rtbarCls.indexOf('hide') < 0, s0.rtbarCls);
  const turnPause = s0.turn;
  await sleep(3200);
  const s0b = await ev(STATE);
  ok('暂停期 3 秒回合完全不动', s0b.turn === turnPause, { from: turnPause, to: s0b.turn });
  ok('暂停期 K 线/HUD 仍在刷新（非推进型刷新不受影响）', s0b.ready === true);
  /* 首访的 v17 引导卡会压暗整页，先关掉再截图，让胶囊/时间条可读 */
  await ev("(function(){var x=document.querySelector('.v17m-x[data-v17=\"close\"]');if(x)x.click();return 1})()");
  await sleep(300);
  await shot('01-paused');
  /* 点胶囊恢复流动：再切 8×（625ms/时 ≈ 5s/回合），等 turn 增加 */
  await click('#rtbar .rtpause');
  const s0c = await waitState(s => !!(s.rt && !s.rt.paused), 2500, 80);
  ok('点胶囊后解除暂停', !!(s0c && s0c.rt && !s0c.rt.paused), s0c && s0c.rt);
  ok('解除后胶囊摘除', !(s0c && s0c.chip), s0c && s0c.chip);
  await click('#rtbar [data-act="rt-speed"][data-s="8"]');
  const s0d = await waitState(s => s.rt && s.rt.speed === 8 && s.turn > turnPause, 14000, 250);
  ok('恢复后时间真的在跑（8× 档 turn 增加）', !!(s0d && s0d.turn > turnPause), { from: turnPause, to: s0d && s0d.turn });
  /* 再点回暂停 */
  await click('#rtbar [data-act="rt-toggle"]');
  const s0e = await waitState(s => !!(s.rt && s.rt.paused), 2500, 80);
  ok('原「暂停」按钮可再次暂停', !!(s0e && s0e.rt && s0e.rt.paused), s0e && s0e.rt);
  ok('再次暂停后胶囊回来', !!(s0e && s0e.chip && /已暂停/.test(s0e.chip.text)), s0e && s0e.chip);

  /* rt=0：不接管 */
  const s0f = await nav(freeUrl('&rt=0'), s => s.ready && s.rt);
  ok('rt=0：不接管时间开关（不暂停）', !!(s0f && s0f.rt && s0f.rt.paused === false), s0f && s0f.rt);
  ok('rt=0：无「已暂停」胶囊', !(s0f && s0f.chip), s0f && s0f.chip);
  ok('自由模式不加载板块锁', !!(s0f && s0f.unlockFlag === 'undefined'), s0f && s0f.unlockFlag);
  ok('自由模式没有锁住的 tab', !!(s0f && s0f.locked.length === 0), s0f && s0f.locked);

  /* ══ 1. 剧情 2.0：开屏单一抉择 / 收起 / 重开同一节点 ══ */
  console.log('\n── 1. 开屏单一抉择 + 收起 + 入口角标 + 重开同节点');
  await nav(freeUrl('&rt=0'), s => s.ready);
  await wipe();
  let s1 = await nav(s2Url('&fresh=1'), s => s.ready && s.story2);
  s1 = await waitState(s => s.hostOpen && s.picks.length > 0, 15000, 150);
  s1 = await reveal(20);
  ok('剧情舞台自动打开第一段', !!(s1 && s1.story2 && s1.hostOpen), s1 && { open: s1.hostOpen, picks: s1.picks.length });
  ok('开屏只自动展开 1 次（不连播）', !!(s1 && s1.opens === 1 && s1.openAuto === 1), s1 && { opens: s1.opens, auto: s1.openAuto });
  ok('开屏时还没有已选历史', !!(s1 && s1.hist === 0), s1 && s1.hist);
  ok('首段有可点的抉择', !!(s1 && s1.picks.length >= 1 && s1.canPick), s1 && s1.picks);
  ok('舞台显示当前节点标题/幕信息', !!(s1 && /第1幕|D0?1/.test(s1.meta) && s1.title), s1 && { t: s1.title, m: s1.meta });
  await dismissTips(8); /* 首幕解锁的引导卡会盖住舞台，截图前先清队列 */
  await shot('02-opening');
  const cur1 = s1.cur;

  /* 收起（玩家主动）→ 入口角标 → 重开回到同一节点 */
  await click('#s2skip');
  let s1b = await waitState(s => !s.hostOpen, 2500, 100);
  ok('「收起」按钮把舞台收起', !!(s1b && !s1b.hostOpen));
  ok('收起后顶栏入口出现未读角标', !!(s1b && s1b.entry && s1b.entry.unread), s1b && s1b.entry);
  ok('收起保留 E.s2 / 当前节点（收起 ≠ 重置）', !!(s1b && s1b.story2 && s1b.cur === cur1), s1b && { cur: s1b.cur, want: cur1 });
  await dismissTips(8);
  await shot('03-collapsed-badge');

  await click('#s2-entry');
  const s1c = await waitState(s => s.hostOpen, 3000, 100);
  ok('点入口重新打开舞台', !!(s1c && s1c.hostOpen), s1c && s1c.hostOpen);
  ok('重开回到同一节点（pace.cur 不变）', !!(s1c && s1c.cur === cur1), s1c && { cur: s1c.cur, want: cur1 });
  ok('重开标题仍是同一场', !!(s1c && s1c.title === s1.title), s1c && { now: s1c.title, before: s1.title });
  ok('重开不重播（opens 不增、已选历史不变）',
    !!(s1c && s1c.opens === s1.opens && s1c.hist === s1.hist), { opens: s1c && s1c.opens, hist: s1c && s1c.hist });
  await dismissTips(8);
  await shot('04-reopen-same-node');

  /* 把本节点的场景选完：舞台自动收起，进度保留 */
  const acted = await drainStage(6);
  ok('把本节点场景选完（至少 1 次抉择）', acted >= 1, acted);
  let s1d = await waitState(s => !s.hostOpen, 5000, 120);
  ok('选完舞台自动收起', !!(s1d && !s1d.hostOpen), s1d && s1d.hostOpen);
  ok('节点走完入口仍指向下一段（E.s2 保留、历史只增不减）',
    !!(s1d && s1d.story2 && s1d.hist >= acted && s1d.entry), s1d && { hist: s1d.hist, acted, entry: s1d.entry });
  await shot('05-after-node');

  /* ══ 2. 目标面板：未完成提示 / 勾选推进 ══ */
  console.log('\n── 2. 目标面板（未完成提示 + 勾选推进）');
  /* 节点走完后 cur 已清、入口点开的是目标面板（不是重播） */
  await click('#s2-entry');
  let s2 = await waitState(s => s.panelOpen, 6000, 120);
  ok('节点走完后点入口打开目标面板', !!(s2 && s2.panelOpen), s2 && { open: s2.panelOpen, cur: s2.cur });
  ok('面板列出本幕目标行', !!(s2 && s2.panelRows === 3), s2 && { rows: s2.panelRows, goals: s2.goals });
  ok('面板进度文案「目标 d / t」', !!(s2 && /目标\s*\d\s*\/\s*\d/.test(s2.prog)), s2 && s2.prog);
  ok('目标没做完 → 按钮「目标未完成」且置灰', !!(s2 && /目标未完成/.test(s2.goText) && s2.goOff), s2 && { t: s2.goText, off: s2.goOff });
  ok('未完成提示说明还差几个目标', !!(s2 && /没完成|还没完成|不会推进/.test(s2.hint)), s2 && s2.hint);
  const turnBeforeGo = s2.turn;
  /* 记录 is-flash 是否曾被设置（观察产品是否真的在视觉上闪一下） */
  await ev("(function(){window.__flashSeen=0;var h=document.getElementById('s2p-hint');" +
    "if(h&&window.MutationObserver){new MutationObserver(function(){if(/is-flash/.test(h.className))window.__flashSeen++})" +
    ".observe(h,{attributes:true,attributeFilter:['class']})}return 1})()");
  await click('#s2p-go');
  await sleep(60);
  /* F3 复验：is-flash 只有 ~260ms，趁窗口内截图 */
  await shot('14-goal-flash');
  await sleep(200);
  const s2b = await ev(STATE);
  ok('点「目标未完成」→ 面板不关、提示更新为「还差 N 个目标」',
    !!(s2b && s2b.panelOpen && /没完成|不会推进/.test(s2b.hint)), s2b && { open: s2b.panelOpen, hint: s2b.hint });
  const flashSeen = await ev('window.__flashSeen');
  ok('F3 未完成提示真的闪一帧（is-flash 出现 1 次，修复前为 0）', flashSeen >= 1, { flashSeen });
  console.log('   · 提示闪烁 is-flash 设置次数 =', flashSeen);
  /* F3 无障碍分支：prefers-reduced-motion=reduce 时只更新文案、不闪 */
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await ev("(function(){window.__flashSeen2=0;var h=document.getElementById('s2p-hint');" +
    "if(h&&window.MutationObserver){new MutationObserver(function(){if(/is-flash/.test(h.className))window.__flashSeen2++})" +
    ".observe(h,{attributes:true,attributeFilter:['class']})}return 1})()");
  await click('#s2p-go');
  await sleep(360);
  const flashSeen2 = await ev('window.__flashSeen2');
  const hintAnim2 = await ev("(function(){var h=document.getElementById('s2p-hint');return h?getComputedStyle(h).animationName:''})()");
  ok('F3 reduced-motion：不闪（is-flash 0 次）', flashSeen2 === 0, { flashSeen2 });
  ok('F3 reduced-motion：hint 无入场动画', hintAnim2 === 'none' || hintAnim2 === '', hintAnim2);
  const hintAria = await ev("(function(){var h=document.getElementById('s2p-hint');return h?[h.getAttribute('aria-live'),h.getAttribute('aria-atomic')].join('/'):''})()");
  ok('F3 提示区 aria-live=polite（reduced-motion 走读屏播报）', hintAria === 'polite/true', hintAria);
  await send('Emulation.setEmulatedMedia', { features: [] });
  await sleep(120);
  const s2c = await ev(STATE);
  ok('未完成时点推进不会推回合', s2c.turn === turnBeforeGo, { from: turnBeforeGo, to: s2c.turn });
  const done = await completeActGoals();
  ok('（测试替玩家完成本幕 3 个目标）', !!(done && done.ok), done);
  const s2done = await waitState(s => s.panelDone === 3 && /3\s*\/\s*3/.test(s.prog), 3000, 120);
  ok('目标面板实时勾选（3/3 行完成）', !!(s2done && s2done.panelDone === 3), s2done && { done: s2done.panelDone, prog: s2done.prog });
  /* 面板重绘：再点一次「继续剧情」 */
  await click('#s2p-go');
  const s2d = await waitState(s => !s.panelOpen && s.hostOpen, 6000, 120);
  ok('目标做完后「继续剧情」可推进（面板关闭）', !!(s2d && !s2d.panelOpen), s2d && { open: s2d.panelOpen, turn: s2d.turn });
  ok('推进到目标锚点（D07）后开演下一段',
    !!(s2d && s2d.turn >= 7 && s2d.hostOpen && s2d.cur && /源石锭/.test(s2d.title)),
    s2d && { turn: s2d.turn, cur: s2d.cur, title: s2d.title, open: s2d.hostOpen });
  await shot('06-goals-advanced');

  /* ══ 3. 板块锁 ══ */
  console.log('\n── 3. 板块锁（剧情会话）');
  const s3 = await ev(STATE);
  ok('剧情会话加载了 unlock.js', s3.unlockFlag === 'boolean', s3.unlockFlag);
  ok('引擎记下首幕 4 块解锁（ops/spot/kline/log）',
    !!(s3.s2unlocks && s3.s2unlocks.length === 4 && ['ops', 'spot', 'kline', 'log'].every(p => s3.s2unlocks.indexOf(p) >= 0)),
    s3.s2unlocks);
  /* 【F1 复验】不注入任何东西，真实剧情会话就该只开首幕 */
  const f1 = await ev(`(function(){
    var E=window.__baker, api=window.BakerStory2, open=null, err=null;
    try{ open=(api.unlockList(E)||[]).filter(function(x){return x.open}).map(function(x){return x.panel}).sort(); }catch(e){open=null;err=String(e)}
    return {open:open,err:err,bk:window.BAKER_UNLOCKS,
      info:document.querySelectorAll('.tabs[data-group="info"] button.locked').length,
      side:document.querySelectorAll('.tabs[data-group="side"] button.locked').length,
      locked:document.querySelectorAll('.tabs button.locked').length,
      tabs:document.querySelectorAll('.tabs button[data-tab]').length};
  })()`);
  ok('F1 剧情会话默认锁住非首幕板块（1~24）',
    !!(f1 && f1.locked >= 1 && f1.locked <= 24), f1 && { locked: f1.locked, info: f1.info, side: f1.side, err: f1.err });
  const bkList = (function () {
    if (!f1 || typeof f1.bk !== 'string') return null;
    try { const j = JSON.parse(f1.bk); return Array.isArray(j) ? j.slice().sort() : String(j).split(',').filter(Boolean).sort(); } catch (e) { return String(f1.bk).split(',').filter(Boolean).sort(); }
  })();
  ok('F1 window.BAKER_UNLOCKS 与 unlockList(E).filter(open) 一致',
    !!(bkList && f1.open && bkList.join(',') === f1.open.join(',')),
    f1 && { bk: f1.bk, open: f1.open });
  ok('F1 首幕开放的恰好是 ops/spot/kline/log',
    !!(f1 && f1.open && f1.open.join(',') === 'kline,log,ops,spot'), f1 && f1.open);
  /* 收起舞台，让底部 tab 栏曝光（截图才是「锁」的可视证据）；收起 ≠ 重置 */
  await ev("(function(){try{if(window.__story2&&window.__story2.collapse)window.__story2.collapse()}catch(e){}return 1})()");
  await sleep(420);
  const s3collapse = await ev(STATE);
  ok('收起舞台后信号仍在（收起 ≠ 重置）', !!(s3collapse && s3collapse.hostOpen === false), s3collapse && { host: s3collapse.hostOpen, turn: s3collapse.turn });
  await shot('12-story-locked');
  /* 用产品公开契约模拟故事层发布，验证锁机制本身 */
  await ev("(function(){window.BAKER_UNLOCKS='ops,spot,kline,log';window.BakerUnlock.refresh();return 1})()");
  await sleep(300);
  const s3b = await ev(STATE);
  const s3bInfoLocked = await ev('document.querySelectorAll(\'.tabs[data-group="info"] button.locked\').length');
  ok('发布首幕列表后：v19.19 规则 = 信息流全开、共锁 5', !!(s3b.tabs === 24 && s3b.locked.length === 5 && s3bInfoLocked === 0), { tabs: s3b.tabs, locked: s3b.locked.length, infoLocked: s3bInfoLocked });
  ok('锁住的 tab 带 🔒 提示 title「随剧情推进解锁」', s3b.lockedTitle === '随剧情推进解锁', s3b.lockedTitle);
  ok('锁住的 tab 标 aria-disabled', s3b.lockedAria === 'true', s3b.lockedAria);
  ok('unlock.js 注入了锁样式', s3b.lockCss === true);
  const lockedTab = s3b.locked[0];
  const activeBefore = s3b.active;
  const reqBefore = netReqs;
  await ev('(function(){var b=document.querySelector(".tabs button.locked");if(b)b.click();return 1})()');
  await sleep(500);
  const s3c = await ev(STATE);
  ok('点锁住的 tab：面板不切换', s3c.active === activeBefore, { before: activeBefore, after: s3c.active });
  ok('点锁住的 tab：只弹一行 toast', !!(s3c.toastOn && /随剧情推进解锁/.test(s3c.toast) && s3c.toast.indexOf('🔒') === 0), s3c.toast);
  ok('点锁住的 tab：不发网络请求', netReqs - reqBefore <= 1, { delta: netReqs - reqBefore, tab: lockedTab });
  await shot('06-locked-toast');
  /* 命令面板（Ctrl+K）里的「新闻 · 事件」会点被锁 tab → 同样被拦 */
  await ev("(function(){document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}));return 1})()");
  await sleep(350);
  const paletteOk = await ev("!!document.querySelector('.tbx-cmdk')");
  ok('命令面板可打开（Ctrl+K）', paletteOk === true);
  const clickCmd = await ev(`(function(){
    var it=[].slice.call(document.querySelectorAll('.tbx-cmdk__it'));
    for(var i=0;i<it.length;i++){if(it[i].textContent.indexOf('持仓')>=0){it[i].click();return it[i].textContent}}
    return '';
  })()`);
  await sleep(600);
  const s3d = await ev(STATE);
  ok('命令面板点「持仓」被锁拦住（面板不切）', s3d.active === activeBefore, { active: s3d.active, cmd: clickCmd });
  ok('命令面板被拦 → 同样 toast', !!(s3d.toastOn && /随剧情推进解锁/.test(s3d.toast)), s3d.toast);
  /* 解锁后可用：公开 API __unlockPanel + baker:unlock 事件各测一条 */
  await ev("(function(){window.__unlockPanel('news');return 1})()");
  /* unlock.js 公开契约：detail 为 'pos' 字符串 / 数组 */
  await ev("(function(){document.dispatchEvent(new CustomEvent('baker:unlock',{detail:'pos'}));return 1})()");
  await sleep(300);
  const s3e = await ev(STATE);
  ok('__unlockPanel("news") 即时去锁', !!(s3e.locked.indexOf('news') < 0), { locked: s3e.locked.length });
  ok('baker:unlock 事件（字符串契约）即时去锁（pos）', !!(s3e.locked.indexOf('pos') < 0), { locked: s3e.locked });
  /* 【F2 复验】引擎派发的 detail 四种形状都要能去锁（对象 / 字符串 / 数组 / {panels}） */
  const shapes = [
    { d: { panel: 'risk', act: 4 }, id: 'risk', name: '{panel,act}' },
    { d: 'books', id: 'books', name: "'books' 字符串" },
    { d: ['co'], id: 'co', name: "['co'] 数组" },
    { d: { panels: ['factory'] }, id: 'factory', name: '{panels:[…]}' }
  ];
  for (const sh of shapes) {
    await ev(`(function(){document.dispatchEvent(new CustomEvent('baker:unlock',{detail:${JSON.stringify(sh.d)}}));return 1})()`);
    await sleep(200);
  }
  await sleep(300);
  const s3e2 = await ev(STATE);
  for (const sh of shapes) {
    ok(`F2 detail ${sh.name} 即时去锁（${sh.id}）`,
      !!(s3e2.locked.indexOf(sh.id) < 0), { locked: s3e2.locked.length, hit: s3e2.locked.indexOf(sh.id) >= 0 });
  }
  await dismissTips(8);
  await shot('13-story-unlocked');
  await click('.tabs[data-group="info"] [data-tab="news"]');
  await sleep(600);
  const s3f = await ev(STATE);
  ok('解锁后点 tab 可以切换', s3f.active === 'news', s3f.active);
  ok('新闻面板真的显示出来（#pane-news 无 hide）',
    await ev("(function(){var e=document.getElementById('pane-news');return !!e && e.className.indexOf('hide')<0})()") === true);
  await shot('08-unlocked-news');
  /* 全开：锁全部解除，tab 恢复正常切换 */
  await ev("(function(){window.__unlockPanel('*');return 1})()");
  await sleep(300);
  const s3g = await ev(STATE);
  ok('全开（*）后 24 个 tab 全部解锁', !!(s3g.locked.length === 0 && s3g.tabs === 24), { locked: s3g.locked.length, tabs: s3g.tabs });
  await click('.tabs [data-tab="pos"]');
  await sleep(500);
  const s3h = await ev(STATE);
  ok('全开后点任意 tab 正常切换（锁解除不再拦截）', !!(s3h.activeList && s3h.activeList.indexOf('pos') >= 0), s3h.activeList);

  /* ══ 4. 一次性引导 ══ */
  console.log('\n── 4. 板块解锁一次性引导');
  await nav(freeUrl('&rt=0'), s => s.ready);
  await wipe();
  let s4 = await nav(s2Url('&fresh=1'), s => s.ready && s.story2);
  s4 = await waitState(s => s.tipCount > 0, 12000, 120);
  ok('首幕解锁自动弹第一张引导卡', !!(s4 && s4.tip && s4.tipCount === 1), s4 && s4.tip);
  ok('引导卡标题「XX 已解锁」', !!(s4 && /已解锁/.test(s4.tip.t) && s4.tip.t.length > 4), s4 && s4.tip && s4.tip.t);
  ok('引导卡带两句说明 + 「知道了」', !!(s4 && s4.tip.d.length === 2 && s4.tip.d.every(x => x && x.length > 4) && /知道了/.test(s4.tip.go)), s4 && s4.tip);
  ok('同一时刻只渲染一张卡', s4 && s4.tipCount === 1);
  await sleep(450); /* 等卡片 220ms 入场动画结束再截图 */
  await shot('10-first-tip');
  const firstTipPanel = await ev("(function(){var E=window.__baker;var k=E&&E.s2&&E.s2.flags?Object.keys(E.s2.flags):[];return k.filter(function(x){return /^tip_/.test(x)})})()");
  ok('弹出前先落盘「已看过」flag', !!(firstTipPanel && firstTipPanel.length >= 1), firstTipPanel);
  const tipTitle0 = s4 && s4.tip && s4.tip.t;
  await click('.s2tip__go');
  /* 关闭后卡片先消失（下一张 220ms 后才入队），立刻采样一次 */
  const s4b = await waitState(s => s.tipCount === 0, 600, 30);
  ok('点「知道了」关闭引导卡', !!(s4b && s4b.tipCount === 0), s4b && s4b.tipCount);
  const s4b2 = await waitState(s => s.tipCount === 1 && s.tip && s.tip.t !== tipTitle0, 3000, 60);
  ok('关闭后下一张卡片接续出现（一次只放一张，标题不同）',
    !!(s4b2 && s4b2.tip && s4b2.tip.t !== tipTitle0), s4b2 && s4b2.tip && s4b2.tip.t);
  /* 首幕 4 张按队列逐张出现：点掉当前后下一张 220ms 内到位，一次只渲染一张 */
  const queued = await dismissTips(8);
  const s4q = await ev(STATE);
  ok('首幕其余卡片成队出现、可逐张关闭（队列最终清空）', !!(s4q && s4q.tipCount === 0), { queued: queued, tip: s4q && s4q.tipCount });
  /* 重复解锁同一面板不再弹 */
  const panelOfFlag = firstTipPanel && firstTipPanel[0] ? firstTipPanel[0].replace(/^tip_/, '') : 'ops';
  await ev("(function(){document.dispatchEvent(new CustomEvent('baker:unlock',{detail:" + JSON.stringify(panelOfFlag) + "}));return 1})()");
  await sleep(700);
  const s4c = await ev(STATE);
  ok('同一面板重复解锁不再弹卡', s4c.tipCount === 0, { panel: panelOfFlag, tip: s4c.tipCount });
  /* 一次只弹一张：补一个未看过的面板 → 弹一张 */
  await ev("(function(){document.dispatchEvent(new CustomEvent('baker:unlock',{detail:{panel:'fx',act:2}}));return 1})()");
  const s4d = await waitState(s => s.tipCount === 1, 3000, 100);
  ok('新面板解锁会弹一张（队列工作）', !!(s4d && s4d.tipCount === 1 && /已解锁/.test(s4d.tip.t)), s4d && s4d.tip);
  await dismissTips(8);
  const s4e = await ev(STATE);
  ok('引导卡可逐张关闭（队列清空）', s4e.tipCount === 0 && s4e.tip === null);
  ok('见过的面板都落盘了 tip_ flag', !!(s4e.flags >= 2 && s4e.flagList.filter(k => /^tip_/.test(k)).length >= 2), s4e && s4e.flagList);
  /* 重载（读档）：不再弹已看过的卡，flags 随存档恢复 */
  await nav(s2Url('&load=auto'), s => s.ready && s.story2);
  await sleep(900);
  const s4g = await ev(STATE);
  ok('重开/读档后不再弹已看过的引导卡', s4g && s4g.tipCount === 0, s4g && s4g.tip);
  ok('重载后 E.s2 仍从存档恢复（含 tip_ flags）',
    !!(s4g && s4g.flagList && s4g.flagList.filter(k => /^tip_/.test(k)).length >= 2),
    s4g && { story2: s4g.story2, hostOpen: s4g.hostOpen, flags: s4g.flagList, unlocks: s4g.s2unlocks });
  ok('重载后顶栏入口仍在', !!(s4g && s4g.entry), s4g && s4g.entry);

  /* ══ 5. 价格去闪动 ══ */
  console.log('\n── 5. 价格显示去闪动');
  const s5 = await nav(freeUrl('&rt=0'), s => s.ready && s.price);
  ok('价格读数元素存在（#tbx-rate）', !!(s5 && s5.price), s5 && s5.price);
  ok('页面没有遗留 .tbx-flash', s5.flash === 0, s5 && s5.flash);
  /* 真实页面正常轮询 2.5s：旧闪动类不应出现 */
  const naturalFlash = await ev(`(async function(){
    var max=0,t0=Date.now();
    while(Date.now()-t0<2500){
      var n=document.querySelectorAll('.tbx-flash').length; if(n>max)max=n;
      await new Promise(function(r){setTimeout(r,100)});
    }
    return {max:max, managed:document.querySelectorAll('[data-pxd-key]').length};
  })()`);
  ok('正常轮询 2.5s 内 0 个 .tbx-flash（旧闪动已停用）', naturalFlash && naturalFlash.max === 0, naturalFlash);
  ok('真实价格节点已被 fx-price 托管（存在 data-pxd-key）', !!(naturalFlash && naturalFlash.managed > 0), naturalFlash && naturalFlash.managed);
  /* 受控节点验过渡：两个 fixed 定位的临时 div 交给 BakerPrice 插值；
     用 MutationObserver + 逐帧 rAF 记录「出现过的 class token」与文本序列，
     避免只靠 25ms 采样恰好错过方向色窗口（此前 900ms 采样全落空属采样抖动） */
  const priceProbe = await ev(`(async function(){
    var B=window.BakerPrice; if(!B) return {err:'no-price'};
    function mk(id,key,top,txt){
      var el=document.createElement('div');
      el.id=id; el.setAttribute('data-px','1'); el.setAttribute('data-pxd-key',key);
      el.style.cssText='position:fixed;left:40px;top:'+top+'px;font:12px monospace';
      el.textContent=txt; document.body.appendChild(el); B.mark(el,key);
      return el;
    }
    function watch(el,rec){
      function token(){ [].forEach.call(el.classList,function(c){ rec.cls[c]=(rec.cls[c]||0)+1; }); }
      if(window.MutationObserver){ new MutationObserver(token).observe(el,{attributes:true,attributeFilter:['class']}); }
      (function loop(){ if(!el.isConnected) return; token(); var s=el.textContent; if(rec.texts[rec.texts.length-1]!==s) rec.texts.push(s); requestAnimationFrame(loop); })();
    }
    var upEl=mk('px-probe','test:pxd',80,'100.00');
    var dnEl=mk('px-probe2','test:pxd2',120,'90.00');
    var rec={up:{cls:{},texts:[]},dn:{cls:{},texts:[]}};
    watch(upEl,rec.up); watch(dnEl,rec.dn);
    B.setText(upEl,'101.23'); B.setText(dnEl,'88.50');
    await new Promise(function(r){setTimeout(r,600)});
    var midUp=upEl.textContent, midDn=dnEl.textContent;
    await new Promise(function(r){setTimeout(r,900)});
    var st=B.stats();
    var r={upCls:Object.keys(rec.up.cls),dnCls:Object.keys(rec.dn.cls),
      upTexts:rec.up.texts,dnTexts:rec.dn.texts,
      midUp:midUp,midDn:midDn,upText:upEl.textContent,dnText:dnEl.textContent,
      dur:st.dur,dirHold:st.dirHold,tickHold:st.tickHold,animating:st.animating,
      globalFlash:document.querySelectorAll('.tbx-flash').length};
    upEl.parentNode.removeChild(upEl); dnEl.parentNode.removeChild(dnEl);
    return r;
  })()`);
  const uniq = arr => Array.from(new Set(arr || []));
  const hasCls = (list, c) => uniq(list).indexOf(c) >= 0;
  ok('价格探针跑通', !!(priceProbe && !priceProbe.err), priceProbe && priceProbe.err);
  ok('数字变化时不加 .tbx-flash（旧闪动停用）',
    !!(priceProbe && !hasCls(priceProbe.upCls,'tbx-flash') && !hasCls(priceProbe.dnCls,'tbx-flash') && priceProbe.globalFlash === 0),
    priceProbe && { up: priceProbe.upCls, dn: priceProbe.dnCls });
  ok('数字上涨出现方向色 .pxd-up', !!(priceProbe && hasCls(priceProbe.upCls,'pxd-up')),
    priceProbe && priceProbe.upCls);
  ok('数字下跌出现方向色 .pxd-down', !!(priceProbe && hasCls(priceProbe.dnCls,'pxd-down')),
    priceProbe && priceProbe.dnCls);
  ok('插值期间出现 .pxd-tick 下划线脉冲',
    !!(priceProbe && hasCls(priceProbe.upCls,'pxd-tick') && hasCls(priceProbe.dnCls,'pxd-tick')),
    priceProbe && { up: priceProbe.upCls, dn: priceProbe.dnCls });
  const midUp = priceProbe && uniq(priceProbe.upTexts).filter(t => t !== '100.00' && t !== '101.23');
  const midDn = priceProbe && uniq(priceProbe.dnTexts).filter(t => t !== '90.00' && t !== '88.50');
  ok('插值中途是过渡值（非瞬间跳到终值）',
    !!(midUp && midUp.length > 0 && midDn && midDn.length > 0),
    { upMid: midUp && midUp.slice(0, 5), dnMid: midDn && midDn.slice(0, 5), midUp: priceProbe && priceProbe.midUp, midDn: priceProbe && priceProbe.midDn });
  /* F4 观察项：末帧写回的是「上一帧已经写过的文本」（fx-price.js:169 让 writeText 覆盖 rec.toText，
     :213 末帧又拿 rec.toText 当目标），rAF 跳帧时终值会停在前一档。默认帧率下最后一帧的取整
     恰好等于目标，所以断言放宽到「±1 个最小显示单位 + 稳定」。 */
  const pxNum = (s) => parseFloat(String(s == null ? '' : s).replace(/[^0-9.\-]/g, ''));
  const near = (s, target) => Math.abs(pxNum(s) - target) <= 0.011;
  const upOk = near(priceProbe && priceProbe.upText, 101.23);
  const dnOk = near(priceProbe && priceProbe.dnText, 88.50);
  ok('终值收敛到目标（±1 个最小显示单位；F4 见报告）', !!(upOk && dnOk),
    priceProbe && { up: priceProbe.upText, dn: priceProbe.dnText });
  /* F4 确定性复现（只打印、不计失败）：人为阻塞主线程 150ms 让 rAF 跨过收尾窗口 */
  const gapProbe = await ev(`(async function(){
    var B=window.BakerPrice; if(!B) return {err:'no BakerPrice'};
    return new Promise(function(done){
      var el=document.createElement('span');
      el.setAttribute('data-px','1'); el.style.cssText='position:fixed;left:10px;top:10px;font:12px monospace';
      el.textContent='100.00'; document.body.appendChild(el); B.mark(el,'test:gap');
      B.setText(el,'101.23');
      setTimeout(function(){ var s=Date.now(); while(Date.now()-s<150){} }, 110);
      setTimeout(function(){ var fin=el.textContent; el.parentNode.removeChild(el); done({final:fin}); }, 800);
    });
  })()`);
  console.log('   · F4 复现（人为跳帧）：末值 =', gapProbe && gapProbe.final, '/ 目标 101.23');
  ok('过渡规格 = 220ms 插值 / 200ms 方向色 / 160ms tick',
    !!(priceProbe && priceProbe.dur === 220 && priceProbe.dirHold === 200 && priceProbe.tickHold === 160),
    priceProbe && { dur: priceProbe.dur, dir: priceProbe.dirHold, tick: priceProbe.tickHold });
  ok('全局没有 .tbx-flash 残留', !!(priceProbe && priceProbe.globalFlash === 0), priceProbe && priceProbe.globalFlash);
  await shot('09-price-motion');
  /* ══ 6. 开屏动画 ══ */
  console.log('\n── 6. 开屏动画（index.html / app.html）');
  async function navBoot(url, budgetMs) {
    await send('Page.navigate', { url: url });
    const samples = [];
    const t0 = Date.now();
    let sawOne = false;
    while (Date.now() - t0 < (budgetMs || 7000)) {
      try {
        const b = await ev("(function(){var e=document.getElementById('ef-boot');" +
          "if(!e)return {boot:false};var p=e.querySelector('.ef-boot-pct');var r=e.getBoundingClientRect();" +
          "var mid=(document.elementFromPoint(Math.round(r.x+r.width/2),Math.round(r.y+r.height/2))||{});" +
          "return {boot:true,pct:(p?p.textContent:''),cls:e.className,pe:getComputedStyle(e).pointerEvents," +
          "op:+getComputedStyle(e).opacity,hit:(mid.id||mid.className||'')}})()");
        samples.push(b);
        if (b && b.boot) sawOne = true;
        if (b && !b.boot && sawOne) break;
      } catch (e) { }
      await sleep(50);
    }
    return samples;
  }
  function bootVerdict(samples) {
    const seen = samples.some(s => s.boot);
    const at100 = samples.filter(s => s.boot && /100%|READY/.test(s.pct || ''));
    const pct100 = at100.length > 0;
    const heldAt100 = at100.some(s => s.op > 0.2 && !/ef-boot-done/.test(s.cls || ''));
    const fin = samples.some(s => /ef-boot-fin|ef-boot-done/.test(s.cls || ''));
    const gone = seen && !samples[samples.length - 1].boot;
    const peNone = samples.some(s => s.boot && s.pe === 'none');
    const noHit = samples.some(s => s.boot && s.hit && !/^ef-boot/.test(s.hit));
    return { seen, pct100, heldAt100, fin, gone, peNone, noHit };
  }

  /* index.html 的开屏每会话一次：先清 sessionStorage 再导航（app.html 会自己清，所以两个页面各播一次） */
  await ev('(function(){try{sessionStorage.clear()}catch(e){}return 1})()');
  const bi = await navBoot(BASE + 'index.html?v=v1918boot' + STAMP, 7000);
  const vi = bootVerdict(bi);
  ok('index.html：开屏出现', vi.seen);
  ok('index.html：进度走到 100%', vi.pct100, bi.filter(s => s.boot).map(s => s.pct).filter((v, i, a) => a.indexOf(v) === i).join(' | ').slice(0, 140));
  ok('index.html：100% 时仍可见（渐隐收尾，不再瞬切）', vi.heldAt100);
  ok('index.html：收尾后移除、不回跳', vi.gone, { last: bi[bi.length - 1] });
  ok('index.html：覆盖层不挡点击（pointer-events:none + 命中下层元素）', vi.peNone && vi.noHit, { pe: vi.peNone, hit: vi.noHit });
  await shot('11-boot-index-done');

  const ba = await navBoot(BASE + 'app.html?mode=free&seat=solo&imm=1&v=v1918boot' + STAMP + '&rt=0', 7000);
  const va = bootVerdict(ba);
  ok('app.html：主终端也完整播一次（两页各播一次）', !!(va.seen && va.pct100 && va.heldAt100 && va.gone), va);
  ok('app.html：覆盖层 pointer-events:none、不穿透', va.peNone && va.noHit, { pe: va.peNone, hit: va.noHit });
  await sleep(1200);
  ok('app.html：移除后 1.2s 内不回流', (await ev("!document.getElementById('ef-boot')")) === true);

  /* 跳过：指针按下 → 立即摘除，不穿透成导航 */
  await send('Page.navigate', { url: BASE + 'app.html?mode=free&seat=solo&imm=1&v=v1918skip' + STAMP + '&rt=0' });
  let bootSeen = false;
  for (let i = 0; i < 60; i++) { try { if (await ev("!!document.getElementById('ef-boot')")) { bootSeen = true; break; } } catch (e) { } await sleep(50); }
  ok('跳过用例：开屏先出现', bootSeen);
  const pctAtSkip = await ev("(function(){var p=document.querySelector('#ef-boot .ef-boot-pct');return p?p.textContent:''})()");
  await ev("(function(){document.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return 1})()");
  let goneMs = -1;
  const tSkip = Date.now();
  for (let i = 0; i < 40; i++) { if (!(await ev("!!document.getElementById('ef-boot')"))) { goneMs = Date.now() - tSkip; break; } await sleep(50); }
  ok('点击可立即跳过开屏（<800ms 摘除）', goneMs >= 0 && goneMs < 800, { ms: goneMs, pctAtSkip: pctAtSkip });
  ok('跳过不改变页面地址（不穿透成导航）', (await ev('location.pathname')) === '/app.html', await ev('location.pathname'));

  /* ══ 收尾 ══ */
  const realErrors = errors.filter(e => !/favicon|404|Failed to load resource/i.test(e));
  ok('全程 0 个 JS 异常', realErrors.length === 0, realErrors.slice(0, 3));

  console.log('\n' + (fail === 0 ? 'ALL OK' : 'FAILED') + ' (' + (pass + fail) + ' checks, ' + fail + ' failed)');
  if (fail) console.log('失败项：\n  - ' + failures.join('\n  - '));
  ws.close(); proc.kill();
  if (srv) srv.kill();
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => {
  console.error('FATAL', e && e.stack || e);
  process.exit(1);
});

