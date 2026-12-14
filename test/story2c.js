/* 剧情 2.0 · v19.18 独立验收（引擎层）：目标状态机 / 解锁事件 / 节奏契约
 *
 * 与 test/story2goals.js（t2 自测）的差异：
 *   · 这里只做「口径复算」——不信实现自报的字段，而是从数据 + 引擎事实重新推导；
 *   · 节奏断言按 v19.18 验收口径：总长 90 / 五幕 18 回合 / 相邻自动展开 ≥6 /
 *     同幕自动展开 ≤2 / 每幕决策节点 1 个（首幕 2 个）；
 *   · 「自动展开」定义 = 玩家没有为当前幕目标做任何事实投递时，引擎仅因锚点到达而
 *     进入新节点（gate phase=enter）。超时软兜底放行（phase=force）不算自动展开，
 *     它是「不得把剧情锁死」的兜底，单独断言。
 *
 * 用法：<node> test/story2c.js   （纯 node，无浏览器）
 */
'use strict';
const path = require('path');

global.window = global;

/* node 里没有 window.dispatchEvent：收集 'baker:unlock' 的 detail，验证解锁事件 */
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

require(path.join(__dirname, '..', 'web', 'data-story2.js'));
const D = global.BAKER_STORY2;

/* ── 假引擎（只实现剧情 2.0 碰到的通道；缺 op 系统时 apply 仍记 seen，见 engine apply）── */
function makeEngine(turn) {
  return {
    cash: 50000, turn: turn == null ? 1 : turn,
    cm: { 'TSE.GLD': { spot: 500, prevSpot: 500, truth: 500 } },
    stk: {}, positions: [], exps: [10, 15, 20], UNIT: 10, MARGIN: 0.12,
    positionValue() { return 0; },
    pushLog() { },
    trade() { return { ok: true, msg: 'ok' }; }
  };
}
/* 选一个不依赖 op 系统的选项（避免假引擎缺通道把断言带偏） */
function pickIdx(sc) {
  let idx = 0;
  (sc.choices || []).forEach(function (c, i) {
    if (!idx && (!c.do || !c.do.length) && (!c.ops || !c.ops.length)) idx = i;
  });
  return idx;
}
function applySafe(E, sc) { return S2.apply(E, sc, pickIdx(sc)); }
function goalOf(E, id) { return (E.s2.goals || []).filter(function (g) { return g.id === id; })[0]; }
function sceneOf(id) { return D.scenes.filter(function (s) { return s.id === id; })[0]; }
function nodeOf(id) { return D.nodes.filter(function (n) { return n.id === id; })[0]; }

/* ══════════ 1. 数据节奏契约（90 回合 / 五幕 / 决策节点） ══════════ */
eq('数据：总长 90 回合', D.total, 90);
eq('数据：五幕', D.acts.length, 5);
eq('数据：幕区间首尾相接 1-18/19-36/37-54/55-72/73-90',
  D.acts.map(function (a) { return a.from + '-' + a.to; }).join(','),
  '1-18,19-36,37-54,55-72,73-90');
ok('数据：每幕 16-24 回合',
  D.acts.every(function (a) { return (a.to - a.from + 1) >= 16 && (a.to - a.from + 1) <= 24; }),
  D.acts.map(function (a) { return a.from + '-' + a.to + '=' + (a.to - a.from + 1); }));
ok('数据：幕区间首尾相接且从 1 开始',
  D.acts[0].from === 1 && D.acts.every(function (a, i) { return i === 0 || a.from === D.acts[i - 1].to + 1; }),
  D.acts.map(function (a) { return a.from + '-' + a.to; }));
eq('数据：15 个节点（每幕 3 个）', D.nodes.length, 15);
ok('数据：每幕正好 3 个节点',
  D.acts.every(function (a) { return D.nodes.filter(function (n) { return n.act === a.id; }).length === 3; }),
  D.acts.map(function (a) { return a.id + ':' + D.nodes.filter(function (n) { return n.act === a.id; }).length; }));
