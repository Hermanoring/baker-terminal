/* ===== BAKER TERMINAL · v19.7 把柄 =====
 * 把柄从哪来：买内部消息 / 买账目类情报 / 合同违约。
 * 把柄会自己发酵：每回合按 heat 与监察值掷一次泄漏。
 * 泄漏之后：声誉 −、监察 +、可能触发审计巡视（下一回合不能签合同）。
 */
(function (root) {
  'use strict';
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.i197init) return;

  var rnd = function (E) { return E.rnd ? E.rnd() : Math.random(); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  var KIND = {
    inside: { label: '内幕交易', heat: 2, purge: 9000, note: '你买过不该买的内部纪要。' },
    books: { label: '账目疑点', heat: 1, purge: 6000, note: '有一笔支出对不上账。' },
    breach: { label: '交付纠纷', heat: 2, purge: 7500, note: '有人在传你没按合同交货。' },
    bribe: { label: '收买记录', heat: 3, purge: 12000, note: '你付过钱让某家媒体闭嘴。' }
  };

  P.i197init = function () {
    if (this.i197) return this.i197;
    this.i197 = { items: [], exposed: [], seq: 1, audits: 0, auditTurn: 0, turn: this.turn || 1, lastRoll: 0 };
    return this.i197;
  };

  P.i197Add = function (kind) {
    var st = this.i197init();
    var k = KIND[kind] || KIND.inside;
    // 同类合并：同一类把柄热度叠加，最多 3 条
    var same = null;
    for (var i = 0; i < st.items.length; i++) if (st.items[i].kind === kind && !st.items[i].frozen) same = st.items[i];
    if (same) { same.heat = Math.min(9, same.heat + 1); same.turn = this.turn; }
    else if (st.items.length < 6) {
      st.items.push({ id: 'P' + (st.seq++), kind: kind, label: k.label, heat: k.heat, turn: this.turn, purge: k.purge, frozen: false });
    }
    return st.items;
  };

  P.i197Risk = function () {
    var st = this.i197init();
    var heat = 0;
    for (var i = 0; i < st.items.length; i++) heat += st.items[i].heat;
    var sup = 0;
    try { sup = (this.supervision || this.sup || 0) / 100; } catch (e) { }
    return clamp(0.02 * heat + sup * 0.05, 0, 0.85);
  };

  P.i197Purge = function (id) {
    var st = this.i197init();
    var it = null;
    for (var i = 0; i < st.items.length; i++) if (st.items[i].id === id) it = st.items[i];
    if (!it) return { ok: false, msg: '这条把柄已经不在了。' };
    var cost = it.purge;
    if (this.cash < cost) return { ok: false, msg: '消档要 ' + cost + '，现金不够。' };
    this.cash -= cost;
    var p = 0.7 - it.heat * 0.03;
    if (rnd(this) < p) {
      st.items = st.items.filter(function (x) { return x.id !== id; });
      return { ok: true, msg: '档案处理干净了（−' + cost + '）。' };
    }
    it.heat = Math.min(9, it.heat + 2);
    return { ok: true, msg: '没处理干净，反而更烫手了（热度 +2，−' + cost + '）。' };
  };

  P.i197Tick = function () {
    var st = this.i197init();
    st.turn = this.turn;
    if (st.auditTurn && this.turn > st.auditTurn) st.auditTurn = 0;
    if (!st.items.length) return [];
    var out = [];
    var risk = this.i197Risk();
    if (rnd(this) < risk) {
      var it = st.items[Math.floor(rnd(this) * st.items.length)];
      st.items = st.items.filter(function (x) { return x.id !== it.id; });
      it.exposedTurn = this.turn;
      st.exposed.push(it);
      if (st.exposed.length > 12) st.exposed = st.exposed.slice(-12);
      out.push('「' + it.label + '」被翻了出来');
      // 声誉与监察
      if (this.i196 && typeof this.i196.rep === 'number') this.i196.rep = clamp(this.i196.rep - 10, 0, 100);
      ['supervision', 'sup', 'sus'].forEach(function (k) {
        if (typeof this[k] === 'number') this[k] = clamp(this[k] + 8, 0, 100);
      }, this);
      if (rnd(this) < 0.3) {
        st.audits++;
        st.auditTurn = this.turn + 1;
        out.push('审计巡视：下一回合不能签合同');
        if (this.i196) this.i196.auditLock = this.turn + 1;
      }
    }
    return out;
  };

  P.i197AuditLocked = function () {
    var st = this.i197init();
    return !!st.auditTurn && this.turn <= st.auditTurn;
  };

  /* 把柄来源 1：买内部/账目类情报 */
  var _buy = P.i195Buy;
  if (_buy) {
    P.i195Buy = function (id) {
      var r = _buy.apply(this, arguments);
      if (r && r.ok) {
        var it = null;
        try {
          var shelf = this.i195Shelf ? this.i195Shelf() : [];
          for (var i = 0; i < shelf.length; i++) if (shelf[i].id === id) it = shelf[i];
        } catch (e) { }
        var kind = (it && it.kind) || '';
        if (kind === 'inside') this.i197Add('inside');
        else if (kind === 'books') this.i197Add('books');
        else if (rnd(this) < 0.35) this.i197Add(kind === 'rel' ? 'inside' : 'books');
      }
      return r;
    };
  }

  /* 把柄来源 2：合同违约 */
  var _settle = P.i196Settle;
  if (_settle) {
    P.i196Settle = function () {
      var out = _settle.apply(this, arguments) || [];
      for (var i = 0; i < out.length; i++) if (/违约/.test(out[i])) { this.i197Add('breach'); break; }
      return out;
    };
  }

  /* advance 挂钩 */
  var _adv = P.advance;
  if (_adv) {
    P.advance = function () {
      var r = _adv.apply(this, arguments);
      try {
        var notes = this.i197Tick();
        if (notes && notes.length && this.log) this.log.unshift({ turn: this.turn, text: '把柄：' + notes.join('；') });
      } catch (e) { }
      return r;
    };
  }

  /* 存档 */
  var _ser = P.serialize;
  if (_ser) {
    P.serialize = function () {
      var out = _ser.call(this), o;
      try { o = JSON.parse(out); o.i197 = JSON.parse(JSON.stringify(this.i197 || {})); return JSON.stringify(o); }
      catch (e) { return out; }
    };
  }
  var _json = BE.fromJSON;
  if (_json) {
    BE.fromJSON = function (s) {
      var e = _json.apply(this, arguments);
      try {
        var d = typeof s === 'string' ? JSON.parse(s) : s;
        if (e && d && d.i197) { e.i197 = d.i197; e.i197.turn = e.turn; }
      } catch (err) { }
      return e;
    };
  }

  root.BakerData197 = { KIND: KIND };
})(window);
