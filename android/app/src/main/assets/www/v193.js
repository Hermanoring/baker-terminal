/* BAKER TERMINAL · v19.3 推进方式（手动 + 时间流动并存）与版面稳定
 *  - 底栏常驻「手动 / 时间流动」切换；两种模式都保留「推进回合」按钮
 *  - 时间流动时点推进按钮：先暂停计时器，推进一回合后再恢复
 *  - 每次推进前后记录 window 与各面板滚动位置，重绘后还原（修安卓跳回合自动上滑）
 */
(function (root) {
  'use strict';
  var w = root, doc = w.document;
  if (w.v193) return;
  w.v193 = true;

  function E() { return w.__baker; }
  function rt() { return w.__rt; }
  function rm(key) { try { return localStorage.getItem('baker.v193.' + key) === '1'; } catch (e) { return false; } }
  function wm(key, on) { try { localStorage.setItem('baker.v193.' + key, on ? '1' : '0'); } catch (e) { } }

  var mode = (rt() && rt().on) ? 'auto' : 'manual';
  if (rm('auto') && !(rt() && rt().on)) mode = 'auto';
  if (rm('manual')) mode = 'manual';

  /* ───────── 滚动保持 ───────── */
  function snap() {
    var ys = [];
    var list = doc.querySelectorAll('.pane');
    for (var i = 0; i < list.length; i++) ys.push(list[i].scrollTop || 0);
    return { y: w.pageYOffset || doc.documentElement.scrollTop || 0, panes: ys };
  }
  function apply(s) {
    if (!s) return;
    var y = s.y || 0;
    var cur = w.pageYOffset || doc.documentElement.scrollTop || 0;
    if (Math.abs(cur - y) > 1) { try { w.scrollTo(0, y); } catch (e) { } }
    var list = doc.querySelectorAll('.pane');
    for (var i = 0; i < list.length && i < s.panes.length; i++) {
      if (Math.abs((list[i].scrollTop || 0) - s.panes[i]) > 1) list[i].scrollTop = s.panes[i];
    }
  }
  function around(fn) {
    var s = snap();
    var r = fn();
    (w.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () { apply(s); });
    setTimeout(function () { apply(s); }, 60);
    return r;
  }

  /* 引擎层兜底：任何一回合推进都保持版面 */
  function hookEngine() {
    var e = E();
    if (!e || e.__v193adv) return;
    e.__v193adv = true;
    var ea = e.advance;
    if (typeof ea === 'function') {
      e.advance = function () {
        var self = this, args = arguments;
        return around(function () { return ea.apply(self, args); });
      };
    }
  }

  /* ───────── 底栏模式条 ───────── */
  var bar = null;
  function ensureBar() {
    var f = doc.getElementById('bottom');
    if (!f) return false;
    var nb = doc.getElementById('btn-next');
    if (nb) nb.classList.add('keep');
    if (doc.getElementById('m193bar')) { bar = doc.getElementById('m193bar'); return true; }
    bar = doc.createElement('span');
    bar.id = 'm193bar';
    bar.innerHTML =
      '<button class="rtbtn" data-m193="manual">手动</button>' +
      '<button class="rtbtn" data-m193="auto">时间流动</button>';
    var rtb = doc.getElementById('rtbar');
    f.insertBefore(bar, rtb || null);
    return true;
  }

  function paint() {
    if (!ensureBar()) return;
    var has = rt();
    if (!has) { bar.style.display = 'none'; return; }
    [].forEach.call(bar.children, function (b) {
      b.classList.toggle('on', b.getAttribute('data-m193') === mode);
    });
    if (mode === 'auto') {
      if (!rt().on) { rt().on = true; }
      if (w.__rtCtl && w.__rtCtl.start) w.__rtCtl.start();
      if (w.__rtCtl && w.__rtCtl.render) w.__rtCtl.render();
    } else {
      rt().on = false;
      if (w.__rtCtl && w.__rtCtl.stop) w.__rtCtl.stop();
      var rb = doc.getElementById('rtbar');
      if (rb) rb.classList.add('hide');
      var nb = doc.getElementById('btn-next');
      if (nb) nb.classList.remove('hide');
    }
  }

  function setMode(m) {
    mode = m === 'auto' ? 'auto' : 'manual';
    if (mode === 'auto') { wm('auto', true); wm('manual', false); }
    else { wm('manual', true); wm('auto', false); }
    paint();
  }

  /* 时间流动时手动推进：临时暂停，推进完恢复 */
  function guardNext() {
    var nb = doc.getElementById('btn-next');
    if (!nb || nb.__v193) return;
    nb.__v193 = true;
    nb.addEventListener('click', function () {
      if (mode !== 'auto') return;
      var r = rt();
      if (!r || r.paused) return;
      r.paused = true;
      setTimeout(function () { if (mode === 'auto' && rt()) { rt().paused = false; if (w.__rtCtl && w.__rtCtl.render) w.__rtCtl.render(); } }, 220);
    }, true);
  }

  doc.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-m193]') : null;
    if (!b) return;
    ev.stopPropagation();
    setMode(b.getAttribute('data-m193'));
  }, true);

  function boot() {
    hookEngine();
    paint();
    guardNext();
    if (w.BakerKlineUI && w.BakerKlineUI.render) { try { w.BakerKlineUI.render(); } catch (e) { } }
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
  setInterval(function () { if (E() && !E().__v193adv) hookEngine(); }, 1500);

  w.BakerPush193 = { setMode: setMode, mode: function () { return mode; }, around: around };
})(typeof window !== 'undefined' ? window : globalThis);
