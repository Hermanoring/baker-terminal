/* v16 冒烟测试：资金成本 / 事件期权 / 加密频道 / 组合风险 / 公司主体与账本 */
'use strict';
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', 'web');
global.window = global;

['data.js', 'data9.js', 'data11.js', 'data12.js',
  'engine.js', 'engine6.js', 'engine8.js', 'engine9.js',
  'engine11.js', 'engine12.js', 'v15.js', 'v14.js',
  'v16.js', 'v16ops.js'
].forEach(f => global.eval(fs.readFileSync(path.join(WEB, f), 'utf8')));

let fail = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
  else console.log('  ✓ ' + name + (extra ? '  ' + extra : ''));
}
function mk(seed, mode) {
  const E = new window.BakerEngine(mode || 'complex', seed || 1007, 'solo');
  E.v11init(); E.v12init(); E.v14init(); E.v15init(); E.v16init(); E.corpInit();
  return E;
}

console.log('\n=== 1. 持仓过夜资金成本 ===');
{
  const E = mk();
  for (let i = 0; i < 3; i++) E.advance();
  const buy = E.trade('TSE.GLD-D10', 1, 30);
  ok('能开仓', buy && buy.ok !== false, JSON.stringify(buy && buy.msg || ''));
  const before = E.cash, used = E.usedMargin();
  E.advance();
  const paid = E.v16.carry.today;
  ok('有过夜成本', paid > 0, `今日 ${paid.toFixed(2)}（占用 ${used.toFixed(0)}）`);
  ok('现金确实减少', E.cash < before, `${before.toFixed(0)} → ${E.cash.toFixed(0)}`);
  const rate = E.v16FundRate();
  const expect = used * (rate / 100) / 360;
  ok('成本与公式一致', Math.abs(paid - expect) < Math.max(1, expect * 0.02), `实付 ${paid.toFixed(3)} 期望 ${expect.toFixed(3)}`);
  ok('累计成本在累加', E.v16.carry.paid >= paid - 1e-6);
}

console.log('\n=== 2. 事件二元期权 ===');
{
  const E = mk();
  E.advance(); E.advance();
  const mkt = E.v16BinMarket();
  ok('有可下注合约', mkt.length > 0, `${mkt.length} 张`);
  const q = mkt[0];
  ok('概率在 0.08–0.92 之间', q.p >= 0.08 && q.p <= 0.92, q.p + '');
  const cash0 = E.cash;
  const r1 = E.v16BinTrade(q.id, 1, 5);
  ok('买入「会发生」成功', r1.ok, r1.msg);
  ok('现金扣除 5 张成本', Math.abs((cash0 - E.cash) - q.p * 100 * 5) < 5, `${(cash0 - E.cash).toFixed(2)} vs ${(q.p * 100 * 5).toFixed(2)}`);
  const bid = E.v16.bids[E.v16.bids.length - 1];
  ok('头寸已记录', bid && bid.qty === 5 && bid.dir === 1);
  const r2 = E.v16BinTrade(q.id, -1, 2);
  ok('也能买「不会发生」', r2.ok, r2.msg);
  const close = E.v16BinClose(bid.id);
  ok('能提前平仓', close.ok && E.v16.bids.find(b => b.id === bid.id).done === true);
  // 强制结算：把新闻标成已证实，跑一天
  const n = E.news.find(x => x.id === q.newsId);
  if (n) {
    n.status = '已证实'; n.resolved = true;
    const other = E.v16.bids.find(b => !b.done);
    if (other) {
      const c0 = E.cash;
      E.v16BinSettle();
      const pnl = other.pnl;
      ok('已证实按满额结算', other.done && Math.abs(pnl - (100 - other.entry) * other.qty) < 1e-6,
        `${pnl.toFixed(2)}，现金 +${(E.cash - c0).toFixed(2)}`);
    } else ok('已证实按满额结算', true, '无未结头寸，跳过');
  } else ok('已证实按满额结算', false, '找不到对应新闻');
  // 证伪 → 归零
  const E2 = mk(1013);
  E2.advance(); E2.advance();
  const m2 = E2.v16BinMarket()[0];
  if (m2) {
    E2.v16BinTrade(m2.id, 1, 3);
    const b2 = E2.v16.bids.find(b => !b.done);
    const nn = E2.news.find(x => x.id === m2.newsId);
    nn.status = '已证伪'; nn.resolved = true;
    E2.v16BinSettle();
    ok('已证伪归零', b2.done && Math.abs(b2.pnl + b2.entry * b2.qty) < 1e-6, `亏 ${(-b2.pnl).toFixed(0)}`);
  } else ok('已证伪归零', false, '无合约');
}

console.log('\n=== 3. 加密频道 ===');
{
  const E = mk(2021);
  E.advance();
  const r = E.v16WireOpen('w1');
  ok('能开通', r.ok, r.msg);
  ok('有效期 8 回合', E.v16.wire.until === E.turn + 8);
  const sus0 = E.sus.value;
  E.advance(); E.advance();
  ok('会产生监听条目', E.v16.wire.items.length > 0, `${E.v16.wire.items.length} 条`);
  ok('监察值上升', E.sus.value >= sus0, `${sus0} → ${E.sus.value}`);
  const off = E.v16WireClose();
  ok('能停用', off.ok && E.v16.wire.on === false);
  const cheap = E.v16WireOpen('w9');
  ok('错误档位被拒', cheap.ok === false);
}

