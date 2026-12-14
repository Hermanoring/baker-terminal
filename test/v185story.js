/* v18.5 剧情模式冒烟：独立存档 / 五万开局 / 场景条件 / 占位符一致性 / 事件强冲击 / 序列化
   用法：node test/v185story.js */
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
global.location = { href: 'http://localhost/app.html?story=1', hash: '', search: '?v=185&mode=complex&seat=solo&story=1' };

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'data182.js', 'data18b.js', 'data18c.js', 'data18n.js',
  'v17.js', 'v16ops.js', 'v14.js', 'data18.js', 'engine18.js', 'engine18b.js', 'engine18c.js',
  'save.js', 'v18n.js'];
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

const S = window.BAKER_STORY;
const N = window.__storyn;

console.log('\n=== 1. 数据层 ===');
{
  ok('剧情数据已注入', !!S && !!N);
  ok('第一章 9 场', S && S.scenes.length === 9, S && S.scenes.length);
  ok('场景 id 唯一', S && new Set(S.scenes.map(s => s.id)).size === 9);
  ok('开局资金 50000', S && S.start.cash === 50000);
  ok('每场有标题与文本', S && S.scenes.every(s => s.title && Array.isArray(s.text) && s.text.length));
  ok('三章分布', S && new Set(S.scenes.map(s => s.ch)).size === 3);
  const codes = new Set();
  S.scenes.forEach(s => (s.shock || []).forEach(x => codes.add(x.code || ('STK.' + x.stk))));
  const E0 = mk(7);
  const bad = [...codes].filter(c => !(E0.cm[c] || (/^STK\./.test(c) && E0.stk[c.slice(4)])));
  ok('冲击标的存在', bad.length === 0, bad.join(','));
}

console.log('\n=== 2. 独立存档命名空间 ===');
{
  ok('save.js STORY 标记', window.BakerSave.STORY === true);
  ok('剧情键独立', window.BakerSave.key('auto') === 'baker.v18s.story.auto', window.BakerSave.key('auto'));
  ok('label 含剧情', /剧情/.test(window.BakerSave.label()));
  ok('MODE=story 不进自由命名空间', window.BakerSave.NS === 'v18s.story');
}

console.log('\n=== 3. 开局与占位符一致性 ===');
{
  const E = mk(11);
  E.turn = 1; E.cash = 1234567;
  N.init(E);
  ok('新档现金=50000', E.cash === 50000, E.cash);
  ok('startCash=50000', E.startCash === 50000);
  ok('story 已建', !!E.story && !!E.story.flags && !!E.story.seen);
  const E2 = mk(12); E2.turn = 2; E2.cash = 50000;
  const txt = N.fmt('你有 {cash}，够买 {goldqty} 箱赤金；源石锭 {spot:TPE.ING}，昨收 {prev:TPE.ING}。', E2);
  ok('{cash} 取真实资金', /¥50,000/.test(txt), txt);
  ok('{goldqty} 为整数', /\d+ 箱/.test(txt));
  ok('{spot} 取真实价', txt.indexOf('¥' + Math.round(E2.cm['TPE.ING'].spot).toLocaleString('en-US')) >= 0);
  ok('未知占位符原样保留', N.fmt('{unknown}', E2) === '{unknown}');
}

console.log('\n=== 4. 事件强冲击 ===');
{
  const E = mk(21); E.turn = 2;
  const c = E.cm['TPE.ING'], t0 = c.truth, s0 = c.spot, p0 = c.prevSpot;
  N.shock(E, { code: 'TPE.ING', dir: 1, mag: 0.16, note: '测试' });
  ok('truth 上调 16%', Math.abs(c.truth / t0 - 1.16) < 1e-9, (c.truth / t0).toFixed(4));
  const band = p0 * 0.08;
  ok('spot 不越当日涨停', c.spot <= p0 + band + 1e-6, (c.spot - p0).toFixed(2) + ' <= ' + band.toFixed(2));
  ok('spot 向 truth 收敛', c.spot > s0);
  const st = E.stk['LONGMEN'], sp = st.price;
  N.shock(E, { stk: 'LONGMEN', dir: 1, mag: 0.12, note: '测试' });
  ok('股票价格上冲', st.price > sp, sp.toFixed(2) + ' -> ' + st.price.toFixed(2));
  ok('冲击写日志', E.log.some(l => String(l && l.text || l).indexOf('【剧情】') >= 0));
}

console.log('\n=== 5. 场景条件与选择效果 ===');
{
  const E = mk(31); E.turn = 1; N.init(E);
  const all = S.scenes;
  ok('D1 首场是 s1', N.nextScene(E).id === 's1');
  E.story.seen['s1'] = 1;
  ok('D1 下一场为空（s2 要 D2）', N.nextScene(E) === null);
  E.turn = 2;
  ok('D2 推进到 s2', N.nextScene(E).id === 's2');
  E.story.seen['s2'] = 1;
  E.turn = 4;
  ok('s3 需 flag lic', N.nextScene(E) === null);
  E.story.flags.lic = 1;
  ok('有 lic 后 s3 出现', N.nextScene(E).id === 's3');
  N.applyFx(E, { cash: -8000, flag: 'east', reply: 'x' });
  ok('选择扣钱真实生效', E.cash === 42000, E.cash);
  ok('旗标写入', E.story.flags.east === 1);
}

console.log('\n=== 6. 存档往返保留剧情状态 ===');
{
  const E = mk(41); E.turn = 3; N.init(E);
  E.story.flags.lic = 1; E.story.seen['s1'] = 1; E.story.ch = 2;
  const raw = E.serialize();
  ok('serialize 返回字符串', typeof raw === 'string');
  const obj = JSON.parse(raw);
  ok('serialize 带 story', !!obj.story && obj.story.ch === 2);
  const E2 = window.BakerEngine.fromJSON(raw);
  ok('fromJSON 还原 story', E2.story && E2.story.flags.lic === 1 && E2.story.seen.s1 === 1 && E2.story.ch === 2);
  ok('资金一致', Math.round(E2.cash) === Math.round(E.cash));
  /* 写入剧情命名空间后可读回 */
  const w = window.BakerSave.write('auto', raw);
  ok('剧情存档写入成功', w.ok === true, w.error || '');
  const back = JSON.parse(window.BakerSave.read('auto'));
  ok('读回仍是剧情档', back.story && back.story.ch === 2);
  ok('未污染自由命名空间', localStorage.getItem('baker.v18.complex.solo.std.auto') === null);
}

console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL OK') + '\n');
process.exit(fail ? 1 : 0);
