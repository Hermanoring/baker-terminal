/* BAKER TERMINAL · v19.3 行情面板（K 线 / 分时）
 * 与 ui18k 的差别：图表结构只搭一次，之后只重绘 canvas —— 不会再每回合被 innerHTML 冲掉。
 */
(function (root) {
  'use strict';
  var w = root, doc = root.document;
  var K = null;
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
    off: 0,             // 从最新往左偏移多少根
    bars: 110,
    hover: -1,
    ind: true,          // MA / 量
    drag: null
  };

  function codes() { var M = kk(); return (M && M.CODES) || []; }
  function tfList() { var M = kk(); return (M && M.TFLIST) || ['1m', '5m', '15m', '1H', '1D']; }

  function shell() {
    var p = pane(); if (!p) return;
    if (p.getAttribute('data-k193') === '1') return;
    var M = kk();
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
    bind();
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
      // 分时：取最后一天（或最后一根所在日）的 1m/5m 基础蜡烛
      var all = M.aggregate(e, S.code, '1m');
      if (!all.length) return { bars: [], tf: '1m' };
      var last = all[all.length - 1];
      var day = Math.floor(last.t / M.MIN_PER_DAY);
      var out = all.filter(function (c) { return Math.floor(c.t / M.MIN_PER_DAY) === day; });
      return { bars: out, tf: '1m', day: day + 1 };
    }
    return { bars: M.aggregate(e, S.code, S.tf), tf: S.tf };
  }

  function draw() {
    var cv = doc.getElementById('k193cv');
    if (!cv) return;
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

    var sd = series();
    var all = sd.bars || [];
    var M = kk();
    var foot = doc.getElementById('k193foot');
    var info = doc.getElementById('k193info');

    if (!all.length) {
      g.fillStyle = '#5b6b7c'; g.font = '12px ui-monospace,monospace';
      g.fillText('暂无行情数据，推进一步后自动生成', 14, 28);
      if (foot) foot.textContent = '—';
      return;
    }

    var bars = S.view === 'line' ? all.length : Math.min(S.bars, all.length);
    var end = Math.max(bars, all.length - S.off);
    var from = Math.max(0, end - bars);
    var view = all.slice(from, end);

    var padL = 8, padR = 58, padT = 8, padB = 22;
    var volH = S.ind ? Math.round((H - padT - padB) * 0.22) : 0;
    var ph = H - padT - padB - volH - (volH ? 8 : 0);
    var cw = (W - padL - padR) / bars;

    var hi = -Infinity, lo = Infinity;
    view.forEach(function (c) { if (c.h > hi) hi = c.h; if (c.l < lo) lo = c.l; });
    if (!isFinite(hi) || hi === lo) { hi = hi + 1; lo = lo - 1; }
    var padV = (hi - lo) * 0.08; hi += padV; lo -= padV;

    function yp(v) { return padT + (hi - v) / (hi - lo) * ph; }
    function xp(i) { return padL + (i + 0.5) * cw; }

    // 网格 + 价格轴
    g.strokeStyle = 'rgba(120,150,180,.12)'; g.lineWidth = 1;
    g.font = '10px ui-monospace,monospace';
    for (var k = 0; k <= 4; k++) {
      var v = lo + (hi - lo) * k / 4, y = yp(v);
      g.beginPath(); g.moveTo(padL, y); g.lineTo(W - padR, y); g.stroke();
      g.fillStyle = '#6b7f92'; g.textAlign = 'left';
      g.fillText(n(v, v > 1000 ? 0 : 2), W - padR + 6, y + 3);
    }

    var up = '#ff6b6b', dn = '#3ddc97';
    var maN = [5, 10, 20];
    var maCol = ['#e8c15a', '#7fb3ff', '#c58cff'];

    if (S.view === 'line') {
      // 分时：折线 + 均价线
      var first = view[0].o;
      g.beginPath();
      view.forEach(function (c, i) {
        var y = yp(c.c), x = xp(i);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      });
      g.strokeStyle = '#4aa8ff'; g.lineWidth = 1.4; g.stroke();
      // 填充
      g.lineTo(xp(view.length - 1), padT + ph);
      g.lineTo(xp(0), padT + ph);
      g.closePath();
      g.fillStyle = 'rgba(74,168,255,.10)'; g.fill();
      // 基准线
      g.strokeStyle = 'rgba(120,150,180,.35)'; g.setLineDash([4, 4]);
      g.beginPath(); g.moveTo(padL, yp(first)); g.lineTo(W - padR, yp(first)); g.stroke();
      g.setLineDash([]);
    } else {
      view.forEach(function (c, i) {
        var x = xp(i), up1 = c.c >= c.o;
        g.strokeStyle = up1 ? up : dn;
        g.fillStyle = up1 ? up : dn;
        var bw = Math.max(1, cw * 0.66);
        g.beginPath();
        g.moveTo(x, yp(c.h)); g.lineTo(x, yp(c.l)); g.stroke();
        var yo = yp(c.o), yc = yp(c.c);
        var top = Math.min(yo, yc), hgt = Math.max(1, Math.abs(yc - yo));
        g.fillRect(x - bw / 2, top, bw, hgt);
      });
      // 均线
      if (S.ind && cw >= 2.2) {
        maN.forEach(function (m, mi) {
          g.beginPath(); var started = false;
          for (var i = 0; i < all.length; i++) {
            if (i < m - 1) continue;
            var s = 0;
            for (var j = 0; j < m; j++) s += all[i - j].c;
            var v = s / m;
            var idx = i - from;
            if (idx < 0 || idx >= view.length) continue;
            var x2 = xp(idx), y2 = yp(v);
            if (!started) { g.moveTo(x2, y2); started = true; } else g.lineTo(x2, y2);
          }
          g.strokeStyle = maCol[mi] + 'cc'; g.lineWidth = 1; g.stroke();
        });
      }
    }

    // 成交量
    if (S.ind && volH) {
      var vmax = 1;
      view.forEach(function (c) { if (c.v > vmax) vmax = c.v; });
      var vTop = padT + ph + 8;
      view.forEach(function (c, i) {
        var x = xp(i), h2 = (c.v / vmax) * (volH - 2);
        g.fillStyle = (c.c >= c.o ? up : dn) + '88';
        g.fillRect(x - Math.max(1, cw * 0.33), vTop + (volH - 2 - h2), Math.max(1, cw * 0.66), h2);
      });
    }

    // 最新价横线
    var lastC = view[view.length - 1];
    g.strokeStyle = 'rgba(200,220,240,.35)'; g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(padL, yp(lastC.c)); g.lineTo(W - padR, yp(lastC.c)); g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(12,20,28,.9)';
    g.fillRect(W - padR, yp(lastC.c) - 8, padR, 16);
    g.fillStyle = '#dfe8f2'; g.textAlign = 'left';
    g.fillText(n(lastC.c, lastC.c > 1000 ? 0 : 2), W - padR + 4, yp(lastC.c) + 4);

    // 时间轴
    g.fillStyle = '#5b6b7c'; g.textAlign = 'center';
    var stepLab = Math.max(1, Math.round(view.length / 5));
    for (var i2 = 0; i2 < view.length; i2 += stepLab) {
      if (!M) break;
      g.fillText(M.fmtShort(view[i2].t), xp(i2), H - 6);
    }

    // 十字光标
    if (S.hover >= 0 && S.hover < view.length) {
      var ch = view[S.hover], hx = xp(S.hover);
      g.strokeStyle = 'rgba(180,200,220,.45)'; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(hx, padT); g.lineTo(hx, H - padB); g.stroke();
      g.beginPath(); g.moveTo(padL, yp(ch.c)); g.lineTo(W - padR, yp(ch.c)); g.stroke();
      g.setLineDash([]);
      if (info && M) {
        var chg = ch.o ? (ch.c / ch.o - 1) * 100 : 0;
        info.innerHTML = '<span class="dim">' + M.fmt(ch.t) + '</span>'
          + '<b>开 ' + n(ch.o) + '</b><b>高 ' + n(ch.h) + '</b><b>低 ' + n(ch.l) + '</b><b>收 ' + n(ch.c) + '</b>'
          + '<b class="' + (chg >= 0 ? 'up' : 'downv') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%</b>'
          + '<span class="dim">量 ' + (ch.v || 0) + '</span>';
      }
    } else if (info && M) {
      var chg2 = lastC.o ? (lastC.c / lastC.o - 1) * 100 : 0;
      info.innerHTML = '<span class="dim">最新 ' + M.fmt(lastC.t) + '</span>'
        + '<b class="' + (chg2 >= 0 ? 'up' : 'downv') + '">' + n(lastC.c) + '</b>'
        + '<span class="' + (chg2 >= 0 ? 'up' : 'downv') + '">' + (chg2 >= 0 ? '+' : '') + chg2.toFixed(2) + '%</span>'
        + '<span class="dim">' + (S.view === 'line' ? '分时 · 1 分钟' : S.tf + ' · ' + (M.TFS[S.tf] || 1) + ' 分钟/根') + '</span>'
        + '<span class="dim">第 ' + (from + 1) + '–' + end + ' / ' + all.length + ' 根</span>';
    }
    if (foot && M) {
      var span = all.length ? (all[all.length - 1].t - all[0].t) : 0;
      foot.innerHTML = '<span class="dim">已收录 ' + all.length + ' 根 · 时间跨度 ' + M.fmt(all[0] ? all[0].t : 0)
        + ' → ' + M.fmt(all[all.length - 1] ? all[all.length - 1].t : 0) + '</span>'
        + '<span class="dim">拖动左右平移 · 滚轮缩放 · 双击回到最新</span>';
    }
  }

  var raf = null;
  function schedule() {
    if (raf) return;
    raf = (w.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () {
      raf = null;
      if (visible()) { try { draw(); } catch (e) { } }
    });
  }

  function bind() {
    var cv = doc.getElementById('k193cv');
    if (!cv || cv.getAttribute('data-bind') === '1') return;
    cv.setAttribute('data-bind', '1');
    cv.style.touchAction = 'pan-y';
    var drag = null;

    function idxAt(ev) {
      var r = cv.getBoundingClientRect();
      var M = kk(), e = E();
      if (!M || !e) return -1;
      var sd = series();
      var all = sd.bars || [];
      var bars = S.view === 'line' ? all.length : Math.min(S.bars, all.length);
      var end = Math.max(bars, all.length - S.off);
      var from = Math.max(0, end - bars);
      var padL = 8, padR = 58;
      var cw = (r.width - padL - padR) / Math.max(1, bars);
      var i = Math.floor((ev.clientX - r.left - padL) / cw);
      if (i < 0 || i >= bars) return -1;
      return i;
    }

    cv.addEventListener('pointerdown', function (ev) {
      drag = { x: ev.clientX, off: S.off };
      S.hover = idxAt(ev); schedule();
      try { cv.setPointerCapture(ev.pointerId); } catch (e) { }
    });
    cv.addEventListener('pointermove', function (ev) {
      if (drag) {
        var M = kk(), e = E();
        if (!M || !e) return;
        var sd = series();
        var all = sd.bars || [];
        var bars = S.view === 'line' ? all.length : Math.min(S.bars, all.length);
        var r = cv.getBoundingClientRect();
        var cw = (r.width - 66) / Math.max(1, bars);
        var d = Math.round((ev.clientX - drag.x) / Math.max(1, cw));
        S.off = Math.max(0, Math.min(Math.max(0, all.length - bars), drag.off + d));
      }
      S.hover = idxAt(ev);
      schedule();
    });
    function up() { drag = null; }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', function () { drag = null; S.hover = -1; schedule(); });
    cv.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      S.bars = Math.max(30, Math.min(400, Math.round(S.bars * (ev.deltaY > 0 ? 1.12 : 0.9))));
      schedule();
    }, { passive: false });
    cv.addEventListener('dblclick', function () { S.off = 0; S.bars = 110; schedule(); });
  }

  function render() {
    var p = pane(); if (!p) return;
    shell();
    mark();
    try { bind(); } catch (e) { }
    draw();
  }

  function act(el) {
    var a = el && el.getAttribute('data-act');
    if (!a) return;
    if (a === 'kl-code') { S.code = el.getAttribute('data-c') || S.code; S.off = 0; S.hover = -1; render(); return; }
    if (a === 'kl-tf') { S.tf = el.getAttribute('data-tf') || S.tf; S.off = 0; render(); return; }
    if (a === 'kl-view') { S.view = el.getAttribute('data-v') || 'k'; S.off = 0; render(); return; }
    if (a === 'kl-ind') { S.ind = !S.ind; render(); return; }
    if (a === 'kl-zoom') {
      var d = parseInt(el.getAttribute('data-d'), 10) || 1;
      S.bars = Math.max(30, Math.min(400, Math.round(S.bars * (d > 0 ? 0.82 : 1.22))));
      render(); return;
    }
    if (a === 'kl-last') { S.off = 0; S.hover = -1; render(); return; }
  }

  /* 定时刷新：只在面板可见时重绘，且只画 canvas */
  setInterval(function () {
    if (!visible()) return;
    if (w.__k193dirty) { w.__k193dirty = 0; schedule(); }
  }, 500);
  w.addEventListener('resize', function () { if (visible()) schedule(); });

  w.BakerKlineUI = { render: render, act: act, state: S, version: '19.3.0', draw: draw };
})(typeof window !== 'undefined' ? window : globalThis);
