const fs = require('fs'), vm = require('vm');
const web = 'D:/Baker/web/';
vm.runInThisContext(fs.readFileSync(web + 'data.js', 'utf8'));
vm.runInThisContext(fs.readFileSync(web + 'engine.js', 'utf8'));

for (let s = 1; s <= 6; s++) {
  const E = new BakerEngine('solo', s * 1013);
  const q = E.quotes();
  const m = q[s % q.length];
  E.trade(m.code + '-D10', 1, 5);
  E.setScheme('related');
  let guard = 0;
  while (E.state === 'run' && guard++ < 60) E.advance();
  const big = E.closed.filter(p => p.pnl > 50000).map(p => p.id + ':' + Math.round(p.pnl));
  console.log('seed ' + (s * 1013) + ' ' + m.code + ' | sus ' + JSON.stringify(E.sus) + ' total ' + E.susTotal() +
    ' | eq ' + Math.round(E.equity()) + ' | closed ' + E.closed.map(p => p.id + ' pnl=' + Math.round(p.pnl) + ' lots=' + p.lots + ' exp=' + p.exp).join('; ') +
    ' | big ' + (big.join(',') || 'none'));
}
