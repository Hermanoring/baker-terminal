/* ============================================================
 * BAKER TERMINAL · 消息中心（Message Center）
 * v19.19：把旧的「消息提醒」浮层升级为固定在顶栏下的消息中心。
 *
 * 数据来源：window.__E（ui.js 创建的引擎实例，读档后会被替换）
 *   E.news / E.blockOrders / E.marginCall / E.marginRatio()
 *   E.log / E.cm[code].spot / E.stk[k].price / E.turn / E.state / E.equity()
 *
 * 持久化：localStorage
 *   baker.alerts.v1   { watch:[代码…], thresh:2.5, feed:[…], unread:N }（兼容 v19.18 及更早的结构）
 *   baker.alerts.pin  '1' / '0'  置顶（点面板外不自动关闭，重载后保留）
 *
 * 公开 API（旧名保持兼容）：
 *   window.BAKER_ALERTS          状态对象（watch / feed / unread …）
 *   window.bakerAlert(kind,text) 推一条提醒（老模块仍在调用，kind 兼容 bad/up/dn）
 *   window.bakerWatchAdd(code) / bakerWatchDrop(code) / bakerWatchToggle(code)
 *   window.bakerWatchAll()       → 当前关注代码数组（副本）
 *   window.bakerMsgOpen(bool)    → 打开/关闭/切换面板，返回最终状态
 *
 * 不依赖外部字体 / 图片 / 网络请求；所有样式由本文件注入（前缀 mc-）。
 * ========================================================== */
