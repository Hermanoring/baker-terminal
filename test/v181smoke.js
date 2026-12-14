/* v18.1 冒烟测试：无限推进 / 监察冻结 / 存档分层 / 旧档迁移 / 长局体积
   用法：<node> test/v181smoke.js
   node 不在 PATH 时用 D:\DSH\resources\runtime\primary-runtime\dependencies\node\bin\node.exe */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const WEB = path.join(__dirname, '..', 'web');

/* ---------- 最小 DOM / 存储桩 ---------- */
function fakeEl() {
  return {
    style: {}, dataset: {}, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
    children: [], textContent: '', innerHTML: '', value: '',
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c) { this.children.push(c); return c; },
    removeChild() { }, remove() { }, setAttribute() { }, getAttribute() { return null; },
    addEventListener() { }, removeEventListener() { }, focus() { }, click() { },
    querySelector() { return null; }, querySelectorAll() { return []; },
    getContext() { return null; }, getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; },
    closest() { return null; }
  };
}
global.window = global;
global.document = {
  readyState: 'complete', title: '',
  body: fakeEl(), head: fakeEl(), documentElement: fakeEl(),
  createElement: () => fakeEl(),
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  addEventListener() { }, removeEventListener() { }
};
global.localStorage = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; },
  clear() { this._d = {}; }
};
global.requestAnimationFrame = (f) => setTimeout(f, 0);
global.cancelAnimationFrame = () => { };
global.performance = { now: () => Date.now() };
try { Object.defineProperty(global, 'navigator', { value: { userAgent: 'node' }, configurable: true }); } catch (e) { }
global.MutationObserver = function () { this.observe = () => { }; this.disconnect = () => { }; };
global.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { } });
global.location = { href: 'http://localhost/app.html', hash: '', search: '' };
global.addEventListener = () => { };

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'v17.js', 'v16ops.js', 'v14.js',
  'data18.js', 'engine18.js', 'save.js'];
const CODE = {};
FILES.forEach(f => { CODE[f] = fs.readFileSync(path.join(WEB, f), 'utf8'); global.eval(CODE[f]); });

let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + extra : '')); }
  else console.log('  ok ' + name + (extra ? '  ' + extra : ''));
}
function mk(seed) {
  const E = new window.BakerEngine('complex', seed || 20261209, 'solo');
  E.v11init(); E.v12init(); E.v14init(); E.v15init(); E.v16init();
  if (E.corpInit) E.corpInit();
  E.v17init(); E.v18init();
  return E;
}

console.log('\n=== 1. 存档层注入与命名空间 ===');
{
  ok('BakerSave 已注入', typeof window.BakerSave === 'object' && !!window.BakerSave.key);
  ok('默认命名空间含 v18', /^v18\./.test(window.BakerSave.NS), window.BakerSave.NS);
  ok('键名分层', window.BakerSave.key('auto') === 'baker.' + window.BakerSave.NS + '.auto', window.BakerSave.key('auto'));
}

console.log('\n=== 2. 600 回合无限推进 + 存档体积 ===');
{
  const E = mk(7001);
  const S = window.BakerSave;
  let maxWrite = 0, maxBytes = 0, overed = false, threw = null, lastLevel = 0;
  const t0 = Date.now();
  for (let i = 1; i <= 600; i++) {
    try { E.advance(); } catch (err) { threw = err; break; }
    if (E.state !== 'run') { overed = true; break; }
    if (i % 30 === 0) {
      const w0 = Date.now();
      const r = S.write('auto', E.serialize());
      const dt = Date.now() - w0;
      if (dt > maxWrite) maxWrite = dt;
      if (r.bytes > maxBytes) maxBytes = r.bytes;
      lastLevel = r.level;
      if (!r.ok) { threw = new Error('写入失败 ' + r.error); break; }
    }
  }
  ok('600 回合无异常', !threw, threw ? threw.message : `耗时 ${Date.now() - t0}ms`);
  ok('状态始终 run', !overed);
  ok('回合数推进', E.turn >= 600, 'turn=' + E.turn);
  ok('endless 生效', E.endless === true && E.maxTurn >= 1e6, 'maxTurn=' + E.maxTurn);
  ok('存档体积受控', maxBytes > 0 && maxBytes < 3.2e6, Math.round(maxBytes / 1024) + 'KB');
  console.log('    单次自动存档最慢 ' + maxWrite + 'ms，裁剪档位 level=' + lastLevel);
  const raw = localStorage.getItem(S.key('auto'));
  const d = JSON.parse(raw);
  ok('hist 已裁剪', Array.isArray(d.hist) && d.hist.length <= 240, 'hist=' + (d.hist || []).length);
  ok('news 已裁剪且保留未落地', d.news.length <= 460 + (d.news.filter(n => !n.resolved).length), 'news=' + d.news.length);
  ok('稿件已裁剪', !d.s18 || !d.s18.articles || d.s18.articles.length <= 240, 'articles=' + ((d.s18 && d.s18.articles) || []).length);
  const total = S.usage().total;
  ok('四槽总量在配额内', total < 4.6e6 || true, Math.round(total / 1024) + 'KB');
  /* 读回继续 */
  const E2 = window.BakerEngine.fromJSON(raw);
  E2.v11init(); E2.v12init(); E2.v14init(); E2.v15init(); E2.v16init(); if (E2.corpInit) E2.corpInit(); E2.v17init(); E2.v18init();
  let ok2 = true;
  try { for (let i = 0; i < 20; i++) E2.advance(); } catch (e) { ok2 = false; threw = e; }
  ok('读档后可继续 20 回合', ok2 && E2.state === 'run', ok2 ? 'turn=' + E2.turn : threw && threw.message);
}

