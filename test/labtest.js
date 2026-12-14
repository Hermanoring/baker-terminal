/* 测试：本地模型接入引擎后的新闻生成质量与降级率 */
const fs = require('fs'), vm = require('vm');
const g = {}; g.globalThis = g; g.console = console;
vm.createContext(g);
const base = 'D:/Baker/lab/';
['data.js', 'engine.js', 'engine6.js', 'model.js'].forEach(f =>
  vm.runInContext(fs.readFileSync(base + f, 'utf8'), g, { filename: f }));

const lm = g.BAKER_LM;
const st = lm.load(g.BAKER_DATA);
console.log('模型训练:', JSON.stringify(st));
g.BAKER_LLM = function (n, facts) {
  const out = lm.render(facts || n || {});
  if (out) lm.learn(out.head, { cat: facts && facts.cat });
  return out;
};

const E = new g.BakerEngine('complex', 20261206, 'solo');
E.llmEnabled = true;
E.narrMode = 'L1+';
for (let i = 0; i < 12; i++) E.advance();

const fresh = E.news.slice(-24);
let shown = 0;
console.log('\n最近生成的情报（含模型/回退）：');
fresh.slice(-12).forEach(n => {
  const tag = n.gate ? '[闸门拦]' : '';
  console.log('  ' + n.id + ' ' + (n.src || '') + ' ' + tag + ' ' + n.headline);
  shown++;
});
const m = E.metrics;
console.log('\n生成 ' + m.gen + ' 条 · 模型产出 ' + (m.llm || 0) + ' · 回退 ' + (m.llmFall || 0)
  + ' · 闸门通过率 ' + ((m.pass / Math.max(1, m.gen)) * 100).toFixed(1) + '%');
const bad = fresh.filter(n => !n.headline || n.headline.length < 6 || /\{\{|[a-zA-Z]{3,}/.test(n.headline));
console.log('异常标题数:', bad.length);
console.log('示例回填:', (() => { const n = fresh[fresh.length - 1]; return n.headline + ' ｜ ' + n.body.slice(0, 60); })());