(function (root) {
  'use strict';

  var doc = root.document;
  if (!doc) return;

  var KEY = 'baker.alerts.v1';
  var PIN_KEY = 'baker.alerts.pin';
  var MAX_FEED = 120;          /* 消息列表上限（保留最近 120 条） */
  var POLL_MS = 700;           /* 轮询间隔，与 v19.18 一致 */
  var THR_MIN = 0.5;
  var THR_MAX = 20;
  var THR_DEF = 2.5;
  var MAX_WATCH = 40;
  var MAX_WATCH_SELECT = 40;
  var LOG_KEYS = /强平|追保|立案|禁入|处罚|交割|审计/;

  /* kind → 分组标签页：news 情报 / order 系统 / margin 风险 / watch 关注 / info 系统 / system 系统 */
  var TAB_OF = { news: 'intel', order: 'sys', margin: 'risk', watch: 'watch', info: 'sys', system: 'sys' };
  var KIND_TXT = { news: '情报', order: '系统', margin: '风险', watch: '关注', info: '信息', system: '系统' };
  var TABS = [
    { k: 'all', label: '全部' },
    { k: 'watch', label: '关注' },
    { k: 'risk', label: '风险' },
    { k: 'intel', label: '情报' },
    { k: 'sys', label: '系统' }
  ];

  /* 状态对象：保留 v19.18 的字段名（watch/feed/unread/seen…/base/lastPx/alerted…） */
  var S = {
    ready: false,
    open: false,
    pin: false,
    tab: 'all',
    q: '',
    thresh: THR_DEF,
    watch: [],
    feed: [],
    unread: 0,
    seenNews: {},
    seenBlock: {},
    seenLog: 0,
    seenCall: 0,
    over: false,
    base: {},
    lastPx: {},
    alerted: {},
    flashUntil: {},
    _rev: 0
  };

  var lastEngine = null;
  var listKey = '';
  var watchKey = '';
  var pickKey = '';
  var beepCtx = null;
  var beepCtor = null;
  var toasts = [];

  /* ---------------- 小工具 ---------------- */

  function el(id) { return doc.getElementById(id); }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;';
    });
  }

  function normCode(c) {
    if (c == null) return '';
    c = String(c).trim();
    if (!c || c.length > 40) return '';
    return c;
  }

  /* kind 归一：旧调用点传过 'bad' / 'warn' / 'up' / 'dn' */
  function normKind(k) {
    k = String(k == null ? '' : k).toLowerCase();
    if (k === 'bad' || k === 'warn' || k === 'risk') return 'margin';
    if (k === 'up' || k === 'dn' || k === 'down' || k === 'watch') return 'watch';
    if (k === 'news') return 'news';
    if (k === 'order') return 'order';
    if (k === 'margin') return 'margin';
    if (k === 'system') return 'system';
    return 'info';
  }

  function fmtPx(v) {
    if (v == null || !isFinite(v)) return '—';
    if (Math.abs(v) >= 1000) return String(Math.round(v));
    if (Math.abs(v) >= 100) return v.toFixed(1);
    return v.toFixed(2);
  }

  function money0(v) {
    if (v == null || !isFinite(v)) return '—';
    return (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  }

  /* ---------------- 引擎访问 ---------------- */

  function eng() { return root.__E || root.__baker || null; }

  function stkKey(code) { return code.slice(4); }

  /* 价格：期货 TSE.GLD → __E.cm[code].spot；股票 STK.RHODES → __E.stk['RHODES'].price */
  function pxOf(code) {
    var E = eng();
    if (!E || !code) return null;
    code = String(code);
    if (code.slice(0, 4) === 'STK.') {
      var s = E.stk && E.stk[stkKey(code)];
      var p = s ? s.price : null;
      return (typeof p === 'number' && isFinite(p)) ? p : null;
    }
    var c = E.cm && E.cm[code];
    var spot = c ? c.spot : null;
    return (typeof spot === 'number' && isFinite(spot)) ? spot : null;
  }

  /* 名称：期货 __E.cm[code].name；股票 __E.stk[k].name */
  function nameOf(code) {
    var E = eng();
    if (!E || !code) return String(code || '');
    code = String(code);
    if (code.slice(0, 4) === 'STK.') {
      var s = E.stk && E.stk[stkKey(code)];
      return (s && s.name) || stkKey(code);
    }
    var c = E.cm && E.cm[code];
    return (c && c.name) || code;
  }

  /* 可关注标的：E.quotes() 的期货 code + 股票 'STK.'+key，最多 40 项 */
  function watchables() {
    var E = eng();
    var out = [];
    var seen = {};
    if (!E) return out;
    if (typeof E.quotes === 'function') {
      try {
        var qs = E.quotes() || [];
        for (var i = 0; i < qs.length; i++) {
          var q = qs[i];
          if (!q || !q.code || seen[q.code]) continue;
          seen[q.code] = 1;
          out.push({ code: q.code, name: q.name || q.code });
        }
      } catch (e) { }
    }
    var stk = E.stk || {};
    for (var k in stk) {
      if (!Object.prototype.hasOwnProperty.call(stk, k)) continue;
      var code = 'STK.' + k;
      if (seen[code]) continue;
      seen[code] = 1;
      out.push({ code: code, name: (stk[k] && stk[k].name) || k });
    }
    return out.slice(0, MAX_WATCH_SELECT);
  }

  /* ---------------- 持久化 ---------------- */

  function store() {
    try { return root.localStorage; } catch (e) { return null; }
  }

  function load() {
    var raw = null;
    try { var ls = store(); raw = ls ? ls.getItem(KEY) : null; } catch (e) { raw = null; }
    var o = null;
    try { o = raw ? JSON.parse(raw) : null; } catch (e) { o = null; }
    if (!o || typeof o !== 'object') o = {};

    /* watch 兼容：数组 / 逗号分隔字符串 / 对象（{code:true}）——读旧结构不能崩 */
    var w = o.watch;
    var list = [];
    if (Object.prototype.toString.call(w) === '[object Array]') list = w;
    else if (typeof w === 'string') list = w.split(/[,，;\s]+/);
    else if (w && typeof w === 'object') {
      for (var k in w) if (Object.prototype.hasOwnProperty.call(w, k) && w[k]) list.push(k);
    }
    var seen = {};
    S.watch = [];
    for (var i = 0; i < list.length; i++) {
      var c = normCode(list[i]);
      if (!c || seen[c]) continue;
      seen[c] = 1;
      S.watch.push(c);
      if (S.watch.length >= MAX_WATCH) break;
    }

    /* 阈值：兼容 thresh / threshold，脏数据回退默认 */
    var t = parseFloat(o.thresh != null ? o.thresh : o.threshold);
    S.thresh = isFinite(t) ? clamp(t, THR_MIN, THR_MAX) : THR_DEF;

    /* 旧结构可能带 feed/unread；字段名兼容 {text|m|msg} 与 {kind|k}，脏数据直接跳过 */
    var fd = o.feed;
    S.feed = [];
    S.unread = 0;
    if (Object.prototype.toString.call(fd) === '[object Array]') {
      for (var j = 0; j < fd.length && S.feed.length < MAX_FEED; j++) {
        var it = fd[j];
        if (!it || typeof it !== 'object') continue;
        var txt = it.text != null ? it.text : (it.m != null ? it.m : (it.msg != null ? it.msg : ''));
        txt = String(txt == null ? '' : txt);
        if (!txt) continue;
        S.feed.push({
          turn: String(it.turn != null ? it.turn : (it.t != null ? it.t : '--')),
          kind: normKind(it.kind != null ? it.kind : (it.k != null ? it.k : 'info')),
          text: txt,
          ts: +it.ts || Date.now(),
          read: !!it.read
        });
      }
      var un = parseInt(o.unread, 10);
      S.unread = Math.max(0, Math.min(S.feed.length,
        isFinite(un) ? un : S.feed.filter(function (x) { return !x.read; }).length));
    }
  }

  function loadPin() {
    try { S.pin = store().getItem(PIN_KEY) === '1'; } catch (e) { S.pin = false; }
  }

  function save() {
    try {
      store().setItem(KEY, JSON.stringify({
        v: 2, watch: S.watch, thresh: S.thresh, feed: S.feed, unread: S.unread
      }));
    } catch (e) { }
  }

  function savePin() {
    try { store().setItem(PIN_KEY, S.pin ? '1' : '0'); } catch (e) { }
  }

  /* ---------------- 关注操作 ---------------- */

  function addWatch(code) {
    code = normCode(code);
    if (!code) return false;
    if (S.watch.indexOf(code) >= 0) return false;
    if (S.watch.length >= MAX_WATCH) {
      notify('info', '关注列表已满（最多 ' + MAX_WATCH + ' 项）');
      return false;
    }
    S.watch.push(code);
    var px = pxOf(code);
    if (px != null) { S.base[code] = px; S.lastPx[code] = px; }
    S.alerted[code] = false;
    save();
    paintWatch(true);
    paintPick(true);
    return true;
  }

  function dropWatch(code) {
    code = normCode(code);
    var i = S.watch.indexOf(code);
    if (i < 0) return false;
    S.watch.splice(i, 1);
    delete S.base[code];
    delete S.lastPx[code];
    delete S.alerted[code];
    delete S.flashUntil[code];
    save();
    paintWatch(true);
    paintPick(true);
    return true;
  }

  function toggleWatch(code) {
    code = normCode(code);
    if (!code) return false;
    if (S.watch.indexOf(code) >= 0) { dropWatch(code); return false; }
    return addWatch(code);
  }

  /* ---------------- 提示音 ---------------- */

  function beep() {
    try {
      var st = root.BAKER_SETTINGS;
      if (!st) return;
      var snd = (st.sound && typeof st.sound === 'object') ? st.sound : st;
      if (snd.muted || st.muted) return;
      var vol = snd.volume;
      if (vol == null) vol = st.volume;
      if (vol == null) vol = 0;
      if (vol > 1) vol = vol / 100;          /* 允许 0–100 的写法 */
      if (!(vol > 0)) return;
      var Ctx = root.AudioContext || root.webkitAudioContext;
      if (!Ctx) return;
      if (!beepCtx || beepCtor !== Ctx) { beepCtx = new Ctx(); beepCtor = Ctx; }
      if (beepCtx.state === 'suspended' && typeof beepCtx.resume === 'function') beepCtx.resume();
      var t0 = beepCtx.currentTime || 0;
      var osc = beepCtx.createOscillator();
      var gain = beepCtx.createGain();
      osc.type = 'square';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(Math.min(0.2, Math.max(0.02, vol * 0.35)), t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
      osc.connect(gain);
      gain.connect(beepCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.045);
      root.setTimeout(function () {
        try { osc.disconnect(); } catch (e) { }
        try { gain.disconnect(); } catch (e) { }
      }, 180);
    } catch (e) { /* 静默失败：没有音频设备 / 未授权 / 设置模块未加载 */ }
  }

  /* ---------------- 浮层提示（旧 toast 的替代） ---------------- */

  function toast(text, hot) {
    if (!doc.body) return;
    var t = doc.createElement('div');
    t.className = 'mc-toast' + (hot ? ' mc-hot' : '');
    t.textContent = String(text == null ? '' : text).slice(0, 90);
    doc.body.appendChild(t);
    toasts.push(t);
    while (toasts.length > 3) {
      var old = toasts.shift();
      if (old && old.parentNode) old.parentNode.removeChild(old);
    }
    root.setTimeout(function () {
      if (t.parentNode) t.parentNode.removeChild(t);
      var i = toasts.indexOf(t);
      if (i >= 0) toasts.splice(i, 1);
    }, 2800);
  }

  /* ---------------- 消息推送（公开 API） ---------------- */

  function turnTag() {
    var E = eng();
    if (!E) return '--';
    var t = +E.turn;
    if (!isFinite(t)) return '--';
    var m = +E.maxTurn;
    if (isFinite(m) && m > 0 && t > m) t = m;
    return 'D' + (t < 10 ? '0' + t : String(t));
  }

  function notify(kind, text) {
    var k = normKind(kind);
    var item = {
      turn: turnTag(),
      kind: k,
      text: String(text == null ? '' : text),
      ts: Date.now(),
      read: false
    };
    S.feed.unshift(item);
    if (S.feed.length > MAX_FEED) S.feed.length = MAX_FEED;
    S.unread++;
    S._rev++;
    save();
    beep();
    if (item.text) toast(item.text, k === 'margin' || k === 'system');
    paintBadge();
    paintTabs();
    paintList();
    return item;
  }

  /* ---------------- 声音 / 头部 / 角标 ---------------- */

  function paintBadge() {
    var v = S.unread;
    var txt = v > 99 ? '99+' : String(v);
    var badge = el('mc-badge');
    if (badge) {
      badge.textContent = txt;
      badge.classList.toggle('mc-hide', v <= 0);
    }
    var btn = el('btn-msg');
    if (btn) {
      btn.title = v > 0 ? ('消息中心 · ' + v + ' 条未读') : '消息中心';
      btn.classList.toggle('mc-has', v > 0);
    }
  }

  function paintHead() {
    var n = el('mc-unread');
    if (n) {
      n.textContent = S.unread > 99 ? '99+' : String(S.unread);
      n.classList.toggle('mc-zero', S.unread <= 0);
    }
    var pin = el('mc-pin');
    if (pin) {
      pin.classList.toggle('mc-on', S.pin);
      pin.title = S.pin ? '已置顶（点面板外不关闭）' : '置顶：点面板外不关闭';
    }
  }

  function paintTabs() {
    var box = el('mc-tabs');
    if (!box) return;
    var counts = { all: S.feed.length, watch: 0, risk: 0, intel: 0, sys: 0 };
    for (var i = 0; i < S.feed.length; i++) {
      var t = TAB_OF[normKind(S.feed[i].kind)] || 'sys';
      counts[t] = (counts[t] || 0) + 1;
    }
    var btns = box.querySelectorAll('[data-mc-tab]');
    for (var j = 0; j < btns.length; j++) {
      var k = btns[j].getAttribute('data-mc-tab');
      btns[j].classList.toggle('mc-on', k === S.tab);
      var num = btns[j].querySelector('i');
      if (num) num.textContent = counts[k] || 0;
    }
  }

  /* ---------------- 消息列表 ---------------- */

  function itemHtml(f, idx, k) {
    var tab = TAB_OF[k] || 'sys';
    return '<div class="mc-item' + (f.read ? '' : ' mc-new') + '" data-mc-i="' + idx + '">'
      + '<span class="mc-turn">' + esc(f.turn || '--') + '</span>'
      + '<span class="mc-tag mc-t-' + tab + '">' + esc(KIND_TXT[k] || '信息') + '</span>'
      + '<span class="mc-txt">' + esc(f.text) + '</span>'
      + '</div>';
  }

  function paintList(force) {
    var box = el('mc-list');
    if (!box) return;
    var key = S._rev + '|' + S.tab + '|' + S.q;
    if (!force && key === listKey) return;
    listKey = key;

    var q = S.q ? String(S.q).trim().toLowerCase() : '';
    var rows = [];
    for (var i = 0; i < S.feed.length; i++) {
      var f = S.feed[i];
      var k = normKind(f.kind);
      if (S.tab !== 'all' && TAB_OF[k] !== S.tab) continue;
      if (q) {
        var hay = (String(f.text || '') + ' ' + String(f.turn || '') + ' ' + (KIND_TXT[k] || '')).toLowerCase();
        if (hay.indexOf(q) < 0) continue;
      }
      rows.push(itemHtml(f, i, k));
    }
    if (!rows.length) {
      var msg = S.feed.length ? '没有匹配的消息' : '暂无消息';
      if (q) msg = '没有匹配「' + esc(S.q) + '」的消息';
      box.innerHTML = '<div class="mc-empty">' + msg + '</div>';
      return;
    }
    box.innerHTML = rows.join('');
  }

  /* ---------------- 关注区 ---------------- */

  function chipHtml(code) {
    var px = pxOf(code);
    var base = S.base[code];
    var pct = (px != null && base) ? (px / base - 1) * 100 : null;
    var cls = '';
    var num = '—';
    if (pct != null && isFinite(pct)) {
      cls = ' ' + (pct >= 0 ? 'mc-up' : 'mc-dn');
      num = (pct >= 0 ? '+' : '') + pct.toFixed(1) + '%';
    }
    var hot = (S.flashUntil[code] || 0) > Date.now() ? ' mc-hot' : '';
    var tip = nameOf(code) + ' · ' + (base ? ('关注时 ' + fmtPx(base)) : '等待基准价');
    return '<span class="mc-chip' + cls + hot + '" data-mc-code="' + esc(code) + '" title="' + esc(tip) + '">'
      + '<span class="mc-cn">' + esc(nameOf(code)) + '</span>'
      + '<span class="mc-px">' + fmtPx(px) + '</span>'
      + '<span class="mc-pct">' + num + '</span>'
      + '<span data-mc-drop="' + esc(code) + '" title="取消关注">✕</span>'
      + '</span>';
  }

  function paintWatch(force) {
    var wc = el('mc-wcount');
    if (wc) wc.textContent = String(S.watch.length);
    var box = el('mc-watch');
    if (!box) return;
    var html = '';
    for (var i = 0; i < S.watch.length; i++) html += chipHtml(S.watch[i]);
    if (!html) html = '<span class="mc-dim">未关注任何对象</span>';
    if (!force && html === watchKey) return;
    watchKey = html;
    box.innerHTML = html;
  }

  function paintPick(force) {
    var sel = el('mc-pick');
    if (!sel) return;
    var list = watchables();
    var key = '';
    for (var i = 0; i < list.length; i++) key += list[i].code + (S.watch.indexOf(list[i].code) >= 0 ? '+' : '-') + '|';
    if (!force && key === pickKey) return;
    pickKey = key;

    var cur = sel.value || '';
    var html = '';
    for (var j = 0; j < list.length; j++) {
      var it = list[j];
      var on = S.watch.indexOf(it.code) >= 0;
      html += '<option value="' + esc(it.code) + '"' + (on ? ' disabled' : '') + '>'
        + esc((on ? '✓ ' : '') + it.code + ' · ' + it.name) + '</option>';
    }
    if (!html) html = '<option value="">（暂无可关注标的）</option>';
    sel.innerHTML = html;

    if (cur) { sel.value = cur; if (sel.value !== cur) sel.selectedIndex = 0; }
    if (sel.options && sel.selectedOptions && sel.selectedOptions[0] && sel.selectedOptions[0].disabled) {
      for (var m = 0; m < sel.options.length; m++) {
        if (!sel.options[m].disabled) { sel.selectedIndex = m; break; }
      }
    }
  }

  function paintAll() {
    paintHead();
    paintBadge();
    paintTabs();
    paintList(true);
    paintWatch(true);
    paintPick(true);
  }

  /* 每轮轮询只做必要重绘：关着时只刷角标，打开时才刷列表 / 关注价 */
  function render() {
    if (!S.ready) return;
    paintBadge();
    if (!S.open) return;
    paintHead();
    paintTabs();
    paintList();
    paintWatch();
  }

  /* ---------------- 面板开合 ---------------- */

  function applyOpen(v) {
    var p = el('mc-panel');
    if (p) p.style.display = v ? 'flex' : 'none';
    var b = el('btn-msg');
    if (b) b.classList.toggle('mc-on', v);
    /* 兼容 v10.js 命令面板的「提醒中心」入口（#lab-alert 开合代理） */
    var proxy = el('lab-alert');
    if (proxy) proxy.style.display = v ? 'flex' : 'none';
  }

  function setOpen(v) {
    v = !!v;
    var changed = (v !== S.open);
    S.open = v;
    applyOpen(v);
    if (changed) {
      if (v) paintAll();
      else paintBadge();
    }
  }

  /* ---------------- 面板事件 ---------------- */

  function onPanelClick(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;

    var tab = t.closest('[data-mc-tab]');
    if (tab) {
      S.tab = tab.getAttribute('data-mc-tab') || 'all';
      paintTabs();
      paintList();
      ev.preventDefault();
      return;
    }

    if (t.closest('#mc-pin')) { togglePin(); return; }
    if (t.closest('#mc-close')) { setOpen(false); return; }
    if (t.closest('#mc-readall')) { markAllRead(); return; }
    if (t.closest('#mc-clear')) { clearFeed(); return; }
    if (t.closest('#mc-add')) { addFromPick(); return; }

    var drop = t.closest('[data-mc-drop]');
    if (drop) { dropWatch(drop.getAttribute('data-mc-drop')); return; }

    var item = t.closest('.mc-item');
    if (item) { markRead(parseInt(item.getAttribute('data-mc-i'), 10)); }
  }

  function onPanelChange(ev) {
    var t = ev.target;
    if (!t || t.id !== 'mc-thr') return;
    var v = parseFloat(t.value);
    if (!isFinite(v) || v <= 0) { t.value = String(S.thresh); return; }
    S.thresh = clamp(v, THR_MIN, THR_MAX);
    t.value = String(S.thresh);
    save();
  }

  function onSearch(ev) {
    var v = ev.target ? ev.target.value : '';
    S.q = String(v == null ? '' : v);
    paintList();
  }

  function onKeyDown(ev) {
    if (!S.open) return;
    var k = ev.key || ev.keyCode;
    if (k === 'Escape' || k === 'Esc' || k === 27) setOpen(false);
  }

  /* 点击面板外关闭（置顶时除外）；捕获阶段，避免被应用自己的委托吃掉 */
  function onDocClick(ev) {
    if (!S.open || S.pin) return;
    var t = ev.target;
    var panel = el('mc-panel');
    var btn = el('btn-msg');
    if (panel && panel.contains(t)) return;
    if (btn && btn.contains(t)) return;
    setOpen(false);
  }

  function togglePin() {
    S.pin = !S.pin;
    savePin();
    paintHead();
    if (S.pin) setOpen(true);
  }

  function markAllRead() {
    if (!S.feed.length) return;
    for (var i = 0; i < S.feed.length; i++) S.feed[i].read = true;
    S.unread = 0;
    S._rev++;
    save();
    paintHead();
    paintBadge();
    paintTabs();
    paintList(true);
  }

  function clearFeed() {
    S.feed = [];
    S.unread = 0;
    S._rev++;
    save();
    listKey = '';
    paintHead();
    paintBadge();
    paintTabs();
    paintList(true);
  }

  function markRead(i) {
    if (!(i >= 0 && i < S.feed.length)) return;
    var f = S.feed[i];
    if (!f || f.read) return;
    f.read = true;
    if (S.unread > 0) S.unread--;
    S._rev++;
    save();
    paintHead();
    paintBadge();
    paintTabs();
    paintList(true);
  }

  function addFromPick() {
    var sel = el('mc-pick');
    if (!sel) return;
    var code = sel.value;
    if (!code) return;
    if (!addWatch(code)) {
      if (S.watch.indexOf(code) >= 0) notify('info', '「' + nameOf(code) + '」已在关注列表');
    }
    paintPick(true);
  }

  function bindPanel() {
    var p = el('mc-panel');
    if (p) {
      p.addEventListener('click', onPanelClick, false);
      p.addEventListener('change', onPanelChange, false);
    }
    var q = el('mc-q');
    if (q) {
      q.addEventListener('input', onSearch, false);
      q.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') ev.preventDefault();
      }, false);
    }
    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('click', onDocClick, true);
  }

  /* ---------------- 轮询 ---------------- */

  function onEngineChange(E) {
    lastEngine = E;
    S.base = {};
    S.lastPx = {};
    S.alerted = {};
    S.flashUntil = {};
    S.seenLog = (E.log || []).length;      /* 读档 / 换引擎时不重播历史日志 */
    S.seenCall = +E.marginCall || 0;
    S.over = false;
    /* 挂载/读档时既已结案的新闻与既有挂单不再重播，只提示之后发生的事件 */
    var ns = E.news || [];
    for (var i = 0; i < ns.length; i++) {
      if (ns[i] && ns[i].id && ns[i].resolved && S.seenNews[ns[i].id] !== 2) S.seenNews[ns[i].id] = 2;
    }
    var bs = E.blockOrders || [];
    for (var j = 0; j < bs.length; j++) {
      if (bs[j] && bs[j].id && !S.seenBlock[bs[j].id]) S.seenBlock[bs[j].id] = 1;
    }
  }

  function tick() {
    var E = eng();
    if (!E) { render(); return; }

    if (E !== lastEngine) onEngineChange(E);

    /* ① 新闻结案 */
    var news = E.news || [];
    for (var i = 0; i < news.length; i++) {
      var n = news[i];
      if (!n || !n.id) continue;
      if (!S.seenNews[n.id]) S.seenNews[n.id] = 1;
      if (n.resolved && S.seenNews[n.id] === 1) {
        S.seenNews[n.id] = 2;
        if (n.stk) continue;
        var head = String(n.headline || n.id).slice(0, 26);
        notify('news', '「' + head + '」' + (n.status || '已落定') + '（' + (n.codeName || '') + '）');
      }
    }

    /* ② 大宗挂单 */
    var blocks = E.blockOrders || [];
    for (var b = 0; b < blocks.length; b++) {
      var bo = blocks[b];
      if (!bo || !bo.id || S.seenBlock[bo.id]) continue;
      S.seenBlock[bo.id] = 1;
      var nm = bo.name || bo.code || '—';
      var dv = (bo.ref && bo.px) ? (bo.px / bo.ref - 1) * 100 : null;
      notify('order', '大宗挂盘 ' + bo.id + '　' + nm
        + '　' + (dv == null ? '' : (dv >= 0 ? '溢价 ' : '折价 ') + Math.abs(dv).toFixed(1) + '%　')
        + (bo.lots || 0) + ' 手 @ ' + (bo.px || '—'));
    }

    /* ③ 追保 / 强平 */
    var mc = +E.marginCall || 0;
    if (mc > S.seenCall) {
      S.seenCall = mc;
      var ratio = (typeof E.marginRatio === 'function') ? E.marginRatio() : NaN;
      notify('margin', '保证金告急：维持担保比例 ' + (isFinite(ratio) ? (ratio * 100).toFixed(1) + '%' : '—') + '，已触发追保');
    }

    /* ④ 日志关键词 */
    var logs = E.log || [];
    if (logs.length < S.seenLog) S.seenLog = logs.length;
    for (var j = S.seenLog; j < logs.length; j++) {
      var lv = logs[j];
      var txt = (lv && typeof lv === 'object') ? String(lv.text || '') : String(lv == null ? '' : lv);
      if (LOG_KEYS.test(txt)) notify('margin', txt.slice(0, 42));
    }
    S.seenLog = logs.length;

    /* ⑤ 关注对象涨跌超阈值（滞回：跌回阈值内才重新武装，避免每 700ms 重报） */
    for (var w = 0; w < S.watch.length; w++) {
      var code = S.watch[w];
      var px = pxOf(code);
      if (px == null || !(px > 0)) continue;
      if (!S.base[code]) S.base[code] = px;
      S.lastPx[code] = px;
      var pct = (px / S.base[code] - 1) * 100;
      if (!isFinite(pct)) continue;
      var hit = Math.abs(pct) >= S.thresh;
      if (hit && !S.alerted[code]) {
        S.alerted[code] = true;
        S.flashUntil[code] = Date.now() + 4500;
        notify('watch', '关注 ' + nameOf(code) + ' 较关注时 ' + money0(pct) + '，现价 ' + fmtPx(px) + '（阈值 ±' + S.thresh + '%）');
      } else if (!hit && S.alerted[code]) {
        S.alerted[code] = false;
      }
    }

    /* ⑥ 结算 */
    if (E.state === 'over' && !S.over) {
      S.over = true;
      notify('system', '本局结束：净值 ' + (typeof E.equity === 'function' ? Math.round(E.equity()) : '—') + '，评级见结算面板');
    } else if (E.state !== 'over' && S.over) {
      S.over = false;
    }

    render();
  }

  function poll() {
    try { tick(); } catch (e) { /* 轮询兜底：任何脏数据都不应把终端拖崩 */ }
  }

  /* ---------------- 构建 DOM ---------------- */

  var CSS = [
    '/* BAKER · 消息中心 v19.19（全部样式由 alerts.js 注入） */',
    '#btn-msg{display:inline-flex;align-items:center;gap:5px}',
    '#btn-msg.mc-on{border-color:#f5e300!important;color:#f5e300!important}',
    '#btn-msg .mc-bell{font-size:12px;line-height:1}',
    '#btn-msg .mc-lab{letter-spacing:1px}',
    '#btn-msg .mc-badge{display:inline-block;min-width:15px;height:15px;padding:0 4px;border-radius:999px;background:#e5484d;color:#fff;font-size:10px;line-height:15px;text-align:center;font-weight:700;box-shadow:0 0 0 1px rgba(0,0,0,.4)}',
    '#btn-msg .mc-badge.mc-hide{display:none}',
    '#mc-panel{position:fixed;top:46px;right:14px;width:520px;max-height:62vh;overflow:auto;z-index:80;display:none;flex-direction:column;text-align:left;background:#0b0c08;border:1px solid #33352a;border-radius:6px;box-shadow:0 18px 48px rgba(0,0,0,.72);color:#cfd3bd;font-family:inherit;font-size:12px;line-height:1.55}',
    '#mc-panel *{box-sizing:border-box}',
    '#mc-panel .mc-head{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:8px;padding:7px 10px;background:#12140c;border-bottom:1px solid #33352a}',
    '#mc-panel .mc-title{font-size:13px;font-weight:700;letter-spacing:2px;color:#f5e300}',
    '#mc-panel .mc-num{min-width:20px;padding:0 6px;border:1px solid rgba(245,227,0,.4);border-radius:999px;background:rgba(245,227,0,.12);color:#f5e300;font-size:11px;font-weight:700;line-height:16px;text-align:center}',
    '#mc-panel .mc-num.mc-zero{color:#8b8f78;border-color:#3a3d2a;background:transparent}',
    '#mc-panel .mc-sp{flex:1}',
    '#mc-panel .mc-ico{padding:3px 6px;border:1px solid transparent;border-radius:4px;background:transparent;color:#9a9f86;font-family:inherit;font-size:13px;line-height:1;cursor:pointer}',
    '#mc-panel .mc-ico:hover{color:#f5e300;border-color:#4a4d36;background:rgba(245,227,0,.06)}',
    '#mc-panel .mc-ico.mc-on{color:#f5e300;border-color:rgba(245,227,0,.55);background:rgba(245,227,0,.12)}',
    '#mc-panel .mc-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:6px 10px;background:#0e100a;border-bottom:1px solid #26281c}',
    '#mc-panel .mc-tabs button[data-mc-tab]{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border:1px solid #33352a;border-radius:3px;background:transparent;color:#a9ad95;font-family:inherit;font-size:11px;cursor:pointer}',
    '#mc-panel .mc-tabs button[data-mc-tab]:hover{border-color:#5a5e3f;color:#e6e8d6}',
    '#mc-panel .mc-tabs button[data-mc-tab].mc-on{border-color:#f5e300;background:rgba(245,227,0,.13);color:#f5e300}',
    '#mc-panel .mc-tabs i{font-style:normal;font-size:10px;opacity:.7}',
    '#mc-panel .mc-gap{flex:1}',
    '#mc-panel .mc-mini{padding:2px 7px;border:1px solid #33352a;border-radius:3px;background:transparent;color:#9a9f86;font-family:inherit;font-size:11px;cursor:pointer}',
    '#mc-panel .mc-mini:hover{border-color:#f5e300;color:#f5e300}',
    '#mc-panel .mc-search{padding:6px 10px;border-bottom:1px solid #26281c}',
    '#mc-panel #mc-q{width:100%;padding:5px 8px;border:1px solid #33352a;border-radius:3px;background:#0f110a;color:#dfe3cb;font-family:inherit;font-size:12px;outline:none}',
    '#mc-panel #mc-q:focus{border-color:#6b6f3f}',
    '#mc-panel #mc-q::placeholder{color:#6f7460}',
    '#mc-panel .mc-list{flex:1 0 auto;min-height:44px}',
    '#mc-panel .mc-item{display:flex;align-items:baseline;gap:7px;padding:5px 10px;border-bottom:1px solid #1d1f15;cursor:pointer}',
    '#mc-panel .mc-item:hover{background:rgba(245,227,0,.05)}',
    '#mc-panel .mc-item.mc-new{background:rgba(245,227,0,.04);box-shadow:inset 2px 0 0 #f5e300}',
    '#mc-panel .mc-turn{flex:0 0 auto;color:#6f7460;font-size:10px;font-variant-numeric:tabular-nums}',
    '#mc-panel .mc-tag{flex:0 0 auto;padding:0 4px;border:1px solid #3a3d2a;border-radius:2px;color:#a2a78c;font-size:10px;line-height:15px}',
    '#mc-panel .mc-t-intel{color:#8fc7ff;border-color:rgba(143,199,255,.38)}',
    '#mc-panel .mc-t-risk{color:#ff7a6e;border-color:rgba(255,122,110,.42)}',
    '#mc-panel .mc-t-watch{color:#f5e300;border-color:rgba(245,227,0,.42)}',
    '#mc-panel .mc-t-sys{color:#a2a78c;border-color:#3a3d2a}',
    '#mc-panel .mc-txt{flex:1;min-width:0;color:#cfd3bd;word-break:break-word}',
    '#mc-panel .mc-empty{padding:18px 12px;color:#6f7460;font-size:12px;text-align:center}',
    '#mc-panel .mc-sec{padding:7px 10px 9px;background:#0d0f09;border-top:1px solid #33352a}',
    '#mc-panel .mc-sech{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:#9a9f86;font-size:11px;letter-spacing:1px}',
    '#mc-panel .mc-wc{color:#f5e300;font-weight:700}',
    '#mc-panel .mc-thr{display:inline-flex;align-items:center;gap:4px;margin-left:auto;letter-spacing:0}',
    '#mc-panel #mc-thr{width:56px;padding:2px 5px;border:1px solid #33352a;border-radius:3px;background:#0f110a;color:#dfe3cb;font-family:inherit;font-size:11px;text-align:right;outline:none}',
    '#mc-panel #mc-thr:focus{border-color:#6b6f3f}',
    '#mc-panel .mc-chips{display:flex;flex-wrap:wrap;align-items:center;gap:5px;min-height:22px}',
    '#mc-panel .mc-chip{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:1px 3px 1px 7px;border:1px solid #33352a;border-radius:999px;background:#15170e;color:#c8ccb4;font-size:11px}',
    '#mc-panel .mc-chip.mc-up{border-color:rgba(255,107,107,.5);background:rgba(255,107,107,.08);color:#ff9a9a}',
    '#mc-panel .mc-chip.mc-dn{border-color:rgba(61,220,151,.45);background:rgba(61,220,151,.07);color:#7fe6bb}',
    '#mc-panel .mc-chip.mc-hot{animation:mc-pulse 1s ease-in-out 3}',
    '#mc-panel .mc-cn{max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#mc-panel .mc-px{color:#e8ead8;font-variant-numeric:tabular-nums}',
    '#mc-panel .mc-pct{font-size:10px;font-variant-numeric:tabular-nums;opacity:.85}',
    '#mc-panel [data-mc-drop]{padding:0 3px;font-size:12px;line-height:1;cursor:pointer;opacity:.55}',
    '#mc-panel [data-mc-drop]:hover{color:#ff7a6e;opacity:1}',
    '#mc-panel .mc-addrow{display:flex;gap:6px;margin-top:7px}',
    '#mc-panel #mc-pick{flex:1;min-width:0;padding:3px 5px;border:1px solid #33352a;border-radius:3px;background:#0f110a;color:#cfd3bd;font-family:inherit;font-size:11px}',
    '#mc-panel #mc-add{flex:0 0 auto;min-width:34px;padding:1px 10px;border:1px solid #5a5320;border-radius:3px;background:rgba(245,227,0,.1);color:#f5e300;font-family:inherit;font-size:15px;line-height:1.45;cursor:pointer}',
    '#mc-panel #mc-add:hover{border-color:#f5e300;background:rgba(245,227,0,.22)}',
    '#mc-panel .mc-foot{margin-top:6px;color:#62664f;font-size:10px}',
    '#mc-panel .mc-dim{color:#6f7460;font-size:11px}',
    '.mc-toast{position:fixed;left:50%;bottom:86px;z-index:70;max-width:520px;padding:7px 13px;border:1px solid #33352a;border-left:3px solid #f5e300;border-radius:5px;background:rgba(11,12,8,.96);box-shadow:0 8px 22px rgba(0,0,0,.5);color:#e6e8d6;font-family:inherit;font-size:12px;line-height:1.45;transform:translateX(-50%);pointer-events:none}',
    '.mc-toast.mc-hot{border-left-color:#ff6b5e}',
    '@keyframes mc-pulse{0%,100%{box-shadow:0 0 0 0 rgba(255,107,107,0)}50%{box-shadow:0 0 0 3px rgba(255,107,107,.22)}}',
    '@media (max-width:680px){#mc-panel{left:8px;right:8px;width:auto;max-height:56vh}}'
  ].join('\n');

  function ensureStyle() {
    if (el('mc-style')) return;
    var st = doc.createElement('style');
    st.id = 'mc-style';
    st.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(st);
  }

  function panelHtml() {
    var tabs = '';
    for (var i = 0; i < TABS.length; i++) {
      tabs += '<button type="button" data-mc-tab="' + TABS[i].k + '">' + TABS[i].label + '<i>0</i></button>';
    }
    return ''
      + '<div class="mc-head">'
        + '<b class="mc-title">消息中心</b>'
        + '<span class="mc-num" id="mc-unread" title="未读条数">0</span>'
        + '<span class="mc-sp"></span>'
        + '<button type="button" class="mc-ico" id="mc-pin" title="置顶：点面板外不关闭">📌</button>'
        + '<button type="button" class="mc-ico" id="mc-close" title="关闭（Esc）">✕</button>'
      + '</div>'
      + '<div class="mc-tabs" id="mc-tabs">'
        + tabs
        + '<span class="mc-gap"></span>'
        + '<button type="button" class="mc-mini" id="mc-readall" title="全部标为已读">全部已读</button>'
        + '<button type="button" class="mc-mini" id="mc-clear" title="清空消息列表">清空</button>'
      + '</div>'
      + '<div class="mc-search"><input id="mc-q" type="search" autocomplete="off" spellcheck="false" placeholder="搜索消息（代码 / 关键词）"></div>'
      + '<div class="mc-list" id="mc-list"></div>'
      + '<div class="mc-sec">'
        + '<div class="mc-sech"><span>关注对象</span><span class="mc-wc" id="mc-wcount">0</span>'
          + '<span class="mc-thr">阈值 <input id="mc-thr" type="number" min="0.5" max="20" step="0.5" inputmode="decimal">%</span></div>'
        + '<div class="mc-chips" id="mc-watch"></div>'
        + '<div class="mc-addrow"><select id="mc-pick" aria-label="选择要关注的标的"></select>'
          + '<button type="button" id="mc-add" title="加入关注">＋</button></div>'
        + '<div class="mc-foot">关注标的相对关注时点的涨跌达阈值即提醒；基准价在关注时 / 读档后锁定</div>'
      + '</div>';
  }

  function ensurePanel() {
    var p = el('mc-panel');
    if (!p) {
      p = doc.createElement('div');
      p.id = 'mc-panel';
      p.setAttribute('role', 'dialog');
      p.setAttribute('aria-label', '消息中心');
      p.innerHTML = panelHtml();
      doc.body.appendChild(p);
    }
    p.style.display = 'none';
  }

  /* v10.js 命令面板用 #lab-alert 的 display 开合来切「提醒中心」：
   * 放一个零尺寸、fixed 的代理节点，用 MutationObserver 镜像到新面板（不干扰旧命令） */
  function ensureProxy() {
    if (el('lab-alert') || !doc.body) return;
    var b = doc.createElement('div');
    b.id = 'lab-alert';
    b.setAttribute('aria-hidden', 'true');
    b.style.cssText = 'position:fixed;top:46px;right:14px;width:0;height:0;overflow:hidden;display:none;pointer-events:none;';
    doc.body.appendChild(b);
    try {
      var mo = new root.MutationObserver(function () {
        var d = b.style.display;
        if (d === 'flex' && !S.open) setOpen(true);
        else if (d === 'none' && S.open) setOpen(false);
      });
      mo.observe(b, { attributes: true, attributeFilter: ['style'] });
    } catch (e) { }
  }

  function ensureBtn() {
    if (el('btn-msg') || !doc.body) return;
    var host = doc.querySelector('#top .topbtns') || doc.querySelector('.topbtns') || doc.querySelector('#top') || doc.body;
    var b = doc.createElement('button');
    b.type = 'button';
    b.id = 'btn-msg';
    b.className = 'tb';
    b.title = '消息中心';
    b.innerHTML = '<span class="mc-bell">🔔</span><span class="mc-lab">消息</span><span class="mc-badge mc-hide" id="mc-badge">0</span>';
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(!S.open);
    }, false);
    host.appendChild(b);
  }

  /* ---------------- 启动 ---------------- */

  function boot() {
    if (S.ready || !doc.body) return;
    ensureStyle();
    ensurePanel();
    ensureProxy();
    ensureBtn();
    load();
    loadPin();
    bindPanel();

    var th = el('mc-thr');
    if (th) th.value = String(S.thresh);
    var q = el('mc-q');
    if (q) q.value = S.q || '';

    S.ready = true;
    setOpen(false);          /* 默认收起；置顶只影响「点外面不关」，不改变初始开合 */
    paintAll();

    poll();
    root.setInterval(poll, POLL_MS);
  }

  /* ---------------- 公开 API（保持旧名兼容） ---------------- */

  S.get = function (code) {
    code = normCode(code);
    return {
      code: code,
      name: nameOf(code),
      price: pxOf(code),
      base: S.base[code] || null,
      pct: (S.base[code] && pxOf(code) != null) ? (pxOf(code) / S.base[code] - 1) * 100 : null,
      watched: S.watch.indexOf(code) >= 0
    };
  };

  root.BAKER_ALERTS = S;
  root.bakerAlert = notify;
  root.bakerWatchAdd = addWatch;
  root.bakerWatchDrop = dropWatch;
  root.bakerWatchToggle = toggleWatch;
  root.bakerWatchAll = function () { return S.watch.slice(); };
  root.bakerMsgOpen = function (v) {
    setOpen(v === undefined ? !S.open : !!v);
    return S.open;
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, false);
  else boot();
})(window);