ok('数据：每幕决策节点 1 个、首幕 2 个', (function () {
  const cnt = {};
  D.nodes.forEach(function (n) { if (n.kind === 'decision') cnt[n.act] = (cnt[n.act] || 0) + 1; });
  return cnt[1] === 2 && cnt[2] === 1 && cnt[3] === 1 && cnt[4] === 1 && cnt[5] === 1;
})(), D.nodes.filter(function (n) { return n.kind === 'decision'; }).map(function (n) { return n.act + '@' + n.at; }));
ok('数据：节点锚点严格升序、相邻间隔 ≥6 回合',
  D.nodes.every(function (n, i) { return i === 0 || n.at - D.nodes[i - 1].at >= 6; }),
  D.nodes.map(function (n) { return n.at; }));
ok('数据：每个节点都落在所属幕的回合区间里',
  D.nodes.every(function (n) {
    const a = D.acts.filter(function (x) { return x.id === n.act; })[0];
    return a && n.at >= a.from && n.at <= a.to;
  }), D.nodes.map(function (n) { return n.id + '@' + n.at; }));
ok('数据：53 场戏全部挂在节点上且 when.turn = 节点锚点',
  D.scenes.length === 53 && D.scenes.every(function (sc) {
    const n = nodeOf(sc.node);
    return n && sc.when && sc.when.turn === n.at;
  }), D.scenes.filter(function (sc) { return !nodeOf(sc.node); }).map(function (sc) { return sc.id; }));
ok('数据：幕目标 2-3 个（共 14）', (function () {
  const n = D.acts.reduce(function (s, a) { return s + a.goals.length; }, 0);
  return n === 14 && D.acts.every(function (a) { return a.goals.length >= 2 && a.goals.length <= 3; });
})(), D.acts.map(function (a) { return a.goals.length; }));
ok('数据：节点 goals 都能在所属幕目标里找到',
  D.nodes.every(function (n) {
    const a = D.acts.filter(function (x) { return x.id === n.act; })[0];
    return a && n.goals.every(function (id) { return a.goals.some(function (g) { return g.id === id; }); });
  }));
/* 「同幕自动展开 ≤2 次」的数据前提：一幕里不吃任何目标的节点最多 2 个 */
ok('数据：每幕「零目标节点」（可纯靠回合自动展开）≤2 个', (function () {
  const cnt = {};
  D.nodes.forEach(function (n) { if (!n.goals.length) cnt[n.act] = (cnt[n.act] || 0) + 1; });
  return D.acts.every(function (a) { return (cnt[a.id] || 0) <= 2; });
})(), (function () {
  const cnt = {};
  D.nodes.forEach(function (n) { if (!n.goals.length) cnt[n.act] = (cnt[n.act] || 0) + 1; });
  return cnt;
})());

/* ══════════ 2. 新档目标物化 / 未完成状态 ══════════ */
const E = makeEngine(1);
S2.ensure(E);
const L0 = G.list(E);
eq('新档：物化 14 个目标', L0.length, 14);
ok('新档：全部未完成、doneTurn 缺省', L0.every(function (g) {
  return g.done === false && g.doneTurn === undefined;
}));
ok('新档：第一幕三项目标进度为 0（线索型目标按开局线索 12 起算）',
  L0.filter(function (g) { return g.act === 1; }).every(function (g) { return g.progress === 0; }),
  L0.filter(function (g) { return g.act === 1; }));
ok('新档：线索型目标进度 = 当前线索（开局 12）',
  L0.filter(function (g) { return g.kind === 'clue'; }).every(function (g) { return g.progress === E.s2.clue; }),
  { clue: E.s2.clue, goals: L0.filter(function (g) { return g.kind === 'clue'; }) });
