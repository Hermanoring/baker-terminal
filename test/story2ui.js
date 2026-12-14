/* v19.18 剧情节奏与终端观感 · 浏览器全流程验收（Edge headless + CDP）
 * 覆盖：开屏只放第一个抉择并可收起（Esc/入口/「收起」保留 E.s2 与当前节点）/
 *       顶栏「剧情」入口 + 目标面板（目标未完成不推进、完成后只高亮入口）/
 *       开场插画位 / 真实 CG 加载与切幕 / 打字机 16ms / 幕间 2.6s / 确认弹窗 180ms /
 *       失败红 toast 2.4s / 账单 7 行（stagger 80ms 规格核对）/ 结局沉浸背景 /
 *       三张开局各 90 回合（目标门控推进）/ 自由模式隔离（无 story2 挂载与资源请求）/ 存档键。
 * 用法：<node> test/story2ui.js    （脚本自己拉起 8848 静态服务）
 * 输出：shot-ef/v1915/*.png + 控制台 ALL OK / FAILED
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
const PORT = 9341;
const BASE = 'http://127.0.0.1:8848/';
const SHOT = path.join(__dirname, '..', 'shot-ef', 'v1915');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/* Node 24 的全局 fetch(undici) 与 python http.server 的 keep-alive 收尾有断言崩溃，
 * 验收脚本改用 http.get（同 test/_s2probe.js 的结论）。 */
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
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok ' + name + (extra !== undefined && extra !== '' ? '  ' + extra : '')); }
  else { fail++; console.log('  x  ' + name + '  ' + (extra === undefined ? '' : extra)); }
}

/* ── 页面状态快照 ── */
const STATE = `(function(){
  var q=function(s){return document.querySelector(s)};
  var host=q('#s2host'), E=window.__baker, art=q('#s2art');
  var btns=[].slice.call(document.querySelectorAll('#s2choices button'));
  function txt(s){var e=q(s);return e?e.textContent:''}
  var on=q('#s2art .s2art__img.is-on'), fb=q('#s2finalbg');
  return {
    ready: !!(E && window.__story2 && host),
    turn: E?E.turn:-1, cash: E?Math.round(E.cash):0,
    ended: !!(E&&E.s2&&E.s2.ended), endId: (E&&E.s2&&E.s2.ended)||'', seen: (E&&E.s2)?Object.keys(E.s2.seen).length:0,
    hist: (E&&E.s2)?(E.s2.history||[]).length:0, start: (E&&E.s2)?E.s2.start:'',
    s2act: (E&&E.s2)?E.s2.act:0, debt: (E&&E.s2)?Math.round(E.s2.debt):0,
    host: host?{hidden:host.classList.contains('hide'),mode:host.getAttribute('data-mode'),
      picker:host.getAttribute('data-picker')==='1',final:host.getAttribute('data-final')==='1',
      fail:host.getAttribute('data-fail')==='1',confirm:host.getAttribute('data-confirm')==='1',
      inter:host.getAttribute('data-inter')==='1'}:null,
    ask: !!q('#s2ask'), askRows: document.querySelectorAll('#s2ask .s2ask__r').length, askTitle: txt('#s2ask .s2ask__t'),
    askAnim: (function(){var e=q('#s2ask .s2ask__card');return e?getComputedStyle(e).animationDuration:''})(),
    interEl: !!q('#s2inter'), interLines: document.querySelectorAll('#s2inter .s2inter__l').length, interFoot: txt('#s2inter .s2inter__f'),
    interBg: !!q('#s2inter .s2inter__bg'),
    toast: txt('#s2toast'), toastEl: !!q('#s2toast'), cwhy: txt('#s2choices .s2cwhy'), skip: txt('#s2skip'),
    finalBg: fb?fb.className:'', finalBgUrl: fb?getComputedStyle(fb).backgroundImage:'',
    title: txt('#s2title'), act: txt('#s2act'), actn: txt('#s2actn'), prog: txt('#s2prog'), mood: txt('#s2ch'), meta: txt('#s2meta'),
    art: art?{cls:art.className,art:art.getAttribute('data-art'),slot:art.getAttribute('data-slot'),act:art.getAttribute('data-act'),cap:txt('#s2artcap'),id:txt('#s2artid'),
      hasimg:art.getAttribute('data-hasimg'),imgOn:document.querySelectorAll('#s2art .s2art__img.is-on').length,
      bg:on?getComputedStyle(on).backgroundImage:''}:null,
    bodyCls: (q('#s2body')||{}).className||'', bodyText: txt('#s2body'), paraCount: document.querySelectorAll('#s2body .s2p').length,
    picks: btns.map(function(b){return {i:+b.getAttribute('data-s2c'),t:(b.querySelector('.s2ct')||b).textContent,dis:b.disabled}}),
    entry: (function(){var e=q('#s2-entry');return e?{state:e.getAttribute('data-s2-state')||'',
      label:txt('#s2-entry .s2e-t'),title:e.getAttribute('title')||'',
      unread:e.classList.contains('is-unread')}:null})(),
    panelOpen: !!(q('#s2panel')&&!q('#s2panel').classList.contains('hide')),
    goals: (function(){try{
      var G=window.__story2&&window.__story2.goals&&window.__story2.goals();
      if(!G||!window.__baker||!window.__baker.s2)return null;
      var act=window.__baker.s2.act||1;
      return G.list(window.__baker).filter(function(g){return (g.act||1)===act}).map(function(g){
        return {id:g.id,kind:g.kind,need:g.need,progress:g.progress,done:g.done}});
    }catch(e){return null}})(),
    reason: (function(){try{
      var G=window.__story2&&window.__story2.goals&&window.__story2.goals();
      return G?G.progress(window.__baker).reason:'';
    }catch(e){return ''}})(),
    goOff: (function(){var e=q('#s2p-go');return e?e.classList.contains('is-off'):null})(),
    opens: (function(){return (window.__story2&&window.__story2.opens?window.__story2.opens.length:-1)})(),
    billRows: document.querySelectorAll('#s2fx .s2bill tr').length,
    billDelays: [].slice.call(document.querySelectorAll('#s2fx .s2bill tr')).map(function(r){return getComputedStyle(r).animationDelay}),
    billDurs: [].slice.call(document.querySelectorAll('#s2fx .s2bill tr')).map(function(r){return getComputedStyle(r).animationDuration}),
    billStyles: [].slice.call(document.querySelectorAll('#s2fx .s2bill tr')).map(function(r){return r.getAttribute('style')||''}),
    annals: !!q('#s2annals'),
    finalBtn: btns.length?btns[0].textContent:''
  };
})()`;

