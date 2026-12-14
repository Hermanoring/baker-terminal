/* ===== BAKER TERMINAL · v19.10 年鉴（跨局 meta） =====
 * 每 50 回合（季度）往 localStorage 记一条年鉴；跨局保留。
 * 每条年鉴给下一局一点起始现金（上限 +10%），算是 NG+ 的雏形。
 */
(function (root) {
  'use strict';
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.i1100init) return;

  var KEY = 'baker.annals.v1';
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  function loadAll() {
    try {
      var raw = root.localStorage.getItem(KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveAll(arr) {
    try { root.localStorage.setItem(KEY, JSON.stringify(arr.slice(-40))); } catch (e) { }
  }

  P.i1100init = function () {
    if (this.i1100) return this.i1100;
    this.i1100 = { last: 0, runs: loadAll().length, thisRun: null };
    return this.i1100;
  };

  P.i1100List = function () { return loadAll(); };

  /* 起始奖金：最多 +10% */
  P.i1100Bonus = function () {
    var n = loadAll().length;
    return Math.min(0.10, n * 0.02);
  };

  P.i1100Record = function () {
    var st = this.i1100init();
    var eq = 0;
    try { eq = this.equity ? this.equity() : (this.cash || 0); } catch (e) { eq = this.cash || 0; }
    var acc = null;
    try {
      var c = (this.i19 && this.i19.stats) || {};
      if ((c.hit || 0) + (c.miss || 0) > 0) acc = c.hit / (c.hit + c.miss);
    } catch (e) { }
    var rec = {
      ts: Date.now(),
      turn: this.turn || 1,
      eq: Math.round(eq),
      cash: Math.round(this.cash || 0),
      rep: (this.i196 && this.i196.rep) || null,
      suspect: this.i197 ? (this.i197.exposed || []).length : null,
      acc: acc === null ? null : Math.round(acc * 1000) / 1000,
      mode: this.mode || 'complex'
    };
    var all = loadAll();
    all.push(rec);
    saveAll(all);
    st.last = this.turn;
    st.runs = all.length;
    st.thisRun = rec;
    return rec;
  };

  P.i1100Tick = function () {
    var st = this.i1100init();
    if (!st.last) st.last = 0;
    if (this.turn && this.turn - st.last >= 50) {
      st.last = this.turn;
      try { return this.i1100Record(); } catch (e) { }
    }
    return null;
  };

  var _adv = P.advance;
  if (_adv) {
    P.advance = function () {
      var r = _adv.apply(this, arguments);
      try {
        var rec = this.i1100Tick();
        if (rec && this.log) this.log.unshift({ turn: this.turn, text: '年鉴：第 ' + (this.i1100.runs) + ' 条已归档（净值 ' + rec.eq + '）' });
      } catch (e) { }
      return r;
    };
  }

  /* 起始奖金：在 init 之后补一次 */
  var _init = P.init;
  if (_init) {
    P.init = function () {
      var r = _init.apply(this, arguments);
      try {
        var b = this.i1100Bonus();
        if (b > 0) {
          var add = Math.round(200000 * b);
          this.cash += add;
          if (this.log) this.log.unshift({ turn: 1, text: '年鉴加成：起始现金 +' + add + '（共 ' + this.i1100List().length + ' 条年鉴）' });
        }
      } catch (e) { }
      return r;
    };
  }
})(window);
