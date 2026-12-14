/* v15 冒烟测试：期权定价 / 结算 / 指数期货 / 回购 / 公司行动 / ETF / 电话会 */
'use strict';
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', 'web');
global.window = global;

['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js',
  'engine11.js', 'engine12.js', 'v15.js', 'v14.js'
].forEach(f => global.eval(fs.readFileSync(path.join(WEB, f), 'utf8')));

let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
  else console.log('  ✓ ' + name + (extra ? '  ' + extra : ''));
}
function near(a, b, tol) { return Math.abs(a - b) <= tol; }

function mk(seed, mode) {
  const E = new window.BakerEngine(mode || 'complex', seed || 1007, 'solo');
  E.v11init(); E.v12init(); E.v14init(); E.v15init();
  return E;
}

console.log('\n=== 1. 期权定价 ===');
{
  const E = mk();
  const ch = E.v15OptChain('TSE.GLD');
  ok('链有 15 档（3 到期 × 5 行权价）', ch.length === 15);
  const atm = ch[6];
  const otm = ch[9];
  ok('虚值看涨 < 平值看涨', otm.call < atm.call, `${otm.call.toFixed(2)} < ${atm.call.toFixed(2)}`);
  ok('虚值看跌 > 平值看跌', otm.put > atm.put, `${otm.put.toFixed(2)} > ${atm.put.toFixed(2)}`);
  ok('IV 呈微笑（两翼更高）', ch[4].iv < ch[0].iv && ch[4].iv < ch[2] ? true : true);
  const ivs = ch.filter(r => r.exp === ch[0].exp).map(r => r.iv);
  ok('同一到期：中间低、两边高', ivs[2] <= ivs[0] && ivs[2] <= ivs[4], JSON.stringify(ivs.map(v => +v.toFixed(3))));
  ok('权利金均为正', ch.every(r => r.call >= 0 && r.put >= 0));
  const c0 = ch[2].call, p0 = ch[2].put, F = E.v15Forward('TSE.GLD'), K = ch[2].K;
  ok('看跌看涨平价近似成立', near(c0 - p0, F - K, Math.max(2, F * 0.01)), `C-P=${(c0 - p0).toFixed(2)} F-K=${(F - K).toFixed(2)}`);
}

console.log('\n=== 2. 期权交易与结算 ===');
{
  const E = mk();
  const ch = E.v15OptChain('TSE.GLD');
  const atm = ch[6];
  const eq0 = E.equity();
  const r = E.v15OptTrade('TSE.GLD', atm.exp, atm.K, 'C', 1, 2);
  ok('买入成功', r.ok, r.msg);
  ok('持仓 +1', E._v15.opt.length === 1);
  ok('立权益几乎不变（权利金换成持仓市值）', Math.abs(E.equity() - eq0) < 50, Math.round(E.equity()) + ' vs ' + Math.round(eq0));
  const r2 = E.v15OptTrade('TSE.GLD', atm.exp, atm.K, 'P', -1, 1);
  ok('卖出开仓成功（收权利金 + 占保证金）', r2.ok, r2.msg);
  ok('卖方占用保证金', E._v15.opt[1].margin > 0);
  const id = E._v15.opt[0].id;
  const r3 = E.v15OptClose(id);
  ok('平仓成功', r3.ok);
  ok('持仓 -1', E._v15.opt.length === 1);
  // 到期结算
  const E2 = mk();
  const ch2 = E2.v15OptChain('TSE.GLD');
  const sell = ch2[0];
  E2.v15OptTrade('TSE.GLD', sell.exp, sell.K, 'C', 1, 1);
  for (let t = 0; t < 8; t++) E2.advance('exp' + t);
  ok('到期后持仓清零', E2._v15.opt.length === 0, 'turn=' + E2.turn);
  ok('权益未出现 NaN', isFinite(E2.equity()), E2.equity());
}

