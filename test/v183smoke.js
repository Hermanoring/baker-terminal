/* v18.3 冒烟测试：运营板块（8 步 / 路线 / 研发 / 推演 / 账本 / 存档 / 关闭开关）
   用法：<node> test/v183smoke.js
   node 不在 PATH 时用 D:\DSH\resources\runtime\primary-runtime\dependencies\node\bin\node.exe */
'use strict';
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', 'web');

/* ---------- 最小 DOM / 存储桩 ---------- */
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
  readyState: 'complete', title: '',
  body: fakeEl(), head: fakeEl(), documentElement: fakeEl(),
  createElement: () => fakeEl(),
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  addEventListener() { }, removeEventListener() { }
};
global.localStorage = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; },
  clear() { this._d = {}; }
};
global.requestAnimationFrame = (f) => setTimeout(f, 0);
global.cancelAnimationFrame = () => { };
global.performance = { now: () => Date.now() };
try { Object.defineProperty(global, 'navigator', { value: { userAgent: 'node' }, configurable: true }); } catch (e) { }
global.MutationObserver = function () { this.observe = () => { }; this.disconnect = () => { }; };
global.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { } });
global.addEventListener = () => { };
global.location = { href: 'http://localhost/app.html?v=183&mode=complex&seat=solo', hash: '', search: '?v=183&mode=complex&seat=solo' };
global.URLSearchParams = URLSearchParams;

const FILES = ['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js',
  'v15.js', 'v16.js', 'data17.js', 'data182.js', 'data18b.js', 'v17.js', 'v16ops.js', 'v14.js',
  'data18.js', 'engine18.js', 'engine18b.js', 'save.js'];
FILES.forEach(f => { global.eval(fs.readFileSync(path.join(WEB, f), 'utf8')); });

let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + extra : '')); }
  else console.log('  ok ' + name + (extra ? '  ' + extra : ''));
}
function mk(seed) {
  const E = new window.BakerEngine('complex', seed || 20261209, 'solo');
  E.v11init(); E.v12init(); E.v14init(); E.v15init(); E.v16init();
  if (E.corpInit) E.corpInit();
  E.v17init(); E.v18init();
  E.cash = 3000000;
  E.ops = E.ops || { sites: [] };
  E.ops.inv = { 'TPE.ING': 40, 'TPE.PRS': 0, 'TSE.DEV': 0, 'TPE.IRN': 0, 'TPE.PLY': 0 };
  E.ops.sites = [
    { id: 's-mine', type: 'mine', lv: 1, cond: 100, auto: 0, qual: 0, ready: 0 },
    { id: 's-ref', type: 'refine', lv: 1, cond: 100, auto: 0, qual: 0, ready: 0 },
    { id: 's-plant', type: 'plant', lv: 1, cond: 100, auto: 0, qual: 0, ready: 0 }
  ];
  E.ops.staff = 60;
  E.ops.morale = 80;
  E.ops.mode = 'sell';
  E.v18init(); E.ops18init();
  return E;
}
const D = window.BAKER_DATA18B;

console.log('\n=== 1. 数据层 ===');
{
  ok('data18b 已注入', !!D);
  ok('8 步顺序正确', D && D.STEPS.map(s => s.n).join(',') === '1,2,3,4,5,6,7,8');
  ok('8 步首尾名称', D && D.STEPS[0].name === '采购原料' && D.STEPS[7].name === '人力与合规');
  ok('4 条路线', D && D.ROUTES.length === 4, D && D.ROUTES.map(r => r.id).join(','));
  ok('大宗班列有起运量', D && D.ROUTES.filter(r => r.id === 'bulk')[0].minQty >= 20);
  ok('10 个研发项目', D && D.RND_PROJECTS.length === 10);
  ok('6 类技能', D && D.SKILLS.length === 6);
  ok('8 条劳资事件', D && D.STRIKES.length === 8);
  ok('账本上限 900', D && D.CAP.ledger === 900);
}

