/* 剧情模式 2.0 引擎测试（不依赖真实剧情数据，用桩数据） */
'use strict';
const path = require('path');
const assert = require('assert');

global.window = global;
require(path.join(__dirname, '..', 'web', 'engine-story2.js'));
const S2 = global.BakerStory2;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? '  → ' + extra : '')); }
}

/* ── 桩数据 ── */
global.BAKER_STORY2 = {
  title: '测试残卷',
  starts: [
    { id: 'mortgage', name: '押上铺面', cash: 50000, debt: 0, act: 1 },
    { id: 'loan', name: '借来的船票', cash: 120000, debt: 70000, rate: 0.008, act: 1 },
    { id: 'courier', name: '空手的信使', cash: 8000, debt: 0, act: 1 }
  ],
  acts: [
    { id: 1, name: '第一幕 起', turns: [1, 8] },
    { id: 2, name: '第二幕 承', turns: [9, 18] }
  ],
  scenes: [
    {
      id: 'S01', act: 1, start: ['mortgage', 'loan'], turn: 1, maxTurn: 3, once: true,
      title: '开场', text: ['你有 {cash}，还有一张 {start} 的旧账单。'],
      choices: [
        {
          t: '买 2 手固原岩',
          hint: '账面会真的动',
          do: { op: 'trade', code: 'TSE.ORG', dir: 1, lots: 2 },
          fx: { flag: 'bought_ore', rep: 2 }
        },
        { t: '什么都不做', fx: { rep: -1 } }
      ]
    },
    {
      id: 'S02', act: 1, flag: 'bought_ore', turn: 1, once: true,
      title: '跟进', text: ['仓库里多了 {qty:TSE.ORG} 单位的货。'],
      choices: [{ t: '继续', fx: { risk: 4 } }]
    },
    {
      id: 'S03', act: 1, start: ['courier'], once: true,
      title: '信使', text: ['你没有钱，只有一双腿。'],
      choices: [{ t: '跑一趟', fx: { trust: 3, cash: 500 } }]
    },
    {
      id: 'S04', act: 2, turn: 9, once: true,
      title: '第二幕', text: ['水涨了。'],
      choices: [{ t: '借钱', do: { op: 'borrow', amt: 10000, rate: 0.01 }, fx: { clue: 2 } }]
    },
    {
      id: 'S05', act: 2, guard: { risk: [70, 100] }, turn: 9, once: true,
      title: '巡视', text: ['有人在查账。'],
      choices: [{ t: '认了', fx: { rep: -6 } }]
    }
  ],
  endings: [
    { id: 'E_RISK', name: { name: '裂缝' }.name || '裂缝', when: { risk: [60, 100] }, text: ['你被记住了。'] },
    { id: 'E_RICH', name: '账本上的名字', when: { cash: [200000, 1e9] }, text: ['钱留下了。'] },
    { id: 'E_END', name: '无声', text: ['故事结束。'] }
  ]
};

/* ── 桩引擎 ── */
function makeEngine() {
  const calls = [];
  return {
    turn: 1, cash: 50000, startCash: 50000, calls,
    cm: {
      'TSE.ORG': { code: 'TSE.ORG', name: '固原岩', spot: 275, prevSpot: 272, truth: 275, exps: [10, 20, 30] },
      'TSE.GLD': { code: 'TSE.GLD', name: '赤金', spot: 1080, prevSpot: 1075, truth: 1080, exps: [10, 20, 30] }
    },
    trade(code, dir, lots, tif) { calls.push(['trade', code, dir, lots]); return { ok: true, msg: '成交' }; },
    tradeStock(code, dir, lots, tif) { calls.push(['tradeStock', code, dir, lots]); return { ok: true }; },
    placeOrder(code, dir, lots, type, px) { calls.push(['order', code, dir, lots, type, px]); return { ok: true }; },
    positionValue() { return 0; },
    i196Sign(a, b, c) { calls.push(['sign', a, b, c]); return { ok: true }; },
    i195Buy(id) { calls.push(['intel', id]); return { ok: true }; },
    i197Add(kind, label) { calls.push(['tipoff', kind, label]); return { ok: true }; }
  };
}

/* 1. 开局与存档字段 */
let E = makeEngine();
const st = S2.ensure(E, 'loan');
ok('开局按 loan 设定现金', E.cash === 120000, E.cash);
ok('开局记录负债', st.debt === 70000, st.debt);
ok('开局利率写入', st.rate === 0.008, st.rate);
ok('ensure 幂等', S2.ensure(E, 'mortgage') === st);

