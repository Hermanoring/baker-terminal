/* Baker Terminal v19.1 — K 线实时引擎（重写）
 * 时间模型（游戏时间）：1 天 = 480 分钟（09:00–17:00）；每根蜡烛记录起始分钟 t 与宽度 w（分钟）。
 * - 实时模式：每档倍速决定一根基础蜡烛的时间宽度 = SPEED_TF 周期分钟（1×=1m / 2×=5m / 4×=15m / 6×=1H / 8×=4H），
 *   即每个实时 tick 恰好落下一根该周期的蜡烛 —— 每一档都能看到 K 线在动。
 * - 回合制：每次推进补齐到当天收盘（480 分钟），用 5 分钟蜡烛填充，切 1m/5m/15m/1H/4H 都能看到完整日线。
 * - 聚合按时间桶（floor(t/周期)）合并，大小周期都能用；历史单独存 localStorage，不胀主存档。
 * - 引擎侧驱动（v18k 自己挂钩 P.tick / P.advance），面板只负责画，不打开行情页也在积累。
 */
(function (root) {
  'use strict';
  var Engine = root.BakerEngine;
  if (!Engine) return;
  var P = Engine.prototype;

  var CODES = [
    { code: 'TSE.GLD', name: '赤金', cls: 'cm' },
    { code: 'TPE.ING', name: '源石锭', cls: 'cm' },
    { code: 'SPOT.AU', name: '赤金条', cls: 'sp' },
    { code: 'SPOT.PT', name: '铂锭', cls: 'sp' },
    { code: 'RHODES', name: '罗德岛', cls: 'stk' }
  ];
  var TFS = { '1m': 1, '5m': 5, '15m': 15, '1H': 60, '4H': 240 };
  var SPEED_TF = { 1: '1m', 2: '5m', 4: '15m', 6: '1H', 8: '4H' };
  var MIN_PER_DAY = 480;       // 09:00 → 17:00
  var OPEN_MIN = 9 * 60;       // 09:00
  var CAP = 2600;              // 每品种蜡烛上限
  var TURN_STEP = 5;           // 回合制补线粒度（分钟/根）
  var MICRO_MS = 650;

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  function gauss(E) { return (E.rand() + E.rand() + E.rand() - 1.5) * 1.6; }
  function round2(v) { return Math.round(v * 100) / 100; }
  function key(E) {
    var ns = (root.BakerSave && root.BakerSave.NS) ? root.BakerSave.NS : 'v19k';
    return 'baker.v18k.' + ns;
  }
  function speedStep() {
    var sp = (root.__rt && root.__rt.speed) || 1;
    return TFS[SPEED_TF[sp]] || 1;
  }

  function official(E, c) {
    try {
      if (E.fx18 && E.fx18.ready) {
        var bk = E.fx18.book[c.cls === 'sp' ? 'sp:' + c.code : c.code];
        if (bk && bk.mid) return bk.mid;
      }
      if (c.cls === 'stk') {
        var s = E.stk && E.stk[c.code];
        return s ? num(s.price) : 1000;
      }
      if (c.cls === 'sp') return num(E.spot18Price(c.code)) || 100;
      var cm = E.cm && E.cm[c.code];
      return cm ? num(cm.spot) : 100;
    } catch (e) { return 100; }
  }

  function ensure(E) {
    if (E.kline18 && E.kline18.hist) return E.kline18;
    var K = E.kline18 = { px: {}, base: {}, hist: {}, t: 0, tf: 'auto', seq: 0, dirty: 0 };
    CODES.forEach(function (c) {
      var px = official(E, c);
      K.px[c.code] = px; K.base[c.code] = px; K.hist[c.code] = [];
    });
    loadHist(E);
    return K;
  }

  function loadHist(E) {
    try {
      var raw = root.localStorage && localStorage.getItem(key(E));
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || !o.hist) return;
      CODES.forEach(function (c) {
        var h = o.hist[c.code];
        if (h && h.length) E.kline18.hist[c.code] = h.slice(-CAP);
      });
      if (typeof o.t === 'number' && o.t > 0) E.kline18.t = o.t;
      if (typeof o.seq === 'number') E.kline18.seq = o.seq;
    } catch (e) { }
  }

  function saveHist(E) {
    try {
      var K = E.kline18; if (!K) return;
      var hist = {};
      CODES.forEach(function (c) { hist[c.code] = (K.hist[c.code] || []).slice(-CAP); });
      localStorage.setItem(key(E), JSON.stringify({ hist: hist, t: K.t, seq: K.seq }));
      K.dirty = 0;
    } catch (e) { }
  }

  P.kline18init = function () { return ensure(this); };
  P.kline18Save = function () { saveHist(this); };
  P.kline18Step = function () { return speedStep(); };

  /* 生成一根宽度 w 分钟的蜡烛：在官方价附近做带回归的随机游走 */
  function makeCandle(E, K, c, w, startPx, t0) {
    var base = official(E, c);
    var px = startPx || (K.px[c.code] || base);
    var vol = (E.diff === 'admin' ? 0.0018 : E.diff === 'daa' ? 0.0030 : 0.0024) * Math.sqrt(w);
    var o = px, hi = px, lo = px, v = 0;
    var sub = Math.min(24, Math.max(4, w));
    for (var i = 0; i < sub; i++) {
      px = px * (1 + gauss(E) * vol);
      var dev = px / base - 1;
      if (Math.abs(dev) > 0.05) px = base * (1 + Math.sign(dev) * 0.05);
      px = px + (base - px) * (0.02 / sub);
      if (px < 0.01) px = 0.01;
      hi = Math.max(hi, px); lo = Math.min(lo, px);
      v += Math.max(1, Math.round(E.rand() * 40));
    }
    var candle = { t: (t0 === undefined ? K.t : t0), w: w, o: round2(o), h: round2(hi), l: round2(lo), c: round2(px), v: v };
    var h = K.hist[c.code] || (K.hist[c.code] = []);
    h.push(candle);
    if (h.length > CAP) h.shift();
    K.px[c.code] = px;
    return candle;
  }

  /* 实时 / 手动推进：推进一根（或若干）当前倍速宽度的蜡烛（5 品种共用同一时间戳） */
  P.kline18Micro = function (wIn) {
    var E = this, K = ensure(E);
    var w = wIn || speedStep();
    var t0 = K.t;
    CODES.forEach(function (c) {
      var start = K.px[c.code] || official(E, c);
      makeCandle(E, K, c, w, start, t0);
    });
    K.t = t0 + w;
    K.seq += 1;
    K.dirty += CODES.length;
    if (K.dirty >= 25) saveHist(E);
    if (E.fx18Micro) { try { E.fx18Micro(); } catch (e) { } }
    return K;
  };

  /* 回合制：把当天剩余分钟补成 5 分钟蜡烛，保证切任何周期都有日线 */
  function fillToDayEnd(E) {
    var K = ensure(E);
    var end = Math.floor(K.t / MIN_PER_DAY) * MIN_PER_DAY + MIN_PER_DAY;
    var guard = 0;
    while (K.t < end && guard++ < 200) {
      var w = Math.min(TURN_STEP, end - K.t);
      var t0 = K.t;
      CODES.forEach(function (c) {
        var start = K.px[c.code] || official(E, c);
        makeCandle(E, K, c, w, start, t0);
      });
      K.t = t0 + w;
      K.seq += 1;
    }
    K.dirty += 1;
    if (K.seq % 50 === 0) saveHist(E);
    return K;
  }

  /* 实时 tick 追加：engine6 的 tick 每 8 次推进一天，这里只补 K 线时间 */
  var baseTick19k = P.tick;
  if (typeof baseTick19k === 'function') {
    P.tick = function () {
      var r = baseTick19k.apply(this, arguments);
      try {
        if (!this.kline18) this.kline18init();
        if (root.__rt && root.__rt.on) {
          if (!root.__rt.paused) this.kline18Micro(speedStep());
        } else if (!root.__rt) {
          this.kline18Micro(1);
        }
      } catch (e) { }
      return r;
    };
  }

  /* 回合推进：补齐当天日线并落盘 */
  var baseAdv19k = P.advance;
  P.advance = function () {
    var r = baseAdv19k.apply(this, arguments);
    try {
      if (!this.kline18) this.kline18init();
      fillToDayEnd(this);
      saveHist(this);
    } catch (e) { }
    return r;
  };

  /* 聚合：按时间桶 floor(t/周期) 合并，包含最后一根未走完的蜡烛 */
  function aggregate(E, code, np) {
    var K = ensure(E);
    var h = K.hist[code] || [];
    if (np <= 1) {
      return h.map(function (c) { return { t: c.t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v }; });
    }
    var out = [];
    var bucket = -1, cur = null;
    h.forEach(function (c) {
      var b = Math.floor(c.t / np);
      if (b !== bucket) {
        bucket = b;
        cur = { t: b * np, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v };
        out.push(cur);
      } else {
        cur.h = Math.max(cur.h, c.h);
        cur.l = Math.min(cur.l, c.l);
        cur.c = c.c;
        cur.v += c.v;
      }
    });
    return out;
  }

  function tfN(tf) { return TFS[tf] || 1; }

  /* 时间轴：t = 游戏分钟（0 = 第 1 天 09:00） */
  function fmtT(t) {
    t = Math.max(0, Math.floor(t));
    var day = Math.floor(t / MIN_PER_DAY) + 1;
    var mm = (t % MIN_PER_DAY) + OPEN_MIN;     // 09:00 起
    var hh = Math.floor(mm / 60), mi = mm % 60;
    return 'D' + String(day).padStart(2, '0') + ' ' + String(hh).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
  }

  /* 视口区间描述（面板底部用） */
  function fmtRange(first, last, w) {
    if (!first) return '—';
    return fmtT(first.t) + ' → ' + fmtT((last.t || 0) + (w || 1));
  }

  root.BakerKline = {
    CODES: CODES, TFS: TFS, SPEED_TF: SPEED_TF,
    ensure: function (E) { return ensure(E); },
    aggregate: function (E, code, tf) { return aggregate(E, code, tfN(tf)); },
    fmtT: fmtT, fmtRange: fmtRange,
    save: function (E) { saveHist(E); },
    micro: function (E, w) { return E.kline18Micro(w); },
    step: speedStep,
    fill: function (E) { return fillToDayEnd(E); },
    MIN_PER_DAY: MIN_PER_DAY, MICRO_MS: MICRO_MS, MAX: CAP
  };
})(typeof window !== 'undefined' ? window : globalThis);
