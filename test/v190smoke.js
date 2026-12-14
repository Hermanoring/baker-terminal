/* v19.0 城市经济冒烟：8 城 / 需求漂移 / 拥堵与仓储费 / 保险 / 港口事件 / 货损 / 存档
   用法：node test/v190smoke.js */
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
global.location = { href: 'http://localhost/app.html?v=19', hash: '', search: '?v=19&mode=complex&seat=solo' };

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'data182.js', 'data18b.js', 'data18c.js', 'data18s.js', 'data18f.js', 'data19.js',
  'v17.js', 'v16ops.js', 'v14.js', 'data18.js', 'engine18.js', 'engine18b.js', 'engine18c.js',
  'engine18s.js', 'engine18f.js', 'engine19.js'];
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
/* 直接喂一条“城市进货”：把龙门绑定到假产线，再以 rep.items 形式结算 */
function feed(E, units, city) {
  const F = E.ops184init();
  F.city['S1'] = city || 'lm';
  return E.ops19after({ items: [{ id: 'S1', sold: units, revenue: units * 120 }] });
}

console.log('=== 1. 初始结构 ===');
const E = mk();
const S = E.ops19init();
ok('8 座城市', Object.keys(S.c).length === 8, String(Object.keys(S.c).length));
const w0 = E.ops19world();
ok('世界视图 8 行', w0.rows.length === 8);
ok('初始需求指数 = 1', w0.rows.every(r => near(r.demand, 1, 1e-9)));
ok('初始库存 = 0', w0.rows.every(r => r.stock === 0));
ok('龙门是港口', w0.rows.find(r => r.id === 'lm').port === true);
ok('乌萨斯不是港口', w0.rows.find(r => r.id === 'ursus').port === false);

console.log('=== 2. 进货 / 消耗 / 拥堵 / 仓储费 ===');
E.turn = 5;
const cash0 = E.cash;
let r1 = feed(E, 100, 'lm');            // 龙门容量 120，100 全被吸收
let lm = E.ops19init().c.lm;
ok('库存被需求吸收清零', near(lm.stock, 0, 1e-9), 'stock=' + lm.stock);
ok('无拥堵费', near(r1.fees, 0, 1e-6), 'fees=' + r1.fees);
ok('需求指数发生漂移', !near(lm.d, 1, 1e-12), 'd=' + lm.d);

E.turn = 6;
let r2 = feed(E, 200, 'lm');            // 200 进货，消耗 120，剩 80，免费仓 66，超 14
lm = E.ops19init().c.lm;
ok('库存剩 70~82（需求指数吸收后）', lm.stock > 70 && lm.stock < 82, 'stock=' + lm.stock.toFixed(2));
ok('拥堵 > 0', lm.cong > 0.5, 'cong=' + lm.cong);
ok('产生拥堵+仓储费', r2.fees > 400, 'fees=' + r2.fees);
ok('现金被扣费', E.cash < cash0, (cash0 - E.cash).toFixed(1));
const cityRows = E.ops18init().ledger.filter(x => x.kind === 'city');
ok('账本写入 city 行', cityRows.length >= 1, 'rows=' + cityRows.length);

console.log('=== 3. 保险 ===');
E.turn = 7;
const ins = E.ops19ToggleIns('lm');
ok('投保成功', ins.ok && ins.ins === true);
E.ops19after({ items: [] });            // 空回合：保费按在库货值 0.8% 计
lm = E.ops19init().c.lm;
ok('在库时产生保费', lm.fee > 0 || lm.prem > 0, 'fee=' + lm.fee + ' prem=' + lm.prem);
const world1 = E.ops19world();
ok('世界视图标记已投保', world1.rows.find(r => r.id === 'lm').ins === true);
E.ops19ToggleIns('lm');
ok('退保后标记清零', E.ops19world().rows.find(r => r.id === 'lm').ins === false);

console.log('=== 4. 港口事件 ===');
E.ops19ForcePort('lm', 3);
lm = E.ops19init().c.lm;
ok('强制停航 3 回合', lm.down === 3);
const before = lm.down;
E.ops19after({ items: [] });
ok('停航倒计时递减', E.ops19init().c.lm.down === before - 1);
ok('日志含港口事件', E.ops19init().log.some(x => x.kind === 'port'));

console.log('=== 5. 货损与保险赔付 ===');
const E2 = mk(777);
E2.turn = 10;
E2.ops19ToggleIns('vict');
feed(E2, 400, 'vict');                  // 积压后在库，制造货损基数
E2.rand = () => 0;                      // 必触发货损
const lossBefore = E2.ops19init().total.loss;
E2.ops19after({ items: [] });
const lossIns = E2.ops19init().total.loss - lossBefore;
const E3 = mk(777);
E3.turn = 10;
E3.ops184init().city['S1'] = 'vict';
E3.ops19after({ items: [{ id: 'S1', sold: 400, revenue: 48000 }] });
E3.rand = () => 0;
const lossBefore2 = E3.ops19init().total.loss;
E3.ops19after({ items: [] });
const lossNo = E3.ops19init().total.loss - lossBefore2;
ok('无保险时发生货损', lossNo > 0, 'loss=' + lossNo);
ok('保险自担更少', lossIns < lossNo, 'ins=' + lossIns + ' no=' + lossNo);

console.log('=== 6. 存档往返 ===');
const json = E.serialize();
const parsed = JSON.parse(json);
ok('__v ≥ 190', parsed.__v >= 190, '__v=' + parsed.__v);
ok('序列化含 ops19', !!parsed.ops19 && !!parsed.ops19.c);
const E4 = window.BakerEngine.fromJSON(json);
E4.ops19init();
ok('还原 8 城', Object.keys(E4.ops19init().c).length === 8);
const w4 = E4.ops19world();
const w5 = E.ops19world();
ok('还原后库存一致', JSON.stringify(w4.rows.map(r => r.stock)) === JSON.stringify(w5.rows.map(r => r.stock)));

console.log('=== 7. 兼容（无 v19 存档） ===');
const E5 = mk(555);
delete E5.ops19;
const fresh = E5.ops19init();
ok('旧存档可补建 8 城', Object.keys(fresh.c).length === 8);
ok('v19 不改 ops18 结构', !!E5.ops18init().ledger);


console.log('=== 8. 城市面板渲染 ===');
// ui19 需要 document.getElementById，这里用一个最小假节点
const pane = { innerHTML: '' };
global.document.getElementById = (id) => (id === 'pane-city' ? pane : null);
global.eval(fs.readFileSync(path.join(WEB, 'ui19.js'), 'utf8'));
window.__baker = E;
window.BakerCity19.render(pane);
ok('面板渲染出 8 张城市卡', (pane.innerHTML.match(/v19-card/g) || []).length >= 8, 'cards=' + (pane.innerHTML.match(/v19-card/g) || []).length);
ok('面板含投保按钮', pane.innerHTML.indexOf('city-ins') >= 0);
ok('面板含需求指数', pane.innerHTML.indexOf('需求指数') >= 0);

console.log('=== 9. 其他版本不启用 ===');
const E6 = mk(999);
E6.ops19 = null;
global.location.search = '?v=185&mode=complex&seat=solo';
ok('v18.5 入口不建城市经济', E6.ops19init() === null);
ok('v18.5 入口 after 返回空', E6.ops19after({ items: [] }) === null);
ok('v18.5 入口不写 ops19', !E6.ops19);
global.location.search = '?v=19&mode=complex&seat=solo';
ok('v19 入口正常启用', !!E6.ops19init());
console.log(fail ? ('\nFAIL ' + fail) : '\nALL OK');
process.exit(fail ? 1 : 0);
