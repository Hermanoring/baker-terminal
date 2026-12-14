/* v8 冒烟：经营 / 基金 / 代币 / 存档 */
const fs = require('fs');
const path = 'D:/Baker/web/';
global.window = global;
global.localStorage = { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; }, removeItem(k) { delete this._d[k]; } };
global.navigator = { userAgent: 'node' };
function load(f) { eval(fs.readFileSync(path + f, 'utf8')); }
load('data.js'); load('engine.js'); load('engine6.js'); load('engine8.js');

let fail = 0;
function ok(c, m) { console.log((c ? '  ok  ' : ' FAIL ') + m); if (!c) fail++; }

for (const mode of ['complex', 'simple']) {
  const e = new window.BakerEngine(mode, 20261206, 'solo');
  e.v8init();
  console.log('--- ' + mode + ' ---');
  ok(e.funds.length === 4, '4 只基金');
  ok(e.coins.length === 3, '3 种代币');

  const r1 = e.fundTrade('FD-TCI', 1, 20000);
  ok(r1.ok && e.fundQuote('FD-TCI').units > 0, '申购基金');
  ok(Math.abs(e.cash - 180000) < 1, '现金扣减');

  const ct = e.tradeCoin('SRC', 1, 2);
  ok(ct.ok, '买入代币');

  if (mode === 'complex') {
    ok(e.opsBuild('mine').ok, '建采矿站');
    ok(e.opsBuild('refine').ok, '建精炼厂');
    const pw = e.opsPower();
    ok(pw.need > pw.supply, '电力缺口（' + pw.supply + '/' + pw.need + '）');
    ok(e.opsBuild('power').ok === false, '资金不足时建站被拒');
  }

  let bad = 0;
  for (let i = 0; i < 8; i++) {
    const r = e.advance();
    if (!r || !r.ok) { bad++; break; }
    [e.cash, e.equity(), e.marginRatio(), e.fundQuote('FD-TCI').nav, e.coins[0].price]
      .forEach(v => { if (!isFinite(v)) bad++; });
  }
  ok(bad === 0, '推进 8 回合无 NaN/Inf');

  if (mode === 'complex') {
    const sm = e.opsSummary();
    ok(sm.report && isFinite(sm.report.net), '经营日结 净=' + Math.round(sm.report.net));
    ok(e.ops.sites.length === 2, '产线 2 条');
  }
  ok(e.fundQuote('FD-TCI').nav > 0, '基金净值 ' + e.fundQuote('FD-TCI').nav.toFixed(2));
  ok(e.coins[0].price > 0, '代币价格 ' + e.coins[0].price.toFixed(2));

  // 平掉代币仓
  const cp = e.positions.filter(p => p.kind === 'coin')[0];
  if (cp) {
    const cc = e.closePos(cp.id);
    ok(cc.ok && /已平仓/.test(cc.msg), '代币平仓 ' + cc.msg);
  }

  // 赎回
  const r2 = e.fundTrade('FD-TCI', -1, 5000);
  ok(r2.ok, '赎回基金');

  // 存档往返
  const s = e.serialize();
  const e2 = window.BakerEngine.fromJSON(typeof s === 'string' ? s : JSON.stringify(s));
  ok(Math.abs(e2.cash - e.cash) < 1, '读档现金一致');
  ok(e2.funds.length === 4 && e2.ops.sites.length === e.ops.sites.length, '读档保留基金/产线');
  ok(Math.abs(e2.fundQuote('FD-TCI').nav - e.fundQuote('FD-TCI').nav) < 0.01, '读档净值一致');
  const r3 = e2.advance();
  ok(r3 && r3.ok && isFinite(e2.equity()), '读档后可继续推进');
}

console.log(fail === 0 ? '\nALL OK' : '\n' + fail + ' FAILED');
process.exit(fail ? 1 : 0);
