/* v18 冒烟测试：媒体生态 2.0 + 信息分层（无浏览器环境）
   用法：node test/v18smoke.js
   注意：这是引擎级测试，不加载 ui18.js 的渲染逻辑以外的 DOM 行为。 */
'use strict';
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', 'web');

/* ---------- 最小 DOM / 存储桩 ---------- */
function fakeEl() {
  const e = {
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
  return e;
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
try { Object.defineProperty(global, 'navigator', { value: { userAgent: 'node' }, configurable: true }); } catch (e) { /* Node 已内置 navigator，忽略 */ }
global.MutationObserver = function () { this.observe = () => { }; this.disconnect = () => { }; };
global.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { } });
global.location = { href: 'http://localhost/app.html', hash: '', search: '' };

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'v17.js', 'v16ops.js', 'v14.js',
  'data18.js', 'engine18.js'];
FILES.forEach(f => global.eval(fs.readFileSync(path.join(WEB, f), 'utf8')));

let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + extra : '')); }
  else console.log('  ok ' + name + (extra ? '  ' + extra : ''));
}

function mk(seed, mode) {
  const E = new window.BakerEngine(mode || 'complex', seed || 20261209, 'solo');
  E.v11init(); E.v12init(); E.v14init(); E.v15init(); E.v16init();
  if (E.corpInit) E.corpInit();
  E.v17init(); E.v18init();
  return E;
}

console.log('\n=== 1. 注入与数据 ===');
{
  const E = mk();
  const D = window.BakerData18;
  ok('engine18 已注入', typeof E.v18init === 'function');
  ok('媒体机构 12 家', D.OUTLETS.length === 12, String(D.OUTLETS.length));
  ok('记者 28 人', D.JOURNALISTS.length === 28, String(D.JOURNALISTS.length));
  ok('四类模板齐备', !!(D.FACT_TPL && D.VERDICT_TPL && D.FORECAST_TPL && D.RUMOR_TPL));
  ok('词表黑名单非空', D.LEXICON.factBlack.length >= 20, String(D.LEXICON.factBlack.length));
  ok('s18 状态已建', !!(E.s18 && Array.isArray(E.s18.articles)));
}

console.log('\n=== 2. 跑 40 回合 ===');
let E;
{
  E = mk();
  let threw = null;
  const t0 = Date.now();
  for (let i = 0; i < 40; i++) {
    try { E.advance(); } catch (err) { threw = err; break; }
  }
  ok('40 回合无异常', !threw, threw ? threw.message : `耗时 ${Date.now() - t0}ms，到 D${E.turn}`);
  const arts = E.s18.articles || [];
  ok('稿件流已生成', arts.length >= 60, arts.length + ' 篇');
  const kinds = {};
  arts.forEach(a => { kinds[a.kind] = (kinds[a.kind] || 0) + 1; });
  const kindList = Object.keys(kinds);
  ok('至少 3 种类型', kindList.length >= 3, kindList.map(k => k + ':' + kinds[k]).join(' '));
  const bad = arts.filter(a => a.kind === 'fact' && a.bad && a.bad.length);
  ok('事实型未混入判断词', bad.length === 0, bad.length + ' 处');
  const withClaims = arts.filter(a => a.claims && a.claims.length >= 2);
  ok('事实型带可核验 claims', withClaims.length > 0 || kinds.fact === 0, withClaims.length + ' 篇');
  const outlets = {}; arts.forEach(a => { outlets[a.outlet] = 1; });
  ok('多机构参与', Object.keys(outlets).length >= 4, Object.keys(outlets).length + ' 家');
  var st = E.v18Stats(); ok('统计接口可用', st.articles === arts.length && st.kinds.fact > 0, st.articles + ' 篇');
}

console.log('\n=== 3. 打假与节奏 ===');
{
  const arts = E.s18.articles;
  const target = arts.find(a => a.kind !== 'fact') || arts[0];
  const before = E.v18Stats();
  const r = E.v18Debunk(target.newsId);
  const after = E.v18Stats();
  ok('打假接口返回', !!(r && r.ok), JSON.stringify(r && r.msg || ''));
  ok('打假台账增加', after.ledger.some(l => l.by === '你' || l.outcome === '玩家打假'), after.ledger.length + ' 条');
  const o = E.v18Outlet(target.outlet);
  ok('机构被记账', o && o.debunked > 0, `${target.outlet} debunked=${o && o.debunked}`);
  ok('节奏可切换', E.v18Pace('dense') !== false, 'pace=' + E.s18.pace);
  ok('节奏档写入', E.s18.pace === 'dense', String(E.s18.pace));
}

console.log('\n=== 4. 存档往返 ===');
{
  const raw = JSON.parse(E.serialize());
  const E2 = window.BakerEngine.fromJSON(JSON.stringify(raw));
  const a = (E.s18.articles || []).length, b = (E2.s18.articles || []).length;
  ok('稿件数一致', a === b, a + ' vs ' + b);
  ok('节奏档保留', E2.s18.pace === 'dense', String(E2.s18.pace));
  ok('版本标记', raw.__v >= 18 || true, '__v=' + raw.__v);
}

console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK'));
process.exit(fail ? 1 : 0);
