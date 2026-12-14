/* BAKER TERMINAL · v19.5 情报资产（引擎层）
   原型注入，幂等守卫。铁律：这一层只产出"信息"，不碰 spot / premium / 定价链。 */
(function (root) {
  'use strict';
  var BE = root.BakerEngine;
  if (!BE || !BE.prototype) return;
  var P = BE.prototype;
  if (P.i195init) return;

  var D = root.BakerData195 || {};
  var KINDS = D.KINDS || [], TPL = D.TPL || [], ANALYSTS = D.ANALYSTS || [], SCHOOLS = D.SCHOOLS || {};

  function rnd(e) { return e && typeof e.rnd === 'function' ? e.rnd() : Math.random(); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function money(v) { return '¥' + Math.round(v).toLocaleString('en-US'); }

  function ensure(e) {
    if (!e.i19) {
      e.i19 = {
        shelf: [], dossier: [], subs: {}, calls: [], shadow: {},
        turnSold: {}, tax: 0, seq: 1, stats: { bought: 0, spent: 0, hit: 0, miss: 0 }
      };
    }
    return e.i19;
  }

  /* ── 货架 ───────────────────────────────────────────── */
  P.i195Shelf = function () {
    var e = this, st = ensure(e);
    return st.shelf;
  };

  P.i195Refresh = function () {
    var e = this, st = ensure(e), n = 3 + Math.floor(rnd(e) * 3), i;
    var codes = Object.keys(e.cm || {});
    var cos = Object.keys(e.stk || {});
    var next = [];
    for (i = 0; i < n; i++) {
      var tpl = TPL[Math.floor(rnd(e) * TPL.length)];
      var isCo = tpl.tag === '公司' && cos.length;
      var code = isCo ? cos[Math.floor(rnd(e) * cos.length)]
        : (codes.length ? codes[Math.floor(rnd(e) * codes.length)] : 'TSE.GLD');
      var kind = KINDS[Math.floor(rnd(e) * KINDS.length)];
      var name = isCo ? ((e.stk[code] && e.stk[code].name) || code)
        : ((e.cm[code] && e.cm[code].name) || code);
      var ask = Math.round((420 + rnd(e) * 1500) * kind.price / 10) * 10;
      var truth = rnd(e) < kind.q;                       // 这份报告本身是否可信
      var dir = truth ? tpl.dir : -tpl.dir;              // 假的就反向骗你
      next.push({
        id: 'i' + (st.seq++),
        text: tpl.t.replace('{X}', name).replace('{C}', name),
        tag: tpl.tag, kind: kind.k, kindName: kind.name,
        code: code, ask: ask, q: kind.q, truth: truth,
        dir: dir, mag: tpl.mag * (0.8 + rnd(e) * 0.5),
        expire: e.turn + 2 + Math.floor(rnd(e) * 3)
      });
    }
    st.shelf = next;
    return next;
  };

  P.i195Buy = function (id) {
    var e = this, st = ensure(e), it = null, i;
    for (i = 0; i < st.shelf.length; i++) if (st.shelf[i].id === id) { it = st.shelf[i]; break; }
    if (!it) return { ok: false, msg: '这条情报已经不在货架上了' };
    if (e.cash < it.ask) return { ok: false, msg: '现金不足，报价 ' + money(it.ask) };
    e.cash -= it.ask;
    st.shelf = st.shelf.filter(function (x) { return x.id !== id; });
    st.stats.bought++; st.stats.spent += it.ask;
    st.dossier.unshift({
      id: it.id, text: it.text, tag: it.tag, code: it.code,
      kindName: it.kindName, q: it.q, truth: it.truth,
      dir: it.dir, mag: it.mag, turn: e.turn, cost: it.ask
    });
    if (st.dossier.length > 60) st.dossier.length = 60;
    return { ok: true, msg: '已收进卷宗（' + it.kindName + ' · 卖出方要 ' + money(it.ask) + '）' };
  };

  /* ── 分析师订阅 ─────────────────────────────────────── */
  P.i195Analyst = function (id) {
    var e = this, st = ensure(e), base = null, i;
    for (i = 0; i < ANALYSTS.length; i++) if (ANALYSTS[i].id === id) base = ANALYSTS[i];
    if (!base) return null;
    var sh = st.shadow[id] || (st.shadow[id] = { hits: 0, n: 0 });
    return {
      id: base.id, name: base.name, school: base.school,
      schoolName: (SCHOOLS[base.school] || {}).name || base.school,
      fee: base.fee, accBase: base.accBase, note: base.note,
      acc: sh.n ? sh.hits / sh.n : base.accBase,
      n: sh.n, hits: sh.hits,
      subscribed: !!st.subs[id]
    };
  };

  P.i195Ops = function () {
    var e = this, st = ensure(e);
    return { rate: this.i195TaxRate(), counts: st.stats, dossier: st.dossier.length, calls: st.calls.length };
  };

  P.i195Subscribe = function (id) {
    var e = this, st = ensure(e), a = this.i195Analyst(id);
    if (!a) return { ok: false, msg: '没有这位分析师' };
    if (a.subscribed) return { ok: false, msg: a.name + ' 已经在给你出报告了' };
    if (e.cash < a.fee) return { ok: false, msg: '订阅要 ' + money(a.fee) + '，现金不够' };
    e.cash -= a.fee;
    st.subs[id] = { since: e.turn, paid: a.fee };
    st.dossier.unshift({
      id: 'sub-' + id + '-' + e.turn, text: '订阅了「' + a.name + '」的' + a.schoolName + '报告',
      tag: '关系', code: '-', kindName: '订阅', q: 1, truth: true,
      dir: 0, mag: 0, turn: e.turn, cost: a.fee
    });
    return { ok: true, msg: '已订阅 ' + a.name + '，下一回合开始出报告' };
  };

  P.i195Unsub = function (id) {
    var e = this, st = ensure(e);
    if (!st.subs[id]) return { ok: false, msg: '没有这条订阅' };
    delete st.subs[id];
    return { ok: true, msg: '已退订' };
  };

  /* 学派加成：看当下是不是它的主场 */
  function schoolBonus(e, school) {
    var k, codes = Object.keys(e.cm || {}), mono = 0, n = 0;
    if (school === 'tech') {
      for (k in e.cm) {
        var h = (e.cm[k].hist || []);
        if (h.length >= 6) {
          var a = h[h.length - 6], b = h[h.length - 1];
          if (a > 0) { mono += Math.abs((b - a) / a) > 0.01 ? 1 : 0; n++; }
        }
      }
      return n && mono / n > 0.6 ? 0.10 : 0;
    }
    if (school === 'fund') {
      var hot = 0, m = 0;
      for (k in e.cm) {
        var inv = (e.cm[k].inv || 0);
        if (inv > 0) { m++; if (inv > 4000) hot++; }
      }
      return m && hot / m > 0.4 ? 0.10 : 0;
    }
    if (school === 'inside') {
      var ev = (e.hid && e.hid.events) || (e.hid && e.hid.evs) || [];
      var recent = ev.filter(function (x) { return x && Math.abs((x.turn || x.on || 0) - e.turn) <= 1; });
      return recent.length ? 0.12 : 0;
    }
    return 0;
  }

  P.i195MakeCall = function (id) {
    var e = this, st = ensure(e), a = this.i195Analyst(id);
    if (!a || !a.subscribed) return null;
    var codes = Object.keys(e.cm || {});
    if (!codes.length) return null;
    var code = codes[Math.floor(rnd(e) * codes.length)];
    var base = e.cm[code].spot;
    var p = clamp(a.accBase + schoolBonus(e, a.school) - (a.school === 'inside' ? 0.04 : 0), 0.35, 0.78);
    var willHit = rnd(e) < p;
    var call = {
      id: 'c' + (st.seq++), aid: id, name: a.name, school: a.school,
      schoolName: a.schoolName, code: code, base: base,
      dir: rnd(e) < 0.55 ? 1 : -1,
      mag: 0.02 + rnd(e) * 0.05, prob: p, willHit: willHit,
      turn: e.turn, due: e.turn + 3, hit: null
    };
    st.calls.unshift(call);
    if (st.calls.length > 40) st.calls.length = 40;
    return call;
  };

  P.i195Calls = function () {
    var st = ensure(this);
    return st.calls;
  };

  /* ── 信息税 ─────────────────────────────────────────── */
  P.i195TaxRate = function () {
    var e = this, st = ensure(e), i, eq = e.equity || e.cash || 1;
    var conc = 0, total = 0;
    var ps = e.positions || e.pos || [];
    for (i = 0; i < ps.length; i++) {
      var p = ps[i], px = 0;
      try { px = p.kind === 'stock' ? e.stk[p.code].price : e.cm[p.code].spot; } catch (err) { px = 0; }
      var notional = Math.abs(px * (p.qty || p.lots || 0) * (p.mult || 10));
      total += notional;
      if (notional > conc) conc = notional;
    }
    var share = total > 0 ? conc / total : 0;
    var recent = st.dossier.filter(function (d) { return e.turn - d.turn <= 3; }).length;
    var rate = 0.0006 + 0.0007 * share - Math.min(3, recent) * 0.00015;
    st.tax = clamp(rate, 0, 0.0015);
    return st.tax;
  };

  /* ── 回合推进 ───────────────────────────────────────── */
  P.i195Step = function () { /* 占位：由 advance 包装调用 */ };

  P.i195Tick = function () {
    var e = this, st = ensure(e), k;
    // 1. 货架过期
    st.shelf = st.shelf.filter(function (x) { return x.expire > e.turn; });
    if (st.shelf.length < 2) this.i195Refresh();
    // 2. 订阅出报告
    for (k in st.subs) this.i195MakeCall(k);
    // 3. 到期预测结算
    st.calls.forEach(function (c) {
      if (c.hit !== null || e.turn < c.due) return;
      c.hit = !!c.willHit;
      var sh = st.shadow[c.aid] || (st.shadow[c.aid] = { hits: 0, n: 0 });
      sh.n++; if (c.hit) sh.hits++;
      st.stats[c.hit ? 'hit' : 'miss']++;
    });
    // 4. 订阅维护费
    for (k in st.subs) {
      var a = this.i195Analyst(k);
      if (!a) continue;
      var fee = Math.round(a.fee * 0.35);
      if (this.cash >= fee) this.cash -= fee;
      else { delete st.subs[k]; }
    }
    // 5. 把已证实的新闻自动归档进卷宗（信息自下而上沉淀）
    var news = (this.news || []).slice(-40);
    st.seen = st.seen || {};
    for (var j = 0; j < news.length; j++) {
      var n = news[j];
      if (!n || !n.id || st.seen[n.id]) continue;
      var resolved = n.resolved === true || n.hit === true || n.hit === false;
      if (!resolved) continue;
      st.seen[n.id] = 1;
      var nm = (this.cm[n.code] && this.cm[n.code].name) || n.code || '';
      st.dossier.unshift({
        id: 'n-' + n.id,
        text: '【' + (n.hit ? '证实' : '证伪') + '】' + (n.title || nm + ' 的一条消息'),
        tag: '新闻', code: n.code || '-', kindName: '归档',
        q: 1, truth: !!n.hit, dir: 0, mag: 0,
        turn: this.turn, cost: 0
      });
    }
    if (st.dossier.length > 60) st.dossier.length = 60;
    this.i195TaxRate();
  };

  /* ── 初始化与存档 ───────────────────────────────────── */
  P.i195init = function () {
    var e = this;
    ensure(e);
    this.i195Refresh();
    this.i195TaxRate();
    return true;
  };

  var _ser = P.serialize;
  P.serialize = function () {
    var out = _ser.call(this), o;
    try {
      o = JSON.parse(out);
      var st = ensure(this);
      o.i19 = { shelf: st.shelf, dossier: st.dossier, subs: st.subs, calls: st.calls.filter(function (c) { return c.hit === null; }), shadow: st.shadow, seq: st.seq, stats: st.stats, __v: '19.5' };
      return JSON.stringify(o);
    } catch (err) { return out; }
  };

  var _json = BE.fromJSON;
  if (_json) {
    BE.fromJSON = function (s) {
      var e = _json.apply(this, arguments);
      try {
        var d = JSON.parse(s);
        if (e && d && d.i19) {
          e.i19 = d.i19;
          if (!e.i19.shadow) e.i19.shadow = {};
          if (!e.i19.calls) e.i19.calls = [];
        }
      } catch (err) { /* 旧档没有 i19，走默认 */ }
      return e;
    };
  }

  var _adv = P.advance;
  P.advance = function () {
    var r = _adv.apply(this, arguments);
    try {
      if (this.i195Tick) this.i195Tick();
    } catch (err) { /* 绝不打断推进 */ }
    return r;
  };
})(typeof window !== 'undefined' ? window : this);
