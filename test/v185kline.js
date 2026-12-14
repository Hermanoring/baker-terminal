/* v19.1 K 线实时引擎冒烟：时间模型 / 倍速宽度 / 聚合 / 回合补齐 / 裁剪 / 持久化 / tick 驱动
   用法：node test/v185kline.js */
'use strict';
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', 'web');

function fakeEl() {
  return {
    style: {}, dataset: {}, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
    children: [], textContent: '', innerHTML: '', value: '',
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c) { this.children.push(c); return c; },
    removeChild() { }, remove() { }, setAttribute() { }, getAttribute() { return null; },
    addEventListener() { }, removeEventListener() { }, focus() { }, click() { },
    querySelector() { return null; }, querySelectorAll() { return []; },
    getContext() { return null; }, getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; },
    closest() { return null; }
  };
}
global.window = global;
global.document = {
  readyState: 'loading', title: '',
  body: fakeEl(), head: fakeEl(), documentElement: fakeEl(),
  createElement: () => fakeEl(),
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
  addEventListener() { }, removeEventListener() { }
};
global.localStorage = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; }, clear() { this._d = {}; }
};
global.requestAnimationFrame = (f) => setTimeout(f, 0);
global.cancelAnimationFrame = () => { };
global.performance = { now: () => Date.now() };
try { Object.defineProperty(global, 'navigator', { value: { userAgent: 'node' }, configurable: true }); } catch (e) { }
global.MutationObserver = function () { this.observe = () => { }; this.disconnect = () => { }; };
global.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { } });
global.addEventListener = () => { };
global.location = { href: 'http://localhost/app.html?v=19', hash: '', search: '?v=19&mode=complex&seat=solo' };

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'data182.js', 'data18b.js', 'data18c.js', 'data18s.js',
  'v17.js', 'v16ops.js', 'v14.js', 'data18.js', 'engine18.js', 'engine18b.js', 'engine18c.js',
  'engine18s.js', 'v18k.js'];
FILES.forEach(f => { global.eval(fs.readFileSync(path.join(WEB, f), 'utf8')); });

let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + extra : '')); }
  else console.log('  ok ' + name + (extra ? '  ' + extra : ''));
}

function mk(seed) {
  const E = new window.BakerEngine('complex', seed || 20261210, 'solo');
  E.v11init(); E.v12init(); E.v14init(); E.v15init(); E.v16init();
  if (E.corpInit) E.corpInit();
  E.v17init(); E.v18init();
  return E;
}

console.log('=== 1. 初始化与时间宽度 ===');
const E = mk();
E.kline18init();
const K = E.kline18;
ok('5 个品种初始化', Object.keys(K.hist).length === 5, Object.keys(K.hist).join(','));
ok('时间从 0 开始', K.t === 0);
E.kline18Micro();
ok('1 次 tick = 1 根 1 分钟蜡烛', K.hist['TSE.GLD'].length === 1 && K.hist['TSE.GLD'][0].w === 1, 'w=' + K.hist['TSE.GLD'][0].w);
ok('5 品种同一时间戳', window.BakerKline.CODES.every(c => K.hist[c.code][0].t === 0));
ok('t 前进 1 分钟', K.t === 1);
const c0 = K.hist['TSE.GLD'][0];
ok('OHLC 关系正确', c0.h >= Math.max(c0.o, c0.c) && c0.l <= Math.min(c0.o, c0.c));

console.log('\n=== 2. 时间轴格式（游戏分钟） ===');
ok('D01 09:00', window.BakerKline.fmtT(0) === 'D01 09:00', window.BakerKline.fmtT(0));
ok('D01 09:59', window.BakerKline.fmtT(59) === 'D01 09:59', window.BakerKline.fmtT(59));
ok('D01 10:00', window.BakerKline.fmtT(60) === 'D01 10:00', window.BakerKline.fmtT(60));
ok('D01 17:00 边界', window.BakerKline.fmtT(480) === 'D02 09:00', window.BakerKline.fmtT(480));
ok('D02 12:30', window.BakerKline.fmtT(480 + 210) === 'D02 12:30', window.BakerKline.fmtT(690));

console.log('\n=== 3. 倍速 → 蜡烛宽度 ===');
global.__rt = { on: true, speed: 8, paused: false };
{
  const t0 = K.t;
  E.kline18Micro();
  const lastC = K.hist['TSE.GLD'][K.hist['TSE.GLD'].length - 1];
  ok('8× → 4H 蜡烛宽度 240', lastC.w === 240, 'w=' + lastC.w);
  ok('t 前进 240', K.t === t0 + 240, String(K.t - t0));
  global.__rt.speed = 2;
  E.kline18Micro();
  ok('2× → 5 分钟蜡烛', K.hist['TSE.GLD'].slice(-1)[0].w === 5);
  global.__rt.speed = 6;
  E.kline18Micro();
  ok('6× → 1H 蜡烛', K.hist['TSE.GLD'].slice(-1)[0].w === 60);
  ok('倍速→周期映射', window.BakerKline.SPEED_TF[2] === '5m' && window.BakerKline.SPEED_TF[6] === '1H');
  delete global.__rt;
}

