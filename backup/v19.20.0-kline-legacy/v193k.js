/* BAKER TERMINAL · v19.3 K 线引擎 v2
 * 设计要点（相比 v18k）：
 *  1) 基础蜡烛永远从「1 分钟」起步，宽蜡烛用 w 字段标注，聚合时按时间桶合并 —— 因此
 *     无论当前倍速是多少，1m/5m/15m/30m/1H/2H/4H/1D 都能看到，不会再出现「6× 下只有 1H」。
 *  2) 时间轴 = 交易日分钟（D01 09:00 = 0），一天 480 分钟，收盘后自动跳到下一天开盘。
 *  3) 内存里按品种滚动保存（CAP），同时写 localStorage（离开页面不丢）。
 *  4) 分钟级价格由「向官方价回归 + 噪声」生成，回归速度与当前周期的成交量挂钩，避免长阳长阴。
 */
(function (root) {
  'use strict';
  var Engine = root.BakerEngine;
  if (!Engine) return;
  var P = Engine.prototype;
  if (P.v193k) return;
  P.v193k = true;

  var OPEN_MIN = 9 * 60;
  var DAY = 480;                 // 09:00 → 17:00
  var CAP = 3600;                // 每品种基础蜡烛上限
  var STORE = 'baker.k193.v1';

  var TFS = { '1m': 1, '5m': 5, '15m': 15, '30m': 30, '1H': 60, '2H': 120, '4H': 240, '1D': 480 };
  var TFLIST = ['1m', '5m', '15m', '30m', '1H', '2H', '4H', '1D'];
  var SPEED_MIN = { 1: 1, 2: 5, 4: 15, 6: 60, 8: 240 };

  /* 可观察品种：8 个商品 + 4 个现货 + 2 只股票 */
  var CODES = [
    { code: 'TSE.GLD', name: '赤金', cls: 'cm' },
    { code: 'TSE.DEV', name: '装置', cls: 'cm' },
    { code: 'TSE.ORG', name: '固源岩', cls: 'cm' },
    { code: 'TSE.TUR', name: '扭转醇', cls: 'cm' },
    { code: 'TPE.ING', name: '源石锭', cls: 'cm' },
    { code: 'TPE.PRS', name: '折光棱晶', cls: 'cm' },
    { code: 'TPE.IRN', name: '铸铁', cls: 'cm' },
    { code: 'TPE.PLY', name: '高能聚合物', cls: 'cm' },
    { code: 'SPOT.AU', name: '赤金条', cls: 'sp' },
    { code: 'SPOT.PT', name: '铂锭', cls: 'sp' },
    { code: 'SPOT.IR', name: '铱锭', cls: 'sp' },
    { code: 'SPOT.LI', name: '高纯锂', cls: 'sp' },
    { code: 'RHODES', name: '罗德岛制药', cls: 'stk' },
    { code: 'LONGMEN', name: '龙门银行', cls: 'stk' }
  ];
  var INDEX = {};
  CODES.forEach(function (c) { INDEX[c.code] = c; });

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function rnd(E) { try { return E.rand(); } catch (e) { return Math.random(); } }

  /* 官方价：优先撮合簿中价，其次现货/期货/股票报价 */
  function official(E, c) {
    try {
      if (E.fx18 && E.fx18.ready) {
        var bk = E.fx18.book && E.fx18.book[c.cls === 'sp' ? 'sp:' + c.code : c.code];
        if (bk && bk.mid) return num(bk.mid);
      }
      if (c.cls === 'stk') {
        var s = E.stk && E.stk[c.code];
        if (s && s.price) return num(s.price);
        return 1000;
      }
      if (c.cls === 'sp' && E.spot18Price) {
        var sp = num(E.spot18Price(c.code));
        if (sp) return sp;
      }
      var cm = E.cm && E.cm[c.code];
      if (cm && cm.spot) return num(cm.spot);
      var d = root.BAKER_DATA && root.BAKER_DATA.COMMODITIES;
      if (d && d[c.code] && d[c.code].base) return num(d[c.code].base);
    } catch (e) { }
    return 100;
  }

  function ensure(E) {
    if (E.k193 && E.k193.bars) return E.k193;
    var K = E.k193 = { t: 0, px: {}, bars: {}, seq: 0, dirty: 0 };
    CODES.forEach(function (c) {
      K.px[c.code] = official(E, c);
      K.bars[c.code] = [];
    });
    if (typeof E.turn === 'number' && E.turn > 1) K.t = (E.turn - 1) * DAY;
    load(E);
    return K;
  }

  function load(E) {
    try {
      var raw = root.localStorage && localStorage.getItem(STORE);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      if (typeof o.t === 'number' && o.t >= 0) E.k193.t = o.t;
      if (o.px) CODES.forEach(function (c) { if (num(o.px[c.code])) E.k193.px[c.code] = num(o.px[c.code]); });
      if (o.bars) CODES.forEach(function (c) {
        var h = o.bars[c.code];
        if (h && h.length) E.k193.bars[c.code] = h.slice(-CAP);
      });
    } catch (e) { }
  }

  function save(E) {
    try {
      var K = E.k193; if (!K) return;
      var bars = {};
      CODES.forEach(function (c) { bars[c.code] = (K.bars[c.code] || []).slice(-CAP); });
      localStorage.setItem(STORE, JSON.stringify({ v: 2, t: K.t, px: K.px, bars: bars }));
      K.dirty = 0;
    } catch (e) { }
  }

  /* 一根基础蜡烛的宽度：跨度越大越粗，避免一天塞 480 根 */
  function widthFor(span) {
    if (span <= 2) return 1;
    if (span <= 120) return 1;      // 两小时内保留 1 分钟粒度
    if (span <= 480) return 5;      // 一天用 5 分钟
    if (span <= 1440) return 60;
    return 240;
  }

  /* 生成一段区间的蜡烛；from/to 为分钟索引 */
  function gen(E, c, from, to, w) {
    var K = E.k193;
    var base = official(E, c);
    var px = K.px[c.code] || base;
    var h = K.bars[c.code] || (K.bars[c.code] = []);
    var steps = Math.max(2, Math.min(24, Math.round(w / 2) + 2));
    var t = from;
    while (t < to) {
      var ww = Math.min(w, to - t);
      var o = px, hi = px, lo = px, v = 0;
      var startPx = px;                                  // 本段起价，用来把整段走成一条趋势
      var segDelta = Math.abs(base - startPx);           // 本段真正的行情幅度
      var amp = segDelta * 0.55 + (base || 1) * 0.00005 * Math.sqrt(ww);
      var stepAmp = amp / Math.sqrt(Math.max(1, steps));
      var maxMove = (base || 1) * 0.0022;                // 一根最多走 0.22%
      for (var i = 0; i < steps; i++) {
        var want = startPx + (base - startPx) * ((i + 1) / steps);   // 段内目标价（线性过渡）
        var pull = (want - px) * 0.45;
        if (pull > maxMove) pull = maxMove;
        if (pull < -maxMove) pull = -maxMove;
        px = px + pull + (rnd(E) - 0.5) * 2 * stepAmp;
        if (px < 0.01) px = 0.01;
        if (px > hi) hi = px;
        if (px < lo) lo = px;
        v += Math.max(1, Math.round(rnd(E) * 26 + ww * 0.6));
      }
      h.push({ t: t, w: ww, o: r2(o), h: r2(hi), l: r2(lo), c: r2(px), v: v });
      if (h.length > CAP) h.shift();
      t += ww;
    }
    K.px[c.code] = px;
    return h;
  }

  /* 推进若干分钟（实时 tick / 手动推进共用） */
  function advanceMinutes(E, mins) {
    var K = ensure(E);
    var left = Math.max(0, Math.round(mins));
    var guard = 0;
    while (left > 0 && guard++ < 5000) {
      var dayEnd = Math.floor(K.t / DAY) * DAY + DAY;
      var span = Math.min(left, dayEnd - K.t);
      var w = widthFor(span);
      CODES.forEach(function (c) { gen(E, c, K.t, K.t + span, w); });
      K.t += span;
      K.seq += 1;
      K.dirty += CODES.length;
      left -= span;
    }
    if (K.dirty > 60) save(E);
    if (E.fx18Micro) { try { E.fx18Micro(); } catch (e) { } }
    root.__k193dirty = (root.__k193dirty || 0) + 1;
    return K;
  }

  function stepMinutes() {
    var sp = (root.__rt && root.__rt.speed) || 1;
    return SPEED_MIN[sp] || 1;
  }

  /* 聚合到目标周期：按 floor(t / np) 分桶（同一桶内的粗蜡烛直接并入） */
  function aggregate(E, code, tf) {
    var K = ensure(E);
    var np = TFS[tf] || 1;
    var h = K.bars[code] || [];
    if (!h.length) return [];
    if (np <= 1) return h.slice(-CAP);
    var out = [];
    var cur = null, bucket = -1;
    for (var i = 0; i < h.length; i++) {
      var c = h[i];
      var b = Math.floor(c.t / np);
      if (b !== bucket) {
        bucket = b;
        cur = { t: b * np, w: np, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v };
        out.push(cur);
      } else {
        if (c.h > cur.h) cur.h = c.h;
        if (c.l < cur.l) cur.l = c.l;
        cur.c = c.c;
        cur.v += c.v;
      }
    }
    return out;
  }

  /* 时间格式化：分钟索引 → D03 09:45 */
  function fmt(t) {
    t = Math.max(0, Math.floor(t));
    var day = Math.floor(t / DAY) + 1;
    var mm = (t % DAY) + OPEN_MIN;
    var hh = Math.floor(mm / 60), mi = mm % 60;
    return 'D' + String(day).padStart(2, '0') + ' ' + String(hh).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
  }
  function fmtShort(t) {
    t = Math.max(0, Math.floor(t));
    var day = Math.floor(t / DAY) + 1;
    var mm = (t % DAY) + OPEN_MIN;
    return 'D' + String(day).padStart(2, '0') + ' ' + String(Math.floor(mm / 60)).padStart(2, '0') + ':' + String(mm % 60).padStart(2, '0');
  }

  var p193 = {
    OPEN_MIN: OPEN_MIN, MIN_PER_DAY: DAY, CAP: CAP, CODES: CODES, INDEX: INDEX,
    TFS: TFS, TFLIST: TFLIST, SPEED_MIN: SPEED_MIN,
    fmt: fmt, fmtShort: fmtShort, official: official, widthFor: widthFor,
    aggregate: function (E, code, tf) { return aggregate(E || root.__baker, code, tf); },
    step: stepMinutes,
    advanceMinutes: function (E, m) { return advanceMinutes(E || root.__baker, m); },
    save: function (E) { save(E || root.__baker); }
  };
  root.BakerK193 = p193;

  P.k193init = function () { return ensure(this); };
  P.k193Minutes = function (m) { return advanceMinutes(this, m === undefined ? stepMinutes() : m); };
  P.k193Aggregate = function (code, tf) { return aggregate(this, code, tf); };
  P.k193Official = function (code) {
    var c = INDEX[code] || { code: code, cls: 'cm' };
    return official(this, c);
  };
  P.k193Save = function () { return save(this); };

  /* 实时 tick：时间流动时按倍速推进分钟 */
  var baseTick = P.tick;
  if (typeof baseTick === 'function') {
    P.tick = function () {
      var r = baseTick.apply(this, arguments);
      try {
        ensure(this);
        var rt = root.__rt;
        if (rt && rt.on) {
          if (!rt.paused) advanceMinutes(this, stepMinutes());
        } else {
          advanceMinutes(this, Math.min(5, stepMinutes()));
        }
      } catch (e) { }
      return r;
    };
  }

  /* 手动推进：补到当天收盘，保证日线完整 */
  var baseAdv = P.advance;
  if (typeof baseAdv === 'function') {
    P.advance = function () {
      var r = baseAdv.apply(this, arguments);
      try {
        ensure(this);
        var K = this.k193;
        var dayEnd = Math.floor(K.t / DAY) * DAY + DAY;
        if (dayEnd > K.t) advanceMinutes(this, dayEnd - K.t);
        save(this);
      } catch (e) { }
      return r;
    };
  }

  /* 存档：serialize 返回 JSON 字符串，这里先解析再挂 k193；读档走静态 Engine.fromJSON */
  function packK(E) {
    var K = E && E.k193; if (!K) return null;
    var bars = {};
    CODES.forEach(function (c) { bars[c.code] = (K.bars[c.code] || []).slice(-900); });
    return { t: K.t, px: K.px, bars: bars };
  }
  function unpackK(E, src) {
    if (!E || !src || !src.bars) return;
    var K = ensure(E);
    if (num(src.t)) K.t = num(src.t);
    if (src.px) CODES.forEach(function (c) { if (num(src.px[c.code])) K.px[c.code] = num(src.px[c.code]); });
    CODES.forEach(function (c) {
      var h = src.bars[c.code];
      if (h && h.length) K.bars[c.code] = h.slice(-CAP);
    });
    root.__k193dirty = (root.__k193dirty || 0) + 1;
  }

  if (typeof P.serialize === 'function') {
    var baseSer = P.serialize;
    P.serialize = function () {
      var out = baseSer.apply(this, arguments);
      try {
        var pack = packK(this);
        if (!pack) return out;
        var o = (typeof out === 'string') ? JSON.parse(out) : (out || {});
        o.k193 = pack;
        return JSON.stringify(o);
      } catch (e) { return out; }
    };
  }

  var baseFromJSON = Engine.fromJSON;
  if (typeof baseFromJSON === 'function') {
    Engine.fromJSON = function (json) {
      var e = baseFromJSON.apply(this, arguments);
      try {
        var d = (typeof json === 'string') ? JSON.parse(json) : json;
        if (e && d && d.k193) unpackK(e, d.k193);
      } catch (err) { }
      return e;
    };
  }

  root.BakerK193.pack = packK;
  root.BakerK193.unpack = unpackK;
})(typeof window !== 'undefined' ? window : globalThis);