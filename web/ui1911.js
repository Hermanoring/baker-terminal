/* BAKER TERMINAL · v19.11 · 视图条 + 页签收拢 + 切页过渡 */
(function (root) {
  'use strict';
  var D = root.BakerViewData1911;
  if (!D || root.BakerViews1911) return;

  var doc = root.document;
  var cur = D.load();
  var bar = null;
  var tipEl = null;
  var pending = false;

  function col() {
    var p = doc.getElementById('pane-news');
    return p ? p.parentNode : null;
  }
  function tabsBox() {
    var c = col(); if (!c) return null;
    return c.querySelector('.tabs');
  }
  function tabBtns() {
    var box = tabsBox(); if (!box) return [];
    return [].slice.call(box.querySelectorAll('[data-tab]'));
  }

  /* ── 视图条 ───────────────────────────────────────────── */
  function buildBar() {
    var box = tabsBox(); if (!box || !box.parentNode) return false;
    if (doc.getElementById('v1911bar')) { bar = doc.getElementById('v1911bar'); return true; }
    bar = doc.createElement('div');
    bar.id = 'v1911bar';
    bar.className = 'v1911bar';
    box.parentNode.insertBefore(bar, box);

    tipEl = doc.createElement('div');
    tipEl.id = 'v1911tip';
    tipEl.className = 'v1911tip';
    bar.parentNode.insertBefore(tipEl, box);
    return true;
  }

  function paintBar() {
    if (!bar) return;
    var list = [D.ALL].concat(D.VIEWS);
    var h = '';
    list.forEach(function (v) {
      var n = v.tabs ? v.tabs.length : 0;
      h += '<button class="v1911v' + (v.id === cur ? ' on' : '') + '" data-view="' + v.id + '">' +
        '<b>' + v.name + '</b>' +
        (v.tabs ? '<i>' + n + '</i>' : '<i>·</i>') +
        '</button>';
    });

    bar.innerHTML = h;

    if (tipEl) {
      var v = null;
      for (var i = 0; i < D.VIEWS.length; i++) if (D.VIEWS[i].id === cur) v = D.VIEWS[i];
      if (v) {
        tipEl.innerHTML = '<b>' + v.name + ' · ' + v.hit + '</b><span>' + v.tip + '</span>';
        tipEl.classList.remove('hide');
      } else {
        tipEl.innerHTML = '<b>全部 · 不分组</b><span>' + D.ALL.tip + '</span>';
        tipEl.classList.remove('hide');
      }
    }
  }

  /* ── 收拢页签 ─────────────────────────────────────────── */
  function applyFilter() {
    var allow = D.tabsOf(cur);
    tabBtns().forEach(function (b) {
      var t = b.getAttribute('data-tab');
      var show = !allow || allow.indexOf(t) >= 0;
      b.style.display = show ? '' : 'none';
      b.classList.toggle('v1911dim', !show);
    });
    var box = tabsBox();
    if (box) box.classList.toggle('v1911single', !!allow);
  }

  function currentTab() {
    var on = null;
    tabBtns().forEach(function (b) { if (b.classList.contains('on')) on = b.getAttribute('data-tab'); });
    return on;
  }

  function memKey() { return 'baker.viewtab1911'; }
  function memGet() {
    try { return JSON.parse(localStorage.getItem(memKey()) || '{}') || {}; } catch (e) { return {}; }
  }
  function memSet(vid, tab) {
    try { var m = memGet(); m[vid] = tab; localStorage.setItem(memKey(), JSON.stringify(m)); } catch (e) { }
  }

  function switchView(id, keepTab) {
    cur = id; D.save(id);
    var now = currentTab();
    if (now) memSet(cur, now);
    paintBar(); applyFilter();
    var allow = D.tabsOf(id);
    if (!allow) { guard(); return; }
    if (keepTab && now && allow.indexOf(now) >= 0) { guard(); return; }
    if (!now || allow.indexOf(now) < 0) {
      var bank = memGet()[id];
      var target = (bank && allow.indexOf(bank) >= 0) ? bank : allow[0];
      var b = tabBtns().filter(function (x) { return x.getAttribute('data-tab') === target; })[0];
      if (b) b.click(); else guard();
    }
  }

  /* ── 过渡与守卫 ───────────────────────────────────────── */
  function guard() {
    var box = tabsBox();
    if (box) {
      box.classList.remove('v1911slide');
      void box.offsetWidth;
      box.classList.add('v1911slide');
    }
  }

  function boot() {
    if (!buildBar()) { setTimeout(boot, 300); return; }
    paintBar();
    applyFilter();
    // 后续模块会补挂页签（情报/商会/把柄…），补挂后重新收拢
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      var n = tabBtns().length;
      applyFilter();
      if (tries > 40 || n >= 18) clearInterval(iv);
    }, 400);

    doc.addEventListener('click', function (ev) {
      var vb = ev.target.closest ? ev.target.closest('[data-view]') : null;
      if (vb) { ev.preventDefault(); ev.stopPropagation(); switchView(vb.getAttribute('data-view'), false); return; }
      var tb = ev.target.closest ? ev.target.closest('[data-tab]') : null;
      if (tb && tabBtns().indexOf(tb) >= 0) {
        // 用户自己点了某个页签：把视图切到它所属的那一组，避免条与页签不一致
        var v = D.viewOf(tb.getAttribute('data-tab'));
        if (v && v !== cur && cur !== 'all') { cur = v; D.save(v); paintBar(); applyFilter(); }
        setTimeout(guard, 0);
      }
    }, true);

    // 键盘：1–5 切视图，[ / ] 在本视图内前后翻页签
    doc.addEventListener('keydown', function (ev) {
      if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
      if (ev.metaKey || ev.ctrlKey) return;
      var k = ev.key;
      /* Alt+1..5 切视图：刻意避开裸数字（v14 已占用 1–6 切页签） */
      if (ev.altKey && k >= '1' && k <= '5') {
        var v = D.VIEWS[parseInt(k, 10) - 1];
        if (v) { switchView(v.id, true); ev.preventDefault(); }
        return;
      }
      if (ev.altKey && (k === '[' || k === ']')) {
        var allow = D.tabsOf(cur) || tabBtns().map(function (b) { return b.getAttribute('data-tab'); });
        if (!allow.length) return;
        var now = currentTab();
        var idx = allow.indexOf(now);
        var next = k === ']' ? (idx + 1) % allow.length : (idx - 1 + allow.length) % allow.length;
        var b = tabBtns().filter(function (x) { return x.getAttribute('data-tab') === allow[next]; })[0];
        if (b) { b.click(); ev.preventDefault(); }
      }
    });
  }

  root.BakerViews1911 = {
    boot: boot,
    view: function () { return cur; },
    switchView: switchView,
    applyFilter: applyFilter,
    tabs: function () { return tabBtns().map(function (b) { return b.getAttribute('data-tab'); }); }
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : this);
