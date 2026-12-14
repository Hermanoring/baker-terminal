/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v8 扩展层
   ① 基金（指数/行业/对冲）  ② 虚拟货币（源石链代币）
   ③ 经营板块（终末地产线：采矿→精炼→装配→出售）
   ④ 沉浸模式（终末地工业管理员）
   全部挂在 BakerEngine.prototype 上，不改动原引擎文件。
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var E = root.BakerEngine;
  if (!E) return;
  var D = root.BAKER_DATA;
  var P = E.prototype;

  /* ── 常量 ───────────────────────────────────────────────── */
  var FUND_LOAD = 0.006;      // 申购/赎回费
  var COIN_FEE = 0.002;       // 代币手续费
  var COIN_MARGIN = 0.5;      // 代币保证金
  var WAGE = 26;              // 每单位人力日薪
  var OPS_SELL_SPREAD = 0.015;// 出厂价折扣

  /* ── 基金定义 ───────────────────────────────────────────── */
  var FUNDS = [
    {
      code: 'FD-TCI', name: '泰拉综合指数', kind: 'index', nav: 1000, mgmt: 0.0009, load: FUND_LOAD,
      desc: '8 个商品 + 8 家公司等权，跟着大盘走。',
      w: function () {
        var out = [];
        Object.keys(D.COMMODITIES).forEach(function (k) { out.push({ t: 'c', c: k, wt: 1 }); });
        return out;
      }
    },
    {
      code: 'FD-SCI', name: '源石科技行业', kind: 'sector', nav: 1000, mgmt: 0.0014, load: FUND_LOAD,
      desc: '莱茵生命、终末地工业与源石相关品种。',
      w: function () {
        return [
          { t: 's', c: 'RHINE', wt: 3 }, { t: 's', c: 'ENDF', wt: 3 },
          { t: 'c', c: 'TPE.ING', wt: 2 }, { t: 'c', c: 'TSE.DEV', wt: 2 },
          { t: 'c', c: 'TPE.PRS', wt: 1 }
        ];
      }
    },
    {
      code: 'FD-EGA', name: '高能材料', kind: 'sector', nav: 1000, mgmt: 0.0012, load: FUND_LOAD,
      desc: '折光棱晶、高能聚合物、扭转醇的产业敞口。',
      w: function () {
        return [
          { t: 'c', c: 'TPE.PLY', wt: 3 }, { t: 'c', c: 'TPE.PRS', wt: 2 },
          { t: 'c', c: 'TSE.TUR', wt: 2 }, { t: 's', c: 'HONGSHAN', wt: 1 }
        ];
      }
    },
    {
      code: 'FD-ALP', name: '黑石对冲基金', kind: 'hedge', nav: 1000, mgmt: 0.0022, load: FUND_LOAD,
      desc: '不跟指数，赌宏观与情绪：利率高、波动大时表现更好。',
      w: function () { return []; }
    }
  ];

  /* ── 虚拟货币 ───────────────────────────────────────────── */
  var COINS = [
    { code: 'SRC', name: '源石币', price: 42000, vol: 0.055, base: 42000, tag: 'PoW · 算力盘' },
    { code: 'TWB', name: '塔卫币', price: 1860, vol: 0.075, base: 1860, tag: '协议结算 · 无上限' },
    { code: 'PRM', name: '棱晶币', price: 312, vol: 0.11, base: 312, tag: '小市值 · 高波动' }
  ];

  /* ── 产线定义 ───────────────────────────────────────────── */
  var OPS_TYPES = [
    {
      type: 'mine', name: '源石采矿站', cost: 62000, cap: 120, power: 40, labor: 30, upkeep: 900,
      out: { code: 'TPE.ING', qty: 1 }, inp: {},
      desc: '直接从矿区采出源石锭，是整条产业链的源头。'
    },
    {
      type: 'refine', name: '棱晶精炼厂', cost: 88000, cap: 80, power: 70, labor: 24, upkeep: 1500,
      out: { code: 'TPE.PRS', qty: 1 }, inp: { 'TPE.ING': 2 },
      desc: '2 单位源石锭炼 1 单位折光棱晶，毛利随精炼价差走。'
    },
    {
      type: 'plant', name: '设备装配厂', cost: 134000, cap: 46, power: 95, labor: 40, upkeep: 2400,
      out: { code: 'TSE.DEV', qty: 1 }, inp: { 'TPE.IRN': 1, 'TPE.PLY': 1 },
      desc: '铸铁 + 高能聚合物 组装成装置，卖给 TSE。'
    },
    {
      type: 'power', name: '源石发电站', cost: 96000, cap: 0, power: -220, labor: 12, upkeep: 2200,
      out: null, inp: {},
      desc: '不为赚钱，只为不让产线停工。电力不足时全线效率腰斩。'
    },
    {
      type: 'rnd', name: '研发中心', cost: 148000, cap: 0, power: 45, labor: 20, upkeep: 3000,
      out: null, inp: {},
      desc: '每级把全线效率抬 6%，是长期复利。'
    },
    {
      type: 'logistics', name: '物流枢纽', cost: 76000, cap: 0, power: 25, labor: 16, upkeep: 1600,
      out: null, inp: {},
      desc: '每级把出厂售价抬 8%，并降低大宗抛售的价格冲击。'
    },
    {
      type: 'datacenter', name: '数据中心', cost: 108000, cap: 0, power: 60, labor: 8, upkeep: 2000,
      out: null, inp: {}, coin: 0.55,
      desc: '不产商品，产源石币（SRC）。收益全看币价，也全看电价。'
    }
  ];

  function typeOf(type) {
    for (var i = 0; i < OPS_TYPES.length; i++) if (OPS_TYPES[i].type === type) return OPS_TYPES[i];
    return null;
  }

  /* ── 初始化（惰性，兼容 fromJSON） ──────────────────────── */
  P.v8init = function () {
    if (this._v8) return;
    this._v8 = 1;
    this.funds = FUNDS.map(function (f) {
      return { code: f.code, name: f.name, kind: f.kind, nav: f.nav, navPrev: f.nav, units: 0, cost: 0 };
    });
    this.fundBase = {};   // 指数基准价
    var self = this;
    Object.keys(this.cm || {}).forEach(function (k) { self.fundBase[k] = self.cm[k].spot; });
    Object.keys(this.stk || {}).forEach(function (k) { self.fundBase['S.' + k] = self.stk[k].price; });
    this.coins = COINS.map(function (c) {
      return { code: c.code, name: c.name, price: c.price, vol: c.vol, base: c.base, tag: c.tag, prev: c.price };
    });
    this.ops = {
      sites: [], rep: 0, permits: 1, permitCost: 120000,
      inv: {}, sold: {}, profit: 0, revenue: 0, cost: 0, lastReport: null, autoSell: true
    };
    if (this.immersive === undefined) this.immersive = false;
    this.pendingFundCash = 0;
  };

  /* ── 基金 ───────────────────────────────────────────────── */
  P.fundNav = function (code) {
    var f = null, self = this;
    this.funds.forEach(function (x) { if (x.code === code) f = x; });
    if (!f) return 0;
    var def = FUNDS.filter(function (x) { return x.code === code; })[0];
    if (!def) return f.nav;
    if (def.kind === 'hedge') return f.nav;
    var wsum = 0, acc = 0;
    def.w().forEach(function (it) {
      var px, base;
      if (it.t === 'c') { px = self.cm[it.c] ? self.cm[it.c].spot : 0; base = self.fundBase[it.c] || px; }
      else { px = self.stk[it.c] ? self.stk[it.c].price : 0; base = self.fundBase['S.' + it.c] || px; }
      if (!base) return;
      acc += it.wt * (px / base); wsum += it.wt;
    });
    return wsum ? f.nav0 * (acc / wsum) : f.nav;
  };

  P.stepFunds = function () {
    var self = this;
    (this.funds || []).forEach(function (f) {
      var def = FUNDS.filter(function (x) { return x.code === f.code; })[0];
      f.navPrev = f.nav;
      if (def.kind === 'hedge') {
        var r = self.macro ? self.macro.rate : 0.0425;
        var vol = self.mood ? (self.mood.idx - 50) / 50 : 0;
        var drift = 0.004 + (r - 0.0425) * 2.2 + vol * 0.006 + (self.rand() - 0.5) * 0.018;
        f.nav = Math.max(200, f.nav * (1 + drift));
      } else {
        if (!f.nav0) {
          // 首次：以当前为基准建立净值
          f.nav0 = 1000;
          var cur = 0, wsum2 = 0;
          def.w().forEach(function (it) {
            var px = it.t === 'c' ? (self.cm[it.c] || {}).spot : (self.stk[it.c] || {}).price;
            var b = it.t === 'c' ? self.fundBase[it.c] : self.fundBase['S.' + it.c];
            if (!px || !b) return;
            cur += it.wt * (px / b); wsum2 += it.wt;
          });
          f.nav0 = wsum2 ? 1000 / (cur / wsum2) : 1000;
        }
        f.nav = Math.max(200, self.fundNav(f.code));
      }
      f.nav *= (1 - def.mgmt);    // 管理费
    });
  };

  P.fundQuote = function (code) {
    var f = null;
    this.funds.forEach(function (x) { if (x.code === code) f = x; });
    if (!f) return null;
    return {
      code: f.code, name: f.name, nav: f.nav, prev: f.navPrev,
      chg: f.navPrev ? (f.nav / f.navPrev - 1) * 100 : 0,
      units: f.units, value: f.units * f.nav, kind: f.kind
    };
  };

  P.fundTrade = function (code, dir, amount) {
    this.v8init();
    var f = null;
    this.funds.forEach(function (x) { if (x.code === code) f = x; });
    if (!f) return { ok: false, msg: '基金代码无效' };
    amount = Math.max(1000, Math.round(amount / 100) * 100);
    var nav = f.nav;
    if (dir > 0) {
      var need = amount;
      if (this.cash < need) return { ok: false, msg: '现金不足' };
      var units = amount * (1 - FUND_LOAD) / nav;
      this.cash -= need;
      f.units += units;
      f.cost += need;
      this.pushLog('申购 ' + f.code + ' ' + money(need) + ' · ' + units.toFixed(2) + ' 份');
      return { ok: true, msg: '申购 ' + f.name + ' ' + money(need) + '，确认 ' + units.toFixed(2) + ' 份' };
    }
    var sellU = Math.min(f.units, amount / nav);
    if (sellU <= 0.0001) return { ok: false, msg: '没有可赎回的份额' };
    var back = sellU * nav * (1 - FUND_LOAD);
    f.units -= sellU;
    this.cash += back;
    this.pushLog('赎回 ' + f.code + ' ' + sellU.toFixed(2) + ' 份 · 到账 ' + money(back));
    return { ok: true, msg: '赎回 ' + sellU.toFixed(2) + ' 份，到账 ' + money(back) };
  };

  /* ── 虚拟货币 ───────────────────────────────────────────── */
  P.coinQuotes = function () {
    var self = this;
    this.v8init();
    return (this.coins || []).map(function (c) {
      var held = self.positions.filter(function (p) { return p.kind === 'coin' && p.code === c.code; })
        .reduce(function (a, p) { return a + p.lots * p.dir; }, 0);
      return {
        code: c.code, name: c.name, price: c.price, tag: c.tag,
        chg: c.prev ? (c.price / c.prev - 1) * 100 : 0, held: held,
        vol: c.vol * 100
      };
    });
  };

  P.stepCoins = function () {
    var self = this;
    this.v8init();
    var mood = this.mood ? (this.mood.idx - 50) / 50 : 0;
    var rate = this.macro ? this.macro.rate : 0.0425;
    (this.coins || []).forEach(function (c) {
      c.prev = c.price;
      for (var i = 0; i < 2; i++) {   // 24/7：一天两次
        var z = (self.rand() + self.rand() + self.rand() - 1.5) / 1.5;   // 近似正态
        var drift = mood * c.vol * 0.55 - (rate - 0.0425) * 1.4 + (self.rand() - 0.5) * 0.02;
        c.price = Math.max(0.5, c.price * (1 + z * c.vol + drift));
      }
      // 数据中心挖矿：不卖币也进账
      var miners = 0;
      (self.ops ? self.ops.sites : []).forEach(function (s) { if (s.type === 'datacenter') miners += s.lv; });
      if (miners > 0 && self.ops.autoSell !== false) { /* 不计入，改为 opsAdvance 处理 */ }
    });
  };

  P.tradeCoin = function (code, dir, lots) {
    this.v8init();
    var c = null;
    this.coins.forEach(function (x) { if (x.code === code) c = x; });
    if (!c) return { ok: false, msg: '代币不存在' };
    lots = Math.max(1, Math.floor(lots));
    if (lots > 500) return { ok: false, msg: '单笔上限 500 手' };
    var fill = c.price * (1 + dir * 0.0012);
    var notional = fill * lots;
    var mg = notional * COIN_MARGIN;
    var fee = notional * COIN_FEE;
    if (this.cash < mg + fee) return { ok: false, msg: '保证金不足（需 ' + money(mg + fee) + '）' };
    this.cash -= fee;
    this.seq.pos = (this.seq.pos || 0) + 1;
    var p = {
      id: 'CN-' + pad2(this.turn) + '-' + pad4(this.seq.pos), kind: 'coin', code: c.code,
      dir: dir, lots: lots, entry: fill, price: fill, margin: mg, turn: this.turn, exp: 999, fee: fee, contract: c.code, tags: ['#类型:代币']
    };
    this.positions.push(p);
    this.pushLog((dir > 0 ? '买入' : '卖出') + ' ' + c.code + ' ' + lots + ' 手 @ ' + fill.toFixed(2));
    return { ok: true, msg: (dir > 0 ? '买入' : '卖出') + ' ' + c.name + ' ' + lots + ' 手，保证金 ' + money(mg) };
  };

  function coinByCode(e, code) {
    for (var i = 0; i < (e.coins || []).length; i++) if (e.coins[i].code === code) return e.coins[i];
    return null;
  }

  /* 代币持仓接入统一的估值/平仓链路 */
  var origPV = P.positionValue, origClose = P.closePos, origSettle = P.settlePos;

  P.positionValue = function (p) {
    if (p && p.kind === 'coin') {
      var c = coinByCode(this, p.code);
      return c ? (c.price - p.entry) * p.lots * p.dir : 0;
    }
    return origPV.apply(this, arguments);
  };

  P.coinClose = function (p) {
    var c = coinByCode(this, p.code);
    if (!c) return { ok: false, msg: '代币不存在' };
    var px = c.price * (1 - p.dir * 0.0015);
    var fee = px * p.lots * COIN_FEE;
    var pnl = (px - p.entry) * p.lots * p.dir - fee;
    this.fees.commission += fee;
    var tax = this.taxOn ? this.taxOn(pnl) : Math.max(0, pnl) * (root.BakerConst.TAX || 0.08);
    this.paidTax += tax;
    this.cash += p.margin + pnl - tax;
    p.exit = px; p.pnl = pnl; p.tax = tax; p.closedTurn = this.turn; p.closeReason = 'close';
    var i = this.positions.indexOf(p);
    if (i >= 0) this.positions.splice(i, 1);
    this.closed.push(p);
    this.pushLog('平仓 ' + p.id + (pnl >= 0 ? ' 盈利 ¥' : ' 亏损 ¥') + Math.abs(Math.round(pnl)));
    return { ok: true, pnl: money(pnl), msg: '已平仓 ' + p.id };
  };

  P.closePos = function (id) {
    var p = null;
    this.positions.forEach(function (x) { if (x.id === id) p = x; });
    if (p && p.kind === 'coin') return this.coinClose(p);
    return origClose.apply(this, arguments);
  };

  P.settlePos = function (p, price, why) {
    if (p && p.kind === 'coin') return this.coinClose(p);
    return origSettle.apply(this, arguments);
  };
  /* ── 经营 ───────────────────────────────────────────────── */
  P.opsSites = function () {
    this.v8init();
    return this.ops.sites;
  };

  P.opsBuild = function (type) {
    this.v8init();
    var t = typeOf(type);
    if (!t) return { ok: false, msg: '未知产线' };
    if (this.ops.sites.length >= 3 + this.ops.permits) {
      return { ok: false, msg: '设施数已达许可上限（' + (3 + this.ops.permits) + '），先去管理局申请扩容' };
    }
    if (this.cash < t.cost) return { ok: false, msg: '资金库不足，需要 ' + money(t.cost) };
    this.cash -= t.cost;
    this.ops.sites.push({ id: 'S' + (this.ops.sites.length + 1), type: type, lv: 1, turn: this.turn });
    this.pushLog('新建产线 ' + t.name + '（' + money(t.cost) + '）');
    return { ok: true, msg: t.name + ' 已投产' };
  };

  P.opsUpgrade = function (id) {
    this.v8init();
    var s = null;
    this.ops.sites.forEach(function (x) { if (x.id === id) s = x; });
    if (!s) return { ok: false, msg: '设施不存在' };
    if (s.lv >= 3) return { ok: false, msg: '已是满级（3 级）' };
    var t = typeOf(s.type);
    var cost = Math.round(t.cost * (0.55 + 0.35 * s.lv) / 1000) * 1000;
    if (this.cash < cost) return { ok: false, msg: '资金库不足，升级需 ' + money(cost) };
    this.cash -= cost;
    s.lv += 1;
    this.pushLog('扩建 ' + t.name + ' 至 ' + s.lv + ' 级（' + money(cost) + '）');
    return { ok: true, msg: t.name + ' 升至 ' + s.lv + ' 级' };
  };

  P.opsSell = function (id) {
    this.v8init();
    var s = null;
    this.ops.sites.forEach(function (x) { if (x.id === id) s = x; });
    if (!s) return { ok: false, msg: '设施不存在' };
    var t = typeOf(s.type);
    var refund = Math.round(t.cost * (0.4 + 0.12 * s.lv) / 1000) * 1000;
    this.cash += refund;
    this.ops.sites = this.ops.sites.filter(function (x) { return x.id !== id; });
    this.pushLog('出售设施 ' + t.name + '（' + money(refund) + '）');
    return { ok: true, msg: '已出售 ' + t.name + '，回收 ' + money(refund) };
  };

  P.opsPermit = function () {
    this.v8init();
    if (this.ops.permits >= 3) return { ok: false, msg: '已达最高许可等级' };
    var cost = this.ops.permitCost * this.ops.permits;
    if (this.cash < cost) return { ok: false, msg: '资金库不足，扩容需 ' + money(cost) };
    this.cash -= cost;
    this.ops.permits += 1;
    this.pushLog('向管理局申请产能许可 → ' + this.ops.permits + ' 级');
    return { ok: true, msg: '产能许可升至 ' + this.ops.permits + ' 级' };
  };

  P.opsPower = function () {
    var sup = 0, need = 0;
    this.ops.sites.forEach(function (s) {
      var t = typeOf(s.type);
      if (t.power < 0) sup += -t.power * s.lv;
      else need += t.power * s.lv;
    });
    return { supply: sup, need: need, ratio: need ? Math.min(1, sup / need) : 1 };
  };

  P.opsRnd = function () {
    var a = 0;
    this.ops.sites.forEach(function (s) { if (s.type === 'rnd') a += s.lv; });
    return a;
  };

  P.opsLogi = function () {
    var a = 0;
    this.ops.sites.forEach(function (s) { if (s.type === 'logistics') a += s.lv; });
    return a;
  };

  P.opsAdvance = function () {
    this.v8init();
    var self = this, o = this.ops;
    if (!o.sites.length) return;
    var pw = this.opsPower();
    var eff = (0.55 + 0.45 * pw.ratio) * (1 + 0.06 * this.opsRnd());
    var rep = { revenue: 0, cost: 0, power: pw, lines: [], coin: 0 };
    var demand = this.chain ? this.chain.demand : 50;
    var demandMul = 0.85 + (demand - 50) * 0.004;

    o.sites.forEach(function (s) {
      var t = typeOf(s.type);
      if (!t) return;
      var wage = t.labor * s.lv * WAGE;
      var upkeep = t.upkeep * (1 + 0.4 * (s.lv - 1));
      rep.cost += wage + upkeep;
      o.cost += wage + upkeep;

      if (t.coin) {
        var qty = t.coin * s.lv * eff;
        var rev = qty * self.coins[0].price;
        o.inv['SRC'] = (o.inv['SRC'] || 0) + qty;
        rep.coin += qty;
        return;
      }
      if (!t.out) return;

      var made = t.cap * s.lv * eff * demandMul;
      // 原料
      var can = made;
      Object.keys(t.inp || {}).forEach(function (code) {
        var need = t.inp[code] * made;
        var have = o.inv[code] || 0;
        var buy = Math.max(0, need - have);
        var price = (self.cm[code] ? self.cm[code].spot : 0) * 1.004;
        var cash = buy * price;
        if (self.cash >= cash) {
          self.cash -= cash; o.cost += cash; rep.cost += cash;
          o.inv[code] = 0;
        } else {
          can = Math.min(can, have / t.inp[code]);
          o.inv[code] = Math.max(0, have - can * t.inp[code]);
        }
      });
      var outQty = can * t.out.qty;
      if (outQty <= 0) return;
      o.inv[t.out.code] = (o.inv[t.out.code] || 0) + outQty;

      if (o.autoSell) {
        var spot = self.cm[t.out.code] ? self.cm[t.out.code].spot : 0;
        var mul = (1 - OPS_SELL_SPREAD + 0.08 * self.opsLogi()) * (1 + (demand - 50) * 0.002);
        var cashIn = outQty * spot * mul;
        var drag = Math.max(0, outQty - 60) * 0.0006 * spot;  // 大额抛售压价
        self.cm[t.out.code].spot *= (1 - Math.min(0.04, outQty * 0.00012));
        self.cash += cashIn;
        o.revenue += cashIn; rep.revenue += cashIn;
        o.inv[t.out.code] = 0;
        rep.lines.push(t.name + ' +' + outQty.toFixed(1) + ' ' + t.out.code.split('.')[1] + ' → ' + money(cashIn));
        o.sold[t.out.code] = (o.sold[t.out.code] || 0) + outQty;
      } else {
        rep.lines.push(t.name + ' 入库 ' + outQty.toFixed(1) + ' ' + t.out.code.split('.')[1]);
      }
    });

    // 挖矿收益折算
    if (rep.coin > 0) {
      var cv = rep.coin * this.coins[0].price * 0.85;
      this.cash += cv; o.revenue += cv; rep.revenue += cv;
      rep.lines.push('数据中心 挖出 ' + rep.coin.toFixed(2) + ' SRC → ' + money(cv));
      this.ops.inv['SRC'] = 0;
    }

    var net = rep.revenue - rep.cost;
    o.profit += net;
    if (net > 0) o.rep = Math.min(100, o.rep + 1.2);
    else if (net < -20000) o.rep = Math.max(0, o.rep - 2);
    rep.net = net;
    o.lastReport = rep;
    this.pushLog('经营日结：收入 ' + money(rep.revenue) + ' · 成本 ' + money(rep.cost)
      + ' · 净 ' + money(net) + (pw.ratio < 1 ? ' · ⚠ 电力不足 ' + Math.round(pw.ratio * 100) + '%' : ''));
    return rep;
  };

  P.opsSummary = function () {
    this.v8init();
    var o = this.ops;
    return {
      sites: o.sites.length, permits: o.permits, rep: o.rep,
      power: this.opsPower(), profit: o.profit, revenue: o.revenue, cost: o.cost,
      rnd: this.opsRnd(), logi: this.opsLogi(), report: o.lastReport
    };
  };

  /* ── 每日推进 ───────────────────────────────────────────── */
  var origAdvance = P.advance;
  P.advance = function () {
    var self = this;
    this.v8init();
    var r = origAdvance.apply(this, arguments);
    if (!r || !r.ok || r.done) return r;
    this.opsAdvance();
    this.stepFunds();
    this.stepCoins();
    return r;
  };

  /* ── 存档兼容 ───────────────────────────────────────────── */
  var origSer = P.serialize;
  P.serialize = function () {
    var o = JSON.parse(origSer.call(this));
    this.v8init();
    o.__v = 8;
    o.v8 = {
      funds: this.funds, coins: this.coins, ops: this.ops, immersive: this.immersive,
      fundBase: this.fundBase
    };
    return JSON.stringify(o);
  };

  var origFrom = E.fromJSON;
  E.fromJSON = function (js) {
    var d = typeof js === 'string' ? JSON.parse(js) : js;
    var e = origFrom.apply(E, arguments);
    if (e && d && d.v8) {
      e._v8 = 1;
      e.funds = d.v8.funds || [];
      e.coins = d.v8.coins || [];
      e.ops = d.v8.ops || { sites: [], rep: 0, permits: 1, inv: {}, profit: 0 };
      e.immersive = !!d.v8.immersive;
      e.fundBase = d.v8.fundBase || {};
      if (!e.ops.inv) e.ops.inv = {};
    }
    return e;
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pad4(n) { while (String(n).length < 4) n = '0' + n; return String(n); }
  function money(n) {
    var v = Math.round(n || 0);
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-¥' : '¥') + s;
  }

  root.BAKER_V8 = { FUNDS: FUNDS, COINS: COINS, OPS_TYPES: OPS_TYPES, typeOf: typeOf, money: money };
})(typeof window !== 'undefined' ? window : this);