eq('新档：第一幕目标 3 个', L0.filter(function (g) { return g.act === 1; }).length, 3);
eq('新档：列表把当前幕排最前', L0[0].act, 1);
const PR0 = G.progress(E);
eq('新档：第一幕 done/total', PR0.done + '/' + PR0.total, '0/3');
/* 新档在开场：pick 进入 a1-n1，同节点还剩两张 */
const sc1 = S2.pick(E);
eq('新档：开场 pick 到 a1-01', sc1 && sc1.id, 'a1-01');
eq('新档：pick 不推回合', E.turn, 1);
eq('新档：开场 pace.cur=a1-n1 / autoUsed=1', G.pace(E).cur + '/' + G.pace(E).autoUsed, 'a1-n1/1');
applySafe(E, sc1);
eq('新档：同节点连播 a1-03', S2.pick(E).id, 'a1-03');
applySafe(E, S2.pick(E));
ok('新档：n1 放完 pick 返回 null → blocked=turn（下一节点锚点 7）',
  S2.pick(E) === null && G.blocked(E) === 'turn', G.blocked(E));
ok('新档：未完成状态 waiting=true / ready=false',
  G.waiting(E) === true && G.ready(E) === false, { waiting: G.waiting(E), ready: G.ready(E) });
eq('新档：未完成时 next() 无返回', G.next(E), null);
eq('新档：未完成时 canPick(a1-02)=false', G.canPick(E, 'a1-02'), false);

/* ══════════ 3. 事实投递：panel 必须精确匹配 / 奖励只发一次 ══════════ */
const rep0 = E.s2.rep, clue0 = E.s2.clue;
G.mark(E, 'panel', 'news');                       /* g1-2 要的是 spot，不是任意面板 */
eq('事实：开了别的面板不顶 spot', goalOf(E, 'g1-2').done, false);
eq('事实：奖励没有提前发放', E.s2.clue, clue0);
G.mark(E, 'panel', 'spot');
eq('事实：开 spot 后 g1-2 完成', goalOf(E, 'g1-2').done, true);
eq('事实：g1-2 奖励 clue+1（只一次）', E.s2.clue, clue0 + 1);
eq('事实：g1-2 doneTurn = 当前回合', goalOf(E, 'g1-2').doneTurn, 1);
G.mark(E, 'panel', 'spot');
eq('事实：重复投递不重复发奖励', E.s2.clue, clue0 + 1);
eq('事实：g1-1 tradeLots 仍缺 1 手', goalOf(E, 'g1-1').progress, 0);
G.mark(E, 'trade', 1);
eq('事实：mark trade=1 → g1-1 完成', goalOf(E, 'g1-1').done, true);
eq('事实：g1-1 奖励 rep+1', E.s2.rep, rep0 + 1);
G.mark(E, 'trade', 5);
eq('事实：再成交不重复奖励 rep', E.s2.rep, rep0 + 1);
eq('事实：tradeLots 进度按手数累计', goalOf(E, 'g1-1').progress, 6);
G.mark(E, 'news', 'n1');
eq('事实：读一条新闻 → g1-3 完成', goalOf(E, 'g1-3').done, true);
eq('事实：第一幕 3/3', G.progress(E).done + '/' + G.progress(E).total, '3/3');
eq('事实：第一幕奖励后 clue 累计 clue0+2（g1-2 +1、g1-3 +1）', E.s2.clue, clue0 + 2);
ok('事实：目标清空只标 ready/不推回合（锚点 7 未到 → ready=false reason=turn）',
  E.turn === 1 && G.progress(E).ready === false && G.blocked(E) === 'turn',
  { turn: E.turn, p: G.progress(E) });

/* 把当前节点里还能演的场景全部选掉（选项走不依赖 op 系统的那条） */
function drainNode(E) {
  let guard = 0, n = 0;
  while (guard++ < 20) {
    const g = S2.gate(E);
    if (g.phase !== 'scene') break;
    const sc = S2.pick(E);
    if (!sc) break;
    applySafe(E, sc);
    n++;
  }
  return n;
}

