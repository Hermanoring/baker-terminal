/* 剧情模式 2.0 · v19.18 目标驱动推进自测（新增行为；回归见 test/story2.js 与 test/story2b.js）
 * 覆盖：数据契约 / 节点门控 / 节奏闸（gap、锚点、超时放行）/ 目标结算与奖励 /
 *      解锁事件 / 旧存档兼容 / 自由模式不受影响 / S2Goals 只读入口无副作用。
 */
'use strict';
const path = require('path');

global.window = global;

/* node 里没有 window.dispatchEvent：装一个收集器，验证 'baker:unlock' 事件与 detail */
const unlockEvents = [];
global.dispatchEvent = function (ev) {
  if (ev && ev.type === 'baker:unlock' && ev.detail) unlockEvents.push(ev.detail);
  return true;
};

require(path.join(__dirname, '..', 'web', 'engine-story2.js'));
const S2 = global.BakerStory2;
const G = global.S2Goals;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra === undefined ? '' : '  ← ' + JSON.stringify(extra))); }
}
function eq(name, a, b, extra) { ok(name + ' = ' + JSON.stringify(a), a === b, extra); }

/* ── 假引擎：只实现剧情 2.0 会碰到的那几个方法 ── */
function makeEngine(turn) {
  const E = {
    cash: 50000, turn: turn == null ? 1 : turn,
    cm: { 'TSE.GLD': { spot: 500, prevSpot: 500, truth: 500 } },
    stk: {}, positions: [], exps: [10, 15, 20], UNIT: 10, MARGIN: 0.12,
    positionValue() { return 0; },
    pushLog() { },
    trade(c, d, lots) {
      this.cash = Math.max(0, this.cash - 500 * 10 * 0.12 * lots);
      return { ok: true, msg: c + ' 成交 ' + lots + ' 手' };
    }
  };
  return E;
}

/* 选择一张安全选项（优先没有 do 的，避免假引擎缺系统导致 op 失败掩盖目标逻辑） */
function applySafe(E, sc) {
  let idx = 0;
  (sc.choices || []).forEach(function (c, i) {
    if (!idx && (!c.do || !c.do.length) && (!c.ops || !c.ops.length)) idx = i;
  });
  return { r: S2.apply(E, sc, idx), idx: idx };
}

require(path.join(__dirname, '..', 'web', 'data-story2.js'));
const D = global.BAKER_STORY2;

/* ══════════ 1. 数据契约 ══════════ */
ok('数据：五幕 90 回合收口', D.acts.length === 5 && D.acts[4].to === 90 && D.total === 90);
ok('数据：幕区间首尾相接 1-18/19-36/37-54/55-72/73-90',
  D.acts.map(function (a) { return a.from + '-' + a.to; }).join(',') === '1-18,19-36,37-54,55-72,73-90',
  D.acts.map(function (a) { return a.from + '-' + a.to; }));
ok('数据：每幕目标 2-3 个', D.acts.every(function (a) { return a.goals.length >= 2 && a.goals.length <= 3; }),
  D.acts.map(function (a) { return a.goals.length; }));
ok('数据：目标 id 全局唯一', (function () {
  const ids = [];
  D.acts.forEach(function (a) { a.goals.forEach(function (g) { ids.push(g.id); }); });
  return ids.length === 14 && new Set(ids).size === 14;
})());
ok('数据：目标都有 desc / kind / need', D.acts.every(function (a) {
  return a.goals.every(function (g) { return g.id && g.kind && g.desc && g.need > 0; });
}));
ok('数据：解锁面板都在白名单里', (function () {
  const allow = ['ops', 'spot', 'kline', 'fx', 'city', 'macro', 'world', 'media', 'fc', 'chan', 'books', 'risk', 'co', 'factory', 'log'];
  return D.acts.every(function (a) { return a.unlock.length && a.unlock.every(function (p) { return allow.indexOf(p) >= 0; }); });
})(), D.acts.map(function (a) { return a.unlock; }));
eq('数据：15 个节点', D.nodes.length, 15);
ok('数据：53 个场景全部挂到存在的节点上', D.scenes.length === 53 && D.scenes.every(function (sc) {
  return sc.node && D.nodes.some(function (n) { return n.id === sc.node; });
}));
ok('数据：每个节点都有场景', D.nodes.every(function (n) { return n.scenes.length > 0; }),
  D.nodes.map(function (n) { return n.id + ':' + n.scenes.length; }));
