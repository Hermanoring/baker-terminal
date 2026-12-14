/* Baker Terminal v18.5 — 现货交易引擎（可交割实物仓）
 * 价格锚定原有期货现价，不另造假真相；库存/均价/已实现盈亏入存档。
 */
(function (root) {
  'use strict';
  var Engine = root.BakerEngine;
  if (!Engine) return;
  var P = Engine.prototype;
  var DATA = root.BAKER_DATA18S || { GOODS: [], CONST: {} };
  var G = DATA.GOODS || [];
  var K = DATA.CONST || {};
  var BY = {};
  G.forEach(function (s) { BY[s.code] = s; });

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  function r2(v) { return Math.round(v * 100) / 100; }

  P.spot18init = function () {
    if (this.spot18) return this.spot18;
    var inv = {};
    this.spot18 = { inv: {}, avg: {}, realized: 0, fees: 0, log: [], synth: {}, vol: {}, day: this.turn || 0 };
    return this.spot18;
  };

  P.spot18Price = function (code) {
    var s = BY[code]; if (!s) return 0;
    var F = this.spot18init();
    var base;
    if (s.link === code) {
      var c = (this.cm || {})[s.link];
      base = c && c.spot ? c.spot : s.base;
    } else {
      var lc = (this.cm || {})[s.link];
      base = (lc && lc.spot ? lc.spot : (s.base / s.ratio)) * s.ratio;
    }
    var syn = F.synth[code];
    if (!syn) syn = F.synth[code] = { d: 0 };
    return Math.max(0.01, base * (1 + num(syn.d)));
  };

  P.spot18Prev = function (code) {
    var F = this.spot18init();
    var syn = F.synth[code];
    return syn && syn.prev ? syn.prev : this.spot18Price(code);
  };

  P.spot18Value = function () {
    var F = this.spot18init(), self = this, v = 0;
    Object.keys(F.inv).forEach(function (c) { v += num(F.inv[c]) * self.spot18Price(c); });
    return v;
  };

  P.spot18Held = function (code) {
    var F = this.spot18init();
    return num(F.inv[code]);
  };

  P.spot18Avg = function (code) {
    var F = this.spot18init();
    return num(F.avg[code]);
  };

  P.spot18Used = function (code) {
    var F = this.spot18init();
    if (F.day !== this.turn) { F.day = this.turn; F.vol = {}; }
    return num(F.vol[code]);
  };

  P.spot18Px = function (code, qty, selling) {
    var s = BY[code]; if (!s) return 0;
    if (this.fx18BookPx) {
      var bp = this.fx18BookPx(code, !!selling, qty);
      if (bp) return bp;
    }
    var raw = this.spot18Price(code);
    var slip = num(K.SLIP_BASE) + (qty / Math.max(1, s.depth)) * num(K.SLIP_K);
    return selling ? raw * (1 - slip) : raw * (1 + slip);
  };

  P.spot18Buy = function (code, qty) {
    var s = BY[code];
    if (!s) return { ok: false, msg: '未挂牌的现货品' };
    qty = Math.floor(num(qty));
    if (!(qty >= 1)) return { ok: false, msg: '数量至少 1' };
    var F = this.spot18init();
    var cap = s.depth * num(K.TURN_CAP) || 4000;
    if (this.spot18Used(code) + qty > cap) return { ok: false, msg: '今日承接量不足（上限 ' + cap + ' ' + s.unit + '）' };
    var px = this.spot18Px(code, qty, false);
    var fee = qty * px * num(K.FEE);
    var cost = qty * px + fee;
    if (this.cash < cost) return { ok: false, msg: '现金不足：需 ' + Math.round(cost) + '，有 ' + Math.round(this.cash) };
    var oldQty = this.spot18Held(code), oldAvg = this.spot18Avg(code);
    this.cash -= cost;
    F.inv[code] = oldQty + qty;
    F.avg[code] = (oldQty * oldAvg + qty * px + fee) / F.inv[code];
    F.fees += fee;
    F.vol[code] = this.spot18Used(code) + qty;
    F.log.push({ turn: this.turn, text: '买入 ' + s.name + ' ' + qty + s.unit + ' @' + r2(px).toFixed(2) + '，佣金 ' + Math.round(fee) });
    if (F.log.length > 60) F.log.shift();
    if (this.fx18Consume) { try { this.fx18Consume(code, 'buy', qty); } catch (e) { } }
    return { ok: true, msg: '买入 ' + s.name + ' ' + qty + s.unit + '，成交 ' + Math.round(qty * px) + '，支出 ' + Math.round(cost) };
  };

  P.spot18Sell = function (code, qty) {
    var s = BY[code];
    if (!s) return { ok: false, msg: '未挂牌的现货品' };
    qty = Math.floor(num(qty));
    if (!(qty >= 1)) return { ok: false, msg: '数量至少 1' };
    var held = this.spot18Held(code);
    if (held < qty) return { ok: false, msg: '库存不足：只有 ' + held + s.unit };
    var F = this.spot18init();
    var cap = s.depth * num(K.TURN_CAP) || 4000;
    if (this.spot18Used(code) + qty > cap) return { ok: false, msg: '今日抛售量受限（上限 ' + cap + ' ' + s.unit + '）' };
    var px = this.spot18Px(code, qty, true);
    var gross = qty * px;
    var fee = gross * num(K.FEE);
    this.cash += gross - fee;
    F.realized += gross - fee - qty * this.spot18Avg(code);
    F.fees += fee;
    F.inv[code] = held - qty;
    if (F.inv[code] <= 0) { delete F.inv[code]; delete F.avg[code]; }
    F.vol[code] = this.spot18Used(code) + qty;
    F.log.push({ turn: this.turn, text: '卖出 ' + s.name + ' ' + qty + s.unit + ' @' + r2(px).toFixed(2) + '，收入 ' + Math.round(gross - fee) });
    if (F.log.length > 60) F.log.shift();
    if (this.fx18Consume) { try { this.fx18Consume(code, 'sell', qty); } catch (e) { } }
    return { ok: true, msg: '卖出 ' + s.name + ' ' + qty + s.unit + '，收入 ' + Math.round(gross - fee) };
  };

  P.spot18ToOps = function (code, qty) {
    var s = BY[code];
    if (!s) return { ok: false, msg: '未挂牌的现货品' };
    if (!this.ops || !this.ops.inv) return { ok: false, msg: '先建厂，才有产线仓可转' };
    qty = Math.floor(num(qty));
    if (!(qty >= 1)) return { ok: false, msg: '数量至少 1' };
    var held = this.spot18Held(code);
    if (held < qty) return { ok: false, msg: '库存不足：只有 ' + held + s.unit };
    var px = this.spot18Price(code);
    var fee = qty * px * num(K.TO_OPS_FEE);
    if (this.cash < fee) return { ok: false, msg: '手续费不足：需 ' + Math.round(fee) };
    var F = this.spot18init();
    this.cash -= fee;
    F.fees += fee;
    F.inv[code] = held - qty;
    if (F.inv[code] <= 0) { delete F.inv[code]; delete F.avg[code]; }
    this.ops.inv[code] = num(this.ops.inv[code]) + qty;
    F.log.push({ turn: this.turn, text: '转产线 ' + s.name + ' ' + qty + s.unit + '，手续费 ' + Math.round(fee) });
    if (F.log.length > 60) F.log.shift();
    return { ok: true, msg: '已转 ' + qty + s.unit + s.name + ' 到产线仓' };
  };

  P.spot18AfterTurn = function () {
    var F = this.spot18init(), self = this;
    /* 合成商品漂移：日内随机 + 均值回归；已有品类只跟原现价，不另漂移 */
    G.forEach(function (s) {
      if (s.link === s.code) return;
      var syn = F.synth[s.code] || (F.synth[s.code] = { d: 0, prev: 0 });
      syn.prev = self.spot18Price(s.code);
      var vol = num(s.vol);
      syn.d += (self.rand() - 0.5) * vol * 2;
      syn.d *= 0.965;
      if (Math.abs(syn.d) > vol * 4) syn.d = vol * 4 * (syn.d > 0 ? 1 : -1);
    });
    /* 仓储费按日计提 */
    var store = 0;
    Object.keys(F.inv).forEach(function (c) {
      var s = BY[c]; if (!s) return;
      store += self.spot18Held(c) * self.spot18Price(c) * num(s.storage);
    });
    if (store >= 1) {
      this.cash -= store;
      F.fees += store;
      F.log.push({ turn: this.turn, text: '现货仓储费 ' + Math.round(store) });
      if (F.log.length > 60) F.log.shift();
    }
  };

  /* ── 挂钩：权益、存档、日结 ───────────────────────────────── */
  var baseEquity = P.equity;
  P.equity = function () {
    var v = baseEquity.call(this);
    try { v += this.spot18Value(); } catch (e) { }
    return v;
  };

  var baseSer18s = P.serialize;
  P.serialize = function () {
    var s = baseSer18s.call(this);
    try {
      var o = JSON.parse(s);
      o.__v = Math.max(o.__v || 0, 185);
      if (this.spot18) o.spot18 = this.spot18;
      return JSON.stringify(o);
    } catch (e) { return s; }
  };

  var baseAdvance18s = P.advance;
  P.advance = function () {
    var r = baseAdvance18s.apply(this, arguments);
    try { this.spot18AfterTurn(); } catch (e) { if (root.console) console.warn('spot18AfterTurn', e && e.message); }
    return r;
  };
})(typeof window !== 'undefined' ? window : globalThis);