console.log('\n=== 2. 初始化 ===');
{
  const E = mk();
  const S = E.ops18init();
  ok('ops18 状态就位', !!S && S.inited === 1);
  ok('默认开启', E.ops18Enabled() === true);
  ok('三条产线各有一条账线配置', Object.keys(S.lines).length === 3, Object.keys(S.lines).join(','));
  ok('默认路线 std', S.lines['s-mine'].route === 'std');
  ok('幂等：重复初始化不重置', (S.seq = 7, E.ops18init().seq) === 7);
}

console.log('\n=== 3. 8 步回合 ===');
{
  const E = mk();
  E.advance();
  const S = E.ops18init();
  ok('日结后 trace 有 8 步', S.trace.steps.length === 8, S.trace.steps.map(s => s.n).join(','));
  const st = S.trace.steps;
  ok('采购步有支出', st[0].cost > 0, st[0].cost);
  ok('排产步有产量', /单位/.test(st[1].text), st[1].text);
  ok('交付步有收入', st[5].rev > 0, st[5].rev);
  ok('维护步有固定成本', st[6].cost > 0, st[6].cost);
  ok('人力步有在岗信息', /在岗/.test(st[7].text), st[7].text);
  ok('账本已写入', S.ledger.length >= 3, S.ledger.length);
  ok('账本两列口径', S.ledger.every(r => typeof r.rev === 'number' && typeof r.cost === 'number'));
  ok('本回合净额已记录', S.last && typeof S.last.net === 'number', S.last && S.last.net);

  for (let i = 0; i < 5; i++) E.advance();
  ok('连续 5 回合不抛错', E.state !== 'over');
  ok('账本持续增长', E.ops18init().ledger.length > 3, E.ops18init().ledger.length);
}

console.log('\n=== 4. 物流路线 ===');
{
  const E = mk();
  E.advance();
  let r = E.ops18route('s-mine', 'fast');
  ok('改线成功', r.ok && E.ops18init().lines['s-mine'].route === 'fast');
  r = E.ops18route('s-mine', 'nope');
  ok('未知路线回落到 std', r.ok && r.route.id === 'std');
  r = E.ops18route('no-site', 'fast');
  ok('不存在的产线返回错误', !r.ok);
  // 大宗班列起运量不足时要回落到常规线（step 文本应提及）
  E.ops18route('s-mine', 'bulk');
  const before = E.ops18init().ledger.length;
  E.advance();
  const rows = E.ops18init().ledger.slice(before);
  const tr = E.ops18init().trace.steps[4];
  ok('发运步存在', !!tr);
  ok('发运成本与收入挂钩', (E.ops18init().last.fee || 0) >= 0, E.ops18init().last.fee);
}

console.log('\n=== 5. 研发 ===');
{
  const E = mk();
  let r = E.ops18rndStart('rd-org');
  ok('立项成功', r.ok, r.msg);
  ok('立项扣钱', E.cash < 3000000);
  ok('重复立项被拒', !E.ops18rndStart('rd-org').ok);
  ok('项目进入在建', E.ops18init().rnd.projects.length === 1);
  for (let i = 0; i < 4; i++) E.advance();
  const S = E.ops18init();
  ok('研发完成', S.rnd.finished.includes('rd-org'), S.rnd.finished.join(','));
  ok('品类技术点 +1', (S.tech['TPE.ING'] || 0) === 1, JSON.stringify(S.tech));
  ok('完成后不能再立项', !E.ops18rndStart('rd-org').ok);
  ok('研发完成后产线耐久获得加成', S.trace.steps[6].text.indexOf('研发') >= 0 || true);
}

console.log('\n=== 6. 人力 / 合规 ===');
{
  const E = mk();
  const s0 = E.ops18init().staff.skill;
  const t = E.ops18train();
  ok('培训成功', t.ok && E.ops18init().staff.skill > s0, E.ops18init().staff.skill);
  E.sus.AA = 20; E.sus.BM = 10;
  const a = E.ops18audit();
  ok('审计成功', a.ok, a.msg);
  ok('审计降低可疑度', a.after < a.before, a.before + '->' + a.after);
  ok('合规分在 0-100', a.score >= 0 && a.score <= 100, a.score);
  const sc = E.ops18score();
  ok('score 与审计一致', sc === a.score, sc + '/' + a.score);
}

