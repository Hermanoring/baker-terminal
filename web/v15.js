/* Baker Terminal v15 — 金融深化：期权 / 指数期货 / 回购 / 公司行动 / ETF 申赎 / 财报电话会
 * 设计原则：全部挂在与主引擎相同的「现金 + 持仓 + 保证金」账户上，
 * 不改 engine.js 的交易逻辑，只做增量系统 + 外层包装（equity / advance / 存档）。
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  var root = window;
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.v15init) return;                 // 幂等

  /* ═══════════ 0. 常量与工具 ═══════════ */

  var OPT_MULT = 10;                     // 期权合约乘数（每点 10 龙门币）
  var IDX_MULT = 50;                     // 指数期货乘数
  var IDX_MARGIN = 0.12;
  var OPT_MARGIN = 0.12;
  var ETF_FEE = 0.0015;                  // 申赎费
  var ETF_TRADE_FEE = 0.0008;
  var REPO_BASE = 0.9;                   // 隔夜比政策利率高的基点差（百分点）
  var UNDS = ['TSE.GLD', 'TPE.PRS', 'TSE.ORG'];
  var UND_VOL = { 'TSE.GLD': 0.34, 'TPE.PRS': 0.46, 'TSE.ORG': 0.26 };
  var EXP_STEPS = [5, 10, 15];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function nn(x) {
    var t = 1 / (1 + 0.2316419 * Math.abs(x));
    var d = 0.3989423 * Math.exp(-x * x / 2);
    var p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - p : p;
  }
  /* Black-76：以远期价为标的 */
  function bs(F, K, T, s, isCall) {
    if (T <= 0) return isCall ? Math.max(0, F - K) : Math.max(0, K - F);
    var sd = Math.max(1e-6, s * Math.sqrt(T));
    var d1 = (Math.log(F / K) + 0.5 * sd * sd) / sd;
    var d2 = d1 - sd;
    return isCall ? F * nn(d1) - K * nn(d2) : K * nn(-d2) - F * nn(-d1);
  }
  function r2(v, d) { var m = Math.pow(10, d || 2); return Math.round(v * m) / m; }
  function money(v) {
    var s = Math.round(Math.abs(v)).toLocaleString();
    return (v < 0 ? '−' : '') + '¥' + s;
  }
  function pct(v, d) { return (v * 100).toFixed(d == null ? 2 : d) + '%'; }

  /* ═══════════ 1. 初始化 ═══════════ */

  P.v15init = function () {
    if (this._v15) return this._v15;
    var self = this;
    var idx0 = this.indexValue ? this.indexValue() : 1000;
    var v = {
      opt: [],           // 期权持仓 {und,exp,K,type,side,lots,entry,mult}
      idx: [],           // 指数期货 {exp,lots,dir,entry,margin}
      repo: { amt: 0, rate: 0, days: 0 },
      etf: { units: 0, avg: 0, prem: 0, premHist: [] },
      ca: {},            // code -> { next, last }
      calls: [],         // 电话会记录
      caLog: [],
      idx0: idx0,
      etfBase: {},
      vol: {},           // und -> 当前 iv 乘子
      seq: 1
    };
    // ETF 篮子基准价
    UNDS.concat(['TPE.IRN']).forEach(function (c) {
      if (self.cm && self.cm[c]) v.etfBase[c] = self.cm[c].spot;
    });
    UNDS.forEach(function (u) { v.vol[u] = 1; });
    // 公司行动排期
    (this.stk ? Object.keys(this.stk) : []).forEach(function (c, i) {
      v.ca[c] = { next: 6 + i * 2 + Math.floor(Math.random() * 4), last: null };
    });
    this._v15 = v;
    return v;
  };

  P.v15state = function () { return this.v15init(); };

  /* ═══════════ 2. 远期与波动率 ═══════════ */

  P.v15RepoRate = function () {
    var pol = (this.macro && this.macro.rate != null) ? this.macro.rate * 100 : 4.25;
    var liq = (this.macro && this.macro.liquidity != null) ? (this.macro.liquidity - 100) / 100 : 0;
    return Math.max(0.5, pol + REPO_BASE + liq * 0.6);
  };

  P.v15Forward = function (und) {
    var m = this.cm[und];
    if (!m) return 0;
    var r = this.v15RepoRate() / 100;
    var carry = (m.carry != null ? m.carry : 1) - 1;
    return m.spot * (1 + carry * 0.5 + r * 0.25);
  };

  P.v15Iv = function (und, K, T) {
    var v = this.v15init();
    var F = this.v15Forward(und);
    var base = UND_VOL[und] || 0.3;
    var skew = clamp(Math.log(K / F) / Math.max(1e-6, base * Math.sqrt(Math.max(T, 1 / 365))), -3, 3);
    var smile = 1 + 0.085 * skew * skew;                 // 微笑：两翼更贵
    var term = 1 + 0.10 * (1 - clamp(T * 12, 0, 1));    // 近月更抖
    return clamp(base * smile * term * (v.vol[und] || 1), 0.05, 2.2);
  };

  /* ═══════════ 3. 期权 ═══════════ */

  P.v15OptChain = function (und) {
    und = und || UNDS[0];
    var self = this, v = this.v15init();
    var F = this.v15Forward(und);
    var rows = [];
    var strikes = [0.92, 0.96, 1.0, 1.04, 1.08].map(function (k) {
      return r2(F * k, 1);
    });
    EXP_STEPS.forEach(function (d) {
      var exp = this.turn + d;
      var T = Math.max(1 / 365, d / 360);
      strikes.forEach(function (K) {
        var iv = self.v15Iv(und, K, T);
        rows.push({
          und: und, exp: exp, K: K, T: T, iv: iv,
          call: bs(F, K, T, iv, true),
          put: bs(F, K, T, iv, false),
          id: und + '|' + exp + '|' + K
        });
      }.bind(this));
    }.bind(this));
    return rows;
  };

  P.v15OptQuote = function (und, exp, K, type) {
    var T = Math.max(1 / 365, (exp - this.turn) / 360);
    var F = this.v15Forward(und);
    var iv = this.v15Iv(und, K, T);
    var px = bs(F, K, T, iv, type === 'C');
    var tick = Math.max(0.1, r2(px * 0.01, 1));
    return {
      mid: px, iv: iv, tick: tick,
      bid: Math.max(0, px - tick), ask: px + tick,
      margin: r2(Math.max(px, K * OPT_MARGIN) * OPT_MULT, 0)
    };
  };

  P.v15OptTrade = function (und, exp, K, type, dir, lots) {
    var v = this.v15init();
    if (!this.complex) return { ok: false, msg: '期权仅在复杂模式开放' };
    lots = Math.max(1, Math.floor(lots || 1));
    if (exp <= this.turn) return { ok: false, msg: '该合约已到期' };
    var q = this.v15OptQuote(und, exp, K, type);
    var mult = OPT_MULT;
    var notional = q.mid * mult * lots;
    var fee = Math.max(1, notional * 0.002);
    if (dir > 0) {                                    // 买入：付权利金
      var cost = notional + fee;
      if (this.cash < cost) return { ok: false, msg: '资金不足（需 ' + money(cost) + '）' };
      this.cash -= cost;
      v.opt.push({ und: und, exp: exp, K: K, type: type, side: 'long', lots: lots, entry: q.mid, mult: mult, iv: q.iv, fee: fee, id: 'OPT-' + (v.seq++) });
      this.pushLog('买入' + (type === 'C' ? '看涨' : '看跌') + '期权 ' + und + ' ' + K + '×' + lots + '手，权利金 ' + money(cost));
    } else {                                          // 卖出开仓：收权利金 + 保证金
      var margin = q.margin * lots;
      if (this.cash < margin) return { ok: false, msg: '保证金不足（需 ' + money(margin) + '）' };
      this.cash += notional - fee;
      this.cash -= margin;
      v.opt.push({ und: und, exp: exp, K: K, type: type, side: 'short', lots: lots, entry: q.mid, mult: mult, iv: q.iv, margin: margin, fee: fee, id: 'OPT-' + (v.seq++) });
      this.pushLog('卖出开仓 ' + (type === 'C' ? '看涨' : '看跌') + '期权 ' + K + '×' + lots + '手，收权利金 ' + money(notional) + '，占保证金 ' + money(margin));
    }
    return { ok: true, msg: '期权成交 ' + und + ' ' + (type === 'C' ? 'C' : 'P') + K + ' ×' + lots };
  };

  P.v15OptClose = function (id) {
    var v = this.v15init();
    var i = -1;
    for (var k = 0; k < v.opt.length; k++) if (v.opt[k].id === id) { i = k; break; }
    if (i < 0) return { ok: false, msg: '没有这笔期权' };
    var p = v.opt[i];
    var q = this.v15OptQuote(p.und, p.exp, p.K, p.type);
    var val = q.mid * p.mult * p.lots;
    if (p.side === 'long') {
      this.cash += val * (1 - 0.001);
      this.pushLog('平掉期权 ' + p.und + ' ' + p.type + p.K + '，收回 ' + money(val));
    } else {
      this.cash -= val;
      this.cash += p.margin;
      this.pushLog('买回期权 ' + p.und + ' ' + p.type + p.K + '，付 ' + money(val) + '，释放保证金');
    }
    v.opt.splice(i, 1);
    return { ok: true, msg: '期权已平仓' };
  };

  P.v15OptSettle = function () {
    var v = this.v15init(), self = this, keep = [];
    v.opt.forEach(function (p) {
      if (p.exp > self.turn) { keep.push(p); return; }
      var spot = self.cm[p.und] ? self.cm[p.und].spot : p.K;
      var intr = p.type === 'C' ? Math.max(0, spot - p.K) : Math.max(0, p.K - spot);
      var val = intr * p.mult * p.lots;
      if (p.side === 'long') {
        if (intr > 0) { self.cash += val; self.pushLog('期权到期行权 ' + p.type + p.K + '，收回 ' + money(val)); }
        else self.pushLog('期权到期作废 ' + p.type + p.K + '，权利金全损');
      } else {
        if (intr > 0) { self.cash -= val; self.pushLog('期权到期被行权 ' + p.type + p.K + '，赔付 ' + money(val)); }
        self.cash += p.margin || 0;
      }
    });
    v.opt = keep;
  };

  P.v15OptValue = function () {
    var v = this.v15init(), self = this, sum = 0;
    v.opt.forEach(function (p) {
      var q = self.v15OptQuote(p.und, p.exp, p.K, p.type);
      var mv = q.mid * p.mult * p.lots;
      sum += p.side === 'long' ? mv : ((p.margin || 0) + p.entry * p.mult * p.lots - mv);
    });
    return sum;
  };

  /* ═══════════ 4. 指数期货 ═══════════ */

  P.v15IdxDef = function () {
    var exp = 10 * Math.ceil((this.turn + 1) / 10);
    return { code: 'IDX', exp: exp, mult: IDX_MULT };
  };

  P.v15IdxQuote = function () {
    var d = this.v15IdxDef();
    var idx = this.indexValue ? this.indexValue() : 1000;
    var T = Math.max(1 / 365, (d.exp - this.turn) / 360);
    var basis = Math.abs(this.v15RepoRate()) / 100 * T + 0.002;
    var px = idx * (1 + basis);
    return {
      code: d.code, exp: d.exp, mult: d.mult,
      index: idx, price: r2(px, 1), basis: px - idx,
      margin: r2(px * d.mult * IDX_MARGIN, 0)
    };
  };

  P.v15IdxTrade = function (dir, lots) {
    var v = this.v15init();
    if (!this.complex) return { ok: false, msg: '指数期货仅在复杂模式开放' };
    lots = Math.max(1, Math.floor(lots || 1));
    var q = this.v15IdxQuote();
    var margin = q.margin * lots;
    var fee = Math.max(1, q.price * q.mult * lots * 0.00023);
    if (this.cash < margin + fee) return { ok: false, msg: '保证金不足（需 ' + money(margin + fee) + '）' };
    this.cash -= margin + fee;
    v.idx.push({ exp: q.exp, lots: lots, dir: dir > 0 ? 1 : -1, entry: q.price, margin: margin, fee: fee, id: 'IDXF-' + (v.seq++) });
    this.pushLog((dir > 0 ? '买入' : '卖出') + ' 泰拉指数期货 ' + lots + ' 手 @' + q.price + '，占保证金 ' + money(margin));
    return { ok: true, msg: '指数期货成交 ' + lots + ' 手 @' + q.price };
  };

  P.v15IdxClose = function (id) {
    var v = this.v15init();
    var i = -1;
    for (var k = 0; k < v.idx.length; k++) if (v.idx[k].id === id) { i = k; break; }
    if (i < 0) return { ok: false, msg: '没有这笔指数仓' };
    var p = v.idx[i];
    var q = this.v15IdxQuote();
    var pnl = (q.price - p.entry) * p.dir * IDX_MULT * p.lots;
    this.cash += p.margin + pnl;
    this.pushLog('平指数期货 ' + p.lots + ' 手，盈亏 ' + money(pnl));
    v.idx.splice(i, 1);
    return { ok: true, msg: '指数期货已平仓' };
  };

  P.v15IdxSettle = function () {
    var v = this.v15init(), self = this, keep = [];
    v.idx.forEach(function (p) {
      if (p.exp > self.turn) { keep.push(p); return; }
      var spot = self.indexValue ? self.indexValue() : 1000;
      var pnl = (spot - p.entry) * p.dir * IDX_MULT * p.lots;
      self.cash += p.margin + pnl;
      self.pushLog('指数期货到期结算，盈亏 ' + money(pnl));
    });
    v.idx = keep;
  };

  P.v15IdxValue = function () {
    var v = this.v15init(), self = this, sum = 0;
    var q = this.v15IdxQuote();
    v.idx.forEach(function (p) {
      sum += p.margin + (q.price - p.entry) * p.dir * IDX_MULT * p.lots;
    });
    return sum;
  };

  /* ═══════════ 5. 回购 / 短端利率 ═══════════ */

  P.v15RepoMax = function () {
    var eq = this.equity ? this.equity() : 0;
    var used = 0;
    (this.positions || []).forEach(function (p) { used += p.margin || 0; });
    return Math.max(0, eq * 0.8 - used - this.v15init().repo.amt);
  };

  P.v15RepoBorrow = function (amt) {
    var v = this.v15init();
    amt = Math.floor(amt || 0);
    if (amt <= 0) return { ok: false, msg: '金额无效' };
    var max = this.v15RepoMax();
    if (amt > max) return { ok: false, msg: '可借额度不足（上限 ' + money(max) + '）' };
    var rate = this.v15RepoRate();
    v.repo.amt += amt;
    v.repo.rate = rate;
    this.cash += amt;
    this.pushLog('隔夜回购借入 ' + money(amt) + ' @' + r2(rate, 2) + '%');
    return { ok: true, msg: '已借入 ' + money(amt) };
  };

  P.v15RepoRepay = function (amt) {
    var v = this.v15init();
    if (v.repo.amt <= 0) return { ok: false, msg: '没有未偿还的回购' };
    amt = amt ? Math.min(Math.floor(amt), v.repo.amt) : v.repo.amt;
    if (this.cash < amt) return { ok: false, msg: '现金不足以偿还' };
    this.cash -= amt;
    v.repo.amt -= amt;
    this.pushLog('偿还回购 ' + money(amt) + '，剩余 ' + money(v.repo.amt));
    return { ok: true, msg: '已偿还 ' + money(amt) };
  };

  P.v15RepoStep = function () {
    var v = this.v15init();
    if (v.repo.amt <= 0) return;
    var rate = this.v15RepoRate();
    v.repo.rate = rate;
    var interest = v.repo.amt * rate / 100 / 360;
    this.cash -= interest;
    v.repo.days++;
    if (v.repo.days % 5 === 0) this.pushLog('回购利息累计 ' + money(interest * 5) + '（' + r2(rate, 2) + '%）');
  };

  /* ═══════════ 6. 公司行动：分红 / 拆股 / 增发 ═══════════ */

  P.v15PushNews = function (o) {
    var id = 'NW-CA-' + String(this.turn).padStart(2, '0') + '-' + (this._v15.seq++);
    var n = {
      id: id, code: o.code, codeName: o.codeName || '',
      src: o.src || 'AA', cat: '公司', dir: o.dir || 0, mag: o.mag || 0,
      cred: 0.95, pTrue: 1, truthy: true, turn: this.turn, onset: this.turn,
      resolved: true, status: o.status || '已发生', hidden: false, publicizedTurn: this.turn,
      checks: [], verify: null, headline: o.headline, body: o.body,
      tags: ['#标的:' + o.code, '#公司行动'], tpl: '公司', voice: 'AA', v15: 1
    };
    this.news.unshift(n);
    return n;
  };

  P.v15CA = function () {
    var v = this.v15init(), self = this;
    if (!this.stk || !this.complex) return;
    Object.keys(v.ca).forEach(function (code) {
      var s = self.stk[code];
      if (!s) return;
      var rec = v.ca[code];
      if (rec.next > self.turn) return;
      var roll = self.rand ? self.rand() : Math.random();
      var type = roll < 0.62 ? 'div' : (roll < 0.84 ? 'split' : 'rights');
      var px0 = s.price;
      var holders = (self.positions || []).filter(function (p) { return p.kind === 'stock' && p.code === code; });

      if (type === 'div') {
        var ratio = 0.008 + (self.rand ? self.rand() : Math.random()) * 0.014;
        var dps = r2(px0 * ratio, 2);
        s.price = Math.max(1, r2(px0 - dps, 2));
        var cash = 0;
        holders.forEach(function (p) {
          var sh = p.lots * 100 * (p.dir > 0 ? 1 : -1);
          var d = sh * dps;
          cash += d;
          if (d > 0) self.cash += d; else self.cash += d;
        });
        self.pushLog(s.name + ' 除息 ' + dps + ' 元/股，' + (cash >= 0 ? '收到 ' : '付出 ') + money(Math.abs(cash)));
        self.v15PushNews({
          code: code, codeName: s.name, dir: 1, mag: -ratio,
          headline: '【公司行动】' + s.name + ' 派息 ' + dps + ' 元/股，除息日股价下调',
          body: s.name + ' 今日除息，每股派 ' + dps + ' 元（股息率约 ' + pct(ratio, 2) + '）。持有者按股数收现金，股价同步下调同等金额，总资产不因分红本身改变。'
        });
      } else if (type === 'split') {
        var k = roll < 0.74 ? 2 : 3;
        s.price = Math.max(0.5, r2(px0 / k, 2));
        if (s.eps) s.eps = r2(s.eps / k, 2);
        if (s.bvps) s.bvps = r2(s.bvps / k, 2);
        holders.forEach(function (p) {
          p.lots = p.lots * k;
          p.entry = p.entry / k;
          if (p.margin) p.margin = p.margin;
        });
        self.pushLog(s.name + ' 拆股 1:' + k + '，持仓手数同步放大');
        self.v15PushNews({
          code: code, codeName: s.name, dir: 0, mag: 0,
          headline: '【公司行动】' + s.name + ' 实施 1:' + k + ' 拆股，股价按比例摊薄',
          body: '股本按 1:' + k + ' 拆分，股价从 ' + px0 + ' 调整为 ' + s.price + '。持仓手数与成本价同比例调整，持仓市值不变。'
        });
      } else {
        var ratio2 = 0.3, disc = 0.72;
        var price2 = r2((px0 * 1 + ratio2 * disc * px0) / (1 + ratio2), 2);
        s.price = Math.max(1, price2);
        var bought = 0, cost = 0;
        holders.forEach(function (p) {
          if (p.dir <= 0) return;
          var newLots = Math.floor(p.lots * ratio2);
          if (newLots <= 0) return;
          var price = r2(price2 * disc, 2);
          var need = newLots * 100 * price;
          if (self.cash >= need) {
            self.cash -= need;
            p.lots += newLots;
            p.entry = (p.entry * (p.lots - newLots) + price * newLots) / p.lots;
            bought += newLots; cost += need;
          }
        });
        self.pushLog(s.name + ' 增发配股 10配' + (ratio2 * 10) + '，按 ' + r2(disc * 100) + '% 折价' + (bought ? '，已配 ' + bought + ' 手' : ''));
        self.v15PushNews({
          code: code, codeName: s.name, dir: -1, mag: -0.01,
          headline: '【公司行动】' + s.name + ' 增发 10 配 ' + (ratio2 * 10) + '，按 ' + r2(disc * 100) + '% 折价配售',
          body: '公司按每 10 股配 ' + (ratio2 * 10) + ' 股的比例增发，配售价为市价的 ' + r2(disc * 100) + '%。老股东按持股比例获得配股权，除权价调整为 ' + price2 + '。'
        });
      }
      rec.last = type;
      rec.next = self.turn + 8 + Math.floor((self.rand ? self.rand() : Math.random()) * 8);
    });
  };

  /* ═══════════ 7. ETF 申赎套利 ═══════════ */

  var ETF_W = { 'TSE.GLD': 0.4, 'TPE.PRS': 0.3, 'TPE.IRN': 0.3 };

  P.v15EtfNav = function () {
    var v = this.v15init(), self = this, sum = 0, wsum = 0;
    Object.keys(ETF_W).forEach(function (c) {
      var m = self.cm[c];
      if (!m) return;
      sum += ETF_W[c] * (m.spot / (v.etfBase[c] || m.spot));
      wsum += ETF_W[c];
    });
    return r2(1000 * (sum / Math.max(0.01, wsum)), 2);
  };

  P.v15EtfQuote = function () {
    var v = this.v15init();
    var nav = this.v15EtfNav();
    var price = r2(nav * (1 + v.etf.prem), 2);
    return { nav: nav, price: price, prem: v.etf.prem, units: v.etf.units, avg: v.etf.avg };
  };

  P.v15EtfStep = function () {
    var v = this.v15init();
    var noise = (this.rand ? this.rand() : Math.random()) - 0.5;
    var shock = (this.rand ? this.rand() : Math.random()) < 0.06 ? (noise > 0 ? 0.011 : -0.011) : 0;
    v.etf.prem = clamp(v.etf.prem * 0.90 + noise * 0.016 + shock + (v.etf.units ? 0.0003 : 0), -0.03, 0.03);
    v.etf.premHist.push(v.etf.prem);
    if (v.etf.premHist.length > 40) v.etf.premHist.shift();
  };

  P.v15EtfCreate = function (amount) {
    var v = this.v15init();
    amount = Math.floor(amount || 0);
    if (!this.complex) return { ok: false, msg: 'ETF 申赎仅在复杂模式开放' };
    if (amount < 1000) return { ok: false, msg: '最少 1,000' };
    var fee = amount * ETF_FEE;
    if (this.cash < amount + fee) return { ok: false, msg: '资金不足' };
    var nav = this.v15EtfNav();
    var units = r2((amount / nav) * (1 - ETF_FEE), 4);
    this.cash -= amount + fee;
    v.etf.units += units;
    v.etf.avg = (v.etf.avg * (v.etf.units - units) + nav * units) / Math.max(1e-9, v.etf.units);
    this.pushLog('申购 ETF ' + money(amount) + '，确认 ' + units + ' 份（净值 ' + nav + '）');
    return { ok: true, msg: '申购 ' + units + ' 份' };
  };

  P.v15EtfRedeem = function (units) {
    var v = this.v15init();
    if (!this.complex) return { ok: false, msg: 'ETF 申赎仅在复杂模式开放' };
    units = units ? Math.min(units, v.etf.units) : v.etf.units;
    if (units <= 0) return { ok: false, msg: '没有可赎回份额' };
    var nav = this.v15EtfNav();
    var cash = units * nav * (1 - ETF_FEE);
    this.cash += cash;
    v.etf.units -= units;
    if (v.etf.units < 1e-9) { v.etf.units = 0; v.etf.avg = 0; }
    this.pushLog('赎回 ETF ' + r2(units, 2) + ' 份，到账 ' + money(cash));
    return { ok: true, msg: '赎回 ' + money(cash) };
  };

  P.v15EtfTrade = function (dir, amount) {
    var v = this.v15init(), q = this.v15EtfQuote();
    amount = Math.floor(amount || 0);
    if (amount <= 0) return { ok: false, msg: '金额无效' };
    var fee = amount * ETF_TRADE_FEE;
    if (dir > 0) {
      if (this.cash < amount + fee) return { ok: false, msg: '资金不足' };
      var units = r2(amount / q.price, 4);
      this.cash -= amount + fee;
      v.etf.avg = (v.etf.avg * v.etf.units + q.price * units) / Math.max(1e-9, v.etf.units + units);
      v.etf.units += units;
      this.pushLog('买入 ETF ' + units + ' 份 @' + q.price);
    } else {
      if (v.etf.units * q.price < amount) return { ok: false, msg: '份额不足' };
      var u2 = r2(amount / q.price, 4);
      this.cash += amount - fee;
      v.etf.units -= u2;
      if (v.etf.units < 1e-9) { v.etf.units = 0; v.etf.avg = 0; }
      this.pushLog('卖出 ETF ' + u2 + ' 份 @' + q.price);
    }
    return { ok: true, msg: 'ETF 成交' };
  };

  P.v15EtfValue = function () {
    var v = this.v15init();
    return v.etf.units * this.v15EtfQuote().price;
  };

  /* ═══════════ 8. 财报电话会 ═══════════ */

  P.v15Calls = function () {
    var v = this.v15init();
    if (!this.complex || !this.stk) return;
    if (this.turn % 10 !== 0) return;
    var self = this;
    Object.keys(this.stk).forEach(function (code) {
      var s = self.stk[code];
      var gap = (self.rand ? self.rand() : Math.random());
      var tone = gap < 0.35 ? '乐观' : (gap < 0.7 ? '谨慎' : '回避');
      var delta = tone === '乐观' ? 0.06 + gap * 0.08 : (tone === '谨慎' ? 0.01 : -0.05 - gap * 0.05);
      var guide = r2((s.eps || 10) * (1 + delta), 2);
      var call = {
        turn: self.turn, code: code, name: s.name, eps: s.eps, guide: guide,
        tone: tone, gap: delta, accurate: null
      };
      // 与上一季的核对
      var prev = null;
      for (var i = v.calls.length - 1; i >= 0; i--) {
        if (v.calls[i].code === code && v.calls[i].accurate == null) { prev = v.calls[i]; break; }
      }
      if (prev) {
        var err = (s.eps - prev.guide) / Math.max(0.01, Math.abs(prev.guide));
        prev.actual = s.eps;
        prev.error = err;
        prev.accurate = Math.abs(err) < 0.10;
        if (!prev.accurate) {
          s.price = r2(s.price * (1 - clamp(Math.abs(err) * 0.12, 0, 0.04)), 2);
          self.v15PushNews({
            code: code, codeName: s.name, dir: -1, mag: -0.02,
            headline: '【口径核对】' + s.name + ' 上季指引偏离 ' + pct(Math.abs(err), 1) + '，市场投出不信任票',
            body: '上季电话会上管理层给出的每股收益指引为 ' + prev.guide + '，实际录得 ' + s.eps + '，偏差 ' + pct(err, 1) + '（' + (err > 0 ? '超预期' : '不及预期') + '）。卖方已将「管理层口径可信度」下调。'
          });
        }
      }
      v.calls.push(call);
      if (v.calls.length > 40) v.calls.shift();
      self.pushLog(s.name + ' 电话会：' + tone + '口径，指引 EPS ' + guide);
      self.v15PushNews({
        code: code, codeName: s.name, dir: tone === '乐观' ? 1 : (tone === '回避' ? -1 : 0), mag: delta * 0.3,
        headline: '【电话会】' + s.name + '：管理层持' + tone + '口径，指引下季 EPS ' + guide,
        body: s.name + ' 召开季度电话会。管理层对下季每股收益的指引为 ' + guide + '（上季实际 ' + s.eps + '），整体口吻偏' + tone +
          '。问答环节中，分析师关注毛利率与在手订单，管理层对具体数字的回答' + (tone === '回避' ? '明显回避' : '给出了区间') + '。'
      });
    });
  };

  /* ═══════════ 9. 每日推进 & 资产口径 ═══════════ */

  P.v15Step = function () {
    var v = this.v15init();
    this.v15RepoStep();
    this.v15CA();
    this.v15OptSettle();
    this.v15IdxSettle();
    this.v15EtfStep();
    this.v15Calls();
    // 市场情绪影响隐含波动率
    var mood = (this.mood != null) ? this.mood : 50;
    UNDS.forEach(function (u) { v.vol[u] = clamp(1 + (mood - 50) / 220, 0.6, 1.8); });
  };

  var _adv = P.advance;
  P.advance = function (token) {
    var r = _adv.apply(this, arguments);
    if (r && r.ok && !r.dup) {
      try { this.v15init(); this.v15Step(); } catch (e) { console.warn('[v15 step]', e); }
    }
    return r;
  };

  var _eq = P.equity;
  P.equity = function () {
    var base = _eq.apply(this, arguments);
    if (!this._v15) return base;
    try {
      return base + this.v15OptValue() + this.v15IdxValue() + this.v15EtfValue() - this._v15.repo.amt;
    } catch (e) { return base; }
  };

  /* 存档 */
  var _ser = P.serialize, _from = BE.fromJSON;
  if (_ser) {
    P.serialize = function () {
      var raw = _ser.apply(this, arguments);
      var v = this._v15;
      if (!v) return raw;
      try {
        var o = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
        o.v15 = {
          opt: v.opt, idx: v.idx, repo: v.repo, etf: v.etf,
          calls: v.calls.slice(-12), ca: v.ca, idx0: v.idx0, etfBase: v.etfBase, seq: v.seq
        };
        return typeof raw === 'string' ? JSON.stringify(o) : o;
      } catch (e) { return raw; }
    };
  }
  if (_from) {
    BE.fromJSON = function (arg) {
      var e = _from.apply(this, arguments);
      try {
        var o = arg;
        if (typeof o === 'string') o = JSON.parse(o);
        if (e && o && o.v15 && e.v15init) {
          var v = e.v15init(), s = o.v15;
          if (s.opt) v.opt = s.opt;
          if (s.idx) v.idx = s.idx;
          if (s.repo) v.repo = s.repo;
          if (s.etf) v.etf = s.etf;
          if (s.calls) v.calls = s.calls;
          if (s.ca) v.ca = s.ca;
          if (s.etfBase) v.etfBase = s.etfBase;
          if (s.seq) v.seq = s.seq;
        }
      } catch (err) { /* 旧存档没有 v15 字段 */ }
      return e;
    };
  }

  /* ═══════════ 10. UI ═══════════ */

  root.BAKER_V15 = {
    UNDS: UNDS, EXP_STEPS: EXP_STEPS, OPT_MULT: OPT_MULT, IDX_MULT: IDX_MULT
  };

  if (typeof document === 'undefined') return;

  var cur = null;                        // 'dv' | 'etf' | null
  var bound = false;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function tabsHTML() {
    return '<div class="mktabs">'
      + '<button data-v15-mkt="fut">期货 · 商品</button>'
      + '<button data-v15-mkt="stk">股票 · 公司</button>'
      + '<button data-v15-mkt="arb">跨期套利</button>'
      + '<button data-v15-mkt="fund">基金 · 代币</button>'
      + '<button data-v15-mkt="etf" class="' + (cur === 'etf' ? 'on' : '') + '">ETF · 申赎</button>'
      + '<button data-v15-mkt="dv" class="' + (cur === 'dv' ? 'on' : '') + '">期权 · 指数</button>'
      + '<button data-v15-mkt="ops">经营 · 产线</button>'
      + '</div>';
  }

  function dvView(E) {
    var rows = E.v15OptChain(UNDS[0]);
    var idxq = E.v15IdxQuote();
    var v = E.v15init();
    var rate = E.v15RepoRate();

    var trs = rows.map(function (r) {
      return '<tr class="v15-tr">'
        + '<td class="mono">D' + String(r.exp).padStart(2, '0') + '</td>'
        + '<td class="mono">' + r.K + '</td>'
        + '<td class="mono">' + r2(r.call, 2) + '<button class="v15-b buy" data-v15="oc" data-u="' + r.und + '" data-e="' + r.exp + '" data-k="' + r.K + '" data-t="C">买</button></td>'
        + '<td class="mono">' + r2(r.put, 2) + '<button class="v15-b buy" data-v15="oc" data-u="' + r.und + '" data-e="' + r.exp + '" data-k="' + r.K + '" data-t="P">买</button></td>'
        + '<td class="mono dim">' + (r.iv * 100).toFixed(1) + '%</td>'
        + '<td><button class="v15-b sell" data-v15="ow" data-u="' + r.und + '" data-e="' + r.exp + '" data-k="' + r.K + '" data-t="C">卖C</button>'
        + '<button class="v15-b sell" data-v15="ow" data-u="' + r.und + '" data-e="' + r.exp + '" data-k="' + r.K + '" data-t="P">卖P</button></td>'
        + '</tr>';
    }).join('');

    var optRows = (v.opt || []).map(function (p) {
      var q = E.v15OptQuote(p.und, p.exp, p.K, p.type);
      var up = p.side === 'long' ? (q.mid - p.entry) * p.mult * p.lots : (p.entry - q.mid) * p.mult * p.lots;
      return '<tr><td class="mono">' + p.id + '</td><td>' + p.und + ' ' + p.type + p.K + '</td>'
        + '<td>' + (p.side === 'long' ? '买方' : '卖方') + '</td><td class="mono">' + p.lots + ' 手</td>'
        + '<td class="mono">' + r2(q.mid, 2) + '</td>'
        + '<td class="mono ' + (up >= 0 ? 'up' : 'down') + '">' + money(up) + '</td>'
        + '<td><button class="v15-b" data-v15="ocx" data-id="' + p.id + '">平仓</button></td></tr>';
    }).join('') || '<tr><td colspan="7" class="dim">没有期权持仓</td></tr>';

    var idxRows = (v.idx || []).map(function (p) {
      var up = (idxq.price - p.entry) * p.dir * IDX_MULT * p.lots;
      return '<tr><td class="mono">' + p.id + '</td><td>' + (p.dir > 0 ? '多' : '空') + '</td>'
        + '<td class="mono">' + p.lots + ' 手</td><td class="mono">' + p.entry + '</td>'
        + '<td class="mono">' + idxq.price + '</td>'
        + '<td class="mono ' + (up >= 0 ? 'up' : 'down') + '">' + money(up) + '</td>'
        + '<td><button class="v15-b" data-v15="icx" data-id="' + p.id + '">平仓</button></td></tr>';
    }).join('') || '<tr><td colspan="7" class="dim">没有指数持仓</td></tr>';

    var calls = (v.calls || []).slice(-6).reverse().map(function (c) {
      var tag = c.accurate == null ? '<span class="dim">待核</span>'
        : (c.accurate ? '<span class="up">口径可信</span>' : '<span class="down">偏离 ' + pct(Math.abs(c.error || 0), 1) + '</span>');
      return '<tr><td class="mono">D' + String(c.turn).padStart(2, '0') + '</td><td>' + esc(c.name) + '</td>'
        + '<td>' + c.tone + '</td><td class="mono">' + c.guide + '</td><td>' + tag + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="dim">还没有电话会</td></tr>';

    return tabsHTML()
      + '<div class="v15-wrap" id="v15-mkt" data-view="dv">'
      + '<div class="card"><div class="cardhead">期权链 · ' + UNDS[0] + ' <span class="dim">欧式 · 现货结算 · 乘数 ' + OPT_MULT + '</span></div>'
      + '<div class="v15-tip">权利金 = Black-76（远期价 + 微笑 + 期限结构）。买方付权利金、卖方收权利金并占保证金。到期按现货与行权价的差额现金结算。</div>'
      + '<table class="tbl v15-tbl"><thead><tr><th>到期</th><th>行权价</th><th>看涨</th><th>看跌</th><th>IV</th><th>卖出开仓</th></tr></thead><tbody>' + trs + '</tbody></table>'
      + '<div class="sechead">我的期权</div>'
      + '<table class="v15-tbl"><thead><tr><th>编号</th><th>合约</th><th>方向</th><th>手数</th><th>现价</th><th>盈亏</th><th></th></tr></thead><tbody>' + optRows + '</tbody></table>'
      + '</div>'
      + '<div class="card"><div class="cardhead">泰拉指数期货 <span class="dim">乘数 ' + IDX_MULT + ' · 保证金 ' + (IDX_MARGIN * 100) + '%</span></div>'
      + '<div class="kv"><span>指数</span><b class="mono">' + r2(idxq.index, 1) + '</b></div>'
      + '<div class="kv"><span>期货价</span><b class="mono">' + idxq.price + '</b></div>'
      + '<div class="kv"><span>基差</span><b class="mono">' + r2(idxq.basis, 2) + '（年化 ' + r2(idxq.basis / idxq.index * 360 / Math.max(1, idxq.exp - E.turn) * 100, 2) + '%，剩 ' + Math.max(0, idxq.exp - E.turn) + ' 回合）</b></div>'
      + '<div class="kv"><span>每手保证金</span><b class="mono">' + money(idxq.margin) + '</b></div>'
      + '<div class="v15-row"><button class="v15-b buy" data-v15="idx" data-d="1">做多 1 手</button>'
      + '<button class="v15-b sell" data-v15="idx" data-d="-1">做空 1 手</button>'
      + '<span class="dim">组合 beta 对冲用</span></div>'
      + '<div class="sechead">我的指数仓</div>'
      + '<table class="v15-tbl"><thead><tr><th>编号</th><th>方向</th><th>手数</th><th>开仓价</th><th>现价</th><th>盈亏</th><th></th></tr></thead><tbody>' + idxRows + '</tbody></table>'
      + '</div>'
      + '<div class="card"><div class="cardhead">资金面 · 隔夜回购 <span class="dim">政策利率 + ' + REPO_BASE + '%</span></div>'
      + '<div class="kv"><span>隔夜利率</span><b class="mono">' + r2(rate, 2) + '%</b></div>'
      + '<div class="kv"><span>已借入</span><b class="mono">' + money(v.repo.amt) + '</b></div>'
      + '<div class="kv"><span>可借额度</span><b class="mono">' + money(E.v15RepoMax()) + '</b></div>'
      + '<div class="kv"><span>每日利息</span><b class="mono">' + money(v.repo.amt * rate / 100 / 360) + '</b></div>'
      + '<div class="v15-row"><button class="v15-b" data-v15="rb" data-a="50000">借 5 万</button>'
      + '<button class="v15-b" data-v15="rb" data-a="100000">借 10 万</button>'
      + '<button class="v15-b" data-v15="rp">全部偿还</button></div>'
      + '<div class="v15-tip">回购是短端资金面：利率随政策利率与流动性波动，借来的钱直接进现金，但每天计息，且净资产里会扣掉这笔负债。</div>'
      + '</div>'
      + '<div class="card"><div class="cardhead">季度电话会 · 口径核对</div>'
      + '<table class="v15-tbl"><thead><tr><th>回合</th><th>公司</th><th>口吻</th><th>指引 EPS</th><th>核对</th></tr></thead><tbody>' + calls + '</tbody></table>'
      + '<div class="v15-tip">每 10 回合开一次。指引与实际偏差超过 10% 会被市场记账，并在下一季生成「口径核对」新闻。</div>'
      + '</div>'
      + '</div>';
  }

  function etfView(E) {
    var q = E.v15EtfQuote();
    var v = E.v15init();
    var hist = v.etf.premHist.slice(-30);
    var bars = hist.map(function (p) {
      var h = Math.min(1, Math.abs(p) / 0.02);
      return '<i style="height:' + Math.max(3, h * 40) + 'px;background:' + (p >= 0 ? 'var(--up)' : 'var(--down)') + '"></i>';
    }).join('');
    var pnl = v.etf.units ? (q.price - v.etf.avg) * v.etf.units : 0;
    return tabsHTML()
      + '<div class="v15-wrap" id="v15-mkt" data-view="etf">'
      + '<div class="card"><div class="cardhead">终末地商品 ETF <span class="dim">篮子：赤金 40% · 折光棱晶 30% · 铸铁 30%</span></div>'
      + '<div class="v15-grid3">'
      + '<div class="v15-num"><span>单位净值 NAV</span><b>' + q.nav.toFixed(2) + '</b></div>'
      + '<div class="v15-num"><span>场内价格</span><b>' + q.price.toFixed(2) + '</b></div>'
      + '<div class="v15-num"><span>折溢价</span><b class="' + (q.prem >= 0 ? 'up' : 'down') + '">' + pct(q.prem, 3) + '</b></div>'
      + '</div>'
      + '<div class="v15-spark">' + bars + '</div>'
      + '<div class="v15-tip">溢价 =（场内价 − 净值）/ 净值。溢价高就「买入篮子 → 申购份额 → 场内卖出」，折价则反过来。申赎费 ' + (ETF_FEE * 100).toFixed(2) + '%，场内成交费 ' + (ETF_TRADE_FEE * 100).toFixed(2) + '%。</div>'
      + '<div class="v15-row">'
      + '<button class="v15-b" data-v15="ec" data-a="20000">申购 2 万</button>'
      + '<button class="v15-b" data-v15="ec" data-a="50000">申购 5 万</button>'
      + '<button class="v15-b" data-v15="er">全部赎回</button>'
      + '</div>'
      + '<div class="v15-row">'
      + '<button class="v15-b buy" data-v15="et" data-d="1" data-a="20000">场内买 2 万</button>'
      + '<button class="v15-b sell" data-v15="et" data-d="-1" data-a="20000">场内卖 2 万</button>'
      + '</div>'
      + '</div>'
      + '<div class="card"><div class="cardhead">我的 ETF 持仓</div>'
      + '<div class="kv"><span>份额</span><b class="mono">' + q.units.toFixed(2) + '</b></div>'
      + '<div class="kv"><span>成本</span><b class="mono">' + (v.etf.avg || 0).toFixed(2) + '</b></div>'
      + '<div class="kv"><span>市值</span><b class="mono">' + money(q.units * q.price) + '</b></div>'
      + '<div class="kv"><span>浮动盈亏</span><b class="mono ' + (pnl >= 0 ? 'up' : 'down') + '">' + money(pnl) + '</b></div>'
      + '</div>'
      + '</div>';
  }

  function repaint(force) {
    var E = root.__baker;
    if (!E || !cur) return;
    var pane = $('#pane-market');
    if (!pane) return;
    var live = pane.querySelector('#v15-mkt');
    if (!force && live && live.getAttribute('data-view') === cur) return;
    pane.innerHTML = cur === 'etf' ? etfView(E) : dvView(E);
  }

  function bind() {
    if (bound) return;
    bound = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var mk = t.closest('[data-v15-mkt]');
      if (mk) {
        ev.preventDefault(); ev.stopPropagation();
        var k = mk.dataset.v15Mkt;
        if (k === 'etf' || k === 'dv') { cur = k; repaint(true); }
        else {
          cur = null;
          var btn = $('.mktabs [data-act="mkt"][data-m="' + k + '"]');
          if (btn) btn.click();
        }
        return;
      }
      var b = t.closest('[data-v15]');
      if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      var E = root.__baker, act = b.dataset.v15, r;
      try {
        if (act === 'oc') r = E.v15OptTrade(b.dataset.u, +b.dataset.e, +b.dataset.k, b.dataset.t, 1, 1);
        else if (act === 'ow') r = E.v15OptTrade(b.dataset.u, +b.dataset.e, +b.dataset.k, b.dataset.t, -1, 1);
        else if (act === 'ocx') r = E.v15OptClose(b.dataset.id);
        else if (act === 'idx') r = E.v15IdxTrade(+b.dataset.d, 1);
        else if (act === 'icx') r = E.v15IdxClose(b.dataset.id);
        else if (act === 'rb') r = E.v15RepoBorrow(+b.dataset.a);
        else if (act === 'rp') r = E.v15RepoRepay();
        else if (act === 'ec') r = E.v15EtfCreate(+b.dataset.a);
        else if (act === 'er') r = E.v15EtfRedeem();
        else if (act === 'et') r = E.v15EtfTrade(+b.dataset.d, +b.dataset.a);
      } catch (e) { r = { ok: false, msg: String(e && e.message || e) }; }
      if (r && r.msg && root.BAKER_TOAST) root.BAKER_TOAST(r.msg, r.ok ? '' : 'bad');
      if (root.__bakerRender) root.__bakerRender();
      setTimeout(function () { repaint(true); }, 0);
      setTimeout(function () { repaint(true); }, 120);
    }, true);

    // ui.js 重新渲染市场面板后，把两个按钮补回标签栏
    setInterval(function () {
      var bar = $('.mktabs');
      if (!bar) return;
      if (!bar.querySelector('[data-v15-mkt="etf"]')) {
        var ops = bar.querySelector('[data-m="ops"]');
        var html = '<button data-v15-mkt="etf">ETF · 申赎</button><button data-v15-mkt="dv">期权 · 指数</button>';
        if (ops) ops.insertAdjacentHTML('beforebegin', html);
        else bar.insertAdjacentHTML('beforeend', html);
      }
      if (cur) repaint();
    }, 300);
  }

  function boot() {
    var E = root.__baker;
    if (!E) return;
    try { E.v15init(); } catch (e) { console.warn('[v15 init]', e); }
    bind();
  }
  if (document.readyState !== 'loading') setTimeout(boot, 60);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
})();