ok('数据：节点锚点升序且相邻间隔 ≥6 回合', D.nodes.every(function (n, i) {
  return i === 0 || (n.at > D.nodes[i - 1].at && n.at - D.nodes[i - 1].at >= 6);
}), D.nodes.map(function (n) { return n.at; }));
ok('数据：场景的 when.turn 与节点锚点一致', D.scenes.every(function (sc) {
  const n = D.nodes.filter(function (x) { return x.id === sc.node; })[0];
  return n && sc.when && sc.when.turn === n.at;
}));
ok('数据：每幕决策节点 1 个（首幕 2 个：开场 + 首笔交易后）', (function () {
  const cnt = {};
  D.nodes.forEach(function (n) { if (n.kind === 'decision') cnt[n.act] = (cnt[n.act] || 0) + 1; });
  return cnt[1] === 2 && cnt[2] === 1 && cnt[3] === 1 && cnt[4] === 1 && cnt[5] === 1;
})());
ok('数据：节点 goals 都能在所属幕里找到', D.nodes.every(function (n) {
  const act = D.acts.filter(function (a) { return a.id === n.act; })[0];
  return act && n.goals.every(function (id) { return act.goals.some(function (g) { return g.id === id; }); });
}));
ok('数据：prev 节点都存在且同幕在上一个', D.nodes.every(function (n, i) {
  if (i === 0) return !n.prev;
  return n.prev === D.nodes[i - 1].id;
}));

/* ══════════ 2. 新档：目标物化 / 第一幕解锁 ══════════ */
const E = makeEngine(1);
S2.ensure(E);
const L0 = G.list(E);
eq('新档：物化 14 个目标', L0.length, 14);
ok('新档：全部未完成', L0.every(function (g) { return g.done === false; }));
ok('新档：第一幕目标进度都是 0',
  L0.filter(function (g) { return g.act === 1; }).every(function (g) { return g.progress === 0; }),
  L0.filter(function (g) { return g.act === 1; }));
ok('新档：字段齐全（id/act/kind/desc/need/progress/done）', L0.every(function (g) {
  return g.id && typeof g.act === 'number' && typeof g.kind === 'string' && typeof g.desc === 'string' &&
    g.need >= 1 && typeof g.progress === 'number' && typeof g.done === 'boolean';
}));
eq('新档：当前幕目标排最前', G.list(E)[0].act, 1);
const PR0 = G.progress(E);
eq('新档：第一幕目标总数', PR0.total, 3);
eq('新档：第一幕已完成', PR0.done, 0);
ok('新档：开局可进入（目标清 + 锚点已到）', PR0.ready === true && G.blocked(E) === '', PR0);
ok('新档：第一幕 4 个面板已解锁', G.unlockList(E).filter(function (x) { return x.open; }).length === 4,
  G.unlockList(E));
ok('新档：解锁事件带 detail={panel,act}', unlockEvents.length >= 4 &&
  unlockEvents.slice(0, 4).every(function (d) { return typeof d.panel === 'string' && d.act === 1; }), unlockEvents);
ok('新档：第二幕面板还没开', G.unlocked(E, 'fx') === false && G.unlocked(E, 'spot') === true);

/* 只读入口不得改节奏事实 */
eq('只读：next 两次都指向同一张', G.next(E).id, G.next(E).id);
eq('只读：next 不落节奏锚（lastPopAt 仍为 null）', E.s2.pace.lastPopAt, null);

/* ══════════ 3. 开场节点：pick / 同节点连播 / 回合不动 ══════════ */
const sc1 = S2.pick(E);
eq('开场：pick 到 a1-01', sc1 && sc1.id, 'a1-01');
eq('开场：pick 不改回合', E.turn, 1);
const P1 = G.pace(E);
ok('开场：节奏事实 pace={autoUsed:1,lastAutoTurn:1}', P1.autoUsed === 1 && P1.lastAutoTurn === 1 && P1.cur === 'a1-n1', P1);
ok('开场：canAuto=false（本节点已经在演）', P1.canAuto === false);
const r1 = S2.apply(E, sc1, 0);   /* opt0：押牌照（-4000 现金，flag=lic）——走真实 op 通道 */
ok('开场：选择落地成功并结算目标', r1.ok === true && !!r1.goals, r1.why);
eq('开场：现金按选择扣减', E.cash, 46000);
const sc2 = S2.pick(E);
eq('同节点连播：返回 a1-03 且不推回合', sc2 && sc2.id, 'a1-03');
eq('同节点连播：回合仍是 1', E.turn, 1);
applySafe(E, sc2);
const sc3 = S2.pick(E);
ok('开场节点放完：pick 返回 null（下一节点锚点在 7）', sc3 === null);
eq('开场节点放完：blocked=turn', G.blocked(E), 'turn');
eq('开场节点放完：第一幕目标还差 3 个', G.progress(E).done, 0);

