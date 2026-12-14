/* 剧情模式 2.0 · 增量接口测试（保证金口径 / 放宽结局 / 跨模式联动） */
'use strict';
const path = require('path');

global.window = global;
require(path.join(__dirname, '..', 'web', 'engine-story2.js'));
require(path.join(__dirname, '..', 'web', 'story2-bridge.js'));
const S2 = global.BakerStory2;
const Bridge = global.BakerStory2Bridge;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}

/* ── 桩数据：五个结局 + 兜底 ── */
global.BAKER_STORY2 = {
  title: '增量测试',
  starts: [
    { id: 'mortgage', name: '押上铺面', cash: 50000, debt: 0, act: 1 }
  ],
  acts: [{ id: 1, name: '第一幕', turns: [1, 8] }],
  scenes: [
    {
      id: 'X01', act: 1, turn: 1, once: true, title: '试手',
      text: ['账上 {cash}，一手要 {qty:TSE.ORG} 手才够。'],
      choices: [
        { t: '超额下单', do: { op: 'trade', code: 'TSE.ORG', dir: 1, lots: 999 } },
        { t: '正常下单', do: { op: 'trade', code: 'TSE.ORG', dir: 1, lots: 2 } }
      ]
    }
  ],
  endings: [
    { id: 'A', name: '无声的庄家', when: { clue: [4, 99], rep: [70, 100], risk: [0, 39] }, text: ['A'] },
    { id: 'B', name: '带血的仓位', when: { rep: [70, 100], risk: [40, 100] }, text: ['B'] },
    { id: 'C', name: '断贷', when: { risk: [70, 100], debt: [1, 1e9] }, text: ['C'] },
    { id: 'D', name: '另一种收盘', when: { trust: [60, 100], clue: [0, 2] }, text: ['D'] },
    { id: 'E', name: '清算日', when: { debt: [1, 1e9], clue: [3, 99], rep: [0, 49] }, text: ['E'] },
    { id: 'F', name: '城门口的火', when: {}, text: ['F'] }
  ]
};

function makeEngine(cash) {
  const calls = [];
  return {
    turn: 1, cash: cash === undefined ? 50000 : cash, startCash: cash === undefined ? 50000 : cash, calls,
    cm: {
      'TSE.ORG': { code: 'TSE.ORG', name: '固原岩', spot: 330, prevSpot: 328, truth: 330, exps: [10, 20, 30] }
    },
    trade(code, dir, lots, tif) { calls.push(['trade', code, dir, lots]); return { ok: true, msg: '成交' }; },
    tradeStock() { return { ok: true }; },
    placeOrder() { return { ok: true }; },
    positionValue() { return 0; },
    i196Sign() { return { ok: true }; },
    i195Buy() { return { ok: true }; },
    i197Add(kind, label) { calls.push(['tipoff', kind, label]); return [{ id: 'd1' }]; }
  };
}

/* 1. 保证金口径：一手 = spot × 10 × 0.12 = 396，50000 现金 → 126 手 */
let E = makeEngine(50000);
S2.ensure(E, 'mortgage');
const perLot = 330 * 10 * 0.12;
const q = S2.qtyOf(E, 'TSE.ORG');
ok('qtyOf 按保证金折算', q === Math.floor(50000 / perLot), { got: q, want: Math.floor(50000 / perLot) });
ok('qtyOf 与 qty 同实现', S2.qty(E, 'TSE.ORG') === q, { a: S2.qty(E, 'TSE.ORG'), b: q });
ok('qtyOf 不是按现价（否则会是 15）', q !== Math.floor(50000 / (330 * 10)), q);

/* 2. 超量下单被拦 */
const sc = global.BAKER_STORY2.scenes[0];
const over = S2.apply(E, sc, 0);
ok('超量下单被拒绝', over.ok === false, over);
ok('拒绝原因写明保证金不足', /保证金不足/.test(String(over.why || over.reply || '')), over);
ok('why 透传失败原因', over.why === '保证金不足', over.why);
ok('被拒绝时没有真的下单', !E.calls.some(c => c[0] === 'trade'), E.calls);

