/* ===== BAKER TERMINAL · v19.8 情报二级市场 =====
 * 你买到的情报可以转卖；假情报卖给对手，赚得快，被复核出来就退钱+掉信誉。
 * 主动伪造（forge）是高风险选项：成功给钱，失败直接生成一条把柄。
 */
(function (root) {
  'use strict';
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.i198init) return;

  var rnd = function (E) { return E.rnd ? E.rnd() : Math.random(); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  P.i198init = function () {
    if (this.i198) return this.i198;
    this.i198 = { rep: 60, sold: [], pending: [], forged: 0, busted: 0, seq: 1, turn: this.turn || 1 };
    return this.i198;
  };

  /* 可转卖的东西：卷宗里还没卖过的条目 */
  P.i198Stock = function () {
    var st = this.i198init();
    var dz = [];
    try { dz = (this.i19 && this.i19.dossier) || []; } catch (e) { }
    var used = {};
    st.sold.forEach(function (s) { used[s.dzId] = 1; });
    return dz.filter(function (d) { return d && d.id && !used[d.id]; });
  };

  /* 买方报价：真的更值钱，假的在卖出时看起来一样 */
  P.i198Quote = function (dzId) {
    var st = this.i198init();
    var d = null;
    var list = this.i198Stock();
    for (var i = 0; i < list.length; i++) if (list[i].id === dzId) d = list[i];
    if (!d) return { ok: false, msg: '这条不在手上。' };
    st.quotes = st.quotes || {};
    var cq = st.quotes[dzId];
    if (cq && cq.turn === st.turn && cq.rep === st.rep) {
      return { ok: true, price: cq.price, title: d.text || d.title || d.id, truth: !!d.truth };
    }
    var base = d.ask || d.cost || 1200;
    var spread = 0.55 + rnd(this) * 0.35;          // 55%–90% 面值
    var repBonus = (st.rep - 50) / 500;            // 名声好，能多卖
    var price = Math.max(200, Math.round(base * (spread + repBonus) / 10) * 10);
    st.quotes[dzId] = { turn: st.turn, rep: st.rep, price: price };
    return { ok: true, price: price, title: d.text || d.title || d.id, truth: !!d.truth };
  };

  P.i198Sell = function (dzId) {
    var st = this.i198init();
    var q = this.i198Quote(dzId);
    if (!q.ok) return q;
    this.cash += q.price;
    var rec = { dzId: dzId, title: q.title, price: q.price, truth: q.truth, turn: st.turn, id: 'S' + (st.seq++) };
    st.sold.push(rec);
    st.rep = clamp(st.rep + (q.truth ? 2 : 0), 0, 100);
    // 假货会被复核
    if (!q.truth) {
      st.pending.push({ id: rec.id, due: st.turn + 2 + Math.floor(rnd(this) * 2), price: q.price, title: q.title });
    }
    return { ok: true, msg: '卖给同行：' + q.title.slice(0, 14) + '… +' + q.price + (q.truth ? '（真货，信誉 +2）' : '（假货，可能被退货）') };
  };

  /* 主动伪造：卖一条不存在的情报 */
  P.i198Forge = function () {
    var st = this.i198init();
    var cost = 1500;
    if (this.cash < cost) return { ok: false, msg: '伪造要先垫 ' + cost + ' 的成本，现金不够。' };
    this.cash -= cost;
    st.forged++;
    var okP = clamp(0.35 + (st.rep - 50) / 200, 0.1, 0.85);
    if (rnd(this) < okP) {
      var gain = Math.round((2600 + rnd(this) * 5200) / 10) * 10;
      this.cash += gain;
      st.rep = clamp(st.rep + 1, 0, 100);
      return { ok: true, msg: '假报告脱手了：+' + (gain - cost) + '（净）' };
    }
    st.busted++;
    st.rep = clamp(st.rep - 6, 0, 100);
    if (this.i197Add) { try { this.i197Add('inside'); } catch (e) { } }
    ['supervision', 'sup', 'sus'].forEach(function (k) { if (typeof this[k] === 'number') this[k] = clamp(this[k] + 6, 0, 100); }, this);
    return { ok: true, msg: '被当场识破：信誉 −6、监察 +6，还留下了一条把柄' };
  };

  P.i198Tick = function () {
    var st = this.i198init();
    st.turn = this.turn;
    var out = [];
    var keep = [];
    for (var i = 0; i < st.pending.length; i++) {
      var p = st.pending[i];
      if (st.turn < p.due) { keep.push(p); continue; }
      if (rnd(this) < 0.45) {
        this.cash -= p.price;
        st.rep = clamp(st.rep - 8, 0, 100);
        out.push('「' + p.title.slice(0, 12) + '…」被复核为假，退款 ' + p.price + '，信誉 −8');
      }
    }
    st.pending = keep;
    if (st.sold.length > 20) st.sold = st.sold.slice(-20);
    return out;
  };

  var _adv = P.advance;
  if (_adv) {
    P.advance = function () {
      var r = _adv.apply(this, arguments);
      try {
        var notes = this.i198Tick();
        if (notes && notes.length && this.log) this.log.unshift({ turn: this.turn, text: notes.join('；') });
      } catch (e) { }
      return r;
    };
  }

  var _ser = P.serialize;
  if (_ser) {
    P.serialize = function () {
      var out = _ser.call(this), o;
      try { o = JSON.parse(out); o.i198 = JSON.parse(JSON.stringify(this.i198 || {})); return JSON.stringify(o); }
      catch (e) { return out; }
    };
  }
  var _json = BE.fromJSON;
  if (_json) {
    BE.fromJSON = function (s) {
      var e = _json.apply(this, arguments);
      try {
        var d = typeof s === 'string' ? JSON.parse(s) : s;
        if (e && d && d.i198) { e.i198 = d.i198; e.i198.turn = e.turn; }
      } catch (err) { }
      return e;
    };
  }
})(window);