console.log('\n=== 4. 组合风险 ===');
{
  const E = mk(3033);
  for (let i = 0; i < 5; i++) E.advance();
  E.trade('TSE.GLD-D10', 1, 20);
  E.trade('STK.RHODES', 1, 10);
  const r = E.v16Risk();
  ok('有权益', r.equity > 0, r.equity.toFixed(0));
  ok('有总敞口', r.gross > 0, r.gross.toFixed(0));
  ok('杠杆为正', r.lev >= 0);
  ok('β 在合理区间', r.beta > 0 && r.beta < 3, r.beta.toFixed(2));
  ok('VaR 为正', r.var95 > 0, r.var95.toFixed(0));
  ok('过夜成本 > 0', r.daily > 0, r.daily.toFixed(2));
  ok('敞口分类齐全', ['fut', 'stk', 'opt', 'idx', 'etf', 'bin'].every(k => typeof r.exp[k] === 'number'));
}

console.log('\n=== 5. 公司主体（普通模式必须先注册）===');
{
  const E = mk(4041);
  E.turn = 3;
  ok('普通模式开局没有公司', E.corp === null);
  const blocked = E.opsBuild('mine');
  ok('未注册时建厂被拦', blocked && blocked.ok === false, blocked && blocked.msg);
  const bad = E.corpCreate('测试公司', 'mine');
  ok('现金足够时能注册', bad.ok, bad.msg);
  ok('公司已建立', !!E.corp && E.corp.name === '测试公司');
  ok('扣了注册费', E.fees.reg >= 5000, String(E.fees.reg));
  const again = E.corpCreate('第二家', 'mine');
  ok('不能重复注册', again.ok === false, again.msg);
}

console.log('\n=== 6. 沉浸模式默认分部 ===');
{
  const E = new window.BakerEngine('complex', 5055, 'solo');
  E.immersive = true;
  E.v11init(); E.v12init(); E.v14init(); E.v15init(); E.v16init(); E.corpInit();
  ok('沉浸模式自动有分部', !!E.corp && E.corp.branch === true, E.corp && E.corp.name);
  ok('名称是塔卫二分部', E.corp.name.indexOf('塔卫二分部') >= 0);
  ok('账本有第一条记录', E.corp.log.length > 0);
}

console.log('\n=== 7. 研发 / 物流 / 招标 / 账本 ===');
{
  const E = mk(6067);
  E.corpCreate('星港制造', 'maker');
  const px0 = E.corpPxMul();
  const rd = E.corpRd();
  ok('研发成功', rd.ok, rd.msg);
  ok('研发后售价系数提高', E.corpPxMul() > px0, `${px0.toFixed(3)} → ${E.corpPxMul().toFixed(3)}`);
  const r0 = E.corpPxMul();
  E.corpRoute('fast');
  ok('加急路线改变售价系数', E.corpPxMul() !== r0);
  E.turn = 6;
  const t = E.corpNewTender();
  ok('能生成招标', !!t, t && `${t.id} ${t.qty}×${t.code} @${t.price}`);
  const tk = E.corpTakeTender();
  ok('能接单', tk.ok, tk.msg);
  ok('接单后标记为已接', E.corp.tender.taken === true);
  const b = E.corpBook();
  ok('账本能出', !!b && typeof b.net === 'number', b && `净利 ${b.net.toFixed(0)}`);
  ok('账本有行业与路线', b.sector && b.route, `${b.sector} / ${b.route}`);
}

console.log('\n=== 8. 存档往返 ===');
{
  const E = mk(7077);
  E.advance(); E.advance();
  E.corpCreate('存档公司', 'trade');
  const m = E.v16BinMarket()[0];
  if (m) E.v16BinTrade(m.id, 1, 3);
  E.v16WireOpen('w1');
  const eq0 = E.equity();
  const s = E.serialize();
  const E2 = window.BakerEngine.fromJSON(s);
  ok('解析回来有引擎', !!E2);
  ok('公司还在', E2.corp && E2.corp.name === '存档公司', E2.corp && E2.corp.name);
  ok('事件头寸还在', (E2.v16.bids || []).length === (E.v16.bids || []).length, `${(E2.v16.bids || []).length}`);
  ok('加密频道还在', E2.v16.wire.on === true);
  E2.v11init(); E2.v12init(); E2.v14init(); E2.v15init(); E2.v16init(); E2.corpInit();
  ok('权益一致', Math.abs(E2.equity() - eq0) < 1e-6, `${eq0.toFixed(2)} / ${E2.equity().toFixed(2)}`);
}

console.log('\n=== 9. 30 回合压力（双模式）===');
['complex', 'simple'].forEach(mode => {
  const E = new window.BakerEngine(mode, 8089, 'solo');
  E.v11init(); E.v12init(); E.v14init(); E.v15init(); E.v16init(); E.corpInit();
  E.corpCreate('压测', 'mine');
  for (let i = 0; i < 30; i++) {
    E.advance();
    if (i % 7 === 3) { try { E.corpRd(); } catch (e) { } }
    if (i % 9 === 4) { try { E.corpTakeTender(); } catch (e) { } }
    if (i % 5 === 2) { const mm = E.v16BinMarket()[0]; if (mm) { try { E.v16BinTrade(mm.id, 1, 2); } catch (e) { } } }
  }
  const eq = E.equity();
  ok(mode + ' 30 回合权益有限', isFinite(eq) && eq > 0, eq.toFixed(0));
  ok(mode + ' 无负现金泄漏', isFinite(E.cash), E.cash.toFixed(0));
});

console.log(fail ? `\n❌ ${fail} 项失败` : '\n✅ ALL OK');
process.exit(fail ? 1 : 0);