/* 3. 正常下单仍然通过 */
E = makeEngine(50000); S2.ensure(E, 'mortgage');
const fine = S2.apply(E, sc, 1);
ok('正常手数成交', fine.ok === true, fine);
ok('成功时 why 为空', fine.why === '', fine.why);
ok('成交手数正确', E.calls.some(c => c[0] === 'trade' && c[3] === 2), E.calls);

/* 3b. 现金不足也要透传 why（op.cash 负值超过现金） */
const scCash = {
  id: 'X02', act: 1, turn: 1, title: '付账',
  choices: [{ t: '付一大笔', do: { op: 'cash', amt: -999999 } }]
};
E = makeEngine(1000); S2.ensure(E, 'mortgage');
const noCash = S2.apply(E, scCash, 0);
ok('现金不足被拦', noCash.ok === false, noCash);
ok('现金不足透传 why', noCash.why === '现金不足', noCash.why);

/* 3c. 未就绪动作也有 why，供界面直接显示 */
const scNotReady = {
  id: 'X03', act: 1, turn: 1, title: '买情报',
  choices: [{ t: '打听', do: { op: 'intel', kind: 'data' } }]
};
E = makeEngine(50000); S2.ensure(E, 'mortgage'); delete E.i195Buy;
const noSys = S2.apply(E, scNotReady, 0);
ok('未就绪动作被拦', noSys.ok === false, noSys);
ok('未就绪透传 why', noSys.why === '情报系统未就绪', noSys.why);

/* 4. 放宽结局：clue4 / rep65 / risk45 / trust50 原本落到 F，放宽后命中 A */
E = makeEngine(50000); S2.ensure(E, 'mortgage');
E.s2.clue = 4; E.s2.rep = 65; E.s2.risk = 45; E.s2.trust = 50;
const strictHit = S2.evalEnding ? S2.evalEnding(E) : null;
ok('放宽后命中 A 而不是 F', strictHit && strictHit.id === 'A', strictHit && strictHit.id);

/* 5. 原条件仍优先：rep 75 / risk 45 应直接命中 B（不放宽也中） */
E = makeEngine(50000); S2.ensure(E, 'mortgage');
E.s2.rep = 75; E.s2.risk = 45; E.s2.clue = 1; E.s2.trust = 10;
const bHit = S2.evalEnding(E);
ok('原条件优先命中 B', bHit && bHit.id === 'B', bHit && bHit.id);

/* 6. legacy 导出 */
E = makeEngine(50000); S2.ensure(E, 'mortgage');
E.s2.rep = 40; E.s2.risk = 30; E.s2.trust = 20; E.s2.clue = 7;
const lg = S2.legacy(E, E.s2);
ok('legacy 返回暗值', lg && lg.rep === 40 && lg.clue === 7, lg);
ok('legacy 带把柄数组', Array.isArray(lg.dirt), lg && typeof lg.dirt);

/* 7. bridge：信誉折算 + 幂等 */
E = makeEngine(50000); S2.ensure(E, 'mortgage');
E.i196 = { rep: 10 };
E.i197 = { items: [] };
E.s2.rep = 40; E.s2.clue = 7;
const r1 = Bridge.apply(E, E.s2);
ok('bridge 折算信誉 rep/4', E.i196.rep === 20, E.i196.rep);
ok('bridge 写入把柄', E.i197.items.length === 1, E.i197.items.length);
ok('bridge 标记已转移', E.s2.transferred === true);
const before = E.i196.rep;
Bridge.apply(E, E.s2);
ok('bridge 幂等（不重复加）', E.i196.rep === before, E.i196.rep);

