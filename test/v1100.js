/* v19.10 年鉴测试：node test/v1100.js */
'use strict';
const L = require('./load.js');
const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; },
  clear: () => { Object.keys(store).forEach(k => delete store[k]); }
};
const { E, loaded, failed } = L.boot(20261213, 'complex', 'solo', {
  verbose: false,
  inits: ['v11init', 'v12init', 'v14init', 'v15init', 'v16init', 'v17init', 'v18init', 'i195init', 'i196init', 'i197init', 'i199init']
});

let bad = 0;
function ok(cond, label, extra) {
  if (cond) console.log('ok   ' + label + (extra === undefined ? '' : '  ' + extra));
  else { bad++; console.log('X    ' + label + '  ' + (extra === undefined ? '' : extra)); }
}

ok(loaded.indexOf('engine1100.js') >= 0, '引擎层已装载');
ok(typeof E.i1100init === 'function', '接口存在 i1100init');
ok(E.i1100List().length === 0, '初始无年鉴');
ok(E.i1100Bonus() === 0, '无年鉴时无加成');

// 手动归档
const r = E.i1100Record();
ok(!!r && r.turn === E.turn, '归档记录回合', 'turn=' + r.turn);
ok(E.i1100List().length === 1, '列表 1 条');
ok(Math.abs(E.i1100Bonus() - 0.02) < 1e-9, '1 条 = +2%', E.i1100Bonus());

// 5 条封顶
for (let i = 0; i < 6; i++) E.i1100Record();
ok(E.i1100List().length >= 5, '累计 5 条以上', E.i1100List().length);
ok(Math.abs(E.i1100Bonus() - 0.10) < 1e-9, '封顶 +10%', E.i1100Bonus());

// 跨 50 回合自动归档
const before = E.i1100List().length;
E.turn = 50; E.i1100.last = 0;
E.i1100Tick();
ok(E.i1100List().length > before, '跨 50 回合自动归档', E.i1100List().length);

// 新引擎起手带年鉴加成
store['baker.annals.v1'] = JSON.stringify([{ ts: 1, turn: 10, eq: 1, cash: 1 }]);
const E2 = global.BakerEngine.fromJSON(JSON.stringify(JSON.parse(E.serialize())));
ok(!!E2 && typeof E2.i1100Bonus === 'function', '读档后年鉴可用');

// 净值为数字且有限
const recs = E.i1100List();
ok(recs.every(x => Number.isFinite(x.eq)), '所有记录净值有限');

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(bad ? 1 : 0);
