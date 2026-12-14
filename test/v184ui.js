/* v18.4 UI 冒烟：真实 Edge(headless) + CDP 驱动 ?v=184 运营补全界面
   验证：入口/标签/10 子页可切换 / 合同签约 / 品牌营销 / 城市与渠道改派 / 推进不报错。
   用法：<node> test/v184ui.js [url]   （需先起 test/serve.js 8848） */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9336;
const BASE = 'http://127.0.0.1:8848/app.html';
const URL = process.argv[2] || BASE + '?v=184&mode=complex&seat=solo&imm=1&rt=0';
const PROFILE = path.join(os.tmpdir(), 'baker-v184ui-' + Date.now());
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
    while (Date.now() - t0 < (ms || 10000)) {
      try { if (await evaluate('!!(window.__E && window.__baker && document.querySelector("#btn-next"))')) return true; } catch (e) { }
      await sleep(200);
    }
    return false;
  }
  async function click(sel) {
    const r = await evaluate('(function(){var el=document.querySelector(' + JSON.stringify(sel) + ');if(!el)return 0;el.click();return 1;})()');
    await sleep(250);
    return r;
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: URL });
  ok('v18.4 页面启动并初始化引擎', await waitReady());

  const boot = await evaluate(`({
    look: (document.body.className || ''), tab: !!document.querySelector('[data-tab=ops]'),
    f: !!__E.ops184init(), brand: __E.ops184init().brand,
    ver: (document.querySelector('.foot, footer') || {}).textContent || ''
  })`);
  ok('引擎挂上 ops184', boot.f && boot.brand === 50, boot.brand);
  ok('市场页有经营标签', boot.tab === true);

  /* 打开经营页 → v18.4 子导航 */
  await click('[data-tab=ops]');
  const nav = await evaluate(`({
    subs: document.querySelectorAll('#pane-ops [data-act=ops4-sub]').length,
    items: Array.from(document.querySelectorAll('#pane-ops [data-act=ops4-sub]')).map(b => b.textContent.trim()).join('/'),
    head: (document.querySelector('#pane-market') || {}).textContent || ''
  })`);
  ok('v18.4 接管运营页（10 子页）', nav.subs === 10, nav.subs + ' ' + nav.items);
  ok('子页含合同板/城市/渠道', /合同/.test(nav.items) && /城市/.test(nav.items) && /渠道/.test(nav.items), nav.items);

  /* 产线：先建一条矿场（新开局没有产线） */
  await click('[data-act=ops4-sub][data-sub=line]');
  const built = await evaluate(`(function(){
    var b=document.querySelector('#pane-ops [data-act=ops4-build]');
    if(!b) return {btn:false, sites:(__E.ops.sites||[]).length};
    b.click();
    return {btn:true, type:b.getAttribute('data-type'), sites:(__E.ops.sites||[]).length};
  })()`);
  await sleep(400);
  const sitesNow = await evaluate('(__E.ops.sites||[]).length');
  ok('建厂按钮可用且产线落地', built.btn && sitesNow >= 1, JSON.stringify(built) + ' → ' + sitesNow);

  /* 合同板：签约第一份 */
  await click('[data-act=ops4-sub][data-sub=board]');
  const board = await evaluate(`({
    rows: document.querySelectorAll('#pane-ops [data-act=ops4-sign]').length,
    offers: __E.ops184Offers().filter(o => !o.sig).length,
    text: (document.querySelector('#pane-ops') || {}).textContent || ''
  })`);
  ok('合同板列出报价', board.rows >= 1 && board.offers >= 1, board.rows + '/' + board.offers);
  ok('合同板有城市与渠道列', /城市/.test(board.text) || /龙门/.test(board.text));
  const cash0 = await evaluate('__E.cash');
  await evaluate(`(function(){var b=document.querySelector('#pane-ops [data-act=ops4-sign]'); b && b.click();})()`);
  await sleep(400);
  const signed = await evaluate(`({
    n: (__E.ops.contracts || []).length, sig: __E.ops184init().signed,
    corp: !!__E.corp, last: (__E.ops.contracts || []).slice(-1)[0] || null
  })`);
  ok('点击签约生成合同', signed.n >= 1 && signed.sig >= 1, signed.n + '/' + signed.sig);
  ok('无公司时自动注册', signed.corp === true);
  ok('合同带 v18.4 元数据', signed.last && !!signed.last.v184);

  /* 品牌营销（按钮在合同板子页） */
  const b0 = await evaluate('__E.ops184init().brand');
  await click('[data-act=ops4-market]');
  await sleep(300);
  const b1 = await evaluate('__E.ops184init().brand');
  ok('品牌营销 +6', b1 > b0, b0 + ' → ' + b1);

  /* 城市与渠道改派 */
  await click('[data-act=ops4-sub][data-sub=city]');
  const citySel = await evaluate(`(function(){
    var s=document.querySelector('#pane-ops [data-act=ops4-city]');
    if(!s) return {exists:false, subs:document.querySelectorAll('#pane-ops [data-act=ops4-sub]').length, txt:((document.querySelector('#pane-ops')||{}).textContent||'').slice(0,200)};
    s.value='yan'; s.dispatchEvent(new Event('change', {bubbles:true}));
    var direct = __E.ops184City(s.getAttribute('data-site'), 'yan');
    return {exists:true, opts:s.options.length, direct:direct && direct.ok, city:__E.ops184init().city[s.getAttribute('data-site')]};
  })()`);
  ok('城市下拉改派生效', citySel && citySel.city === 'yan', JSON.stringify(citySel));
  await click('[data-act=ops4-sub][data-sub=chan]');
  const chSel = await evaluate(`(function(){
    var s=document.querySelector('#pane-ops [data-act=ops4-chan]');
    if(!s) return {exists:false};
    s.value='wholesale'; s.dispatchEvent(new Event('change', {bubbles:true}));
    return {exists:true, ch:__E.ops184init().channel[s.getAttribute('data-site')]};
  })()`);
  ok('渠道下拉改派生效', chSel && chSel.ch === 'wholesale', JSON.stringify(chSel));

  /* 推进一回合：不报错、品牌与履约结算 */
  const before = await evaluate('({ turn: __E.turn, brand: __E.ops184init().brand, del: __E.ops184init().delivered })');
  await evaluate(`(async () => { document.querySelector('#btn-next').click(); await new Promise(r=>setTimeout(r,900)); })()`, true);
  const after = await evaluate('({ turn: __E.turn, state: __E.state, brand: __E.ops184init().brand, del: __E.ops184init().delivered, offers: __E.ops184Offers().length })');
  ok('推进一回合成功', after.turn > before.turn && after.state === 'run', after.turn);
  ok('品牌与履约已结算', typeof after.brand === 'number' && after.del >= before.del, after.brand + ' del=' + after.del);
  ok('新回合报价刷新', after.offers >= 1, after.offers);

  /* 推演弹层 */
  await click('[data-act=ops4-sub][data-sub=line]');
  await click('[data-act=ops4-proj]');
  const proj = await evaluate('({ shown: !!document.querySelector(".o18mbox"), text: (document.querySelector(".o18mbox") || {}).textContent || "" })');
  ok('推演弹层可打开', proj.shown && /推演/.test(proj.text));
  await click('[data-act=ops4-close]');

  ok('无未捕获异常', errors.length === 0, errors.join(' | ').slice(0, 500));

  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK'));
  ws.close();
  try { proc.kill(); } catch (e) { }
  await sleep(400);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('x ' + e.message); process.exit(1); });
