const fs = require('fs'), vm = require('vm');
const web = 'D:/Baker/web/';
vm.runInThisContext(fs.readFileSync(web + 'data.js', 'utf8'));
vm.runInThisContext(fs.readFileSync(web + 'engine.js', 'utf8'));

for (let seed = 1; seed <= 12; seed++) {
  const E = new BakerEngine('solo', seed * 7919);
  const q = E.quotes();
  const m = q[seed % q.length];
  const before = JSON.stringify(E.sus);
  E.trade(m.code + '-D10', 1, 5);
  console.log('seed ' + (seed * 7919) + ' code ' + m.code + '  before ' + before + '  after ' + JSON.stringify(E.sus) + ' total=' + E.susTotal());
  const ev = E.news.filter(n => !n.hidden && !n.resolved).map(n => n.code + '/' + n.dir + '/onset' + n.onset + '/truthy' + n.truthy);
  console.log('    news: ' + ev.join(' | '));
}
