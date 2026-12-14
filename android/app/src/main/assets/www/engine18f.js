/* Baker Terminal v18.5 — 金融生态引擎（订单簿 / 深度 / 自动撮合 / 媒体互联）
 *
 * 市场：期货 8 + 股票 8 + 现货 12 = 28 个品种，每个品种双边 10 档订单簿。
 * 价格：官方价（期货 spot / 股票 price / 现货 spot18Price）为锚；订单簿中价围绕锚游走，
 *       玩家吃单会真实吃掉档位、推动中价；每日收盘把盘面冲击按 IMPACT_CAP 写回官方价。
 * 流量：媒体生态（v18 稿件情绪 + 品种 sent）→ 资金流 → 中价；玩家大额成交 → 盘面新闻 → 媒体稿件。
 * 交易：现货走本书报价（spot18Buy/Sell 自动改用）；股票/期货仍用原面板，但成交会给盘面加冲击。
 */
(function (root) {
  'use strict';
  var Engine = root.BakerEngine;
  var D = root.BAKER_DATA18F;
  if (!Engine || !D) return;
  var P = Engine.prototype;
  var K = D.CONST;

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function r2(v) { return Math.round(v * 100) / 100; }

  function gs(E) { return (E.rand() + E.rand() + E.rand() - 1.5) * 1.6; }

  function goodOf(code) {
    var g = root.BAKER_DATA18S && root.BAKER_DATA18S.GOODS || [];
    for (var i = 0; i < g.length; i++) if (g[i].code === code) return g[i];
    return null;
  }

  function anchorPrice(E, st) {
    if (st.cls === 'stk') { var s = E.stk && E.stk[st.anchor]; return s ? num(s.price) : 0; }
    if (st.cls === 'sp') return num(E.spot18Price(st.tradeCode));
    var c = E.cm && E.cm[st.anchor]; return c ? num(c.spot) : 0;
  }

  function officialOf(E, st) {
    /* 订单簿中价 → 官方价：成交/情绪推动的盘面价，供 K 线与面板使用 */
    var book = E.fx18 && E.fx18.book[st.code];
    return book && book.mid ? book.mid : anchorPrice(E, st);
  }

  function levelQty(st, i) {
    var base = st.depthQty / K.LEVELS;
    return Math.max(1, Math.round(base * (1 + i * 0.35) * (0.7 + st.jit() * 0.6)));
  }

  function buildBook(E, st, mid) {
    var b = E.fx18.book[st.code] || (E.fx18.book[st.code] = {});
    var sp = st.spreadBps;
    b.bids = []; b.asks = [];
    for (var i = 0; i < K.LEVELS; i++) {
      var step = (sp / 2 + i * st.stepBps) / 1e4;
      b.bids.push({ p: r2(mid * (1 - step)), q: levelQty(st, i) });
      b.asks.push({ p: r2(mid * (1 + step)), q: levelQty(st, i) });
    }
    b.mid = mid; b.last = b.last || mid; b.prev = b.prev || mid;
    return b;
  }

  function rebuild(E, st, mid) {
    var b = E.fx18.book[st.code] || buildBook(E, st, mid);
    var sp = st.spreadBps;
    b.bids = []; b.asks = [];
    for (var i = 0; i < K.LEVELS; i++) {
      var step = (sp / 2 + i * st.stepBps) / 1e4;
      b.bids.push({ p: r2(mid * (1 - step)), q: levelQty(st, i) });
      b.asks.push({ p: r2(mid * (1 + step)), q: levelQty(st, i) });
    }
    b.prev = b.mid; b.mid = mid;
    return b;
  }

  /* ───────── 初始化 ───────── */
  P.fx18init = function () {
    var E = this;
    if (E.fx18 && E.fx18.ready) return E.fx18;
    var saved = E.fx18;
    var F = E.fx18 = {
      ready: 1, by: {}, book: {}, orders: (saved && saved.orders) || [], seq: (saved && saved.seq) || 0,
      playerVol: {}, dayVol: {}, hot: [], senti: {}, sentiTurn: -1
    };
    function add(code, tradeCode, name, cls, anchor, depthQty, spreadBps, stepBps) {
      F.by[code] = {
        code: code, tradeCode: tradeCode, name: name, cls: cls, anchor: anchor,
        depthQty: Math.max(1, Math.round(depthQty)),
        spreadBps: spreadBps, stepBps: stepBps, jit: function () { return E.rand(); }
      };
    }
    Object.keys(E.cm || {}).forEach(function (c) {
      var o = E.cm[c];
      add(c, c, o.name, 'cm', c, num(o.depth) || 1200, K.SPREAD_CM * 1e4, K.STEP * 1e4);
    });
    Object.keys(E.stk || {}).forEach(function (c) {
      var s = E.stk[c];
      var lots = clamp((num(s.totalShares) * 0.002) / 100, 60, 6000);
      add(c, c, s.name, 'stk', c, lots, K.SPREAD_STK * 1e4, K.STEP * 1e4);
    });
    var goods = (root.BAKER_DATA18S && root.BAKER_DATA18S.GOODS) || [];
    goods.forEach(function (g) {
      add('sp:' + g.code, g.code, g.name, 'sp', g.link, Math.max(80, num(g.depth) * 2), K.SPREAD_SPOT * 1e4, K.STEP * 1e4 * 1.6);
    });
    Object.keys(F.by).forEach(function (code) {
      var st = F.by[code];
      var p = anchorPrice(E, st) || 100;
      var pb = saved && saved.books && saved.books[code];
      if (pb && pb.mid) {
        buildBook(E, st, pb.mid);
        F.book[code].prev = pb.prev || pb.mid;
        F.book[code].last = pb.last || pb.mid;
        F.book[code].vol = num(pb.vol);
      } else buildBook(E, st, p);
    });
    return F;
  };

  /* ───────── 媒体情绪（—— 与 v18 媒体生态互联） ───────── */
  P.fx18Senti = function (anchor) {
    var E = this, F = E.fx18init();
    if (F.sentiTurn === E.turn && F.senti[anchor] !== undefined) return F.senti[anchor];
    var arts = (E.s18 && E.s18.articles) || [];
    var sum = 0, w = 0;
    arts.slice(-60).forEach(function (a) {
      if (!a || a.turn < E.turn - 4) return;
      var c = String(a.code || '');
      var match = c === anchor || c.indexOf(anchor) >= 0 || anchor.indexOf(c.replace(/^STK\./, '')) >= 0;
      if (!match) return;
      var s = Number(a.dir);
      if (!isFinite(s)) s = a.dir === 'up' ? 1 : a.dir === 'down' ? -1 : 0;
      if (!s) return;
      sum += s * (a.truthy === false ? 0.35 : 1);
      w++;
    });
    var sObj = E.stk && E.stk[anchor], cObj = E.cm && E.cm[anchor];
    var base = sObj ? num(sObj.sent) : cObj ? num(cObj.sent) : 0;
    var v = clamp((w ? sum / Math.sqrt(w) : 0) * 1.15 + clamp(base, -2, 2) * 0.16, -2.5, 2.5);
    F.senti[anchor] = v;
    F.sentiTurn = E.turn;
    return v;
  };

  /* ───────── 自动撮合前：媒体/资金流推动中价 ───────── */
  P.fx18Micro = function () {
    var E = this, F = E.fx18init();
    var now = Date.now();
    if (F.lastMs && now - F.lastMs < 400) return F;
    F.lastMs = now;
    Object.keys(F.by).forEach(function (code) {
      var st = F.by[code], b = F.book[code];
      if (!b) return;
      var anchor = anchorPrice(E, st) || b.mid;
      var senti = E.fx18Senti(st.anchor);
      var noise = gs(E) * K.FLOW_NOISE;
      var flow = (senti * K.FLOW_SENTI + noise) * 0.004;        // 相对总深度
      var mid = b.mid * (1 + flow * 0.5);
      var band = st.cls === 'stk' ? 0.05 : 0.045;
      mid = clamp(mid, anchor * (1 - band), anchor * (1 + band));
      rebuild(E, st, r2(mid));
      b.vol = num(b.vol) + Math.abs(flow) * st.depthQty * K.LEVELS;
      F.dayVol[code] = num(F.dayVol[code]) + Math.abs(flow) * st.depthQty * K.LEVELS;
    });
    /* 条件单（到价触发市价成交） */
    var done = [];
    F.orders.forEach(function (o) {
      var st = F.by[o.code]; if (!st) { done.push(o); return; }
      var b = F.book[o.code]; if (!b || !b.asks.length) return;
      var best = o.side === 'buy' ? b.asks[0].p : b.bids[0].p;
      var hit = o.side === 'buy' ? o.px >= best : o.px <= best;
      if (!hit) return;
      var r;
      if (st.cls === 'sp') r = o.side === 'buy' ? E.spot18Buy(st.tradeCode, o.qty) : E.spot18Sell(st.tradeCode, o.qty);
      else r = { ok: false, msg: '该品种条件单暂只支持现货' };
      o.state = r.ok ? 'filled' : 'failed';
      o.msg = r.msg;
      o.fillTurn = E.turn;
      done.push(o);
    });
    F.orders = F.orders.filter(function (o) { return o.state !== 'filled' && o.state !== 'failed'; });
  };

  /* ───────── 报价（不改变簿） ───────── */
  function keyOf(F, code) { return F.by[code] ? code : ('sp:' + code); }

  P.fx18BookPx = function (code, selling, qty) {
    var E = this, F = E.fx18init();
    code = keyOf(F, code);
    var st = F.by[code], b = F.book[code];
    if (!st || !b) return 0;
    qty = Math.max(1, Math.floor(num(qty)));
    var levels = selling ? b.bids : b.asks;
    var remain = qty, cost = 0, filled = 0, last = levels.length ? levels[0].p : b.mid;
    for (var i = 0; i < levels.length && remain > 0; i++) {
      var take = Math.min(remain, levels[i].q);
      cost += take * levels[i].p; filled += take; remain -= take; last = levels[i].p;
    }
    if (remain > 0 && levels.length) { cost += remain * last * (selling ? 0.998 : 1.002); filled += remain; }
    return filled ? cost / filled : 0;
  };

  /* 真实吃单：消耗档位并推动中价 */
  P.fx18Consume = function (code, side, qty) {
    var E = this, F = E.fx18init();
    code = keyOf(F, code);
    var st = F.by[code], b = F.book[code];
    if (!st || !b) return { ok: false, msg: '未挂牌' };
    qty = Math.max(1, Math.floor(num(qty)));
    var selling = side === 'sell';
    var levels = selling ? b.bids : b.asks;
    var remain = qty, cost = 0, filled = 0, last = levels.length ? levels[0].p : b.mid;
    for (var i = 0; i < levels.length && remain > 0; i++) {
      var take = Math.min(remain, levels[i].q);
      cost += take * levels[i].p; filled += take; remain -= take; last = levels[i].p;
      levels[i].q -= take;
    }
    if (remain > 0 && levels.length) {
      var extra = last * (selling ? 0.998 : 1.002);
      cost += remain * extra; filled += remain; last = extra;
    }
    var avg = filled ? cost / filled : 0;
    var slip = (avg / b.mid - 1);
    var newMid = clamp(b.mid * (1 + slip * 0.6), b.mid * 0.985, b.mid * 1.015);
    b.prev = b.mid; b.mid = r2(newMid); b.last = r2(avg);
    b.asks = b.asks.filter(function (l) { return l.q > 0.001; });
    b.bids = b.bids.filter(function (l) { return l.q > 0.001; });
    F.playerVol[code] = num(F.playerVol[code]) + qty * avg;
    F.dayVol[code] = num(F.dayVol[code]) + qty * avg;
    return { ok: true, avg: avg, filled: filled, slip: slip };
  };

  /* 股票/期货原面板成交后给本书加冲击 → 盘面与官方价联动 */
  P.fx18Nudge = function (code, notional, dir) {
    var E = this, F = E.fx18init();
    var st = F.by[code]; if (!st) return;
    var b = F.book[code]; if (!b) return;
    var d = clamp((notional || 0) / (num(b.mid) * st.depthQty * 12 || 1), 0, 0.004) * (dir >= 0 ? 1 : -1);
    b.mid = r2(clamp(b.mid * (1 + d), b.mid * 0.995, b.mid * 1.005));
    b.prev = b.mid;
  };

  P.fx18Price = function (code) {
    var E = this, F = E.fx18init();
    code = keyOf(F, code);
    var st = F.by[code]; if (!st) return 0;
    var b = F.book[code];
    return b ? b.mid : anchorPrice(E, st);
  };

  P.fx18Depth = function (code, n) {
    var F = this.fx18init();
    code = keyOf(F, code);
    var b = F.book[code]; if (!b) return null;
    n = n || K.LEVELS;
    return {
      bids: b.bids.slice(0, n), asks: b.asks.slice(0, n),
      spread: b.asks.length && b.bids.length ? (b.asks[0].p - b.bids[0].p) : 0,
      mid: b.mid, last: b.last
    };
  };

  /* 条件单（现货到价成交） */
  P.fx18Order = function (code, side, px, qty) {
    var E = this, F = E.fx18init();
    code = keyOf(F, code);
    var st = F.by[code];
    if (!st) return { ok: false, msg: '未挂牌' };
    if (st.cls !== 'sp') return { ok: false, msg: '条件单目前只支持现货' };
    qty = Math.floor(num(qty));
    if (!(qty >= 1)) return { ok: false, msg: '数量至少 1' };
    if (F.orders.length >= K.LIMIT_MAX) return { ok: false, msg: '挂单上限 ' + K.LIMIT_MAX + ' 条' };
    px = num(px);
    if (!(px > 0)) return { ok: false, msg: '价格无效' };
    var o = { id: 'FX-' + E.turn + '-' + (++F.seq), code: code, tradeCode: st.tradeCode, name: st.name, side: side, px: px, qty: qty, turn: E.turn, state: 'open' };
    F.orders.push(o);
    E.pushLog('条件单 ' + o.id + '：' + st.name + ' ' + (side === 'buy' ? '买' : '卖') + ' ' + qty + ' @' + px.toFixed(2));
    return { ok: true, id: o.id, msg: '条件单已挂（' + o.id + '）' };
  };

  P.fx18Cancel = function (id) {
    var F = this.fx18init();
    var i = F.orders.findIndex(function (o) { return o.id === id && o.state === 'open'; });
    if (i < 0) return { ok: false, msg: '没有这条挂单' };
    F.orders.splice(i, 1);
    return { ok: true, msg: '已撤单' };
  };

  P.fx18Stats = function () {
    var E = this, F = E.fx18init();
    var depth = 0, vol = 0, n = 0;
    Object.keys(F.by).forEach(function (c) {
      var b = F.book[c];
      if (!b) return;
      n++;
      depth += b.asks.reduce(function (a, l) { return a + l.q * l.p; }, 0) + b.bids.reduce(function (a, l) { return a + l.q * l.p; }, 0);
      vol += num(F.dayVol[c]);
    });
    var movers = Object.keys(F.by).map(function (c) {
      var b = F.book[c];
      return { code: c, name: F.by[c].name, cls: F.by[c].cls, mid: b ? b.mid : 0, prev: b ? b.prev : 0, vol: num(F.dayVol[c]) };
    }).filter(function (x) { return x.prev > 0; })
      .sort(function (a, b) { return Math.abs(b.mid / b.prev - 1) - Math.abs(a.mid / a.prev - 1); }).slice(0, 5);
    return { n: n, depth: depth, vol: vol, movers: movers, orders: F.orders.filter(function (o) { return o.state === 'open'; }) };
  };

  /* ───────── 日终：冲击写回官方价 + 盘面新闻 ───────── */
  P.fx18Day = function (E) {
    E = E || this;
    var F = E.fx18init();
    var acc = {};
    Object.keys(F.by).forEach(function (code) {
      var st = F.by[code], b = F.book[code];
      if (!b) return;
      var anchor = anchorPrice(E, st);
      if (!anchor) return;
      var imb = clamp(b.mid / anchor - 1, -0.03, 0.03);
      if (st.cls === 'sp') acc[st.anchor] = num(acc[st.anchor]) + imb * 0.5;   // 现货冲击按半权传导到挂钩品种
      else acc[st.anchor] = num(acc[st.anchor]) + imb;
    });
    Object.keys(acc).forEach(function (anchor) {
      var d = clamp(acc[anchor], -1, 1) * K.IMPACT_CAP;
      if (!d) return;
      var c = E.cm && E.cm[anchor];
      if (c) { c.spot = Math.max(1, num(c.spot) * (1 + d)); c.prevSpot = num(c.spot); }
      var s = E.stk && E.stk[anchor];
      if (s) s.price = Math.max(2, num(s.price) * (1 + d));
    });
    /* 玩家大额成交 → 盘面新闻（下一回合被 v18 媒体采写成稿） */
    var hot = [];
    Object.keys(F.playerVol).forEach(function (code) {
      var v = num(F.playerVol[code]);
      if (v >= K.HOT_NOTIONAL) hot.push({ code: code, v: v });
    });
    hot.sort(function (a, b) { return b.v - a.v; });
    var max = 0;
    hot.forEach(function (h) {
      if (max >= K.NEWS_MAX) return;
      var st = F.by[h.code]; if (!st) return;
      var m = st.cls === 'stk' ? E.stk[st.anchor] : E.cm[st.anchor];
      if (!m) return;
      var b = F.book[h.code];
      var dir = b && b.prev && b.mid >= b.prev ? 1 : -1;
      try {
        var n = E.makeNews(m, { txt: '{c} 盘面异动，大额成交推高关注度', dir: dir > 0 ? 'up' : 'down', lo: 0.015, hi: 0.04, cat: '盘面' },
          'RI', (root.D && root.D.SOURCES && root.D.SOURCES.RI) || { truth: 0.55 }, E.turn);
        n.tags = (n.tags || []).concat(['#渠道:盘面']);
        E.pushLog('盘面：' + st.name + ' 大额成交（' + Math.round(h.v) + '），媒体开始关注');
        max++;
      } catch (e) { }
    });
    F.playerVol = {}; F.dayVol = {};
  };

  /* ───────── 存档 ───────── */
  var _origSerialize = P.serialize;
  if (_origSerialize) {
    P.serialize = function () {
      var obj = JSON.parse(_origSerialize.call(this));
      try {
        var F = this.fx18;
        if (F && F.ready) {
          var books = {}, orders = F.orders.filter(function (o) { return o.state === 'open'; });
          Object.keys(F.by).forEach(function (c) {
            var b = F.book[c];
            if (b) books[c] = { mid: b.mid, prev: b.prev, last: b.last, vol: num(b.vol) };
          });
          obj.fx18 = { books: books, orders: orders, seq: F.seq };
          obj.__v = 185;
        }
      } catch (e) { }
      return JSON.stringify(obj);
    };
  }

  /* ───────── 挂接 ───────── */
  var _init = P.fx18init;
  var _adv = P.advance;
  P.advance = function () {
    var r = _adv.apply(this, arguments);
    try { this.fx18Day(this); } catch (e) { }
    return r;
  };

  var _tick = P.tick;
  if (_tick) {
    P.tick = function () {
      var r = _tick.apply(this, arguments);
      try { this.fx18Micro(); } catch (e) { }
      return r;
    };
  }

  var _tradeStock = P.tradeStock;
  if (_tradeStock) {
    P.tradeStock = function (inst, dir, lots, fillPx, opt) {
      var r = _tradeStock.apply(this, arguments);
      try {
        if (r && r.ok) {
          var mm = /^STK\.(.+)$/.exec(inst);
          if (mm) this.fx18Nudge(mm[1], num(r.price) * lots * 100, dir);
        }
      } catch (e) { }
      return r;
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
