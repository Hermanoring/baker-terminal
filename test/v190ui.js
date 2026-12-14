/* v19.0 UI 冒烟：Edge(headless)+CDP 驱动 ?v=19 —— 「城市」标签 / 8 城卡片 / 投保 / 推进
   用法：<node> test/v190ui.js （需先起 test/serve.js 8848） */
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9338;
const BASE = 'http://127.0.0.1:8848/app.html';
const URL = process.argv[2] || BASE + '?v=19&mode=complex&seat=solo&imm=1&rt=0';
const PROFILE = path.join(os.tmpdir(), 'baker-v190ui-' + Date.now());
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
  async function click(sel) {
    const r = await evaluate('(function(){var el=document.querySelector(' + JSON.stringify(sel) + ');if(!el)return 0;el.click();return 1;})()');
    await sleep(300);
    return r;
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: URL });
  ok('v19 页面启动', await waitReady());

  const tabs = await evaluate(`Array.from(document.querySelectorAll('.tabs[data-group=info] button')).map(b=>b.dataset.tab).join(',')`);
  ok('「城市」标签存在', /(^|,)city(,|$)/.test(tabs), tabs);

  await click('[data-tab=city]');
  const city = await evaluate(`({
    cards: document.querySelectorAll('#pane-city .v19-card').length,
    ins: document.querySelectorAll('#pane-city [data-act=city-ins]').length,
    head: (document.querySelector('#pane-city .v19-head b')||{}).textContent || ''
  })`);
  ok('城市页 8 张卡片', city.cards === 8, String(city.cards));
  ok('每城一个投保按钮', city.ins === 8, String(city.ins));
  ok('页头为城市经济', /城市经济/.test(city.head), city.head);

  const before = await evaluate(`__E.ops19world().rows.find(r=>r.id==='lm').ins`);
  await click('#pane-city [data-act=city-ins][data-city=lm]');
  const after = await evaluate(`__E.ops19world().rows.find(r=>r.id==='lm').ins`);
  ok('点击投保生效', before === false && after === true);
  await click('#pane-city [data-act=city-ins][data-city=lm]');
  const after2 = await evaluate(`__E.ops19world().rows.find(r=>r.id==='lm').ins`);
  ok('再次点击退保生效', after2 === false);

  const turn0 = await evaluate('__E.turn');
  await click('#btn-next');
  await sleep(1200);
  const st = await evaluate(`({
    turn: __E.turn, state: __E.state,
    stocks: __E.ops19world().rows.map(r=>r.stock).join(','),
    logged: (__E.ops18init().ledger||[]).some(x=>x.kind==='city')
  })`);
  ok('点击推进后回合前进', st.turn > turn0, 'turn=' + turn0 + '->' + st.turn);
  ok('推进后未崩坏（state=run）', st.state === 'run', st.state);
  ok('城市库存可读', typeof st.stocks === 'string', st.stocks);
  ok('无 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));

  console.log(fail ? ('\nFAIL ' + fail) : '\nALL OK');
  try { ws.close(); } catch (e) { }
  proc.kill();
  process.exit(fail ? 1 : 0);
})();