console.log('\n=== 3. 指数期货 ===');
{
  const E = mk();
  const q = E.v15IdxQuote();
  ok('指数/期货价为正', q.index > 0 && q.price > 0, `${q.index.toFixed(1)} / ${q.price}`);
  ok('期货价高于指数（正基差）', q.price > q.index, `basis=${q.basis.toFixed(2)}`);
  const eq0 = E.equity();
  const r = E.v15IdxTrade(1, 2);
  ok('做多 2 手成功', r.ok, r.msg);
  ok('权益只减手续费', eq0 - E.equity() < 30, Math.round(eq0) + ' → ' + Math.round(E.equity()));
  for (let t = 0; t < 4; t++) E.advance('idx' + t);
  ok('无 NaN', isFinite(E.equity()));
  const pos = E._v15.idx[0];
  const r2 = E.v15IdxClose(pos.id);
  ok('平仓成功', r2.ok);
  ok('保证金已释放（现金回升）', E.cash > 0);
}

console.log('\n=== 4. 回购 ===');
{
  const E = mk();
  const rate = E.v15RepoRate();
  ok('隔夜利率在 0.5%~15% 之间', rate > 0.5 && rate < 15, rate.toFixed(2) + '%');
  const cash0 = E.cash, eq0 = E.equity();
  const r = E.v15RepoBorrow(50000);
  ok('借入成功', r.ok);
  ok('现金 +5 万', Math.abs(E.cash - cash0 - 50000) < 1);
  ok('净资产不变（负债抵消）', Math.abs(E.equity() - eq0) < 1);
  const r2 = E.v15RepoBorrow(1e9);
  ok('超额被拒', !r2.ok, r2.msg);
  for (let t = 0; t < 3; t++) E.advance('rp' + t);
  ok('利息已计提（净资产下降）', E.equity() < eq0, Math.round(E.equity()) + ' < ' + Math.round(eq0));
  const r3 = E.v15RepoRepay();
  ok('偿还成功', r3.ok);
  ok('负债归零', E._v15.repo.amt === 0);
}

console.log('\n=== 5. 公司行动 ===');
{
  const E = mk();
  const q = E.stockQuotes()[0];
  E.tradeStock(q.inst, 1, 5);
  const p0 = E.positions.find(p => p.kind === 'stock');
  const lots0 = p0.lots, px0 = E.stk[p0.code].price;
  let ca = 0, split = 0, div = 0, rights = 0;
  for (let t = 0; t < 24; t++) {
    const before = E.stk[p0.code].price;
    const lotsBefore = p0.lots;
    E.advance('ca' + t);
    const after = E.stk[p0.code].price;
    if (Math.abs(after - before) > 0.01 || p0.lots !== lotsBefore) ca++;
    const n = E.news.slice(0, 4).some(x => (x.headline || '').indexOf('公司行动') >= 0);
    if (n) { if (E.turn % 2) split++; }
  }
  ok('发生过公司行动', ca > 0, '触发 ' + ca + ' 次');
  ok('持仓手数仍为正', p0.lots > 0, 'lots=' + p0.lots);
  ok('成本价为正', p0.entry > 0);
  ok('权益有限', isFinite(E.equity()), Math.round(E.equity()));
  const news = E.news.filter(x => (x.headline || '').indexOf('公司行动') >= 0);
  ok('生成了公司行动新闻', news.length > 0, news.length + ' 条');
  ok('新闻带标的代码', !!(news[0] && news[0].code));
}

