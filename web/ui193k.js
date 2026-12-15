/* BAKER TERMINAL · v19.21 行情面板（K 线 / 分时）
 * v19.21 改造：K 线主视图的绘制/交互驱动换成 KlineEngine（exp-kline-engine.js），
 * 数据仍由 BakerK193 生成/聚合（v193k.js 不动）；时间流动推进走引擎的 pushBar 增量模式，
 * 不再每帧整表重绘。分时视图保留旧 Canvas 折线实现。
 * 对外接口保持：window.BakerKlineUI = { render, act, state, version, draw, chart? }
 */
(function (root) {
  'use strict';
  var w = root, doc = root.document;
  function kk() { return w.BakerK193; }
  function E() { return w.__baker; }
  function n(v, d) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    var m = d === undefined ? 2 : d;
    return v.toLocaleString('zh-CN', { minimumFractionDigits: m, maximumFractionDigits: m });
  }
  function pane() { return doc.getElementById('pane-kline'); }
  function visible() {
    var p = pane();
    return !!p && !p.classList.contains('hide') && p.offsetParent !== null;
  }

  var S = {
    code: 'TSE.GLD',
    view: 'k',          // k | line
    tf: '15m',
    off: 0,             // 从最新往左偏移多少根（由引擎 state.offset 同步）
    bars: 110,          // 可视根数（由引擎 state.visible 同步）
    hover: -1,          // 悬停索引（由引擎 hoverIndex 同步）
    ind: true,          // MA / 量
    drag: null          // 兼容旧字段（引擎内部处理拖拽）
  };

  function codes() { var M = kk(); return (M && M.CODES) || []; }
  function tfList() { var M = kk(); return (M && M.TFLIST) || ['1m', '5m', '15m', '1H', '1D']; }

  /* ── 引擎状态 ── */
  var chart = null, chartCv = null, chartKey = '';
  var fedBars = [], curAll = [], raf = null;

  function destroyChart() {
    if (chart) { try { chart.destroy(); } catch (e) { } chart = null; }
    chartCv = null;
    chartKey = '';
    fedBars = [];
  }

  function snapshot(arr) {
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var x = arr[i];
      out.push({ t: x.t, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v });
    }
    return out;
  }
  function sameBar(a, b) {
    return a && b && a.t === b.t && a.o === b.o && a.h === b.h && a.l === b.l && a.c === b.c && a.v === b.v;
  }

  function ensureChart() {
    var cv = doc.getElementById('k193cv');
    if (!cv) return null;
    if (chart && chartCv === cv) return chart;
    var KE = w.KlineEngine;
    if (!KE || typeof KE.Chart !== 'function') return null;
    if (chart) { try { chart.destroy(); } catch (e) { } chart = null; }
    chartCv = cv;
    var M = kk();
    chart = new KE.Chart(cv, {
      capacity: 4096,
      ma: [5, 10, 20],
      ema: [12, 26],
      intervalMs: Math.max(1, (M && M.TFS && M.TFS[S.tf]) || 1) * 60000,
      showMA: S.ind,
      showEMA: false,
      showVol: S.ind,
      barSpacing: 9,
      fmtTime: function (t) { var MM = kk(); return MM ? MM.fmt(t) : String(t); }
    });
    chart.on('state', function (st) {
      S.off = st.offset;
      S.hover = (st.hovering && st.hoverIndex >= 0) ? st.hoverIndex : -1;
      try { S.bars = Math.max(1, chart.getStats().visible || 1); } catch (e) { }
      updateInfo();
    });
    chart.on('render', function () {
      if (!chart) return;
      S.off = chart.state.offset;
      S.hover = (chart.state.hovering && chart.state.hoverIndex >= 0) ? chart.state.hoverIndex : -1;
      S.bars = Math.max(1, chart.getStats().visible || 1);
      updateInfo();
    });
    return chart;
  }

  /* 数据同步：时间流动/推进走 pushBar 增量；换标的/周期/视图或历史被改写才 setBars 整表替换 */
  function syncBars(all) {
    if (!chart) return;
    var key = S.code + '|' + S.tf;
    if (key !== chartKey) {
      var M = kk();
      chart.setInterval(Math.max(1, (M && M.TFS && M.TFS[S.tf]) || 1) * 60000);
      chart.setBars(all);
      chartKey = key;
      fedBars = snapshot(all);
      S.off = 0; S.hover = -1;
      return;
    }
    var old = fedBars;
    if (!old.length && !all.length) return;
    if (all.length < old.length) {
      chart.setBars(all);
      fedBars = snapshot(all);
      return;
    }
    var d = -1, i, minLen = Math.min(all.length, old.length);
    for (i = 0; i < minLen; i++) { if (!sameBar(all[i], old[i])) { d = i; break; } }
    if (d < 0 && all.length === old.length) return;
    if (d < 0) d = minLen;
    if (d < old.length - 1) {
      /* 历史中段被改写：整表重建（时间流动只追加/改末根，不会走到这里） */
      chart.setBars(all);
      fedBars = snapshot(all);
      return;
    }
    for (i = d; i < all.length; i++) chart.pushBar(all[i]);
    fedBars = snapshot(all);
  }

  function updateInfo() {
    var M = kk();
    var info = doc.getElementById('k193info');
    var foot = doc.getElementById('k193foot');
    if (!info || !foot) return;
    var all = curAll;
    if (!all || !all.length) { info.textContent = '—'; if (M) foot.textContent = '—'; return; }
    var lastC = all[all.length - 1];
    if (S.view === 'line') {
      var chgL = lastC.o ? (lastC.c / lastC.o - 1) * 100 : 0;
      info.innerHTML = '<span class="dim">最新 ' + M.fmt(lastC.t) + '</span>'
        + '<b class="' + (chgL >= 0 ? 'up' : 'downv') + '">' + n(lastC.c) + '</b>'
        + '<span class="' + (chgL >= 0 ? 'up' : 'downv') + '">' + (chgL >= 0 ? '+' : '') + chgL.toFixed(2) + '%</span>'
        + '<span class="dim">分时 · 1 分钟</span>'
        + '<span class="dim">第 1–' + all.length + ' / ' + all.length + ' 根</span>';
    } else if (S.hover >= 0 && S.hover < all.length) {
      var ch = all[S.hover];
      var chg = ch.o ? (ch.c / ch.o - 1) * 100 : 0;
      info.innerHTML = '<span class="dim">' + M.fmt(ch.t) + '</span>'
        + '<b>开 ' + n(ch.o) + '</b><b>高 ' + n(ch.h) + '</b><b>低 ' + n(ch.l) + '</b><b>收 ' + n(ch.c) + '</b>'
        + '<b class="' + (chg >= 0 ? 'up' : 'downv') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%</b>'
        + '<span class="dim">量 ' + (ch.v || 0) + '</span>';
    } else {
      var chg2 = lastC.o ? (lastC.c / lastC.o - 1) * 100 : 0;
      var from = 1, end = all.length;
      if (chart) {
        try { var rg = chart._visibleRange(); from = Math.min(all.length, rg.from + 1); end = Math.min(all.length, rg.to + 1); } catch (e) { }
      }
      info.innerHTML = '<span class="dim">最新 ' + M.fmt(lastC.t) + '</span>'
        + '<b class="' + (chg2 >= 0 ? 'up' : 'downv') + '">' + n(lastC.c) + '</b>'
        + '<span class="' + (chg2 >= 0 ? 'up' : 'downv') + '">' + (chg2 >= 0 ? '+' : '') + chg2.toFixed(2) + '%</span>'
        + '<span class="dim">' + S.tf + ' · ' + (M.TFS[S.tf] || 1) + ' 分钟/根</span>'
        + '<span class="dim">第 ' + from + '–' + end + ' / ' + all.length + ' 根</span>';
    }
    foot.innerHTML = '<span class="dim">已收录 ' + all.length + ' 根 · 时间跨度 ' + M.fmt(all[0] ? all[0].t : 0)
      + ' → ' + M.fmt(all[all.length - 1] ? all[all.length - 1].t : 0) + '</span>'
      + '<span class="dim">拖动左右平移 · 滚轮缩放 · 双击回到最新 · 空格 暂停/继续时间流动</span>';
  }

  /* ── 壳层（DOM 结构沿用 v19.3，测试依赖这些 id/按钮） ── */
  function shell() {
    var p = pane(); if (!p) return;
    if (p.getAttribute('data-k193') === '1') return;
    p.setAttribute('data-k193', '1');
    var chips = codes().map(function (c) {
      return '<button class="k193-chip' + (S.code === c.code ? ' on' : '') + '" data-act="kl-code" data-c="' + c.code + '">' + c.name + '</button>';
    }).join('');
    var tfs = tfList().map(function (tf) {
      return '<button class="k193-chip" data-act="kl-tf" data-tf="' + tf + '">' + tf + '</button>';
    }).join('');
    p.innerHTML =
      '<div class="k193-head">'
      + '<div class="k193-codes">' + chips + '</div>'
      + '<div class="k193-row">'
      + '<span class="k193-seg">'
      + '<button class="k193-chip' + (S.view === 'k' ? ' on' : '') + '" data-act="kl-view" data-v="k">K 线</button>'
      + '<button class="k193-chip' + (S.view === 'line' ? ' on' : '') + '" data-act="kl-view" data-v="line">分时</button>'
      + '</span>'
      + '<span class="k193-tfs">' + tfs + '</span>'
      + '<span class="k193-tools">'
      + '<button class="k193-chip' + (S.ind ? ' on' : '') + '" data-act="kl-ind">MA/量</button>'
      + '<button class="k193-chip" data-act="kl-zoom" data-d="1">＋</button>'
      + '<button class="k193-chip" data-act="kl-zoom" data-d="-1">－</button>'
      + '<button class="k193-chip" data-act="kl-last">最新</button>'
      + '</span></div>'
      + '<div class="k193-info" id="k193info">—</div>'
      + '</div>'
      + '<div class="k193-body"><canvas id="k193cv"></canvas></div>'
      + '<div class="k193-foot" id="k193foot">—</div>';
    mark();
  }

  function mark() {
    var p = pane(); if (!p) return;
    [].forEach.call(p.querySelectorAll('[data-act="kl-code"]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-c') === S.code);
    });
    [].forEach.call(p.querySelectorAll('[data-act="kl-tf"]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tf') === S.tf);
      b.style.display = S.view === 'k' ? '' : 'none';
    });
    [].forEach.call(p.querySelectorAll('[data-act="kl-view"]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === S.view);
    });
    var ib = p.querySelector('[data-act="kl-ind"]');
    if (ib) ib.classList.toggle('on', S.ind);
  }

  function series() {
    var e = E(), M = kk();
    if (!e || !M) return { bars: [], tf: S.tf };
    if (S.view === 'line') {
      var all = M.aggregate(e, S.code, '1m');
      if (!all.length) return { bars: [], tf: '1m' };
      var last = all[all.length - 1];
      var day = Math.floor(last.t / M.MIN_PER_DAY);
      var out = all.filter(function (c) { return Math.floor(c.t / M.MIN_PER_DAY) === day; });
      return { bars: out, tf: '1m', day: day + 1 };
    }
    return { bars: M.aggregate(e, S.code, S.tf), tf: S.tf };
  }

  /* ── 分时：保留旧折线实现（K 线主视图已交由 KlineEngine） ── */
  function drawLine(cv, sd) {
    destroyChart();
    var all = sd.bars || [];
    curAll = all;
    var box = cv.parentNode;
    var W = Math.max(260, box.clientWidth || 300);
    var H = Math.max(220, box.clientHeight || 320);
    var dpr = w.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
    }
    var g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    var M = kk();
    if (!all.length) {
      g.fillStyle = '#5b6b7c'; g.font = '12px ui-monospace,monospace';
      g.fillText('暂无行情数据，推进一步后自动生成', 14, 28);
      updateInfo();
      return;
    }
    var padL = 8, padR = 58, padT = 8, padB = 22;
    var volH = S.ind ? Math.round((H - padT - padB) * 0.22) : 0;
    var ph = H - padT - padB - volH - (volH ? 8 : 0);
    var bars = all.length;
    var cw = (W - padL - padR) / bars;
    var hi = -Infinity, lo = Infinity;
    all.forEach(function (c) { if (c.h > hi) hi = c.h; if (c.l < lo) lo = c.l; });
    if (!isFinite(hi) || hi === lo) { hi = hi + 1; lo = lo - 1; }
    var padV = (hi - lo) * 0.08; hi += padV; lo -= padV;
    function yp(v) { return padT + (hi - v) / (hi - lo) * ph; }
    function xp(i) { return padL + (i + 0.5) * cw; }
    g.strokeStyle = 'rgba(120,150,180,.12)'; g.lineWidth = 1;
    g.font = '10px ui-monospace,monospace';
    for (var k = 0; k <= 4; k++) {
      var v = lo + (hi - lo) * k / 4, y = yp(v);
      g.beginPath(); g.moveTo(padL, y); g.lineTo(W - padR, y); g.stroke();
      g.fillStyle = '#6b7f92'; g.textAlign = 'left';
      g.fillText(n(v, v > 1000 ? 0 : 2), W - padR + 6, y + 3);
    }
    var first = all[0].o;
    g.beginPath();
    all.forEach(function (c, i) {
      var y = yp(c.c), x = xp(i);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.strokeStyle = '#4aa8ff'; g.lineWidth = 1.4; g.stroke();
    g.lineTo(xp(all.length - 1), padT + ph);
    g.lineTo(xp(0), padT + ph);
    g.closePath();
    g.fillStyle = 'rgba(74,168,255,.10)'; g.fill();
    g.strokeStyle = 'rgba(120,150,180,.35)'; g.setLineDash([4, 4]);
    g.beginPath(); g.moveTo(padL, yp(first)); g.lineTo(W - padR, yp(first)); g.stroke();
    g.setLineDash([]);
    if (S.ind && volH) {
      var vmax = 1;
      all.forEach(function (c) { if (c.v > vmax) vmax = c.v; });
      var vTop = padT + ph + 8;
      all.forEach(function (c, i) {
        var x = xp(i), h2 = (c.v / vmax) * (volH - 2);
        g.fillStyle = 'rgba(120,150,180,.35)';
        g.fillRect(x - Math.max(1, cw * 0.33), vTop + (volH - 2 - h2), Math.max(1, cw * 0.66), h2);
      });
    }
    var lastC = all[all.length - 1];
    g.strokeStyle = 'rgba(200,220,240,.35)'; g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(padL, yp(lastC.c)); g.lineTo(W - padR, yp(lastC.c)); g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(12,20,28,.9)';
    g.fillRect(W - padR, yp(lastC.c) - 8, padR, 16);
    g.fillStyle = '#dfe8f2'; g.textAlign = 'left';
    g.fillText(n(lastC.c, lastC.c > 1000 ? 0 : 2), W - padR + 4, yp(lastC.c) + 4);
    g.fillStyle = '#5b6b7c'; g.textAlign = 'center';
    var stepLab = Math.max(1, Math.round(all.length / 5));
    for (var i2 = 0; i2 < all.length; i2 += stepLab) {
      if (M) g.fillText(M.fmtShort(all[i2].t), xp(i2), H - 6);
    }
    S.hover = -1; S.off = 0; S.bars = all.length;
    updateInfo();
  }

  function draw() {
    var cv = doc.getElementById('k193cv');
    if (!cv) return;
    var e = E();
    if (S.view === 'line') {
      var sd = series();
      drawLine(cv, sd);
      return;
    }
    var KE = w.KlineEngine;
    if (!KE || typeof KE.Chart !== 'function') {
      if (!draw._warned) { draw._warned = true; try { console.warn('BakerKlineUI: KlineEngine 未加载'); } catch (e2) { } }
      return;
    }
    var M = kk();
    var all = series().bars || [];
    curAll = all;
    if (!chart) chart = ensureChart();
    if (!chart) return;
    try { chart.resize(); } catch (e2) { }
    syncBars(all);
    updateInfo();
  }

  var rafH = null;
  function schedule() {
    if (rafH) return;
    rafH = (w.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () {
      rafH = null;
      if (visible()) { try { draw(); } catch (e) { } }
    });
  }

  function render() {
    var p = pane(); if (!p) return;
    shell();
    mark();
    draw();
  }

  function act(el) {
    var a = el && el.getAttribute('data-act');
    if (!a) return;
    if (a === 'kl-code') {
      S.code = el.getAttribute('data-c') || S.code; S.off = 0; S.hover = -1; chartKey = '';
      render(); return;
    }
    if (a === 'kl-tf') {
      S.tf = el.getAttribute('data-tf') || S.tf; S.off = 0; S.hover = -1; chartKey = '';
      render(); return;
    }
    if (a === 'kl-view') {
      S.view = el.getAttribute('data-v') || 'k'; S.off = 0; S.hover = -1; chartKey = '';
      if (S.view !== 'k') destroyChart();
      render(); return;
    }
    if (a === 'kl-ind') {
      S.ind = !S.ind;
      if (chart) { chart.toggle('ma', S.ind); chart.toggle('vol', S.ind); }
      render(); return;
    }
    if (a === 'kl-zoom') {
      var d = parseInt(el.getAttribute('data-d'), 10) || 1;
      if (S.view === 'k' && chart) {
        chart.zoomAt(d > 0 ? 1 / 0.82 : 0.82, chart.layout.priceX * 0.6);
      }
      render(); return;
    }
    if (a === 'kl-last') {
      S.off = 0; S.hover = -1;
      if (chart) chart.scrollToLatest();
      render(); return;
    }
  }

  /* 定时刷新：只在面板可见时同步（数据变化由 v193k dirty 标记；图表重绘由引擎 rAF 调度） */
  setInterval(function () {
    if (!visible()) return;
    if (w.__k193dirty) { w.__k193dirty = 0; schedule(); }
  }, 500);
  w.addEventListener('resize', function () { if (visible()) schedule(); });

  /* ── v19.21：空格 暂停/继续 时间流动（自由 / 剧情；不与剧情文本推进抢键） ── */
  doc.addEventListener('keydown', function (ev) {
    if (ev.defaultPrevented) return;
    var k = ev.key;
    if (k !== ' ' && k !== 'Space' && k !== 'Spacebar') return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var t = ev.target;
    if (t) {
      var tag = String(t.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A' || t.isContentEditable) return;
    }
    var s2 = doc.getElementById('s2host');
    if (s2 && !s2.classList.contains('hide')) return;      /* 剧情舞台激活时，空格归剧情 */
    if (doc.getElementById('bset')) return;                 /* 设置模态打开时不抢 */
    var ctl = w.__rtCtl;
    if (!ctl || !ctl.state || !ctl.state.on) return;        /* 仅时间流动模式 */
    if (w.__rtLocked) return;
    ctl.state.paused = !ctl.state.paused;
    try { if (typeof ctl.render === 'function') ctl.render(); } catch (e) { }
    ev.preventDefault();
  }, false);

  w.BakerKlineUI = {
    render: render, act: act, state: S, version: '19.21.0', draw: draw,
    get chart() { return chart; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
