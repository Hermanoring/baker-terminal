/* Baker Terminal · v19.16 · 终端美术层适配（BakerFX ⇄ 本应用）
 * 包里 terminal-fx.js 是「契约实现」，要求页面上已有大盘/印章/视效层骨架；
 * 本应用的面板由 ui.js 动态重渲染，所以这里负责：
 *   1) 补骨架（大盘 + 视效层 + 印章），面板被重渲染后自动补回；
 *   2) 用真实行情/净值驱动 setQuote/decorate/stagger；
 *   3) 只调一次 BakerFX.install()，命令面板接上真实操作。
 * 不碰存档、不碰剧情舞台（story.html 无 #pane-market，本文件也不会被引）。
 */
(function () {
  'use strict';
  var doc = document;
  function $(s, r) { return (r || doc).querySelector(s); }
  function num(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function pad2(n) { n = Math.round(num(n)); return (n < 10 ? '0' : '') + n; }

  var FX = null;              // window.BakerFX
  var installed = false;
  var hist = [];              // 净值序列（给点阵）
  var boundCv = null;         // 已绑定 ctx 的点阵 canvas
  var mo = null, obsTarget = null, syncTimer = 0;
  var staggerSeen = typeof WeakMap === 'function' ? new WeakMap() : null;

  /* v19.18 · 只在文本真的变了才写。
     写 DOM 会触发 watch() 的 MutationObserver → scheduleSync → sync() → 又写，
     以前每个读数都无条件写，于是 render→sync→render 自激，整表反复重播入场动画
     （这也是「刷新式跳动」的泵之一）。 */
  function setText(el, txt) {
    if (!el) return false;
    var next = String(txt == null ? '' : txt);
    if (el.textContent === next) return false;
    el.textContent = next;
    return true;
  }

  var BOARD =
    '<div class="tbx-board" id="tbx-board">' +
    '  <div><span class="tbx-board__k" id="tbx-bk">行情</span><span class="tbx-board__n" id="tbx-rate">—</span></div>' +
    '  <div class="tbx-board__mid">' +
    '    <span class="tbx-dir" id="tbx-rv" data-dir="flat">— 持平</span>' +
    '    <span class="tbx-board__sub" id="tbx-rq">—</span>' +
    '    <span class="tbx-board__sub">结算 <span id="tbx-rc">—</span></span>' +
    '  </div>' +
    '  <div class="tbx-dot"><canvas id="tbx-dotcv" width="196" height="70"></canvas>' +
    '    <div class="tbx-dot__cap">净值 · 每回合一帧</div></div>' +
    '</div>';

  var CHROME =
    '<div class="tbx-fx-layer tbx-fx-rain"></div>' +
    '<div class="tbx-fx-layer tbx-fx-crt">' +
    '  <div class="tbx-fx-crt__scan"></div><div class="tbx-fx-crt__vig"></div><div class="tbx-fx-crt__grain"></div>' +
    '</div>' +
    '<div class="tbx-seal"></div>';

  /* ── 读数 ───────────────────────────────────────────────────── */
  function statText(labelRe) {
    var sts = doc.querySelectorAll('#stats .st');
    for (var i = 0; i < sts.length; i++) {
      var lab = sts[i].querySelector('label');
      if (lab && labelRe.test(lab.textContent || '')) {
        var b = sts[i].querySelector('b');
        return b ? (b.textContent || '') : '';
      }
    }
    return '';
  }
  function equity() {
    var t = statText(/净值/);
    var v = parseFloat(t.replace(/[^0-9.\-]/g, ''));
    return isFinite(v) ? v : 0;
  }
  function turnNo() {
    var m = String((($('#stats') || {}).textContent) || '').match(/D(\d+)/);
    return m ? parseInt(m[1], 10) : 1;
  }
  function tabLabel(pane) {
    var b = $('.mktabs button.on', pane);
    return b ? (b.textContent || '').replace(/\s+/g, '') : '行情';
  }
  function readQuote(pane) {
    var on = $('.mktabs button.on', pane);
    if (on && /经营|基金|套利/.test(on.textContent || '')) return null;
    var tr = $('.qtable tbody tr.sel', pane) || $('.qtable tbody tr', pane);
    if (!tr) return null;
    var td = tr.children;
    if (!td || td.length < 4) return null;
    return {
      code: (td[0].textContent || '').trim(),
      name: (td[1].textContent || '').replace(/\+?-?\d+手/, '').trim(),
      price: parseFloat((td[2].textContent || '').replace(/[^0-9.\-]/g, '')),
      chg: parseFloat((td[3].textContent || '').replace(/[^0-9.\-]/g, ''))
    };
  }

  /* ── 骨架 ───────────────────────────────────────────────────── */
  function ensureChrome() {
    if (!$('.tbx-fx-rain')) doc.body.insertAdjacentHTML('beforeend', CHROME);
  }
  function ensureBoard(pane) {
    if (!pane || $('.tbx-board', pane)) return $('.tbx-board', pane);
    pane.insertAdjacentHTML('afterbegin', BOARD);
    return $('.tbx-board', pane);
  }

  /* ── 驱动 ───────────────────────────────────────────────────── */
  function pushPulse(v) {
    hist.push(v);
    if (hist.length > FX.spec.DOT_COLS) hist.shift();
    var mn = Math.min.apply(null, hist), mx = Math.max.apply(null, hist);
    var k = (v - mn) / ((mx - mn) || 1);
    /* 0.16 底：净值横盘时点阵也要有呼吸，不能整块灭掉 */
    FX.decorate(Math.max(0.16, Math.min(1, 0.16 + k * 0.84)));
  }

  function sync() {
    var pane = $('#pane-market');
    if (!pane || !FX) return;
    ensureBoard(pane);
    /* ui 重渲染会换掉 canvas：ctx 绑在旧节点上，这里补一次初始化 */
    var cv = document.getElementById('tbx-dotcv');
    if (cv && cv !== boundCv) {
      boundCv = cv;
      try { FX.dotInit(); } catch (e) { }
    }
    var q = readQuote(pane);
    var label = tabLabel(pane);
    var rc = $('#tbx-rc');
    setText(rc, label + ' · D' + pad2(turnNo()));

    if (q && isFinite(q.price)) {
      var dir = !isFinite(q.chg) || q.chg === 0 ? 'flat' : (q.chg > 0 ? 'up' : 'down');
      var txt = q.price.toFixed(1);
      FX.setQuote(txt, dir, { text: txt, change: isFinite(q.chg) ? q.chg : 0 });
      var bk = $('#tbx-bk');
      setText(bk, q.code + (q.name ? ' · ' + q.name : ''));
    } else {
      var eq = equity();
      FX.setQuote('¥' + Math.round(eq).toLocaleString('en-US'), 'flat', { text: '¥' + Math.round(eq).toLocaleString('en-US') });
      var bk2 = $('#tbx-bk');
      setText(bk2, '组合净值');
      var rq = $('#tbx-rq');
      setText(rq, 'EQUITY');
      FX.decorate(0.5);
    }
    pushPulse(equity());
    staggerTables(pane);
  }

  /* v19.18 · 行入场只在「行真的换了」时重播。
     以前每次 sync（2s 轮询 / 每次重渲染 / 每次点击）都调 FX.stagger，
     而 stagger 内部是 animationName='none' + void offsetWidth + 复位 ——
     整表每 2 秒重播一次入场，读数看着一直在抖。行元素身份没变就不重播。 */
  function staggerTables(pane) {
    var tables = pane.querySelectorAll('.qtable, table');
    for (var i = 0; i < tables.length; i++) {
      var t = tables[i];
      if (!t.classList.contains('tbx-stagger')) t.classList.add('tbx-stagger');
      var body = t.tBodies && t.tBodies.length ? t.tBodies[0] : null;
      var first = body && body.rows.length ? body.rows[0] : null;
      if (!first) continue;
      if (staggerSeen && staggerSeen.get(t) === first) continue;   // 行没换：不重播
      if (staggerSeen) staggerSeen.set(t, first);
      FX.stagger(t);
    }
  }

  function scheduleSync(ms) {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { syncTimer = 0; try { sync(); } catch (e) { } }, ms || 80);
  }

  function watch(pane) {
    if (mo && obsTarget === pane) return;
    if (mo) mo.disconnect();
    obsTarget = pane;
    mo = new MutationObserver(function () {
      /* v19.18：fx-price 插值期间每帧都在写读数，先让开，等它落定再同步一次；
         平时 60ms 去抖。setText 保证 sync 自身不再制造新的 mutation。 */
      var busy = window.BakerPrice && window.BakerPrice.busy && window.BakerPrice.busy();
      scheduleSync(busy ? 300 : 60);
    });
    mo.observe(pane, { childList: true, subtree: true });
  }

  /* ── 安装 ───────────────────────────────────────────────────── */
  function commands() {
    function tap(sel) { var el = $(sel); if (el) el.click(); }
    return [
      { tag: '回合', label: '推进回合', hint: '回合 +1', run: function () { tap('#btn-next'); return '已推进一回合。'; } },
      { tag: '存档', label: '立即存档', hint: 'ctrl 自动存档', run: function () { tap('[data-act="save"]'); return '已存档。'; } },
      { tag: '导航', label: '新闻 · 事件', hint: '左栏 1', run: function () { tap('.tabs[data-group="info"] [data-tab="news"]'); return '已切到新闻。'; } },
      { tag: '导航', label: '持仓', hint: '右栏', run: function () { tap('.tabs[data-group="side"] [data-tab="pos"]'); return '已切到持仓。'; } },
      { tag: '导航', label: '剧情模式', hint: 'story2', run: function () { location.href = 'story.html?story2=1'; return '正在进入剧情。'; } },
      { tag: '视效', label: '视效档：雨幕', hint: '1 档', run: function () { FX.setFx(1); return '雨幕已开。'; } },
      { tag: '视效', label: '视效档：雨幕 + CRT', hint: '2 档', run: function () { FX.setFx(2); return 'CRT 已开。'; } },
      { tag: '视效', label: '视效档：关', hint: '0 档', run: function () { FX.setFx(0); return '视效已关。'; } },
      { tag: '视效', label: '动效开关', hint: '冻结装饰动画', run: function () { return FX.setMotion(null) ? '动效开启。' : '动效已冻结。'; } }
    ];
  }

  function boot() {
    if (installed) return;
    FX = window.BakerFX;
    var pane = $('#pane-market');
    if (!FX || !pane) { setTimeout(boot, 120); return; }
    ensureChrome();
    ensureBoard(pane);
    var save = $('[data-act="save"]');
    if (save) save.setAttribute('data-tbx-save', '1');

    var api = FX.install({ commands: commands() });
    if (!api) { setTimeout(boot, 200); return; }
    installed = true;

    /* 记录一轮净值，首帧不要太空 */
    for (var i = 0; i < 8; i++) { hist.push(equity()); }
    sync();
    watch(pane);

    /* 应用自身的重渲染钩子 + 推进回合后同步 */
    var _r = window.__renderAll;
    if (typeof _r === 'function') {
      window.__renderAll = function () {
        var out = _r.apply(this, arguments);
        scheduleSync(30);
        return out;
      };
    }
    doc.addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== doc) {
        if (t.id === 'btn-next' || (t.getAttribute && t.getAttribute('data-act') === 'save')) { scheduleSync(160); break; }
        t = t.parentNode;
      }
    }, true);
    /* v19.18 · 不再 2s 轮询读数 —— 那正是「刷新式跳动」的泵。
       读数只在推进回合 / 重渲染 / 点击后同步（见上面的 __renderAll 包装与 watch）。
       点阵脉搏单独走一个慢速心跳，与价格解耦，只是「机器还在呼吸」的节奏提示。 */
    setInterval(function () {
      if (doc.hidden) return;
      pushPulse(equity());
    }, 3200);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.__terminalApp = { sync: sync, boot: boot };
})();
