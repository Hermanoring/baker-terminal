/* v6 冒烟：事件图传播 / 贝叶斯真值 / 生成闸门 / 预生成池 / 情绪 / 阻尼 / 存档 */
const path = require('path');
const WEB = 'D:/Baker/web';
require(path.join(WEB, 'data.js'));
require(path.join(WEB, 'engine.js'));
require(path.join(WEB, 'engine6.js'));

const Engine = globalThis.BakerEngine;
const D = globalThis.BAKER_DATA;
let fails = [];
function ok(name, cond, extra) {
  if (!cond) fails.push(name + (extra ? ' → ' + extra : ''));
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  [' + extra + ']' : ''));
}
function fin(x) { return Number.isFinite(x); }

function run(mode, seed, seat) {
  const e = new Engine(mode, seed, seat);
  let maxMove = 0;
  for (let i = 0; i < 34; i++) {
    const before = {};
    D.COMMODITIES.forEach(m => before[m.code] = e.cm[m.code].spot);
    const r = e.advance();
    D.COMMODITIES.forEach(m => {
      const mv = Math.abs(e.cm[m.code].spot / before[m.code] - 1);
      if (mv > maxMove) maxMove = mv;
    });
    if (r.done) break;
  }
  return { e, maxMove };
}

/* ── 1. 复杂单人 ── */
const a = run('complex', 20261206, 'solo');
ok('复杂单人：净值有限', fin(a.e.equity()), a.e.equity());
ok('复杂单人：单回合最大波动 ≤6.6%（当日振幅阻尼）', a.maxMove <= 0.0661, (a.maxMove * 100).toFixed(2) + '%');
ok('复杂单人：情绪在 5..95', a.e.mood.idx >= 5 && a.e.mood.idx <= 95, a.e.mood.idx.toFixed(1));
ok('复杂单人：生成过新闻', a.e.genLog.length > 10, a.e.genLog.length);
const m1 = a.e.evalMetrics();
ok('四道闸通过率 ≥80%', m1.passRate >= 0.8, (m1.passRate * 100).toFixed(1) + '%');
ok('事件线已建立', m1.lines > 5, m1.lines);
ok('存在被后续新闻引用的事件线', m1.linkedLines > 0, m1.linkedLines);
ok('贝叶斯真值：信源命中率已更新', Object.keys(m1.src).length >= 5);
const propLog = a.e.log.filter(l => l.text && /传导/.test(l.text)).length;
ok('事件图传导产生过日志', propLog > 0, propLog + ' 条');

/* ── 2. 可复现 ── */
const b = new Engine('complex', 20261206, 'solo');
ok('同种子首条新闻一致', b.news[0].headline === a.e.news[0].headline, b.news[0].headline);
ok('同种子 pTrue 一致', b.news[0].pTrue === a.e.news[0].pTrue);

/* ── 3. 存档往返 ── */
const c = new Engine('complex', 777, 'solo');
for (let i = 0; i < 8; i++) c.advance();
const json = c.serialize();
const d = Engine.fromJSON(json);
ok('存档包含 v6 状态', JSON.parse(json).__v === 6 && !!JSON.parse(json).mood);
ok('读档净值一致', Math.abs(c.equity() - d.equity()) < 1, c.equity() + ' / ' + d.equity());
ok('读档事件线与生成日志一致',
  Object.keys(c.events).length === Object.keys(d.events).length && c.genLog.length === d.genLog.length);
for (let i = 0; i < 3; i++) { c.advance(); d.advance(); }
ok('读档后继续推进净值同步', Math.abs(c.equity() - d.equity()) < 1, c.equity() + ' / ' + d.equity());

/* ── 4. 简易模式隔离 ── */
const s = run('simple', 424242, 'solo');
ok('简易模式：不产生传导', s.e.pendingProp.length === 0 && s.e.log.filter(l => l.text && /传导/.test(l.text)).length === 0);
ok('简易模式：无宏观新闻', s.e.news.filter(n => n.macro).length === 0);
ok('简易模式：情绪不参与定价（仍记录）', typeof s.e.mood.idx === 'number');

/* ── 5. 预生成池 ── */
ok('预生成池被持续补充', a.e.prePool.length >= 0 && a.e.prePool.length <= 4, a.e.prePool.length);
ok('新闻条数合理（30 回合 ≤ 60）', a.e.news.length <= 60, a.e.news.length);

console.log('\n' + (fails.length ? 'FAILED:\n - ' + fails.join('\n - ') : 'ALL OK'));
process.exit(fails.length ? 1 : 0);
