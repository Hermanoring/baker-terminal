/* ===== BAKER TERMINAL · v19.6 商会引擎 =====
 * 场外远期（现金差额结算）/ 交付合同（现货交付结算）/ 声誉 / 让步账本
 * 全部只动 this.cash，不动 spot、premium、订单簿。
 */
(function (root) {
  'use strict';
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.i196init) return;

  var D = root.BakerData196;
  var rnd = function (E) { return E.rnd ? E.rnd() : Math.random(); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var money = function (n) { return Math.round(n * 100) / 100; };

  P.i196init = function () {
    if (this.i196) return this.i196;
    var dealers = {};
    for (var i = 0; i < D.TRADERS.length; i++) {
      var d = D.TRADERS[i];
      dealers[d.code] = { code: d.code, concessions: 0, deals: 0, breaches: 0, bump: 0 };
    }
    this.i196 = {
      turn: this.turn || 1,
      rep: 50,
      dealers: dealers,
      offers: [],
      forwards: [],
      contracts: [],
      book: [],
      log: [],
      seq: 1
    };
    this.i196Refresh();
    return this.i196;
  };

  P.i196Codes = function () {
    var out = [];
    if (this.cm) { for (var k in this.cm) { if (this.cm[k] && !this.cm[k].stk) out.push(k); } }
    if (this.stk) { for (var s in this.stk) { if (this.stk[s]) out.push(s); } }
    return out.slice(0, 14);
  };

  P.i196SpotOf = function (code) {
    if (this.cm && this.cm[code]) return this.cm[code].spot;
    if (this.stk && this.stk[code]) return this.stk[code].price;
    return 0;
  };

  P.i196NameOf = function (code) {
    if (this.cm && this.cm[code]) return this.cm[code].name || this.cm[code].cn || code;
    if (this.stk && this.stk[code]) return this.stk[code].name || code;
    return code;
  };

  /* 每回合生成 1~2 张场外报价 */
  P.i196Refresh = function () {
    var st = this.i196;
    if (!st) return;
    var codes = this.i196Codes();
    if (!codes.length) return;
    var want = 1 + (rnd(this) < 0.55 ? 1 : 0);
    st.offers = (st.offers || []).filter(function (o) { return o.expire > st.turn && o.rounds < D.MAX_ROUNDS; });
    for (var i = 0; i < want && st.offers.length < 4; i++) {
      var dl = D.TRADERS[Math.floor(rnd(this) * D.TRADERS.length)];
      var code = codes[Math.floor(rnd(this) * codes.length)];
      var spot = this.i196SpotOf(code);
      if (!spot) continue;
      var dir = rnd(this) < 0.5 ? 'sell' : 'buy';   // 对方卖给我 / 对方从我这里买
      var qty = Math.max(5, Math.round((20 + rnd(this) * 120) / 5) * 5);
      var bump = (st.dealers[dl.code] ? st.dealers[dl.code].bump : 0) || 0;
      var edge = (dl.tight - 1) + bump;
      var theirPrice = money(spot * (dir === 'sell' ? 1 + edge + 0.008 : 1 - edge - 0.008));
      st.offers.push({
        id: 'O' + (st.seq++),
        dealer: dl.code,
        dealerName: dl.name,
        patience: dl.patience,
        code: code,
        name: this.i196NameOf(code),
        dir: dir,
        qty: qty,
        their: theirPrice,
        last: theirPrice,
        spot0: spot,
        rounds: 0,
        expire: st.turn + 2,
        history: []
      });
    }
  };

  P.i196OfferById = function (id) {
    var st = this.i196;
    if (!st) return null;
    for (var i = 0; i < st.offers.length; i++) if (st.offers[i].id === id) return st.offers[i];
    return null;
  };

  /* 出价：dir==='sell' 时（对方卖给我）我希望更低；dir==='buy' 时我希望更高 */
  P.i196Bid = function (offerId, price) {
    var st = this.i196;
    var o = this.i196OfferById(offerId);
    if (!st || !o) return { ok: false, msg: '没有这张报价了。' };
    price = Number(price);
    if (!isFinite(price) || price <= 0) return { ok: false, msg: '出价不合法。' };
    o.rounds++;
    var gap = o.dir === 'sell' ? (o.their - price) / o.their : (price - o.their) / o.their;
    if (gap < -0.0005) {   // 比对方开的价还吃亏：立即成交
      return this.i196Deal(o, price, 'accept');
    }
    var repBonus = (st.rep - 50) / 500;             // 名声好，容易谈
    var conPenalty = (st.dealers[o.dealer] ? st.dealers[o.dealer].concessions : 0) * 0.05;
    var p = clamp(0.42 + gap * 55 + repBonus - conPenalty, 0.02, 0.95);
    var r = rnd(this);
    if (r < p) return this.i196Deal(o, price, 'accept');

    // 让步账本：压价就记一笔
    if (st.dealers[o.dealer]) {
      st.dealers[o.dealer].concessions++;
      if (st.dealers[o.dealer].concessions % D.CONCESSION_TRIGGER === 0) {
        st.dealers[o.dealer].bump = (st.dealers[o.dealer].bump || 0) + D.CONCESSION_STEP;
      }
    }
    o.history.push({ price: price, turn: st.turn });

    if (o.rounds >= Math.min(D.MAX_ROUNDS, o.patience)) {
      st.offers = st.offers.filter(function (x) { return x.id !== o.id; });
      st.log.push({ turn: st.turn, text: o.dealerName + ' ' + D.LINES.walk[Math.floor(rnd(this) * 3)] });
      return { ok: true, walk: true, msg: o.dealerName + '走了。' };
    }
    var mid = o.dir === 'sell'
      ? money(o.their - (o.their - price) * (0.35 + rnd(this) * 0.35))
      : money(o.their + (price - o.their) * (0.35 + rnd(this) * 0.35));
    o.their = mid;
    o.last = mid;
    return {
      ok: true, counter: true, price: mid,
      msg: o.dealerName + '：' + D.LINES.counter[Math.floor(rnd(this) * 3)] + '（现在 ' + mid + '）'
    };
  };

  P.i196Deal = function (o, price, kind) {
    var st = this.i196;
    st.forwards.push({
      id: 'F' + (st.seq++),
      dealer: o.dealer,
      dealerName: o.dealerName,
      code: o.code,
      name: o.name,
      dir: o.dir,          // sell = 对方卖出，我买；buy = 对方买入，我卖
      qty: o.qty,
      price: money(price),
      due: st.turn + D.FORWARD_DAYS,
      opened: st.turn
    });
    st.offers = st.offers.filter(function (x) { return x.id !== o.id; });
    if (st.dealers[o.dealer]) st.dealers[o.dealer].deals++;
    st.log.push({
      turn: st.turn,
      text: o.dealerName + ' ' + (o.dir === 'sell' ? '卖出' : '买入') + ' ' + o.name + ' ' + o.qty + ' 单位 @' + money(price)
    });
    return {
      ok: true, done: true, price: money(price),
      msg: o.dealerName + '：' + D.LINES.accept[Math.floor(rnd(this) * 3)] + '（@' + money(price) + '，' + D.FORWARD_DAYS + ' 回合后结算）'
    };
  };

  P.i196AcceptTheir = function (offerId) {
    var o = this.i196OfferById(offerId);
    if (!o) return { ok: false, msg: '没有这张报价了。' };
    return this.i196Deal(o, o.their, 'accept');
  };

  P.i196Drop = function (offerId) {
    var st = this.i196;
    if (!st) return { ok: false, msg: '无状态' };
    st.offers = st.offers.filter(function (x) { return x.id !== offerId; });
    return { ok: true, msg: '已搁置。' };
  };

  /* 合同：把未来的销路先锁住 */
  P.i196Contracts = function () {
    var st = this.i196;
    if (!st) return [];
    if (!st.pool || st.pool.turn !== st.turn) {
      var codes = this.i196Codes();
      var pool = [];
      var n = 1 + (rnd(this) < 0.5 ? 1 : 0);
      for (var i = 0; i < n && codes.length; i++) {
        var tpl = D.CON_TRADES[Math.floor(rnd(this) * D.CON_TRADES.length)];
        var code = codes[Math.floor(rnd(this) * codes.length)];
        var spot = this.i196SpotOf(code);
        if (!spot) continue;
        pool.push({
          id: 'C' + (st.seq++),
          tpl: tpl.label,
          code: code,
          name: this.i196NameOf(code),
          qty: Math.round((tpl.qty[0] + rnd(this) * (tpl.qty[1] - tpl.qty[0])) / 5) * 5,
          price: money(spot * tpl.mult),
          due: st.turn + 10,
          deposit: 0
        });
      }
      st.pool = { turn: st.turn, list: pool };
    }
    return st.pool.list;
  };

  P.i196Sign = function (poolId) {
    var st = this.i196;
    if (!st) return { ok: false, msg: '无状态' };
    var list = this.i196Contracts();
    var c = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === poolId) c = list[i];
    if (!c) return { ok: false, msg: '合同不在了。' };
    var dep = Math.round(c.qty * c.price * D.DEPOSIT_RATE * (1 - (st.rep - 50) / 400));
    dep = Math.max(1, dep);
    if (this.cash < dep) return { ok: false, msg: '定金不够（需要 ' + dep + '）' };
    this.cash -= dep;
    st.contracts.push({
      id: 'K' + (st.seq++),
      code: c.code, name: c.name, qty: c.qty, price: c.price,
      due: c.due, deposit: dep, signed: st.turn, tpl: c.tpl
    });
    st.pool.list = list.filter(function (x) { return x.id !== poolId; });
    st.log.push({ turn: st.turn, text: '签下「' + c.tpl + '」' + c.name + ' ' + c.qty + ' 单位 @' + c.price + '，定金 ' + dep });
    return { ok: true, msg: '合同已签，定金 ' + dep + ' 已扣。到期前须备货。' };
  };

  /* 结算：远期按差额，合同按交付 */
  P.i196Settle = function () {
    var st = this.i196;
    if (!st) return [];
    var out = [];
    var i, f, spot, pnl;
    var keepF = [];
    for (i = 0; i < st.forwards.length; i++) {
      f = st.forwards[i];
      if (st.turn < f.due) { keepF.push(f); continue; }
      spot = this.i196SpotOf(f.code);
      pnl = f.dir === 'sell' ? f.qty * (spot - f.price) : f.qty * (f.price - spot);
      this.cash += pnl;
      out.push('远期 ' + f.name + ' 到期：' + (pnl >= 0 ? '+' : '') + money(pnl));
      st.log.push({ turn: st.turn, text: '远期 ' + f.name + ' 结算 ' + money(pnl) });
      if (pnl >= 0) st.rep = clamp(st.rep + 1, D.REP_MIN, D.REP_MAX);
    }
    st.forwards = keepF;

    var keepK = [];
    for (i = 0; i < st.contracts.length; i++) {
      var k = st.contracts[i];
      if (st.turn < k.due) { keepK.push(k); continue; }
      spot = this.i196SpotOf(k.code);
      var cost = k.qty * spot;
      if (this.cash >= cost) {
        this.cash -= cost;
        var income = k.qty * k.price;
        this.cash += income + k.deposit;
        pnl = income - cost;
        st.rep = clamp(st.rep + 3, D.REP_MIN, D.REP_MAX);
        out.push('合同「' + k.tpl + '」交付完成：' + (pnl >= 0 ? '+' : '') + money(pnl) + '（含退定金 ' + k.deposit + '）');
        st.log.push({ turn: st.turn, text: '合同交付 ' + k.name + ' 净 ' + money(pnl) });
      } else {
        st.rep = clamp(st.rep - 8, D.REP_MIN, D.REP_MAX);
        if (st.dealers[k.dealer]) st.dealers[k.dealer].breaches++;
        out.push('合同「' + k.tpl + '」违约：定金 ' + k.deposit + ' 没收，声誉 −8');
        st.log.push({ turn: st.turn, text: '合同违约 ' + k.name });
      }
    }
    st.contracts = keepK;
    if (out.length) st.log = st.log.slice(-40);
    return out;
  };

  P.i196ForwardPnl = function () {
    var st = this.i196;
    if (!st) return 0;
    var s = 0;
    for (var i = 0; i < st.forwards.length; i++) {
      var f = st.forwards[i];
      var spot = this.i196SpotOf(f.code);
      s += f.dir === 'sell' ? f.qty * (spot - f.price) : f.qty * (f.price - spot);
    }
    return money(s);
  };

  P.i196Tick = function () {
    var st = this.i196;
    if (!st) return;
    st.turn = this.turn;
    this.i196Settle();
    this.i196Refresh();
    if (st.log.length > 40) st.log = st.log.slice(-40);
  };

  /* 存档：与 engine195 同一套路（以 JSON 字符串进出） */
  var _ser = P.serialize;
  if (_ser) {
    P.serialize = function () {
      var out = _ser.call(this), o;
      try {
        o = JSON.parse(out);
        o.i196 = JSON.parse(JSON.stringify(this.i196 || {}));
        return JSON.stringify(o);
      } catch (err) { return out; }
    };
  }
  var _json = BE.fromJSON;
  if (_json) {
    BE.fromJSON = function (s) {
      var e = _json.apply(this, arguments);
      try {
        var d = typeof s === 'string' ? JSON.parse(s) : s;
        if (e && d && d.i196 && d.i196.dealers) { e.i196 = d.i196; e.i196.turn = e.turn; }
      } catch (err) { }
      return e;
    };
  }
})(window);
