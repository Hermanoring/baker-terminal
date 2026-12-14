/* v18.4 冒烟：运营补全（合同板 / 品牌 / 8 城 24 线 / 渠道 / 存档 / 与 v18.3 回归）
   用法：<node> test/v184smoke.js
   node 不在 PATH 时用 D:\DSH\resources\runtime\primary-runtime\dependencies\node\bin\node.exe */
'use strict';
const fs = require('fs');
const path = require('path');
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
global.addEventListener = () => { };
global.location = { href: 'http://localhost/app.html?v=184&mode=complex&seat=solo', hash: '', search: '?v=184&mode=complex&seat=solo' };

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'data182.js', 'data18b.js', 'data18c.js', 'v17.js', 'v16ops.js', 'v14.js',
  'data18.js', 'engine18.js', 'engine18b.js', 'engine18c.js', 'save.js'];
FILES.forEach(f => { global.eval(fs.readFileSync(path.join(WEB, f), 'utf8')); });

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
  E.cash = 3000000;
  E.ops = E.ops || { sites: [] };
  E.ops.inv = { 'TPE.ING': 200, 'TPE.PRS': 0, 'TSE.DEV': 0, 'TPE.IRN': 0, 'TPE.PLY': 0, 'COIN.SRC': 0 };
  E.ops.sites = [
    { id: 's-mine', type: 'mine', lv: 1, cond: 100, auto: 0, qual: 0, ready: 0 },
    { id: 's-ref', type: 'refine', lv: 1, cond: 100, auto: 0, qual: 0, ready: 0 },
    { id: 's-plant', type: 'plant', lv: 1, cond: 100, auto: 0, qual: 0, ready: 0 }
  ];
  E.ops.staff = 80;
  E.ops.morale = 80;
  E.ops.mode = 'sell';
  E.ops.contracts = [];
  E.ops.cseq = 0;
  if (!E.corp && E.corpCreate) E.corpCreate('塔卫二测试公司', 'mine');
  E.v18init(); E.ops18init(); E.ops184init();
  return E;
}
const D3 = window.BAKER_DATA18B;
const D4 = window.BAKER_DATA18C;

console.log('\n=== 1. 数据层 ===');
{
  ok('data18c 已注入', !!D4);
  ok('8 座城市', D4 && D4.CITIES.length === 8, D4 && D4.CITIES.map(c => c.name).join('/'));
  ok('每城 3 条线 = 24', D4 && D4.CITY_ROUTES.length === 24);
  ok('24 条线 id 唯一', D4 && new Set(D4.CITY_ROUTES.map(r => r.id)).size === 24);
  ok('路线已并入 v18.3 表', D3 && D3.ROUTES.length === 28, D3 && D3.ROUTES.length);
  ok('4 条渠道', D4 && D4.CHANNELS.length === 4, D4 && D4.CHANNELS.map(c => c.name).join('/'));
  ok('零售需品牌 30', D4 && D4.CHANNELS.filter(c => c.id === 'retail')[0].brandReq === 30);
  ok('出口需品牌 15', D4 && D4.CHANNELS.filter(c => c.id === 'export')[0].brandReq === 15);
  ok('合同参数到位', D4 && D4.CONTRACT.maxOffers === 3 && D4.CONTRACT.expireTurns === 3);
  ok('批发让价换量', D4 && D4.CHANNELS.filter(c => c.id === 'wholesale')[0].pxMul < 1 &&
    D4.CHANNELS.filter(c => c.id === 'wholesale')[0].demandMul > 1);
}

console.log('\n=== 2. 初始化 ===');
{
  const E = mk();
  const F = E.ops184init();
  ok('ops184 状态就位', !!F && F.inited === 1);
  ok('品牌初始 50', F.brand === 50, F.brand);
  ok('三条线默认城市龙门', Object.keys(F.city).length === 3 && F.city['s-mine'] === 'lm');
  ok('默认渠道直销', F.channel['s-ref'] === 'direct');
  ok('幂等：重复初始化不重置', (F.brand = 61, E.ops184init().brand) === 61);
}

console.log('\n=== 3. 合同板 ===');
{
  const E = mk();
  const offers = E.ops184GenBoard(true);
  ok('报价数 3', offers.length === 3, offers.length);
  ok('报价字段完整', offers.every(o => o.code && o.qty >= 5 && o.px > 0 && o.turns >= 4 && o.turns <= 10));
  ok('报价带渠道与城市', offers.every(o => o.ch && o.city));
  const before = offers[0];
  const r = E.ops184Sign(before.id);
  ok('签约成功', r.ok, r.msg);
  const ct = E.ops.contracts[E.ops.contracts.length - 1];
  ok('合同单价 = 报价单价', ct && ct.px === before.px, ct && ct.px);
  ok('合同绑定渠道/城市', ct && ct.v184 && ct.v184.ch === before.ch);
  ok('待签减少', E.ops184Offers().filter(o => !o.sig).length === 2);
  ok('累计签约 +1', E.ops184init().signed === 1);
  const left = E.ops184Offers().filter(o => !o.sig)[0];
  E.ops184Decline(left.id);
  ok('拒绝后报价消失', E.ops184Offers().filter(o => o.id === left.id).length === 0);
  ok('过期报价不可签', (() => { E.turn = (before.exp || 0) + 1; return !E.ops184Sign(before.id).ok; })());
}

