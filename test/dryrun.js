/* 内核回归：随机机器人 vs 会看情报的机器人 */
require('../web/data.js');
var Engine = require('../web/engine.js');

function finite(v) { return typeof v === 'number' && isFinite(v); }
function bad(label, v) { if (!finite(v)) throw new Error('NaN/Inf at ' + label + ': ' + v); }

function randomBot(mode, seed) {
  var e = new Engine(mode, seed), guard = 0, trades = 0, closes = 0;
  while (e.state === 'run' && guard++ < 200) {
    var quotes = e.quotes();
    quotes.forEach(function (q) {
      bad('spot ' + q.code, q.spot);
      [10, 20, 30].forEach(function (k) { if (q.f[k] !== null) bad('future', q.f[k]); });
    });
    bad('cash', e.cash); bad('equity', e.equity());
    var r = Math.random();
    if (r < 0.45) {
      var q = quotes[Math.floor(Math.random() * quotes.length)];
      var exps = [10, 20, 30].filter(function (x) { return x > e.turn; });
      if (exps.length) {
        var res = e.trade(q.code + '-D' + exps[Math.floor(Math.random() * exps.length)],
          Math.random() < 0.5 ? 1 : -1, 1 + Math.floor(Math.random() * 10));
        if (res.ok) trades++;
      }
    } else if (r < 0.62 && e.positions.length) {
      var p = e.positions[Math.floor(Math.random() * e.positions.length)];
      if (e.closePos(p.id).ok) closes++;
    } else if (r < 0.70 && e.publicNews().length) {
      e.verify(e.publicNews()[Math.floor(Math.random() * e.publicNews().length)].id);
    } else if (r < 0.77) {
      var q2 = quotes[Math.floor(Math.random() * quotes.length)];
      e.publishForecast(q2.code, Math.random() < 0.5 ? 1 : -1, 0.05 + Math.random() * 0.08, e.turn + 1 + Math.floor(Math.random() * 4));
    } else if (r < 0.82) {
      e.buyTip();
    } else if (r < 0.85) {
      var a = e.analysts[Math.floor(Math.random() * e.analysts.length)];
      var q3 = quotes[Math.floor(Math.random() * quotes.length)];
      e.bribe(a.id, q3.code, Math.random() < 0.5 ? 1 : -1);
    } else if (r < 0.88) {
      e.setScheme(['std', 'related', 'offshore'][Math.floor(Math.random() * 3)]);
    }
    e.advance();
  }
  return { mode: mode, bot: 'random', e: e, trades: trades, closes: closes };
}

function informedBot(mode, seed) {
  var e = new Engine(mode, seed), guard = 0, trades = 0;
  while (e.state === 'run' && guard++ < 200) {
    // 1. 平掉消息已落地的仓位
    e.positions.slice().forEach(function (p) {
      if (p.exp <= e.turn + 1) return;
      if (p.openedForNews) {
        var n = e.news.filter(function (x) { return x.id === p.openedForNews; })[0];
        if (!n || n.resolved) e.closePos(p.id);
      }
    });
    // 2. 只对幅度够大的热门情报付费核实（每回合最多 2 条）
    if (e.cash > 20000) {
      var vcount = 0;
      e.publicNews().forEach(function (n) {
        if (vcount >= 2) return;
        if (n.resolved || n.verify || n.onset - e.turn > 2) return;
        if (n.mag < 0.08) return;
        if (e.cash > 20000) { e.verify(n.id); vcount++; }
      });
    }
    // 3. 对已核实为真的消息，在落地前建仓
    e.publicNews().forEach(function (n) {
      if (n.resolved || n.verify !== 'ok') return;
      if (n.onset - e.turn > 2 || n.onset - e.turn < 0) return;
      if (e.positions.some(function (p) { return p.code === n.code; })) return;
      var exps = [10, 20, 30].filter(function (x) { return x > e.turn + 1; });
      if (!exps.length) return;
      var cap = Math.min(12, Math.max(1, Math.floor(e.cm[n.code].depth * 0.012)));
      var lots = Math.min(cap, Math.floor(e.cash * 0.5 / (e.cm[n.code].spot * 10 * 0.12)));
      if (lots < 1) return;
      var res = e.trade(n.code + '-D' + exps[0], n.dir, lots);
      if (res.ok) {
        trades++;
        var p = e.positions[e.positions.length - 1];
        p.openedForNews = n.id;
      }
    });
    e.advance();
  }
  return { mode: mode, bot: 'informed', e: e, trades: trades, closes: 0 };
}

var runs = [
  randomBot('solo', 12345),
  randomBot('multi', 12345),
  informedBot('solo', 12345),
  informedBot('multi', 12345)
];

var out = runs.map(function (r) {
  var e = r.e;
  bad('final equity', e.equity());
  return {
    bot: r.bot, mode: r.mode, rating: e.result && e.result.rating,
    ret: e.result && (e.result.ret * 100).toFixed(1) + '%',
    equity: Math.round(e.equity()), sus: e.susTotal(),
    trades: r.trades, archive: e.archive.length, news: e.news.length,
    fame: Math.round(e.fame)
  };
});
console.table(out);
console.log('OK: no NaN/Inf across', out.length, 'runs');
