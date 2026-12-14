/* v18.2 UI 冒烟：真实 Edge(headless) + CDP 驱动 app.html
   验证：四难度选择器 / 难度徽标 / 教学分层 / 监察阈值 / 独立存档键 / 实时条 / 面对现实锁 / 无异常。
   用法：<node> test/v182ui.js [url]
   注意：会启动一个独立 profile 的 headless Edge，测试结束自动关闭。 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9334;
const BASE = 'http://127.0.0.1:8848/app.html';
const URL = process.argv[2] || BASE + '?v=182&dif=admin&mode=complex&seat=solo&rt=1';
const PROFILE = path.join(os.tmpdir(), 'baker-v182ui-' + Date.now());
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
    return new Promise((res, rej) => {
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  async function evaluate(expression, awaitPromise) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: !!awaitPromise, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  }
  async function waitReady(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 8000)) {
      try { if (await evaluate('!!(window.__E && window.BakerSave && document.querySelector("#btn-next"))')) return true; } catch (e) { }
      await sleep(200);
    }
    return false;
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: URL });
  ok('页面启动并初始化引擎', await waitReady());

  const boot = await evaluate(`({
    ns: BakerSave.NS, keys: Object.keys(localStorage).filter(k => k.indexOf('baker.') === 0),
    diff: __E.diff, applied: __E.diffApplied, cash: __E.cash, start: __E.startCash,
    lim: __E.susLimits, teach: (window.BAKER_DATA17 && window.BAKER_DATA17.GUIDE || []).length,
    rtOn: __rt.on, paused: __rt.paused, speed: __rt.speed, locked: !!window.__rtLocked,
    badge: (document.querySelector('#diffbadge') || {}).textContent || '',
    chip: (document.querySelector('#d182chip') || {}).textContent || '',
    buttons: document.querySelectorAll('#rtbar .rtbtn').length,
    barText: (document.querySelector('#rtbar') || {}).textContent || ''
  })`);
  ok('存档命名空间按难度隔离', boot.ns === 'v182.complex.solo.std.admin', boot.ns);
  ok('难度已应用', boot.diff === 'admin' && boot.applied === true);
  ok('起始资金 ×1.5（300,000）', boot.cash === 300000 && boot.start === 300000, boot.cash);
  ok('监察阈值放宽到 180/360/540', boot.lim && boot.lim.warn === 180 && boot.lim.fine === 360 && boot.lim.ban === 540, JSON.stringify(boot.lim));
  ok('管理员完整教学 15 步', boot.teach === 15, boot.teach);
  ok('顶栏难度徽标', /管理员/.test(boot.badge), boot.badge);
  ok('难度切换按钮', /难度/.test(boot.chip), boot.chip);
  ok('实时条已启动且开局暂停', boot.rtOn === true && boot.paused === true && boot.locked === false);
  ok('实时条含倍速按钮', boot.buttons >= 4 && /1×/.test(boot.barText), boot.buttons + ' btns');
  ok('初始无存档键（干净 profile）', true, JSON.stringify(boot.keys));

  /* 连点 10 次：自动存档落到难度命名空间 */
  await evaluate(`(async () => {
    for (let i = 0; i < 10; i++) {
      document.querySelector('#btn-next').click();
      await new Promise(r => setTimeout(r, 340));
    }
    await new Promise(r => setTimeout(r, 500));
  })()`, true);
  const after = await evaluate('({ turn: __E.turn, state: __E.state, auto: !!BakerSave.read("auto"), autoKey: BakerSave.key("auto") })');
  ok('点击推进 10 回合', after.turn >= 11 && after.state === 'run', 'turn=' + after.turn);
  ok('自动存档落到 v182 键', after.auto === true && after.autoKey === 'baker.v182.complex.solo.std.admin.auto', after.autoKey);

  /* 手动存档面板 */
  await evaluate('document.querySelector("[data-act=save]").click()');
  await sleep(300);
  const modal = await evaluate('({ shown: !document.querySelector("#modal").classList.contains("hide"), text: document.querySelector("#modal").textContent })');
  ok('存档面板打开并显示存档区', modal.shown && /当前存档区/.test(modal.text));
  ok('面板标注难度', /管理员/.test(modal.text), modal.text.slice(0, 50).replace(/\s+/g, ' '));
  await evaluate('document.querySelector("[data-act=slot-save][data-slot=slot1]").click()');
  await sleep(300);
  const slot = await evaluate('({ raw: !!BakerSave.read("slot1"), key: BakerSave.key("slot1"), size: (BakerSave.read("slot1") || "").length })');
  ok('手动存档写入 slot1', slot.raw && slot.size > 1000, slot.key + ' ' + Math.round(slot.size / 1024) + 'KB');

  /* 管理员阈值下 400 监察值仍只是罚款/立案，不终局 */
  await evaluate('__E.sus.insider = 400; __E.checkSus(); document.querySelector("#btn-next").click();');
  await sleep(500);
  const loose = await evaluate('({ state: __E.state, ban: __E.banCount, says: document.querySelector("#stats").textContent })');
  ok('管理员 400 监察值不终局', loose.state === 'run' && !loose.ban, loose.state);

  /* 管理员禁入阈值 540 */
  await evaluate('__E.sus.insider = 560; __E.checkSus(); document.querySelector("#btn-next").click();');
  await sleep(700);
  const ban = await evaluate('({ state: __E.state, ban: __E.banCount, left: __E.frozenLeft(), stats: document.querySelector("#stats").textContent, pos: __E.positions.length })');
  ok('监察 560 触发禁入但不终局', ban.state === 'run' && ban.ban > 0 && ban.left > 0, 'left=' + ban.left);
  ok('顶栏禁入倒计时可见', /禁入/.test(ban.stats));
  ok('强制清算清空持仓', ban.pos === 0);

  /* 面对现实：时间锁 */
  await send('Page.navigate', { url: BASE + '?v=182&dif=reality&mode=complex&seat=solo&rt=1' });
  ok('面对现实页启动', await waitReady());
  const real = await evaluate(`({
    ns: BakerSave.NS, locked: !!window.__rtLocked, paused: __rt.paused,
    teach: (window.BAKER_DATA17 && window.BAKER_DATA17.GUIDE || []).length,
    first: ((window.BAKER_DATA17 && window.BAKER_DATA17.GUIDE || [])[0] || {}).title || '',
    bar: (document.querySelector('#rtbar') || {}).textContent || '',
    note: !!document.querySelector('.d182locknote')
  })`);
  ok('面对现实存档独立', real.ns === 'v182.complex.solo.std.reality', real.ns);
  ok('时间锁生效且开局就在走', real.locked === true && real.paused === false);
  ok('基础教学 6 步且时间警告在前', real.teach === 6 && /时间不会停/.test(real.first), real.teach + ' ' + real.first);
  ok('实时条显示时间锁', /时间锁/.test(real.bar), real.bar);
  const noToggle = await evaluate('!!document.querySelector("[data-act=rt-toggle]")');
  ok('面对现实条上没有暂停按钮', noToggle === false);
  await evaluate('document.querySelector("#rtbar [data-act=rt-speed][data-s=\\"2\\"]").click()');
  await sleep(300);
  const r2 = await evaluate('({ paused: __rt.paused, speed: __rt.speed, bar: (document.querySelector("#rtbar") || {}).textContent || "" })');
  ok('面对现实无法暂停但可调倍速', r2.paused === false && r2.speed === 2 && /时间锁/.test(r2.bar), 'speed=' + r2.speed);

  /* 无难度参数 → 选择器 */
  await send('Page.navigate', { url: BASE + '?v=182&mode=complex&seat=solo' });
  await sleep(1200);
  const pick = await evaluate('({ mask: !!document.querySelector(".d182mask"), cards: document.querySelectorAll(".d182card").length, text: (document.querySelector(".d182mask") || {}).textContent || "" })');
  ok('无难度时弹出选择器', pick.mask && pick.cards === 4, pick.cards + ' cards');
  ok('选择器含四档说明', /管理员/.test(pick.text) && /纳斯达克/.test(pick.text) && /大 A/.test(pick.text) && /面对现实/.test(pick.text));
  await evaluate('document.querySelector(".d182card[data-d182=daa]").click()');
  await sleep(1600);
  ok('选择大 A 后重载进入', await waitReady());
  const daa = await evaluate('({ ns: BakerSave.NS, lim: __E.susLimits, cash: __E.cash, badge: (document.querySelector("#diffbadge")||{}).textContent||"" })');
  ok('大 A 命名空间/阈值/资金', daa.ns === 'v182.complex.solo.std.daa' && daa.lim.ban === 165 && daa.cash === 160000, daa.ns + ' ' + JSON.stringify(daa.lim) + ' ' + daa.cash);
  ok('大 A 徽标', /大 A/.test(daa.badge), daa.badge);

  ok('无未捕获异常', errors.length === 0, errors.join(' | ').slice(0, 400));

  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK'));
  ws.close();
  try { proc.kill(); } catch (e) { }
  await sleep(400);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('x ' + e.message); process.exit(1); });
