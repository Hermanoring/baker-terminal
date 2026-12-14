/* v19.5 情报资产冒烟测试：node test/v195.js */
'use strict';
const L = require('./load.js');

const { E, loaded, failed } = L.boot(20261212, 'complex', 'solo', {
  verbose: false,
  inits: ['v11init', 'v12init', 'v14init', 'v15init', 'v16init', 'v17init', 'v18init']
});

let bad = 0;
function ok(cond, label, extra) {
  if (cond) console.log('ok   ' + label + (extra === undefined ? '' : '  ' + extra));
  else { bad++; console.log('X    ' + label + '  ' + (extra === undefined ? '' : extra)); }
}

ok(loaded.indexOf('data195.js') >= 0 && loaded.indexOf('engine195.js') >= 0, '数据层与引擎层已装载');
ok(!failed.some(f => /19(5|5)/.test(f[0])), '新模块无装载错误', JSON.stringify(failed.filter(f => /195/.test(f[0]))));

ok(typeof E.i195init === 'function', '引擎接口存在 i195init');
E.i195init();

// 1) 货架
const shelf = E.i195Shelf();
ok(Array.isArray(shelf) && shelf.length >= 3, '货架 3 条以上', shelf.length);
const it = shelf[0];
ok(!!it && !!it.id && it.ask > 0 && typeof it.truth === 'boolean', '条目字段完整', it && it.id + ' ¥' + it.ask);

// 2) 买入扣钱并入卷宗
const cash0 = E.cash, n0 = (E.i19.dossier || []).length;
const r1 = E.i195Buy(it.id);
ok(r1.ok === true, '买入成功', r1.msg);
ok(E.cash === cash0 - it.ask, '现金扣减正确', (cash0 - E.cash) + ' vs ' + it.ask);
ok((E.i19.dossier || []).length === n0 + 1, '卷宗 +1', E.i19.dossier.length);
ok(E.i195Shelf().every(x => x.id !== it.id), '买过的条目下架');

// 3) 现金不足被拦
const keep = E.cash;
E.cash = 1;
const r2 = E.i195Buy(E.i195Shelf()[0].id);
E.cash = keep;
ok(r2.ok === false, '现金不足拦截', r2.msg);

// 4) 订阅
const sub = E.i195Subscribe('a1');
ok(sub.ok === true, '订阅成功', sub.msg);
const a1 = E.i195Analyst('a1');
ok(a1.subscribed === true, '订阅状态写入');

// 5) 推进 → 出预测 → 到期结算
E.advance();
const calls = E.i195Calls();
ok(calls.length >= 1, '订阅后产生预测', calls.length);
E.advance(); E.advance(); E.advance();
const settled = E.i195Calls().filter(c => c.hit !== null);
ok(settled.length >= 1, '预测已结算', settled.length + ' 条');

// 6) 命中率与学派
const st = E.i19;
ok(st.stats.hit + st.stats.miss >= 1, '命中/落空计数在累加', st.stats.hit + '/' + st.stats.miss);
ok(typeof a1.acc === 'number' && a1.acc >= 0 && a1.acc <= 1, '分析师命中率区间合法', a1.acc.toFixed(2));

// 7) 信息税
const tax = E.i195TaxRate();
ok(tax >= 0 && tax <= 0.0015, '信息税率在 [0, 0.15%]', (tax * 100).toFixed(3) + '%');

// 8) 存档往返
const s = E.serialize();
const E2 = window.BakerEngine.fromJSON(s);
const d1 = (E.i19.dossier || []).length, d2 = (E2.i19 && E2.i19.dossier || []).length;
ok(d1 === d2, '存档往返卷宗一致', d1 + ' vs ' + d2);
ok(!!(E2.i19 && E2.i19.subs && E2.i19.subs.a1), '存档往返订阅保留');

console.log(bad === 0 ? '\nALL OK' : '\nFAILED ' + bad);
process.exit(bad === 0 ? 0 : 1);
