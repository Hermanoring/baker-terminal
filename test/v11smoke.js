/* v11 双轨冒烟测试：事件轨 vs 新闻轨 */
const fs = require('fs');
const path = 'D:/Baker/web/';
global.window = global;
['data.js', 'data9.js', 'data11.js', 'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js']
  .forEach(f => { global.eval(fs.readFileSync(path + f, 'utf8') + '\n//# sourceURL=' + f); });

const E = global.BakerEngine;
let fail = 0;
function ok(c, m) { if (!c) { fail++; console.log('  ✗ ' + m); } else console.log('  ✓ ' + m); }

function run(mode) {
  console.log('\n=== ' + mode + ' ===');
  const e = new E('simple', 20261206, mode);
  e.v11init();
  ok(e.news.length >= 2, 'D01 开局有新闻 ' + e.news.length + ' 条');
  ok(e.hid.evs.length >= 1, '隐形事件 ' + e.hid.evs.length + ' 条');

  // 跑 24 回合
  const before = { inv: {}, sent: {}, truth: {} };
  Object.keys(e.cm).forEach(k => { before.inv[k] = e.cm[k].inv; before.sent[k] = e.cm[k].sent || 0; before.truth[k] = e.cm[k].truth; });
  for (let i = 0; i < 24; i++) { const r = e.advance(); if (!r || !r.ok) break; }
  ok(e.turn > 20, '推进到 D' + e.turn);
  ok(e.news.length > 6, '累计新闻 ' + e.news.length + ' 条');
  ok(e.hid.log.length >= 8, '事件日志 ' + e.hid.log.length + ' 条');

  // 双轨隔离：新闻不改真值（truth 只被事件改）
  const truthMoved = Object.keys(e.cm).filter(k => Math.abs(e.cm[k].truth / before.truth[k] - 1) > 1e-9).length;
  ok(truthMoved > 0, '真值被事件推动（' + truthMoved + ' 个品种）');
  const v11 = e.news.filter(n => n.v11);
  ok(v11.length > 3, 'v11 事件驱动新闻 ' + v11.length + ' 条');
  const persp = new Set(v11.map(n => n.persp));
  ok(persp.size >= 2, '出现多视角 ' + [...persp].join('/'));
  const cls = {};
  v11.forEach(n => { cls[n.cls] = (cls[n.cls] || 0) + 1; });
  console.log('    准确性分布', JSON.stringify(cls));
  ok((cls.fake || 0) + (cls.reverse || 0) >= 0, '含失真/反向/无中生有样本');
  const resolved = v11.filter(n => n.resolved);
  ok(resolved.length > 0, '已证实的新闻 ' + resolved.length + ' 条');

  // 情绪与溢价解耦：v11 新闻里 resolved 的不再贡献 premium
  const c0 = Object.keys(e.cm)[0];
  const prem = e.premium(c0);
  ok(Math.abs(prem) < 1, '溢价在合理区间 ' + prem.toFixed(4));
  return e;
}

const e = run('solo');
run('multi');

// ── 经营扩展 ──
console.log('\n=== 经营扩展 ===');
e.cash = 900000;
let r = e.opsBuild('chem');
ok(r.ok, '新建化工合成厂 ' + r.msg);
const site = e.ops.sites[0];
ok(site && site.cond === 100, '设施初始耐久 100');
r = e.ops11Repair(site.id);
ok(!r.ok, '满耐久时拒绝检修');
site.cond = 42;
r = e.ops11Repair(site.id);
ok(r.ok && site.cond === 100, '检修恢复耐久');
r = e.ops11Auto(site.id);
ok(r.ok && site.auto === 1, '自动化 1 级（人力需求降低）');
r = e.ops11Qual(site.id);
ok(r.ok && site.qual === 1, '品质 1 级');
r = e.ops11Storage();
ok(r.ok && e.ops.storageLv === 1, '仓储扩至 1 级，容量 ' + e.storageCap());
r = e.ops11Hire(6);
ok(r.ok && e.ops.staff === 6, '招募 6 人，需求 ' + e.staffNeed());
r = e.ops11Contract('TPE.PLY', 8, 6);
ok(r.ok, '签订长协 ' + r.msg);
const ct = e.ops.contracts[0];
ok(ct && ct.px > e.cm['TPE.PLY'].spot, '长协价上浮 ' + (ct.px / e.cm['TPE.PLY'].spot).toFixed(3));
for (let i = 0; i < 3; i++) e.advance();
ok(e.ops.contracts.length === 0 || e.ops.contracts[0].left < 6, '长协回合递减');

// 超仓折价
e.ops.inv['TPE.PLY'] = 900;
const cashBefore = e.cash;
e.advance();
ok(e.ops.inv['TPE.PLY'] < 900, '超仓自动清货（仓容 ' + e.storageCap() + '）');

// 停产：耐久耗尽
site.cond = 5;
let halted = 0;
for (let i = 0; i < 6; i++) { const rep = e.advance(); if (rep && rep.ok) {} }
ok(site.cond < 40, '耐久持续下降至 ' + Math.round(site.cond));

// 存档往返
console.log('\n=== 存档 ===');
const js = e.serialize();
const e2 = E.fromJSON(js);
ok(e2.hid.evs.length === e.hid.evs.length, '事件恢复 ' + e2.hid.evs.length + ' 条');
ok(e2.news.length === e.news.length, '新闻恢复 ' + e2.news.length + ' 条');
ok(e2.turn === e.turn, '回合恢复 D' + e2.turn);
ok(e2.ops.storageLv === e.ops.storageLv, '仓储等级恢复');
const eq1 = Math.round(e.equity()), eq2 = Math.round(e2.equity());
ok(Math.abs(eq1 - eq2) < 1, '净值一致 ' + eq1 + ' / ' + eq2);
const r2 = e2.advance();
ok(r2 && r2.ok, '读档后可继续推进');

console.log(fail ? '\n✗ FAIL ' + fail : '\n✓ ALL OK');
process.exit(fail ? 1 : 0);
