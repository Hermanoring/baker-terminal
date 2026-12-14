/* Baker Terminal v19.1 — 行情 / K 线面板（左栏「行情」标签）
 * 时间轴按游戏分钟；自动倍速→周期；可手动切 1m/5m/15m/1H/4H；
 * 拖动平移、滚轮缩放、双击回最新；悬停十字线读 OHLC。
 * 数据由 v18k 引擎在 tick / advance 里驱动，本文件只负责画。
 */
(function (root) {
  'use strict';
  var K = root.BakerKline;
  if (!K) return;

  var DEFAULT_BARS = { '1m': 120, '5m': 96, '15m': 72, '1H': 60, '4H': 48 };
  var view = { code: 'TSE.GLD', tf: '1m', auto: true, off: 0, bars: 120, hover: -1 };
  var timer = null;

  function n(v) { return (Math.round(v * 100) / 100).toLocaleString('zh-CN'); }
  function paneEl() { return document.querySelector('#pane-kline'); }
  function visible() { var p = paneEl(); return p && !p.classList.contains('hide') && p.offsetParent !== null; }

  function shell() {
    var p = paneEl(); if (!p) return;
    p.innerHTML =
      '<div class="kl-head">'
      + '<div class="secttl">行情 K 线</div>'
      + '<div class="kl-codes">' + K.CODES.map(function (c) {
        return '<button class="chip' + (view.code === c.code ? ' on' : '') + '" data-act="kl-code" data-c="' + c.code + '">' + c.name + '</button>';
      }).join('') + '</div>'
      + '<div class="kl-tfs">'
      + '<button class="chip' + (view.auto ? ' on' : '') + '" data-act="kl-auto">自动</button>'
      + Object.keys(K.TFS).map(function (tf) {
        return '<button class="chip' + (!view.auto && view.tf === tf ? ' on' : '') + '" data-act="kl-tf" data-tf="' + tf + '">' + tf + '</button>';
      }).join('')
      + '<button class="chip" data-act="kl-zoom" data-d="1">＋</button>'
      + '<button class="chip" data-act="kl-zoom" data-d="-1">－</button>'
      + '<button class="chip" data-act="kl-last">最新</button>'
      + '</div></div>'
      + '<div class="kl-wrap"><canvas id="cv-kline"></canvas><div class="kl-tip" id="kl-tip"></div></div>'
      + '<div class="kl-foot" id="kl-foot"></div>';
  }

  function pickTf() {
    var sp = (window.__rt && window.__rt.speed) || 1;
    if (view.auto) {
      view.tf = K.SPEED_TF[sp] || '1m';
      view.bars = DEFAULT_BARS[view.tf] || 120;
    }
  }

  function draw() {
    var E = root.__baker;
    var cv = document.getElementById('cv-kline');
    if (!E || !cv) return;
    var np = (K.TFS[view.tf] || 1);
    var all = K.aggregate(E, view.code, view.tf);
    var cnt = all.length;
    var bars = Math.max(20, Math.min(400, view.bars));
    var off = Math.max(0, Math.min(view.off, Math.max(0, cnt - 10)));
    var end = cnt - off;
    var start = Math.max(0, end - bars);
    var arr = all.slice(start, end);

    var dpr = window.devicePixelRatio || 1;
    var rect = cv.getBoundingClientRect();
    var W = Math.max(200, rect.width || 360), H = Math.max(180, rect.height || 300);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    var g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#0d1219';
    g.fillRect(0, 0, W, H);

    var foot = document.getElementById('kl-foot');
    if (!arr.length) {
      g.fillStyle = '#8b98a8'; g.font = '13px sans-serif';
      g.fillText('等待行情数据…（推进回合或开启时间流动后自动生成）', 16, 30);
      if (foot) foot.textContent = '—';
      return;
    }
    var padL = 8, padR = 56, padT = 10, padB = 48;
    var ph = H - padT - padB;
    var vh = Math.round(ph * 0.18), gh = ph - vh - 6;
    var hi = -Infinity, lo = Infinity, maxV = 1;
    arr.forEach(function (c) { hi = Math.max(hi, c.h); lo = Math.min(lo, c.l); maxV = Math.max(maxV, c.v); });
    var span = Math.max(hi - lo, hi * 0.002);
    hi += span * 0.08; lo -= span * 0.08;
    var plotW = W - padL - padR;
    var cw = plotW / arr.length;
    var bw = Math.max(1, Math.min(9, cw * 0.62));
    function y(v) { return padT + gh - (v - lo) / (hi - lo) * gh; }
    function x(i) { return padL + (i + 0.5) * cw; }

    /* 网格与右侧价格 */
    g.strokeStyle = 'rgba(148,163,184,.14)'; g.fillStyle = '#7c8899'; g.font = '10px monospace'; g.lineWidth = 1;
    for (var k = 0; k <= 4; k++) {
      var yy = padT + gh * k / 4;
      g.beginPath(); g.moveTo(padL, yy); g.lineTo(W - padR, yy); g.stroke();
      g.fillText(n(hi - (hi - lo) * k / 4), W - padR + 6, yy + 3);
    }
    /* 蜡烛 + 量 */
    arr.forEach(function (c, i) {
      var up = c.c >= c.o;
      var col = up ? '#f0525b' : '#26b57a';
      var xi = x(i);
      g.strokeStyle = col;
      g.beginPath(); g.moveTo(xi, y(c.h)); g.lineTo(xi, y(c.l)); g.stroke();
      var yo = y(c.o), yc = y(c.c);
      var top = Math.min(yo, yc), hgt = Math.max(1, Math.abs(yc - yo));
      if (up) { g.fillStyle = '#f0525b'; g.fillRect(xi - bw / 2, top, bw, hgt); g.strokeRect(xi - bw / 2, top, bw, hgt); }
      else { g.fillStyle = '#0d1219'; g.fillRect(xi - bw / 2, top, bw, hgt); g.fillStyle = '#26b57a'; g.fillRect(xi - bw / 2, top, bw, hgt); }
      var vh2 = c.v / maxV * vh;
      g.fillStyle = up ? 'rgba(240,82,91,.45)' : 'rgba(38,181,122,.45)';
      g.fillRect(xi - bw / 2, H - padB + (vh - vh2), bw, vh2);
    });
    /* 最新价线 */
    var last = arr[arr.length - 1];
    var ly = y(last.c);
    g.strokeStyle = '#e8d08a'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(padL, ly); g.lineTo(W - padR, ly); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#e8d08a'; g.font = '10px monospace';
    g.fillText(n(last.c), W - padR + 6, ly + 3);

    /* 时间轴：每根蜡烛的起始游戏分钟 */
    g.fillStyle = '#7c8899';
    var ticks = Math.min(5, arr.length);
    for (var t2 = 0; t2 < ticks; t2++) {
      var idx = Math.floor((arr.length - 1) * t2 / Math.max(1, ticks - 1));
      var label = K.fmtT(arr[idx].t);
      var tw = g.measureText(label).width;
      var lx = Math.min(W - padR - tw, Math.max(padL, x(idx) - tw / 2));
      g.fillText(label, lx, H - 28);
    }

    /* 悬停十字线 */
    var tip = document.getElementById('kl-tip');
    if (view.hover >= 0 && view.hover < arr.length) {
      var c2 = arr[view.hover], xi2 = x(view.hover);
      g.strokeStyle = 'rgba(255,255,255,.28)'; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(xi2, padT); g.lineTo(xi2, H - padB); g.stroke(); g.setLineDash([]);
      if (tip) tip.textContent = K.fmtT(c2.t) + '  O ' + n(c2.o) + '  H ' + n(c2.h) + '  L ' + n(c2.l) + '  C ' + n(c2.c);
    } else if (tip) tip.textContent = '';

    /* 底部：周期 / 视口区间 / 时间范围 */
    if (foot) {
      var from = start + 1, to = end;
      var prevC = arr.length > 1 ? arr[arr.length - 2].c : last.c;
      var chg = prevC ? (last.c / prevC - 1) * 100 : 0;
      var range = K.fmtRange(arr[0], last, np);
      foot.innerHTML = '<span class="' + (chg >= 0 ? 'up' : 'down') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%</span>'
        + ' <span class="dim">' + view.tf + '（' + np + ' 分钟/根）· 第 ' + from + '–' + to + '/' + cnt + ' 根</span>'
        + '<div class="kl-range dim">' + range + '</div>';
    }
  }

  function ensureLoop() {
    if (timer) return;
    timer = setInterval(function () {
      if (!visible()) return;
      var before = view.tf;
      pickTf();
      if (before !== view.tf) shell();
      draw();
    }, 900);
  }

  function act(el) {
    var a = el.dataset.act;
    var E = root.__baker;
    if (a === 'kl-code') { view.code = el.dataset.c; view.off = 0; view.hover = -1; shell(); bindCanvas(); draw(); return; }
    if (a === 'kl-tf') { view.auto = false; view.tf = el.dataset.tf; view.bars = DEFAULT_BARS[view.tf] || 120; view.off = 0; shell(); bindCanvas(); draw(); return; }
    if (a === 'kl-auto') { view.auto = true; pickTf(); view.off = 0; shell(); bindCanvas(); draw(); return; }
    if (a === 'kl-last') { view.off = 0; draw(); return; }
    if (a === 'kl-zoom') {
      var d = parseInt(el.dataset.d, 10) || 1;
      view.bars = Math.max(20, Math.min(400, Math.round(view.bars * (d > 0 ? 1.3 : 0.77))));
      draw(); return;
    }
  }

  function bindCanvas() {
    var cv = document.getElementById('cv-kline');
    if (!cv || cv.dataset.bound) return;
    cv.dataset.bound = '1';
    var drag = null, moved = false;
    cv.addEventListener('pointerdown', function (ev) {
      drag = { x: ev.clientX, off: view.off };
      moved = false;
      try { cv.setPointerCapture(ev.pointerId); } catch (e) { }
    });
    cv.addEventListener('pointermove', function (ev) {
      var r = cv.getBoundingClientRect();
      if (drag) {
        var cw = Math.max(1, (r.width - 64) / view.bars);
        var dx = ev.clientX - drag.x;
        if (Math.abs(dx) > 2) moved = true;
        view.off = Math.max(0, Math.round(drag.off + dx / cw));
        draw();
        return;
      }
      /* 悬停：换算到当前视口的蜡烛序号 */
      if (!root.__baker) return;
      var all = K.aggregate(root.__baker, view.code, view.tf);
      var bars = Math.max(20, Math.min(400, view.bars));
      var cnt = all.length;
      var off = Math.max(0, Math.min(view.off, Math.max(0, cnt - 10)));
      var end = cnt - off, start = Math.max(0, end - bars);
      var plotW = Math.max(1, r.width - 64);
      var i = Math.floor((ev.clientX - r.left - 8) / (plotW / Math.max(1, end - start)));
      view.hover = i >= 0 && i < (end - start) ? i : -1;
      draw();
    });
    function up() { drag = null; }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      view.bars = Math.max(20, Math.min(400, Math.round(view.bars * (ev.deltaY > 0 ? 0.88 : 1.14))));
      draw();
    }, { passive: false });
    cv.addEventListener('dblclick', function () { view.off = 0; view.hover = -1; draw(); });
    cv.addEventListener('mouseleave', function () { view.hover = -1; draw(); });
    if (root.addEventListener) root.addEventListener('pagehide', function () { try { K.save(root.__baker); } catch (e) { } });
  }

  root.BakerKlineUI = {
    render: function () {
      var p = paneEl();
      if (!p) return;
      if (!document.getElementById('cv-kline')) shell();
      bindCanvas();
      pickTf();
      draw();
      ensureLoop();
    },
    act: act,
    view: view,
    redraw: draw
  };
})(typeof window !== 'undefined' ? window : globalThis);