/* ══════════ 4. 目标门控：锚点到了但目标没做完 ══════════ */
E.turn = 7;
ok('目标门控：pick 返回 null', S2.pick(E) === null);
eq('目标门控：blocked=goals', G.blocked(E), 'goals');
ok('目标门控：waiting=true / ready=false', G.waiting(E) === true && G.ready(E) === false);
ok('目标门控：pending 指出欠 g1-1', G.pending(E).length === 1 && G.pending(E)[0].id === 'g1-1', G.pending(E));
eq('目标门控：progress.reason=goals', G.progress(E).reason, 'goals');
eq('目标门控：progress.nextTurn=锚点+grace=10', G.progress(E).nextTurn, 10);
ok('目标门控：canPick(a1-02)=false', G.canPick(E, 'a1-02') === false);

/* ══════════ 5. 事实投递：成交手数 → 目标达成（奖励不碰现金） ══════════ */
const seenDone = [];
const off = G.onDone(function (g) { if (g) seenDone.push(g.id); });
const cashBefore = E.cash, repBefore = E.s2.rep, clueBefore = E.s2.clue;
const mk = G.mark(E, 'trade', 3);
ok('事实：mark 结算出 g1-1 完成', mk && mk.done.indexOf('g1-1') >= 0, mk && mk.done);
eq('事实：g1-1 进度 = 成交手数', G.list(E)[0].progress, 3);
eq('事实：onDone 回调收到 g1-1', seenDone.join(','), 'g1-1');
eq('事实：奖励只加声望，不动现金', E.cash, cashBefore);
eq('事实：声望奖励已到账', E.s2.rep, repBefore + 1);
off();
const sc4 = S2.pick(E);
eq('目标达成后 pick 到 a1-02', sc4 && sc4.id, 'a1-02');
const P4 = G.pace(E);
ok('目标达成后进入新节点：autoUsed+1 / lastAutoTurn=7',
  P4.autoUsed === 2 && P4.lastAutoTurn === 7 && P4.cur === 'a1-n2', P4);
applySafe(E, sc4);
eq('a1-02 选完继续同节点（a1-06）', S2.pick(E).id, 'a1-06');
applySafe(E, S2.pick(E));
eq('a1-06 选完继续同节点（a1-08）', S2.pick(E).id, 'a1-08');
applySafe(E, S2.pick(E));
eq('n2 放完：pick 返回 null（n3 锚点在 13）', S2.pick(E), null);
eq('n2 放完：blocked=turn', G.blocked(E), 'turn');

/* ══════════ 6. 目标完成 ≠ 自动推进：只标「可继续」 ══════════ */
const turnBefore = E.turn, clueBefore2 = E.s2.clue;
G.mark(E, 'panel', 'spot');
G.mark(E, 'news', 'n1');
eq('目标：g1-2 / g1-3 已达成', G.progress(E).done, 3);
eq('目标完成后回合不自增', E.turn, turnBefore);
eq('目标完成：两条线索奖励到账', E.s2.clue, clueBefore2 + 2);
eq('目标清空但节奏没到：blocked=turn（不自动推进）', G.blocked(E), 'turn');
ok('目标清空但节奏没到：ready=false', G.ready(E) === false && G.progress(E).ready === false);

/* ══════════ 7. 节奏闸：相邻两次自动弹出 ≥6 回合 ══════════ */
/* 模拟 n2 是第 9 回合才弹的（目标拖了两回合），现在把回合推到 n3 的锚点 13 */
E.turn = 13;
E.s2.pace.lastPopAt = 9;
eq('节奏闸：pick 返回 null', S2.pick(E), null);
eq('节奏闸：blocked=gap', G.blocked(E), 'gap');
eq('节奏闸：gapLeft=2（13-9=4，离 6 还差 2）', G.pace(E).gapLeft, 2);
eq('节奏闸：progress.nextTurn=15', G.progress(E).nextTurn, 15);
ok('节奏闸：目标已了就标可继续（ready=true）', G.progress(E).ready === true);
E.turn = 15;
const sc5 = S2.pick(E);
eq('节奏闸：gap 满足后 pick 到 a1-09', sc5 && sc5.id, 'a1-09');
eq('节奏闸：pick 不改回合', E.turn, 15);
applySafe(E, sc5);

/* ══════════ 8. 幕推进 + 解锁事件（只派发一次） ══════════ */
E.turn = 19;
const adv = S2.advance(E);
eq('幕推进：advance 报告 act=2', adv.act, 2);
eq('幕推进：s.act=2', E.s2.act, 2);
ok('幕推进：第二幕面板 fx/city/media 已开',
  G.unlocked(E, 'fx') === true && G.unlocked(E, 'city') === true && G.unlocked(E, 'media') === true &&
  G.unlocked(E, 'macro') === false);