console.log('\n=== 4. 聚合（时间桶） ===');
{
  const E2 = mk(7);
  E2.kline18init();
  for (let i = 0; i < 200; i++) E2.kline18Micro();
  const a5 = window.BakerKline.aggregate(E2, 'TSE.GLD', '5m');
  ok('200 根 1m → 40 根 5m', a5.length === 40, String(a5.length));
  ok('5m 最后一桶对齐', a5[a5.length - 1].t === 195, String(a5[a5.length - 1].t));
  ok('聚合 OHLC 合法', a5.every(x => x.h >= Math.max(x.o, x.c) && x.l <= Math.min(x.o, x.c)));
  const a15 = window.BakerKline.aggregate(E2, 'TSE.GLD', '15m');
  ok('15m 桶数', a15.length === Math.ceil(200 / 15), String(a15.length));
  const a1 = window.BakerKline.aggregate(E2, 'TSE.GLD', '1m');
  ok('1m 保持原始根数', a1.length === 200, String(a1.length));
  ok('区间格式化', /D01 09:00 → D01 \d\d:\d\d/.test(window.BakerKline.fmtRange(a1[0], a1[a1.length - 1], 1)), window.BakerKline.fmtRange(a1[0], a1[a1.length - 1], 1));
}

console.log('\n=== 5. 回合推进补齐当天日线 ===');
{
  localStorage.clear();
  const E3 = mk(11);
  E3.kline18init();
  E3.advance();
  const K3 = E3.kline18;
  ok('推进一次补齐到天末', K3.t >= 480 && K3.t % 480 === 0, 't=' + K3.t);
  const h = K3.hist['TSE.GLD'];
  ok('日线有 5 分钟粒度', h.length >= 90 && h[0].w === 5, 'n=' + h.length + ' w=' + (h[0] || {}).w);
  const a4h = window.BakerKline.aggregate(E3, 'TSE.GLD', '4H');
  ok('4H 聚合出 2 根', a4h.length === 2, String(a4h.length));
}

console.log('\n=== 6. 上限裁剪 ===');
{
  localStorage.clear();
  const E4 = mk(77);
  E4.kline18init();
  for (let i = 0; i < 2600 + 16; i++) E4.kline18Micro();
  const h = E4.kline18.hist['TSE.GLD'];
  ok('基础蜡烛不超上限', h.length === 2600, String(h.length));
  ok('旧数据被裁剪', h[0].t > 0, 'first t=' + h[0].t);
}

console.log('\n=== 7. 单独持久化 ===');
{
  localStorage.clear();
  const E5 = mk(99);
  E5.kline18init();
  for (let i = 0; i < 30; i++) E5.kline18Micro();
  const raw = localStorage.getItem('baker.v18k.v19k');
  ok('K 线历史单独落盘', !!raw && raw.length > 100, raw ? String(raw.length) : 'null');
  const saved = JSON.parse(raw);
  ok('落盘含 5 品种', Object.keys(saved.hist).length === 5);
  ok('落盘保存时间', saved.t === 30, String(saved.t));
  const E6 = mk(100);
  E6.kline18init();
  ok('新引擎加载历史', (E6.kline18.hist['TSE.GLD'] || []).length >= 29, String(E6.kline18.hist['TSE.GLD'].length));
  const s = E6.serialize();
  ok('主存档不含 kline18', s.indexOf('kline18') < 0);
}

console.log('\n=== 8. 实时 tick 驱动（无需开盘面板） ===');
{
  global.__rt = { on: true, speed: 6, paused: false };
  localStorage.clear();
  const E7 = mk(123);
  E7.kline18init();
  const t0 = E7.turn, k0 = E7.kline18.t;
  E7.tick();
  ok('tick 自动写入 1H 蜡烛', E7.kline18.t === k0 + 60, String(E7.kline18.t - k0));
  ok('tick 不直接推进回合', E7.turn === t0);
  ok('tick 无需打开面板也积累', E7.kline18.hist['TSE.GLD'].length === 1);
  delete global.__rt;
}

console.log('');
if (fail) { console.log('FAILED ' + fail + ' 项'); process.exit(1); }
console.log('ALL OK');
