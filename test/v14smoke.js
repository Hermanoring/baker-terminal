const fs = require('fs'); const path = 'D:/Baker/web/';
global.window = global;
['data.js','data9.js','data11.js','data12.js','engine.js','engine6.js','engine8.js','engine9.js','engine11.js','engine12.js','v14.js']
  .forEach(f => global.eval(fs.readFileSync(path+f,'utf8') + '\n//#sourceURL='+f));
var fails = 0;
function ok(n,c,x){ if(!c){fails++;console.log('  x '+n+(x!==undefined?'  -> '+JSON.stringify(x):''));} else console.log('  ok '+n); }
var E = new global.BakerEngine('complex', 424242, 'solo');
E.v11init(); E.v12init(); E.v14init();
ok('taxOn 5000',  E.taxOn(5000) === 250, E.taxOn(5000));
ok('taxOn 20000', E.taxOn(20000) === 1000, E.taxOn(20000));
ok('taxOn 50000', Math.round(E.taxOn(50000)) === 3700, E.taxOn(50000));
ok('taxOn 100000', Math.round(E.taxOn(100000)) === 9000, E.taxOn(100000));
ok('税率随利润上升', E.taxRateOf(5000) < E.taxRateOf(100000), [E.taxRateOf(5000), E.taxRateOf(100000)]);
var ops = global.BAKER_V8.OPS_TYPES.filter(t=>t.type==='mine')[0];
ok('采矿站造价已上调', ops.cost === 73000, ops.cost);
ok('采矿站维护已上调', ops.upkeep === 972, ops.upkeep);
var r1 = E.advance('tok-1');
ok('推进一回合', r1.ok && E.turn === 2, E.turn);
var s = E.lastSummary;
ok('摘要已生成', !!s && s.turn === 2, s && s.turn);
ok('摘要字段完整', ['eqDelta','conf','bust','newNews'].every(k=>typeof s[k]==='number'), Object.keys(s||{}));
var r2 = E.advance('tok-1');
ok('同 token 幂等不推进', r2.dup === true && E.turn === 2, [r2, E.turn]);
E._advBusy = true; var r3 = E.advance('tok-2'); E._advBusy = false;
ok('重入锁生效', r3.ok === false && r3.msg === '结算进行中', r3);
ok('校验无异常', !E.integrity || E.integrity.length === 0, E.integrity);
// 任务链
ok('初始 0 步', Object.keys(E.onboard.done).length === 0, E.onboard);
var n0 = E.news.filter(n=>!n.resolved)[0];
var q = E.verify(n0.id, 'quick'); ok('核实成功', q.ok, q.msg);
ok('任务:核实', !!E.onboard.done.verify);
var t = E.trade('TSE.GLD-D10', 1, 2); ok('开仓成功', t.ok, t.msg);
ok('任务:开单', !!E.onboard.done.open);
var pos = E.positions[0];
var c = E.closePos(pos.id); ok('平仓成功', c.ok, c.msg);
ok('任务:平仓', !!E.onboard.done.close);
// 存档
var raw = E.serialize(); var E2 = global.BakerEngine.fromJSON(raw);
ok('存档含 onboard', !!E2.onboard && !!E2.onboard.done.close);
ok('存档净值一致', Math.round(E2.equity()) === Math.round(E.equity()));
console.log(fails ? '\nFAILS: '+fails : '\nALL OK');
process.exit(fails?1:0);
