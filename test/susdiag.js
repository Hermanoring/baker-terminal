const fs = require('fs'), vm = require('vm');
const web = 'D:/Baker/web/';
vm.runInThisContext(fs.readFileSync(web + 'data.js', 'utf8'));
vm.runInThisContext(fs.readFileSync(web + 'engine.js', 'utf8'));

const E = new BakerEngine('solo', 4242);
const q = E.quotes();
const code = q[0].code;
console.log('start turn', E.turn, 'sus', JSON.stringify(E.sus));

let r = E.trade(code + '-D10', 1, 5);
console.log('trade ->', r.msg, '| sus', JSON.stringify(E.sus));

const open = E.news.filter(n => !n.resolved && !n.hidden);
if (open.length) { const v = E.verify(open[0].id); console.log('verify ->', v.msg, '| sus', JSON.stringify(E.sus)); }
console.log('forecast ->', E.publishForecast(q[1].code, 1, 0.05, 4).msg, '| sus', JSON.stringify(E.sus));
console.log('scheme ->', E.setScheme('related').msg, '| sus', JSON.stringify(E.sus));

for (let i = 0; i < 34; i++) {
  const before = E.susTotal();
  E.advance();
  const after = E.susTotal();
  if (after !== before) console.log('  turn ' + (i + 1) + ': sus ' + before + ' -> ' + after + '  ' + JSON.stringify(E.sus));
  if (E.state !== 'run') break;
}
console.log('END turn=' + E.turn + ' sus=' + E.susTotal() + ' ' + JSON.stringify(E.sus));
console.log('equity=' + Math.round(E.equity()) + ' paidTax=' + Math.round(E.paidTax) + ' avoided=' + Math.round(E.avoidedTax) + ' fame=' + Math.round(E.fame));
