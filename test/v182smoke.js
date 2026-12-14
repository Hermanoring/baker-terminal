/* v18.2 冒烟测试：四难度 / 教学分层 / 盈亏倍率 / 监察阈值 / 独立命名空间
   用法：<node> test/v182smoke.js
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
global.location = { href: 'http://localhost/app.html?v=182&dif=admin&mode=complex&seat=solo', hash: '', search: '?v=182&dif=admin&mode=complex&seat=solo' };
global.addEventListener = () => { };
global.URLSearchParams = URLSearchParams;

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'data182.js', 'v17.js', 'v16ops.js', 'v14.js',
  'data18.js', 'engine18.js', 'save.js'];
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
  return E;
}
const D182 = window.BakerData182;

console.log('\n=== 1. 数据层：四难度 ===');
{
  ok('data182 已注入', !!D182 && D182.DIFFS.length === 4, D182 && D182.DIFFS.map(d => d.id).join(','));
  const ids = D182.DIFFS.map(d => d.id);
  ok('id 齐全', ['admin', 'nasdaq', 'daa', 'reality'].every(x => ids.includes(x)));
  const A = D182.byId('admin'), N = D182.byId('nasdaq'), D = D182.byId('daa'), R = D182.byId('reality');
  ok('管理员参数', A.cashMul === 1.5 && A.profitMul === 1.25 && A.lossMul === 0.6 && A.susMul === 1.8, JSON.stringify([A.cashMul, A.profitMul, A.lossMul, A.susMul]));
  ok('纳斯达克为标准值', N.cashMul === 1 && N.profitMul === 1 && N.lossMul === 1 && N.susMul === 1);
  ok('大 A 更严', D.profitMul < 1 && D.lossMul > 1 && D.susMul < 1, JSON.stringify([D.profitMul, D.lossMul, D.susMul]));
  ok('面对现实锁定时间', R.realtimeLock === true && !A.realtimeLock && !N.realtimeLock && !D.realtimeLock);
  ok('未知难度返回 null', D182.byId('nope') === null);
}

console.log('\n=== 2. 教学分层 ===');
{
  const G = Array.from({ length: 13 }, (_, i) => ({ title: 'S' + i, body: 'b' + i }));
  const full = D182.guideFor('admin', G);
  const normal = D182.guideFor('nasdaq', G);
  const basic = D182.guideFor('daa', G);
  const real = D182.guideFor('reality', G);
  ok('管理员 13+2 步', full.length === 15, full.length);
  ok('纳斯达克 8+1 步', normal.length === 9, normal.length);
  ok('大 A 5+1 步', basic.length === 6, basic.length);
  ok('面对现实 5+1 步', real.length === 6, real.length);
  ok('管理员含词条全解', full.some(s => s.title === '词条全解'));
  ok('管理员含特权清单', full[full.length - 1].title === '管理员特权清单');
  ok('大 A 只有基础 5 步（+守则）', basic.filter(s => /^S\d/.test(s.title)).length === 5, basic.map(s => s.title).join('|'));
  ok('面对现实把时间警告放第一步', real[0].title.indexOf('时间不会停') >= 0, real[0].title);
  ok('basic 索引为 5 步', D182.teachSteps('daa').length === 5 && D182.teachSteps('nasdaq').length === 8);
  ok('原数组未被修改', G.length === 13);
}

console.log('\n=== 3. 盈亏倍率（settlePos 钩子） ===');
{
  const E = mk(8801);
  const fn = (pnl) => pnl > 0 ? pnl * 1.25 : pnl * 0.6;
  E.diffPnL = fn;
  const p = {
    id: 'T182-1', code: 'TSE.GLD', kind: 'fut', contract: 'TSE.GLD-D10', exp: 10,
    dir: 1, lots: 1, entry: 1000, margin: 120, fee: 0, turn: E.turn,
    tags: [], insider: false, tipId: null
  };
  E.positions.push(p);
  E.settlePos(p, 1100, 'manual');
  const gross = (1100 - 1000) * 1 * 10 - 1100 * 1 * 10 * 0.0012;
  ok('盈利 ×1.25', Math.abs(p.pnl - gross * 1.25) < 0.01, p.pnl.toFixed(2) + ' vs ' + (gross * 1.25).toFixed(2));
  const q = {
    id: 'T182-2', code: 'TSE.GLD', kind: 'fut', contract: 'TSE.GLD-D10', exp: 10,
    dir: 1, lots: 1, entry: 1000, margin: 120, fee: 0, turn: E.turn,
    tags: [], insider: false, tipId: null
  };
  E.positions.push(q);
  E.settlePos(q, 900, 'manual');
  const grossLoss = (900 - 1000) * 1 * 10 - 900 * 1 * 10 * 0.0012;
  ok('亏损 ×0.6', Math.abs(q.pnl - grossLoss * 0.6) < 0.01, q.pnl.toFixed(2) + ' vs ' + (grossLoss * 0.6).toFixed(2));
  /* 无钩子时保持原值（v18/v18.1 存档不受影响） */
  const E2 = mk(8802);
  const r = {
    id: 'T182-3', code: 'TSE.GLD', kind: 'fut', contract: 'TSE.GLD-D10', exp: 10,
    dir: 1, lots: 1, entry: 1000, margin: 120, fee: 0, turn: E2.turn,
    tags: [], insider: false, tipId: null
  };
  E2.positions.push(r);
  E2.settlePos(r, 1100, 'manual');
  ok('无难度钩子 = 原值', Math.abs(r.pnl - gross) < 0.01, r.pnl.toFixed(2));
}