/* ══════════ 4. 门控：turn → goals → force / gap ══════════ */
/* 4.1 锚点已到 + 目标已清 → 立刻可进入下一节点 */
E.turn = 7;
eq('门控：锚点到且目标清 → blocked 为空', G.blocked(E), '');
eq('门控：ready=true', G.progress(E).ready, true);
eq('门控：pick 进入 a1-n2 的第一张 a1-02（watch 线，lic 线 a1-06 不成立）', (S2.pick(E) || {}).id, 'a1-02');
eq('门控：进入后 lastAutoTurn=7', G.pace(E).lastAutoTurn, 7);
drainNode(E);
eq('门控：n2 放完 blocked=turn（a1-n3 锚点 13）', G.blocked(E), 'turn');
eq('门控：n2 放完后 pace.cur 仍是 a1-n2', G.pace(E).cur, 'a1-n2');

/* 4.2 目标没做完：锚点到了也不弹，只报 goals + nextTurn=锚点+grace */
const E4 = makeEngine(1);
S2.ensure(E4);
S2.pick(E4); applySafe(E4, sceneOf('a1-01'));
S2.pick(E4); applySafe(E4, sceneOf('a1-03'));
E4.turn = 7;
ok('门控：n2 目标（首笔交易）没做完 → pick 返回 null', S2.pick(E4) === null);
eq('门控：blocked=goals', G.blocked(E4), 'goals');
eq('门控：progress.nextTurn = 7 + grace 3 = 10', G.progress(E4).nextTurn, 10);
eq('门控：pending 指出欠 g1-1', G.pending(E4).map(function (x) { return x.id; }).join(','), 'g1-1');
eq('门控：check()=false（目标没做完）', G.check(E4), false);
eq('门控：canPick(a1-02)=false（目标没做完不给弹）', G.canPick(E4, 'a1-02'), false);

/* 4.3 节奏闸：目标清、锚点到，也要等 gap（lastPopAt=9，13 回合离 6 差 2） */
const E5 = makeEngine(1);
S2.ensure(E5);
S2.pick(E5); drainNode(E5);
E5.turn = 13; E5.s2.pace.lastPopAt = 9;
eq('节奏闸：6-(13-9)=2 <6 → blocked=gap', G.blocked(E5), 'gap');
eq('节奏闸：gapLeft=2', G.pace(E5).gapLeft, 2);
eq('节奏闸：progress.nextTurn=15', G.progress(E5).nextTurn, 15);
eq('节奏闸：canAuto=false（gap 期不自动弹）', G.pace(E5).canAuto, false);
E5.s2.pace.lastPopAt = 7;                     /* 13-7=6 刚好满足 */
ok('节奏闸：gap 满足后 blocked 不再是 gap', G.blocked(E5) !== 'gap', G.blocked(E5));

/* 4.4 超时软兜底：目标一直没做 → 锚点+grace 强制放行并标 skipped */
const E3 = makeEngine(1);
S2.ensure(E3);
S2.pick(E3); applySafe(E3, sceneOf('a1-01'));
S2.pick(E3); applySafe(E3, sceneOf('a1-03'));
E3.turn = 10;                                    /* a1-n2 锚点 7 + grace 3 */
eq('兜底：10 回合 blocked 为空（force 放行）', G.blocked(E3), '');
const scF = S2.pick(E3);
eq('兜底：放行后仍能 pick 到 a1-02', scF && scF.id, 'a1-02');
ok('兜底：没做完的 g1-1 标 skipped 且视为完成', goalOf(E3, 'g1-1').skipped === true && goalOf(E3, 'g1-1').done === true);
eq('兜底：pace.forced+1', G.pace(E3).forced, 1);
applySafe(E3, scF);
eq('兜底：剧情没有死锁（同节点继续 a1-07）', (S2.pick(E3) || {}).id, 'a1-07');

