/* ══ BAKER TERMINAL · v19.18 板块锁（story2 专用）══════════════════════
   加载条件：只在剧情 2.0 会话（?story2=1 或 __baker.s2 存在）由 app.html 注入；
             自由 / 无限模式与 story.html 不加载本文件，因此那边「全开」。
   本文件不改 ui.js，也不打任何网络请求。

   ── 数据契约 ────────────────────────────────────────────────────────
   状态源（按优先级）：
   1) window.BakerStory2.unlockList(E).filter(x => x.open).map(x => x.panel)
      ——剧情 2.0 的权威状态（E = window.__baker || window.__E，状态字 E.s2.unlocks）。
      与 BakerStory2.unlocked() 语义对齐：无 E.s2 / 无 goals / legacy / unlocks 为空 → 全开。
      本文件把这份列表反向发布到 window.BAKER_UNLOCKS，供其他层与测试读取。
   2) window.BAKER_UNLOCKS（外部覆盖 / 测试注入；与本文件上次发布的值不同时优先）
      字符串 'news,kline' / 数组 ['news','kline'] / 映射 {news:true}；undefined 或 null = 全部解锁。
   window.__unlockPanel(id)          手动解锁（可 'a,b' / ['a','b'] / '*' 全开），返回已解锁列表。
   window.BakerUnlock                同名方法集合：set / unlock / isUnlocked / list / refresh / isStory。
   'baker:unlock' 事件               在 document 或 window 上派发，detail 可为字符串 / 数组 /
                                     {panel,act}（引擎 emitUnlock 的形状）；即时解锁并重绘。

   ── 行为 ────────────────────────────────────────────────────────────
   · 锁住的 tab 加 .locked + 🔒 前缀 + title「随剧情推进解锁」，点击只弹一行提示，
     不发请求、不切面板（capture 阶段拦截，先于 ui.js / ui11.js 的委托）。
   · 当前 tab 被锁时自动落到本组第一个未锁 tab。
   · 已解锁的 tab 与存量逻辑完全一致。
   ══════════════════════════════════════════════════════════════════ */
