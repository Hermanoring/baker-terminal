const fs = require('fs');
const path = 'D:/Baker/web/';
global.window = global;
global.document = { createElement: () => ({ getContext: () => ({}) }) };
function load(f){ eval(fs.readFileSync(path + f, 'utf8')); }
load('data.js');
load('engine.js');
const Engine = global.BakerEngine || (typeof BakerEngine !== 'undefined' ? BakerEngine : null);
const E = new Engine('solo', 424242);
// 股票：买 2 手，持到结算
let r = E.trade('STK.RHODES', 1, 2);
console.log('stock buy:', r.ok, r.msg);
// 渠道限制测试
console.log('deep verify blocked:', JSON.stringify(E.verify(E.news[0].id, 'deep')));
console.log('quick verify:', JSON.stringify(E.verify(E.news[0].id, 'quick')));
// 卖空另一只
r = E.trade('STK.KAZI', -1, 1);
console.log('stock short:', r.ok, r.msg);
let guard = 0;
while (E.state !== 'over' && guard++ < 40) {
  E.advance();
  if (E.turn % 7 === 0) {
    const ps = E.positions.filter(p => p.kind === 'stock');
    if (ps.length) { const rr = E.closePos(ps[0].id); if (!rr.ok) console.log('close fail', rr.msg); }
  }
}
console.log('end:', E.state, 'turn:', E.turn, 'eq:', Math.round(E.equity()));
console.log('result:', JSON.stringify(E.result));
console.log('stock candles:', E.candlesOf('STK.RHODES').length, 'bad:', E.candlesOf('STK.RHODES').filter(c => !(c.h >= c.o && c.h >= c.c && c.l <= c.o && c.l <= c.c)).length);
const raw = E.serialize();
const E2 = Engine.fromJSON(raw);
console.log('reload eq equal:', Math.round(E.equity()) === Math.round(E2.equity()), 'stocks:', Object.keys(E2.stk).length, 'candles equal:', E2.candlesOf('STK.RHODES').length === E.candlesOf('STK.RHODES').length);
