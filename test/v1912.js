/* v19.12：视图角标 + 右栏联动的纯逻辑自检 */
var fs = require('fs');
var path = require('path');
var root = path.join(__dirname, '..');
var win = {};
new Function('window', fs.readFileSync(path.join(root, 'web', 'data1912.js'), 'utf8'))(win);
var B = win.BakerBadge1912;

var fails = 0, checks = 0;
function ok(n, c, x) { checks++; if (c) console.log('ok   ' + n + (x ? '  ' + x : '')); else { fails++; console.log('FAIL ' + n + (x ? '  ' + x : '')); } }

ok('模块已导出', !!B);
var c0 = B.counts(null);
ok('空引擎返回五个 0', ['open', 'biz', 'mkt', 'info', 'arch'].every(function (k) { return c0[k] === 0; }), JSON.stringify(c0));

var E = {
  turn: 7,
  news: [
    { onset: 7 }, { onset: 7 }, { onset: 5 }, { onset: 3 }
  ],
  positions: [{ kind: 'fut' }, { kind: 'contract' }],
  orders: [{}, {}],
  trades: [{}, {}, {}],
  i196: { forwards: [{}, {}] },
  i197: { items: [{}, {}, {}] },
  i195: { shelf: [{}, {}] }
};
var c1 = B.counts(E);
ok('open = 本回合新增 2', c1.open === 2, '实际 ' + c1.open);
ok('biz = 远期 2 + 合同 1 = 3', c1.biz === 3, '实际 ' + c1.biz);
ok('mkt = 持仓 2 + 挂单 2 = 4', c1.mkt === 4, '实际 ' + c1.mkt);
ok('info = 把柄 3 + 货架 2 = 5', c1.info === 5, '实际 ' + c1.info);
ok('arch 不显示数字（=0）', c1.arch === 0, '实际 ' + c1.arch);

// 缺字段不能抛
var bad = B.counts({ turn: 'x', news: null, positions: undefined });
ok('脏数据不抛错', !!bad && typeof bad.open === 'number');
var bad2 = B.counts({ positions: [null, undefined, { kind: 'contract' }] });
ok('脏持仓仍能数合同', bad2.biz === 1, '实际 ' + bad2.biz);

// 右栏联动表
ok('五个视图都有右栏默认页', ['open', 'biz', 'mkt', 'info', 'arch'].every(function (v) { return typeof B.rightFor(v) === 'string'; }));
ok('未知视图返回 null', B.rightFor('zzz') === null);
ok('右栏页签合法', ['pos', 'risk', 'books', 'co', 'factory', 'log'].indexOf(B.rightFor('biz')) >= 0);

console.log(fails ? ('\nFAILED ' + fails + ' / ' + checks) : ('\nALL OK (' + checks + ' checks)'));
process.exit(fails ? 1 : 0);