ok('幕推进：baker:unlock 事件带 act=2',
  unlockEvents.some(function (d) { return d.panel === 'fx' && d.act === 2; }), unlockEvents);
eq('幕推进：当前幕目标总数切到 3', G.progress(E).total, 3);
eq('幕推进：同一面板只派发一次（spot 只有 1 条事件）',
  unlockEvents.filter(function (d) { return d.panel === 'spot'; }).length, 1);
ok('幕推进：replayUnlocks 可补发已开面板', G.replayUnlocks(E).length >= 7);

/* ══════════ 9. 超时软兜底：目标没做完也不锁死剧情 ══════════ */
const E5 = makeEngine(10);
S2.ensure(E5);
/* 只走完 a1-n1（a1-04/a1-05 是别的开局分支，条件不成立不算欠账） */
['a1-01', 'a1-03'].forEach(function (id) {
  applySafe(E5, D.scenes.filter(function (s) { return s.id === id; })[0]);
});
ok('超时放行：前置节点已放完', S2.firstInNode(E5, D.nodes[0]) === null);
const scF = S2.pick(E5);
eq('超时放行：锚点 7 + grace 3 = 10，pick 放行 a1-02', scF && scF.id, 'a1-02');
ok('超时放行：未完成的 g1-1 标 skipped 并被记为完成',
  E5.s2.goals.filter(function (g) { return g.id === 'g1-1'; })[0].skipped === true);
eq('超时放行：pace.forced+1', G.pace(E5).forced, 1);

/* ══════════ 10. 旧存档：无 goals 视为全部完成 / 全部解锁 ══════════ */
const E6 = makeEngine(30);
E6.s2 = {
  start: 'mortgage', act: 1, rep: 0, risk: 0, trust: 0, clue: 12, debt: 0, rate: 0,
  cash0: 50000, flags: {}, seen: {}, shown: {}, log: [], ended: null, last: '',
  dirt: [], history: [{ id: 'a1-01', ch: 0, turn: 1 }]
};
S2.ensure(E6);
ok('旧档：14 个目标补齐且全部记完成', E6.s2.goals.length === 14 && E6.s2.goals.every(function (g) { return g.done === true; }));
ok('旧档：目标带 legacy 标记', E6.s2.goals.every(function (g) { return g.legacy === true; }));
ok('旧档：全部面板视为解锁', G.unlocked(E6, 'fc') === true && G.unlocked(E6, 'chan') === true);
ok('旧档：不因目标门控卡住', G.blocked(E6) !== 'goals');
ok('旧档：pick 不返回 null', S2.pick(E6) !== null);

/* ══════════ 11. 自由 / 无限模式：不受影响，且不建剧情存档 ══════════ */
const E7 = makeEngine(5);
ok('自由模式：unlocked 恒 true', G.unlocked(E7, 'fc') === true && G.unlocked(E7, 'macro') === true);
eq('自由模式：目标表为空', G.list(E7).length, 0);
eq('自由模式：mark 直接忽略', G.mark(E7, 'panel', 'spot'), null);
eq('自由模式：pick 返回 null', S2.pick(E7), null);
ok('自由模式：全程没有生成 E.s2', E7.s2 === undefined);
ok('自由模式：progress 返回 0/0 且有 reason', (function () {
  const p = G.progress(E7);
  return p.total === 0 && p.done === 0 && p.reason === 'none';
})());

/* ══════════ 12. S2Goals 形状（UI 接入契约） ══════════ */
ok('接口：S2Goals 暴露 17 个入口', ['list', 'progress', 'next', 'blocked', 'pending', 'waiting', 'ready',
  'check', 'pace', 'unlocked', 'unlockList', 'canPick', 'mark', 'settle', 'advance', 'attach', 'onDone']
  .every(function (k) { return typeof G[k] === 'function'; }));
ok('接口：S2 上原有入口未变（pick/apply/tick/ensure/blank/finish/eligible）',
  ['pick', 'apply', 'tick', 'ensure', 'blank', 'finish', 'eligible'].every(function (k) { return typeof S2[k] === 'function'; }));
ok('接口：pick 仍按 when.turn 顺序（a1-01 → a1-03 → a1-02 …）',
  (function () {
    const E8 = makeEngine(1);
    S2.ensure(E8);
    const a = S2.pick(E8); applySafe(E8, a);
    const b = S2.pick(E8);
    return a.id === 'a1-01' && b.id === 'a1-03';
  })());

console.log('\n' + (fail ? 'FAILED' : 'ALL OK') + ' (' + pass + ' checks, ' + fail + ' failed)');
process.exit(fail ? 1 : 0);