/* ══════════ 5. 节奏复算 A：理想推进（玩家按目标做事）落在锚点上、相邻 ≥6 ══════════ */
const EI = makeEngine(1);
S2.ensure(EI);
const entries = [];
let lastCur = null, guard = 0;
function completeAll(E) {
  /* 按目标定义逐项满足：面板名取 def.panel，其它给足阈值 */
  S2.goalDefs().list.forEach(function (def) {
    if (def.kind === 'panelOpen') G.mark(E, 'panel', def.panel || 'ops');
    else if (def.kind === 'readNews') { for (let i = 0; i < def.need; i++) G.mark(E, 'news', 'n' + i); }
    else if (def.kind === 'clue') G.mark(E, 'clue', def.need);
    else if (def.kind === 'save') G.mark(E, 'save', 1);
    else if (def.kind === 'tradeLots') G.mark(E, 'trade', Math.max(1, def.need));
    else if (def.kind === 'trades') G.mark(E, 'trade', def.need || 1);
  });
  E.cash = 2000000;
  G.settle(E);
}
while (guard++ < 800) {
  const g = S2.gate(EI);
  const sc = S2.pick(EI);
  const pace = G.pace(EI);
  if (pace.cur && pace.cur !== lastCur) {
    entries.push({ node: pace.cur, act: (nodeOf(pace.cur) || {}).act, turn: EI.turn, phase: g.phase });
    lastCur = pace.cur;
  }
  if (sc) { applySafe(EI, sc); continue; }
  if (EI.turn >= 90) break;
  const p = G.progress(EI);
  if (p.reason === 'goals') { completeAll(EI); continue; }     /* 做完立刻在同一回合重试 */
  EI.turn += 1;
  G.settle(EI);
}
eq('理想推进：15 个节点全部展开', entries.length, 15);
eq('理想推进：展开回合 = 全部锚点 1,7,13,…,85',
  entries.map(function (e) { return e.turn; }).join(','), '1,7,13,19,25,31,37,43,49,55,61,67,73,79,85');
ok('理想推进：相邻自动展开 ≥6 回合（实际全为 6）', (function () {
  for (let i = 1; i < entries.length; i++) if (entries[i].turn - entries[i - 1].turn < 6) return false;
  return true;
})(), entries.map(function (e) { return e.turn; }).join(','));
ok('理想推进：每个节点都在所属幕的回合区间内',
  entries.every(function (e) {
    const a = D.acts.filter(function (x) { return x.id === e.act; })[0];
    return a && e.turn >= a.from && e.turn <= a.to;
  }), entries.map(function (e) { return e.act + '@' + e.turn; }));
ok('理想推进：每幕展开 3 次、决策节点都出现', (function () {
  const perAct = {}, dec = [];
  entries.forEach(function (e) { perAct[e.act] = (perAct[e.act] || 0) + 1; });
  entries.forEach(function (e) { if (nodeOf(e.node).kind === 'decision') dec.push(nodeOf(e.node).act); });
  return D.acts.every(function (a) { return perAct[a.id] === 3; }) &&
    dec.join(',') === '1,1,2,3,4,5';
})(), entries.map(function (e) { return e.node; }));
ok('理想推进：最后一张在 85（留 5 回合收尾到 90）', entries[entries.length - 1].turn === 85);
ok('理想推进：全程没有触发兜底放行', G.pace(EI).forced === 0, G.pace(EI));

/* ══════════ 6. 节奏复算 B：玩家什么都不做 → 同幕自动展开 ≤2 次 + 不锁死 ══════════ */
const EP = makeEngine(1);
S2.ensure(EP);
const autoByAct = {}, forceByAct = {}, passive = [];
lastCur = null; guard = 0;
while (guard++ < 800) {
  const g = S2.gate(EP);
  const sc = S2.pick(EP);
  if (sc && g.phase === 'enter') { /* 只有 enter 才是「无目标自动展开」 */ }
  const pace = G.pace(EP);
  if (pace.cur && pace.cur !== lastCur) {
    const act = (nodeOf(pace.cur) || {}).act || 1;
    passive.push({ node: pace.cur, act: act, turn: EP.turn, phase: g.phase });
    if (g.phase === 'enter') autoByAct[act] = (autoByAct[act] || 0) + 1;
    if (g.phase === 'force') forceByAct[act] = (forceByAct[act] || 0) + 1;
    lastCur = pace.cur;
  }
  if (sc) { applySafe(EP, sc); continue; }
  if (EP.turn >= 90) break;
  EP.turn += 1;
  G.settle(EP);
}
ok('被动推进：15 个节点仍然全部展开（剧情不会死锁）', passive.length === 15,
  passive.map(function (p) { return p.node + '@' + p.turn; }));