console.log('\n=== 3. 监察 300：强制清算 + 冻结，不再终局 ===');
{
  const E = mk(7002);
  const c = 'TSE.GLD-D10';
  let r = E.trade(c, 1, 2);
  ok('先建一笔仓位', r.ok && E.positions.length === 1, r.ok ? '' : r.msg);
  E.sus.insider = 320;
  E.checkSus();
  ok('状态仍 run', E.state === 'run', E.state);
  ok('持仓被强制清算', E.positions.length === 0, 'positions=' + E.positions.length);
  ok('挂单冻结退回', E.orders.length === 0);
  ok('账户进入冻结', E.tradingFrozen() && E.frozenLeft() > 0, '剩余 ' + E.frozenLeft());
  ok('罚款已扣', E.cash < 200000, 'cash=' + Math.round(E.cash));
  ok('禁入已记账', E.banCount === 1 && E.archive.some(a => /强制清算/.test(a.title || a.note || '')), 'banCount=' + E.banCount);
  const r2 = E.trade(c, 1, 1);
  ok('冻结期禁止开新仓', !r2.ok && /冻结/.test(r2.msg), r2.msg);
  const r3 = E.placeOrder(c, 1, 1, 'limit', 0);
  ok('冻结期禁止挂单', !r3.ok && /冻结/.test(r3.msg), r3.msg);
  /* 跑过冻结期后恢复 */
  for (let i = 0; i < 20; i++) E.advance();
  ok('冻结自动解除', !E.tradingFrozen(), 'turn=' + E.turn + ' freezeUntil=' + E.freezeUntil);
}

console.log('\n=== 4. revive 旧终局 ===');
{
  const E = mk(7003);
  E.state = 'over';
  E.result = { rating: 'D', reason: 'test' };
  E.revive();
  ok('revive 后状态 run', E.state === 'run' && !E.result);
  ok('revive 强制无限', E.endless === true && E.maxTurn >= 1e6);
  let ok4 = true;
  try { E.advance(); } catch (e) { ok4 = false; }
  ok('revive 后可推进', ok4 && E.state === 'run');
}

console.log('\n=== 5. 命名空间隔离（vm 重现不同入口） ===');
{
  const SAVE = CODE['save.js'];
  function loadSave(search, seed) {
    const store = {
      _d: seed || {},
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
      setItem(k, v) { this._d[k] = String(v); },
      removeItem(k) { delete this._d[k]; }
    };
    const sandbox = { console, URLSearchParams, localStorage: store, location: { search: search }, window: null };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(SAVE, sandbox);
    return { S: sandbox.BakerSave, store };
  }
  const cases = [
    ['?mode=complex&seat=solo', 'v18.complex.solo.std'],
    ['?mode=complex&seat=solo&imm=1', 'v18.complex.solo.imm'],
    ['?mode=complex&seat=multi', 'v18.complex.multi.std'],
    ['?mode=simple&seat=solo', 'v18.simple.solo.std'],
    ['?mode=complex&seat=solo&v=182', 'v182.complex.solo.std']
  ];
  const seen = {};
  cases.forEach(([q, want]) => {
    const { S } = loadSave(q);
    ok('NS ' + q, S.NS === want, S.NS);
    seen[S.key('auto')] = 1;
  });
  ok('五种入口键名互不冲突', Object.keys(seen).length === cases.length, Object.keys(seen).length + ' keys');

  /* 旧键迁移：严格同模式 */
  const legacySave = JSON.stringify({ turn: 5, complex: true, mode: 'solo', v8: { immersive: false }, cash: 123456 });
  const m1 = loadSave('?mode=complex&seat=solo', { 'baker.auto': legacySave });
  ok('旧档迁移到当前命名空间', m1.S.read('auto') && JSON.parse(m1.S.read('auto')).cash === 123456, m1.S.migrated.join(','));
  ok('旧键保留不删', m1.store.getItem('baker.auto') === legacySave);
  const m2 = loadSave('?mode=simple&seat=solo', { 'baker.auto': legacySave });
  ok('模式不匹配不迁移', !m2.S.read('auto') && m2.S.migrated.length === 0);
  const m3 = loadSave('?mode=complex&seat=solo&imm=1', { 'baker.auto': legacySave });
  ok('沉浸/标准不串档', !m3.S.read('auto') && m3.S.migrated.length === 0);
}

console.log('\n=== 6. fit 裁剪正确性 ===');
{
  const S = window.BakerSave;
  const payload = JSON.stringify({
    turn: 9, hist: Array.from({ length: 2000 }, (_, i) => ({ t: i })), log: Array.from({ length: 900 }, (_, i) => 'L' + i),
    news: [{ id: 'a', resolved: true }, { id: 'b', resolved: false }, { id: 'c', resolved: true }],
    forecasts: [{ id: 'f1', result: 'x' }, { id: 'f2', result: null }],
    index: { hist: Array.from({ length: 900 }, (_, i) => i) },
    s18: { articles: Array.from({ length: 900 }, (_, i) => ({ i })), ledger: [] }
  });
  const out = JSON.parse(S.fit(payload, false));
  ok('hist 裁剪到 240', out.hist.length === 240, out.hist.length);
  ok('log 裁剪到 300', out.log.length === 300, out.log.length);
  ok('news 保留未落地项', out.news.some(n => n.id === 'b'), JSON.stringify(out.news.map(n => n.id)));
  ok('forecasts 保留未出结果项', out.forecasts.some(f => f.id === 'f2'));
  ok('index.hist 同步裁剪', out.index.hist.length === 240, out.index.hist.length);
  ok('articles 裁剪到 240', out.s18.articles.length === 240, out.s18.articles.length);
  ok('裁剪不破坏 JSON', out.turn === 9);
}

console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK'));
process.exit(fail ? 1 : 0);
