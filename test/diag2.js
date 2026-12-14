require('../web/data.js');
var Engine = require('../web/engine.js');

var orig = Engine.prototype.settlePos;
var tally = { close: 0, expiry: 0, final: 0, n: { close: 0, expiry: 0, final: 0 } };
Engine.prototype.settlePos = function (p, price, why) {
  var r = orig.call(this, p, price, why);
  tally[why] = (tally[why] || 0) + r.pnl;
  tally.n[why] = (tally.n[why] || 0) + 1;
  return r;
};

function run(mode) {
  var e = new Engine(mode, 12345), guard = 0;
  while (e.state === 'run' && guard++ < 200) {
    e.positions.slice().forEach(function (p) {
      if (p.openedForNews) {
        var n = e.news.filter(function (x) { return x.id === p.openedForNews; })[0];
        if (!n || n.resolved) e.closePos(p.id);
      }
    });
    e.publicNews().forEach(function (n) {
      if (n.resolved || n.verify || n.onset - e.turn > 2) return;
      if (e.cash > 20000) e.verify(n.id);
    });
    e.publicNews().forEach(function (n) {
      if (n.resolved || n.verify !== 'ok' || n.onset - e.turn > 2 || n.onset - e.turn < 0) return;
      if (e.positions.some(function (p) { return p.code === n.code; })) return;
      var exps = [10, 20, 30].filter(function (x) { return x > e.turn + 1; });
      if (!exps.length) return;
      var cap = Math.min(12, Math.max(1, Math.floor(e.cm[n.code].depth * 0.012)));
      var lots = Math.min(cap, Math.floor(e.cash * 0.5 / (e.cm[n.code].spot * 10 * 0.12)));
      if (lots < 1) return;
      var res = e.trade(n.code + '-D' + exps[0], n.dir, lots);
      if (res.ok) e.positions[e.positions.length - 1].openedForNews = n.id;
    });
    e.advance();
  }
  console.log(mode, 'equity', Math.round(e.equity()), 'paidTax', Math.round(e.paidTax), 'avoided', Math.round(e.avoidedTax));
  console.log('  tally', JSON.stringify(tally));
  return e;
}

run('multi');
tally = { close: 0, expiry: 0, final: 0, n: { close: 0, expiry: 0, final: 0 } };
run('solo');
