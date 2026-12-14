/* ═══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v9 内核扩展
   · 生产→供需→价格→利润 的闭环
   · 设施建造周期、电力/维护/加班成本、杠杆、分红、销售模式
   · 四币外汇与三角套利
   · 逆向影响：设施变动与公司公告 → 新闻 → 情绪 → 市场
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var E = root.BakerEngine, D9 = root.BAKER_DATA9;
  function V8D() { return root.BAKER_V8 || { OPS_TYPES: [] }; }
  if (!E || !D9) return;
  var P = E.prototype;
  var WAGE9 = 26;
  var SELL_SPREAD = 0.015;

  /* ══════════ 0. 初始化 ══════════ */
  P.v9init = function () {
    if (this._v9) return;
    this._v9 = 1;
    var self = this;
    this.mcap = {};
    Object.keys(D9.MARKET_CAP).forEach(function (k) { self.mcap[k] = D9.MARKET_CAP[k]; });
    this.fx = {
      cur: D9.CURRENCIES.map(function (c) {
        return { code: c.code, name: c.name, rate: c.rate, base: c.base, vol: c.vol, st: c.st, itr: c.itr, tag: c.tag, note: c.note, prev: c.rate };
      }),
      hold: {}, prem: {}, hist: {}, turnover: 0, pnl: 0
    };
    this.op2 = { lev: 1, util: 1, mode: 'spot', debt: 0, div: 0, nseq: 0, expanded: {}, contractPx: {} };
    this.supply = {};
    this.tradeFlow = this.tradeFlow || [];
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function money(n) {
    var v = Math.round(n || 0);
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-¥' : '¥') + s;
  }

  /* ══════════ 1. 供需 → 价格 ══════════ */
  P.pressureDelta = function (code, units) {
    var cm = this.cm[code];
    if (!cm) return 0;
    var cap = this.mcap[code] || 5000;
    var p = units / cap;                        // 正数=买入（抬价），负数=卖出（砸价）
    var impact = clamp(p * 0.5, -0.05, 0.05);
    cm.spot *= (1 + impact);
    cm.truth *= (1 + impact * 0.6);
    this.supply[code] = (this.supply[code] || 0) + p;
    return impact;
  };

  /* 出厂真实卖价：容量越大越不易砸价，物流枢纽加价 */
  P.opsRealPrice = function (code, qty) {
    var cm = this.cm[code];
    if (!cm) return 0;
    var cap = this.mcap[code] || 5000;
    var press = Math.min(0.65, qty / cap);
    var logi = 0.08 * this.opsLogi();
    return cm.spot * (1 - SELL_SPREAD + logi) * (1 - press * 0.85);
  };

  P.supplyPressure = function (code) {
    var s = this.supply[code] || 0;
    return Math.max(0, Math.min(1, s));
  };

  /* ══════════ 2. 建造周期 ══════════ */
  P.buildTurnsFor = function (type) { return D9.BUILD_TURNS[type] || 1; };

  var origBuild = P.opsBuild, origUp = P.opsUpgrade, origSell = P.opsSell;
  P.opsBuild = function (type) {
    this.v9init();
    var r = origBuild.call(this, type);
    if (!r.ok) return r;
    var s = this.ops.sites[this.ops.sites.length - 1];
    var turns = this.buildTurnsFor(type);
    s.ready = this.turn + turns;
    s.built = turns;
    s.stock = 0;
    r.msg = r.msg.replace('已投产', '开工，' + turns + ' 个交易日后建成');
    this.pushLog('开工：S' + s.id + ' · 工期 ' + turns + ' 日');
    return r;
  };

  P.opsUpgrade = function (id) {
    this.v9init();
    var s = null;
    this.ops.sites.forEach(function (x) { if (x.id === id) s = x; });
    if (!s) return origUp.call(this, id);
    if (s.lv >= 3) return origUp.call(this, id);
    var r = origUp.call(this, id);
    if (r.ok) { s.ready = Math.max(s.ready || 0, this.turn + 1); }
    return r;
  };

  P.opsSell = function (id) {
    this.v9init();
    var s = null;
    this.ops.sites.forEach(function (x) { if (x.id === id) s = x; });
    var r = origSell.call(this, id);
    if (r.ok && s) {
      var t = null;
      V8D().OPS_TYPES.forEach(function (x) { if (x.type === s.type) t = x; });
      if (t && t.out) this.emitOpsNews('产能退出', t.out.code, 1, 0.03, '终末地工业关闭一处' + t.name + '，市场预期供给收缩');
    }
    return r;
  };

  /* ══════════ 3. 运营操作 ══════════ */
  P.opsLeverage = function (v) {
    this.v9init();
    v = clamp(Number(v) || 1, 0.5, D9.LEV_MAX);
    this.op2.lev = Math.round(v * 10) / 10;
    this.pushLog('资金杠杆调整为 ' + this.op2.lev.toFixed(1) + '×');
    return { ok: true, msg: '杠杆 ' + this.op2.lev.toFixed(1) + '×' };
  };

  P.opsUtil = function (u) {
    this.v9init();
    u = clamp(Number(u) || 1, 0.6, 1.15);
    this.op2.util = Math.round(u * 100) / 100;
    this.pushLog('产能利用率设定为 ' + Math.round(this.op2.util * 100) + '%');
    return { ok: true, msg: '利用率 ' + Math.round(this.op2.util * 100) + '%' };
  };

  P.opsMode = function (m) {
    this.v9init();
    if (['spot', 'hold', 'contract'].indexOf(m) < 0) return { ok: false, msg: '未知销售模式' };
    this.op2.mode = m;
    if (m === 'contract') {
      var self = this;
      Object.keys(this.cm).forEach(function (k) {
        if (self.ops.inv[k] > 0) self.op2.contractPx[k] = self.cm[k].spot * 0.965;
      });
    }
    this.pushLog('销售模式 → ' + ({ spot: '随行就市', hold: '囤货待涨', contract: '长协锁价（折价 3.5%）' })[m]);
    return { ok: true, msg: '销售模式已切换' };
  };

  P.opsDividend = function (perShare) {
    this.v9init();
    perShare = Math.max(0, Number(perShare) || 0);
    if (perShare <= 0) return { ok: false, msg: '每股股息必须大于 0' };
    if (perShare > 2) return { ok: false, msg: '每股股息上限 ¥2.00' };
    var cost = Math.round(perShare * 1e6 * D9.DIV_SHARE);
    if (this.cash < cost) return { ok: false, msg: '资金库不足，本次分红需 ' + money(cost) };
    this.cash -= cost;
    this.op2.div += cost;
    this.ops.rep = Math.min(100, this.ops.rep + 2);
    var s = this.stk && this.stk.ENDF;
    if (s) { s.price *= (1 + Math.min(0.05, perShare * 0.6 / Math.max(1, s.price))); s.sent = (s.sent || 0) + 0.02; }
    this.emitOpsNews('分红', 'STK.ENDF', 1, 0.02, '终末地工业宣布每股派息 ¥' + perShare.toFixed(2) + '，合计 ' + money(cost));
    this.pushLog('分红：每股 ¥' + perShare.toFixed(2) + '，合计 ' + money(cost));
    return { ok: true, msg: '已派息 ' + money(cost) };
  };

  P.opsMarketExpand = function (code) {
    this.v9init();
    if (!this.mcap[code]) return { ok: false, msg: '该品种没有可开拓的市场' };
    if (this.cash < D9.CAP_EXPAND) return { ok: false, msg: '资金库不足，开拓市场需 ' + money(D9.CAP_EXPAND) };
    this.cash -= D9.CAP_EXPAND;
    this.mcap[code] = Math.round(this.mcap[code] * (1 + D9.CAP_GAIN));
    this.op2.expanded[code] = (this.op2.expanded[code] || 0) + 1;
    var cm = this.cm[code];
    if (cm) cm.sent = (cm.sent || 0) + 0.02;
    this.emitOpsNews('渠道开拓', code, 1, 0.02, '终末地工业为' + (cm ? cm.name : code) + '开拓新销售渠道，市场容量 +' + Math.round(D9.CAP_GAIN * 100) + '%');
    return { ok: true, msg: '市场容量扩至 ' + this.mcap[code] };
  };

  /* ══════════ 4. 生产日结（替换 v8 版本） ══════════ */
  P.opsAdvance = function () {
    this.v9init();
    var self = this, o = this.ops, op = this.op2;
    var rep = { revenue: 0, cost: 0, lines: [], coin: 0, press: {}, done: [] };
    // 杠杆利息
    if (op.debt > 0) { var it = op.debt * D9.LEV_RATE; o.cost += it; rep.cost += it; op.debt -= Math.min(op.debt, it * 0.4); }
    if (!o.sites.length) { o.lastReport = rep; this.supply = {}; return; }

    var pw = this.opsPower();
    var ratio = pw.need ? Math.min(1, pw.supply / pw.need) : 1;
    var eff = (0.55 + 0.45 * ratio) * (1 + 0.06 * this.opsRnd()) * op.util;
    var demand = this.chain ? this.chain.demand : 50;
    var demandMul = 0.85 + (demand - 50) * 0.004;
    var wageMul = op.util > 1 ? 1 + (op.util - 1) * D9.OVERWORK : 1 - (1 - op.util) * D9.IDLE_SAVE;

    // 建造进度
    o.sites.forEach(function (s) {
      if (s.ready && s.ready > self.turn) return;
      if (s.ready && s.ready <= self.turn && !s._done) {
        s._done = 1;
        var t0 = null;
        V8D().OPS_TYPES.forEach(function (x) { if (x.type === s.type) t0 = x; });
        if (t0) {
          self.emitOpsNews('产能扩张', t0.out ? t0.out.code : 'TSE.DEV', t0.out ? -1 : -1, 0.025,
            '终末地工业' + t0.name + '建成投产，' + (t0.out ? '供给端增加' : '配套产能提升'));
          rep.done.push(t0.name);
        }
      }
    });

    o.sites.forEach(function (s) {
      var t = null;
      V8D().OPS_TYPES.forEach(function (x) { if (x.type === s.type) t = x; });
      if (!t) return;
      if (s.ready && s.ready > self.turn) return;           // 还在建

      var wage = t.labor * s.lv * WAGE9 * wageMul;
      var powerCost = (t.power > 0 ? t.power * s.lv * D9.POWER_PRICE : 0);
      var maint = t.cost * D9.MAINT_RATE * s.lv;
      var fixed = wage + powerCost + maint;
      rep.cost += fixed; o.cost += fixed;

      if (t.coin) {
        var q = t.coin * s.lv * eff;
        if (self.coins && self.coins[0]) {
          var pc = self.coins[0].price;
          var cashIn = q * pc * (1 - 0.002);
          self.cash += cashIn; o.revenue += cashIn; rep.revenue += cashIn; rep.coin += q;
          self.coins[0].price *= (1 - Math.min(0.02, q * 0.00004));
          rep.lines.push(t.name + ' 产出 SRC ' + q.toFixed(2) + ' → ' + money(cashIn));
        }
        return;
      }
      if (!t.out) return;

      var made = t.cap * s.lv * eff * demandMul;
      var can = made;
      Object.keys(t.inp || {}).forEach(function (code) {
        var need = t.inp[code] * made;
        var have = o.inv[code] || 0;
        var buy = Math.max(0, need - have);
        var px = (self.cm[code] ? self.cm[code].spot : 0) * 1.004;
        if (buy > 0 && self.cash >= buy * px) {
          self.cash -= buy * px; o.cost += buy * px; rep.cost += buy * px;
          self.pressureDelta(code, buy * 0.35);        // 采购抬高原料价
          o.inv[code] = have + buy;
        } else if (buy > 0) {
          can = Math.min(can, have / t.inp[code]);
        }
        o.inv[code] = Math.max(0, (o.inv[code] || 0) - can * t.inp[code]);
      });
      var outQty = can * t.out.qty;
      if (outQty <= 0) { rep.lines.push(t.name + ' 停工（原料不足）'); return; }
      o.inv[t.out.code] = (o.inv[t.out.code] || 0) + outQty;

      if (op.mode === 'hold') {
        rep.lines.push(t.name + ' 入库 ' + outQty.toFixed(1) + ' 待涨');
        return;
      }
      var px2 = op.mode === 'contract' ? (op.contractPx[t.out.code] || self.opsRealPrice(t.out.code, outQty))
                                      : self.opsRealPrice(t.out.code, outQty);
      var cashIn2 = outQty * px2;
      self.cash += cashIn2;
      o.revenue += cashIn2; rep.revenue += cashIn2;
      o.inv[t.out.code] = 0;
      var imp = self.pressureDelta(t.out.code, -outQty);
      rep.press[t.out.code] = (rep.press[t.out.code] || 0) + outQty;
      rep.lines.push(t.name + ' ' + outQty.toFixed(1) + ' → ' + money(cashIn2) + '（压价 ' + (imp * 100).toFixed(1) + '%）');
      o.sold[t.out.code] = (o.sold[t.out.code] || 0) + outQty;
    });

    // 逆向影响：产能过大 → 主动放风
    var big = null;
    Object.keys(rep.press).forEach(function (k) {
      var cap = self.mcap[k] || 5000;
      if (rep.press[k] / cap > 0.10) big = k;
    });
    if (big && this.rand() < 0.5) {
      var nm = this.cm[big] ? this.cm[big].name : big;
      this.emitOpsNews('供需失衡', big, -1, 0.02, '终末地工业' + nm + '出货量激增，市场担忧短期供给过剩');
    }

    o.profit += rep.revenue - rep.cost;
    o.lastReport = rep;
    this.supply = rep.press;
    return rep;
  };

  /* ══════════ 5. 逆向影响：商情新闻 ══════════ */
  P.emitOpsNews = function (kind, code, dir, mag, headline, body) {
    this.v9init();
    var cm = this.cm[code];
    var nm = cm ? cm.name : (code.indexOf('STK.') === 0 && this.stk ? (this.stk[code.slice(4)] ? this.stk[code.slice(4)].name : code) : code);
    var n = {
      id: 'OPS-' + this.turn + '-' + (++this.op2.nseq),
      code: code, codeName: nm, src: 'AA', cat: kind, dir: dir, mag: mag,
      cred: 0.88, pTrue: 0.92, truthy: true, turn: this.turn, onset: this.turn,
      resolved: true, status: '已落地', headline: headline, body: body || headline,
      tags: ['#标的:' + code, '#信源:AA', '#类型:' + kind, '#状态:已落地'],
      hidden: false, publicizedTurn: this.turn, checks: [], verify: null,
      tpl: kind, voice: 'AA', gate: null, ops: true
    };
    if (this.news) this.news.unshift(n);
    if (cm) cm.sent = (cm.sent || 0) + dir * mag * 1.4;
    if (this.mood) this.mood.idx = clamp(this.mood.idx + dir * mag * 26, 5, 95);
    this.pushLog('商情：' + headline);
    return n;
  };

  /* ══════════ 6. 外汇 ══════════ */
  P.fxCur = function (code) {
    for (var i = 0; i < this.fx.cur.length; i++) if (this.fx.cur[i].code === code) return this.fx.cur[i];
    return null;
  };
  P.fxRate = function (code) { var c = this.fxCur(code); return c ? c.rate : 1; };

  P.fxQuote = function (a, b) {
    this.v9init();
    var ca = this.fxCur(a), cb = this.fxCur(b);
    if (!ca || !cb) return null;
    var synth = ca.rate / cb.rate;
    var prem = this.fx.prem[a + '>' + b] || 0;
    var mid = synth * (1 + prem);
    var half = 0.0008 + (ca.vol + cb.vol) * 0.30;
    return {
      a: a, b: b, mid: mid, synth: synth,
      bid: mid * (1 - half), ask: mid * (1 + half),
      gap: (mid / synth - 1) * 100, half: half
    };
  };

  P.fxTrade = function (from, to, amt) {
    this.v9init();
    amt = Number(amt) || 0;
    if (amt <= 0) return { ok: false, msg: '数量必须大于 0' };
    if (from === to) return { ok: false, msg: '同一货币无需兑换' };
    var q = this.fxQuote(from, to);
    if (!q) return { ok: false, msg: '不支持的货币对' };
    if (from === 'LMD') {
      if (this.cash < amt) return { ok: false, msg: '龙门币不足，需要 ' + money(amt) };
      var got = amt * q.bid;
      this.cash -= amt;
      this.fx.hold[to] = (this.fx.hold[to] || 0) + got;
      this.fx.turnover += amt;
      this.pushLog('外汇：' + money(amt) + ' → ' + got.toFixed(2) + ' ' + to);
      return { ok: true, msg: '买入 ' + got.toFixed(2) + ' ' + to + '，花费 ' + money(amt) };
    }
    if (to === 'LMD') {
      var have = this.fx.hold[from] || 0;
      amt = Math.min(amt, have);
      if (amt <= 0) return { ok: false, msg: '该货币余额为 0' };
      var got2 = amt * q.bid;
      this.fx.hold[from] = have - amt;
      this.cash += got2;
      this.fx.turnover += got2;
      this.pushLog('外汇：' + amt.toFixed(2) + ' ' + from + ' → ' + money(got2));
      return { ok: true, msg: '卖出 ' + amt.toFixed(2) + ' ' + from + '，得到 ' + money(got2) };
    }
    var hv = this.fx.hold[from] || 0;
    amt = Math.min(amt, hv);
    if (amt <= 0) return { ok: false, msg: '该货币余额为 0' };
    var out = amt * q.bid;
    this.fx.hold[from] = hv - amt;
    this.fx.hold[to] = (this.fx.hold[to] || 0) + out;
    this.pushLog('外汇：' + amt.toFixed(2) + ' ' + from + ' → ' + out.toFixed(2) + ' ' + to);
    return { ok: true, msg: '兑换 ' + amt.toFixed(2) + ' ' + from + ' → ' + out.toFixed(2) + ' ' + to };
  };

  /* 三角套利：LMD → A → B → LMD */
  P.fxArb = function (a, b, amt) {
    this.v9init();
    amt = Number(amt) || 0;
    if (amt <= 0) return { ok: false, msg: '金额必须大于 0' };
    if (amt > this.cash) return { ok: false, msg: '龙门币不足' };
    var q1 = this.fxQuote('LMD', a), q2 = this.fxQuote(a, b), q3 = this.fxQuote(b, 'LMD');
    if (!q1 || !q2 || !q3) return { ok: false, msg: '货币对不支持' };
    var aAmt = amt * q1.bid;        // 龙门币 → A
    var bAmt = aAmt * q2.bid;       // A → B
    var back = bAmt * q3.bid;       // B → 龙门币
    var pnl = back - amt;
    if (pnl <= 0) {
      return { ok: false, msg: '当前价差为负（' + money(pnl) + '），套利不成立' };
    }
    this.cash += pnl;               // 只计净利，本金回流
    this.fx.pnl += pnl;
    this.fx.turnover += amt * 3;
    this.pushLog('三角套利 ' + a + '→' + b + '：净赚 ' + money(pnl));
    return { ok: true, msg: '三角套利完成，净赚 ' + money(pnl), pnl: pnl };
  };

  P.fxStep = function () {
    this.v9init();
    var self = this;
    var fgb = this.fxCur('FGB');
    if (fgb && this.chain) fgb.tilt = (this.chain.demand - 50) * 0.0009;
    var ids = this.sectors || [];
    var ind = null; ids.forEach(function (x) { if (x.id === 'industry') ind = x.idx; });
    var gvd = this.fxCur('GVD');
    if (gvd) gvd.tilt = ((ind === null || ind === undefined ? 50 : ind) - 50) * 0.0011;
    var wul = this.fxCur('WUL');
    if (wul) wul.tilt = Math.sin(this.turn / 5) * 0.018;

    // v10 贵金属挂钩：赤金现货相对开局价 -> metalIdx，按各币 metal 权重进入目标价
    var gld = this.cm && this.cm['TSE.GLD'];
    if (gld) {
      if (this.fx.gld0 == null) this.fx.gld0 = gld.spot;
      var mi = gld.spot / this.fx.gld0;
      this.fx.metalIdx = (this.fx.metalIdx == null ? mi : this.fx.metalIdx * 0.6 + mi * 0.4);
    }
    if (!this.fx.metalIdx) this.fx.metalIdx = 1;
    this.fx.cur.forEach(function (c) {
      if (c.code === 'LMD') { c.rate = 1; c.prev = 1; c.metalIdx = self.fx.metalIdx; return; }   // v10 龙门币为基币，恒 1
      c.prev = c.rate;
      c.metalIdx = self.fx.metalIdx;
      var target = c.base * (1 + (c.tilt || 0) + (c.metal || 0) * (self.fx.metalIdx - 1) * 0.85);
      var mv = (target - c.rate) / c.rate * 0.10;
      var noise = (self.rand() - 0.5) * 2 * c.vol * 0.35;
      c.rate = Math.max(0.05, c.rate * (1 + mv + noise));
      if (c.code !== 'LMD') {
        var h = self.fx.hold[c.code] || 0;
        if (h > 0) self.fx.hold[c.code] = h * (1 + c.itr / 360);
      }
    });
    Object.keys(this.fx.prem).forEach(function (k) {
      var p = self.fx.prem[k] * 0.70 + (self.rand() - 0.5) * 0.005;
      if (self.rand() < 0.05) p += (self.rand() - 0.5) * 0.022;   // 偶发错价
      self.fx.prem[k] = Math.max(-0.04, Math.min(0.04, p));
    });
    var codes = this.fx.cur.map(function (c) { return c.code; });
    codes.forEach(function (x) { codes.forEach(function (y) {
      if (x === y) return;
      if (self.fx.prem[x + '>' + y] === undefined) self.fx.prem[x + '>' + y] = (self.rand() - 0.5) * 0.002;
    }); });
  };

  /* 三角偏离面板 */
  P.fxTriangle = function () {
    var out = [], codes = this.fx.cur.map(function (c) { return c.code; });
    for (var i = 0; i < codes.length; i++) {
      for (var j = 0; j < codes.length; j++) {
        if (i === j) continue;
        var q = this.fxQuote(codes[i], codes[j]);
        if (!q) continue;
        out.push({ a: codes[i], b: codes[j], gap: q.gap, prem: q.mid / q.synth - 1 });
      }
    }
    return out.sort(function (x, y) { return Math.abs(y.gap) - Math.abs(x.gap); });
  };

  /* ══════════ 7. 汇总 ══════════ */
  var origSum = P.opsSummary;
  P.opsSummary = function () {
    var s = origSum ? origSum.call(this) : {};
    this.v9init();
    s.building = (this.ops.sites || []).filter(function (x) { return x.ready && x.ready > this.turn; }, this).length;
    s.lev = this.op2.lev; s.util = this.op2.util; s.mode = this.op2.mode; s.debt = this.op2.debt;
    var pw = this.opsPower();
    s.power = pw;
    s.press = this.supply || {};
    s.mcap = this.mcap;
    return s;
  };

  var origOps2 = P.trade;   // 保留指针，避免被覆盖链破坏

  /* ══════════ 8. 推进与存档 ══════════ */
  var origAdv = P.advance;
  P.advance = function () {
    var r = origAdv.apply(this, arguments);
    this.v9init();
    if (!r || !r.ok || r.done) return r;
    this.fxStep();
    return r;
  };

  var origSer9 = P.serialize;
  P.serialize = function () {
    var o = JSON.parse(origSer9.call(this));
    this.v9init();
    o.__v = 9;
    o.v9 = { fx: this.fx, op2: this.op2, mcap: this.mcap, supply: this.supply };
    return JSON.stringify(o);
  };

  var origFrom9 = E.fromJSON;
  E.fromJSON = function (js) {
    var d = typeof js === 'string' ? JSON.parse(js) : js;
    var e = origFrom9.apply(E, arguments);
    if (e && d && d.v9) {
      e._v9 = 1;
      e.fx = d.v9.fx; e.op2 = d.v9.op2; e.mcap = d.v9.mcap; e.supply = d.v9.supply || {};
      if (!e.op2.contractPx) e.op2.contractPx = {};
      if (!e.fx.hold) e.fx.hold = {};
    }
    return e;
  };

  root.BAKER_V9 = { money: money, clamp: clamp };
})(typeof window !== 'undefined' ? window : this);
