const fs = require('fs');
global.window = global;
function load(f){ eval(fs.readFileSync('D:/Baker/web/' + f, 'utf8')); }
load('data.js'); load('engine.js');
const E = new BakerEngine('solo', 777);
// 1) 限价单挂在现价下方 0.3%，应在数回合内成交
const bk = E.book('TSE.GLD', 10);
const r1 = E.placeOrder('TSE.GLD-D10', 1, 2, 'limit', Math.round(bk.bid * 0.997 * 10) / 10);
console.log('limit order', r1.ok, r1.msg, 'cash', Math.round(E.cash));
// 2) 限价卖空挂在现价上方
const r2 = E.placeOrder('TSE.GLD-D10', -1, 1, 'limit', Math.round(bk.ask * 1.004 * 10) / 10);
let filled = 0;
for (let i = 0; i < 6; i++) { const before = E.orders.length; E.advance(); if (E.orders.length < before) filled += before - E.orders.length; }
console.log('filled orders:', filled, 'remain:', E.orders.length, 'positions:', E.positions.length);
E.positions.forEach(p => console.log('  pos', p.id, p.lots, 'entry', p.entry.toFixed(2)));
// 3) 止损单
const bk2 = E.book('TPE.PRS', 20);
const r3 = E.placeOrder('TPE.PRS-D20', -1, 1, 'stop', Math.round(bk2.bid * 0.985 * 10) / 10);
console.log('stop order', r3.ok, r3.msg);
for (let i = 0; i < 8; i++) { E.advance(); if (E.state === 'over') break; }
console.log('after: orders', E.orders.length, 'positions', E.positions.length);
// 4) 极端重仓触发强平
const E2 = new BakerEngine('solo', 12321);
let n = 0;
while (E2.cash > 20000 && n++ < 40) { const b = E2.book('TPE.PRS', 10); if (E2.cash < b.ask * 10 * 10 * 0.12 * 4) break; const r = E2.trade('TPE.PRS-D10', 1, 4); if (!r.ok) break; }
console.log('heavy pos:', E2.positions.length, 'ratio', E2.marginRatio().toFixed(2), 'cash', Math.round(E2.cash));
let mc = 0;
for (let i = 0; i < 10; i++) { E2.advance(); if (E2.marginCall) { mc = E2.marginCall; break; } }
console.log('marginCall', mc, 'positions now', E2.positions.length, 'fees', JSON.stringify(E2.fees));
console.log('state', E2.state, 'sus', E2.susTotal());
