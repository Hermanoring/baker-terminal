/* Baker Terminal v18.5 — 剧情模式运行时（独立入口 ?story=1）
 * 职责：
 *   1) 与自由/无限模式完全分离：独立命名空间存档（save.js STORY 分支）、独立开场资金、独立叙事驱动；
 *   2) 叙事引擎：场景（when 条件）→ 文本（占位符从真实引擎取数）→ 选择（效果/旗标/强冲击）；
 *   3) 事件强驱动：shock 直接改真值层 truth / 股票 sent·price·eps，再让盘面按原引擎规则收敛，
 *      不做任何绕过定价链的假价格。
 * 测试句柄：window.__storyn = { tick, play, fmt, shock, state }
 */
(function () {
  'use strict';
  var QS = new URLSearchParams(location.search);
  if (QS.get('story') !== '1' || !window.BAKER_STORY) return;
  var S = window.BAKER_STORY;
  if (!window.BakerEngine) return;

  function eng() { return window.__baker; }
  function money(n) { var v = Math.round(n || 0); return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function toast(msg) { try { window.__toast ? window.__toast(msg, 'ok') : 0; } catch (e) { } }

  /* ── 文本占位符：所有数字来自真实状态 ── */
  function fmt(text, E) {
    E = E || eng();
    if (!E) return String(text);
    return String(text).replace(/\{([a-z]+)(?::([A-Za-z0-9.\-]+))?\}/g, function (m, k, code) {
      try {
        if (k === 'cash') return money(E.cash);
        if (k === 'eq') return money(E.equity());
        if (k === 'start') return money(E.startCash);
        if (k === 'turn') return 'D' + E.turn;
        if (k === 'goldqty') { var g = E.cm && E.cm['TSE.GLD']; return String(Math.floor(E.cash / (g ? g.spot : 1))); }
        if (k === 'qty' && code && E.cm[code]) return String(Math.floor(E.cash / E.cm[code].spot));
        if (k === 'spot' && code && E.cm[code]) return money(E.cm[code].spot);
        if (k === 'prev' && code && E.cm[code]) return money(E.cm[code].prevSpot);
      } catch (e) { }
      return m;
    });
  }

  /* ── 强冲击：只动真值层，价格交给原引擎收敛 ── */
  function shock(E, x) {
    if (!E || !x) return;
    try {
      if (x.stk) {
        var st = E.stk && E.stk[x.stk];
        if (!st) return;
        st.sent = (st.sent || 0) + x.dir * x.mag * 1.6;
        st.price = Math.max(2, st.price * (1 + x.dir * x.mag * 0.75));
        st.eps = Math.max(0.4, st.eps * (1 + x.dir * x.mag * 0.5));
      } else {
        var c = E.cm && E.cm[x.code];
        if (!c) return;
        c.truth *= (1 + x.dir * x.mag);
        var lim = (window.BakerConst && window.BakerConst.LIMIT_FUT) || 0.08;
        var band = c.prevSpot * lim;
        var tgt = c.spot + (c.truth - c.spot) * 0.85;
        c.spot = Math.max(c.prevSpot - band, Math.min(c.prevSpot + band, tgt));
      }
      if (E.pushLog) E.pushLog('【剧情】' + (x.note || x.code || x.stk));
      if (E.addArchive) {
        try {
          E.addArchive('news', 'story_' + E.turn + '_' + Math.random().toString(36).slice(2, 6),
            x.stk ? 'STK.' + x.stk : (x.code || '*'), '【剧情事件】' + (x.note || ''), ['剧情'], { story: true });
        } catch (e) { }
      }
    } catch (e) { }
  }

  /* ── 状态 ── */
  function blank() {
    return { ch: 1, seen: {}, shown: {}, shockDone: {}, flags: {}, log: [], started: true, last: '' };
  }
  function ensureStory(E) {
    if (!E) return;
    if (!E.story) {
      E.story = blank();
      E.cash = S.start.cash;
      E.startCash = S.start.cash;
      if (E.pushLog) E.pushLog('【剧情】龙门残卷 · 第一章开始：账上只有 ' + money(E.startCash));
    }
  }

  /* 序列化：story 不在 SAVE_FIELDS 里，用包装保证读档不丢 */
  var P = window.BakerEngine.prototype;
  var _ser = P.serialize;
  P.serialize = function () {
    var s = _ser.call(this);
    if (!this.story) return s;
    try {
      var o = JSON.parse(s);
      o.story = this.story;
      return JSON.stringify(o);
    } catch (e) { return s; }
  };
  var _from = window.BakerEngine.fromJSON;
  window.BakerEngine.fromJSON = function (raw) {
    var e = _from.call(this, raw);
    try {
      var o = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (o && o.story) e.story = o.story;
    } catch (err) { }
    return e;
  };
  var _adv = P.advance;
  P.advance = function () {
    var r = _adv.apply(this, arguments);
    if (this === eng()) setTimeout(function () { tick(); }, 30);
    return r;
  };

  /* ── 场景推进 ── */
  function eligible(E, sc) {
    var w = sc.when || {};
    if (E.story.seen[sc.id] || E.story.shown[sc.id]) return false;
    if (w.turn && E.turn < w.turn) return false;
    if (w.flag && !E.story.flags[w.flag]) return false;
    return true;
  }
  function nextScene(E) {
    for (var i = 0; i < S.scenes.length; i++) if (eligible(E, S.scenes[i])) return S.scenes[i];
    return null;
  }
  function tick() {
    var E = eng();
    if (!E) return;
    ensureStory(E);
    var sc = nextScene(E);
    if (sc) { show(sc); return; }
    hideStage();
  }

  var stage = null, chip = null;
  function build() {
    if (stage) return;
    document.body.classList.add('story-mode');
    document.title = '剧情模式 · ' + S.title;
    stage = document.createElement('div');
    stage.id = 'story-stage';
    stage.className = 'hide';
    stage.innerHTML = '<div class="ss-backdrop"></div><div class="ss-panel">'
      + '<div class="ss-head"><span class="ss-ch"></span><b class="ss-title"></b>'
      + '<button class="ss-fold" data-fold="1" title="收起">收起</button></div>'
      + '<div class="ss-body"></div><div class="ss-choices"></div></div>';
    document.body.appendChild(stage);
    chip = document.createElement('button');
    chip.id = 'story-chip';
    chip.textContent = '剧情 · ' + S.sub;
    chip.addEventListener('click', function () { var E = eng(); if (E && E.story && E.story.last) showLast(E.story.last); });
    document.body.appendChild(chip);
    stage.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t.dataset && t.dataset.fold) { stage.classList.add('hide'); return; }
      if (t.dataset && t.dataset.ci !== undefined) choose(parseInt(t.dataset.ci, 10));
      if (t.dataset && t.dataset.cont) continueScene();
    });
  }

  var cur = null, busy = false;
  function show(sc) {
    build();
    var E = eng();
    cur = sc;
    E.story.shown[sc.id] = 1;
    E.story.last = sc.id;
    if (sc.shock && !E.story.shockDone[sc.id]) {
      E.story.shockDone[sc.id] = 1;
      sc.shock.forEach(function (x) { shock(E, x); });
    }
    stage.querySelector('.ss-ch').textContent = S.sub;
    stage.querySelector('.ss-title').textContent = sc.title || '';
    stage.querySelector('.ss-body').innerHTML = (sc.text || []).map(function (p) {
      return '<p>' + esc(fmt(p, E)) + '</p>';
    }).join('');
    var box = stage.querySelector('.ss-choices');
    box.innerHTML = '';
    if (sc.choices && sc.choices.length) {
      sc.choices.forEach(function (c, i) {
        var b = document.createElement('button');
        b.className = 'ss-choice';
        b.dataset.ci = i;
        b.innerHTML = '<span>' + esc(fmt(c.t, E)) + '</span>';
        box.appendChild(b);
      });
    } else {
      var b2 = document.createElement('button');
      b2.className = 'ss-choice ss-cont';
      b2.dataset.cont = '1';
      b2.textContent = '继续';
      box.appendChild(b2);
    }
    stage.classList.remove('hide');
  }
  function showLast(id) {
    var sc = null;
    for (var i = 0; i < S.scenes.length; i++) if (S.scenes[i].id === id) sc = S.scenes[i];
    if (sc) show(sc);
  }
  function hideStage() { if (stage) stage.classList.add('hide'); }

  function applyFx(E, fx) {
    if (!fx) return;
    if (typeof fx.cash === 'number') E.cash = Math.max(0, E.cash + fx.cash);
    if (fx.flag) E.story.flags[fx.flag] = 1;
    if (fx.shock) fx.shock.forEach(function (x) { shock(E, x); });
    if (fx.reply) { E.story.log.push(fmt(fx.reply, E)); toast(fmt(fx.reply, E)); }
    if (E.story.log.length > 120) E.story.log = E.story.log.slice(-120);
  }

  function choose(i) {
    if (busy || !cur || !cur.choices) return;
    var E = eng();
    if (!E || !E.story) return;
    var c = cur.choices[i];
    if (!c) return;
    busy = true;
    applyFx(E, c.fx);
    E.story.seen[cur.id] = 1;
    if (E.story.ch < cur.ch) E.story.ch = cur.ch;
    busy = false;
    try { window.__renderAll && window.__renderAll(); } catch (e) { }
    setTimeout(function () { cur = null; tick(); }, 260);
    if (window.__autosave) try { window.__autosave(true); } catch (e) { }
  }
  function continueScene() {
    if (!cur) return;
    var E = eng();
    E.story.seen[cur.id] = 1;
    if (E.story.ch < cur.ch) E.story.ch = cur.ch;
    cur = null;
    setTimeout(tick, 120);
    if (window.__autosave) try { window.__autosave(true); } catch (e) { }
  }

  /* ── 启动 ── */
  function boot() {
    var E = eng();
    if (!E) return;
    ensureStory(E);
    build();
    /* 独立入口的「继续上次」：?load=auto 时自动读本模式的自动存档 */
    if (QS.get('load') === 'auto' && window.__loadSlot) {
      try { window.__loadSlot('auto'); } catch (e) { }
    }
    setTimeout(function () {
      /* 叙事层改过资金/旗标，重绘一次顶栏与面板 */
      try { window.__renderAll && window.__renderAll(); } catch (e) { }
      tick();
    }, 120);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 30);

  window.__storyn = {
    tick: tick, play: show, fmt: fmt, shock: shock,
    state: function () { return eng() && eng().story; },
    choose: choose, continue: continueScene,
    init: ensureStory, eligible: eligible, nextScene: nextScene, applyFx: applyFx
  };
})();
