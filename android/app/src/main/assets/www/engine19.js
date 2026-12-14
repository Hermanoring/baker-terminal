/* BAKER TERMINAL · v19.0 城市经济（引擎侧，零依赖）
 * 8 城经济体：需求指数 / 拥堵 / 库存与仓储费 / 保险 / 港口事件 / 货损
 * 读取 v18.4 的 ops184（城市分配、品牌）与 ops18（账本），只做增量，不改八步公式与定价链。
 */
(function (root) {
  'use strict';
  var Engine = root.BakerEngine;
  if (!Engine) return;
  var P = Engine.prototype;
  if (P.ops19init) return;

  var D = root.BAKER_DATA19 || {};
  var CITIES = D.CITIES || [];
  var C = D.CONST || {};
  var EV = D.PORT_EVENTS || ['港口停航'];
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var round2 = function (v) { return Math.round(v * 100) / 100; };
  var cityOf = function (id) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].id === id) return CITIES[i];
    return CITIES[0];
  };

  function blank() {
    return { d: 1, cong: 0, stock: 0, ins: 0, down: 0, fee: 0, prem: 0, loss: 0, cons: 0, in: 0, ev: '' };
  }

  function enabled(e) {
    if (e.__v19) return true;
    var q = (root.location && root.location.search) || '';
    return /[?&]v=19(?:[.&]|$)/.test(q);
  }

  P.ops19init = function () {
    if (!enabled(this)) return null;
    var S = this.ops19;
    if (!S) S = this.ops19 = { c: {}, log: [], total: { store: 0, cong: 0, ins: 0, loss: 0, cons: 0, port: 0 } };
    if (!S.c) S.c = {};
    if (!S.log) S.log = [];
    if (!S.total) S.total = { store: 0, cong: 0, ins: 0, loss: 0, cons: 0, port: 0 };
    for (var i = 0; i < CITIES.length; i++) {
      var id = CITIES[i].id;
      var d = S.c[id];
      if (!d) { S.c[id] = blank(); continue; }
      var b = blank();
      for (var k in b) if (typeof d[k] !== 'number' && typeof b[k] === 'number') d[k] = b[k];
      if (typeof d.ins !== 'number') d.ins = 0;
    }
    return S;
  };

  /* ── 查询 ───────────────────────────────────────────────── */
  P.ops19world = function () {
    var S = this.ops19init();
    if (!S) return { rows: [], total: { store: 0, cong: 0, ins: 0, loss: 0, cons: 0, port: 0 }, brand: 0 };
    var F = this.ops184init ? this.ops184init() : { city: {}, brand: 50 };
    var brand = (F && F.brand) || 50;
    var rows = [];
    for (var i = 0; i < CITIES.length; i++) {
      var c = CITIES[i], d = S.c[c.id] || blank();
      var free = c.cap * C.storeFree;
      var prem = d.ins && d.stock > 0 ? round2(d.stock * 100 * C.insRate) : 0;
      rows.push({
        id: c.id, name: c.name, tag: c.tag, pop: c.pop, cap: c.cap, pxIdx: c.pxIdx, port: !!c.port, risk: c.risk,
        demand: round2(d.d), cong: round2(d.cong * 100), stock: Math.round(d.stock),
        free: Math.round(free), excess: Math.max(0, Math.round(d.stock - free)),
        ins: !!d.ins, down: d.down, prem: round2((d.prem || 0) * (d.ins ? 1 : 0)),
        lastFee: round2(d.fee), lastLoss: round2(d.loss), lastCons: round2(d.cons), lastIn: round2(d.in),
        brand: Math.round(brand)
      });
    }
    return { rows: rows, total: S.total, brand: Math.round(brand) };
  };

  P.ops19ToggleIns = function (cityId) {
    var S = this.ops19init();
    if (!S) return { ok: false, msg: '城市经济只在 v19 入口可用' };
    var c = cityOf(cityId);
    var d = S.c[c.id] || (S.c[c.id] = blank());
    d.ins = d.ins ? 0 : 1;
    this.pushLog((d.ins ? '投保：' : '退保：') + c.name + ' 货运险');
    return { ok: true, city: c.id, ins: !!d.ins };
  };

  P.ops19ForcePort = function (cityId, turns) {
    var S = this.ops19init();
    if (!S) return { ok: false, msg: '城市经济只在 v19 入口可用' };
    var c = cityOf(cityId);
    var d = S.c[c.id] || (S.c[c.id] = blank());
    d.down = Math.max(1, turns || 3);
    S.log.push({ tt: this.turn || 0, kind: 'port', text: c.name + ' 港口停航（强制）' });
    return { ok: true, city: c.id, down: d.down };
  };

  /* ── 日结后：城市经济结算 ───────────────────────────────── */
  P.ops19after = function (rep) {
    var S = this.ops19init();
    if (!S || !this.ops18) return null;
    var turn = this.turn || 0;
    var F = this.ops184init ? this.ops184init() : { city: {}, brand: 50 };
    var brand = (F && F.brand) || 50;
    var items = (rep && rep.items) || [];

    /* 本回合各城市进货量（按产线 sold 归集到城市） */
    var inflow = {};
    items.forEach(function (it) {
      if (!it || !it.id) return;
      var u = +it.sold || 0;
      if (u <= 0) return;
      var cid = (F.city && F.city[it.id]) || 'lm';
      inflow[cid] = (inflow[cid] || 0) + u;
    });

    var fees = 0, totalEv = 0, cashLoss = 0;
    var summary = [];
    for (var i = 0; i < CITIES.length; i++) {
      var c = CITIES[i];
      var d = S.c[c.id] || (S.c[c.id] = blank());
      var inU = inflow[c.id] || 0;
      var free = c.cap * C.storeFree;
      var dEff = d.d;

      /* 港口事件：概率触发，持续 2–4 回合 */
      if (c.port && d.down <= 0 && this.rand() < C.portChance) {
        d.down = C.portTurnsMin + Math.floor(this.rand() * (C.portTurnsMax - C.portTurnsMin + 1));
        var evName = EV[Math.floor(this.rand() * EV.length)];
        d.ev = evName;
        S.total.port++;
        S.log.push({ tt: turn, kind: 'port', text: evName + '（' + d.down + ' 回合）' });
        this.pushLog('港口事件：' + evName + '，' + c.name + ' 停航 ' + d.down + ' 回合');
      }
      if (d.down > 0) { dEff = d.d * C.portHit; d.down--; if (d.down === 0 && d.ev) { S.log.push({ tt: turn, kind: 'port', text: c.name + ' 恢复通航' }); d.ev = ''; } }

      /* 进货 → 库存（货值按进货后、消耗前计） → 需求消耗 */
      d.stock += inU;
      var cargo = d.stock;
      var cons = Math.min(d.stock, c.cap * dEff);
      d.stock -= cons;
      d.cons = cons;
      d.in = inU;

      /* 拥堵：未被需求吸收的进货挤占港区/线路 */
      d.cong = clamp((inU - cons) / Math.max(1, c.cap), 0, 1.5);
      var congFee = round2(inU * C.congestFee * d.cong);

      /* 仓储费：超出免费仓容的部分 */
      var excess = Math.max(0, d.stock - free);
      var storeFee = round2(excess * C.storeFee);

      /* 保险：按在库货值（单位 × 100）计费 */
      var prem = 0;
      if (d.ins && cargo > 0) prem = round2(cargo * 100 * C.insRate);
      d.prem = prem;

      /* 货损：基础风险 + 拥堵 + 停港；投保只自担 28% */
      var risk = c.risk + d.cong * C.congRisk + (d.down > 0 || d.ev ? C.seaRisk : 0);
      var loss = 0, covered = 0;
      if (d.stock > 0 && this.rand() < risk) {
        var lossU = Math.min(d.stock, Math.max(1, d.stock * 0.02));
        var gross = round2(lossU * 100);
        covered = d.ins ? round2(gross * C.insCover) : 0;
        loss = round2(gross - covered);
        cashLoss += loss;
        d.stock -= lossU;
        d.loss = loss;
        totalEv++;
        S.log.push({ tt: turn, kind: 'loss', text: c.name + ' 货损 ' + lossU + ' 单位，自担 ' + loss + (covered ? '（保险赔 ' + covered + '）' : '') });
        this.pushLog('货损：' + c.name + ' −' + loss + (covered ? '（保险赔付 ' + covered + '）' : ''));
      } else d.loss = 0;

      /* 需求指数漂移：品牌拉动、库存压制、拥堵与停港惩罚 */
      var drift = (brand - 50) * C.brandPull + (this.rand() - 0.5) * 2 * C.demandDrift;
      drift -= (d.stock / Math.max(1, c.cap)) * C.stockDrag;
      drift -= d.cong * 0.004;
      if (d.down > 0) drift -= 0.02;
      if (cons > c.cap * dEff * 0.92) drift += 0.012;
      d.d = clamp(d.d + drift, C.demandClampMin, C.demandClampMax);

      d.fee = round2(congFee + storeFee + prem);
      fees += d.fee;
      S.total.store += storeFee;
      S.total.cong += congFee;
      S.total.ins += prem;
      S.total.loss += loss;
      S.total.cons += cons;
      if (d.fee > 0) this.ops18row('*', '城市经济·' + c.name, 0, d.fee, 'city');
      if (loss > 0) this.ops18row('*', '货损·' + c.name, 0, loss, 'city');
      summary.push({ city: c.id, fee: d.fee, in: inU, cons: round2(cons), stock: Math.round(d.stock), d: round2(d.d), cong: round2(d.cong * 100) });
    }

    var charge = round2(fees + cashLoss);
    if (charge > 0) {
      this.cash -= charge;
      if (this.ops) { this.ops.cost = (this.ops.cost || 0) + charge; this.ops.profit = (this.ops.profit || 0) - charge; }
    }
    S.log.push({ tt: turn, kind: 'day', text: '城市经济：仓储+拥堵+保费 ' + round2(fees) + '；消耗 ' + Math.round(summary.reduce(function (a, b) { return a + b.cons; }, 0)) + '；港口事件 ' + (totalEv ? '有货损' : '无') });
    if (S.log.length > 140) S.log.splice(0, S.log.length - 140);
    this.ops19last = summary;
    return { fees: round2(fees), cities: summary, brand: Math.round(brand) };
  };

  /* ── 挂钩：跑在 v18.4 market 层之后 ─────────────────────── */
  var baseOpsAdvance19 = P.opsAdvance;
  if (typeof baseOpsAdvance19 === 'function') {
    P.opsAdvance = function () {
      var r = baseOpsAdvance19.apply(this, arguments);
      try { this.ops19after(r); } catch (e) { if (root.console) console.warn('ops19after', e && e.message); }
      return r;
    };
  }

  /* ── 存档 ───────────────────────────────────────────────── */
  var baseSer19 = P.serialize;
  P.serialize = function () {
    var s = baseSer19.call(this);
    try {
      var o = JSON.parse(s);
      o.__v = Math.max(o.__v || 0, 190);
      if (this.ops19) o.ops19 = this.ops19;
      return JSON.stringify(o);
    } catch (e) { return s; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