/* 8. bridge 降级：没有把柄容器也不炸 */
E = makeEngine(50000); S2.ensure(E, 'mortgage');
E.s2.rep = 40;
let crashed = false, r2 = null;
try { r2 = Bridge.apply(E, E.s2); } catch (e) { crashed = true; }
ok('缺少 i197 时不抛异常', !crashed);
ok('降级时回报 skipped', r2 && (r2.skipped === 'no-dirt-slot' || r2.ok === true), r2);

/* 9. 合同时点：品种当期已无报价（下市/停牌）→ 判「合同已到期」，不扣钱、不下签单 */
const scContract = {
  id: 'X04', act: 1, turn: 1, title: '签长协',
  choices: [
    { t: '签一份', do: { op: 'contract', code: 'TSE.ORG', qty: 10, price: 330, days: 30 } }
  ]
};
E = makeEngine(50000); S2.ensure(E, 'mortgage');
let signCalls = 0;
E.i196 = { seq: 1, pool: { turn: 1, list: [] }, contracts: [] };
E.i196Contracts = () => [];
E.i196Codes = () => ['TSE.GLD'];
E.i196SpotOf = () => 0;                    // 固原岩已下市：没有当期报价 → 合同过期
E.i196Sign = () => { signCalls++; return { ok: true, msg: '签下' }; };
const expired = S2.apply(E, scContract, 0);
ok('合同过期被拒', expired.ok === false, expired);
ok('合同过期判定 why', expired.why === '合同已到期', expired.why);
ok('合同过期不扣钱', E.cash === 50000, E.cash);
ok('合同过期不下签单', signCalls === 0, signCalls);

/* 9b. 品种有效但本回合没挂出 → 补挂一份当期合同再签，期限按 days 落 */
E = makeEngine(50000); S2.ensure(E, 'mortgage');
let signedId = null;
E.i196 = { seq: 7, pool: { turn: 1, list: [] }, contracts: [] };
E.i196Contracts = () => [];
E.i196Codes = () => ['TSE.ORG'];
E.i196SpotOf = () => 330;
E.i196NameOf = () => '固原岩';
E.i196Sign = function (id) {
  signedId = id;
  this.i196.contracts.push({ id: id, code: 'TSE.ORG', due: 99 });
  return { ok: true, msg: '签下' };
};
const signed = S2.apply(E, scContract, 0);
ok('补挂后合同签成', signed.ok === true, signed);
ok('补挂后签的是合约 id 而不是品种 code', signedId === 'C7', signedId);
ok('补挂合同 30 天期限', E.i196.contracts[0] && E.i196.contracts[0].due === 31, E.i196.contracts[0]);

/* 10. 情报时点：货架没有这一类 → 判「情报已下架」，不扣钱 */
const scIntel = {
  id: 'X05', act: 1, turn: 1, title: '买数据',
  choices: [{ t: '买一份', do: { op: 'intel', kind: 'data' } }]
};
E = makeEngine(50000); S2.ensure(E, 'mortgage');
let buyCalls = 0;
E.i195Shelf = () => [];
E.i195Buy = () => { buyCalls++; return { ok: true }; };
const offShelf = S2.apply(E, scIntel, 0);
ok('情报下架被拒', offShelf.ok === false, offShelf);
ok('情报下架判定 why', offShelf.why === '情报已下架', offShelf.why);
ok('情报下架不扣钱', E.cash === 50000, E.cash);
ok('情报下架不下单', buyCalls === 0, buyCalls);

/* 10b. 货架有这一类 → 按货架 id 买（不再把 kind 当 id） */
E = makeEngine(50000); S2.ensure(E, 'mortgage');
let boughtId = null;
E.i195Shelf = () => [{ id: 'i12', kind: 'data', ask: 300, text: '排产表' }];
E.i195Buy = function (id) { boughtId = id; return { ok: true, msg: '买到' }; };
const onShelf = S2.apply(E, scIntel, 0);
ok('货架有货则买入成功', onShelf.ok === true, onShelf);
ok('买入用的是货架 id', boughtId === 'i12', boughtId);

