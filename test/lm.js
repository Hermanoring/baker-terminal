/* 测试 BAKER-LM：训练 + 采样质量 */
const fs = require('fs'), vm = require('vm'), path = require('path');
const g = {}; g.globalThis = g; g.console = console;
vm.createContext(g);
const base = 'D:/Baker/lab/';
vm.runInContext(fs.readFileSync(base + 'data.js', 'utf8'), g, { filename: 'data.js' });
vm.runInContext(fs.readFileSync(base + 'model.js', 'utf8'), g, { filename: 'model.js' });

const lm = g.BAKER_LM;
const t0 = Date.now();
const st = lm.load(g.BAKER_DATA);
const ms = Date.now() - t0;
console.log('训练完成', JSON.stringify(st), '耗时', ms, 'ms');

const ctxs = [
  { cat: '供给冲击', dir: 1, cred: 0.8, codeName: '赤金', src: 'AA' },
  { cat: '政策', dir: -1, cred: 0.6, codeName: '源石锭', src: 'BM' },
  { cat: '需求变化', dir: 1, cred: 0.9, codeName: '折光棱晶', src: 'EI' }
];
let n = 0, ok = 0;
for (const c of ctxs) {
  for (let i = 0; i < 3; i++) {
    const r = lm.render(c);
    n++;
    if (r) ok++;
    console.log('  [' + c.cat + '] ' + (r ? r.head + ' ｜ ' + r.body : 'NULL'));
  }
}
console.log('产出', ok + '/' + n);

// 回填测试
const fill = (s, v) => s.replace(/\{\{PCT\}\}/g, v + '%').replace(/\{\{NAME\}\}/g, '赤金');
console.log('回填示例:', fill(lm.render(ctxs[0]).head, '5.7'));

// 在线学习
lm.learn('产区的检修计划提前，赤金报价在早盘出现跳升。');
console.log('在线学习后语料', lm.stats.sents);

// 多样性：同条件 10 次不同比例
const set = new Set();
for (let i = 0; i < 10; i++) set.add(lm.render(ctxs[0]).head);
console.log('同条件 10 次生成的不同标题数 =', set.size);