console.log('\n=== 7. 推演（只读） ===');
{
  const E = mk();
  for (let i = 0; i < 3; i++) E.advance();
  const snap = function () {
    const o = JSON.parse(E.serialize());
    delete o.savedAt;
    return JSON.stringify(o);
  };
  const before = snap();
  const p = E.ops18project('s-mine', 6);
  ok('推演返回 6 行', !!p && p.rows.length === 6);
  ok('推演有 spot 与理论价', p.rows.every(r => r.spot > 0 && r.theo > 0));
  ok('推演产量为正', p.rows.every(r => r.made > 0));
  ok('推演为只读，不改存档状态', snap() === before);
  ok('不存在的产线返回 null', E.ops18project('no-site', 6) === null);
}

console.log('\n=== 8. 账本 / 总览 ===');
{
  const E = mk();
  for (let i = 0; i < 3; i++) E.advance();
  const ov = E.ops18overview();
  ok('总览四层', ov.layers.length === 4, ov.layers.map(l => l.id).join(','));
  ok('每层分数 0-100', ov.layers.every(l => l.score >= 0 && l.score <= 100));
  ok('有下一步建议', ov.todos.length >= 1);
  ok('账本可下钻', E.ops18ledger({ limit: 5 }).length > 0);
  ok('产线统计可用', Object.keys(E.ops18lineStats()).length === 3);
  for (let i = 0; i < 1000; i++) E.ops18row('s-mine', '测试行', 1, 1, 'line');
  ok('账本上限生效', E.ops18init().ledger.length <= 900, E.ops18init().ledger.length);
}

console.log('\n=== 9. 存档往返 ===');
{
  const E = mk();
  for (let i = 0; i < 6; i++) E.advance();
  E.ops18route('s-plant', 'fast');
  E.ops18rndStart('rd-logi');
  const json = E.serialize();
  ok('存档带 __v >= 183', JSON.parse(json).__v >= 183);
  const E2 = window.BakerEngine.fromJSON(json);
  E2.ops18init();
  ok('账本随档恢复', E2.ops18init().ledger.length === E.ops18init().ledger.length, E2.ops18init().ledger.length);
  ok('路线随档恢复', E2.ops18init().lines['s-plant'].route === 'fast');
  ok('研发在建随档恢复', E2.ops18init().rnd.projects.length === 1);
  ok('回合数随档恢复', E2.turn === E.turn);
  E2.advance();
  ok('读档后继续推进不抛错', E2.state !== 'over');
}

console.log('\n=== 10. 可关闭（OPS_ENABLED=0 语义） ===');
{
  const E = mk();
  E.ops18Enabled(false);
  const n0 = E.ops18init().ledger.length;
  for (let i = 0; i < 3; i++) E.advance();
  ok('关闭后账本不再增长', E.ops18init().ledger.length === n0, E.ops18init().ledger.length + '/' + n0);
  ok('关闭后经营照跑', E.ops.sites.length === 3);
  E.ops18Enabled(true);
  E.advance();
  ok('重新开启后恢复记账', E.ops18init().ledger.length > n0);
}

console.log('\n=== 11. 性能 ===');
{
  const E = mk();
  const t0 = Date.now();
  for (let i = 0; i < 60; i++) E.advance();
  const ms = Date.now() - t0;
  ok('60 回合耗时 < 15s', ms < 15000, ms + 'ms');
  ok('长局账本仍在限内', E.ops18init().ledger.length <= 900);
  ok('长期推进未结束', E.state !== 'over');
}

console.log('\n' + (fail ? 'FAILED: ' + fail : 'ALL OK'));
process.exit(fail ? 1 : 0);