/* 10c. 现金预检：报价超过现金 → 现金不足，且不动钱 */
E = makeEngine(100); S2.ensure(E, 'mortgage');
E.cash = 100;
E.i195Shelf = () => [{ id: 'i13', kind: 'data', ask: 300 }];
E.i195Buy = () => ({ ok: true });
const shortCash = S2.apply(E, scIntel, 0);
ok('情报现金不足被拒', shortCash.ok === false && shortCash.why === '现金不足', shortCash.why);
ok('情报现金不足不动钱', E.cash === 100, E.cash);

/* 11. 真实数据层：回血路径可达 + 时点字段齐全（临时换掉桩数据，末尾还原） */
const stubData = global.BAKER_STORY2;
require(path.join(__dirname, '..', 'web', 'data-story2.js'));
const REAL = global.BAKER_STORY2;
ok('真实数据加载', !!(REAL && Array.isArray(REAL.scenes) && REAL.scenes.length > 40), REAL && REAL.scenes.length);

const byId = {};
(REAL.scenes || []).forEach(s => { byId[s.id] = s; });
function healChoice(id) {
  const s = byId[id], out = [];
  ((s && s.choices) || []).forEach(c => {
    const ops = Array.isArray(c.do) ? c.do : (c.do ? [c.do] : []);
    ops.forEach(o => { if (o && o.op === 'cash' && Number(o.amt) > 0) out.push(c); });
  });
  return out;
}
const h1 = healChoice('a5-02'), h2 = healChoice('a5-06');
ok('末幕有两条回血选项（a5-02 / a5-06）', h1.length >= 1 && h2.length >= 1, { a502: h1.length, a506: h2.length });
ok('回血选项在末幕', byId['a5-02'] && byId['a5-02'].act === 5 && byId['a5-06'].act === 5, null);
E = makeEngine(0); S2.ensure(E, 'mortgage'); E.cash = 0;
const healA = S2.apply(E, byId['a5-02'], byId['a5-02'].choices.indexOf(h1[0]));
ok('a5-02 回血把钱加回账上', healA.ok === true && E.cash === 7000, { cash: E.cash, r: healA });
E = makeEngine(0); S2.ensure(E, 'mortgage'); E.cash = 0;
const healB = S2.apply(E, byId['a5-06'], byId['a5-06'].choices.indexOf(h2[0]));
ok('a5-06 回血把钱加回账上', healB.ok === true && E.cash === 9000, { cash: E.cash, r: healB });

/* 11b. 数据卫生：合同都带期限、情报 kind 都是真值、结局 A/D 可达 */
let badContract = [], badIntel = [];
(REAL.scenes || []).forEach(s => {
  ((s.choices) || []).forEach(c => {
    const ops = Array.isArray(c.do) ? c.do : (c.do ? [c.do] : []);
    ops.forEach(o => {
      if (!o) return;
      if (o.op === 'contract' && !(Number(o.days) > 0)) badContract.push(s.id + ':' + o.code);
      if (o.op === 'intel' && ['rumor', 'data', 'ledger', 'relation'].indexOf(String(o.kind)) < 0) badIntel.push(s.id + ':' + o.kind);
    });
  });
});
ok('合同动作都写了 days', badContract.length === 0, badContract.slice(0, 5));
ok('情报 kind 都是货架真值', badIntel.length === 0, badIntel.slice(0, 5));
const endD = (REAL.endings || []).filter(e => e.id === 'D')[0];
const endA = (REAL.endings || []).filter(e => e.id === 'A')[0];
ok('D 线不再要求「零线索」', endD && endD.when && endD.when.clue && endD.when.clue[1] >= 40, endD && endD.when);
ok('A 线要求足够线索', endA && endA.when && endA.when.clue && endA.when.clue[0] >= 40, endA && endA.when);
global.BAKER_STORY2 = stubData;

console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK') + ' (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')');
process.exit(fail ? 1 : 0);