(function (w, d) {
  'use strict';
  if (w.__bakerUnlock) return;
  w.__bakerUnlock = true;

  var GROUPS = ['info', 'side'];
  var HINT = '随剧情推进解锁';
  var mode = 'auto';    // 'auto' 跟随故事层 / 'manual' set() 覆盖 / 'open' 全开（*）
  var base = null;      // null = 全开；否则 { id: 1 }
  var granted = {};     // 运行时 __unlockPanel / 事件解锁的增量
  var lastSig = null;
  var publishedSig = null;  // 本文件发布出去的 BAKER_UNLOCKS 指纹（用于区分外部注入）
  var paintedSig = null;    // 上次 paint 时的解锁集合指纹
  var toastEl = null, toastTimer = 0, cssDone = false;

  /* ── 小工具 ── */
  function arr(v) {
    if (!v) return [];
    if (typeof v === 'string') return v.split(/[\s,|]+/).filter(Boolean);
    if (Object.prototype.toString.call(v) === '[object Array]') {
      var out = []; v.forEach(function (x) { arr(x).forEach(function (y) { out.push(y); }); }); return out;
    }
    if (typeof v === 'object') {
      /* 引擎 emitUnlock 的 detail 形状是 {panel, act}；也兼容 {panels}/{id}/{ids}/{detail} 包裹 */
      var inner = v.panels;
      if (inner === undefined || inner === null) inner = v.panel;
      if (inner === undefined || inner === null) inner = v.ids;
      if (inner === undefined || inner === null) inner = v.id;
      if (inner === undefined || inner === null) inner = v.detail;
      if (inner !== undefined && inner !== null && inner !== v) return arr(inner);
      var r = []; for (var k in v) { if (Object.prototype.hasOwnProperty.call(v, k) && v[k]) r.push(k); } return r;
    }
    return [];
  }
  function sig(v) { try { return arr(v).sort().join(','); } catch (e) { return ''; } }

  function isStory() {
    try { if (new URLSearchParams(location.search).get('story2') === '1') return true; } catch (e) { }
    return !!(w.__baker && w.__baker.s2);
  }

  /* ── 状态 ── */
  function storyEngine() { return w.__baker || w.__E || null; }

  /* 故事层当前的「已解锁」板块：
     null  = 无剧情源 / 引擎判全开（与 BakerStory2.unlocked 的 4 条全开分支一致）
     数组  = 只有这些板块开放（可能为空数组 = 全锁） */
  function storyOpen() {
    var E = storyEngine(), api = w.BakerStory2, s = E && E.s2, D = w.BAKER_STORY2;
    if (!api || typeof api.unlockList !== 'function') return null;
    if (!s) {
      /* 剧情会话里还没开局（欢迎/选开局屏）：按第一幕的解锁集合作初始态，
         避免开局前先全开、开局后突然上锁的闪变 */
      var acts = (D && D.acts) || [], first = acts[0] && acts[0].unlock;
      return Array.isArray(first) ? first.map(String) : null;
    }
    var u = s.unlocks;
    if (!u || !Object.keys(u).length) return null;
    if (s.legacy) return null;
    if (!Array.isArray(s.goals) || !s.goals.length) return null;
    var all = api.unlockList(E) || [], out = [];
    for (var i = 0; i < all.length; i++) {
      var it = all[i];
      if (it && it.open) out.push(String(it.panel));
    }
    return out;
  }

  /* 把故事层的已解锁列表反向发布到 window.BAKER_UNLOCKS（F1：总得有人写这个全局） */
  function publish(ids) {
    var str = (ids || []).join(',');
    publishedSig = sig(str);
    try { w.BAKER_UNLOCKS = str; } catch (e) { }
  }

  /* v19.19：第一幕不锁信息流 —— 开场两幕只锁交易侧，信息板全部开放 */
  function infoTabs() {
    var out = [];
    try {
      var bs = document.querySelectorAll('.tabs[data-group="info"] button[data-tab]');
      for (var i = 0; i < bs.length; i++) if (bs[i].dataset.tab) out.push(bs[i].dataset.tab);
    } catch (e) { }
    return out;
  }
  function inFirstAct() {
    var E = storyEngine();
    if (!E) return true;
    var s = E.s2, D = w.BAKER_STORY2;
    if (!s) return true;
    var t = Number(E.turn) || 1;
    var acts = (D && D.acts) || [];
    for (var i = 0; i < acts.length; i++) {
      if (t >= Number(acts[i].from) && t <= Number(acts[i].to)) return Number(acts[i].id) <= 1;
    }
    return t <= 18;
  }

  function syncBase() {
    if (mode !== 'auto') return;
    var open = storyOpen();
    var g;
    try { g = w.BAKER_UNLOCKS; } catch (e) { g = undefined; }
    /* 外部注入（与本文件上次发布的值不同）优先 */
    if (g !== undefined && g !== null && sig(g) !== publishedSig) {
      base = {};
      arr(g).forEach(function (id) { base[id] = 1; });
      lastSig = sig(g);
      return;
    }
    if (open) {
      var list = open.slice();
      if (inFirstAct()) {
        infoTabs().forEach(function (id) { if (list.indexOf(id) < 0) list.push(id); });
      }
      base = {};
      list.forEach(function (id) { base[id] = 1; });
      publish(open);
      lastSig = sig(list);
      return;
    }
    base = null;
    lastSig = sig(g);
  }
  function baseSig() {
    if (base === null) return '*';
    var r = [];
    for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) r.push(k);
    for (var q in granted) if (Object.prototype.hasOwnProperty.call(granted, q) && r.indexOf(q) < 0) r.push(q);
    return r.sort().join(',');
  }
  /* 自动模式下定时校准：故事层可能在 unlock.js 之后才建好引擎/推进关卡 */
  function tick() {
    if (mode !== 'auto') return;
    syncBase();
    var s = baseSig();
    if (s !== paintedSig) { paintedSig = s; paint(); }
  }
  function isUnlocked(id) {
    if (base === null) return true;
    return !!(base[id] || granted[id]);
  }
  function list() {
    var out = [];
    eachTab(function (b) { var id = tabId(b); if (id && isUnlocked(id) && out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  function set(v) {
    mode = 'manual';
    base = {};
    granted = {};
    arr(v).forEach(function (id) { base[id] = 1; });
    lastSig = sig(v);
    paint();
  }
  function unlock(v) {
    var ids = arr(v);
    if (!ids.length) return list();
    if (ids.indexOf('*') >= 0 || ids.indexOf('all') >= 0) {
      mode = 'open'; base = null; granted = {}; paint(); return list();
    }
    ids.forEach(function (id) { granted[id] = 1; if (base) base[id] = 1; });
    paint();
    return list();
  }

  /* ── DOM ── */
  function eachTab(fn) {
    GROUPS.forEach(function (g) {
      var box = d.querySelector('.tabs[data-group="' + g + '"]');
      if (!box) return;
      [].forEach.call(box.children, function (b) {
        if (b.tagName === 'BUTTON' && b.getAttribute('data-tab')) fn(b, box, g);
      });
    });
  }
  function tabId(b) { return b.getAttribute('data-tab'); }
  function tabName(b) {
    var t = (b.textContent || '').replace(/\s+/g, ' ').trim();
    return t || tabId(b) || '该板块';
  }

  function style() {
    if (cssDone || d.getElementById('unlock-css')) { cssDone = true; return; }
    cssDone = true;
    var s = d.createElement('style');
    s.id = 'unlock-css';
    s.textContent = [
      '.tabs button.locked{opacity:.4;cursor:not-allowed;position:relative}',
      '.tabs button.locked::before{content:"🔒";margin-right:4px;font-size:9px;opacity:.95;vertical-align:1px}',
      '.tabs button.locked::after{content:"";position:absolute;left:2px;right:2px;bottom:0;height:1px;',
      'background:repeating-linear-gradient(90deg,rgba(245,227,0,.55) 0 3px,transparent 3px 7px)}',
      '.tabs button.locked:hover{opacity:.55}',
      '#unlock-toast{position:fixed;left:50%;bottom:78px;transform:translate(-50%,8px);z-index:10050;',
      'padding:8px 16px;border:1px solid rgba(245,227,0,.5);border-radius:3px;background:rgba(12,12,8,.95);',
      'color:#fff45c;font:12px/1.6 Consolas,"Cascadia Mono",ui-monospace,monospace;letter-spacing:1px;',
      'opacity:0;pointer-events:none;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis;',
      'transition:opacity .18s ease,transform .18s ease}',
      '#unlock-toast.on{opacity:1;transform:translate(-50%,0)}'
    ].join('');
    (d.head || d.documentElement).appendChild(s);
  }

  function toast(msg) {
    style();
    if (!toastEl || !toastEl.parentNode) {
      toastEl = d.createElement('div');
      toastEl.id = 'unlock-toast';
      toastEl.setAttribute('role', 'status');
      (d.body || d.documentElement).appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (toastEl) toastEl.classList.remove('on'); }, 1800);
  }

  /* 当前 tab 被锁 → 落到本组第一个未锁 tab（避免开局停在锁住的面板里） */
  function ensureActive() {
    GROUPS.forEach(function (g) {
      var box = d.querySelector('.tabs[data-group="' + g + '"]');
      if (!box) return;
      var on = box.querySelector('button.on');
      if (on && !on.classList.contains('locked')) return;
      var pick = null;
      [].forEach.call(box.children, function (b) {
        if (!pick && b.tagName === 'BUTTON' && b.getAttribute('data-tab') && !b.classList.contains('locked')) pick = b;
      });
      if (pick && pick !== on) { try { pick.click(); } catch (e) { } }
    });
  }

  function paint() {
    if (!isStory()) return;
    eachTab(function (b) {
      var id = tabId(b), locked = !isUnlocked(id);
      b.classList.toggle('locked', locked);
      if (locked) {
        b.setAttribute('data-lock', '1');
        b.setAttribute('aria-disabled', 'true');
        b.setAttribute('title', HINT);
      } else {
        b.removeAttribute('data-lock');
        b.removeAttribute('aria-disabled');
        if (b.getAttribute('title') === HINT) b.removeAttribute('title');
      }
    });
    ensureActive();
    paintedSig = baseSig();
  }

  /* ── 交互：锁住的 tab 只提示，不切换、不发请求 ── */
  function onClick(ev) {
    var t = ev.target;
    var b = (t && t.closest) ? t.closest('.tabs button[data-tab]') : null;
    if (!b || !b.classList.contains('locked')) return;
    if (ev.preventDefault) ev.preventDefault();
    if (ev.stopPropagation) ev.stopPropagation();
    if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    toast('🔒 ' + tabName(b) + ' · ' + HINT);
  }

  function onUnlock(ev) { unlock(ev && ev.detail); }

  function boot() {
    if (!isStory()) return;
    style();
    syncBase();
    paint();
    /* 拦截必须抢在「切面板」之前：ui12.js:210 与 ui1100.js:90 也在 document 捕获阶段监听，
       且它们先注册（ui12 在 app.html 头部加载）；同一节点同一相位按注册顺序执行，所以只挂
       document 会被抢先切走面板。window 捕获阶段严格早于 document 捕获，故以 window 为主、
       document 为兜底（onClick 内部对未锁 tab 直接 return，不影响正常切换）。 */
    if (w.addEventListener) w.addEventListener('click', onClick, true);
    d.addEventListener('click', onClick, true);
    d.addEventListener('baker:unlock', onUnlock);
    w.addEventListener('baker:unlock', onUnlock);
    /* 故事层可能在 unlock.js 之后才建好引擎 / 推进关卡 / 写 BAKER_UNLOCKS：
       开局密集校准几次，之后低频轮询兜底 */
    [60, 200, 400, 800, 1400].forEach(function (ms) { setTimeout(tick, ms); });
    var ticks = 0;
    var iv = setInterval(function () {
      if (ticks++ > 600) { clearInterval(iv); return; }
      tick();
    }, 1200);
  }

  /* ── 对外 ── */
  w.__unlockPanel = function (id) { return unlock(id); };
  w.BakerUnlock = {
    set: set,
    unlock: unlock,
    isUnlocked: isUnlocked,
    list: list,
    refresh: function () { mode = 'auto'; paintedSig = null; tick(); return list(); },
    isStory: isStory,
    hint: HINT
  };

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0); });
  else setTimeout(boot, 0);
})(window, document);
