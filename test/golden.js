/* 金标回归 v14：20 组种子 × 3 模式 × 30 回合
   同一份策略脚本跑两遍，结果必须逐位一致。
   用法：
     node golden.js            比对基线（无基线时自动建立）
     node golden.js --update   重建基线
*/
const fs = require('fs');
const path = 'D:/Baker/web/';
const BASE = 'D:/Baker/test/golden.json';

global.window = global;
global.localStorage = { getItem: () => null, setItem: () => { }, removeItem: () => { } };

['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js', 'engine11.js', 'engine12.js', 'v14.js']
  .forEach(f => global.eval(fs.readFileSync(path + f, 'utf8') + '\n//#sourceURL=' + f));

const MODES = [
  { key: 'simple-solo', mode: 'simple', seat: 'solo' },
  { key: 'complex-solo', mode: 'complex', seat: 'solo' },
  { key: 'complex-multi', mode: 'complex', seat: 'multi' }
];
const SEEDS = [];
for (let i = 1; i <= 20; i++) SEEDS.push(1000 * i + 7);
const TURNS = 30;
const CONTRACT = 'TSE.GLD-D20';

function pickNews(E) {
  for (const n of E.news) if (!n.resolved && !n.hidden) return n;
  return null;
}

/* 固定策略：只依赖回合数与行情，不依赖随机数。
   覆盖：情报核实（含同回合连核以触发频率惩罚）、开平仓（含盈利平仓以触发累进税）、
   复杂模式的设施建造与日结、以及每回合推进。 */
function step(E) {
  const t = E.turn;

  // 复杂模式：第 3 回合建一座采矿站，把 ops 日结也纳入回归
  if (t === 3 && E.complex && E.opsBuild) E.opsBuild('mine');

  // 每 5 回合核实一条；第 10 回合连核两条，触发「同回合频率惩罚」
  if (t % 5 === 0 && E.cash > 8000) {
    const n = pickNews(E);
    if (n) E.verify(n.id, 'quick');
    if (t === 10) {
      const n2 = pickNews(E);
      if (n2) E.verify(n2.id, 'quick');
    }
  }

  // 开仓：第 4、16 回合各一笔，方向跟着现货走
  if (t === 4 || t === 16) {
    const spot = E.cm['TSE.GLD'].spot;
    E.trade(CONTRACT, spot < 1000 ? 1 : -1, 1);
  }
  // 平仓：第 14、26 回合各平一笔（跨 10 回合，大概率有盈亏，能触发税与保税）
  if (t === 14 || t === 26) {
    if (E.positions.length) E.closePos(E.positions[0].id);
  }
  if (t % 9 === 0 && E.positions.length > 1) E.closePos(E.positions[0].id);

  E.advance('g-' + t);
}

function runOne(m) {
  const E = new global.BakerEngine(m.mode, m.seed, m.seat);
  if (E.v11init) E.v11init();
  if (E.v12init) E.v12init();
  if (E.v14init) E.v14init();
  for (let i = 0; i < TURNS; i++) {
    if (E.state === 'over') break;
    step(E);
  }
  let conf = 0, bust = 0;
  E.news.forEach(n => { if (n.status === '已落地') conf++; else if (n.status === '已证伪') bust++; });
  return {
    eq: Math.round(E.equity() / 10),
    cash: Math.round(E.cash / 10),
    turn: E.turn,
    sus: Math.round(E.susTotal()),
    news: E.news.length, conf, bust,
    pos: E.positions.length,
    paidTax: Math.round(E.paidTax / 10),
    integrity: (E.integrity || []).length
  };
}

function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/* ── run ───────────────────────────────────────────── */
const out = {};
let line = '';
for (const m of MODES) {
  out[m.key] = {};
  for (const seed of SEEDS) {
    const r = runOne({ ...m, seed });
    out[m.key][seed] = r;
    line += m.key + '|' + seed + '|' + [r.eq, r.cash, r.turn, r.sus, r.news, r.conf, r.bust, r.pos, r.paidTax, r.integrity].join(',') + '\n';
  }
}
const sum = fnv(line);

console.log('── 金标回归 v14 ──');
for (const m of MODES) {
  const rows = Object.values(out[m.key]);
  const eq = rows.map(r => r.eq);
  const avg = Math.round(eq.reduce((a, b) => a + b, 0) / eq.length);
  const bad = rows.filter(r => r.integrity > 0).length;
  console.log(
    m.key.padEnd(14),
    '种子', rows.length,
    '| 期末净值(千) min/avg/max',
    Math.min(...eq) + '/' + avg + '/' + Math.max(...eq),
    '| 平均监察', Math.round(rows.reduce((a, r) => a + r.sus, 0) / rows.length),
    '| 校验异常', bad
  );
}
console.log('合计校验和:', sum);

const update = process.argv.includes('--update');
if (fs.existsSync(BASE) && !update) {
  const old = JSON.parse(fs.readFileSync(BASE, 'utf8'));
  if (old.sum === sum) {
    console.log('✓ 与基线一致 (' + old.sum + ')，' + (MODES.length * SEEDS.length) + ' 组全部逐位相同');
  } else {
    console.log('✗ 与基线不一致');
    console.log('  基线:', old.sum, ' 本次:', sum);
    let diff = 0;
    for (const k of Object.keys(out)) {
      for (const s of SEEDS) {
        const a = JSON.stringify(old.data?.[k]?.[s]);
        const b = JSON.stringify(out[k][s]);
        if (a !== b) {
          if (diff < 3) console.log('  差异 ' + k + ' seed ' + s + '\n    基线 ' + a + '\n    本次 ' + b);
          diff++;
        }
      }
    }
    console.log('  共 ' + diff + ' 组不同');
    process.exit(1);
  }
} else {
  fs.writeFileSync(BASE, JSON.stringify({ sum, data: out, at: new Date().toISOString() }, null, 1));
  console.log('基线已写入 ' + BASE);
}
