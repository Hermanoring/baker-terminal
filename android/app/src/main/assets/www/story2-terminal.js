/* ============================================================================
 * Baker Terminal · 交易终端 UI 功能特效运行时
 * ----------------------------------------------------------------------------
 * 依赖：story2-effects.css、story2-terminal.css
 * 不引入任何外部库；所有动画走 rAF / CSS，遵守 prefers-reduced-motion。
 *
 *   TerminalFX.clock(el)                 终端时钟
 *   TerminalFX.ticker(el, {value,dir})   报价跳价（含滚动与闪烁）
 *   TerminalFX.countUp(el, to, opts)     数字滚动
 *   TerminalFX.typeLines(el, lines, o)   逐行打字输出
 *   TerminalFX.console(el, {commands})   可输入终端（历史 / Tab 补全）
 *   TerminalFX.palette(items)            命令面板（Ctrl+K）
 *   TerminalFX.toast(msg, opts)          toast 队列（串行不重叠）
 *   TerminalFX.seal(el)                  盖章
 *   TerminalFX.lamp(el, state)           灯语
 *   TerminalFX.rows(el, {stagger})       表格行逐条入场
 *   TerminalFX.dotmatrix(canvas, opts)  点阵屏（数据柱 + 扫描刷新）
 *   TerminalFX.actCue(el, {src,title})   幕间插画卡（复用 15 张 CG）
 *   TerminalFX.motion(on)                动效总开关（持久化）
 * ========================================================================== */