console.log('\n=== 4. 监察阈值随难度收紧/放宽 ===');
{
  const A = mk(8803);
  A.susLimits = { warn: 180, fine: 360, ban: 540 };
  A.avoidedTax = 0;
  A.sus.insider = 150;
  const before = A.audits.length;
  A.checkSus();
  ok('管理员 150 监察值不立案', A.audits.length === before && !A._sus100, 'audits=' + (A.audits.length - before));
  A.sus.insider = 200;
  A.checkSus();
  const kindsA = A.audits.slice(before).map(a => a.kind);
  ok('管理员 200 只立案不罚款', kindsA.indexOf('立案') >= 0 && kindsA.indexOf('处罚') < 0, JSON.stringify(kindsA));
  A.sus.insider = 380;
  A.checkSus();
  ok('管理员 380 才罚款', A.audits.some(a => a.kind === '处罚'), JSON.stringify(A.audits.map(a => a.kind)));

  const D = mk(8804);
  D.susLimits = { warn: 55, fine: 110, ban: 165 };
  D.avoidedTax = 0;
  D.sus.insider = 120;
  D.checkSus();
  ok('大 A 120 触发处罚', D.audits.some(a => a.kind === '处罚'), JSON.stringify(D.audits.map(a => a.kind)));

  const B = mk(8805);
  B.susLimits = { warn: 55, fine: 110, ban: 165 };
  B.sus.insider = 200;
  B.checkSus();
  ok('大 A 200 触发禁入冻结', B.banCount === 1 && B.freezeUntil > B.turn && B.state === 'run', 'ban=' + B.banCount + ' freeze=' + B.freezeUntil);
  ok('禁入后持仓清空', B.positions.length === 0);

  const base = mk(8806);
  base.sus.insider = 95;
  base.checkSus();
  ok('默认阈值仍为 100（95 不立案）', !base._sus100);
  base.sus.insider = 130;
  base.checkSus();
  ok('默认阈值 130 立案', base._sus100 === true);
}

console.log('\n=== 5. 独立命名空间（按难度） ===');
{
  const SAVE = fs.readFileSync(path.join(WEB, 'save.js'), 'utf8');
  function loadSave(search) {
    const store = {
      _d: {},
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
      setItem(k, v) { this._d[k] = String(v); },
      removeItem(k) { delete this._d[k]; }
    };
    const sandbox = { console, URLSearchParams, localStorage: store, location: { search: search }, window: null };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(SAVE, sandbox);
    return sandbox.BakerSave;
  }
  const admin = loadSave('?mode=complex&seat=solo&v=182&dif=admin');
  const daa = loadSave('?mode=complex&seat=solo&v=182&dif=daa');
  const reality = loadSave('?mode=complex&seat=solo&v=182&dif=reality');
  const v181 = loadSave('?mode=complex&seat=solo');
  ok('管理员 NS', admin.NS === 'v182.complex.solo.std.admin', admin.NS);
  ok('大 A NS', daa.NS === 'v182.complex.solo.std.daa', daa.NS);
  ok('面对现实 NS', reality.NS === 'v182.complex.solo.std.reality', reality.NS);
  ok('v18.1 入口不受影响', v181.NS === 'v18.complex.solo.std', v181.NS);
  const keys = new Set([admin.key('auto'), daa.key('auto'), reality.key('auto'), v181.key('auto')]);
  ok('四个存档键互不冲突', keys.size === 4);
  ok('标签含难度', admin.label().indexOf('admin') >= 0 && reality.label().indexOf('reality') >= 0);
}

console.log('\n=== 6. 存档字段往返 ===');
{
  const E = mk(8807);
  E.diff = 'admin';
  E.diffApplied = true;
  E.susLimits = { warn: 180, fine: 360, ban: 540 };
  const E2 = window.BakerEngine.fromJSON(E.serialize());
  ok('diff 保存', E2.diff === 'admin');
  ok('diffApplied 保存', E2.diffApplied === true);
  ok('susLimits 保存', E2.susLimits && E2.susLimits.ban === 540, JSON.stringify(E2.susLimits));
}

console.log('\n=== 7. 管理员难度跑 120 回合 ===');
{
  const E = mk(8808);
  E.diff = 'admin';
  E.susLimits = { warn: 180, fine: 360, ban: 540 };
  E.diffPnL = (pnl) => pnl > 0 ? pnl * 1.25 : pnl * 0.6;
  let bad = null;
  for (let i = 0; i < 120; i++) {
    try { E.advance(); } catch (e) { bad = e; break; }
    if (E.state !== 'run') { bad = new Error('state=' + E.state); break; }
  }
  ok('120 回合无异常且 state=run', !bad, bad ? bad.message : 'turn=' + E.turn);
  ok('资金为有限数', Number.isFinite(E.cash), E.cash);
}

console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK'));
process.exit(fail ? 1 : 0);
