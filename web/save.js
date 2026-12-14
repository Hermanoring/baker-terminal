/* Baker Terminal v18.1 — 存档分层
 * 目的：
 *   1) 不同版本 / 剧情模式 / 沉浸模式 / 单人与多人 各自独立命名空间，互不覆盖；
 *   2) 写入前裁剪过期流水，避免安卓 WebView 5MB localStorage 在长局中被撑爆；
 *   3) localStorage 写满时自动降级重试，并把真实错误返回给 UI，而不是静默失败。
 * 命名：baker.<版本>.<complex|simple>.<solo|multi>.<std|imm>[.<难度>].<slot>
 */
(function () {
  'use strict';
  var QS = new URLSearchParams(location.search);
  var qmode = QS.get('mode');
  var MODE = qmode === 'complex' ? 'complex' : 'simple';
  var SEAT = qmode === 'multi' ? 'multi' : (QS.get('seat') === 'multi' ? 'multi' : 'solo');
  var IMM = QS.get('imm') === '1' ? 'imm' : 'std';
  /* v18.5：剧情模式独立命名空间 —— 不与自由/无限/多人任何存档互通 */
  var STORY = QS.get('story') === '1';
  /* v19.14：剧情 2.0 也是独立命名空间 —— story.html 的「继续」读的就是 baker.story2 */
  var STORY2 = QS.get('story2') === '1';
  var vRaw = QS.get('v') || '18';
  var VER = STORY ? 'v18s' : ('v' + vRaw.replace(/^v/i, ''));
  if (STORY) { MODE = 'story'; SEAT = 'solo'; IMM = 'std'; }
  var DIFF = QS.get('dif') || '';          // v18.2 起启用，v18.1 为空
  var NS = STORY ? [VER, MODE].join('.') : [VER, MODE, SEAT, IMM].concat(DIFF ? [DIFF] : []).join('.');
  var SLOTS = ['auto', 'slot1', 'slot2', 'slot3'];

  var available = (function () {
    try {
      var k = '__baker_probe__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) { return false; }
  })();

  function key(slot) {
    if (STORY2) return slot === 'auto' ? 'baker.story2' : 'baker.story2.' + slot;
    return 'baker.' + NS + '.' + slot;
  }
  function legacyKey(slot) { return 'baker.' + slot; }
  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  function label() {
    if (STORY2) return '剧情 2.0 · 独立存档';
    if (STORY) return '剧情模式 · 独立存档';
    var VN = { v18: 'v18.0', v181: 'v18.1', v182: 'v18.2', v183: 'v18.3', v184: 'v18.4', v185: 'v18.5', v19: 'v19.0' };
    return (VN[VER] || VER)
      + ' · ' + (MODE === 'complex' ? '复杂' : '简易')
      + ' · ' + (SEAT === 'multi' ? '多人' : '单人')
      + ' · ' + (IMM === 'imm' ? '沉浸' : '标准')
      + (DIFF ? ' · ' + DIFF : '');
  }

  /* 保留数组尾部 cap 条，但未落地的新闻/预测始终保留，避免读档后剧情断链 */
  function keepTail(arr, cap, isPending) {
    if (!Array.isArray(arr) || arr.length <= cap) return arr;
    var cut = arr.length - cap, out = [];
    for (var i = 0; i < arr.length; i++) {
      if (i >= cut || (isPending && isPending(arr[i]))) out.push(arr[i]);
    }
    return out;
  }

  function fit(json, aggressive) {
    var d;
    try { d = JSON.parse(json); } catch (e) { return json; }
    if (!d || typeof d !== 'object') return json;
    var changed = false;
    function tail(arr, cap, pending) {
      var out = keepTail(arr, cap, pending);
      if (out !== arr) changed = true;
      return out;
    }
    var cap = aggressive
      ? { hist: 100, news: 220, closed: 120, log: 160, archive: 220, verify: 90, fc: 90, audit: 100, spread: 70, articles: 120, ledger: 60, orders: 30, q: 10 }
      : { hist: 240, news: 460, closed: 240, log: 300, archive: 400, verify: 160, fc: 140, audit: 160, spread: 120, articles: 240, ledger: 100, orders: 50, q: 20 };
    d.hist = tail(d.hist, cap.hist);
    d.news = tail(d.news, cap.news, function (n) { return n && !n.resolved; });
    d.closed = tail(d.closed, cap.closed);
    d.log = tail(d.log, cap.log);
    d.archive = tail(d.archive, cap.archive);
    d.verifyLog = tail(d.verifyLog, cap.verify);
    d.forecasts = tail(d.forecasts, cap.fc, function (f) { return f && !f.result; });
    d.audits = tail(d.audits, cap.audit);
    d.orders = tail(d.orders, cap.orders);
    d.qReports = tail(d.qReports, cap.q);
    if (d.index && Array.isArray(d.index.hist)) d.index.hist = tail(d.index.hist, cap.hist);
    if (d.spreadHist && typeof d.spreadHist === 'object') {
      Object.keys(d.spreadHist).forEach(function (k) {
        if (Array.isArray(d.spreadHist[k])) d.spreadHist[k] = tail(d.spreadHist[k], cap.spread);
      });
    }
    if (d.s18 && typeof d.s18 === 'object') {
      d.s18.articles = tail(d.s18.articles, cap.articles);
      d.s18.ledger = tail(d.s18.ledger, cap.ledger);
    }
    return changed ? JSON.stringify(d) : json;
  }

  /* 写入：先正常裁剪，仍超预算或配额报错则激进裁剪重试一次 */
  function write(slot, payload) {
    if (!available) return { ok: false, error: '当前环境不允许写入本地存储', bytes: 0 };
    var json = typeof payload === 'string' ? payload : JSON.stringify(payload);
    var slim = fit(json, false), level = slim === json ? 0 : 1;
    if (slim.length > 3.6e6) { slim = fit(json, true); level = 2; }
    try {
      localStorage.setItem(key(slot), slim);
      return { ok: true, bytes: slim.length, level: level };
    } catch (e1) {
      var tiny = fit(json, true);
      try {
        localStorage.setItem(key(slot), tiny);
        return { ok: true, bytes: tiny.length, level: 2, error: e1.message };
      } catch (e2) {
        return { ok: false, error: e2.message || e1.message || '写入失败', bytes: tiny.length };
      }
    }
  }

  function read(slot) { return safeGet(key(slot)); }
  function info(slot) {
    var raw = read(slot);
    if (!raw) return null;
    try {
      var d = JSON.parse(raw);
      return { turn: d.turn, mode: d.mode, savedAt: d.savedAt, size: raw.length, state: d.state };
    } catch (e) { return { size: raw.length, error: '解析失败' }; }
  }
  function remove(slot) {
    try { localStorage.removeItem(key(slot)); return true; } catch (e) { return false; }
  }

  /* 旧版单键存档 → 当前命名空间的一次性迁移（严格匹配模式，找不到就留给旧版） */
  function migrate() {
    if (!available) return [];
    var moved = [];
    SLOTS.forEach(function (slot) {
      if (safeGet(key(slot))) return;
      var raw = safeGet(legacyKey(slot));
      if (!raw) return;
      var d;
      try { d = JSON.parse(raw); } catch (e) { return; }
      var m = d.complex ? 'complex' : 'simple';
      var st = d.mode === 'multi' ? 'multi' : 'solo';
      var im = (d.v8 && d.v8.immersive) ? 'imm' : 'std';
      if (m !== MODE || st !== SEAT || im !== IMM) return;
      if (safeSet(key(slot), fit(raw, false))) moved.push(slot);
    });
    return moved;
  }

  function usage() {
    var total = 0, rows = [];
    SLOTS.forEach(function (s) {
      var raw = read(s), n = raw ? raw.length : 0;
      total += n;
      rows.push({ slot: s, bytes: n, info: info(s) });
    });
    return { total: total, rows: rows, ns: NS, label: label(), available: available };
  }

  window.BakerSave = {
    NS: NS, VER: VER, MODE: MODE, SEAT: SEAT, IMM: IMM, DIFF: DIFF, STORY: STORY, STORY2: STORY2,
    available: available, key: key, legacyKey: legacyKey, read: read, write: write,
    remove: remove, info: info, migrate: migrate, usage: usage, label: label, fit: fit
  };
  /* 开局即尝试把旧版单键存档纳入当前命名空间（严格同模式才迁移，旧键保留不删） */
  window.BakerSave.migrated = migrate();
  if (window.BakerSave.migrated.length && window.console) {
    try { console.info('[BakerSave] 旧存档已迁移：' + window.BakerSave.migrated.join(', ') + ' → ' + NS); } catch (e) { }
  }
})();