(async function main() {
  fs.mkdirSync(SHOT, { recursive: true });

  /* 1. 静态服务 */
  let srv = null;
  let up = false;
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
  const PROFILE = path.join(os.tmpdir(), 'baker-s2ui-' + Date.now());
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
  const http404 = [];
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
    } else if (m.method === 'Network.responseReceived') {
      const r = m.params.response || {};
      if (r.status >= 400 && /\/assets\/story2\//.test(r.url || '')) http404.push(r.status + ' ' + r.url);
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
  async function clickText(sel, text) {
    return ev('(function(){var a=[].slice.call(document.querySelectorAll(' + JSON.stringify(sel) + '));for(var i=0;i<a.length;i++){if(a[i].textContent.indexOf(' + JSON.stringify(text) + ')>=0){a[i].click();return 1}}return 0})()');
  }
  /* v19.18：正文点击逐段补完，直到选项全部可用（不再用「跳过」把舞台收掉） */
  async function reveal(max) {
    let s = null;
    for (let i = 0; i < (max || 12); i++) {
      s = await ev(STATE);
      if (s.picks && s.picks.length && s.picks.every(p => !p.dis)) return s;
      await ev("(function(){var b=document.getElementById('s2body');if(b)b.click();return 1})()");
      await sleep(110);
    }
    return s || await ev(STATE);
  }
  /* v19.18：目标门控下由测试代替玩家把本幕目标做完（只走 S2Goals.mark，不碰 s2.goals） */
  async function completeGoals() {
    return ev(`(function(){
      var E=window.__baker,G=window.__story2&&window.__story2.goals&&window.__story2.goals();
      if(!E||!E.s2||!G||!G.list)return {ok:false,why:'no-goals'};
      var defs={};
      ((window.BAKER_STORY2&&window.BAKER_STORY2.acts)||[]).forEach(function(a){
        (a.goals||[]).forEach(function(d){defs[d.id]=d});
      });
      var act=E.s2.act||1,left=0;
      G.list(E).filter(function(g){return (g.act||1)===act&&!g.done}).forEach(function(g){
        left++;
        var d=defs[g.id]||{},need=Math.max(1,g.need||1),miss=Math.max(1,need-(g.progress||0));
        if(g.kind==='tradeLots'||g.kind==='trades'){G.mark(E,'trade',miss);}
        else if(g.kind==='panelOpen'){
          var ps=d.panels||[d.panel||'spot','fx','kline','books','news'];
          for(var i=0;i<miss;i++)G.mark(E,'panel',ps[i%ps.length]);
        }
        else if(g.kind==='readNews'){
          for(var j=0;j<miss;j++)G.mark(E,'news','probe-'+g.id+'-'+j);
        }
        else if(g.kind==='save'){G.mark(E,'save',1);}
        else if(g.kind==='clue'){G.mark(E,'clue',miss);}
        else if(g.kind==='profit'||g.kind==='cash'){
          var base=(E.s2.cash0!=null?E.s2.cash0:E.cash);
          E.cash=base+need;
          try{window.BAKER_STORY2.goalSettle(E,'mark');}catch(e){}
        }
      });
      var p=null;try{p=G.progress(E);}catch(e){}
      return {ok:true,left:left,progress:p,
        goals:G.list(E).filter(function(x){return (x.act||1)===act&&!x.done}).map(function(x){return x.id})};
    })()`);
  }
  async function wipe() {
    try { await ev("(async function(){try{var rs=await navigator.serviceWorker.getRegistrations();for(var i=0;i<rs.length;i++)await rs[i].unregister();var ks=await caches.keys();for(var j=0;j<ks.length;j++)await caches.delete(ks[j])}catch(e){}localStorage.clear();localStorage.setItem('baker.guide17','done');localStorage.setItem('baker.annals',JSON.stringify([{equity:120000,turn:30},{equity:-2400,turn:55}]));return 1})()"); } catch (e) { }
  }
  async function boot(url) {
    await send('Page.navigate', { url });
    for (let i = 0; i < 100; i++) {
      try { const s = await ev(STATE); if (s.ready) return s; } catch (e) { }
      await sleep(150);
    }
    return null;
  }
  /* 轮询页面状态直到 pred 成立（或超时返回最后一份快照）——替代固定 sleep，消除竞态 */
  async function waitState(pred, ms, step) {
    const t0 = Date.now();
    let s = null;
    do {
      try { s = await ev(STATE); } catch (e) { s = null; }
      if (s && pred(s)) return s;
      await sleep(step || 80);
    } while (Date.now() - t0 < (ms || 3000));
    return s;
  }

  /* v19.18：新板块解锁会弹一次性引导卡（t6）。自动化点击本身不受遮罩影响，
     但 Esc 会先关引导卡，故每段开演前先把已排队的引导卡逐张关掉，保证后续断言打在舞台上。 */
  async function dismissTips(max) {
    let n = 0;
    for (let i = 0; i < (max || 8); i++) {
      let has = await ev("!!document.getElementById('s2tip')");
      if (!has && n === 0) { await sleep(700); has = await ev("!!document.getElementById('s2tip')"); }
      if (!has) break;
      await click('.s2tip__go');
      n++;
      await sleep(320);
    }
    return n;
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  const URL = (start, extra) => BASE + 'app.html?mode=complex&seat=solo&imm=1&v=s2ui' + Date.now() +
    '&rt=0&story2=1' + (start ? '&start=' + start : '') + (extra || '');

  /* ══ 阶段 0：开局选择页 ══ */
  await send('Page.navigate', { url: URL('', '&tw=0') });
  await sleep(1200);
  await wipe();
  await send('Page.navigate', { url: URL('', '&tw=0') });
  let s0 = null;
  for (let i = 0; i < 60; i++) { s0 = await ev(STATE); if (s0.ready && s0.host && s0.host.picker) break; await sleep(150); }
  ok('开局选择页出现', !!(s0 && s0.host && s0.host.picker));
  ok('三张开局都在', !!(s0 && s0.picks && s0.picks.length === 3), s0 && s0.picks.map(p => p.t).join(' | '));
  ok('开局页无插画位残留', !!(s0 && s0.art && /s2art--none/.test(s0.art.cls)), s0 && s0.art.cls);

  /* ══ 阶段 A：抵押局 · 完整演出（打字机 + 幕间 + 插画位 + 确认弹窗 + 失败 toast） ══ */
  console.log('\n── A. 完整演出（抵押局，无 tw 参数）');
  await ev("localStorage.removeItem('baker.story2');1");
  let sA = await boot(URL('mortgage'));
  ok('剧情页启动', !!sA && sA.ready);
  const arts = new Set(), actsSeen = new Set();

  /* A1 幕间：起始必放第一幕；不点击，量它 2.6s 自动收场 */
  let sawInter = false, interLines = 0, interFoot = '', interBg = false, interT0 = 0;
  for (let i = 0; i < 60; i++) {
    const s = await ev(STATE);
    if (s.interEl) { sawInter = true; interLines = s.interLines; interFoot = s.interFoot; interBg = s.interBg; interT0 = Date.now(); break; }
    await sleep(100);
  }
  ok('开局幕间卡出现', sawInter);
  ok('幕间三行独白', interLines === 3, 'lines=' + interLines);
  ok('幕间脚注是第一幕', /第一幕/.test(interFoot), interFoot);
  ok('幕间背景 CG 层存在', interBg);
  await shot('01-interlude');
  const interGone = await waitState(s => !s.interEl && !(s.host && s.host.inter), 4200, 80);
  const interDur = interT0 ? Date.now() - interT0 : 0;
  ok('幕间自动收场 ≈2.6s', interDur >= 2200 && interDur <= 3300, interDur + 'ms');
  ok('幕间收场后离开幕间态', !!(interGone && !interGone.interEl), interGone && JSON.stringify(interGone.host));

  /* A2 场景：插画位 / 头部 / 进度 / 打字机 */
  let sc = await waitState(s => s.host && s.host.mode === 'scene' && !s.host.hidden, 3000, 80);
  ok('场景开始播放', !!(sc && sc.host && sc.host.mode === 'scene' && !sc.host.hidden));
  ok('插画位有 data-art', !!(sc.art && sc.art.art), sc.art && sc.art.art);
  ok('插画位槽位=场景 id', !!(sc.art && /^a[1-5]-\d\d$/.test(sc.art.slot)), sc.art && sc.art.slot);
  ok('插画位幕色 class 生效', !!(sc.art && /s2art--(crane|rail|static|twin|vault|grid)/.test(sc.art.cls)), sc.art && sc.art.cls);
  ok('插画位标注含「本场」', /本场/.test(sc.art.cap), sc.art.cap);
  ok('插画位标注 = 本场 · 主题', /^本场 · \S+/.test(sc.art.cap), sc.art.cap);
  ok('插画位无空框（非 none）', !/s2art--none/.test(sc.art.cls));
  ok('幕名+第 N 幕/共 5 幕', /第 1 幕 \/ 共 5 幕/.test(sc.actn) && /第一幕/.test(sc.act), sc.act + ' | ' + sc.actn);
  ok('本幕进度 x / y', /本幕 \d+ \/ \d+/.test(sc.prog), sc.prog);
  ok('头部有 D 回合', /^D\d\d · 第 1 幕$/.test(sc.meta), sc.meta);

  /* 打字机：16ms/字 → 200ms 窗口内按增量算速度 */
  const t1 = await ev(STATE);
  ok('打字机进行中', /s2body--typing/.test(t1.bodyCls), t1.bodyCls);
  await sleep(200);
  const t2 = await ev(STATE);
  ok('文字逐字增长', t2.bodyText.length > t1.bodyText.length, t1.bodyText.length + ' → ' + t2.bodyText.length);
  const perChar = t2.bodyText.length > t1.bodyText.length ? 200 / (t2.bodyText.length - t1.bodyText.length) : 0;
  ok('打字机速度 ≈16ms/字', perChar >= 12 && perChar <= 21, perChar.toFixed(1) + 'ms/字 (' + t1.bodyText.length + '→' + t2.bodyText.length + ')');
  await shot('02-scene-typing');
  /* 真图层：等 hasimg=1（Image.onload），检查 is-on 层 background-image 指向 webp */
  sc = await waitState(s => s.art && s.art.hasimg === '1', 2500, 60);
  ok('真 CG 图层已加载（data-hasimg=1）', !!(sc.art && sc.art.hasimg === '1'), sc.art && sc.art.hasimg);
  ok('is-on 图层唯一', !!(sc.art && sc.art.imgOn === 1), sc.art && sc.art.imgOn);
  ok('图层 background-image 指向 act*-*.webp', !!(sc.art && /act[1-5]-(open|turn|close)\.webp/.test(sc.art.bg || '')), sc.art && sc.art.bg);
  const res = await ev(`(function(){return performance.getEntriesByType('resource').filter(function(e){return e.name.indexOf('/assets/story2/cg/')>=0}).map(function(e){return {n:e.name.split('/').pop(),s:e.responseStatus||0,t:e.initiatorType}})})()`);
  ok('真实 CG 资源已请求（performance）', res.length >= 1, res.map(r => r.n + '(' + r.s + ')').slice(0, 6).join(','));
  ok('CG 响应无 404', res.every(r => r.s < 400) && http404.length === 0, http404.slice(0, 2).join(' | ') || ('entries=' + res.length));

  /* 点正文：先补完本段（轮询到 typing 结束，不靠固定 sleep） */
  await ev("(function(){var b=document.getElementById('s2body');b.click()})()");
  const t3 = await waitState(s => !/s2body--typing/.test(s.bodyCls) && s.bodyText.length > t2.bodyText.length, 2500, 80);
  ok('点正文先补完本段', !!t3 && t3.bodyText.length > t2.bodyText.length && !/s2body--typing/.test(t3.bodyCls), t3 && (t3.bodyCls + ' ' + t3.bodyText.length));
  /* 再点：进下一段（或在最后一段时直接放按钮）——轮询到文本稳定 */
  const para3 = t3.paraCount;
  await ev("(function(){var b=document.getElementById('s2body');b.click()})()");
  let t4 = null;
  for (let i = 0; i < 25; i++) {
    t4 = await ev(STATE);
    if (t4.bodyText.length >= t3.bodyText.length && !/s2body--typing/.test(t4.bodyCls)) break;
    await sleep(80);
  }
  ok('再点进下一段/收束', t4.bodyText.length >= t3.bodyText.length, t4.bodyCls + ' paras=' + t4.paraCount + ' (was ' + para3 + ')');
  const t5 = await reveal();
  ok('正文点完选项可用', t5.picks.length >= 2 && t5.picks.every(p => !p.dis), 'n=' + t5.picks.length);
  /* t6 引导卡：先清空开场排队的 4 张（ops/spot/kline/log），否则下面的 Esc 会先关引导卡 */
  const tipN = await dismissTips(6);
  ok('开场引导卡成队出现且可逐张关闭', tipN >= 1, 'closed=' + tipN);
  /* 收起按钮：v19.18 起只关 DOM、保留当前场景；入口重开必须回到同一节点 */
  const beforeCollapse = t5.title;
  await click('#s2skip');
  const col = await waitState(s => s.host && s.host.hidden, 2000, 60);
  ok('「收起」关闭舞台', !!(col && col.host && col.host.hidden));
  ok('收起后入口显示未读角标', !!(col && col.entry && col.entry.unread), col && JSON.stringify(col.entry));
  await click('#s2-entry');
  const re = await waitState(s => s.host && !s.host.hidden && s.title === beforeCollapse, 2000, 60);
  ok('入口重开回到同一节点', !!(re && re.title === beforeCollapse), (re && re.title) + ' vs ' + beforeCollapse);
  ok('重开后入口=收起', !!(re && re.entry && re.entry.label === '收起'), re && JSON.stringify(re.entry));
  arts.add(t5.art.art); actsSeen.add(t5.art.act);

  /* A2b 入口 / Esc 一致性：Esc 收起后重开仍在同一节点 */
  await ev("(function(){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return 1})()");
  const escCol = await waitState(s => s.host && s.host.hidden, 1500, 50);
  ok('Esc 收起舞台', !!(escCol && escCol.host && escCol.host.hidden));
  await click('#s2-entry');
  const escRe = await waitState(s => s.host && !s.host.hidden && s.title === beforeCollapse, 2000, 60);
  ok('Esc 收起后重开在同一节点', !!(escRe && escRe.title === beforeCollapse), escRe && escRe.title);

  /* A3 确认弹窗：找一场带 intel/tipoff/borrow 的戏，强制 show */
  const askInfo = await ev(`(function(){
    var D=window.BAKER_STORY2||{}, list=D.scenes||[];
    for(var i=0;i<list.length;i++){
      var cs=list[i].choices||[];
      for(var j=0;j<cs.length;j++){
        var ops=cs[j].do||cs[j].ops||[]; if(!Array.isArray(ops))ops=[ops];
        for(var k=0;k<ops.length;k++){
          var o=ops[k]||{};
          if(o.op==='intel'||o.op==='tipoff'||o.op==='borrow'){
            return {scene:list[i].id, idx:j, op:o.op, t:cs[j].t, ops:ops};
          }
        }
      }
    }
    return null;
  })()`);
  ok('数据里存在需要确认的动作', !!askInfo, askInfo && (askInfo.op + ' @' + askInfo.scene + '#' + askInfo.idx));
  if (askInfo) {
    await ev(`(function(){var sc=window.BAKER_STORY2.scenes.filter(function(x){return x.id==='${askInfo.scene}'})[0];window.__story2.show(sc);return 1})()`);
    await sleep(250);
    await reveal();
    await sleep(120);
    await ev(`(function(){var b=document.querySelector('[data-s2c="${askInfo.idx}"]');if(b)b.click();return 1})()`);
    await sleep(200);
    const askState = await ev(STATE);
    ok('确认弹窗弹出', askState.ask === true);
    ok('确认弹窗三行摘要', askState.askRows === 3, 'rows=' + askState.askRows);
    ok('确认弹窗带标题', !!askState.askTitle, askState.askTitle);
    ok('确认弹窗入场 180ms', askState.askAnim === '0.18s', askState.askAnim);
    await shot('03-confirm');
    const seenBefore = askState.seen;
    await click('[data-s2no]');
    await sleep(200);
    const afterNo = await ev(STATE);
    ok('「再想想」关掉弹窗', afterNo.ask === false);
    ok('「再想想」不消耗选择', afterNo.seen === seenBefore, seenBefore + ' → ' + afterNo.seen);
    ok('「再想想」后场景仍在', afterNo.host && afterNo.host.mode === 'scene');
  }

  /* A4 失败红 toast：清空现金，逼保证金不足；量 toast 2.4s 自动移除 */
  await ev("window.__baker.cash=0;1");
  const whyProbe = await ev("(function(){var r=window.BakerStory2.op(window.__baker,{op:'trade',code:'TSE.GLD',dir:1,lots:5});return r&&r.why})()");
  ok('引擎 why 透传（op 级）', whyProbe === '保证金不足', String(whyProbe));
  const failScene = await ev(`(function(){
    var D=window.BAKER_STORY2||{}, list=D.scenes||[];
    for(var i=0;i<list.length;i++){
      var cs=list[i].choices||[];
      for(var j=0;j<cs.length;j++){
        var ops=cs[j].do||cs[j].ops||[]; if(!Array.isArray(ops))ops=[ops];
        if(ops.some(function(o){return o&&o.op==='trade'})) return {id:list[i].id, idx:j};
      }
    }
    return null;
  })()`);
  ok('数据里存在下单选择', !!failScene);
  if (failScene) {
    await ev(`(function(){var sc=window.BAKER_STORY2.scenes.filter(function(x){return x.id==='${failScene.id}'})[0];window.__story2.show(sc);return 1})()`);
    await sleep(200);
    await reveal();
    await sleep(120);
    await ev(`(function(){var b=document.querySelector('[data-s2c="${failScene.idx}"]');if(b)b.click();return 1})()`);
    let fs2 = null, toastAt = 0;
    for (let i = 0; i < 30; i++) {
      fs2 = await ev(STATE);
      if (fs2.toast && /没办成 · 保证金不足/.test(fs2.toast)) { toastAt = Date.now(); break; }
      await sleep(50);
    }
    ok('失败后挂起等继续', !!fs2 && fs2.host && fs2.host.fail === true);
    ok('红色 toast 文案', /没办成 · 保证金不足/.test(fs2.toast || ''), fs2.toast);
    ok('失败标记常驻在选项下', /没办成 · 保证金不足/.test(fs2.cwhy || ''), fs2.cwhy);
    await shot('04-fail-toast');
    const toastGone = await waitState(s => !s.toastEl, 4000, 50);
    const toastDur = toastAt ? Date.now() - toastAt : 0;
    ok('失败 toast 停留 ≈2.4s', toastDur >= 2200 && toastDur <= 2750, toastDur + 'ms');
    ok('失败 toast 自动移除', !!(toastGone && !toastGone.toastEl));
    await click('#s2skip');
    await sleep(400);
    const afterFail = await ev(STATE);
    ok('继续后退出失败态', !(afterFail.host && afterFail.host.fail));
  }

  /* A5 切幕：强制切到第 5 幕场景，data-art 必须变化且新图淡入完成（交叉淡入后只剩一层 is-on） */
  const beforeArt = (await ev(STATE)).art.art;
  await ev("(function(){var sc=window.BAKER_STORY2.scenes.filter(function(x){return x.id==='a5-01'})[0];window.__story2.show(sc);return 1})()");
  /* 注意：data-hasimg 在新图解码完成前仍保留上一张的 1，因此要等到 is-on 层的 url 真的换成 act5-open */
  const swState = await waitState(s => s.art && s.art.art === 'act5-open' && /act5-open\.webp/.test(s.art.bg || ''), 3000, 60);
  ok('切幕 data-art 发生变化', !!(swState && swState.art && swState.art.art !== beforeArt), (beforeArt || '?') + ' → ' + (swState && swState.art && swState.art.art));
  ok('切幕后 data-hasimg=1', !!(swState && swState.art && swState.art.hasimg === '1'), swState && swState.art && swState.art.hasimg);
  await sleep(700);
  const swDone = await ev(STATE);
  ok('切慕交叉淡入后 is-on 图层唯一且指向 act5 webp', !!(swDone && swDone.art && swDone.art.imgOn === 1 && /act5-open\.webp/.test(swDone.art.bg || '')), swDone && swDone.art && ('on=' + swDone.art.imgOn + ' ' + swDone.art.bg));
  await shot('05b-scene-act5-switch');

  /* ══ 阶段 B：三张开局各 90 回合（目标门控推进） ══ */
  const starts = ['mortgage', 'loan', 'courier'];
  const runInfo = {};
  let shotAct3 = false, shotAct5 = false;
  for (let ri = 0; ri < starts.length; ri++) {
    const id = starts[ri];
    console.log('\n── B' + (ri + 1) + '. ' + id + ' · 90 回合');
    await wipe();
    await send('Page.navigate', { url: URL(id, '&tw=0') });
    let s = null;
    for (let i = 0; i < 100; i++) { s = await ev(STATE); if (s.ready && s.start === id) break; await sleep(120); }
    ok(id + ' 开局正确落档', !!s && s.start === id && s.turn === 1, s && (s.start + ' D' + s.turn + ' ¥' + s.cash));

    const t0 = Date.now();
    let picks = 0, inters = 0, asks = 0, confirms = 0, failsSeen = 0, stuck = 0;
    const runArts = new Set(), runActs = new Set();
    let lastTitle = '', lastArt = '', artSwitches = 0, artBad = 0, interBgSeen = false;
    let finaleState = null, sceneChecks = 0, sceneBad = 0, progBad = 0, titleCount = 0;
    const seenTitles = new Set();
    const trace = [];

    while (Date.now() - t0 < 260000) {
      let st;
      try { st = await ev(STATE); } catch (e) { await sleep(200); continue; }
      if (!st.ready) { await sleep(150); continue; }
      if (trace.length < 6000) trace.push({ d: Date.now() - t0, tt: st.title.slice(0, 12), md: st.host && st.host.mode, f: !!(st.host && st.host.fail), i: !!(st.host && st.host.inter), a: st.ask, tn: st.turn, se: st.seen, sk: st.skip });

      if (st.host && st.host.picker) { stuck = 0; await ev("(function(){var b=document.querySelector('#s2choices [data-s2c]');if(b)b.click()})()"); await sleep(300); continue; }
      if (st.host && st.host.final) { finaleState = st; break; }

      if (st.interEl || (st.host && st.host.inter)) { stuck = 0; inters++; if (st.interBg) interBgSeen = true; await click('#s2inter'); await sleep(120); continue; }
      if (st.ask) { stuck = 0; asks++; confirms++; await click('[data-s2yes]'); await sleep(250); continue; }
      if (st.host && st.host.fail) {
        stuck = 0;
        failsSeen++;
        if (!failsSeen || failsSeen === 1) ok(id + ' 失败有 why', !!(st.cwhy || st.toast), (st.cwhy || st.toast || '').slice(0, 30));
        await click('#s2skip'); await sleep(250); continue;
      }

      const inScene = st.host && st.host.mode === 'scene' && !st.host.hidden;
      if (inScene) {
        stuck = 0;
        if (st.title !== lastTitle) {
          lastTitle = st.title; titleCount++; seenTitles.add(st.title);
          if (st.art && st.art.art) {
            /* 真图层必须加载完成（data-hasimg=1）；本地图 <100ms，最多等 800ms */
            if (st.art.hasimg !== '1') {
              const w = await waitState(x => x.art && x.art.hasimg === '1', 800, 60);
              if (w && w.art && w.art.hasimg === '1') st.art = w.art;
            }
            if (st.art.hasimg !== '1') artBad++;
            if (lastArt && st.art.art !== lastArt) artSwitches++;
            lastArt = st.art.art;
            runArts.add(st.art.art); runActs.add(st.art.act); arts.add(st.art.art); actsSeen.add(st.art.act);
            sceneChecks++;
            if (!/s2art--(crane|rail|static|twin|vault|grid)/.test(st.art.cls) || /s2art--none/.test(st.art.cls) || !/^act[1-5]-(open|turn|close)$/.test(st.art.art)) {
              sceneBad++; if (sceneBad <= 2) console.log('    ! 插画位异常: ' + st.title + ' ' + st.art.cls + ' ' + st.art.art);
            }
            if (!/本幕 \d+ \/ \d+/.test(st.prog) || !/第 \d 幕 \/ 共 5 幕/.test(st.actn)) {
              progBad++; if (progBad <= 2) console.log('    ! 进度异常: ' + st.prog + ' | ' + st.actn);
            }
            if (!shotAct3 && /^act3-/.test(st.art.art)) { await shot('10-scene-act3'); shotAct3 = true; }
            if (!shotAct5 && /^act5-/.test(st.art.art)) { await shot('11-scene-act5'); shotAct5 = true; }
          } else { sceneBad++; }
        }
        const usable = st.picks.filter(p => !p.dis);
        /* 选项还在置灰 = 正文没走完（tw=0 时只是一瞬）或正在换场，等它，别点「跳过」把舞台关掉 */
        if (!usable.length) { await sleep(100); continue; }
        const pick = usable[(picks * 7 + ri * 3) % usable.length];
        await ev(`(function(){var b=document.querySelector('[data-s2c="${pick.i}"]');if(b)b.click()})()`);
        picks++;
        await sleep(140);
        continue;
      }

      /* 无场景：v19.18 目标门控 —— 玩家通过顶栏入口/目标面板继续；
       * 测试代替玩家完成本幕目标（S2Goals.mark），再点「继续剧情」推 1 回合到下一节点。 */
      if (st.panelOpen) {
        stuck = 0;
        if (st.reason === 'end') { await click('#s2p-go'); await sleep(500); continue; }
        if (st.goOff) {
          const cg = await completeGoals();
          if (!cg || !cg.ok) console.log('    ! 目标完成失败: ' + JSON.stringify(cg));
          await sleep(160);
          const st2 = await ev(STATE);
          if (st2.goOff) {
            stuck++;
            if (stuck > 6) { console.log('    ! 目标门控卡死: ' + JSON.stringify({ reason: st2.reason, goals: st2.goals, entry: st2.entry })); break; }
            await sleep(200);
            continue;
          }
          await click('#s2p-go');
          await sleep(260);
          continue;
        }
        await click('#s2p-go');
        await sleep(260);
        continue;
      }
      if (st.entry && st.entry.state === 'ready' && st.reason === 'end') {
        await click('#s2-entry');
        await sleep(500);
        continue;
      }
      if (st.entry && st.entry.state !== 'open') {
        /* 同一节点的连播排队 380ms；先给它机会，不替产品按推进 */
        const nx = await waitState(x => x.host && x.host.mode === 'scene' && !x.host.hidden, 520, 60);
        if (nx && nx.host && !nx.host.hidden) continue;
        await click('#s2-entry');
        await sleep(180);
        continue;
      }
      stuck++;
      if (stuck > 40) {
        console.log('    ! 无场景空转: ' + JSON.stringify({ title: st.title, reason: st.reason, entry: st.entry, goals: st.goals }));
        break;
      }
      await sleep(150);
    }

    const end = await ev(STATE);
    const opens = await ev("(function(){return (window.__story2&&window.__story2.opens)||[]})()");
    const autos = opens.filter(o => o.auto);
    let autoGapOk = true;
    for (let i = 1; i < autos.length; i++) if (autos[i].turn - autos[i - 1].turn < 6) autoGapOk = false;
    ok(id + ' 自动展开 ≤2 次（同幕）', autos.length <= 2, 'autos=' + autos.length + ' turns=' + autos.map(o => o.turn).join(','));
    ok(id + ' 相邻自动展开 ≥6 回合', autoGapOk, autos.map(o => o.turn).join(','));
    ok(id + ' 顶栏入口常驻', !!(end.entry && end.entry.label), end.entry && JSON.stringify(end.entry));
    const info = { id, picks, inters, asks, confirms, failsSeen, titles: titleCount, arts: runArts.size, acts: [...runActs].sort(), sceneChecks, sceneBad, progBad, artSwitches, artBad, autos: autos.length, end };
    runInfo[id] = info;

    ok(id + ' 跑到结局', !!(end.ended && end.host && end.host.final), 'ended=' + end.ended + ' D' + end.turn + ' 抉择=' + end.hist);
    ok(id + ' 跑到第 90 回合', end.turn >= 90, 'turn=' + end.turn);
    ok(id + ' 结局 id 合法', /^[A-F]$/.test(end.endId || ''), end.endId);
    ok(id + ' 结局标题 = id · 名', new RegExp('^' + (end.endId || 'X') + ' · ').test(end.title), end.title);
    ok(id + ' 结局面板 7 行账单', end.billRows === 7, 'rows=' + end.billRows);
    ok(id + ' 结局有历史最佳/最差/本局', end.annals === true);
    ok(id + ' 结局按钮是「合上账本」', /合上账本/.test(end.finalBtn || ''), end.finalBtn);
    ok(id + ' 插画位每场都渲染', sceneBad === 0, 'checks=' + sceneChecks + ' bad=' + sceneBad);
    ok(id + ' 本幕进度每场都在', progBad === 0, 'bad=' + progBad);
    ok(id + ' 幕间过场出现', inters >= 4, 'inters=' + inters);
    ok(id + ' 幕间带背景 CG', interBgSeen);
    ok(id + ' 场景覆盖', titleCount >= 20, 'titles=' + titleCount + ' seen=' + end.seen);
    ok(id + ' 至少 8 张不同 CG', runArts.size >= 8, 'arts=' + runArts.size);
    ok(id + ' 切幕均带真图', artBad === 0 && artSwitches >= 2, 'switches=' + artSwitches + ' bad=' + artBad);
    ok(id + ' 结局无残留 toast', !end.toastEl, end.toastEl ? 'toast still present' : 'clean');
    ok(id + ' 结局沉浸背景 is-on', /is-on/.test(end.finalBg || ''), end.finalBg);
    ok(id + ' 结局背景指向 close CG', /act[1-5]-close\.webp/.test(end.finalBgUrl || ''), end.finalBgUrl);
    if (ri === 0) {
      const delays = (end.billDelays || []).map(d => parseFloat(d) || 0);
      const expect = delays.map((d, i) => i * 0.08);
      const staggerOk = delays.length === 7 && delays.every((d, i) => Math.abs(d - expect[i]) < 0.001);
      ok('结局账单逐行 stagger 80ms', staggerOk,
        'delays=[' + (end.billDelays || []).join(',') + '] durs=[' + (end.billDurs || []).join(',') + '] styles=[' + (end.billStyles || []).join('|') + ']');
    }
    await shot('05-finale-' + id);
    if (ri === 0) {
      await ev("(function(){var b=document.querySelector('#s2choices [data-s2c]');if(b)b.click()})()");
      await sleep(400);
      const closed = await ev(STATE);
      ok(id + ' 合上账本后关闭舞台', parsedClose(closed));
      console.log('    · 存档 ' + JSON.stringify({ turn: end.turn, cash: end.cash, debt: end.debt, act: end.s2act, seen: end.seen, hist: end.hist }));
    }
  }

  /* ══ 阶段 C：自由模式隔离（无 story2 参数） ══ */
  console.log('\n── C. 自由模式隔离');
  await wipe();
  await send('Page.navigate', { url: BASE + 'app.html?mode=complex&seat=solo&imm=1&v=19&rt=0&tw=0' });
  let free = null;
  for (let i = 0; i < 100; i++) {
    free = await ev(`(function(){return {ready:!!window.__baker,host:!!document.getElementById('s2host'),art:!!document.getElementById('s2art'),s2:typeof window.__story2,save:!!window.BakerSave,title:document.title}})()`);
    if (free.ready) break;
    await sleep(150);
  }
  ok('自由模式启动', !!(free && free.ready));
  ok('自由模式无 #s2host 挂载', !!(free && free.host === false));
  ok('自由模式无 #s2art 挂载', !!(free && free.art === false));
  ok('自由模式未挂载 window.__story2', !!(free && free.s2 === 'undefined'), free && free.s2);
  const freeRes = await ev(`(function(){return performance.getEntriesByType('resource').filter(function(e){return e.name.indexOf('/assets/story2/')>=0}).map(function(e){return e.name})})()`);
  ok('自由模式页面无 /assets/story2/ 请求', freeRes.length === 0, freeRes.slice(0, 3).join(',') || 'clean');
  await ev("(function(){if(window.__autosave)window.__autosave(true);return 1})()");
  await sleep(700);
  const fk = await ev("(function(){var a=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf('baker.')===0)a.push(k)}return a})()");
  ok('自由模式存档键 = baker.v19.complex.solo.imm.auto', fk.indexOf('baker.v19.complex.solo.imm.auto') >= 0, fk.join(','));
  /* baker.story2 若存在，来自离开剧情页时 pagehide 的正常自动存档（ui.js 的 BakerSave.write('auto')），
   * 不是自由模式写的；自由模式的隔离看 BakerSave.STORY2 / NS 与自由存档内容本身。 */
  const freeNs = await ev("(function(){var S=window.BakerSave;return {story2:S?S.STORY2:null,ns:S?S.NS:''}})()");
  ok('自由模式 BakerSave.STORY2=false 且 NS=v19.complex.solo.imm', !!(freeNs && freeNs.story2 === false && freeNs.ns === 'v19.complex.solo.imm'), JSON.stringify(freeNs));
  const freeSave = await ev("(function(){try{return JSON.parse(localStorage.getItem('baker.v19.complex.solo.imm.auto')||'null')}catch(e){return null}})()");
  ok('自由模式存档是自由局（turn>0 且无 s2 剧情段）', !!(freeSave && freeSave.turn > 0 && !freeSave.s2), freeSave && JSON.stringify({ turn: freeSave.turn, hasS2: !!freeSave.s2 }));
  await shot('12-free-mode');

  /* ══ 汇总 ══ */
  console.log('\n── D. 汇总');
  ok('三种子都有截图外的数据', Object.keys(runInfo).length === 3);
  ok('CG 名覆盖 15 张中的多数', arts.size >= 10, 'distinct=' + arts.size + ' → ' + [...arts].sort().join(','));
  ok('五幕都出现过', [...actsSeen].length >= 5, 'acts=' + [...actsSeen].sort().join(','));
  const bad = Object.values(runInfo).reduce((a, b) => a + b.sceneBad + b.progBad, 0);
  ok('全流程插画/进度无异常', bad === 0, 'bad=' + bad);
  ok('三开局切幕都有真图', Object.values(runInfo).every(r => r.artBad === 0), JSON.stringify(Object.values(runInfo).map(r => r.artBad)));
  const stored = await ev(`(function(){
    try{
      var out=[];
      for(var i=0;i<localStorage.length;i++){
        var k=localStorage.key(i);
        if(k.indexOf('baker.')!==0) continue;
        var raw=localStorage.getItem(k)||'';
        if(raw.indexOf('"s2"')<0) continue;
        var d=JSON.parse(raw);
        out.push({k:k,turn:d.turn,start:(d.s2||{}).start,ended:(d.s2||{}).ended,seen:Object.keys((d.s2||{}).seen||{}).length});
      }
      return out;
    }catch(e){return []}
  })()`);
  ok('存档里带剧情状态 s2', !!(stored && stored.length && stored[0].turn > 0), JSON.stringify(stored && stored[0]));

  const errs = errors.filter(e => !/favicon|NotAllowedError|service worker|Games|manifest/i.test(e));
  ok('无 JS 运行时错误', errs.length === 0, errs.slice(0, 3).join(' | '));

  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK') + ' (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')');
  try { ws.close(); } catch (e) { }
  proc.kill();
  if (srv) srv.kill();
  process.exit(fail ? 1 : 0);

  function parsedClose(st) {
    return !!(st.host && st.host.hidden === true);
  }
})().catch((e) => { console.log('x 崩溃: ' + e.message); process.exit(1); });
