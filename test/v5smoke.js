/* v5 复杂模式冒烟测试 */
const path = require('path');
const ROOT = path.join(__dirname, '..', 'web');
require(path.join(ROOT, 'data.js'));
const Engine = require(path.join(ROOT, 'engine.js'));

function ok(c, m) { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) process.exitCode = 1; }
function finite(x) { return typeof x === 'number' && isFinite(x); }

function run(tag, mode, seat, seed) {
  console.log('\n== ' + tag + ' ==');
  const E = new Engine(mode, seed, seat);
  ok(E.complex === (mode === 'complex'), 'complex flag = ' + E.complex);
  ok(!!E.macro && finite(E.macro.rate), 'macro.rate = ' + (E.macro.rate * 100).toFixed(2) + '%');
  ok(E.sectors.length === 8, 'sectors ' + E.sectors.length);

  let spreadDone = false, blockDone = false, finDone = false;
  for (let i = 0; i < 30; i++) {
    E.advance();
    if (!spreadDone && E.complex && E.turn === 6) {
      const sp = E.spreadQuote('TSE.GLD');
      ok(!!sp && finite(sp.spread), 'spreadQuote spread=' + (sp ? sp.spread.toFixed(1) : 'n/a') + ' rank=' + (sp ? sp.rank.toFixed(2) : '-'));
      const r = E.tradeSpread('TSE.GLD', 10, 20, 1, 3);
      ok(r.ok, 'tradeSpread: ' + r.msg);
      spreadDone = true;
      const r2 = E.finBuy('TSE.GLD-D20', 4);
      console.log('     finBuy:', r2.msg);
      finDone = r2.ok;
      const r3 = E.shortSell('RHODES', 1);
      console.log('     shortSell:', r3.msg);
    }
    if (!blockDone && E.complex && E.blockOrders.length) {
      const b = E.blockOrders[0];
      const r = E.takeBlock(b.id, 0);
      ok(r.ok, 'takeBlock ' + b.id + ': ' + r.msg);
      blockDone = true;
    }
  }

  const eq = E.equity();
  const bs = E.bookStatement();
  const ch = E.chainVals();
  ok(finite(eq) && eq > 0, 'equity ' + Math.round(eq) + ' ret ' + ((eq / E.startCash - 1) * 100).toFixed(1) + '%');
  ok(finite(E.index.val) && E.index.val > 0, 'index ' + E.index.val.toFixed(1));
  ok(finite(ch.discount) && finite(ch.valuation), 'chain discount ' + (ch.discount * 100).toFixed(2) + '% valuation ' + ch.valuation.toFixed(1) + 'x');
  ok(finite(bs.net) && finite(bs.net), 'book net ' + Math.round(bs.net) + ' fee ' + Math.round(bs.commission) + ' interest ' + Math.round(bs.interest));
  ok(E.fees && finite(E.fees.commission), 'fees commission ' + Math.round(E.fees.commission));
  const mh = E.marginHealth();
  ok(finite(mh.ratio) || mh.ratio === Infinity, 'margin health ' + (mh.ratio === Infinity ? 'inf（无负债）' : (mh.ratio * 100).toFixed(0) + '%'));

  // 存档往返
  const s = E.serialize();
  const E2 = Engine.fromJSON(s);
  ok(Math.abs(E2.equity() - E.equity()) < 1, 'reload equity ' + Math.round(E2.equity()));
  ok(E2.complex === E.complex, 'reload complex flag');
  ok(String(E2.macro.rate) === String(E.macro.rate), 'reload macro.rate');
  ok(Object.keys(E2.sk).length === 8, 'reload stock candles ' + Object.keys(E2.sk).length);

  // 继续推进 5 回合同样随机
  for (let i = 0; i < 5; i++) { E.advance(); E2.advance(); }
  ok(Math.abs(E.equity() - E2.equity()) < 1, 'deterministic after reload ' + Math.round(E.equity()) + ' / ' + Math.round(E2.equity()));
  console.log('     ready blocks=' + E.blockOrders.length + ' spreadHist=' + (E.spreadHist['TSE.GLD'] || []).length + ' news=' + E.news.length);
}

run('复杂模式 · 单人', 'complex', 'solo', 9001);
run('复杂模式 · 多人', 'complex', 'multi', 9002);
run('简易模式 · 单人', 'simple', 'solo', 9003);

// 简易模式不应有宏观事件
console.log('\n== 简易模式隔离检查 ==');
{
  const E = new Engine('simple', 9004, 'solo');
  for (let i = 0; i < 20; i++) E.advance();
  const macroNews = E.news.filter(n => n.macro).length;
  ok(macroNews === 0, 'simple mode macro news = ' + macroNews);
  ok(!E.complex, 'simple mode has no complex flag');
  console.log('     blocks=' + E.blockOrders.length + ' (complex only)');
}
console.log('\ndone');
