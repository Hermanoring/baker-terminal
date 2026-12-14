require('../web/data.js');
var Engine = require('../web/engine.js');

var e = new Engine('multi', 12345);
var guard = 0;
while (e.state === 'run' && guard++ < 200) {
  e.positions.slice().forEach(function (p) {
    if (p.openedForNews) {
      var n = e.news.filter(function (x) { return x.id === p.openedForNews; })[0];
      if (!n || n.resolved) {
        var r = e.closePos(p.id);
        console.log('  close', p.id, 'for', p.openedForNews, 'pnl', r.pnl, 'entry', p.entry.toFixed(1), 'turn', p.turn, '->', e.turn);
      }
    }
  });
  if (e.cash > 20000) {
    e.publicNews().forEach(function (n) {
      if (n.resolved || n.verify || n.onset - e.turn > 2) return;
      if (e.cash > 20000) e.verify(n.id);
    });
  }
  e.publicNews().forEach(function (n) {
    if (n.resolved || n.verify !== 'ok') return;
    if (n.onset - e.turn > 2 || n.onset - e.turn < 0) return;
    if (e.positions.some(function (p) { return p.code === n.code; })) return;
    var exps = [10, 20, 30].filter(function (x) { return x > e.turn + 1; });
    if (!exps.length) return;
    var cap = Math.min(12, Math.max(1, Math.floor(e.cm[n.code].depth * 0.012)));
    var lots = Math.min(cap, Math.floor(e.cash * 0.5 / (e.cm[n.code].spot * 10 * 0.12)));
    if (lots < 1) return;
    var before = e.cm[n.code].spot;
    var res = e.trade(n.code + '-D' + exps[0], n.dir, lots);
    if (res.ok) {
      var p = e.positions[e.positions.length - 1];
      p.openedForNews = n.id;
      console.log('T' + e.turn, 'open', p.id, 'dir', n.dir, 'mag', (n.mag * 100).toFixed(1), 'cred', n.cred.toFixed(2),
        'onset', n.onset, 'spot', before.toFixed(1), '->', e.cm[n.code].spot.toFixed(1), 'entry', res.price.toFixed(1));
    }
  });
  e.advance();
}
console.log('final', Math.round(e.equity()), 'ret', (e.result.ret * 100).toFixed(1));
