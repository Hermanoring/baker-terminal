/* v19.9 研究室测试：node test/v199.js */
'use strict';
const L = require('./load.js');
const { E, loaded, failed } = L.boot(20261212, 'complex', 'solo', {
  verbose: false,
  inits: ['v11init', 'v12init', 'v14init', 'v15init', 'v16init', 'v17init', 'v18init', 'i195init', 'i196init']
});

let bad = 0;
function ok(cond, label, extra) {
  if (cond) console.log('ok   ' + label + (extra === undefined ? '' : '  ' + extra));
  else { bad++; console.log('X    ' + label + '  ' + (extra === undefined ? '' : extra)); }
}

ok(loaded.indexOf('engine199.js') >= 0, '引擎层已装载');
ok(!failed.some(f => /199/.test(f[0])), '无装载错误', JSON.stringify(failed.filter(f => /199/.test(f[0]))));
ok(typeof E.i199init === 'function', '接口存在 i199init');

const st = E.i199init();
ok(!!st && typeof st.team === 'object', '状态初始化');
ok(E.i199Team().length === 0, '未订阅时团队为空');

// 订阅分析师 → 团队出现
E.i195Subscribe('a1');
ok(E.i199Team().length === 1, '订阅后进入团队', E.i199Team().length);
const r = E.i199Rec('a1');
ok(r.lv === 1 && r.loyal === 70, '初始等级与忠诚', 'lv=' + r.lv + ' loyal=' + r.loyal);

// 加成：等级 + 专精
const b0 = E.i199Bonus('a1', 'TSE.GLD');
r.lv = 3;
const b1 = E.i199Bonus('a1', 'TSE.GLD');
ok(b1 > b0, '等级提升命中加成', b0.toFixed(2) + '→' + b1.toFixed(2));
r.spec = 'TSE.GLD';
const b2 = E.i199Bonus('a1', 'TSE.GLD');
ok(b2 - b1 > 0.07, '专精额外 +8%', (b2 - b1).toFixed(2));

// 培训涨价
r.lv = 1; r.spec = '';
const keep = E.cash;
E.i199Train('a1');
ok(E.cash === keep - 9000, '培训扣费（Lv1→2 为 9000）', keep - E.cash);
ok(r.lv === 2, '等级 +1', 'lv=' + r.lv);

// 现金不足
E.cash = 10;
ok(E.i199Train('a1').ok === false, '现金不足拦截培训');
ok(E.i199Send('a1', 'TSE.GLD').ok === false, '现金不足拦截派研');
E.cash = keep;

// 派研 → 两回合后回来自动专精
const send = E.i199Send('a1', 'TSE.ORG');
ok(send.ok, '派研成功', send.msg);
st.turn = r.busy; E.turn = r.busy;
let notes = [];
for (let i = 0; i < 5; i++) { notes = E.i199Tick(); if (!r.busy) break; }
ok(r.busy === 0, '调研结束回岗');
ok(r.spec === 'TSE.ORG', '回来后专精切换', r.spec);

// 忠诚下降与挖角
r.loyal = 20;
let lost = false;
for (let i = 0; i < 80 && !lost; i++) { E.i199Tick(); if (st.lost.length) lost = true; }
ok(lost, '低忠诚会被挖走', 'lost=' + st.lost.length);

// 存档
const s = JSON.parse(E.serialize());
ok(!!s.i199, '存档含 i199');
const E2 = global.BakerEngine.fromJSON(JSON.stringify(s));
ok(!!E2 && !!E2.i199, '读档恢复 i199');

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(bad ? 1 : 0);
