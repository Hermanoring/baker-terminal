const fs = require('fs');
global.window = global;
function load(f){ eval(fs.readFileSync('D:/Baker/web/' + f, 'utf8')); }
load('data.js'); load('engine.js');
const E = new BakerEngine('solo', 555);
for (let i = 0; i < 6; i++) E.trade('TPE.PRS-D10', 1, 6);
console.log('pos', E.positions.length, 'ratio', E.marginRatio().toFixed(2), 'cash', Math.round(E.cash));
// 模拟崩盘
E.cm['TPE.PRS'].spot *= 0.72; E.cm['TPE.PRS'].truth *= 0.72;
console.log('after crash ratio', E.marginRatio().toFixed(2));
E.checkMarginCall();
console.log('pos after', E.positions.length, 'cash', Math.round(E.cash), 'penalty', Math.round(E.fees.penalty), 'sus', E.susTotal());
console.log(E.log.slice(-2).join(' | '));