(function (global) {
  'use strict';

  var reduceMotion = global.matchMedia
    ? global.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  var MOTION_KEY = 's2.motion';

  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmt(n, d) {
    return Number(n).toLocaleString('zh-CN', {
      minimumFractionDigits: d || 0,
      maximumFractionDigits: d || 0
    });
  }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  /* ------------------------------------------------------------------ 时钟 */

  function clock(el, withDate) {
    if (!el) return function () {};
    var timer = setInterval(function () {
      var d = new Date();
      var hh = String(d.getHours()).padStart(2, '0');
      var mm = String(d.getMinutes()).padStart(2, '0');
      var ss = String(d.getSeconds()).padStart(2, '0');
      el.textContent = withDate
        ? (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh + ':' + mm + ':' + ss
        : hh + ':' + mm + ':' + ss;
    }, 1000);
    return function () { clearInterval(timer); };
  }

  /* ------------------------------------------------------- 报价跳价 / 数字滚动 */

  function countUp(el, to, options) {
    if (!el) return Promise.resolve();
    var opts = options || {};
    var dur = opts.duration || 520;
    var dec = opts.decimals || 0;
    var from = opts.from != null ? opts.from : parseFloat(String(el.textContent).replace(/[^\d.-]/g, '')) || 0;
    if (reduceMotion.matches) {
      el.textContent = fmt(to, dec);
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      var t0 = performance.now();
      function step(now) {
        var p = clamp((now - t0) / dur, 0, 1);
        el.textContent = fmt(from + (to - from) * easeOut(p), dec);
        if (p < 1) requestAnimationFrame(step);
        else { el.textContent = fmt(to, dec); resolve(); }
      }
      requestAnimationFrame(step);
    });
  }

  function ticker(el, options) {
    if (!el) return null;
    var opts = options || {};
    var dec = opts.decimals != null ? opts.decimals : 2;
    var state = { value: opts.value != null ? opts.value : 0, dir: 'flat' };

    function render(dir) {
      el.textContent = fmt(state.value, dec);
      if (dir) {
        el.setAttribute('data-dir', dir);
        // 重播动画：先摘属性再强制回流
        void el.offsetWidth;
        el.setAttribute('data-dir', dir);
      }
    }

    function set(value, opts2) {
      var o = opts2 || {};
      var prev = state.value;
      state.value = value;
      var dir = o.dir || (value > prev ? 'up' : value < prev ? 'down' : 'flat');
      if (reduceMotion.matches) { render(dir); return Promise.resolve(); }
      return countUp(el, value, { from: prev, decimals: dec, duration: o.duration || 460 })
        .then(function () { render(dir); });
    }

    render('flat');
    return { set: set, get: function () { return state.value; } };
  }

  /* ------------------------------------------------------------ 逐行打字 */

  function typeLines(el, lines, options) {
    if (!el) return Promise.resolve();
    var opts = options || {};
    var speed = opts.speed || 16;
    var gap = opts.gap != null ? opts.gap : 240;
    var list = lines || [];
    var idx = 0;

    function typeNext() {
      if (idx >= list.length) {
        if (opts.done) opts.done();
        return Promise.resolve();
      }
      var text = list[idx++];
      var chunk = document.createElement('div');
      chunk.className = 's2-typeline';
      el.appendChild(chunk);
      var chars = Array.from(text);
      var i = 0;
      return new Promise(function (resolve) {
        function step() {
          if (i >= chars.length) {
            setTimeout(function () { resolve(typeNext()); }, gap);
            return;
          }
          chunk.textContent += chars[i++];
          setTimeout(step, speed);
        }
        step();
      });
    }
    return typeNext();
  }

  /* ------------------------------------------------------- 可输入终端行 */

  function consoleLine(el, options) {
    if (!el) return null;
    var opts = options || {};
    var input = q('.s2-console__input', el);
    var echo = opts.echo || q('.s2-console__echo', el.parentNode);
    var commands = opts.commands || {};
    var names = Object.keys(commands);
    var history = [];
    var hIdx = -1;

    function write(text, cls) {
      if (!echo) return;
      var line = document.createElement('div');
      line.className = cls || 'is-out';
      line.textContent = text;
      echo.appendChild(line);
      echo.scrollTop = echo.scrollHeight;
    }

    function run(cmdText) {
      var text = String(cmdText || '').trim();
      if (!text) return;
      history.push(text);
      hIdx = history.length;
      write('› ' + text, 'is-in');
      var name = text.split(/\s+/)[0];
      var cmd = commands[name] || commands[text];
      if (!cmd) {
        write('未知指令：' + name + '（Ctrl+K 查看全部）', 'is-err');
        return;
      }
      var out = cmd.run(text);
      if (out && out.then) {
        out.then(function (v) { if (v != null) write(String(v), 'is-out'); })
           .catch(function (e) { write('执行失败：' + e.message, 'is-err'); });
      } else if (out != null) {
        write(String(out), 'is-out');
      }
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var v = input.value;
        input.value = '';
        run(v);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!history.length) return;
        hIdx = Math.max(0, hIdx - 1);
        input.value = history[hIdx] || '';
        requestAnimationFrame(function () { input.setSelectionRange(input.value.length, input.value.length); });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!history.length) return;
        hIdx = Math.min(history.length, hIdx + 1);
        input.value = history[hIdx] || '';
      } else if (e.key === 'Tab') {
        e.preventDefault();
        var cur = input.value.trim();
        var hit = names.filter(function (n) { return n.indexOf(cur) === 0; });
        if (hit.length === 1) input.value = hit[0] + ' ';
        else if (hit.length > 1) write(hit.join('  '), 'is-out');
      } else if (e.key === 'Escape') {
        input.value = '';
      }
    });

    return { run: run, write: write, focus: function () { input.focus(); } };
  }

  /* ------------------------------------------------------------ 命令面板 */

  var openPalette = null;

  function palette(items, options) {
    if (openPalette) openPalette.close();
    var opts = options || {};
    var list = (items || []).slice();
    var overlay = document.createElement('div');
    overlay.className = 's2-cmdk';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    var card = document.createElement('div');
    card.className = 's2-cmdk__card';
    var input = document.createElement('input');
    input.className = 's2-cmdk__input';
    input.type = 'text';
    input.placeholder = opts.placeholder || '输入指令…  ↑↓ 选择 · Enter 执行 · Esc 关闭';
    input.autocomplete = 'off';
    var ul = document.createElement('ul');
    ul.className = 's2-cmdk__list';
    card.appendChild(input);
    card.appendChild(ul);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    var sel = 0;

    function render() {
      ul.innerHTML = '';
      if (!list.length) {
        var empty = document.createElement('li');
        empty.className = 's2-cmdk__empty';
        empty.textContent = '没有匹配的指令';
        ul.appendChild(empty);
        return;
      }
      list.forEach(function (it, i) {
        var li = document.createElement('li');
        li.className = 's2-cmdk__item';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', i === sel ? 'true' : 'false');
        var label = document.createElement('span');
        label.textContent = it.label || it.name;
        li.appendChild(label);
        if (it.hint) {
          var hint = document.createElement('small');
          hint.textContent = it.hint;
          li.appendChild(hint);
        }
        li.addEventListener('click', function () { close(it); });
        ul.appendChild(li);
      });
    }

    function filter() {
      var kw = input.value.trim().toLowerCase();
      list = (opts.items || items || []).filter(function (it) {
        if (!kw) return true;
        return (it.label || it.name).toLowerCase().indexOf(kw) >= 0 ||
               (it.keywords || '').toLowerCase().indexOf(kw) >= 0;
      });
      sel = 0;
      render();
    }

    function close(picked) {
      document.removeEventListener('keydown', onKey, true);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      openPalette = null;
      if (opts.onClose) opts.onClose(picked || null);
      if (picked && picked.run) {
        var out = picked.run();
        if (out && out.then) out.catch(function (e) { console.error(e); });
      }
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(null); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(list.length - 1, sel + 1); render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        close(list[sel] || null);
      }
    }

    input.addEventListener('input', filter);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(null); });
    document.addEventListener('keydown', onKey, true);
    render();
    input.focus();
    openPalette = { close: close };
    return openPalette;
  }

  /* ----------------------------------------------------------- toast 队列 */

  var toastChain = Promise.resolve();

  function toast(message, options) {
    var opts = options || {};
    toastChain = toastChain.then(function () {
      if (global.Story2FX && global.Story2FX.failToast) {
        return global.Story2FX.failToast(message, { duration: opts.duration });
      }
      var el = document.createElement('div');
      el.className = 's2-toast';
      el.textContent = message;
      document.body.appendChild(el);
      return new Promise(function (res) {
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
          res();
        }, opts.duration || 2400);
      });
    });
    return toastChain;
  }

  /* ---------------------------------------------------------------- 盖章 */

  function seal(el) {
    if (!el) return;
    el.removeAttribute('data-stamped');
    void el.offsetWidth;
    el.setAttribute('data-stamped', '1');
    setTimeout(function () { el.removeAttribute('data-stamped'); }, 700);
  }

  /* ---------------------------------------------------------------- 灯语 */

  function lamp(el, state) {
    if (!el) return;
    el.setAttribute('data-state', state);
  }

  /* ------------------------------------------------------ 表格行逐条入场 */

  function rows(el, options) {
    if (!el) return;
    var opts = options || {};
    var stagger = opts.stagger != null ? opts.stagger : 44;
    // el 可能是 <table>、<tbody>，也可能是单个 <tr>
    var body = el;
    if (el.tagName === 'TABLE') body = el.tBodies[0] || el;
    else if (el.tagName === 'TR') body = el.parentNode || el;
    else if (el.tBodies && el.tBodies.length) body = el.tBodies[0];
    if (!body || !body.rows) return;
    Array.prototype.forEach.call(body.rows, function (tr, i) {
      // 用长写：animation 简写会把 animation-delay 一并清空
      tr.style.animationName = 'none';
      tr.style.animationDelay = (i * stagger) + 'ms';
      void tr.offsetWidth;
      tr.style.animationName = '';
    });
  }

  /* -------------------------------------------------------------- 点阵屏 */

  function dotmatrix(canvas, options) {
    if (!canvas) return null;
    var opts = options || {};
    var cols = opts.columns || 28;
    var rowsN = opts.rows || 10;
    var gap = opts.gap || 2;
    var dot = opts.dot || 3;
    var pad = opts.pad || 6;
    var canvas2d = canvas.getContext('2d');
    var data = opts.data ? opts.data.slice() : [];
    var phase = 0;
    var raf = null;
    var palette = opts.palette || ['#d8a24a', '#8a5a2a', '#3a3a32'];

    function resize() {
      var w = canvas.clientWidth || 320;
      var h = Math.round(w * (rowsN / cols) * 0.62);
      var dpr = global.devicePixelRatio || 1;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.height = h + 'px';
      canvas2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: w, h: h };
    }

    function draw() {
      var size = resize();
      canvas2d.clearRect(0, 0, size.w, size.h);
      var stepX = (size.w - pad * 2) / cols;
      var stepY = (size.h - pad * 2) / rowsN;
      var cell = Math.min(dot, stepX - gap, stepY - gap);
      for (var c = 0; c < cols; c++) {
        var v = data[c % data.length] || 0;
        var lit = Math.round(clamp(v, 0, 1) * rowsN);
        for (var r = 0; r < rowsN; r++) {
          var on = r >= rowsN - lit;
          // 刷新扫描：靠近扫描线的行亮度更高
          var near = Math.abs(r - (phase % rowsN));
          var alpha = on ? (0.45 + 0.55 * Math.max(0, 1 - near / 2.2)) : 0.07;
          canvas2d.fillStyle = on ? palette[0] : palette[2];
          canvas2d.globalAlpha = alpha;
          canvas2d.fillRect(
            pad + c * stepX,
            pad + r * stepY,
            cell,
            cell
          );
        }
      }
      canvas2d.globalAlpha = 1;
    }

    function tick() {
      phase++;
      draw();
      raf = requestAnimationFrame(tick);
    }

    function start() {
      if (reduceMotion.matches) { draw(); return; }
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = null; }

    global.addEventListener('resize', draw);
    start();

    return {
      set: function (arr) { data = arr.slice(); draw(); },
      push: function (v) { data.push(v); if (data.length > cols) data.shift(); draw(); },
      stop: stop,
      start: start
    };
  }

  /* -------------------------------------------------------- 幕间插画卡 */

  function actCue(el, options) {
    if (!el) return;
    var opts = options || {};
    var img = q('img', el);
    var cap = q('.s2-actcue__cap', el);
    if (img && opts.src) {
      img.src = opts.src;
      img.style.animation = 'none';
      void img.offsetWidth;
      img.style.animation = '';
    }
    if (cap) {
      var title = q('b', cap);
      var sub = cap.querySelector('span');
      if (title) title.textContent = opts.title || '';
      if (sub) sub.textContent = opts.sub || '';
    }
  }

  /* ------------------------------------------------------------ 动效开关 */

  function motion(on) {
    var root = q('.s2-term') || document.body;
    var state = on;
    if (state == null) {
      state = localStorage.getItem(MOTION_KEY) !== 'off';
    }
    root.classList.toggle('s2-motion-off', !state);
    try { localStorage.setItem(MOTION_KEY, state ? 'on' : 'off'); } catch (e) { /* 隐私模式忽略 */ }
    return state;
  }

  /* ------------------------------------------------------- 声明式自动装配 */

  function attach(root) {
    var scope = root || document;

    // 单个组件装配失败不应影响其余组件
    function wire(sel, fn) {
      qa(sel, scope).forEach(function (el) {
        try { fn(el); }
        catch (err) { console.warn('[TerminalFX] ' + sel + ' 装配失败：', err); }
      });
    }

    wire('[data-fx="clock"]', function (el) { clock(el, el.hasAttribute('data-date')); });

    wire('[data-fx="lamp"]', function (el) { lamp(el, el.getAttribute('data-state') || 'idle'); });

    wire('[data-fx="rows"]', function (el) {
      rows(el, { stagger: parseInt(el.getAttribute('data-stagger') || '44', 10) });
    });

    wire('[data-fx="seal"]', function (el) {
      el.addEventListener('click', function () { seal(el); });
    });

    wire('[data-fx="dotmatrix"]', function (el) {
      var seed = [];
      for (var i = 0; i < 32; i++) seed.push((Math.sin(i * 1.7) + 1) / 2);
      // 实例挂在元素上，页面可复用，避免同一 canvas 上跑两套动画
      el._s2fx = el._s2fx || {};
      el._s2fx.matrix = dotmatrix(el, {
        columns: parseInt(el.getAttribute('data-cols') || '28', 10),
        rows: parseInt(el.getAttribute('data-rows') || '10', 10),
        data: seed
      });
    });
  }

  /* ------------------------------------------------------------ 快捷键 */

  function hotkeys(options) {
    var opts = options || {};
    document.addEventListener('keydown', function (e) {
      var mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (opts.palette) palette(opts.palette);
        return;
      }
      if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
        var input = opts.consoleInput;
        if (input) { e.preventDefault(); input.focus(); }
      }
    });
  }

  global.TerminalFX = {
    clock: clock,
    ticker: ticker,
    countUp: countUp,
    typeLines: typeLines,
    console: consoleLine,
    consoleLine: consoleLine,
    palette: palette,
    toast: toast,
    seal: seal,
    lamp: lamp,
    rows: rows,
    dotmatrix: dotmatrix,
    actCue: actCue,
    motion: motion,
    attach: attach,
    hotkeys: hotkeys
  };
})(window);
