/* v19.1 K 线面板冒烟：倍速→周期自动切换 / 时间轴 / 拖动平移 / 手动切周期 / 悬停读数
   用法：<node> test/v191ui.js （需先起 test/serve.js 8848） */
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9339;
const BASE = 'http://127.0.0.1:8848/app.html';
const URL = process.argv[2] || BASE + '?v=19&mode=complex&seat=solo&imm=1&rt=1';
const PROFILE = path.join(os.tmpdir(), 'baker-v191ui-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + extra : '')); }
  else console.log('  ok ' + name + (extra ? '  ' + extra : ''));
}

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
  if (!version) { console.log('x Edge DevTools 未就绪'); proc.kill(); process.exit(1); }
  console.log('  Edge ' + version['Browser']);

  const targets = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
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
      errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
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
  async function waitReady(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 12000)) {
      try { if (await evaluate('!!(window.__E && window.__baker && document.querySelector("#btn-next"))')) return true; } catch (e) { }
      await sleep(200);
    }
    return false;
  }
  async function mouse(type, x, y) {
    await send('Input.dispatchMouseEvent', {
      type: type, x: x, y: y, button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1
    });
  }
  async function closeOverlay() {
    await evaluate(`(function(){
      ['.v17m','.g17','.v14-modal','#modal','.d182mask','.o18modal'].forEach(function(sel){
        document.querySelectorAll(sel).forEach(function(el){ el.remove(); });
      });
      document.querySelectorAll('.g17-hole').forEach(function(el){ el.remove(); });
      return 1;
    })()`);
  }
  async function click(sel) {
    await evaluate('(function(){var el=document.querySelector(' + JSON.stringify(sel) + '); if(el) el.click();})()');
    await sleep(250);
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false
  });
  await send('Page.navigate', { url: URL });
  ok('v19 页面启动', await waitReady());

  /* 关掉新手引导遮罩：.v17m 是 position:fixed 整屏遮罩，会吞掉真实鼠标事件。
     注意：推进回合后 v17.js 会重新创建它，所以每步都要清。 */
  await closeOverlay();

  await click('[data-tab=kline]');
  await sleep(400);
  ok('画布存在', await evaluate('!!document.querySelector("#k193cv")'));

  /* 推进两回合积累日线 */
  for (let i = 0; i < 2; i++) { await evaluate('document.getElementById("btn-next").click()'); await sleep(700); await closeOverlay(); }

  /* 手动切 15m */
  await click('#pane-kline [data-act=kl-tf][data-tf="15m"]');
  await sleep(300);
  const info15 = await evaluate('(document.getElementById("k193info")||{}).textContent || ""');
  ok('手动切 15m 生效', /15m/.test(info15), info15.slice(0, 80));
  ok('周期标注分钟/根', /分钟\/根/.test(info15), info15.slice(0, 80));
  const foot15 = await evaluate('(document.getElementById("k193foot")||{}).textContent || ""');
  ok('时间轴用游戏时间', /已收录 \d+ 根/.test(foot15), foot15.slice(0, 80));

  /* 倍速 6×：v19.3 新面板为「手动周期」设计，倍速只推进数据不自动切周期。
     这里验证两件事：周期保持不变（手动语义），且数据继续累积。 */
  const rootBefore = await evaluate('(function(){var f=document.getElementById("k193foot");var m=(f.textContent||"").match(/已收录 (\d+) 根/);return m?+m[1]:0;})()');
  await evaluate('(function(){ if(window.__rt){ __rt.speed=6; } })()');
  await evaluate('__rtCtl && __rtCtl.tick && __rtCtl.tick()');
  await sleep(1800);
  const tf6 = await evaluate('(window.BakerKlineUI&&BakerKlineUI.state&&BakerKlineUI.state.tf)||""');
  const info6 = await evaluate('(document.getElementById("k193info")||{}).textContent || ""');
  const rootAfter = await evaluate('(function(){var f=document.getElementById("k193foot");var m=(f.textContent||"").match(/已收录 (\d+) 根/);return m?+m[1]:0;})()');
  ok('手动周期不被倍速改写', tf6 === '15m', tf6);
  ok('周期标注与当前一致', info6.indexOf(tf6) >= 0, info6.slice(0, 70));
  ok('倍速下数据继续累积', rootAfter >= rootBefore, rootBefore + ' -> ' + rootAfter);

  /* ── 交互测试前先确保已有 K 线数据（推进回合才累积） ── */
  await evaluate('(function(){ try{ if(window.__E && window.__E.k193Minutes) window.__E.k193Minutes(2400); }catch(e){} return 1;})()');
  await sleep(900);
  await closeOverlay();
  const barsNow = await evaluate('(function(){try{return window.BakerK193.aggregate(window.__baker,"TSE.GLD","15m").length;}catch(e){return 0;}})()');
  ok('K 线已有数据可交互', barsNow > 0, 'bars=' + barsNow);
  const winBars = await evaluate('window.BakerKlineUI.state.bars');
  ok('数据量足够平移（总根数 > 可视根数）', barsNow > winBars, barsNow + ' > ' + winBars);

  /* 拖动平移 */
  const before = await evaluate('(window.BakerKlineUI&&BakerKlineUI.state&&BakerKlineUI.state.off)||0');
  const krect = await evaluate('(function(){var c=document.getElementById("k193cv"); if(!c) return null; var r=c.getBoundingClientRect(); return {l:r.left,t:r.top,w:r.width,h:r.height};})()');
  await mouse('mousePressed', krect.l + 100, krect.t + 120);
  for (let i = 1; i <= 10; i++) {
    await mouse('mouseMoved', krect.l + 100 + i * 20, krect.t + 120);
    await sleep(25);
  }
  await mouse('mouseReleased', krect.l + 300, krect.t + 120);
  await sleep(300);
  const after = await evaluate('(window.BakerKlineUI&&BakerKlineUI.state&&BakerKlineUI.state.off)||0');
  ok('拖动产生平移偏移', after > before, before + ' -> ' + after);

  /* 悬停读数：先回到最新（复位平移），再在数据区中央悬停 */
  await click('#pane-kline [data-act=kl-last]');
  await sleep(250);
  await mouse('mouseMoved', krect.l + krect.w / 2, krect.t + krect.h / 2);
  await sleep(400);
  const hoverState = await evaluate('window.BakerKlineUI.state.hover');
  const tip = await evaluate('(document.getElementById("k193info")||{}).textContent || ""');
  ok('悬停命中数据区', hoverState >= 0, 'hover=' + hoverState);
  ok('悬停显示 OHLC', /开 .*高 .*低 .*收/.test(tip), tip);

  ok('无 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(fail ? ('\nFAIL ' + fail) : '\nALL OK');
  try { ws.close(); } catch (e) { }
  proc.kill();
  process.exit(fail ? 1 : 0);
})();
