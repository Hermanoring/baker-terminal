/* v19.11 多视图：数据层自检（不依赖浏览器） */
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var win = { localStorage: null };
var code = fs.readFileSync(path.join(root, 'web', 'data1911.js'), 'utf8');
new Function('window', code)(win);
var D = win.BakerViewData1911;

var fails = 0, checks = 0;
function ok(name, cond, extra) {
  checks++;
  if (cond) console.log('ok   ' + name + (extra ? '  ' + extra : ''));
  else { fails++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); }
}

ok('模块已导出', !!D);
ok('五个视图', D.VIEWS.length === 5, '实际 ' + D.VIEWS.length);
ok('全部视图', D.ALL && D.ALL.id === 'all');

// 静态页签（app.html 里写死的）+ 运行期补挂的
var html = fs.readFileSync(path.join(root, 'web', 'app.html'), 'utf8');
var leftBlock = html.slice(html.indexOf('data-tab="news"') - 400, html.indexOf('data-tab="ar"') + 400);
var statics = (leftBlock.match(/data-tab="([a-z0-9]+)"/g) || []).map(function (s) { return s.replace(/.*"([a-z0-9]+)".*/, '$1'); });
var dynamic = ['intel', 'mch', 'dirt', 'resale', 'lab', 'annals'];
var all = statics.concat(dynamic);

ok('静态页签解析到 12 个', statics.length === 12, statics.join(','));
ok('总页签 18 个', all.length === 18, '实际 ' + all.length);

var seen = {}, dup = [];
all.forEach(function (t) {
  var v = D.viewOf(t);
  if (!v) { dup.push(t + '(未归类)'); return; }
  if (seen[t]) dup.push(t + '(重复)');
  seen[t] = v;
});
ok('每个页签都归到一个视图', dup.length === 0, dup.join(' '));

var covered = {};
D.VIEWS.forEach(function (v) { v.tabs.forEach(function (t) { covered[t] = (covered[t] || 0) + 1; }); });
var dup2 = Object.keys(covered).filter(function (k) { return covered[k] > 1; });
ok('没有页签被两个视图同时收', dup2.length === 0, dup2.join(' '));

var unknown = Object.keys(covered).filter(function (t) { return all.indexOf(t) < 0; });
ok('视图里没有不存在的页签', unknown.length === 0, unknown.join(' '));

var total = D.VIEWS.reduce(function (n, v) { return n + v.tabs.length; }, 0);
ok('视图页签总数 = 18', total === 18, '实际 ' + total);

ok('tabsOf(全部) 为 null', D.tabsOf('all') === null);
ok('tabsOf(开市) 三项', D.tabsOf('open').length === 3);
ok('tabsOf(不存在) 为 null', D.tabsOf('nope') === null);
ok('viewOf 反查一致', D.viewOf('kline') === 'mkt' && D.viewOf('annals') === 'info');

// 视图 id 唯一
var ids = D.VIEWS.map(function (v) { return v.id; });
ok('视图 id 唯一', ids.length === new Set(ids).size, ids.join(','));
// 每个视图都有文案
ok('每个视图都有 tip', D.VIEWS.every(function (v) { return v.tip && v.tip.length > 10; }));

console.log(fails ? ('\nFAILED ' + fails + ' / ' + checks) : ('\nALL OK (' + checks + ' checks)'));
process.exit(fails ? 1 : 0);