ok('被动推进：同幕自动展开 ≤2 次', D.acts.every(function (a) { return (autoByAct[a.id] || 0) <= 2; }), autoByAct);
ok('被动推进：每幕至少触发一次超时兜底（force）', D.acts.every(function (a) { return (forceByAct[a.id] || 0) >= 1; }), forceByAct);
ok('被动推进：仍能走到第 90 回合', EP.turn >= 90, EP.turn);
ok('被动推进：相邻节点间隔 ≥6 回合（兜底也不贴脸）', (function () {
  for (let i = 1; i < passive.length; i++) if (passive[i].turn - passive[i - 1].turn < 6) return false;
  return true;
})(), passive.map(function (p) { return p.turn; }));

/* ══════════ 7. 解锁事件：首幕 4 块 / 进阶 3 块 / 只发一次 / 可补发 ══════════ */
unlockEvents.length = 0;
const EU = makeEngine(1);
S2.ensure(EU);
eq('解锁：新档只开首幕 4 块', unlockEvents.length, 4);
eq('解锁：首幕面板顺序 ops,spot,kline,log',
  unlockEvents.map(function (d) { return d.panel; }).join(','), 'ops,spot,kline,log');
ok('解锁：detail 带 {panel,act} 且 act=1',
  unlockEvents.every(function (d) { return typeof d.panel === 'string' && d.act === 1; }));
eq('解锁：第二幕面板未开', G.unlocked(EU, 'fx'), false);
eq('解锁：首幕面板已开', G.unlocked(EU, 'spot'), true);
EU.turn = 19;
const adv = S2.advance(EU);
eq('解锁：推进到 19 回合 → 第二幕', adv.act, 2);
eq('解锁：第二幕追加开 3 块（fx,city,media）',
  unlockEvents.slice(4).map(function (d) { return d.panel; }).join(','), 'fx,city,media');
ok('解锁：spot 只派发过一次', unlockEvents.filter(function (d) { return d.panel === 'spot'; }).length === 1,
  unlockEvents.map(function (d) { return d.panel; }));
eq('解锁：二幕事件 act=2', unlockEvents.filter(function (d) { return d.act === 2; }).length, 3);
eq('解锁：unlockList 已开 7 块', G.unlockList(EU).filter(function (x) { return x.open; }).length, 7);
eq('解锁：第三幕面板仍未开', G.unlocked(EU, 'macro'), false);
const replayBefore = unlockEvents.length;
const rp = G.replayUnlocks(EU);
eq('解锁：replayUnlocks 返回已开 7 块', rp.length, 7);
eq('解锁：replayUnlocks 补发 7 条事件', unlockEvents.length - replayBefore, 7);
eq('解锁：补发不重复开第三幕', G.unlocked(EU, 'macro'), false);

