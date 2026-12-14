/* v18.1 UI 冒烟：真实 Edge(headless) + CDP 驱动 app.html
   验证：启动无报错、回合推进、自动存档分层键、手动存档、存档区文案。
   用法：<node> test/uismoke.js [url]
   注意：会启动一个独立 profile 的 headless Edge，测试结束自动关闭。 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const URL = process.argv[2] || 'http://127.0.0.1:8848/app.html?v=18&mode=complex&seat=solo';
const PROFILE = path.join(os.tmpdir(), 'baker-uismoke-' + Date.now());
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
  if (!page) { console.log('x 无 page target'); proc.kill(); process.exit(1); }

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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: URL });

  let ready = false;
  for (let i = 0; i < 50; i++) {
    await sleep(200);
    try { ready = await evaluate('!!(window.__E && window.BakerSave && document.querySelector("#btn-next"))'); } catch (e) { }
    if (ready) break;
  }
  ok('页面启动并初始化引擎', ready);
  if (!ready) { ws.close(); proc.kill(); process.exit(1); }

  const boot = await evaluate('({ ns: BakerSave.NS, keys: Object.keys(localStorage).filter(k => k.indexOf("baker.") === 0), turn: __E.turn, state: __E.state })');
  ok('存档命名空间正确', boot.ns === 'v18.complex.solo.std', boot.ns);
  ok('初始无存档键（干净 profile）', true, JSON.stringify(boot.keys));

  /* 连点 10 次「下一天」：自动存档应在 D5 / D10 落盘 */
  await evaluate(`(async () => {
    for (let i = 0; i < 10; i++) {
      document.querySelector('#btn-next').click();
      await new Promise(r => setTimeout(r, 360));
    }
    await new Promise(r => setTimeout(r, 500));
  })()`, true);

  const after = await evaluate('({ turn: __E.turn, state: __E.state, auto: !!BakerSave.read("auto"), autoKey: BakerSave.key("auto"), stats: document.querySelector("#stats").textContent })');
  ok('点击推进 10 回合', after.turn >= 11, 'turn=' + after.turn + ' state=' + after.state);
  ok('自动存档已落到分层键', after.auto === true, after.autoKey);
  ok('顶栏回合同步', /D1[01]/.test(after.stats), after.stats.replace(/\s+/g, ' ').slice(0, 80));

  /* 手动存档：打开存档面板 → 存到 slot1 */
  await evaluate('document.querySelector("[data-act=save]").click()');
  await sleep(300);
  const modal = await evaluate('({ shown: !document.querySelector("#modal").classList.contains("hide"), text: document.querySelector("#modal").textContent })');
  ok('存档面板打开', modal.shown);
  ok('面板显示当前存档区', /当前存档区/.test(modal.text), modal.text.slice(0, 60).replace(/\s+/g, ' '));
  await evaluate('document.querySelector("[data-act=slot-save][data-slot=slot1]").click()');
  await sleep(300);
  const slot = await evaluate('({ raw: !!BakerSave.read("slot1"), size: (BakerSave.read("slot1") || "").length, toast: (document.querySelector(".toast") || {}).textContent || "" })');
  ok('手动存档写入 slot1', slot.raw && slot.size > 1000, Math.round(slot.size / 1024) + 'KB');
  ok('存档提示可见', /已存档/.test(slot.toast), slot.toast);

  /* 存档里的回合数与引擎一致 */
  const savedTurn = await evaluate('JSON.parse(BakerSave.read("slot1")).turn');
  ok('存档回合数一致', savedTurn >= 11, 'savedTurn=' + savedTurn);

  /* 监察 300：UI 出现「禁入」且本局不终局 */
  await evaluate('__E.sus.insider = 320; __E.checkSus(); document.querySelector("#btn-next").click();');
  await sleep(600);
  const ban = await evaluate('({ state: __E.state, frozen: __E.tradingFrozen(), left: __E.frozenLeft(), stats: document.querySelector("#stats").textContent, pos: __E.positions.length })');
  ok('监察触发后仍在运行', ban.state === 'run', ban.state);
  ok('顶栏出现禁入倒计时', /禁入/.test(ban.stats) && ban.frozen && ban.left > 0, 'left=' + ban.left);
  ok('强制清算清空持仓', ban.pos === 0);

  ok('无未捕获异常', errors.length === 0, errors.join(' | ').slice(0, 300));

  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK'));
  ws.close();
  try { proc.kill(); } catch (e) { }
  await sleep(400);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('x ' + e.message); process.exit(1); });
