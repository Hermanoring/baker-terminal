/* v19.6 商会引擎测试：node test/v196.js */
'use strict';
const L = require('./load.js');

const { E, loaded, failed } = L.boot(20261212, 'complex', 'solo', {
  verbose: false,
  inits: ['v11init', 'v12init', 'v14init', 'v15init', 'v16init', 'v17init', 'v18init', 'i195init']
});

let bad = 0;
function ok(cond, label, extra) {
  if (cond) console.log('ok   ' + label + (extra === undefined ? '' : '  ' + extra));
  else { bad++; console.log('X    ' + label + '  ' + (extra === undefined ? '' : extra)); }
}
function near(a, b, tol) { return Math.abs(a - b) <= (tol == null ? 1e-6 : tol); }

ok(loaded.indexOf('data196.js') >= 0 && loaded.indexOf('engine196.js') >= 0, '数据层与引擎层已装载');
ok(!failed.some(f => /196/.test(f[0])), '新模块无装载错误', JSON.stringify(failed.filter(f => /196/.test(f[0]))));
ok(typeof E.i196init === 'function', '引擎接口存在 i196init');

const st = E.i196init();
ok(!!st && typeof st.rep === 'number', '状态初始化', 'rep=' + st.rep);
ok(st.offers.length >= 1, '报价已生成', 'offers=' + st.offers.length);
ok(st.offers.every(o => o.code && o.qty > 0 && o.their > 0 && o.dir), '报价字段完整');

const o = st.offers[0];
ok(E.i196SpotOf(o.code) > 0, '能取到现货价', o.code + '=' + E.i196SpotOf(o.code));

const bestBid = o.dir === 'sell' ? o.their * 0.5 : o.their * 2;
const r1 = E.i196Bid(o.id, bestBid);
ok(!!r1.done, '极优出价成交', r1.msg);
ok(st.forwards.length === 1, '远期已建仓', 'fwd=' + st.forwards.length);
ok(E.i196OfferById(o.id) === null, '报价已消耗');

// 议价三选一：成交 / 还价 / 走人，都要能走通且不留脏状态
if (st.offers.length) {
  const o2 = st.offers[0];
  const conBefore = st.dealers[o2.dealer].concessions;
  const nFwd = st.forwards.length;
  const mild = o2.dir === 'sell' ? o2.their * 0.994 : o2.their * 1.006;   // 只让一点点
  const r2 = E.i196Bid(o2.id, mild);
  ok(!!r2 && (r2.done || r2.counter || r2.walk), '出价有明确结果', r2.counter ? '还价 ' + r2.price : (r2.walk ? '走人' : '成交'));
  if (r2.counter) {
    ok(st.dealers[o2.dealer].concessions === conBefore + 1, '压价记入让步账本', 'con=' + st.dealers[o2.dealer].concessions);
  }
  ok(st.forwards.length === nFwd + (r2.done ? 1 : 0), '远期数量与成交一致', 'fwd=' + st.forwards.length);
}

const fwds = st.forwards.slice();
ok(fwds.length >= 1, '至少一笔远期在手', fwds.length);
const cashBefore = E.cash;
st.turn = Math.max.apply(null, fwds.map(f => f.due));
E.turn = st.turn;
const out = E.i196Settle();
let exp = 0;
fwds.forEach(f => { exp += f.dir === 'sell' ? f.qty * (E.i196SpotOf(f.code) - f.price) : f.qty * (f.price - E.i196SpotOf(f.code)); });
ok(out.length === fwds.length, '远期到期结算', 'settled=' + out.length);
ok(near(E.cash - cashBefore, exp, 0.05), '结算金额正确', 'Δ=' + (E.cash - cashBefore).toFixed(2) + ' 期望=' + exp.toFixed(2));
ok(st.forwards.length === 0, '远期已移除');

const pool = E.i196Contracts();
ok(pool.length >= 1, '合同池非空', 'pool=' + pool.length);
const repBefore = st.rep;
const cashB2 = E.cash;
const rs = E.i196Sign(pool[0].id);
if (rs.ok) {
  const k = st.contracts[0];
  ok(E.cash < cashB2, '合同已签并扣定金', 'deposit=' + k.deposit);
  st.turn = k.due; E.turn = k.due;
  const out2 = E.i196Settle();
  ok(out2.length === 1, '合同到期结算', (out2[0] || '').slice(0, 50));
  ok(st.contracts.length === 0, '合同中已清空');
  ok(st.rep > repBefore, '履约后声誉上升', 'rep=' + repBefore + '→' + st.rep);
} else {
  ok(/定金/.test(rs.msg), '合同签署（现金不足则跳过）', rs.msg);
}

const pool2 = E.i196Contracts();
if (pool2.length) {
  st.contracts = [];
  const r4 = E.i196Sign(pool2[0].id);
  if (r4.ok) {
    const k2 = st.contracts[st.contracts.length - 1];
    E.cash = 0;
    const rep0 = st.rep;
    st.turn = k2.due; E.turn = k2.due;
    const out3 = E.i196Settle();
    ok(out3.some(x => /违约/.test(x)), '现金不足判违约', (out3[0] || '').slice(0, 40));
    ok(st.rep < rep0, '违约扣声誉', 'rep=' + rep0 + '→' + st.rep);
  }
}

const raw = E.serialize();
const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
ok(!!s.i196 && typeof s.i196.rep === 'number', '存档含 i196');
const E2 = global.BakerEngine.fromJSON(s);
ok(!!E2 && !!E2.i196 && E2.i196.rep === st.rep, '读档恢复 i196', 'rep=' + (E2 && E2.i196 && E2.i196.rep));

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(bad ? 1 : 0);
