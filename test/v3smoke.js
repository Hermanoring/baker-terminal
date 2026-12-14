/* v3 冒烟测试：渠道、核实分档、股票、K 线、存档读档 */
require('../web/data.js');
var Engine = require('../web/engine.js');
var D = globalThis.BAKER_DATA;

function run(mode, seed) {
  console.log('=== ' + mode + ' seed=' + seed + ' ===');
  var E = new Engine(mode, seed);
  var rnd = (function (s) { return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })(seed + 1);
  var stockTrades = 0, verifies = 0;

  for (var t = 0; t < 40 && E.state === 'run'; t++) {
    // 偶尔升级渠道
    if (E.channels.lv < 4 && rnd() < 0.25) {
      var r = E.upgradeChannel();
      if (r.ok) console.log('  ' + r.msg + '  剩余现金 ' + Math.round(E.cash));
    }
    // 核实
    var cand = E.publicNews().filter(function (n) { return !n.resolved && (!n.checks || !n.checks.length); });
    if (cand.length && rnd() < 0.6) {
      var n = cand[Math.floor(rnd() * cand.length)];
      var tiers = ['quick', 'std', 'deep', 'pi'];
      var tier = tiers[Math.min(3, Math.floor(rnd() * (E.channels.lv + 1)))];
      var vr = E.verify(n.id, tier);
      if (vr.ok) { verifies++; }
    }
    // 股票交易
    if (rnd() < 0.55) {
      var q = E.stockQuotes();
      var s = q[Math.floor(rnd() * q.length)];
      var dir = rnd() < 0.5 ? 1 : -1;
      var lots = 1 + Math.floor(rnd() * 20);
      var tr = E.trade(s.inst, dir, lots);
      if (tr.ok) stockTrades++;
    }
    // 平掉部分股票仓位
    E.positions.slice().forEach(function (p) {
      if (p.kind === 'stock' && rnd() < 0.25) E.closePos(p.id);
    });
    // 商品交易
    if (rnd() < 0.5) {
      var m = D.COMMODITIES[Math.floor(rnd() * D.COMMODITIES.length)];
      var exp = D.COMMODITIES && [10, 20, 30].filter(function (e) { return e > E.turn; })[0];
      if (exp) E.trade(m.code + '-D' + exp, rnd() < 0.5 ? 1 : -1, 1 + Math.floor(rnd() * 5));
    }
    E.advance();
    if (t === 12) {
      // 中途存档 → 读档 → 继续
      var json = E.serialize();
      var E2 = Engine.fromJSON(json);
      var a = E.equity(), b = E2.equity();
      if (Math.abs(a - b) > 1) throw new Error('存档读档净值不一致 ' + a + ' vs ' + b);
      E = E2;
      console.log('  存档读档 OK  D' + E.turn + '  净值 ' + Math.round(a));
    }
  }

  var eq = E.equity();
  // K 线检查
  var badCandle = 0, counts = {};
  D.COMMODITIES.forEach(function (m) {
    var arr = E.candlesOf(m.code);
    counts[m.code] = arr.length;
    arr.forEach(function (c) {
      if (!(c.h >= Math.max(c.o, c.c) - 1e-6 && c.l <= Math.min(c.o, c.c) + 1e-6)) badCandle++;
      if (!isFinite(c.o + c.h + c.l + c.c)) badCandle++;
    });
  });
  var badStockCandle = 0;
  D.COMPANIES.forEach(function (c) {
    E.candlesOf('STK.' + c.code).forEach(function (k) {
      if (!(k.h >= Math.max(k.o, k.c) - 1e-6 && k.l <= Math.min(k.o, k.c) + 1e-6)) badStockCandle++;
    });
  });

  console.log('  回合 ' + E.turn + '  状态 ' + E.state + '  净值 ' + Math.round(eq) +
    '  收益率 ' + ((eq / E.startCash - 1) * 100).toFixed(1) + '%');
  console.log('  渠道 L' + E.channels.lv + '  核实次数 ' + verifies + '  股票开仓 ' + stockTrades +
    '  持仓 ' + E.positions.length + '  平仓 ' + E.closed.length);
  console.log('  K线根数 ' + JSON.stringify(counts) + '  坏K线 ' + badCandle + '/' + badStockCandle);
  console.log('  监察 ' + E.susTotal() + '  知名度 ' + E.fame.toFixed(1) + '  档案 ' + E.archive.length);
  if (!isFinite(eq)) throw new Error('净值 NaN');
  if (badCandle || badStockCandle) throw new Error('存在非法 K 线');
  return eq;
}

run('solo', 777);
run('multi', 888);
console.log('\n全部通过');
