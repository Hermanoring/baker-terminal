/* v18.5 金融生态（订单簿）冒烟：28 品种/双边深度/吃单/冲击/媒体互联/条件单/存档
   用法：node test/v185fx.js */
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
  'v15.js', 'v16.js', 'data17.js', 'data182.js', 'data18b.js', 'data18c.js', 'data18s.js', 'data18f.js',
  'v17.js', 'v16ops.js', 'v14.js', 'data18.js', 'engine18.js', 'engine18b.js', 'engine18c.js',
  'engine18s.js', 'engine18f.js'];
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
function micro(E) { E.fx18.lastMs = 0; return E.fx18Micro(); }

console.log('=== 1. 市场结构 ===');
const E = mk();
E.fx18init();
const F = E.fx18;
const codes = Object.keys(F.by);
ok('28 个品种', codes.length === 28, String(codes.length));
ok('期货 8 / 股票 8 / 现货 12',
  codes.filter(c => F.by[c].cls === 'cm').length === 8 &&
  codes.filter(c => F.by[c].cls === 'stk').length === 8 &&
  codes.filter(c => F.by[c].cls === 'sp').length === 12);
let bookOk = true, spreadOk = true;
codes.forEach(c => {
  const b = F.book[c];
  if (!b || b.bids.length !== 10 || b.asks.length !== 10) bookOk = false;
  if (b.asks[0].p <= b.bids[0].p || b.mid <= 0) spreadOk = false;
});
ok('双边 10 档订单簿', bookOk);
ok('买一 < 卖一，中价 > 0', spreadOk);
ok('初始中价=官方价', near(F.book['TSE.GLD'].mid, E.cm['TSE.GLD'].spot, 1e-6));
ok('现货中价=现货价', near(F.book['sp:SPOT.AU'].mid, E.spot18Price('SPOT.AU'), 1e-6));

console.log('\n=== 2. 吃单与深度 ===');
{
  const b = F.book['TSE.GLD'];
  const q1 = E.fx18BookPx('TSE.GLD', false, 1);
  const q50 = E.fx18BookPx('TSE.GLD', false, 50);
  const q500 = E.fx18BookPx('TSE.GLD', false, 500);
  ok('买 1 手 ≈ 卖一', q1 >= b.asks[0].p - 1e-6);
  ok('买得越多均价越高', q500 > q50 && q50 >= q1, q1 + ' < ' + q50 + ' < ' + q500);
  const mid0 = b.mid;
  const r = E.fx18Consume('TSE.GLD', 'buy', 300);
  ok('吃单成功', r.ok && r.filled === 300);
  ok('吃单后中价上移', b.mid > mid0, mid0 + ' -> ' + b.mid);
  ok('卖一档位被吃掉', b.asks[0].q < 999999);
  const sellPx = E.fx18BookPx('TSE.GLD', true, 10);
  ok('卖出报价 < 中价', sellPx < b.mid);
}

console.log('\n=== 3. 媒体情绪 → 资金流 ===');
{
  const E2 = mk(7);
  E2.fx18init();
  E2.s18.articles.push({ turn: E2.turn, code: 'RHODES', dir: 1, truthy: true });
  E2.fx18.sentiTurn = -1;
  ok('正向稿件 → 正情绪', E2.fx18Senti('RHODES') > 0, String(E2.fx18Senti('RHODES')));
  E2.s18.articles.push({ turn: E2.turn, code: 'RHODES', dir: -1, truthy: true });
  E2.fx18.sentiTurn = -1;
  const v = E2.fx18Senti('RHODES');
  ok('正负对冲后情绪回落', v < 0.6, String(v));
  const mid0 = E2.fx18.book['RHODES'].mid;
  for (let i = 0; i < 30; i++) { E2.fx18.lastMs = 0; E2.fx18Micro(); }
  ok('订单簿中价随流量变化', Math.abs(E2.fx18.book['RHODES'].mid - mid0) > 1e-9);
}

console.log('\n=== 4. 日终写回官方价（≤2%）===');
{
  const E3 = mk(11);
  E3.fx18init();
  const b = E3.fx18.book['TSE.GLD'];
  const anchor0 = E3.cm['TSE.GLD'].spot;
  b.mid = anchor0 * 1.02;
  const s0 = E3.stk['RHODES'].price;
  E3.fx18.book['RHODES'].mid = s0 * 1.02;
  E3.fx18Day(E3);
  ok('期货官方价被推高', E3.cm['TSE.GLD'].spot > anchor0, anchor0 + ' -> ' + E3.cm['TSE.GLD'].spot);
  ok('单日冲击 ≤2%', E3.cm['TSE.GLD'].spot <= anchor0 * 1.0201);
  ok('股票官方价被推高', E3.stk['RHODES'].price > s0);
}

