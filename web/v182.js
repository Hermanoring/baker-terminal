/* Baker Terminal v18.2 — 实验版运行时
 * 只在 ?v=182 时生效：
 *   1) 四难度选择（管理员 / 纳斯达克 / 大 A / 面对现实），独立存档命名空间；
 *   2) 实时浮动：时间开始/暂停 + 倍速（1×–8×），「面对现实」锁定暂停；
 *   3) 难度徽标 + 切换入口。
 * 载入顺序：ui18.js 之后（引擎与 UI 已就绪），v17 引导在 DOMContentLoaded 后才弹出，故引导裁剪由 data182.js 先行完成。
 */
(function (root) {
  'use strict';
  if (!root || !root.document) return;
  var QS = new URLSearchParams(root.location.search);
  if (QS.get('v') !== '182') return;
  var DATA = root.BakerData182;
  if (!DATA) return;

  function E() { return root.__baker || root.__E; }
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  var DIFF = DATA.diffFromQS();

  function toast(msg, bad) {
    var t = document.createElement('div');
    t.className = 'v182toast' + (bad ? ' bad' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 1800);
    setTimeout(function () { t.remove(); }, 2400);
  }

  /* ---------- 难度选择器 ---------- */
  function go(id) {
    var u = new URL(root.location.href);
    u.searchParams.set('v', '182');
    u.searchParams.set('dif', id);
    if (!u.searchParams.get('mode')) u.searchParams.set('mode', 'complex');
    if (!u.searchParams.get('seat')) u.searchParams.set('seat', 'solo');
    /* v19.18：不再给链接强插 rt=1 —— 时间流速默认「已暂停」由壳层统一接管，选难度本身不该改模式 */
    root.location.replace(u.toString());
  }

  function picker(cur) {
    if ($('#d182mask')) return;
    var cards = DATA.DIFFS.map(function (d) {
      var on = d.id === cur ? ' on' : '';
      return '<div class="d182card' + on + '" data-d182="' + d.id + '" style="--dc:' + d.color + '">'
        + '<div class="d182-h"><span class="d182-ico">' + d.icon + '</span><b>' + esc(d.name) + '</b>'
        + '<span class="d182-tag">' + esc(d.tag) + '</span></div>'
        + '<p class="d182-blurb">' + esc(d.blurb) + '</p>'
        + '<ul class="d182-ul">' + d.bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>'
        + '<div class="d182-warn">' + esc(d.warn) + '</div>'
        + '<button class="d182-go" data-d182="' + d.id + '">' + (d.id === cur ? '继续这一局' : '选择这个难度') + '</button>'
        + '</div>';
    }).join('');
    var mask = document.createElement('div');
    mask.id = 'd182mask';
    mask.className = 'd182mask';
    mask.innerHTML = '<div class="d182box">'
      + '<div class="d182-top"><h2>BAKER TERMINAL v18.2 · 实验版</h2>'
      + '<p>先选难度。四个难度各自独立存档，互不覆盖；实时浮动会在开局后自动运行。</p></div>'
      + '<div class="d182grid">' + cards + '</div>'
      + '<div class="d182-foot">实时浮动：时间按 5 秒/时自动走，1 天 = 8 时；开局默认暂停，可点「▶ 开始」。'
      + '「面对现实」难度无法暂停，只能改倍速。</div>'
      + '<button class="d182-back" data-d182="__close__">先看看当前页面</button></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (ev) {
      var c = ev.target.closest('[data-d182]');
      if (!c) return;
      var id = c.dataset.d182;
      if (id === '__close__') { mask.remove(); return; }
      go(id);
    });
  }

  /* ---------- 难度应用 ---------- */
  function apply() {
    var e = E();
    if (!e) return;
    var P = root.BakerEngine.prototype;
    var d = DIFF;
    e.diff = d.id;
    e.susLimits = {
      warn: Math.round(100 * d.susMul),
      fine: Math.round(200 * d.susMul),
      ban: Math.round(300 * d.susMul)
    };
    var fn = function (pnl) { return pnl > 0 ? pnl * d.profitMul : pnl * d.lossMul; };
    P.diffPnL = fn;      // 读档后新实例同样继承
    e.diffPnL = fn;
    if (!e.diffApplied) {
      var before = e.cash;
      e.cash = Math.max(1000, Math.round(e.cash * d.cashMul));
      e.startCash = Math.max(1000, Math.round((e.startCash || before) * d.cashMul));
      e.diffApplied = true;
      e.pushLog('难度：' + d.name + '（起始资金 ¥' + e.cash.toLocaleString('en-US') + '，盈利 ×' + d.profitMul + '，亏损 ×' + d.lossMul + '）');
    }
    /* 徽标 */
    var brand = $('#top .brand .sub');
    if (brand && !$('#diffbadge')) {
      var b = document.createElement('span');
      b.id = 'diffbadge';
      b.className = 'sub diffbadge';
      b.style.borderColor = d.color;
      b.style.color = d.color;
      b.textContent = '难度 · ' + d.name;
      brand.parentNode.insertBefore(b, brand.nextSibling);
    }
    var chip = $('#d182chip');
    if (!chip) {
      chip = document.createElement('button');
      chip.id = 'd182chip';
      chip.className = 'd182chip';
      chip.dataset.d182 = 'switch';
      document.body.appendChild(chip);
    }
    chip.textContent = '◈ ' + d.name + ' · 切换难度';
    chip.style.borderColor = d.color;
  }

  /* ---------- 实时浮动 ---------- */
  function setupRt() {
    var rt = root.__rt, ctl = root.__rtCtl;
    if (!rt || !ctl) return;
    /* v19.18：显式 ?rt=0 视为「手动推进」，不强行拉起实时条 */
    rt.on = QS.get('rt') !== '0';
    rt.speed = Math.max(1, Math.min(8, parseInt(QS.get('speed'), 10) || 1));
    root.__rtLocked = !!DIFF.realtimeLock;
    rt.paused = !DIFF.realtimeLock;   // 除「面对现实」外，开局暂停等用户点开始
    ctl.render();
    ctl.start();
    if (root.__rtLocked) {
      rt.paused = false;
      ctl.render();
      var bar = $('#rtbar');
      if (bar && !bar.querySelector('.d182locknote')) {
        var n = document.createElement('span');
        n.className = 'd182locknote';
        n.textContent = '时间不会停';
        bar.appendChild(n);
      }
    }
  }

  /* ---------- 启动 ---------- */
  function boot() {
    if (!DIFF) {
      /* 未选难度：先停住时间，弹选择器 */
      var rt = root.__rt;
      if (rt) rt.paused = true;
      if (root.__rtCtl) root.__rtCtl.stop();
      picker(QS.get('dif'));
      return;
    }
    apply();
    setupRt();
    document.addEventListener('click', function (ev) {
      var c = ev.target.closest('[data-d182]');
      if (!c) return;
      var id = c.dataset.d182;
      if (id === 'switch') { picker(DIFF.id); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : null);