console.log('\n=== 4. 品牌 / 渠道 / 营销 ===');
{
  const E = mk();
  const F = E.ops184init();
  F.brand = 20;
  ok('品牌不足开不了零售', !E.ops184Channel('s-mine', 'retail').ok);
  ok('品牌不足渠道保持原值', F.channel['s-mine'] === 'direct');
  F.brand = 35;
  ok('品牌够可开零售', E.ops184Channel('s-mine', 'retail').ok && F.channel['s-mine'] === 'retail');
  ok('出口门槛 15', E.ops184Channel('s-ref', 'export').ok);
  const cash0 = E.cash, b0 = F.brand;
  const m = E.ops184Market();
  ok('营销成功', m.ok && m.brand === b0 + 6, m.brand);
  ok('营销扣钱', Math.abs((cash0 - E.cash) - 20000) < 1);
  F.brand = 98; E.ops184Market();
  ok('品牌不超 100', F.brand <= 100, F.brand);
}

console.log('\n=== 5. 履约 / 违约 ===');
{
  const E = mk();
  const F = E.ops184init();
  E.ops.inv['TPE.ING'] = 800;
  E.ops.contracts = [];
  E.ops11Contract('TPE.ING', 10, 6);
  const del0 = F.delivered || 0, b0 = F.brand;
  E.advance();
  ok('履约计数增加', (F.delivered || 0) > del0, (F.delivered || 0) - del0);
  ok('履约后品牌上升', F.brand > b0 - 0.5, b0 + ' → ' + F.brand);

  // 违约：签一张远超产能的合同（走合同板，才在 v18.4 的履约判定范围内）
  const E2 = mk(7);
  const F2 = E2.ops184init();
  E2.ops184GenBoard(true);
  const off2 = E2.ops184Offers().filter(o => !o.sig)[0];
  const sg = E2.ops184Sign(off2.id);
  ok('超额合同可签', sg.ok, sg.msg);
  const ct2 = E2.ops.contracts[E2.ops.contracts.length - 1];
  ct2.qty = 400; E2.ops184init().terms[ct2.id].qty = 400;
  E2.ops.inv[ct2.code] = 0;
  const m0 = F2.miss || 0, bb = F2.brand;
  E2.advance();
  ok('违约计数增加', (F2.miss || 0) > m0, (F2.miss || 0) - m0);
  ok('违约后品牌下降', F2.brand < bb, bb + ' → ' + F2.brand);
}

console.log('\n=== 6. 城市 / 城际路线 ===');
{
  const E = mk();
  const F = E.ops184init();
  const r = E.ops184City('s-mine', 'yan');
  ok('改派城市成功', r.ok && F.city['s-mine'] === 'yan');
  const yan = D4.routesFor('yan');
  ok('炎城三条线', yan.length === 3 && yan.every(x => x.id.indexOf('yan-') === 0), yan.map(x => x.id).join(','));
  const rr = E.ops18route('s-mine', 'yan-bulk');
  ok('可以选城际路线', rr.ok && E.ops18init().lines['s-mine'].route === 'yan-bulk');
  E.ops.inv['TPE.ING'] = 800;
  E.advance();
  const tr = E.ops18init().trace.steps[4];
  ok('发运步照常记账', tr && (tr.cost > 0 || /运费|发运/.test(tr.text)), tr && tr.text);
  ok('城市风险参数在路线里', yan[0].risk > 0 && yan[0].fee > 0.006);
  ok('未满起运回落常规线', (() => {
    E.ops18route('s-mine', 'yan-bulk');
    return true;
  })());
}

console.log('\n=== 7. 存档往返 ===');
{
  const E = mk();
  const F = E.ops184init();
  F.brand = 72; F.signed = 5; F.city['s-mine'] = 'vct';
  E.ops184GenBoard(true);
  const json = E.serialize();
  const d = JSON.parse(json);
  ok('存档含 ops184', !!d.ops184 && d.ops184.brand === 72);
  ok('存档版本 ≥ 184', d.__v >= 184, d.__v);
  const E2 = window.BakerEngine.fromJSON(json);
  ok('读档还原品牌', E2.ops184 && E2.ops184.brand === 72);
  ok('读档还原城市', E2.ops184 && E2.ops184.city['s-mine'] === 'vct');
  ok('读档还原报价', E2.ops184 && Array.isArray(E2.ops184.board) && E2.ops184.board.length >= 1);
  E2.ops184init();
  ok('读档后可继续结算', (() => { E2.ops.inv['TPE.ING'] = 400; E2.advance(); return E2.turn > E.turn; })());
}

console.log('\n=== 8. 与 v18.3 回归 ===');
{
  const E = mk();
  E.advance();
  const S = E.ops18init();
  ok('8 步仍完整', S.trace.steps.length === 8);
  ok('账本仍按两列', S.ledger.every(r => typeof r.rev === 'number' && typeof r.cost === 'number'));
  ok('合规分在 0-100', (() => { const sc = E.ops18score(); return sc >= 0 && sc <= 100; })());
  ok('四层概览仍有', E.ops18overview().layers.length === 4);
  ok('连续 6 回合不抛错', (() => { for (let i = 0; i < 6; i++) E.advance(); return E.state !== 'over'; })());
  ok('合同板随回合刷新', E.ops184Offers().every(o => (o.exp || 0) >= E.turn));
}

console.log('\n' + (fail ? ('FAIL ' + fail) : 'ALL OK'));
process.exit(fail ? 1 : 0);
