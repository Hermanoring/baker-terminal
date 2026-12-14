/* v19.3 K 线引擎 v2 冒烟测试：node test/v193k.js */
'use strict';
const L = require('./load.js');

const { E, loaded, failed } = L.boot(20261211, 'complex', 'solo', {
  verbose: false,
  inits: ['v11init', 'v12init', 'v14init', 'v15init', 'v16init', 'v17init', 'v18init']
});

let bad = 0;
function ok(cond, label, extra) {
  if (cond) console.log('ok   ' + label + (extra === undefined ? '' : '  ' + extra));
  else { bad++; console.log('X    ' + label + '  ' + (extra === undefined ? '' : extra)); }
}

ok(loaded.indexOf('v193k.js') >= 0, 'v193k.js 已装载');
ok(!failed.some(f => f[0] === 'v193k.js' || f[0] === 'ui193k.js' || f[0] === 'v193.js'),
  '新模块无装载错误', JSON.stringify(failed.filter(f => /v193/.test(f[0]))));

const M = E.k193init();
ok(!!M && M.bars, 'K 线状态初始化');
const M2 = window.BakerK193;
ok(!!M2 && M2.TFLIST.length === 8, '周期表 8 档', M2 ? M2.TFLIST.join('/') : 'none');
ok(M2.CODES.length === 14, '品种 14 个', M2.CODES.length);

// 1) 三个回合后应有多日历史
for (let i = 0; i < 3; i++) E.advance();

const base = E.k193Aggregate('TSE.GLD', '1m');
ok(base.length > 0, '基础蜡烛非空', base.length + ' 根');
ok(base[base.length - 1].t - base[0].t >= 480 * 2, '覆盖至少 3 个交易日',
  JSON.stringify({ span: base[base.length - 1].t - base[0].t }));

// 2) 各周期时间戳必须落在自己的桶边界上
['5m', '15m', '30m', '1H', '2H', '4H', '1D'].forEach((tf) => {
  const np = M2.TFS[tf];
  const bars = E.k193Aggregate('TSE.GLD', tf);
  const aligned = bars.every(b => b.t % np === 0);
  ok(bars.length > 0 && aligned, tf + ' 分桶对齐', bars.length + ' 根 / np=' + np);
});

// 3) 成交量守恒：1D 之和应等于基础蜡烛之和
const sum = (arr) => arr.reduce((a, c) => a + (c.v || 0), 0);
const v1 = sum(base);
const vd = sum(E.k193Aggregate('TSE.GLD', '1D'));
ok(Math.abs(v1 - vd) / Math.max(1, v1) < 0.02, '量能守恒（1m vs 1D）',
  JSON.stringify({ v1m: v1, v1d: vd }));

// 4) 6× 倍速下实时推进 60 分钟：时间轴应前进 60 分钟
window.__rt = { on: true, paused: false, speed: 6, base: 5000, timer: null };
const tBefore = E.k193.t;
E.tick();
const tAfter = E.k193.t;
ok(tAfter - tBefore === 60, '6× 倍速 tick 推进 60 分钟', (tAfter - tBefore) + ' 分钟');
const tail = E.k193Aggregate('TSE.GLD', '1m').slice(-6);
ok(tail.every(c => c.w >= 1 && c.w <= 60), '新蜡烛宽度合理',
  tail.map(c => c.w).join(','));

// 5) 1× 倍速应生成 1 分钟蜡烛
window.__rt.speed = 1;
const t1 = E.k193.t;
E.tick();
const seg = E.k193Aggregate('TSE.GLD', '1m').filter(c => c.t >= t1);
ok(seg.length === 1 && seg[0].w === 1, '1× 倍速 tick 生成 1 分钟蜡烛',
  JSON.stringify({ n: seg.length, w: seg[0] && seg[0].w }));

// 6) 存档往返
const rawSave = E.serialize();
const o = typeof rawSave === 'string' ? JSON.parse(rawSave) : rawSave;
ok(!!o.k193 && o.k193.bars && Object.keys(o.k193.bars).length === 14, '存档含 k193 且 14 个品种',
  o.k193 ? Object.keys(o.k193.bars).length : 'none');
const before = E.k193Aggregate('TSE.GLD', '5m').length;
const E2 = window.BakerEngine.fromJSON(o);

ok(E2.k193 && E2.k193Aggregate('TSE.GLD', '5m').length === before, '读档后 K 线一致',
  before + ' vs ' + (E2.k193 ? E2.k193Aggregate('TSE.GLD', '5m').length : 'none'));

// 7) 时间格式
ok(M2.fmt(0) === 'D01 09:00', '时间格式起点', M2.fmt(0));
ok(M2.fmt(479) === 'D01 16:59', '时间格式收盘前', M2.fmt(479));
ok(M2.fmt(480) === 'D02 09:00', '时间格式跨日', M2.fmt(480));

console.log(bad ? ('FAILED ' + bad) : 'ALL OK');
process.exit(bad ? 1 : 0);
