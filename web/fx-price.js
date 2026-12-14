/* ============================================================================
 * v19.18 · 价格读数去闪动 · 平滑过渡与方向色带（fx-price.js）
 * ----------------------------------------------------------------------------
 * 旧行为（v19.16）：`terminal-fx.js` 的 setQuote 每次调用都
 *   remove('tbx-flash') → void offsetWidth（强制回流）→ add('tbx-flash')，
 * 再叠加 `terminal-app.js` 的 2s 轮询 + MutationObserver + __renderAll 包装，
 * 于是「价格没变」也每 2 秒整串闪一次亮黄，读数像坏了。
 *
 * 本文件把读数当仪表处理，而不是当消息：
 *   1) 只有「旧值 → 新值」真的变了才动；值没变一个字节都不写（不重排、不加类）；
 *   2) 数值用 rAF 在 220ms 内插值到新值，保留原文本的小数位 / 千分位 / 前后缀
 *      （`1,234.5` 还是 `1,234.5`，`¥1,234,567` 还是 `¥1,234,567`）；
 *      连续更新时取消上一条插值、以当前显示值为起点改追最新目标；
 *   3) 方向只用颜色表达：变化瞬间加 .pxd-up/.pxd-down（200ms 内褪回中性色）
 *      与 .pxd-tick（1px 下划线脉冲 160ms）。不做整块背景闪、不出现 flash 类；
 *   4) 只处理「可见」读数：节点的独立 pane 里可见 + 视口内 + 页面未隐藏；
 *      页面隐藏时暂停 rAF 并直接落到目标值；
 *   5) 降级：prefers-reduced-motion / body.tbx-motion-off → 数值直接跳变，
 *      只留方向色，不留动画。
 *
 * DOM 契约（CDP 可直接断言）：
 *   .pxd-target        被托管的读数节点（常驻，装完就一直在）
 *   [data-px="1"]      同上（属性版，便于 querySelector）
 *   [data-pxd-key]     托管键，跨 ui.js 整体重渲染保持稳定
 *   .pxd-up / .pxd-down / .pxd-tick   仅值变化时短暂出现
 *   window.BakerPrice  { version, scan, flush, stats, log, mark, reset, config }
 *
 * 性能预算：一次 scan ≤0.6ms（≈100 个单元格文本读取）；常驻 rAF 只在插值期间
 * 存在，且每个 rAF 帧只写「真正在动」的节点；单次 scan 最多 400 个托管节点。
 * 依赖：无。装载位置见 app.html 末尾（在 terminal-app.js 之后）。
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document;
  if (!doc || global.BakerPrice) return;

  var VERSION = '19.18.0';

  /* 220ms 插值 / 200ms 方向色 / 160ms 下划线脉冲（与 fx-price.css 里的令牌一致） */
  var DUR = 220;
  var DIR_HOLD = 200;
  var TICK_HOLD = 160;
  var SLACK = 40;             // 定时器比 CSS 动画多留 40ms，保证 CSS 先褪完
  var MAX_NODES = 400;        // 单次 scan 托管上限
  var SCAN_GAP = 50;          // 两次 scan 的最小间隔（去抖）
  var LOG_MAX = 40;

  /* 哪些 pane 里有「读数」；表格按表头中文名精确匹配，拼装表头（含 / · (）一律不动 */
  var ROOTS = ['#pane-market', '#pane-pos', '#pane-books'];
  var HEADS = {
    '现价': 1, '价格': 1, '现货': 1, '成本': 1, '成交价': 1, '最新价': 1,
    '均价': 1, '净值': 1, '结算价': 1, '开仓价': 1, '建仓价': 1
  };
  var FUT_HEAD = /^D\d{1,2}$/;        /* D10 / D20 / D30 期货合约价 */
  var NUM_RE = /-?\d[\d,]*(?:\.\d+)?/;

  var now = (global.performance && global.performance.now)
    ? function () { return global.performance.now(); }
    : function () { return Date.now(); };
  var raf = global.requestAnimationFrame
    ? function (f) { return global.requestAnimationFrame(f); }
    : function (f) { return setTimeout(function () { f(now()); }, 16); };
  var caf = global.cancelAnimationFrame
    ? function (h) { global.cancelAnimationFrame(h); }
    : function (h) { clearTimeout(h); };

  function trim(s) {
    return String(s == null ? '' : s).replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' ');
  }
  function roundTo(v, dec) {
    var p = Math.pow(10, dec);
    return Math.round(v * p) / p;
  }

  /* ── 降级判定 ─────────────────────────────────────────────────── */
  var mq = null;
  try { mq = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null; } catch (e) { mq = null; }

  function motionOff() {
    return !!(doc.body && doc.body.classList.contains('tbx-motion-off'));
  }
  function degraded() {
    return motionOff() || !!(mq && mq.matches);
  }

  /* ── 数值抽帧：文本 → {num,dec,comma,prefix,suffix} ───────────── */
  function parsePx(text) {
    var s = String(text == null ? '' : text);
    var m = NUM_RE.exec(s);
    if (!m) return null;
    var raw = m[0];
    var num = parseFloat(raw.replace(/,/g, ''));
    if (num !== num || !isFinite(num)) return null;
    var dot = raw.indexOf('.');
    return {
      num: num,
      dec: dot < 0 ? 0 : (raw.length - dot - 1),
      comma: raw.indexOf(',') >= 0,
      prefix: s.slice(0, m.index),
      suffix: s.slice(m.index + raw.length)
    };
  }

  /* 按模板回写：小数位、千分位、前后缀全部照抄原文本 */
  function fmtPx(spec, v) {
    if (!spec) return String(v);
    var neg = v < 0;
    var s = Math.abs(v).toFixed(spec.dec);
    if (spec.comma) {
      var parts = s.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      s = parts[0] + (parts.length > 1 ? '.' + parts[1] : '');
    }
    if (neg && parseFloat(s) !== 0) s = '-' + s;
    /* 跨零：`+1.30%` → `-1.30%` 的过渡帧里模板前缀仍是 '+'，让符号跟着数值走 */
    var pre = spec.prefix;
    if (pre === '+' && neg) pre = '';
    return pre + s + spec.suffix;
  }

  /* ── 可见性 ───────────────────────────────────────────────────── */
  function inViewport(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return false;
    var h = global.innerHeight || 0;
    var w = global.innerWidth || 0;
    return r.bottom > 0 && r.top < h && r.right > 0 && r.left < w;
  }

  /* ── 托管表 ───────────────────────────────────────────────────── */
  var reg = Object.create(null);
  var order = [];
  var nodeCount = 0;
  var anims = [];             // 正在插值的记录
  var rafAnim = 0;
  var rafScan = 0;
  var scanSeq = 0;
  var lastScanAt = 0;
  var lastSweep = 0;
  var acceptOnly = false;     // 页面回到前台后的第一次扫描：只收基线，不补动画
  var pendingHidden = false;

  var updates = 0;
  var lastDir = 'flat';
  var lastAt = 0;
  var flashSweeps = 0;
  var scans = 0;
  var scanMs = 0;
  var LOG = [];

  function pushLog(rec, from, to, dir) {
    LOG.push({ k: rec.key, from: from, to: to, dir: dir, t: Date.now() });
    if (LOG.length > LOG_MAX) LOG.shift();
  }

  function tag(el, key) {
    if (!el || !el.getAttribute) return;
    if (el.getAttribute('data-px') !== '1') el.setAttribute('data-px', '1');
    if (key && el.getAttribute('data-pxd-key') !== key) el.setAttribute('data-pxd-key', key);
    if (el.classList && !el.classList.contains('pxd-target')) el.classList.add('pxd-target');
  }

  /* 只写 DOM，不改目标文本：目标文本归 rec.toText（track 里写），
     旧版在这里每帧覆盖 rec.toText，末帧再把上一帧的中间值当目标写回，
     主线程跳帧时就会停在差一档的读数上（v19.18.1 F4 修复）。 */
  function writeText(rec, txt) {
    var el = rec.el;
    if (!el || !el.isConnected) return;
    if (el.textContent !== txt) el.textContent = txt;
  }

  /* 直接落定（不插值）：先把目标记下来，再写 DOM */
  function landText(rec, txt) {
    rec.toText = String(txt);
    writeText(rec, rec.toText);
  }

  function stopAnim(rec) {
    rec.anim = false;
    var i = anims.indexOf(rec);
    if (i >= 0) anims.splice(i, 1);
  }

  /* 方向色 + 下划线脉冲：只加/换类，不强制回流，不碰背景 */
  function paint(rec, dir, ticks) {
    var el = rec.el;
    if (!el || !el.classList) return;
    if (rec.tDir) { clearTimeout(rec.tDir); rec.tDir = 0; }
    if (rec.tTick) { clearTimeout(rec.tTick); rec.tTick = 0; }
    el.classList.remove('pxd-up', 'pxd-down');
    el.classList.add(dir === 'down' ? 'pxd-down' : 'pxd-up');
    if (ticks) {
      el.classList.remove('pxd-tick');
      el.classList.add('pxd-tick');
      rec.tTick = setTimeout(function () {
        rec.tTick = 0;
        if (rec.el && rec.el.classList) rec.el.classList.remove('pxd-tick');
      }, TICK_HOLD + SLACK);
    }
    rec.tDir = setTimeout(function () {
      rec.tDir = 0;
      if (rec.el && rec.el.classList) rec.el.classList.remove('pxd-up', 'pxd-down');
    }, DIR_HOLD + SLACK);
  }

  /* ── 插值 ─────────────────────────────────────────────────────── */
  function kick() {
    if (rafAnim || !anims.length) return;
    rafAnim = raf(function (ts) { rafAnim = 0; tick(ts); });
  }

  function tick(ts) {
    var t = typeof ts === 'number' ? ts : now();
    for (var i = anims.length - 1; i >= 0; i--) {
      var rec = anims[i];
      var el = rec.el;
      var p = (t - rec.t0) / DUR;
      if (!el || !el.isConnected || p >= 1) {
        if (el && el.isConnected) writeText(rec, rec.toText);
        rec.shown = rec.to;
        rec.anim = false;
        anims.splice(i, 1);
        continue;
      }
      var e = 1 - Math.pow(1 - p, 3);          // ease-out：先快后稳，像指针落定
      var v = roundTo(rec.from + (rec.to - rec.from) * e, rec.spec ? rec.spec.dec : 0);
      if (v === rec.shown) continue;           // 这一帧显示值没变，就不写 DOM
      rec.shown = v;
      writeText(rec, fmtPx(rec.spec, v));
    }
    if (anims.length) kick();
  }

  function flush() {
    if (rafAnim) { caf(rafAnim); rafAnim = 0; }
    for (var i = anims.length - 1; i >= 0; i--) {
      var rec = anims[i];
      if (rec.el && rec.el.isConnected) writeText(rec, rec.toText);
      rec.shown = rec.to;
      rec.anim = false;
    }
    anims.length = 0;
  }

  /* ── 单节点：旧值 → 新值 ──────────────────────────────────────── */
  function track(el, key, text, eager, force) {
    if (!el || !key) return;
    var rec = reg[key];
    /* 同一次扫描里重复命中只算一次；显式送值（setText）不受这条去抖影响 */
    if (!force && rec && rec.seen === scanSeq && rec.el === el) return;
    if (!rec) {
      if (nodeCount >= MAX_NODES) return;
      rec = reg[key] = {
        key: key, el: null, spec: null, shown: null, to: 0, toText: '',
        anim: false, t0: 0, from: 0, tDir: 0, tTick: 0, seen: 0
      };
      order.push(key);
      nodeCount++;
    }
    rec.el = el;
    rec.seen = scanSeq;
    if (eager) tag(el, key);

    var p = parsePx(text);
    if (p == null) return;                     // `—` / `暂停` / 空：不碰

    if (!rec.spec || rec.spec.dec !== p.dec || rec.spec.comma !== p.comma ||
        rec.spec.prefix !== p.prefix || rec.spec.suffix !== p.suffix) {
      rec.spec = { dec: p.dec, comma: p.comma, prefix: p.prefix, suffix: p.suffix };
    }

    if (rec.shown == null) {                   // 第一次见到：只记基线，不表演
      rec.shown = p.num; rec.to = p.num;
      landText(rec, text);                     // 占位符（— / 空）→ 首个真值必须真正落地
      return;
    }

    /* 显示精度以下的抖动（100.04 → 100.03 都是 "100.0"）不算变化 */
    var tol = 0.5 * Math.pow(10, -p.dec);
    if (Math.abs(p.num - rec.shown) < tol) return;

    var from = rec.shown;
    var to = p.num;
    var dir = to >= from ? 'up' : 'down';

    /* 后台 / 不可见 / 回到前台的首扫：直接落到新值，不留动画 */
    if (doc.hidden || acceptOnly || !inViewport(el)) {
      if (rec.anim) stopAnim(rec);
      rec.shown = to; rec.to = to;
      landText(rec, text);
      return;
    }

    /* 显示上没有任何差别（小数位截断后相同）：只更新基线 */
    if (fmtPx(rec.spec, from) === text) { rec.shown = to; rec.to = to; rec.toText = text; return; }

    tag(el, key);
    updates++;
    lastDir = dir;
    lastAt = Date.now();
    pushLog(rec, from, to, dir);

    /* 降级：reduced-motion 或动效冻结 → 数值跳变，只留方向色 */
    if (degraded()) {
      if (rec.anim) stopAnim(rec);
      rec.shown = to; rec.to = to;
      landText(rec, text);
      paint(rec, dir, false);
      return;
    }

    /* 连续更新：从「当前显示值」改追最新目标，上一条插值就地作废 */
    rec.from = from;
    rec.to = to;
    rec.toText = text;
    rec.t0 = now();
    if (!rec.anim) { rec.anim = true; anims.push(rec); }
    paint(rec, dir, true);
    kick();
  }

  /* ── 外部送值（terminal-fx 用）────────────────────────────────────
     节点一旦被托管，它的文本就归本层所有：调用方把「目标值」交给 setText，
     由这里决定插值还是直写。这样无论 sync 被触发多少次（点一下、推一回合、
     MutationObserver 回灌），都不会把正在插值的数字硬写成终值——旧版就是
     一边插值一边被覆写，看起来才像在「闪」。
     返回 true = 已接管，调用方不要再直写。 */
  function setText(el, text) {
    if (!el) return false;
    var key = el.getAttribute('data-pxd-key') || '';
    if (!key) {
      if (!el.id) return false;
      key = 'id:' + el.id;
      el.setAttribute('data-pxd-key', key);
    }
    var rec = reg[key];
    if (!rec || rec.el !== el) {
      track(el, key, el.textContent, true, true);  // 先把当前显示值当基线
      rec = reg[key];
      if (!rec) return false;
    }
    var t = String(text);
    if (parsePx(t) == null) {                      // 「▲ 涨」「— 持平」这类离散字样：直写
      if (rec.anim) stopAnim(rec);
      if (el.textContent !== t) el.textContent = t;
      rec.shown = null;
      return true;
    }
    track(el, key, t, false, true);
    return true;
  }

  /* ── 扫描 ─────────────────────────────────────────────────────── */
  function collectExplicit() {
    var list = doc.querySelectorAll('[data-px], #tbx-rate');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var key = el.getAttribute('data-pxd-key') || (el.id ? 'id:' + el.id : 'px' + i);
      track(el, key, el.textContent, true);
    }
  }

  function collectTables() {
    for (var r = 0; r < ROOTS.length; r++) {
      var rootEl = doc.querySelector(ROOTS[r]);
      if (!rootEl) continue;
      var tables = rootEl.querySelectorAll('table');
      for (var ti = 0; ti < tables.length; ti++) {
        var tb = tables[ti];
        var head = tb.tHead && tb.tHead.rows ? tb.tHead.rows[0] : null;
        if (!head) continue;
        var ths = head.cells;
        var cols = [];
        for (var c = 0; c < ths.length; c++) {
          var ht = trim(ths[c].textContent);
          if (HEADS[ht] || FUT_HEAD.test(ht)) cols.push(c);
        }
        if (!cols.length) continue;
        var tkey = ROOTS[r] + ':' + ti;
        var bodies = tb.tBodies;
        for (var b = 0; b < bodies.length; b++) {
          var rows = bodies[b].rows;
          for (var ri = 0; ri < rows.length; ri++) {
            var cells = rows[ri].cells;
            if (!cells || !cells.length) continue;
            var rowKey = trim(cells[0].textContent) || ('r' + ri);
            for (var k = 0; k < cols.length; k++) {
              var td = cells[cols[k]];
              if (!td) continue;
              track(td, tkey + '#' + rowKey + '#' + cols[k], td.textContent, false);
            }
          }
        }
      }
    }
  }

  function prune() {
    for (var i = order.length - 1; i >= 0; i--) {
      var key = order[i];
      var rec = reg[key];
      if (!rec) { order.splice(i, 1); continue; }
      if (rec.seen === scanSeq) continue;
      if (rec.anim) stopAnim(rec);
      if (rec.tDir) clearTimeout(rec.tDir);
      if (rec.tTick) clearTimeout(rec.tTick);
      delete reg[key];
      order.splice(i, 1);
      nodeCount--;
    }
  }

  /* 历史残留：旧实现加的 tbx-flash 一律摘掉（只做清理，绝不添加） */
  function sweepFlash(force) {
    var t = Date.now();
    if (!force && t - lastSweep < 1000) return;
    lastSweep = t;
    var bad = doc.querySelectorAll('.tbx-flash');
    for (var i = bad.length - 1; i >= 0; i--) {
      bad[i].classList.remove('tbx-flash');
      flashSweeps++;
    }
  }

  function scan() {
    var t0 = now();
    scanSeq++;
    collectExplicit();
    collectTables();
    prune();
    sweepFlash(false);
    scans++;
    scanMs = now() - t0;
    lastScanAt = Date.now();
  }

  function schedule() {
    if (doc.hidden) { pendingHidden = true; return; }
    if (rafScan) return;
    var since = Date.now() - lastScanAt;
    if (since < SCAN_GAP) {
      rafScan = setTimeout(function () { rafScan = 0; scan(); }, SCAN_GAP - since);
      return;
    }
    rafScan = raf(function () { rafScan = 0; scan(); });
  }

  function onVisible() {
    if (doc.hidden) { flush(); return; }
    var was = pendingHidden;
    pendingHidden = false;
    if (was) {                       // 后台期间的变动不补动画，直接收基线
      acceptOnly = true;
      scan();
      acceptOnly = false;
    }
    schedule();
  }

  /* ── 装载 ─────────────────────────────────────────────────────── */
  var mo = null;
  var installed = false;

  function mark(el, key) {
    if (!el) return;
    var k = key || el.getAttribute('data-pxd-key') || (el.id ? 'id:' + el.id : '');
    tag(el, k);
    var p = parsePx(el.textContent);
    var rec = k ? reg[k] : null;
    if (rec && p) { rec.spec = { dec: p.dec, comma: p.comma, prefix: p.prefix, suffix: p.suffix }; rec.shown = p.num; }
    else if (k) track(el, k, el.textContent, true);
    return el;
  }

  function stats() {
    return {
      version: VERSION,
      nodes: nodeCount,
      tagged: doc.querySelectorAll('.pxd-target').length,
      animating: anims.length,
      updates: updates,
      flashes: flashSweeps,
      dir: lastDir,
      lastAt: lastAt,
      reduced: !!(mq && mq.matches),
      motionOff: motionOff(),
      hidden: !!doc.hidden,
      scans: scans,
      scanMs: Math.round(scanMs * 100) / 100,
      dur: DUR,
      dirHold: DIR_HOLD,
      tickHold: TICK_HOLD
    };
  }

  function install() {
    if (installed) return;
    installed = true;
    mo = new MutationObserver(function () { schedule(); });
    mo.observe(doc.body, { childList: true, subtree: true, characterData: true });
    doc.addEventListener('visibilitychange', onVisible);
    if (mq) {
      if (mq.addEventListener) mq.addEventListener('change', schedule);
      else if (mq.addListener) mq.addListener(schedule);
    }
    sweepFlash(true);
    scan();
  }

  global.BakerPrice = {
    version: VERSION,
    install: install,
    scan: scan,
    setText: setText,
    flush: flush,
    stats: stats,
    busy: function () { return anims.length > 0; },
    log: function (n) { return LOG.slice(-(n || 12)); },
    mark: mark,
    tag: tag,
    /* 测试用：清空托管表与日志（不动 DOM） */
    reset: function () {
      flush();
      for (var i = order.length - 1; i >= 0; i--) {
        var rec = reg[order[i]];
        if (rec) { if (rec.tDir) clearTimeout(rec.tDir); if (rec.tTick) clearTimeout(rec.tTick); }
        delete reg[order[i]];
      }
      order.length = 0;
      nodeCount = 0;
      LOG.length = 0;
      updates = 0;
      flashSweeps = 0;
      lastDir = 'flat';
    }
  };

  function boot() {
    if (doc.body) install();
    else setTimeout(boot, 60);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
