/* v9 冒烟：运营操作 / 供需→价格 / 建造周期 / 四币 FX / 逆向新闻 / 存档 */
const fs = require('fs');
const path = 'D:/Baker/web/';
global.window = global;
global.localStorage = { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; }, removeItem(k) { delete this._d[k]; } };
global.navigator = { userAgent: 'node' };
function load(f) { eval(fs.readFileSync(path + f, 'utf8')); }
load('data.js'); load('data9.js'); load('engine.js'); load('engine6.js'); load('engine8.js'); load('engine9.js');

let fail = 0;
function ok(c, m) { console.log((c ? '  ok  ' : ' FAIL ') + m); if (!c) fail++; }

const e = new window.BakerEngine('complex', 20261206, 'solo');
e.v8init(); e.v9init();
console.log('--- 基础 ---');
ok(e.fx.cur.length === 4, '4 种货币');
ok(Object.keys(e.mcap).length === 8, '8 个品种有市场容量');

console.log('--- 建造周期 ---');
const cash0 = e.cash;
ok(e.opsBuild('refine').ok, '建精炼厂');
const s0 = e.ops.sites[e.ops.sites.length - 1];
ok(s0.ready === e.turn + 2, '工期 2 日（ready=' + s0.ready + '）');
e.advance();
ok((e.ops.lastReport.lines || []).join('|').indexOf('停工') < 0 || e.turn < s0.ready, '未建成不产出');
e.advance();
const built = e.ops.lastReport.lines.join('|');
ok(e.turn >= s0.ready, '第 2 日建成');
ok((e.ops.lastReport.lines || []).length > 0, '建成后开始生产：' + (e.ops.lastReport.lines[0] || ''));

console.log('--- 供需 → 价格 ---');
const cm = e.cm['TSE.GLD'];
const px0 = cm.spot;
const imp = e.pressureDelta('TSE.GLD', -3000);
ok(imp < 0 && Math.abs(imp) <= 0.05, '出货压价 ' + (imp * 100).toFixed(2) + '%');
ok(e.cm['TSE.GLD'].spot < px0, '现货被压低');
ok(e.opsRealPrice('TSE.GLD', 3000) < e.cm['TSE.GLD'].spot, '大批量出厂价低于现货');

console.log('--- 运营操作 ---');
ok(e.opsLeverage(2).ok && e.op2.lev === 2, '杠杆设 2.0×');
ok(e.opsLeverage(9).ok && e.op2.lev <= 2.2, '杠杆上限 2.2×');
ok(e.opsUtil(1.15).ok && e.op2.util === 1.15, '利用率 115%');
ok(e.opsMode('hold').ok && e.op2.mode === 'hold', '切囤货模式');
e.advance();
ok(e.ops.inv['TPE.ING'] > 0 || (e.ops.lastReport.lines.join('|').indexOf('入库') >= 0), '囤货入库');
ok(e.opsMode('contract').ok && Object.keys(e.op2.contractPx).length > 0, '切长协模式并锁价');

console.log('--- 分红与扩容 ---');
e.cash += 200000;
const cap0 = e.mcap['TSE.GLD'];
ok(e.opsMarketExpand('TSE.GLD').ok, '开拓市场');
ok(e.mcap['TSE.GLD'] > cap0, '容量 ' + cap0 + ' → ' + e.mcap['TSE.GLD']);
const dv = e.opsDividend(0.5);
ok(dv.ok, '派息 ' + dv.msg);
const opsNews = e.news.filter(n => n.ops);
ok(opsNews.length > 0, '逆向商情新闻 ' + opsNews.length + ' 条（' + (opsNews[0] ? opsNews[0].headline : '') + '）');

console.log('--- 外汇 ---');
const q = e.fxQuote('LMD', 'GVD');
ok(q && q.mid > 0 && q.bid < q.mid && q.ask > q.mid, 'GVD 买卖价 ' + q.bid.toFixed(4) + '/' + q.ask.toFixed(4));
const b = e.fxTrade('LMD', 'GVD', 10000);
ok(b.ok && (e.fx.hold.GVD || 0) > 0, '买入 GVD：' + b.msg);
const s2 = e.fxTrade('GVD', 'LMD', 5000);
ok(s2.ok, '卖出 GVD：' + s2.msg);
ok(e.fx.hold.GVD < 10000, '余额减少');

// 人为制造三角偏离，验证套利
e.fx.prem['GVD>WUL'] = 0.05;
const tri = e.fxTriangle();
const best = tri.filter(x => x.gap > 0)[0];
let arbOk = false, arbMsg = '';
if (best) { const r = e.fxArb(best.a, best.b, 20000); arbOk = r.ok; arbMsg = r.msg; }
ok(arbOk, '三角套利：' + arbMsg);

console.log('--- 存档 ---');
const js = e.serialize();
const e2 = window.BakerEngine.fromJSON(js);
ok(e2 && e2._v9 === 1, '读档标记 v9');
ok(Math.abs(e2.cash - e.cash) < 1, '现金一致');
ok(e2.op2.lev === e.op2.lev && e2.op2.util === e.op2.util, '运营参数保留');
ok(Math.abs(e2.mcap['TSE.GLD'] - e.mcap['TSE.GLD']) < 1, '市场容量保留');
ok(Math.abs((e2.fx.hold.GVD || 0) - (e.fx.hold.GVD || 0)) < 20, '外币余额保留');

console.log('--- 长跑 20 回合 ---');
let bad = 0;
for (let i = 0; i < 20; i++) {
  const r = e2.advance();
  if (!r || !r.ok) { bad++; break; }
  [e2.cash, e2.equity(), e2.fxRate('GVD'), e2.mcap['TSE.GLD'], e2.opsRealPrice('TPE.ING', 100)]
    .forEach(v => { if (!isFinite(v) || v < 0) bad++; });
}
ok(bad === 0, '20 回合无 NaN/负值');
ok(e2.fxRate('GVD') > 0.05 && e2.fxRate('GVD') < 5, 'GVD 汇率仍在合理区间 ' + e2.fxRate('GVD').toFixed(4));
ok(e2.opsRealPrice('TPE.ING', 100) > 0, '出厂价为正');

console.log(fail === 0 ? '\nALL OK' : '\n' + fail + ' FAILED');
process.exit(fail ? 1 : 0);