console.log('\n=== 5. 玩家大额成交 → 盘面新闻 ===');
{
  const E4 = mk(13);
  E4.fx18init();
  const news0 = E4.news.length;
  E4.fx18Consume('TSE.GLD', 'buy', 4000);        // 名义额 > 15 万
  E4.fx18.playerVol['TSE.GLD'] = 200000;
  E4.fx18.book['TSE.GLD'].prev = E4.fx18.book['TSE.GLD'].mid * 0.998;
  E4.fx18Day(E4);
  ok('生成盘面新闻', E4.news.length > news0, String(E4.news.length - news0));
  const n = E4.news[E4.news.length - 1];
  ok('新闻类别为盘面', n && n.cat === '盘面', n && n.cat);
  ok('新闻带方向', n && (n.dir === 1 || n.dir === -1), n && String(n.dir));
}

console.log('\n=== 6. 现货交易走订单簿 ===');
{
  const E5 = mk(17);
  E5.fx18init();
  for (let i = 0; i < 6; i++) { E5.fx18.lastMs = 0; E5.fx18Micro(); }
  const bookMid = E5.fx18.book['sp:SPOT.AU'].mid;
  const px = E5.spot18Px('SPOT.AU', 5, false);
  ok('现货报价来自盘口', px > bookMid, px + ' vs ' + bookMid);
  const mid0 = E5.fx18.book['sp:SPOT.AU'].mid;
  const r = E5.spot18Buy('SPOT.AU', 5);
  ok('市价买入成功', r.ok, r.msg);
  ok('买入后盘口中价变化', E5.fx18.book['sp:SPOT.AU'].mid !== mid0);
  ok('库存入账', E5.spot18Held('SPOT.AU') === 5);
}

console.log('\n=== 7. 条件单 ===');
{
  const E6 = mk(19);
  E6.fx18init();
  const b = E6.fx18.book['sp:SPOT.AU'];
  const ask = b.asks[0].p;
  const r = E6.fx18Order('SPOT.AU', 'buy', ask * 1.05, 2);
  ok('挂条件单', r.ok, r.msg);
  ok('挂单在列表里', E6.fx18.orders.filter(o => o.state === 'open').length === 1);
  E6.fx18.lastMs = 0; E6.fx18Micro();
  ok('到价自动成交', E6.spot18Held('SPOT.AU') === 2);
  ok('成交后移出挂单', E6.fx18.orders.filter(o => o.state === 'open').length === 0);
  const r2 = E6.fx18Order('SPOT.AU', 'buy', 1, 1);
  ok('低价单不成交', r2.ok && E6.spot18Held('SPOT.AU') === 2);
  ok('撤单', E6.fx18Cancel(r2.id).ok && E6.fx18.orders.length === 0);
}

console.log('\n=== 8. 存档往返 ===');
{
  const E7 = mk(23);
  E7.fx18init();
  E7.fx18Order('SPOT.AU', 'buy', 1, 1);
  E7.fx18Consume('SPOT.AU', 'buy', 3);
  for (let i = 0; i < 5; i++) { E7.fx18.lastMs = 0; E7.fx18Micro(); }
  const mid = E7.fx18.book['sp:SPOT.AU'].mid;
  const js = E7.serialize();
  ok('存档含 fx18', js.indexOf('fx18') >= 0);
  const E8 = window.BakerEngine.fromJSON(js);
  E8.spot18init && E8.spot18init();
  E8.fx18init();
  ok('挂单恢复', E8.fx18.orders.filter(o => o.state === 'open').length === 1);
  ok('盘口中价恢复', near(E8.fx18.book['sp:SPOT.AU'].mid, mid, 1e-6), E8.fx18.book['sp:SPOT.AU'].mid + ' vs ' + mid);
  ok('品种表重建', Object.keys(E8.fx18.by).length === 28);
}

console.log('\n=== 9. 不破坏原有回合 ===');
{
  const E9 = mk(29);
  E9.fx18init();
  const t0 = E9.turn;
  for (let i = 0; i < 3; i++) { E9.fx18.lastMs = 0; E9.fx18Micro(); }
  ok('盘口 tick 不推进回合', E9.turn === t0);
  const r = E9.advance({ days: 1 });
  ok('advance 仍正常', E9.turn === t0 + 1 || r);
}

console.log('');
if (fail) { console.log('FAILED ' + fail + ' 项'); process.exit(1); }
console.log('ALL OK');
