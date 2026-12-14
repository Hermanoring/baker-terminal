/* v19.7 把柄引擎测试：node test/v197.js */
'use strict';
const L = require('./load.js');

const { E, loaded, failed } = L.boot(20261212, 'complex', 'solo', {
  verbose: false,
  inits: ['v11init', 'v12init', 'v14init', 'v15init', 'v16init', 'v17init', 'v18init', 'i195init', 'i196init']
});

let bad = 0;
function ok(cond, label, extra) {
  if (cond) console.log('ok   ' + label + (extra === undefined ? '' : '  ' + extra));
  else { bad++; console.log('X    ' + label + '  ' + (extra === undefined ? '' : extra)); }
}

ok(loaded.indexOf('engine197.js') >= 0, '引擎层已装载');
ok(!failed.some(f => /197/.test(f[0])), '无装载错误', JSON.stringify(failed.filter(f => /197/.test(f[0]))));
ok(typeof E.i197init === 'function', '接口存在 i197init');

const st = E.i197init();
ok(!!st && Array.isArray(st.items), '状态初始化', 'items=' + st.items.length);

// 1) 加把柄并合并同类
E.i197Add('inside');
E.i197Add('inside');
ok(st.items.length === 1 && st.items[0].heat === 3, '同类把柄热度叠加', 'heat=' + st.items[0].heat);
E.i197Add('books');
ok(st.items.length === 2, '异类把柄独立成条', st.items.length);

// 2) 风险随热度上升
const r2 = E.i197Risk();
E.i197Add('bribe');
const r3 = E.i197Risk();
ok(r3 > r2, '风险随把柄上升', (r2 * 100).toFixed(0) + '% → ' + (r3 * 100).toFixed(0) + '%');

// 3) 现金不足不能消档
const keep = E.cash;
E.cash = 1;
const poor = E.i197Purge(st.items[0].id);
E.cash = keep;
ok(poor.ok === false, '现金不足拦截消档', poor.msg);

// 4) 消档：成功则移除，失败则热度上升
let removed = 0, heated = 0;
for (let i = 0; i < 12; i++) {
  const it = st.items[0];
  if (!it) break;
  const before = st.items.length;
  const hot0 = it.heat;
  const r = E.i197Purge(it.id);
  if (st.items.length < before) removed++; else if (st.items.some(x => x.heat > hot0)) heated++;
}
ok(removed + heated >= 1, '消档有成功或失败反馈', 'removed=' + removed + ' heated=' + heated);

// 5) 强制泄漏：把风险拉满后推进
const kinds = ['inside', 'books', 'breach', 'bribe'];
for (let gi = 0; gi < 8 && st.items.length < 4; gi++) E.i197Add(kinds[gi % kinds.length]);
const rep0 = E.i196 ? E.i196.rep : 50;
let leaked = false;
for (let i = 0; i < 60 && !leaked; i++) {
  E.turn = (E.turn || 1) + 1;
  try { E.i197Tick(); } catch (e) { }
  if (st.exposed.length > 0) leaked = true;
}
ok(leaked, '高热度会泄漏', 'exposed=' + st.exposed.length);
if (leaked && E.i196) ok(E.i196.rep < rep0, '泄漏扣声誉', 'rep=' + rep0 + '→' + E.i196.rep);
else ok(true, '声誉联动（无 i196 时跳过）');

// 6) 审计锁
st.auditTurn = E.turn + 1;
ok(E.i197AuditLocked() === true, '审计锁生效');
st.auditTurn = 0;
ok(E.i197AuditLocked() === false, '审计锁解除');

// 7) 合同违约 → 自动生成把柄
const pool = E.i196Contracts ? E.i196Contracts() : [];
if (pool.length) {
  const beforeHeat = st.items.filter(x => x.kind === 'breach').reduce((a, x) => a + x.heat, 0);
  const rs = E.i196Sign(pool[0].id);
  if (rs.ok) {
    const k = E.i196.contracts[E.i196.contracts.length - 1];
    E.cash = 0;
    E.turn = k.due; E.i196.turn = k.due;
    E.i196Settle();
    const afterHeat = st.items.filter(x => x.kind === 'breach').reduce((a, x) => a + x.heat, 0);
    ok(afterHeat > beforeHeat, '违约生成交付纠纷把柄', 'breachHeat=' + beforeHeat + '→' + afterHeat);
  }
}

// 8) 存档往返
const s = JSON.parse(E.serialize());
ok(!!s.i197, '存档含 i197');
const E2 = global.BakerEngine.fromJSON(JSON.stringify(s));
ok(!!E2 && !!E2.i197, '读档恢复 i197', 'exposed=' + (E2 && E2.i197 && E2.i197.exposed.length));

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(bad ? 1 : 0);
