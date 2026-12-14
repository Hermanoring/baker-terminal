/* v12 冒烟测试：媒体漂移 / L1 文案 / 跨资产 / 财报 */
const fs = require('fs');
const path = 'D:/Baker/web/';
global.window = global;
['data.js', 'data9.js', 'data11.js', 'data12.js', 'engine.js', 'engine6.js',
 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js']
  .forEach(function (f) { global.eval(fs.readFileSync(path + f, 'utf8') + '\n//# sourceURL=' + f); });
var fails = 0;
function ok(name, cond, extra) {
  if (!cond) { fails++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
  else console.log('  ✓ ' + name);
}

function run(mode, seed, turns) {
  var E = new global.BakerEngine(mode, seed, mode === 'multi' ? 'multi' : 'solo');
  E.v11init(); E.v12init();

  // 拉黑一家
  var bl = E.blacklistSource('BM', true);
  ok('可拉黑 BM', bl.ok, bl.msg);
  ok('BM 已屏蔽', E.isBlacklisted('BM'));

  var heads = {}, trustStart = {};
  E.mediaSnapshot().forEach(function (m) { trustStart[m.code] = m.trust; });

  for (var i = 0; i < turns; i++) {
    E.advance();
    E.news.forEach(function (n) { if (n.v11 && n.headline) heads[n.headline] = 1; });
  }

  var snap = E.mediaSnapshot();
  var drifted = snap.filter(function (m) { return m.trust !== trustStart[m.code]; });
  ok('媒体立场发生漂移（≥3 家）', drifted.length >= 3, drifted.map(function (m) { return m.code + ':' + trustStart[m.code] + '→' + m.trust; }));

  var tot = 0; snap.forEach(function (m) { tot += m.hits + m.misses; });
  ok('有结案样本', tot >= 8, tot);
  ok('信任值在合法区间', snap.every(function (m) { return m.trust >= 5 && m.trust <= 96; }));

  var uniq = Object.keys(heads).length;
  var v11n = E.news.filter(function (n) { return n.v11; }).length;
  ok('新闻文案不重复度 ≥ 60%', v11n === 0 || uniq / v11n >= 0.6, uniq + '/' + v11n);
  ok('全部 v11 新闻都过了 L1（voice12）', E.news.filter(function (n) { return n.v11 && !n.voice12; }).length === 0);

  // 通读：标题不应有 undefined / 空
  var bad = E.news.filter(function (n) {
    return !n.headline || /undefined|NaN/.test(n.headline + (n.body || ''));
  });
  ok('无 undefined/NaN 文案', bad.length === 0, bad.slice(0, 2).map(function (n) { return n.headline; }));

  // 跨资产
  ok('跨资产传导有记录', E.crossLog.length > 0, E.crossLog.length);
  var kinds = {};
  E.crossLog.forEach(function (c) { c.to.forEach(function (t) { kinds[t.split('.')[0]] = (kinds[t.split('.')[0]] || 0) + 1; }); });
  ok('传导覆盖股票', (kinds.STK || 0) > 0, kinds);
  ok('传导覆盖外汇', (kinds.FX || 0) > 0, kinds);
  ok('传导覆盖代币', (kinds.COIN || 0) > 0, kinds);

  // 财报
  var codes = Object.keys(E.qrep);
  ok('两家以上公司产出季报', codes.length >= 5, codes.length);
  var anyArr = E.qrep[codes[0]] || [];
  ok('季报数量 ≥1（' + (turns >= 10 ? 1 : 0) + ' 季）', turns < 10 || anyArr.length >= 1, anyArr.length);
  if (anyArr.length) {
    var r = anyArr[0];
    ok('季报字段完整', typeof r.rev === 'number' && typeof r.np === 'number' && typeof r.eps === 'number' && typeof r.gross === 'number');
    ok('净利与 EPS 与股本自洽', Math.abs(r.np - r.eps * 1e8 * (E.coOf(codes[0]).shares)) / Math.max(1, r.np) < 0.02, [r.np, r.eps]);
  }
  var book = E.companyBook(codes[0]);
  ok('公司账本可读', !!book && Array.isArray(book.reports), book && book.reports.length);

  // 存档
  var json = E.serialize();
  var E2 = global.BakerEngine.fromJSON(json);
  ok('读档后媒体立场一致', JSON.stringify(E2.mediaSnapshot().map(function (m) { return [m.code, m.trust, m.bias]; }))
    === JSON.stringify(E.mediaSnapshot().map(function (m) { return [m.code, m.trust, m.bias]; })));
  ok('读档后季报一致', JSON.stringify(E2.qrep) === JSON.stringify(E.qrep));
  ok('读档后净值一致', Math.abs(E2.equity() - E.equity()) < 1);
  ok('读档后拉黑状态保留', E2.isBlacklisted('BM'));
  var before = E2.turn;
  E2.advance();
  ok('读档后可继续推进', E2.turn === before + 1, [before, E2.turn]);
  return E;
}

console.log('── solo ──');
run('solo', 20261206, 24);
console.log('── multi ──');
run('multi', 777001, 24);

console.log(fails === 0 ? '\nALL OK' : '\nFAILED: ' + fails);
process.exit(fails ? 1 : 0);