/* ══════════ 8. 旧存档兼容 / 自由模式隔离 ══════════ */
const EO = makeEngine(30);
EO.s2 = {
  start: 'mortgage', act: 2, rep: 3, risk: 4, trust: 5, clue: 12, debt: 0, rate: 0,
  cash0: 50000, flags: {}, seen: {}, shown: {}, log: [], ended: null, last: '',
  dirt: [], history: [{ id: 'a1-01', ch: 0, turn: 1 }]
};
S2.ensure(EO);
ok('旧档：补齐 14 个目标且全部记完成', EO.s2.goals.length === 14 && EO.s2.goals.every(function (g) {
  return g.done === true && g.progress === g.need && g.legacy === true;
}));
ok('旧档：不变更已有线索/声望', EO.s2.clue === 12 && EO.s2.rep === 3);
ok('旧档：全解锁（含最后一幕面板）', G.unlocked(EO, 'fc') && G.unlocked(EO, 'chan') && G.unlocked(EO, 'factory'));
ok('旧档：目标门控不拦路', G.blocked(EO) !== 'goals' && S2.pick(EO) !== null);
/* 半新档：有 goals 数组但没有 legacy 标记 → 不清零、不重复物化 */
const EH = makeEngine(5);
EH.s2 = { start: 'loan', act: 1, rep: 0, risk: 0, trust: 0, clue: 0, debt: 0, rate: 0, cash0: 50000,
  flags: {}, seen: {}, shown: {}, log: [], ended: null, last: '', dirt: [], history: [],
  goals: [{ id: 'g1-1', act: 1, kind: 'tradeLots', desc: 'x', need: 1, progress: 0, done: false, doneTurn: null }] };
S2.ensure(EH);
eq('半新档：goals 幂等补齐到 14', EH.s2.goals.length, 14);
eq('半新档：已有目标不被重置', (goalOf(EH, 'g1-1') || {}).done, false);
eq('半新档：不误标 legacy', !!EH.s2.legacy, false);
/* 自由 / 无限模式：没有 E.s2，本轮也不许新建 */
const EFree = makeEngine(5);
eq('自由模式：list 为空', G.list(EFree).length, 0);
eq('自由模式：progress 0/0 reason=none', G.progress(EFree).done + '/' + G.progress(EFree).total + '/' + G.progress(EFree).reason, '0/0/none');
ok('自由模式：unlocked 恒 true（不建存档）', G.unlocked(EFree, 'fc') === true && EFree.s2 === undefined);
eq('自由模式：mark 无副作用', G.mark(EFree, 'panel', 'spot'), null);
ok('自由模式：全程没有生成 E.s2', EFree.s2 === undefined);
eq('自由模式：pick 仍返回 null', S2.pick(EFree), null);
eq('自由模式：replayUnlocks 不建存档且为空', G.replayUnlocks(EFree).length + (EFree.s2 ? 1 : 0), 0);

/* ══════════ 9. 只读入口无副作用 / 接口形状 ══════════ */
const ER = makeEngine(1);
S2.ensure(ER);
const p0 = { lastPopAt: ER.s2.pace.lastPopAt, cur: ER.s2.pace.cur, autoN: ER.s2.pace.autoN };
G.progress(ER); G.blocked(ER); G.next(ER); G.pending(ER); G.pace(ER); G.unlockList(ER); G.canPick(ER, 'a1-01');
eq('只读：节奏锚点未被读操作落地', JSON.stringify({ lastPopAt: ER.s2.pace.lastPopAt, cur: ER.s2.pace.cur, autoN: ER.s2.pace.autoN }), JSON.stringify(p0));
eq('只读：goalInit 幂等（再 ensure 仍 14 个）', (S2.ensure(ER), ER.s2.goals.length), 14);
ok('接口：S2Goals 17 个入口齐全',
  ['list', 'progress', 'next', 'blocked', 'pending', 'waiting', 'ready', 'check', 'pace', 'unlocked',
    'unlockList', 'canPick', 'mark', 'settle', 'advance', 'attach', 'onDone'].every(function (k) {
      return typeof G[k] === 'function';
    }));
ok('接口：S2 原有入口未变（pick/apply/tick/ensure/blank/finish/eligible）',
  ['pick', 'apply', 'tick', 'ensure', 'blank', 'finish', 'eligible'].every(function (k) {
    return typeof S2[k] === 'function';
  }));

console.log('\n' + (fail ? 'FAILED' : 'ALL OK') + ' (' + pass + ' checks, ' + fail + ' failed)');
process.exit(fail ? 1 : 0);

