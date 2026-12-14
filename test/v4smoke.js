const fs = require('fs');
global.window = global;
function load(f){ eval(fs.readFileSync('D:/Baker/web/' + f, 'utf8')); }
load('data.js'); load('engine.js');
const E = new BakerEngine('solo', 999);
// 核实费用阶梯
const id = E.news[0].id;
for (let i = 0; i < 4; i++) {
  const q = E.verifyQuote(id, 'quick');
  console.log(`#${i} quote ok=${q.ok} cost=${q.cost} freq=${q.freq} done=${q.done} reason=${q.reason}`);
  const r = E.verify(id, 'quick');
  if (!r.ok) { console.log('  blocked:', r.msg); break; }
  console.log('  est', Math.round(r.est*100), 'susAdd', r.susAdd.toFixed(1), 'susVerify', E.sus.verify.toFixed(1), 'remain', r.remain);
}
// 窗口上限：换一条情报继续
const id2 = E.news[1] ? E.news[1].id : null;
if (id2) { const q2 = E.verifyQuote(id2, 'quick'); console.log('another news:', q2.ok, q2.reason); }
// 冷却：推进 5 回合后应恢复
for (let i = 0; i < 5; i++) E.advance();
console.log('after 5 turns freq =', E.verifyFreq(), 'cost =', (E.news[2] ? E.verifyQuote(E.news[2].id, 'quick').cost : 'n/a'));
// 挂单
const c = E.contracts ? null : 'TPE.IRN-D10';
const q3 = E.book('TPE.IRN', 10);
console.log('book bid/ask', q3.bid.toFixed(1), q3.ask.toFixed(1), 'spread', q3.spread.toFixed(2));
const po = E.placeOrder('TPE.IRN-D10', 1, 2, 'limit', q3.bid * 0.97);
console.log('place order:', po.ok, po.msg);
console.log('orders', E.orders.length, 'cash', Math.round(E.cash), 'usedMargin', Math.round(E.usedMargin()), 'ratio', E.marginRatio().toFixed(2));
for (let i = 0; i < 4; i++) E.advance();
console.log('after 4 turns orders', E.orders.length, 'positions', E.positions.length);
if (E.orders.length) { const r = E.cancelOrder(E.orders[0].id); console.log('cancel', r.msg); }
console.log('fees', JSON.stringify(E.fees));
console.log('marginCall', E.marginCall, 'ratio', E.marginRatio().toFixed(2), 'state', E.state);
console.log('candles ok:', E.candlesOf('TPE.IRN').every(x => x.h >= x.o && x.h >= x.c && x.l <= x.o && x.l <= x.c));
const raw = E.serialize(); const E2 = BakerEngine.fromJSON(raw);
console.log('reload ok eq=', Math.round(E.equity()) === Math.round(E2.equity()), 'orders', E2.orders.length, 'verifyLog', E2.verifyLog.length);
