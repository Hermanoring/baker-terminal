/* Baker Terminal v19.2 — 现货撮合 2.0
   限价挂单 / 价格优先·时间优先 / 部分成交 / 成交回报 / 超时失效
   挂在 BakerEngine.prototype 上，幂等守卫：P.mt19Init */
(function (root) {
  'use strict';
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.mt19Init) return;

  var K = {
    LIVE_MAX: 16,      // 同时挂单上限
    DONE_KEEP: 24,     // 成交/失效记录保留条数
    TTL: 30,           // 挂单存活回合
    BAND: 0.15,        // 限价允许偏离中价的幅度
    MINQ: 1,
    PART_MIN: 0.25,    // 单次成交占未成交量比例下限
    PART_MAX: 0.85
  };

  var GD = {};
  ((root.BAKER_DATA18S && root.BAKER_DATA18S.GOODS) || []).forEach(function (g) { GD[g.code] = g; });
  function unitOf(code) { var g = GD[code]; return g ? g.unit : ''; }

  function num(v) { return typeof v === 'number' ? v : (parseFloat(v) || 0); }
  function r2(v) { return Math.round(v * 100) / 100; }
  function byId(M, id) {
    for (var i = 0; i < M.live.length; i++) if (M.live[i].id === id) return M.live[i];
    return null;
  }
  function fxBook(E, key) {
    var F = E.fx18init ? E.fx18init() : null;
    if (!F || !F.ready) return null;
    return { F: F, b: F.book[key], st: F.by[key] };
  }

  P.mt19Init = function () {
    var E = this;
    if (!E.mt19) E.mt19 = { ver: 192, seq: 0, live: [], done: [] };
    var M = E.mt19;
    if (!M.live) M.live = [];
    if (!M.done) M.done = [];
    if (!M.seq) M.seq = 0;
    return M;
  };

  /* 现货品清单（供界面下拉用） */
  P.mt19List = function () {
    var E = this, F = E.fx18init ? E.fx18init() : null;
    var out = [];
    if (!F || !F.ready) return out;
    Object.keys(F.by).forEach(function (key) {
      var st = F.by[key];
      if (st.cls !== 'sp') return;
      var b = F.book[key];
      out.push({
        key: key, tradeCode: st.tradeCode, name: st.name, unit: unitOf(st.tradeCode),
        mid: b ? b.mid : 0, bid: b && b.bids[0] ? b.bids[0].p : 0, ask: b && b.asks[0] ? b.asks[0].p : 0
      });
    });
    return out.sort(function (a, b) { return a.tradeCode < b.tradeCode ? -1 : 1; });
  };

  /* 下单：返回 {ok, id, msg, fill} */
  P.mt19Place = function (key, side, px, qty) {
    var E = this, M = E.mt19Init(), ctx = fxBook(E, key);
    if (!ctx || !ctx.st || !ctx.b) return { ok: false, msg: '该品种未挂牌' };
    if (ctx.st.cls !== 'sp') return { ok: false, msg: '撮合 2.0 目前只接现货，期货/股票请用条件单' };
    side = side === 'sell' ? 'sell' : 'buy';
    qty = Math.floor(num(qty));
    px = num(px);
    if (!(qty >= K.MINQ)) return { ok: false, msg: '数量至少 ' + K.MINQ };
    if (!(px > 0)) return { ok: false, msg: '价格无效' };
    var mid = ctx.b.mid || px;
    if (Math.abs(px / mid - 1) > K.BAND) return { ok: false, msg: '限价偏离中价超过 ' + Math.round(K.BAND * 100) + '%' };
    if (M.live.length >= K.LIVE_MAX) return { ok: false, msg: '挂单上限 ' + K.LIVE_MAX + ' 条' };
    if (side === 'sell' && E.spot18Held(ctx.st.tradeCode) < qty) {
      return { ok: false, msg: '库存不足：只有 ' + E.spot18Held(ctx.st.tradeCode) + unitOf(ctx.st.tradeCode) };
    }
    var o = {
      id: 'MT-' + E.turn + '-' + (++M.seq), key: key, tradeCode: ctx.st.tradeCode, name: ctx.st.name,
      unit: unitOf(ctx.st.tradeCode), side: side, px: r2(px), qty: qty, filled: 0,
      turn: E.turn, expire: E.turn + K.TTL, state: 'open', fills: []
    };
    M.live.push(o);
    E.pushLog('挂单 ' + o.id + '：' + o.name + ' ' + (side === 'buy' ? '买' : '卖') + ' ' + qty + o.unit + ' @' + o.px);

    /* 立即可成交的部分：对手价已经满足限价 */
    var hit = E.mt19Cross(o, 1);
    var tail = '';
    if (hit && hit.qty) tail = '，立即成交 ' + hit.qty + '（均价 ' + hit.avg + '）';
    return {
      ok: true, id: o.id, msg: '挂单已提交（' + o.id + '）' + tail,
      fill: hit && hit.qty ? hit : null,
      remain: o.qty - o.filled
    };
  };

  /* 对单条挂单做一次撮合；ratio 控制本次最多吃掉多少（部分成交） */
  P.mt19Cross = function (o, ratio) {
    var E = this, ctx = fxBook(E, o.key);
    if (!ctx || !ctx.b) return null;
    var b = ctx.b;
    var remain = o.qty - o.filled;
    if (remain <= 0) return null;
    var best = o.side === 'buy' ? (b.asks[0] ? b.asks[0].p : 0) : (b.bids[0] ? b.bids[0].p : 0);
    if (!best) return null;
    var cross = o.side === 'buy' ? (best <= o.px) : (best >= o.px);
    if (!cross) return null;

    var cap = Math.max(1, Math.round(remain * (ratio || 1)));
    cap = Math.min(remain, cap);
    var r = o.side === 'buy'
      ? E.spot18Buy(o.tradeCode, cap)
      : E.spot18Sell(o.tradeCode, cap);
    if (!r || !r.ok) {
      /* 现金/库存/承接量不够时，退一格再试，仍失败就记原因 */
      if (cap > 1) {
        r = o.side === 'buy' ? E.spot18Buy(o.tradeCode, 1) : E.spot18Sell(o.tradeCode, 1);
        cap = r && r.ok ? 1 : 0;
      }
    } else { /* 用满 cap */ }
    if (!r || !r.ok) { o.note = r ? r.msg : '成交失败'; return null; }

    var got = cap;
    var px = E.spot18Px ? E.spot18Px(o.tradeCode, got, o.side === 'sell') : o.px;
    o.filled += got;
    o.fills.push({ turn: E.turn, qty: got, px: r2(px) });
    if (o.filled >= o.qty) {
      o.state = 'filled';
      E.mt19Close(o, '全部成交 ' + o.qty + o.unit);
    }
    return { qty: got, avg: r2(px) };
  };

  P.mt19Close = function (o, text) {
    var M = this.mt19Init();
    o.msg = text || '';
    o.closeTurn = this.turn;
    M.done.unshift(o);
    if (M.done.length > K.DONE_KEEP) M.done.length = K.DONE_KEEP;
    var i = M.live.indexOf(o);
    if (i >= 0) M.live.splice(i, 1);
  };

  P.mt19Cancel = function (id) {
    var M = this.mt19Init(), o = byId(M, id);
    if (!o) return { ok: false, msg: '没有这条挂单' };
    this.mt19Close(o, '已撤单（成交 ' + o.filled + '/' + o.qty + '）');
    this.pushLog('撤单 ' + id);
    return { ok: true, msg: '已撤单' };
  };

  /* 每 tick 撮合一次：先到期清理，再按价格优先时间优先逐条撮合 */
  P.mt19Tick = function () {
    var E = this, M = E.mt19Init();
    if (!M.live.length) return;
    var F = E.fx18init ? E.fx18init() : null;
    if (!F || !F.ready) return;
    var list = M.live.slice().sort(function (a, b) {
      if (a.px !== b.px) return a.side === 'buy' ? b.px - a.px : a.px - b.px;
      return a.turn - b.turn || (a.id < b.id ? -1 : 1);
    });
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.state !== 'open') continue;
      if (E.turn > o.expire) { E.mt19Close(o, '超时失效（成交 ' + o.filled + '/' + o.qty + '）'); continue; }
      var ratio = K.PART_MIN + Math.random() * (K.PART_MAX - K.PART_MIN);
      E.mt19Cross(o, ratio);
    }
  };

  P.mt19Stats = function () {
    var M = this.mt19Init();
    var openQty = 0;
    M.live.forEach(function (o) { openQty += (o.qty - o.filled); });
    return { live: M.live.length, openQty: openQty, done: M.done.length, liveList: M.live.slice(), doneList: M.done.slice() };
  };

  /* ── 序列化 ── */
  var _ser = P.serialize;
  if (_ser) {
    P.serialize = function () {
      var s = _ser.call(this);
      try {
        var o = JSON.parse(s);
        var M = this.mt19;
        if (M) o.mt19 = { seq: M.seq || 0, live: M.live || [], done: (M.done || []).slice(0, K.DONE_KEEP) };
        return JSON.stringify(o);
      } catch (e) { return s; }
    };
  }
  var _from = BE.fromJSON;
  if (_from) {
    BE.fromJSON = function (raw) {
      var e = _from.call(this, raw);
      try {
        var o = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (o && o.mt19) e.mt19 = { ver: 192, seq: o.mt19.seq || 0, live: o.mt19.live || [], done: o.mt19.done || [] };
      } catch (err) { }
      return e;
    };
  }

  /* ── 挂接 tick / advance ── */
  var _tick = P.tick;
  if (_tick) {
    P.tick = function () {
      var r = _tick.apply(this, arguments);
      try { this.mt19Tick(); } catch (e) { }
      return r;
    };
  }
  var _adv = P.advance;
  P.advance = function () {
    var r = _adv.apply(this, arguments);
    try { this.mt19Tick(); } catch (e) { }
    return r;
  };
})(typeof window !== 'undefined' ? window : globalThis);
