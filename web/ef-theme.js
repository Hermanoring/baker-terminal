/* ═══════════════════════════════════════════════════════════════════
   BAKER TERMINAL · v19.4 终末地警戒黄工业风主题 — 运行时 (ef-theme.js)
   职责：
     1. BOOT 开屏动画（主终端 / 大厅 / 剧情 / 百科）
     2. 图表 Canvas 配色统一（K线 / 分时 / 均线）
     3. 顶栏 Logo 换成终末地三角徽记
   纯附加层：不修改任何引擎与 UI 逻辑，可随时移除。
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__efTheme) return;
  window.__efTheme = true;

  /* ── 主题配色（与 ef-theme.css 保持一致） ─────────────── */
  var T = {
    accent: '#f5e300',
    accentHi: '#fff45c',
    accentLo: '#a89c00',
    up: '#ff5f52',
    down: '#37d67a',
    txt: '#eceade',
    dim: '#8b8a76',
    grid: 'rgba(245,227,0,.10)',
    gridSoft: 'rgba(245,227,0,.055)',
    bg: '#0a0c08',
    ma: ['#f5e300', '#eceade', '#e0b64a']
  };
  window.BakerTheme = T;

  /* ── 1. BOOT 开屏 ────────────────────────────────────── */
  function runBoot() {
    // 用户偏好减少动效 → 直接跳过
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    } catch (e) { }
    // 本次会话内已开过屏 → 不重复（story / codex 等独立页面各开一次）
    var KEY = 'baker.efboot';
    var session = false;
    try { session = sessionStorage.getItem(KEY) === '1'; } catch (e) { }
    if (session) return;

    var isApp = /app\.html$/.test(location.pathname) || /app\.html/.test(location.href);
    var isLobby = /index\.html$/.test(location.pathname) || /index\.html/.test(location.href);

    var el = document.createElement('div');
    el.id = 'ef-boot';
    el.innerHTML =
      '<div class="ef-boot-grid"></div>' +
      '<div class="ef-boot-stripe"></div>' +
      '<div class="ef-boot-stripe-b"></div>' +
      '<div class="ef-boot-hex"></div>' +
      '<div class="ef-boot-mark"></div>' +
      '<div class="ef-boot-title">BAKER TERMINAL</div>' +
      '<div class="ef-boot-sub">TALOS-II JOINT EXCHANGE</div>' +
      '<div class="ef-boot-bar"><i></i></div>' +
      '<div class="ef-boot-pct">LOADING 000%</div>' +
      '<div class="ef-boot-log">MOUNTING MARKET CORE...</div>';
    document.body.appendChild(el);

    try { sessionStorage.setItem(KEY, '1'); } catch (e) { }

    var pct = el.querySelector('.ef-boot-pct');
    var log = el.querySelector('.ef-boot-log');
    var LOGS = [
      'MOUNTING MARKET CORE...',
      'MOUNTING TALOS-II RELAY...',
      'SYNCING TERRA PRESS FEED...',
      'LINKING RHODES INDEX...',
      'CALIBRATING PRICE CHAIN...',
      'READY.'
    ];
    var li = 0, pi = 0;
    var timer = setInterval(function () {
      pi += 4 + Math.floor(Math.random() * 7);
      if (pi > 100) pi = 100;
      pct.textContent = 'LOADING ' + (pi < 10 ? '00' : pi < 100 ? '0' : '') + pi + '%';
      var target = Math.min(LOGS.length - 1, Math.floor(pi / 100 * (LOGS.length - 1) + 0.001));
      if (target > li) { li = target; log.textContent = LOGS[li]; }
      if (pi >= 100) {
        clearInterval(timer);
        setTimeout(function () {
          el.classList.add('ef-boot-done');
          setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 700);
        }, 340);
      }
    }, 78);

    // 开屏期间禁止滚动，但绝不拦截指针事件（保证自动化测试的 .click() 可用）
    var prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    setTimeout(function () {
      document.documentElement.style.overflow = prevOverflow;
    }, 2600);

    // 点击 / 按键可立即跳过开屏
    function skip() {
      clearInterval(timer);
      pct.textContent = 'READY 100%';
      log.textContent = 'SKIPPED.';
      el.classList.add('ef-boot-done');
      setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 260);
      document.removeEventListener('keydown', skip);
      document.removeEventListener('pointerdown', skip);
    }
    document.addEventListener('keydown', skip);
    document.addEventListener('pointerdown', skip);
  }

  /* ── 2. 图表配色统一（原型级拦截，覆盖所有画布） ── */
  /* Canvas 画线颜色在 JS 里硬编码，这里在原型层做一次颜色重映射，
     这样无论哪个图表、什么时候新建的画布，都会自动落到终末地色板。 */
  var COLOR_MAP = {
    /* 价格线 / 主曲线 */
    '#4aa8ff': T.accent,
    '#e8eef7': T.accentHi,
    '#e8c15a': T.accent,
    '#7fb3ff': T.txt,
    '#c58cff': '#e0b64a',
    '#e8d08a': T.accent,
    /* 涨跌（沿用国内习惯：红涨绿跌） */
    '#f0525b': T.up,
    '#26b57a': T.down,
    '#ff6b6b': T.up,
    '#3ddc97': T.down,
    /* 坐标轴 / 刻度文字 */
    '#5b6b7c': T.dim,
    '#6b7f92': T.dim,
    '#8b98a8': T.dim,
    '#7c8899': T.dim,
    '#dfe8f2': T.txt,
    '#93a1b0': T.dim,
    /* 画布底色 */
    '#0d1219': T.bg,
    '#1d2127': '#262626',
    '#3a3f47': '#333333',
    /* 网格线 */
    'rgba(120,150,180,.12)': 'rgba(245,227,0,.10)',
    'rgba(120,150,180,.35)': 'rgba(245,227,0,.26)',
    'rgba(74,168,255,.10)': 'rgba(245,227,0,.09)',
    'rgba(74,168,255,.28)': 'rgba(245,227,0,.24)',
    'rgba(74,168,255,.55)': 'rgba(245,227,0,.5)',
    'rgba(74,168,255,.75)': 'rgba(245,227,0,.62)',
    'rgba(74,168,255,.95)': 'rgba(245,227,0,.8)',
    'rgba(110,231,255,.5)': 'rgba(245,227,0,.45)',
    'rgba(110,231,255,.35)': 'rgba(245,227,0,.3)',
    'rgba(110,231,255,.14)': 'rgba(245,227,0,.12)',
    'rgba(61,201,192,.10)': 'rgba(245,227,0,.09)',
    'rgba(148,163,184,.14)': 'rgba(245,227,0,.11)',
    'rgba(200,220,240,.35)': 'rgba(245,227,0,.24)',
    'rgba(180,200,220,.45)': 'rgba(245,227,0,.30)',
    'rgba(12,20,28,.9)': 'rgba(10,10,10,.92)'
  };

  /* 冷色 RGB → 信号黄 RGB 的泛化替换：
     凡是把蓝/青色当强调用的 rgba，一律换成信号黄。 */
  var COLD_RGB = {
    '74,168,255': '245,227,0',
    '110,231,255': '245,227,0',
    '61,201,192': '245,227,0',
    '78,161,196': '245,227,0',
    '120,150,190': '245,227,0',
    '120,150,180': '245,227,0',
    '148,163,184': '245,227,0',
    '200,220,240': '236,234,222',
    '180,200,220': '236,234,222',
    '24,45,66': '42,42,42',
    '12,20,28': '10,10,10'
  };

  function remap(v) {
    if (typeof v !== 'string') return v;
    if (COLOR_MAP[v]) return COLOR_MAP[v];
    var m = v.match(/^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(,\s*[\d.]+\s*)?\)$/);
    if (m) {
      var key = m[1] + ',' + m[2] + ',' + m[3];
      if (COLD_RGB[key]) {
        return 'rgba(' + COLD_RGB[key] + (m[4] || ',1') + ')';
      }
    }
    // 支持 maCol[mi] + 'cc' 这类带透明度的后缀写法
    if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})$/.test(v)) {
      var base = v.slice(0, 7), alpha = v.slice(7);
      if (COLOR_MAP[base]) return COLOR_MAP[base] + alpha;
    }
    // 纯色 + 独立 globalAlpha 的情况交给原样处理
    return v;
  }

  var patched = false;
  function patchCanvas() {
    if (patched) return;
    var proto = window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype;
    if (!proto) return;
    ['strokeStyle', 'fillStyle'].forEach(function (prop) {
      var d = Object.getOwnPropertyDescriptor(proto, prop);
      if (!d || !d.set) return;
      Object.defineProperty(proto, prop, {
        configurable: true,
        enumerable: d.enumerable,
        get: function () { return d.get.call(this); },
        set: function (v) { d.set.call(this, remap(v)); }
      });
    });
    patched = true;
  }

  function tintCanvases() {
    try { patchCanvas(); } catch (e) { }
  }

  /* ── 3. 顶栏徽记：终末地三角 ──────────────────────────── */
  function markLogo() {
    var SEL = ['.brand .logo', 'body.lobby .mark', '.cx-logo'];
    SEL.forEach(function (sel) {
      var logo = document.querySelector(sel);
      if (!logo || logo.__efMark) return;
      logo.__efMark = true;
      var isBig = (sel.indexOf('.mark') >= 0);
      var w = isBig ? '26px' : '18px';
      var h = isBig ? '24px' : '17px';
      logo.textContent = '';
      logo.style.width = w;
      logo.style.height = h;
      logo.style.background = 'var(--accent)';
      logo.style.clipPath = 'polygon(50% 0%, 100% 100%, 0% 100%)';
      logo.style.display = 'inline-block';
      logo.style.flex = '0 0 auto';
      logo.style.textShadow = 'none';
      logo.style.boxShadow = '0 0 16px rgba(245,227,0,.5)';
      // 内嵌反色三角，形成终末地「回」字徽记
      var inner = document.createElement('span');
      inner.style.cssText =
        'position:absolute;left:38%;top:34%;width:24%;height:44%;' +
        'background:#0a0a0a;clip-path:polygon(50% 0%,100% 100%,0% 100%);';
      logo.style.position = 'relative';
      logo.appendChild(inner);
    });
  }

  /* ── 4. 启动 ──────────────────────────────────────────── */
  function boot() {
    document.body.classList.add('ef-theme');
    // 大厅加 lobby 类，走专属背景
    if (/index\.html/.test(location.href)) document.body.classList.add('lobby');
    if (/story\.html/.test(location.href)) document.body.classList.add('story-page');

    markLogo();
    tintCanvases();
    runBoot();

    // 顶栏徽记与图表在 DOM 就绪后再兜一次
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        markLogo();
        tintCanvases();
      });
    }
    // 图表重绘后再接管一次 Canvas 上下文属性
    setTimeout(tintCanvases, 1200);
    setTimeout(tintCanvases, 3200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