/* 2. 场景筛选 */
ok('mortgage 首场景可出', !!S2.pick(E));
const cE = makeEngine(); cE.cash = 8000; cE.startCash = 8000;
S2.ensure(cE, 'courier');
const c1 = S2.pick(cE);
ok('courier 抽到自己的专属场景', c1 && c1.id === 'S03', c1 && c1.id);

E.turn = 3;
ok('maxTurn 边界内仍可出', S2.eligible(E, global.BAKER_STORY2.scenes[0]));
E.turn = 4;
ok('maxTurn 超限后不再出', !S2.eligible(E, global.BAKER_STORY2.scenes[0]));

/* 3. 选择落地：trade 真下单 */
E = makeEngine(); S2.ensure(E, 'mortgage');
const sc0 = global.BAKER_STORY2.scenes[0];
const r1 = S2.apply(E, sc0, 0);
ok('选择返回 ok', r1.ok === true, JSON.stringify(r1));
ok('trade 落到引擎（合约+方向+手数）', E.calls.some(c => c[0] === 'trade' && /^TSE\.ORG-D\d+$/.test(c[1]) && c[2] === 1 && c[3] === 2), JSON.stringify(E.calls));
ok('flag 写入', E.s2.flags.bought_ore === true);
ok('rep 累加', E.s2.rep === 2, E.s2.rep);
ok('场景记入 seen', E.s2.seen.S01 === true);
ok('历史留痕', E.s2.history.length === 1 && E.s2.history[0].id === 'S01' && E.s2.history[0].ch === 0);

/* 4. 动作失败不吞 fx */
const badE = makeEngine();
badE.trade = () => ({ ok: false, msg: '现金不足' });
S2.ensure(badE, 'mortgage');
const rb = S2.apply(badE, sc0, 0);
ok('动作失败被回报', rb.ok === false && /现金不足/.test(rb.reply), rb.reply);
ok('动作失败仍记 flag', badE.s2.flags.bought_ore === true);

/* 5. 守卫与第二幕 */
E = makeEngine(); S2.ensure(E, 'mortgage');
E.turn = 9; E.s2.risk = 72;
const g1 = S2.pick(E);
ok('guard 命中（risk 72）', g1 && g1.id === 'S05', g1 && g1.id);
E.s2.risk = 10;
const g2 = S2.pick(E);
ok('guard 未命中时跳过', g2 && g2.id !== 'S05', g2 && g2.id);

/* 6. 利息与强制平仓 */
E = makeEngine(); S2.ensure(E, 'loan');
const before = E.cash;
S2.tick(E);
ok('负债计息计入本金（不动现金）', E.cash === before, before + ' → ' + E.cash);
ok('负债增长', E.s2.debt > 70000, E.s2.debt);

/* 7. 结局判定 */
E = makeEngine(); S2.ensure(E, 'mortgage');
E.s2.risk = 80;
ok('风险结局优先', S2.finish(E) === 'E_RISK', S2.finish(E));
E = makeEngine(); S2.ensure(E, 'mortgage');
E.cash = 300000;
ok('财富结局命中', S2.finish(E) === 'E_RICH', S2.finish(E));
E = makeEngine(); S2.ensure(E, 'mortgage');
ok('兜底结局', S2.finish(E) === 'E_END', S2.finish(E));

/* 8. 账单与序列化 */
E = makeEngine(); S2.ensure(E, 'loan'); E.turn = 30; E.cash = 99000;
const bill = S2.bill(E);
ok('账单是二维数组', Array.isArray(bill) && bill.length >= 5 && Array.isArray(bill[0]), JSON.stringify(bill).slice(0, 60));
ok('账单含负债行', bill.some(r => /负债/.test(r[0])));

const E2 = makeEngine();
S2.ensure(E2, 'mortgage');
E2.s2.flags.x = 1; E2.s2.rep = 33; E2.s2.risk = 12;
const dump = JSON.parse(JSON.stringify({ s2: E2.s2 }));
const E3 = makeEngine();
S2.ensure(E3, 'courier');
E3.s2 = dump.s2;
ok('序列化回合一致', S2.debt(E3) === S2.debt(E2));
ok('序列化 flags 保留', E3.s2.flags.x === 1, JSON.stringify(E3.s2.flags));

/* 9. 文本占位符（引擎侧不渲染，只测数据完整） */
ok('数据契约：STARTS 字段齐', global.BAKER_STORY2.starts.every(s => s.id && s.name && typeof s.cash === 'number'));
ok('数据契约：结局有 id', global.BAKER_STORY2.endings.every(e => e.id));

console.log('\n' + (fail === 0 ? 'ALL OK' : fail + ' FAILED') + ' (' + pass + ' checks)');
process.exit(fail === 0 ? 0 : 1);
