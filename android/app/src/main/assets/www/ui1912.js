/* BAKER TERMINAL · v19.12 · 视图角标 / 右栏联动 / 页签翻页 / 空视图兜底 */
(function (root) {
  'use strict';
  var B = root.BakerBadge1912;
  var V = root.BakerViews1911;
  if (!B || !V || root.BakerViews1912) return;
  var doc = root.document;
  var lastCounts = {};
  var autoRight = true;

  function bar() { return doc.getElementById('v1911bar'); }
  function col() { var p = doc.getElementById('pane-news'); return p ? p.parentNode : null; }
  function leftTabs() {
    var c = col(); if (!c) return [];
    var box = c.querySelector('.tabs'); if (!box) return [];
    return [].slice.call(box.querySelectorAll('[data-tab]'));
  }
  function rightTabs() {
    var p = doc.getElementById('pane-pos'); if (!p) return [];
    var box = p.parentNode.querySelector('.tabs'); if (!box) return [];
    return [].slice.call(box.querySelectorAll('[data-tab]'));
  }

  /* ── 角标 ─────────────────────────────────────────────── */
  function paintBadges() {
    var b = bar(); if (!b) return;
    var E = root.__baker;
    var c = B.counts(E);
    lastCounts = c;
    [].forEach.call(b.querySelectorAll('[data-view]'), function (btn) {
      var id = btn.getAttribute('data-view');
      var n = c[id] || 0;
      var box = btn.querySelector('i');
      if (!box) return;
      if (id === 'all') { box.textContent = '·'; box.classList.remove('hot'); return; }
      if (n > 0) {
        box.textContent = n > 99 ? '99+' : String(n);
        box.classList.add('hot');
      } else {
        box.textContent = String((root.BakerViewData1911.tabsOf(id) || []).length);
        box.classList.remove('hot');
      }
      btn.setAttribute('title', (root.BakerViewData1911.tabsOf(id) || []).length + ' 个页签' + (n > 0 ? ' · ' + n + ' 项待办' : ''));
    });
  }

  /* ── 右栏联动 ─────────────────────────────────────────── */
  function syncRight(view) {
    if (!autoRight) return;
    var want = B.rightFor(view);
    if (!want) return;
    var tabs = rightTabs();
    var hit = tabs.filter(function (t) { return t.getAttribute('data-tab') === want; })[0];
    if (hit && !hit.classList.contains('on')) hit.click();
  }

  /* ── 页签翻页（窄屏时页签条会溢出） ────────────────────── */
  function pager() {
    var c = col(); if (!c) return;
    var box = c.querySelector('.tabs'); if (!box) return;
    var p = doc.getElementById('v1912pg');
    if (!p) {
      p = doc.createElement('div');
      p.id = 'v1912pg';
      p.className = 'v1912pg';
      p.innerHTML = '<button data-pg="-1" title="上一页">‹</button><button data-pg="1" title="下一页">›</button>';
      box.parentNode.insertBefore(p, box.nextSibling);
      p.addEventListener('click', function (ev) {
        var b = ev.target.closest ? ev.target.closest('[data-pg]') : null;
        if (!b) return;
        var d = parseInt(b.getAttribute('data-pg'), 10);
        box.scrollLeft += d * Math.max(120, box.clientWidth * 0.7);
      });
    }
    var over = box.scrollWidth > box.clientWidth + 8;
    p.classList.toggle('on', over);
  }

  /* ── 空视图兜底 ───────────────────────────────────────── */
  function emptyGuard() {
    var c = col(); if (!c) return;
    var shown = leftTabs().filter(function (t) { return t.style.display !== 'none'; });
    var box = c.querySelector('.tabs');
    var ph = doc.getElementById('v1912empty');
    if (shown.length === 0) {
      if (!ph) {
        ph = doc.createElement('div');
        ph.id = 'v1912empty';
        ph.className = 'v1912empty';
        ph.innerHTML = '<b>这个视角还没有装模块</b><span>可能是版本较早的存档，或某个模块没加载成功。切到「全部」能看回全部页签。</span><button data-go="all">切到全部</button>';
        ph.addEventListener('click', function (ev) {
          var b = ev.target.closest ? ev.target.closest('[data-go]') : null;
          if (b) V.switchView('all', false);
        });
        box.parentNode.insertBefore(ph, box);
      }
      ph.classList.remove('hide');
    } else if (ph) {
      ph.classList.add('hide');
    }
  }

  function refresh() {
    paintBadges();
    pager();
    emptyGuard();
  }

  /* ── 接管切换：包一层，切完同步右栏 ────────────────────── */
  function hook() {
    var orig = V.switchView;
    if (!orig || orig.__wrapped1912) return false;
    var wrapped = function (id, keep) {
      var r = orig.apply(V, arguments);
      setTimeout(function () { refresh(); syncRight(id); }, 30);
      return r;
    };
    wrapped.__wrapped1912 = true;
    V.switchView = wrapped;
    return true;
  }

  function boot() {
    if (!hook()) { setTimeout(boot, 400); return; }
    refresh();
    try { syncRight(V.view()); } catch (e) { }
    setTimeout(refresh, 1200);
    // 后续模块补挂页签 / 每回合数值变化：低频刷新
    setInterval(function () { try { refresh(); } catch (e) { } }, 1500);

    doc.addEventListener('click', function (ev) {
      var tb = ev.target.closest ? ev.target.closest('[data-tab]') : null;
      if (tb && rightTabs().indexOf(tb) >= 0) {
        // 玩家自己动了右栏，就不再自动改它（本次会话内）
        autoRight = false;
        var b = bar();
        if (b) b.classList.add('v1912manual');
      }
    }, true);
  }

  root.BakerViews1912 = {
    boot: boot,
    refresh: refresh,
    counts: function () { return B.counts(root.__baker); },
    autoRight: function (v) { if (v != null) autoRight = !!v; return autoRight; }
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 600);
})(typeof window !== 'undefined' ? window : this);
