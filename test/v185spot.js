/* v18.5 现货冒烟：品类/定价锚/买卖/均价/额度/转产线/仓储/存档/权益不重不漏
   用法：node test/v185spot.js */
'use strict';
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', 'web');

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
  readyState: 'loading', title: '',
  body: fakeEl(), head: fakeEl(), documentElement: fakeEl(),
  createElement: () => fakeEl(),
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
  addEventListener() { }, removeEventListener() { }
};
global.localStorage = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; }, clear() { this._d = {}; }
};
global.requestAnimationFrame = (f) => setTimeout(f, 0);
global.cancelAnimationFrame = () => { };
global.performance = { now: () => Date.now() };
try { Object.defineProperty(global, 'navigator', { value: { userAgent: 'node' }, configurable: true }); } catch (e) { }
global.MutationObserver = function () { this.observe = () => { }; this.disconnect = () => { }; };
global.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { } });
global.addEventListener = () => { };
global.location = { href: 'http://localhost/app.html?v=182', hash: '', search: '?v=182&mode=complex&seat=solo' };

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'data182.js', 'data18b.js', 'data18c.js', 'data18s.js',
  'v17.js', 'v16ops.js', 'v14.js', 'data18.js', 'engine18.js', 'engine18b.js', 'engine18c.js',
  'engine18s.js'];
FILES.forEach(f => { global.eval(fs.readFileSync(path.join(WEB, f), 'utf8')); });

let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + extra : '')); }
  else console.log('  ok ' + name + (extra ? '  ' + extra : ''));
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-6); }

function mk(seed) {
  const E = new window.BakerEngine('complex', seed || 20261210, 'solo');
  E.v11init(); E.v12init(); E.v14init(); E.v15init(); E.v16init();
  if (E.corpInit) E.corpInit();
  E.v17init(); E.v18init();
  return E;
}

console.log('=== 1. 品类与定价锚 ===');
{
  const E = mk();
  const G = window.BAKER_DATA18S.GOODS;
  ok('12 个现货品', G.length === 12, String(G.length));
  const gld = E.cm['TSE.GLD'];
  ok('同品类现货价=期货现价', near(E.spot18Price('TSE.GLD'), gld.spot, 1e-6), E.spot18Price('TSE.GLD') + ' vs ' + gld.spot);
  ok('赤金条锚 2.1 倍', near(E.spot18Price('SPOT.AU'), gld.spot * 2.1 * (1 + (E.spot18.synth['SPOT.AU'] || { d: 0 }).d), 1e-6));
  ok('未知品报价为 0', E.spot18Price('NOPE') === 0);
}

console.log('\n=== 2. 买入：现金、库存、均价 ===');
{
  const E = mk();
  const cash0 = E.cash;
  const r = E.spot18Buy('TSE.GLD', 10);
  ok('买入成功', r.ok, r.msg);
  ok('库存 10', E.spot18Held('TSE.GLD') === 10);
  ok('现金减少', E.cash < cash0, (cash0 - E.cash).toFixed(2));
  const px = E.spot18Px('TSE.GLD', 10, false);
  ok('均价=含费成本/数量', near(E.spot18Avg('TSE.GLD'), (10 * px * 1.0006) / 10, 1e-6));
  ok('费用入账', E.spot18.fees > 0);
  const eq = E.equity();
  const expect = E.cash + E.spot18Value();
  ok('权益包含现货市值', near(eq, expect, 1e-6), eq + ' vs ' + expect);
}

console.log('\n=== 3. 卖出与已实现盈亏 ===');
{
  const E = mk();
  E.spot18Buy('TSE.GLD', 10);
  const avg = E.spot18Avg('TSE.GLD');
  const cash1 = E.cash;
  const pxSell = E.spot18Px('TSE.GLD', 4, true);
  const expectReal = 4 * pxSell * (1 - 0.0006) - 4 * avg;
  const r = E.spot18Sell('TSE.GLD', 4);
  ok('卖出成功', r.ok, r.msg);
  ok('库存 6', E.spot18Held('TSE.GLD') === 6);
  ok('现金增加', E.cash > cash1);
  ok('已实现=卖出净额-成本', near(E.spot18.realized, expectReal, 1e-6), E.spot18.realized.toFixed(2));
  ok('清仓后均价清除', (E.spot18Sell('TSE.GLD', 6), E.spot18Held('TSE.GLD') === 0 && E.spot18.avg['TSE.GLD'] === undefined));
}

console.log('\n=== 4. 额度与转产线 ===');
{
  const E = mk();
  const s = window.BAKER_DATA18S.GOODS.find(g => g.code === 'SPOT.IR');
  const cap = s.depth * window.BAKER_DATA18S.CONST.TURN_CAP;
  E.cash = 1e9;
  const r = E.spot18Buy('SPOT.IR', cap + 1);
  ok('超额被拒', !r.ok, r.msg);
  ok('额度内可买', E.spot18Buy('SPOT.IR', cap).ok);
  ok('再用额度被拒', !E.spot18Buy('SPOT.IR', 1).ok);
  E.ops = { inv: {} };
  const t = E.spot18Buy('TSE.DEV', 5);
  ok('建仓成功', t.ok);
  const to = E.spot18ToOps('TSE.DEV', 3);
  ok('转产线成功', to.ok, to.msg);
  ok('产线仓 +3', E.ops.inv['TSE.DEV'] === 3);
  ok('现货仓 -3', E.spot18Held('TSE.DEV') === 2);
}

console.log('\n=== 5. 日结：仓储费与合成漂移 ===');
{
  const E = mk();
  E.cash = 1e7;
  E.spot18Buy('SPOT.AU', 10);
  const cash1 = E.cash;
  const px1 = E.spot18Price('SPOT.AU');
  E.advance();
  ok('仓储费扣除', E.cash < cash1, (cash1 - E.cash).toFixed(2));
  ok('合成品前日报价记录', E.spot18.synth['SPOT.AU'].prev > 0);
  ok('合成品漂移变化', E.spot18Price('SPOT.AU') !== px1 || E.spot18.synth['SPOT.AU'].d !== 0);
  ok('额度次日清空', E.spot18Used('SPOT.AU') === 0);
}

console.log('\n=== 6. 存档往返 ===');
{
  const E = mk();
  E.spot18Buy('TSE.GLD', 8);
  const ser = E.serialize();
  ok('serialize 含 spot18', ser.indexOf('"spot18"') >= 0);
  const E2 = window.BakerEngine.fromJSON(JSON.parse(ser));
  ok('库存还原', E2.spot18Held('TSE.GLD') === 8);
  ok('均价还原', near(E2.spot18Avg('TSE.GLD'), E.spot18Avg('TSE.GLD'), 1e-6));
  ok('权益一致', near(E2.equity(), E.equity(), 1e-6));
}

console.log(fail ? '\nFAIL ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
