/* ============================================================
 * BAKER TERMINAL v19.19 · 设置中心
 *   · 顶栏 .topbtns 注入 ⚙（#btn-settings），点开自绘模态框（不用 alert/confirm）
 *   · 显示：界面缩放（documentElement.style.zoom）／分辨率（仅桌面版调窗口）
 *   · 窗口：全屏切换、无边框（仅桌面版，写配置需重启）、窗口置顶
 *   · 画面效果：fx-high / fx-med / fx-low（省电关雨幕/CRT/扫描线）+ fx-reduce
 *   · 声音：音量 / 静音 / 试听（WebAudio 合成短提示音）
 *   · 关于：版本号从 sw.js 读，读不到回落 v19.19；恢复默认设置
 *   持久化 localStorage['baker.settings.v1']；加载即套用（先补 fx 类，尽量不闪）
 *   对外：window.BAKER_SETTINGS（供消息中心等调用）／window.BakerSettings（API）
 *   依赖：无；Electron 下用可选的 window.bakerShell，浏览器下全部优雅降级
 * ========================================================== */
(function (root) {
  'use strict';

  var doc = root.document;

  var KEY = 'baker.settings.v1';
  var VER_FALLBACK = 'v19.19';
  var SCALES = [90, 100, 110, 125];
  var RES_LIST = [
    ['auto', '自适应'],
    ['1280x720', '1280×720'],
    ['1440x810', '1440×810'],
    ['1600x900', '1600×900'],
    ['1920x1080', '1920×1080']
  ];
  var FX_LIST = [['high', '高'], ['med', '均衡'], ['low', '省电']];
  var DEFAULTS = {
    volume: 70, muted: false, fx: 'med', scale: 100, res: 'auto',
    frame: true, onTop: false, reduce: false
  };

  var S = load();          /* 当前设置（已清洗） */
  var FRAME_BOOT = S.frame;/* 启动时的边框配置：它才是当前窗口真正的边框状态 */
  var INFO = {};           /* 桌面壳 info() 缓存 */
  var VER_TXT = '';        /* sw.js 里读到的版本（异步回填） */
  var PANEL = null;        /* 模态框根节点 */
  var built = false;
  var busyTimer = null;

  /* ── 读写配置 ─────────────────────────────────────────── */
  function load() {
    var o = null;
    try { o = JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch (e) { o = null; }
    var s = {};
    for (var k in DEFAULTS) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) s[k] = DEFAULTS[k];
    if (!o || typeof o !== 'object') return s;

    if (typeof o.volume === 'number' && isFinite(o.volume)) s.volume = clamp(Math.round(o.volume), 0, 100);
    if (typeof o.muted === 'boolean') s.muted = o.muted;
    if (o.fx === 'high' || o.fx === 'med' || o.fx === 'low') s.fx = o.fx;
    if (SCALES.indexOf(Number(o.scale)) >= 0) s.scale = Number(o.scale);
    if (resKnown(o.res)) s.res = o.res;
    if (typeof o.frame === 'boolean') s.frame = o.frame;
    if (typeof o.onTop === 'boolean') s.onTop = o.onTop;
    if (typeof o.reduce === 'boolean') s.reduce = o.reduce;
    return s;
  }

  function save() {
    try { root.localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 隐私模式忽略 */ }
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function resKnown(id) {
    for (var i = 0; i < RES_LIST.length; i++) if (RES_LIST[i][0] === id) return true;
    return false;
  }
  function resLabel(id) {
    for (var i = 0; i < RES_LIST.length; i++) if (RES_LIST[i][0] === id) return RES_LIST[i][1];
    return '自适应';
  }
  function fxLabel(id) {
    for (var i = 0; i < FX_LIST.length; i++) if (FX_LIST[i][0] === id) return FX_LIST[i][1];
    return '均衡';
  }

  /* ── 桌面壳（Electron）桥，浏览器里返回 null ──────────── */
  function shell() {
    try { return root.bakerShell && typeof root.bakerShell === 'object' ? root.bakerShell : null; } catch (e) { return null; }
  }
  function isDesktop() { return !!shell(); }

  /* 统一吞掉 invoke 返回的 Promise 与同步异常：壳没起来也不能让按钮抛错 */
  function shellCall(name, args) {
    var sh = shell();
    if (!sh || typeof sh[name] !== 'function') return null;
    try {
      var p = sh[name].apply(sh, args || []);
      if (p && typeof p.then === 'function') p.then(null, function () { });
      return p;
    } catch (e) { return null; }
  }

  /* ── 套用：缩放 / 效果类 / 窗口尺寸 ──────────────────── */
  function applyScale() {
    try {
      doc.documentElement.style.zoom = S.scale === 100 ? '' : String(S.scale / 100);
    } catch (e) { /* 老引擎忽略 */ }
  }

  function applyFx() {
    var b = doc.body;
    if (!b) return;
    b.classList.remove('fx-high', 'fx-med', 'fx-low');
    b.classList.add('fx-' + S.fx);
    if (S.reduce) b.classList.add('fx-reduce');
    else b.classList.remove('fx-reduce');
    /* 注意：属性名不能叫 data-fx —— 那是特效组件的既有约定（story2-terminal.js），
       挂在 body 上会让面板内所有点击都被 t.closest('[data-fx]') 吞掉 */
    try { b.setAttribute('data-baker-fx', S.fx); } catch (e) { }
  }

  function applyRes() {
    var m = /^(\d+)x(\d+)$/.exec(String(S.res || ''));
    if (!m) return;                       /* 自适应：不动窗口 */
    shellCall('setSize', [Number(m[1]), Number(m[2])]);
  }

  /* 对外快照：消息中心/其他模块直接读，不改内部对象 */
  function snapshot() {
    return {
      volume: S.volume, muted: S.muted, fx: S.fx, scale: S.scale, res: S.res,
      frame: S.frame, onTop: S.onTop, reduce: S.reduce,
      version: VER_TXT || VER_FALLBACK, desktop: isDesktop()
    };
  }

  function sync() {
    var snap = snapshot();
    root.BAKER_SETTINGS = snap;
    try { root.dispatchEvent(new CustomEvent('baker:settings', { detail: snap })); } catch (e) { }
    paint();
  }

  /* ── 音量 / 试听（WebAudio 合成，参数非法一律吞掉）────── */
  var AC = root.AudioContext || root.webkitAudioContext;
  var ac = null;

  function beep() {
    var hint = doc.getElementById('bset-snd-hint');
    if (S.muted) { if (hint) hint.textContent = '已静音 · 取消静音后才能试听'; return; }
    if (hint) hint.textContent = '试听中 · ' + S.volume + '%';
    try {
      if (!AC) { if (hint) hint.textContent = '当前环境不支持 WebAudio'; return; }
      if (!ac) ac = new AC();
      if (ac.state === 'suspended' && ac.resume) { try { ac.resume(); } catch (e) { } }
      var t = ac.currentTime;
      var vol = clamp(S.volume, 0, 100) / 100;
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t);
      try { osc.frequency.exponentialRampToValueAtTime(1320, t + 0.06); } catch (e) { }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * 0.32), t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    } catch (e) { /* 自动播放策略/无音频设备：静默失败 */ }
  }

  /* ── 各项设置 ─────────────────────────────────────────── */
  function setScale(n) {
    if (SCALES.indexOf(n) < 0) return;
    S.scale = n;
    save(); applyScale(); sync();
  }

  function setFx(id) {
    if (id !== 'high' && id !== 'med' && id !== 'low') return;
    S.fx = id;
    save(); applyFx(); sync();
  }

  function setVolume(v) {
    var n = Number(v);
    if (!isFinite(n)) n = DEFAULTS.volume;
    S.volume = clamp(Math.round(n), 0, 100);
    save(); sync();
  }

  function setRes(id) {
    if (!resKnown(id)) return;
    S.res = id;
    save(); applyRes(); sync();
  }

  function isFullscreen() {
    try {
      if (doc.fullscreenElement) return true;
      if (INFO && typeof INFO.fullscreen === 'boolean' && !!shell()) return INFO.fullscreen;
    } catch (e) { }
    return false;
  }

  function toggleFull() {
    var want = !isFullscreen();
    var sh = shell();
    if (sh && typeof sh.setFullscreen === 'function') {
      shellCall('setFullscreen', [want]);
    } else if (want) {
      try {
        var el = doc.documentElement;
        var p = el.requestFullscreen && el.requestFullscreen();
        if (p && p.catch) p.catch(function () { });
      } catch (e) { }
    } else {
      try { if (doc.exitFullscreen) doc.exitFullscreen(); } catch (e) { }
    }
    /* 全屏是异步生效的，稍后回读一次再刷标签 */
    clearTimeout(busyTimer);
    busyTimer = setTimeout(function () { refreshInfo(); paint(); }, 320);
  }

  function setFrame(on) {
    S.frame = !!on;
    save(); sync();
    if (!isDesktop()) return;
    shellCall('setFrame', [S.frame]);
    showRestart(S.frame !== FRAME_BOOT);   /* 与启动时不一致才提示重启 */
  }

  function setOnTop(on) {
    S.onTop = !!on;
    save(); sync();
    if (isDesktop()) shellCall('setOnTop', [S.onTop]);
  }

  function showRestart(need) {
    var row = doc.getElementById('bset-restart-row');
    if (row) row.classList.toggle('hide', !need);
  }

  function relaunch() {
    if (isDesktop()) { shellCall('relaunch'); return; }
    var h = doc.getElementById('bset-restart-row');
    if (h) h.classList.add('hide');
    tip('浏览器里无需重启');
  }

  function resetAll() {
    for (var k in DEFAULTS) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) S[k] = DEFAULTS[k];
    save();
    applyScale(); applyFx(); sync();
    /* 窗口相关也要真的还原，不然按钮状态和实际反着走 */
    if (isDesktop()) {
      shellCall('setFullscreen', [false]);
      shellCall('setOnTop', [false]);
      shellCall('setFrame', [true]);
      showRestart(S.frame !== FRAME_BOOT);
    }
    tip('已恢复默认设置');
  }

  function tip(msg) {
    var el = doc.getElementById('bset-tip');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('on', !!msg);
    clearTimeout(tip._t);
    tip._t = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }

  /* ── 版本：优先读 sw.js 的 VERSION 常量，失败回落 v19.19 ─ */
  function readVersion() {
    if (VER_TXT) { paint(); return; }
    try {
      var p = root.fetch('sw.js', { cache: 'no-store' });
      if (!p || !p.then) { VER_TXT = VER_FALLBACK; paint(); return; }
      p.then(function (r) { return r && r.text ? r.text() : ''; })
        .then(function (txt) {
          var m = /VERSION\s*=\s*['"]baker-(v?[\d.]+)['"]/.exec(String(txt || ''));
          VER_TXT = m && m[1] ? 'v' + m[1].replace(/^v/, '') : VER_FALLBACK;
          paint();
        })
        .catch(function () { VER_TXT = VER_FALLBACK; paint(); });
    } catch (e) {
      VER_TXT = VER_FALLBACK;
      paint();
    }
  }

  function refreshInfo() {
    var sh = shell();
    if (!sh || typeof sh.info !== 'function') return;
    try {
      var p = sh.info();
      if (p && typeof p.then === 'function') {
        p.then(function (inf) { INFO = inf || {}; paint(); }, function () { });
      }
    } catch (e) { }
  }

  /* ── 模态框 ───────────────────────────────────────────── */
  function markup() {
    var scales = SCALES.map(function (n) {
      return '<button type="button" data-scale="' + n + '">' + n + '%</button>';
    }).join('');
    var res = RES_LIST.map(function (it) {
      return '<button type="button" data-res="' + it[0] + '">' + it[1] + '</button>';
    }).join('');
    var fxs = FX_LIST.map(function (it) {
      return '<button type="button" data-fx="' + it[0] + '">' + it[1] + '</button>';
    }).join('');

    return '' +
      '<div class="bset__mask" data-bset-close></div>' +
      '<div class="bset__panel" role="dialog" aria-modal="true" aria-labelledby="bset-title">' +
      '<div class="bset__hd">' +
      '<b id="bset-title">设置中心</b>' +
      '<span class="bset__ver" id="bset-ver">' + VER_FALLBACK + '</span>' +
      '<button type="button" class="bset__x" data-bset-close aria-label="关闭设置">×</button>' +
      '</div>' +
      '<div class="bset__body">' +

      '<section class="bset__sec">' +
      '<h4><i>01</i>显示</h4>' +
      '<div class="bset__row"><label>界面缩放</label>' +
      '<div class="bset__seg" data-seg="scale">' + scales + '</div></div>' +
      '<div class="bset__row"><label>分辨率</label>' +
      '<div class="bset__seg" data-seg="res">' + res + '</div></div>' +
      '<p class="bset__hint" id="bset-res-hint"></p>' +
      '</section>' +

      '<section class="bset__sec">' +
      '<h4><i>02</i>窗口</h4>' +
      '<div class="bset__row"><label>全屏</label>' +
      '<div class="bset__side"><button type="button" class="bset__btn" id="bset-full">进入全屏</button>' +
      '<span class="bset__hint bset__hint--in" id="bset-full-hint"></span></div></div>' +
      '<div class="bset__row"><label>无边框窗口</label>' +
      '<div class="bset__side"><button type="button" class="bset__sw" id="bset-frame" role="switch" aria-checked="false"><i></i></button>' +
      '<span class="bset__hint bset__hint--in" id="bset-frame-hint"></span></div></div>' +
      '<div class="bset__row"><label>窗口置顶</label>' +
      '<div class="bset__side"><button type="button" class="bset__sw" id="bset-ontop" role="switch" aria-checked="false"><i></i></button>' +
      '<span class="bset__hint bset__hint--in" id="bset-ontop-hint"></span></div></div>' +
      '<div class="bset__row hide" id="bset-restart-row"><label>生效方式</label>' +
      '<div class="bset__side"><button type="button" class="bset__btn bset__btn--warn" id="bset-restart">立即重启</button>' +
      '<span class="bset__hint bset__hint--in">无边框改动重启后生效</span></div></div>' +
      '<p class="bset__hint" id="bset-win-hint"></p>' +
      '</section>' +

      '<section class="bset__sec">' +
      '<h4><i>03</i>画面效果</h4>' +
      '<div class="bset__row"><label>效果档位</label>' +
      '<div class="bset__seg" data-seg="fx">' + fxs + '</div></div>' +
      '<div class="bset__row"><label>减少动态效果</label>' +
      '<div class="bset__side"><button type="button" class="bset__sw" id="bset-reduce" role="switch" aria-checked="false"><i></i></button>' +
      '<span class="bset__hint bset__hint--in">关闭入场/呼吸/滚动动画</span></div></div>' +
      '<p class="bset__hint">省电档会关掉雨幕、CRT 扫描线与颗粒动画。</p>' +
      '</section>' +

      '<section class="bset__sec">' +
      '<h4><i>04</i>声音</h4>' +
      '<div class="bset__row"><label>音量</label>' +
      '<div class="bset__side bset__side--vol">' +
      '<input type="range" id="bset-vol" class="bset__range" min="0" max="100" step="1" value="' + S.volume + '" aria-label="音量">' +
      '<b class="bset__val" id="bset-volv">' + S.volume + '</b>' +
      '<button type="button" class="bset__btn" id="bset-mute">静音</button>' +
      '<button type="button" class="bset__btn" id="bset-beep">试听</button>' +
      '</div></div>' +
      '<p class="bset__hint" id="bset-snd-hint">设置会暴露为 window.BAKER_SETTINGS，消息中心读取同一份值。</p>' +
      '</section>' +

      '<section class="bset__sec">' +
      '<h4><i>05</i>关于</h4>' +
      '<div class="bset__row"><label>版本</label>' +
      '<div class="bset__side"><b class="bset__val" id="bset-about-ver">' + VER_FALLBACK + '</b>' +
      '<span class="bset__hint bset__hint--in" id="bset-about-tag">BAKER TERMINAL · 静态前端</span></div></div>' +
      '<div class="bset__row"><label>恢复默认</label>' +
      '<div class="bset__side"><button type="button" class="bset__btn bset__btn--warn" id="bset-reset">恢复默认设置</button>' +
      '<span class="bset__hint bset__hint--in">缩放/效果/声音/窗口一并还原</span></div></div>' +
      '<p class="bset__hint">配置保存在浏览器本地：<code>baker.settings.v1</code></p>' +
      '</section>' +

      '</div>' +
      '<div class="bset__ft">' +
      '<span class="bset__tip" id="bset-tip"></span>' +
      '<button type="button" class="bset__btn" data-bset-close>关闭</button>' +
      '</div>' +
      '</div>';
  }

  function build() {
    if (built && PANEL) return PANEL;
    var old = doc.getElementById('bset');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    PANEL = doc.createElement('div');
    PANEL.id = 'bset';
    PANEL.className = 'bset hide';
    PANEL.innerHTML = markup();
    doc.body.appendChild(PANEL);

    PANEL.addEventListener('click', onClick);
    PANEL.addEventListener('input', onInput);
    PANEL.addEventListener('change', onInput);
    built = true;
    return PANEL;
  }

  function onInput(ev) {
    var t = ev.target;
    if (t && t.id === 'bset-vol') setVolume(t.value);
  }

  /* 只在面板内部命中：body/html 这类祖先上若挂了同名属性，
     closest() 会把点击认成"哪也没点"，返回 null 让后续分支继续判断 */
  function pick(t, sel) {
    var el = t.closest ? t.closest(sel) : null;
    return (el && PANEL && PANEL.contains(el)) ? el : null;
  }

  function onClick(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var el;

    if ((el = pick(t, '[data-bset-close]'))) { ev.preventDefault(); close(); return; }
    if ((el = pick(t, '[data-scale]'))) { setScale(Number(el.getAttribute('data-scale'))); return; }
    if ((el = pick(t, '[data-res]'))) { setRes(el.getAttribute('data-res')); return; }
    if ((el = pick(t, '[data-fx]'))) { setFx(el.getAttribute('data-fx')); return; }

    if (pick(t, '#bset-reduce')) { S.reduce = !S.reduce; save(); applyFx(); sync(); return; }
    if (pick(t, '#bset-mute')) {
      S.muted = !S.muted; save(); sync();
      var h = doc.getElementById('bset-snd-hint');
      if (h) h.textContent = S.muted ? '已静音 · 消息中心不会再响' : '已取消静音 · 音量 ' + S.volume + '%';
      return;
    }
    if (pick(t, '#bset-beep')) { beep(); return; }
    if (pick(t, '#bset-full')) { toggleFull(); return; }
    if (pick(t, '#bset-frame')) { setFrame(!S.frame); return; }
    if (pick(t, '#bset-ontop')) { setOnTop(!S.onTop); return; }
    if (pick(t, '#bset-restart')) { relaunch(); return; }
    if (pick(t, '#bset-reset')) { resetAll(); return; }
  }

  function isOpen() {
    return !!(PANEL && PANEL.parentNode && !PANEL.classList.contains('hide'));
  }

  function open() {
    build();
    PANEL.classList.remove('hide');
    try { doc.body.classList.add('bset-open'); } catch (e) { }
    readVersion();
    refreshInfo();
    applyFx();              /* 别的模块可能动过 body 类，开面板时对齐一次 */
    paint();
    setTimeout(function () { var x = PANEL && PANEL.querySelector('.bset__x'); if (x) { try { x.focus(); } catch (e) { } } }, 40);
  }

  function close() {
    if (!PANEL) return;
    PANEL.classList.add('hide');
    try { doc.body.classList.remove('bset-open'); } catch (e) { }
  }

  function paint() {
    if (!PANEL) return;
    var q = function (sel) { return PANEL.querySelector(sel); };
    var segOn = function (seg, attr, val) {
      var box = q('[data-seg="' + seg + '"]');
      if (!box) return;
      var bs = box.querySelectorAll('button[' + attr + ']');
      for (var i = 0; i < bs.length; i++) {
        bs[i].classList.toggle('on', bs[i].getAttribute(attr) === String(val));
      }
    };

    segOn('scale', 'data-scale', S.scale);
    segOn('res', 'data-res', S.res);
    segOn('fx', 'data-fx', S.fx);

    var desktop = isDesktop();
    var full = isFullscreen();

    /* 分辨率：浏览器里只有「自适应」可用 */
    var resBox = q('[data-seg="res"]');
    if (resBox) {
      var rb = resBox.querySelectorAll('button[data-res]');
      for (var i = 0; i < rb.length; i++) {
        var isAuto = rb[i].getAttribute('data-res') === 'auto';
        rb[i].disabled = !desktop && !isAuto;
        rb[i].title = (!desktop && !isAuto) ? '仅桌面版可改窗口尺寸' : '';
      }
    }
    var resHint = doc.getElementById('bset-res-hint');
    if (resHint) {
      resHint.textContent = desktop
        ? '当前：' + resLabel(S.res) + ' · 由桌面壳调整窗口，窗口尺寸同时写进 baker-settings.json'
        : '仅桌面版可改窗口尺寸（浏览器受窗口/标签页限制）';
      resHint.classList.toggle('warn', !desktop);
    }

    var fullBtn = doc.getElementById('bset-full');
    if (fullBtn) fullBtn.textContent = full ? '退出全屏' : '进入全屏';
    var fullHint = doc.getElementById('bset-full-hint');
    if (fullHint) fullHint.textContent = desktop ? '走桌面壳 setFullscreen' : '走浏览器 requestFullscreen · Esc 退出';

    var frameSw = doc.getElementById('bset-frame');
    if (frameSw) {
      frameSw.setAttribute('aria-checked', S.frame ? 'true' : 'false');
      frameSw.disabled = !desktop;
      frameSw.title = desktop ? '无边框窗口（F11 仍可用）' : '仅桌面版可改窗口边框';
    }
    var frameHint = doc.getElementById('bset-frame-hint');
    if (frameHint) frameHint.textContent = desktop
      ? (S.frame ? '当前：有边框' : '当前：无边框 · 重启生效')
      : '仅桌面版可改窗口边框';

    var topSw = doc.getElementById('bset-ontop');
    if (topSw) {
      topSw.setAttribute('aria-checked', S.onTop ? 'true' : 'false');
      topSw.disabled = !desktop;
      topSw.title = desktop ? '窗口保持在其他窗口之上' : '仅桌面版可置顶窗口';
    }
    var topHint = doc.getElementById('bset-ontop-hint');
    if (topHint) topHint.textContent = desktop ? '保存到 baker-settings.json' : '仅桌面版可置顶窗口';

    var winHint = doc.getElementById('bset-win-hint');
    if (winHint) {
      winHint.textContent = desktop
        ? '桌面壳：' + (INFO.version ? 'v' + String(INFO.version).replace(/^v/, '') : '已连接')
          + (INFO.electron ? ' · Electron ' + INFO.electron : '')
        : '浏览器版：窗口相关选项置灰，其余设置照常保存';
      winHint.classList.toggle('warn', !desktop);
    }

    var reduceSw = doc.getElementById('bset-reduce');
    if (reduceSw) reduceSw.setAttribute('aria-checked', S.reduce ? 'true' : 'false');

    var mute = doc.getElementById('bset-mute');
    if (mute) {
      mute.textContent = S.muted ? '取消静音' : '静音';
      mute.classList.toggle('bset__btn--on', S.muted);
    }
    var vol = doc.getElementById('bset-vol');
    if (vol) {
      vol.value = String(S.volume);
      try { vol.style.setProperty('--bset-vol', S.volume + '%'); } catch (e) { }
    }
    var volv = doc.getElementById('bset-volv');
    if (volv) volv.textContent = String(S.volume);

    var ver = VER_TXT || VER_FALLBACK;
    var nodes = ['bset-ver', 'bset-about-ver'];
    for (var j = 0; j < nodes.length; j++) {
      var n = doc.getElementById(nodes[j]);
      if (n) n.textContent = ver;
    }
    var tag = doc.getElementById('bset-about-tag');
    if (tag) {
      tag.textContent = desktop
        ? 'BAKER TERMINAL · 桌面壳 ' + (INFO.platform || '') + (INFO.width ? ' · ' + INFO.width + '×' + INFO.height : '')
        : 'BAKER TERMINAL · 静态前端（浏览器）';
    }
  }

  /* ── 顶栏注入 ⚙ ──────────────────────────────────────── */
  function injectBtn() {
    var box = doc.querySelector('#top .topbtns') || doc.querySelector('.topbtns');
    if (!box) return false;
    if (doc.getElementById('btn-settings')) return true;
    var b = doc.createElement('button');
    b.id = 'btn-settings';
    b.type = 'button';
    b.className = 'tb';
    b.title = '设置中心';
    b.setAttribute('aria-label', '设置中心');
    b.setAttribute('aria-haspopup', 'dialog');
    b.textContent = '⚙';
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      open();
    });
    /* 和其它注入按钮一致：插到最前，不挡原有的 存档/沉浸/读档 */
    box.insertBefore(b, box.firstChild);
    return true;
  }

  /* ── 全局键盘：Esc 关面板（捕获阶段吃掉，别让命令面板同时响应） */
  function onKey(ev) {
    if (!isOpen()) return;
    if (ev.key === 'Escape' || ev.key === 'Esc') {
      close();
      try { ev.preventDefault(); ev.stopPropagation(); } catch (e) { }
    }
  }

  /* ── 启动 ─────────────────────────────────────────────── */
  function boot() {
    applyScale();
    applyFx();
    injectBtn();
    sync();
    if (isDesktop()) {
      if (S.res !== 'auto') setTimeout(applyRes, 60);
      setTimeout(refreshInfo, 60);
    }
    readVersion();
  }

  try { doc.addEventListener('keydown', onKey, true); } catch (e) { }
  try { doc.addEventListener('fullscreenchange', function () { setTimeout(paint, 60); }, true); } catch (e) { }
  try {
    root.addEventListener('storage', function (ev) {
      if (!ev || ev.key !== KEY) return;
      S = load();
      applyScale(); applyFx(); sync();
    });
  } catch (e) { }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
  /* 顶栏万一还没渲染出来的兜底：几次重试即可（不常驻轮询） */
  [80, 400, 1200, 2400].forEach(function (ms) { setTimeout(function () { injectBtn(); }, ms); });

  /* ── 对外 API ─────────────────────────────────────────── */
  root.BakerSettings = {
    key: KEY,
    open: open,
    close: close,
    get: snapshot,
    set: function (patch) {
      if (!patch || typeof patch !== 'object') return snapshot();
      if (typeof patch.volume === 'number') setVolume(patch.volume);
      if (typeof patch.muted === 'boolean') { S.muted = patch.muted; save(); sync(); }
      if (typeof patch.fx === 'string') setFx(patch.fx);
      if (SCALES.indexOf(Number(patch.scale)) >= 0) setScale(Number(patch.scale));
      if (typeof patch.res === 'string') setRes(patch.res);
      if (typeof patch.reduce === 'boolean') { S.reduce = patch.reduce; save(); applyFx(); sync(); }
      if (typeof patch.onTop === 'boolean') setOnTop(patch.onTop);
      if (typeof patch.frame === 'boolean') setFrame(patch.frame);
      return snapshot();
    },
    reset: resetAll,
    beep: beep,
    apply: function () { applyScale(); applyFx(); sync(); }
  };
})(window);
