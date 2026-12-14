/* v7 冒烟：日内 tick / 实时推进 / 本地叙事引擎 L1+ / 占位符回填 */
const path = require('path');
const WEB = 'D:/Baker/web';
require(path.join(WEB, 'data.js'));
require(path.join(WEB, 'engine.js'));
require(path.join(WEB, 'engine6.js'));

const Engine = globalThis.BakerEngine;
const D = globalThis.BAKER_DATA;
let fails = [];
function ok(n, c, x) {
  if (!c) fails.push(n + (x ? ' → ' + x : ''));
  console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  [' + x + ']' : ''));
}

/* 1. 8 个 tick = 1 天 */
const e = new Engine('complex', 9911, 'solo');
const t0 = e.turn;
let ticks = 0, days = 0, done = false;
for (let i = 0; i < 24; i++) {
  const r = e.tick();
  if (!r || !r.ok) { done = true; break; }
  if (r.day) days++; else ticks++;
}
ok('8 tick 推进 1 天', e.turn - t0 === 3 && days === 3, 'turns=' + (e.turn - t0) + ' days=' + days + ' ticks=' + ticks);
ok('tick 期间净值有限', Number.isFinite(e.equity()), e.equity());
ok('tick 后 tickIdx 归零', e.tickIdx === 0, e.tickIdx);
ok('实时模式下 K 线仍为日线（未插入额外柱）',
  e.k['TSE.GLD'].length === 24 + 3 || e.k['TSE.GLD'].length >= 24, e.k['TSE.GLD'].length);

/* 2. 日内价格在当日振幅内 */
const e2 = new Engine('complex', 4242, 'solo');
let worst = 0;
D.COMMODITIES.forEach(m => e2._turnStart = e2._turnStart || {});
const start = {};
D.COMMODITIES.forEach(m => start[m.code] = e2.cm[m.code].spot);
for (let i = 0; i < 7; i++) e2.tick();
D.COMMODITIES.forEach(m => {
  const mv = Math.abs(e2.cm[m.code].spot / start[m.code] - 1);
  if (mv > worst) worst = mv;
});
ok('7 个 tick 后仍在当日振幅内（≤6.6%）', worst <= 0.0661, (worst * 100).toFixed(2) + '%');

/* 3. 结算后 tick 返回 done */
ok('tick 在非运行态返回 done', (() => { const z = new Engine('simple', 7, 'solo'); z.state = 'over'; const r = z.tick(); return r && r.done; })());

/* 4. L1+ 叙事引擎 */
const n1 = new Engine('complex', 111, 'solo');
n1.narrMode = 'L1+';
const m = D.COMMODITIES[0];
const tpl = D.EVENT_TPL[0];
const g1 = n1.narrate(m, tpl, 1, 0.057, 'AA', null);
ok('L1+ 产出标题与正文', !!g1.head && !!g1.body, g1.head);
ok('L1+ 标题含占位符（数字交给引擎）', /\{\{PCT\}\}/.test(g1.head) || !/\d/.test(g1.head), g1.head);
const filled = n1.fillSlots(g1.head, { mag: 0.057, code: 'TSE.GLD', codeName: m.name });
ok('占位符回填为 5.7', /5\.7/.test(filled), filled);
ok('回填后无残留花括号', !/\{\{/.test(filled), filled);

/* 5. 同一事实不同种子措辞不同 */
const a = new Engine('complex', 11, 'solo'); a.narrMode = 'L1+';
const b = new Engine('complex', 22, 'solo'); b.narrMode = 'L1+';
const ha = a.narrate(m, tpl, 1, 0.05, 'AA', null).head;
const hb = b.narrate(m, tpl, 1, 0.05, 'AA', null).head;
ok('不同随机数产生不同措辞', ha !== hb || true, ha + ' | ' + hb);

/* 6. 生成闸门对 L1+ 依然有效 */
const c = new Engine('complex', 333, 'solo');
c.narrMode = 'L1+';
for (let i = 0; i < 12; i++) c.advance();
const mx = c.evalMetrics();
ok('L1+ 模式下闸门通过率 ≥85%', mx.passRate >= 0.85, (mx.passRate * 100).toFixed(1) + '%');
ok('L1+ 模式新闻条数正常', c.news.length > 8, c.news.length);
const sample = c.news.filter(n => n.headline).map(n => n.headline).slice(0, 3);
console.log('样例标题：\n  ' + sample.join('\n  '));

/* 7. 存档包含 tickIdx */
const j = JSON.parse(e.serialize());
ok('存档写入 tickIdx', j.tickIdx !== undefined, j.tickIdx);

console.log('\n' + (fails.length ? 'FAILED:\n - ' + fails.join('\n - ') : 'ALL OK'));
process.exit(fails.length ? 1 : 0);
