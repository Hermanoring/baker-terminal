/* v18.5 UI 冒烟：Edge(headless)+CDP 驱动 ?v=185 —— 现货 / K线 / 交易所 三个新标签
   用法：<node> test/v185ui.js （需先起 test/serve.js 8848） */
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9337;
const BASE = 'http://127.0.0.1:8848/app.html';
const URL = process.argv[2] || BASE + '?v=185&mode=complex&seat=solo&imm=1&rt=0';
const PROFILE = path.join(os.tmpdir(), 'baker-v185ui-' + Date.now());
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
  ok('v18.5 页面启动', await waitReady());

  /* 标签存在 */
  const tabs = await evaluate(`Array.from(document.querySelectorAll('.tabs[data-group=info] button')).map(b=>b.dataset.tab).join(',')`);
  ok('三个新标签都在', /spot/.test(tabs) && /kline/.test(tabs) && /fx/.test(tabs), tabs);

  /* 现货 */
  await click('[data-tab=spot]');
  const spot = await evaluate(`({
    rows: document.querySelectorAll('#pane-spot .spot-tbl tbody tr').length,
    buy: !!document.querySelector('#pane-spot [data-act=spot-buy]'),
    head: (document.querySelector('#pane-spot')||{}).textContent.slice(0,40)
  })`);
  ok('现货页 12 个品种', spot.rows === 12, String(spot.rows));
  const bought = await evaluate(`(function(){
    var inp=document.getElementById('sq-SPOT.AU'); if(inp) inp.value='2';
    var b=document.querySelector('#pane-spot [data-act=spot-buy][data-code="SPOT.AU"]');
    if(!b) return {ok:false};
    b.click();
    return {ok:true, held: __E.spot18Held('SPOT.AU')};
  })()`);
  await sleep(400);
  const held = await evaluate(`__E.spot18Held('SPOT.AU')`);
  ok('界面买入现货成功', bought.ok && held === 2, 'held=' + held);

  /* K 线 */
  await click('[data-tab=kline]');
  await evaluate(`(function(){var b=document.getElementById('btn-next'); if(b) b.click();})()`);
  await sleep(1500);
  const kl = await evaluate(`({
    canvas: !!document.querySelector('#pane-kline #k193cv'),
    tf: document.querySelectorAll('#pane-kline [data-act=kl-tf]').length,
    active: (window.BakerKlineUI && BakerKlineUI.state && BakerKlineUI.state.tf) || '',
    bars: (function(){var E=__E; if(!E.kline18) return 0; return (E.kline18.hist['TSE.GLD']||[]).length;})(),
    agg: (function(){try{var M=window.BakerK193; if(!M||!window.__baker) return 0; return M.aggregate(window.__baker,'TSE.GLD','15m').length;}catch(e){return 0;}})()
  })`);
  ok('K 线画布渲染', kl.canvas === true);
  ok('周期按钮存在（v19.3 八档）', kl.tf >= 5, String(kl.tf));
  ok('默认周期已选', /m/.test(kl.active), kl.active);
  ok('K 线聚合有数据', kl.agg > 0, String(kl.agg));

  /* 交易所 */
  await click('[data-tab=fx]');
  await sleep(500);
  const fx = await evaluate(`({
    rows: document.querySelectorAll('#pane-fx .fx-tbl tbody tr').length,
    levels: document.querySelectorAll('#pane-fx .fx-book .lvl').length,
    kpi: (document.querySelector('#pane-fx .fx-kpi')||{}).textContent||''
  })`);
  ok('交易所 28 个品种', fx.rows === 28, String(fx.rows));
  ok('订单簿双边 20 档', fx.levels === 20, String(fx.levels));
  const fxBuy = await evaluate(`(function(){
    var q=document.querySelector('#fx-qty'); if(q) q.value='1';
    var b=document.querySelector('#pane-fx [data-act=fxo-buy]');
    if(!b) return {ok:false, why:'no-btn'};
    var held0=__E.spot18Held('SPOT.AU'); b.click();
    return {ok:true, held0: held0, mid: __E.fx18Price('sp:SPOT.AU')};
  })()`);
  await sleep(400);
  const held2 = await evaluate(`__E.spot18Held('SPOT.AU')`);
  ok('交易所市价买成交', fxBuy.ok && held2 === 3, 'held=' + held2);

  /* 推进一回合不报错 */
  const adv = await evaluate(`(function(){var t=__E.turn; var b=document.querySelector('#btn-next'); b.click(); return t;})()`);
  await sleep(900);
  const turnNow = await evaluate('__E.turn');
  ok('推进回合正常', turnNow === adv + 1, adv + ' -> ' + turnNow);

  const err = errors.filter(e => !/favicon|NotAllowedError|service worker/i.test(e));
  ok('无 JS 运行时错误', err.length === 0, err.slice(0, 2).join(' | '));

  console.log('');
  if (fail) { console.log('FAILED ' + fail + ' 项'); proc.kill(); process.exit(1); }
  console.log('ALL OK');
  proc.kill();
})().catch((e) => { console.log('x 崩溃: ' + e.message); process.exit(1); });
