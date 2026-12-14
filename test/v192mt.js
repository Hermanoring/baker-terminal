/* v19.2 撮合 2.0 冒烟测试：node test/v192mt.js */
'use strict';
const L = require('./load.js');

const { E, loaded, failed } = L.boot(20261211, 'complex', 'solo', {
  verbose: false,
  inits: ['v11init', 'v12init', 'v14init', 'v15init', 'v16init', 'v17init', 'v18init']
});

let bad = 0;
function ok(cond, label, extra) {
  if (cond) console.log('ok   ' + label + (extra === undefined ? '' : '  ' + extra));
  else { bad++; console.log('X    ' + label + '  ' + (extra === undefined ? '' : extra)); }
}

ok(loaded.length >= 40, '模块装载', loaded.length + ' 个');
ok(!failed.some(f => f[0] === 'engine19b.js' || f[0] === 'ui19b.js'), '新模块无加载错误', JSON.stringify(failed));

const M = E.mt19Init();
ok(!!M && M.ver === 192, '撮合账本初始化', JSON.stringify({ ver: M.ver, live: M.live.length }));

const list = E.mt19List();
ok(list.length >= 8, '现货品清单非空', list.length + ' 个：' + list.slice(0, 4).map(x => x.tradeCode).join('/'));

// 1) 远离盘口的限价单：应挂住不成交
const au = list.find(x => x.tradeCode === 'AU') || list[0];
const farPx = Math.round(au.mid * 0.88 * 100) / 100;
const r1 = E.mt19Place(au.key, 'buy', farPx, 10);
ok(r1.ok === true, '挂出低价买单', r1.msg);
ok(M.live.length === 1, '进入挂单队列', M.live.length);
ok(M.live[0].filled === 0, '尚未成交', M.live[0].filled);

// 2) 三条单的多轮 tick：下跌不成交，且不误触
for (let i = 0; i < 6; i++) E.mt19Tick();
ok(M.live[0].filled === 0, '远离盘口 6 轮仍不成交', M.live[0].filled);

// 3) 越界限价被拒
const r2b = E.mt19Place(au.key, 'buy', au.mid * 1.5, 5);
ok(r2b.ok === false, '偏离中价 50% 被拒', r2b.msg);

// 4) 立即成交：按卖一价挂买单
const cash0 = E.cash;
const r3 = E.mt19Place(au.key, 'buy', Math.round(au.ask * 100) / 100 + 1, 3);
ok(r3.ok === true, '挂出可立即成交的买单', r3.msg);
ok(r3.fill && r3.fill.qty > 0, '立即撮合成交', JSON.stringify(r3.fill));
ok(E.cash < cash0, '现金减少', Math.round(cash0) + ' → ' + Math.round(E.cash));
ok(E.spot18Held(au.tradeCode) >= 1, '现货库存增加', E.spot18Held(au.tradeCode) + au.unit);

// 5) 撤单
const id2 = E.mt19Place(au.key, 'buy', Math.round(au.mid * 0.9 * 100) / 100, 4).id;
const r4 = E.mt19Cancel(id2);
ok(r4.ok === true, '撤单成功', r4.msg);
ok(!M.live.some(o => o.id === id2), '挂单已移出队列');
ok(M.done.some(o => o.id === id2), '进入成交回报', M.done.length + ' 条');

// 6) 卖单需要库存
const r5 = E.mt19Place(au.key, 'sell', Math.round(au.bid * 100) / 100, 999999);
ok(r5.ok === false, '超量卖单被拒', r5.msg);

// 7) 期货/股票走条件单
const fut = Object.keys(E.fx18init().by).find(k => E.fx18init().by[k].cls !== 'sp');
const r6 = E.mt19Place(fut, 'buy', 1, 1);
ok(r6.ok === false, '期货进撮合被引导去条件单', r6.msg);

// 8) 存档往返
const snap = E.serialize();
E.mt19Place(au.key, 'buy', Math.round(au.mid * 0.92 * 100) / 100, 2);
const snap2 = E.serialize();
const E2 = window.BakerEngine.fromJSON(snap2);
const M2 = E2.mt19Init();
ok(M2.live.length === M.live.length, '存档还原：挂单数量一致', M2.live.length + ' vs ' + M.live.length);
ok(M2.done.length >= 1, '存档还原：成交回报保留', M2.done.length);

// 9) 长时间运行不炸
let crashed = null;
try { for (let i = 0; i < 40; i++) E.advance(); } catch (e) { crashed = e.message; }
ok(!crashed, '连推 40 回合不异常', crashed || '');
ok(Number.isFinite(E.cash), '现金仍是有限数', Math.round(E.cash));

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(bad ? 1 : 0);