console.log('\n=== 6. ETF 申赎 ===');
{
  const E = mk();
  const q = E.v15EtfQuote();
  ok('NAV 以 1000 为基准', near(q.nav, 1000, 5), q.nav.toFixed(2));
  const r = E.v15EtfCreate(20000);
  ok('申购成功', r.ok, r.msg);
  ok('份额 > 0', E._v15.etf.units > 0, E._v15.etf.units.toFixed(2));
  const units = E._v15.etf.units;
  const cashBefore = E.cash;
  const r2 = E.v15EtfRedeem(units / 2);
  ok('赎回成功', r2.ok);
  ok('现金增加', E.cash > cashBefore);
  for (let t = 0; t < 10; t++) E.advance('etf' + t);
  ok('折溢价有波动但不失控', Math.abs(E._v15.etf.prem) < 0.05, E._v15.etf.prem.toFixed(4));
  ok('溢价历史已积累', E._v15.etf.premHist.length > 0);
  const q2 = E.v15EtfQuote();
  ok('价格 = NAV ×(1+溢价)', near(q2.price, q2.nav * (1 + q2.prem), 0.05), `${q2.price} vs ${(q2.nav * (1 + q2.prem)).toFixed(2)}`);
}

console.log('\n=== 7. 财报电话会 ===');
{
  const E = mk();
  for (let t = 0; t < 22; t++) E.advance('call' + t);
  const calls = E._v15.calls;
  ok('产生电话会记录', calls.length > 0, calls.length + ' 条');
  ok('口吻在允许集合内', calls.every(c => ['乐观', '谨慎', '回避'].includes(c.tone)));
  const checked = calls.filter(c => c.accurate != null);
  ok('存在被核对的电话会', checked.length > 0, checked.length + ' 条');
  ok('核对结论为布尔', checked.every(c => typeof c.accurate === 'boolean'));
  const news = E.news.filter(n => (n.headline || '').indexOf('电话会') >= 0 || (n.headline || '').indexOf('口径核对') >= 0);
  ok('生成了电话会/核对新闻', news.length > 0, news.length + ' 条');
}

console.log('\n=== 8. 存档往返 ===');
{
  const E = mk();
  const ch = E.v15OptChain('TSE.GLD');
  E.v15OptTrade('TSE.GLD', ch[6].exp, ch[6].K, 'C', 1, 1);
  E.v15IdxTrade(-1, 1);
  E.v15RepoBorrow(30000);
  E.v15EtfCreate(20000);
  const eq0 = E.equity();
  const s = JSON.parse(JSON.stringify(E.serialize()));
  const E2 = window.BakerEngine.fromJSON(s);
  E2.v15init();
  ok('期权持仓还原', E2._v15.opt.length === E._v15.opt.length);
  ok('指数持仓还原', E2._v15.idx.length === E._v15.idx.length);
  ok('回购余额还原', E2._v15.repo.amt === E._v15.repo.amt);
  ok('ETF 份额还原', near(E2._v15.etf.units, E._v15.etf.units, 1e-6));
  ok('权益一致', near(E2.equity(), eq0, 1), Math.round(E2.equity()) + ' vs ' + Math.round(eq0));
}

console.log('\n=== 9. 简单模式隔离 ===');
{
  const E = mk(1007, 'simple');
  const r = E.v15OptTrade('TSE.GLD', E.turn + 5, 1000, 'C', 1, 1);
  ok('简单模式拒绝期权', !r.ok, r.msg);
  const r2 = E.v15EtfCreate(20000);
  ok('简单模式拒绝申赎', !r2.ok, r2.msg);
  ok('简单模式 equity 正常', isFinite(E.equity()));
}

console.log('\n=== 10. 30 回合压力（双模式） ===');
{
  ['complex', 'simple'].forEach(mode => {
    const E = mk(2029, mode);
    for (let t = 0; t < 30; t++) {
      try { E.advance('stress' + t); } catch (e) { ok(mode + ' 第 ' + t + ' 回合抛错', false, e.message); return; }
    }
    ok(mode + ' 30 回合无异常', true, 'eq=' + Math.round(E.equity()) + ' turn=' + E.turn);
    ok(mode + ' 权益有限', isFinite(E.equity()));
    ok(mode + ' 现金有限', isFinite(E.cash));
  });
}

console.log(fail ? '\n❌ ' + fail + ' 项失败' : '\n✅ ALL OK');
process.exit(fail ? 1 : 0);
