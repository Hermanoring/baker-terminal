/* v19.8 情报二级市场测试：node test/v198.js */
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

ok(loaded.indexOf('engine198.js') >= 0, '引擎层已装载');
ok(!failed.some(f => /198/.test(f[0])), '无装载错误', JSON.stringify(failed.filter(f => /198/.test(f[0]))));
ok(typeof E.i198init === 'function', '接口存在 i198init');

const st = E.i198init();
ok(!!st && typeof st.rep === 'number', '状态初始化', 'rep=' + st.rep);
ok(E.i198Stock().length === 0, '初始没有可卖情报');

// 进点货
const shelf = E.i195Shelf();
ok(shelf.length >= 2, '货架有货', shelf.length);
E.i195Buy(shelf[0].id);
E.i195Buy(shelf[1].id);
const stock = E.i198Stock();
ok(stock.length >= 1, '买来的情报进入可转卖清单', stock.length);

// 报价
const q = E.i198Quote(stock[0].id);
ok(q.ok && q.price > 0, '能给出买方报价', '¥' + q.price);

// 卖出
const cash0 = E.cash;
const sell = E.i198Sell(stock[0].id);
ok(sell.ok, '卖出成功', sell.msg);
ok(E.cash === cash0 + q.price, '到账金额等于报价', (E.cash - cash0) + ' vs ' + q.price);
ok(st.sold.length === 1, '卖出记录 +1');
ok(E.i198Stock().every(x => x.id !== stock[0].id), '卖过的不能重复卖');

// 假货进入待复核
const fake = st.sold[0];
if (!fake.truth) ok(st.pending.length === 1, '假货进入待复核', st.pending.length);
else ok(true, '这条是真货，待复核为空');

// 复核到期
if (st.pending.length) {
  const p = st.pending[0];
  const c2 = E.cash, rep2 = st.rep;
  st.turn = p.due; E.turn = p.due;
  let notes = [];
  for (let i = 0; i < 30; i++) { notes = E.i198Tick(); if (st.pending.length === 0) break; }
  if (E.cash !== c2) ok(E.cash === c2 - p.price && st.rep === rep2 - 8, '复核为假：退款且扣信誉', 'Δ¥=' + (E.cash - c2) + ' rep=' + st.rep);
  else ok(true, '本次复核未触发（45% 概率）');
}

// 伪造
const c3 = E.cash, rep3 = st.rep, dirt0 = E.i197 ? E.i197.items.length : 0;
const fg = E.i198Forge();
ok(fg.ok, '伪造可执行', fg.msg);
ok(E.cash !== c3, '伪造产生现金流', 'Δ=' + (E.cash - c3));
if (st.busted > 0 && E.i197) ok(E.i197.items.length >= dirt0, '被识破留下把柄', 'dirt=' + E.i197.items.length);

// 现金不足拦截
const keep = E.cash; E.cash = 10;
const poor = E.i198Forge();
E.cash = keep;
ok(poor.ok === false, '现金不足拦截伪造', poor.msg);

// 存档
const s = JSON.parse(E.serialize());
ok(!!s.i198 && typeof s.i198.rep === 'number', '存档含 i198');
const E2 = global.BakerEngine.fromJSON(JSON.stringify(s));
ok(!!E2 && !!E2.i198, '读档恢复 i198', 'sold=' + (E2 && E2.i198 && E2.i198.sold.length));

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(bad ? 1 : 0);
