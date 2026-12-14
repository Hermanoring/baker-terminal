/* Baker Terminal · 剧情模式 2.0 · 舞台 UI（v19.18 目标驱动版）
 * 只在 ?story2=1 时接管：开屏第一场抉择 → 选择落地 → 收起舞台 → 顶栏「剧情」入口/目标面板
 * → 目标完成只高亮入口 → 玩家点「继续剧情」才推下一段（或把回合推到下一节点锚点）。
 * 依赖：engine-story2.js（BakerStory2 + window.S2Goals）、data-story2.js、data-story2-art.js（可选）。
 * 演出参数：?tw=0 关打字机；&inter=1 重读存档也放幕间；prefers-reduced-motion 二者都跳过动画。
 * 插画：15 张 CG 走 ART.files 真图，两层 .s2art__img--a/--b 交叉淡入（CSS 见 story2-art.css）；
 *      幕间用该幕 open CG 虚化压暗，结局用该幕 close CG 暗化 70% 做背景，图失败则回退渐变点阵。
 * v19.18 节奏：同幕自动展开 ≤2 次（开场 + 本章节点），相邻自动展开 ≥6 回合；目标完成后
 *      绝不自动弹，只把顶栏入口点亮；Esc/「收起」只关 DOM，不重置 E.s2 与当前场景。
 */
(function () {
  'use strict';

  var QS = new URLSearchParams(location.search);
  if (QS.get('story2') !== '1') return;

  var S2 = window.BakerStory2;
  if (!S2) return;

  /* ── 演出常量 ── */
  var TYPE_MS = 16;        /* 每字毫秒（14–18） */
  var INTER_MS = 2600;     /* 幕间黑卡停留 */
  var FAIL_MS = 2400;      /* 失败提示停留 */
  var CN = ['', '一', '二', '三', '四', '五'];

  var REDUCE = false;
  try { REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { }
  var NOTW = QS.get('tw') === '0';
  var FORCE_INTER = QS.get('inter') === '1';
  function calm() { return REDUCE || NOTW; }

  function eng() { return window.__baker; }
  function money(n) {
    var v = Math.round(n || 0);
    return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('en-US');
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function num(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* 文本占位符 → 真实数值。优先走引擎的 S2.fmt（qty 已按保证金口径），
     引擎未导出时退回本地实现，保证老版本也能跑。 */
  function fmt(text, E) {
    if (S2 && typeof S2.fmt === 'function') {
      try { return S2.fmt(text, E); } catch (e0) { }
    }
    return String(text || '').replace(/\{([a-z]+)(?::([A-Za-z0-9.\-]+))?\}/g, function (m, k, code) {
      try {
        if (k === 'cash') return money(E.cash);
        if (k === 'eq') return money(E.cash + (typeof E.positionValue === 'function' ? E.positionValue() : 0));
        if (k === 'debt') return money(S2.debt(E));
        if (k === 'start') return money(E.startCash || E.cash);
        if (k === 'turn') return 'D' + pad2(E.turn);
        if (k === 'spot' && E.cm && E.cm[code]) return money(E.cm[code].spot).replace('¥', '¥' + '');
        if (k === 'prev' && E.cm && E.cm[code]) return money(E.cm[code].prevSpot);
        if (k === 'qty' && E.cm && E.cm[code]) return typeof S2.qtyOf === 'function' ? S2.qtyOf(E, code) : Math.max(1, Math.floor(num(E.cash) / Math.max(1, E.cm[code].spot)));
        if (k === 'goldqty') return typeof S2.qtyOf === 'function' ? S2.qtyOf(E, 'TSE.GLD') : Math.max(1, Math.floor(num(E.cash) / Math.max(1, (E.cm && E.cm['TSE.GLD'] ? E.cm['TSE.GLD'].spot : 1000))));
      } catch (e) { }
      return m;
    });
  }

  /* ── 幕间独白（每幕 3 行，短句 / 冷 / 工业感） ── */
  var INTER = {
    1: ['账上五万，租约十一个月。', '铜印是旧的，牌照还没批。', '第一笔货，先赊给自己看。'],
    2: ['城门开得比钟表准。', '第九条写在背面，字更小。', '货过了闸，账才算开始。'],
    3: ['喇叭响了三次，内容不一样。', '整条街同时相信同一句话。', '灯灭之后，价还在跳。'],
    4: ['两座城，两本账。', '同一批货，两个价钱。', '差额不写在纸上，写在人身上。'],
    5: ['盘口还在，人少了。', '不再问买什么，只问站在哪边。', '收盘之前，谁都不许走。']
  };

  /* ── 资源自举：本文件是唯一被 app.html 引入的钩子 ── */
  function inject() {
    try {
      if (!document.getElementById('s2artcss')) {
        var l = document.createElement('link');
        l.id = 's2artcss';
        l.rel = 'stylesheet';
        l.href = 'story2-art.css';
        (document.head || document.documentElement).appendChild(l);
      }
    } catch (e) { }
    if (window.BakerStory2Art) return;
    try {
      if (document.getElementById('s2artjs')) return;
      var s = document.createElement('script');
      s.id = 's2artjs';
      s.async = true;
      s.src = 'data-story2-art.js';
      s.onload = function () { if (cur) paintArt(cur); };
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { }
  }

  /* ── DOM ── */
  var host = null, stageEl = null, cur = null;
  var T = { q: [], i: 0, el: null, pos: 0, timer: 0, mode: 'idle', body: null };
  var pending = 0, interTimer = 0, interDone = null;
  var FLASH_TIMER = 0;         /* 目标面板 hint 的强调帧：与 renderPanel 重建解耦，约 260ms 后撤掉 */
  var AUTO = 0;            /* 演出层自己推日时为 1：advance 钩子不再重复安排 tick */
  var shownAct = 0;        /* 已经演过的幕，跨幕才插黑卡 */

  /* v19.18：目标接口 + 顶栏入口 / 目标面板的 UI 状态。
   * S2Goals 由引擎提供；缺失时整套目标门控降级回旧行为（见 tick/afterRun）。 */
  function goals() { try { return window.S2Goals || null; } catch (e) { return null; } }
  var STEPPING = 0;        /* 目标面板点「继续剧情」批量推回合时，压住 advance 钩子的 tick */
  var UNREAD = false;      /* 收起后有新目标完成 / 新的可继续节点 → 入口角标 */
  var ENTRY = null;        /* 顶栏「剧情」按钮 */
  var PANEL = null;        /* 目标面板 */
  var OPENS = [];          /* 自动展开记录：{id,act,turn,auto,at}，供验收脚本核节奏 */

  /* v19.18：板块首次解锁的一次性引导卡。TIPS 内联文案，不引外部依赖；
   * 同一存档只弹一次（E.s2.flags['tip_<panel>']），同一时刻只允许一张。 */
  var TIP = null, TIPQ = [], TIP_TIMER = 0, TIP_BOUND = false;
  var TIP_MS = 10000;
  var TIPS = {
    ops: { t: '运营台', d: ['排班、接单、盯交付，都在这块面板。', '先把今日订单排完，再谈扩产。'] },
    spot: { t: '现货盘', d: ['现货买卖在这里成交，盘口就是对手价。', '别追着红绿数字跑，先看你想拿多久。'] },
    kline: { t: 'K 线与盘口', d: ['K 线把历史价格摊成一根根蜡烛。', '先认趋势，再找能亏得起的入场点。'] },
    log: { t: '终端日志', d: ['每一次下单、撤单、结算都会留痕。', '账对不上时，先来这里翻时间线。'] },
    fx: { t: '外汇盘', d: ['外汇用保证金交易，波动被放大。', '方向做反时，止损比扛单便宜。'] },
    city: { t: '城市面板', d: ['人流、地段、租金，决定铺面值多少钱。', '客流和租金，通常一起动。'] },
    media: { t: '舆情面板', d: ['消息面汇总在这里，真假混在一起。', '标题越响，越要回去核对来源。'] },
    macro: { t: '宏观面板', d: ['利率、通胀、就业，影响所有品种。', '宏观是慢刀，别拿它做日内。'] },
    world: { t: '世界面板', d: ['外部市场的隔夜风，会吹到明天的开盘。', '先看世界，再决定今天开不开仓。'] },
    books: { t: '账簿', d: ['资产和负债在这里摊平。', '先看净值，再看每一笔仓位的来路。'] },
    risk: { t: '风控面板', d: ['保证金、强平线、敞口，都归它管。', '留出缓冲，别把仓位一次打满。'] },
    co: { t: '公司面板', d: ['经营、现金流、负债，一家公司全在这。', '利润表好看，不等于账上有钱。'] },
    fc: { t: '期货盘', d: ['期货交易的是未来，保证金只占一小截。', '到期日越近，基差越要盯紧。'] },
    chan: { t: '缠论面板', d: ['走势被拆成笔、线段和中枢。', '先画笔，再谈中枢，顺序别反。'] },
    factory: { t: '工厂面板', d: ['产能、订单、交付，工厂的命脉。', '先保交付，再谈扩张。'] }
  };

  /* 真 CG 两层的运行状态：见 paintLayer / paintArt */
  var ART_LAYERS = [null, null];
  var ART_FRONT = 1;       /* 前台层下标（HTML 里 a 在前 b 在后，默认 b 在上） */
  var ART_CUR = '';        /* 已上屏的 art 名 */
  var ART_LOAD = {};       /* art -> 1 成功 / 0 失败（会话内记忆，失败不反复重试） */
  var ART_TOKEN = 0;       /* 只认最后一次换图，快速连点不会串图 */
  var ART_PREFETCH = {};
  var ART_PREFETCHED_ACT = 0;

  function build() {
    if (host) return;
    inject();
    host = document.createElement('div');
    host.id = 's2host';
    host.className = 's2host hide';
    host.innerHTML =
      '<div class="s2veil"></div>' +
      '<div class="s2finalbg" id="s2finalbg" aria-hidden="true"></div>' +
      '<div class="s2stage" role="dialog" aria-modal="true">' +
      '  <div class="s2head">' +
      '    <span class="s2act" id="s2act"></span>' +
      '    <span class="s2actn" id="s2actn"></span>' +
      '    <span class="s2ch" id="s2ch"></span>' +
      '    <span class="s2prog" id="s2prog"></span>' +
      '  </div>' +
      '  <div class="s2art s2art--none" id="s2art" data-slot="" data-hasimg="0">' +
      '    <div class="s2art__img s2art__img--a" aria-hidden="true"></div>' +
      '    <div class="s2art__img s2art__img--b" aria-hidden="true"></div>' +
      '    <i class="s2art__beam"></i>' +
      '    <span class="s2art__cap" id="s2artcap"></span><span class="s2art__id" id="s2artid"></span>' +
      '  </div>' +
      '  <h2 class="s2title" id="s2title"></h2>' +
      '  <div class="s2body" id="s2body"></div>' +
      '  <div class="s2fx" id="s2fx"></div>' +
      '  <div class="s2choices s2choices--off" id="s2choices"></div>' +
      '  <div class="s2foot"><span id="s2meta"></span><button class="s2skip" id="s2skip" type="button">收起</button></div>' +
      '</div>';
    document.body.appendChild(host);
    stageEl = host.getElementsByClassName('s2stage')[0] || null;
    ART_LAYERS = [
      host.getElementsByClassName('s2art__img--a')[0] || null,
      host.getElementsByClassName('s2art__img--b')[0] || null
    ];

    host.addEventListener('click', onHostClick);
    document.addEventListener('keydown', onKey);
    ensureEntry();
    buildPanel();
  }

  function onHostClick(ev) {
    var t = ev.target;
    if (!host || !t || !t.closest) return;

    /* 确认弹窗优先，挡掉背后的一切点击 */
    if (host.getAttribute('data-confirm') === '1') {
      if (t.closest('[data-s2yes]')) { closeAsk(true); return; }
      if (t.closest('[data-s2no]')) { closeAsk(false); return; }
      return;
    }

    var b = t.closest('[data-s2c]');
    if (b && !b.disabled) {
      var i = parseInt(b.getAttribute('data-s2c'), 10);
      if (host.getAttribute('data-picker') === '1') { pickStart(i); return; }
      if (host.getAttribute('data-final') === '1') { hide(); return; }
      choose(i);
      return;
    }

    if (t.id === 's2skip') { skip(); return; }
    if (host.getAttribute('data-inter') === '1') { endInter(); return; }
    if (host.getAttribute('data-fail') === '1') { resumeRun(); return; }
    if (host.getAttribute('data-mode') === 'scene' && stageEl && stageEl.contains(t)) textClick();
  }

  function onKey(ev) {
    var k = ev.key || '';
    if (k === 'Escape' && TIP) {
      ev.preventDefault();
      closeTip();
      return;
    }
    if (k === 'Escape' && PANEL && !PANEL.classList.contains('hide')) {
      ev.preventDefault();
      closePanel();
      return;
    }
    if (!host || host.classList.contains('hide')) return;
    if (host.getAttribute('data-confirm') === '1') {
      if (k === 'Escape') { ev.preventDefault(); closeAsk(false); }
      return;
    }
    if (host.getAttribute('data-inter') === '1') {
      if (k === 'Escape') { ev.preventDefault(); collapse(); return; }
      if (k === ' ' || k === 'Spacebar') { ev.preventDefault(); endInter(); }
      return;
    }
    if (k === 'Escape') { ev.preventDefault(); collapse(); return; }
    if (host.getAttribute('data-mode') !== 'scene') return;
    if (host.getAttribute('data-fail') === '1') {
      if (k === ' ' || k === 'Spacebar' || k === 'Space' || k === 'Enter') {
        ev.preventDefault();
        resumeRun();
      }
      return;
    }
    if (k === ' ' || k === 'Spacebar' || k === 'Space') {
      ev.preventDefault();
      textClick();
    }
  }

  /* ── 打字机 ── */
  function setTyping(on) {
    var b = document.getElementById('s2body');
    if (b) { if (on) b.classList.add('s2body--typing'); else b.classList.remove('s2body--typing'); }
  }
  function setWait(on) {
    var b = document.getElementById('s2body');
    if (b) { if (on) b.classList.add('s2body--wait'); else b.classList.remove('s2body--wait'); }
  }
  function stopTimer() { if (T.timer) { clearInterval(T.timer); T.timer = 0; } }
  function clearTimers() {
    stopTimer();
    if (pending) { clearTimeout(pending); pending = 0; }
    if (interTimer) { clearTimeout(interTimer); interTimer = 0; }
  }

  function renderText(sc, E) {
    var body = document.getElementById('s2body');
    if (!body) return;
    body.innerHTML = '';
    body.className = 's2body';
    stopTimer();
    T = { q: [], i: 0, el: null, pos: 0, timer: 0, mode: 'idle', body: body };

    var paras = [];
    (sc.text || []).forEach(function (p) {
      String(fmt(p, E)).split(/\n\s*\n/).forEach(function (q) {
        if (q.replace(/\s+/g, '')) paras.push(q);
      });
    });
    T.q = paras;

    if (!T.q.length) { textDone(); return; }

    if (calm()) {
      T.q.forEach(function (q) {
        var p = document.createElement('p');
        p.className = 's2p';
        p.textContent = q;
        body.appendChild(p);
      });
      textDone();
      return;
    }

    enableChoices(false);
    typeNext();
  }

  function typeNext() {
    stopTimer();
    if (!T.body) return;
    T.el = document.createElement('p');
    T.el.className = 's2p';
    T.el.textContent = '';
    T.body.appendChild(T.el);
    T.mode = 'typing';
    T.pos = 0;
    setWait(false);
    setTyping(true);
    T.timer = setInterval(step, TYPE_MS);
    step();
  }

  function step() {
    var full = T.q[T.i] || '';
    if (T.pos < full.length) {
      T.pos += 1;
      if (T.el) T.el.textContent = full.slice(0, T.pos);
    }
    if (T.pos >= full.length) { stopTimer(); paraEnd(); }
  }

  function paraEnd() {
    if (T.el) T.el.textContent = T.q[T.i] || '';
    setTyping(false);
    if (T.i >= T.q.length - 1) { textDone(); return; }
    T.mode = 'wait';
    setWait(true);
  }

  function textDone() {
    stopTimer();
    setTyping(false);
    setWait(false);
    T.mode = 'done';
    if (host && host.getAttribute('data-fail') === '1') { enableChoices(false); return; }
    enableChoices(true);
    var sk = document.getElementById('s2skip');
    if (sk) sk.textContent = '收起';
  }

  /* 点正文：先补完当前段，再进下一段 */
  function textClick() {
    if (!host || host.getAttribute('data-mode') !== 'scene') return;
    if (T.mode === 'typing') {
      stopTimer();
      if (T.el) T.el.textContent = T.q[T.i] || '';
      if (T.i >= T.q.length - 1) { textDone(); return; }
      T.mode = 'wait';
      setTyping(false);
      setWait(true);
      return;
    }
    if (T.mode === 'wait') {
      if (T.i >= T.q.length - 1) { textDone(); return; }
      T.i += 1;
      typeNext();
    }
  }

  function jumpAll() {
    stopTimer();
    if (T.mode === 'idle') return;
    if (T.el) T.el.textContent = T.q[T.i] || '';
    for (var i = T.i + 1; i < T.q.length; i++) {
      var p = document.createElement('p');
      p.className = 's2p';
      p.textContent = T.q[i];
      T.body.appendChild(p);
    }
    T.i = T.q.length - 1;
    textDone();
  }

  function skip() {
    if (host && host.getAttribute('data-fail') === '1') { resumeRun(); return; }
    /* v19.18：「收起」只关 DOM，不跳字、不重置当前场景；下一步由入口/目标面板决定 */
    collapse();
  }

  function enableChoices(on) {
    var box = document.getElementById('s2choices');
    if (!box) return;
    if (on) box.classList.remove('s2choices--off');
    else box.classList.add('s2choices--off');
    var btns = box.getElementsByTagName('button');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = !on;
  }

  /* ── 插画位 ── */
  function actObj(act) {
    var D = window.BAKER_STORY2 || {};
    var arr = D.acts || [];
    for (var i = 0; i < arr.length; i++) if (num(arr[i].id) === num(act)) return arr[i];
    return null;
  }
  function actArtName(act) {
    var A = window.BakerStory2Art;
    if (A && A.acts && A.acts[act] && A.acts[act].name) return A.acts[act].name;
    return '';
  }
  function actName(act) {
    var nm = actArtName(act);
    if (nm) return nm;
    var a = actObj(act);
    if (a && a.name) return String(a.name).replace(/^[一二三四五六七八九十]+\s*·\s*/, '');
    return '第 ' + act + ' 幕';
  }
  function actLabel(act) { return '第' + (CN[act] || act) + '幕 · ' + actName(act); }

  /* ── 真 CG 图层 ──
   * #s2art 内两层轮换：新图先写进非前台层，Image 解码完成后再加 .is-on，
   * 旧层同帧淡出，600ms 完成交叉淡入；同一张 art 不重绘，避免同幕连续场景闪烁。
   * data-hasimg 交给 CSS 兜底：1 显示真图，0 退回渐变 + 点阵，绝不出现空框。 */
  function artData() { return window.BakerStory2Art || null; }
  function artFile(art) {
    var A = artData();
    return (A && A.files && A.files[art]) ? A.files[art] : '';
  }
  function artVariant(art) {
    if (/-open$/.test(art)) return 'open';
    if (/-turn$/.test(art)) return 'turn';
    if (/-close$/.test(art)) return 'close';
    return '';
  }

  function clearArt() {
    ART_TOKEN += 1;
    ART_CUR = '';
    for (var i = 0; i < 2; i++) {
      var l = ART_LAYERS[i];
      if (!l) continue;
      l.classList.remove('is-on');
      l.style.backgroundImage = '';
    }
    var el = document.getElementById('s2art');
    if (el) el.setAttribute('data-hasimg', '0');
  }

  /* 换图：写进空闲层 → 解码成功 → 加 .is-on 淡入，旧层同帧淡出 */
  function paintLayer(art, file, el) {
    if (!file) { clearArt(); return; }
    if (art === ART_CUR && ART_LOAD[art] === 1) return;   /* 同一张：不重绘，防闪 */
    if (ART_LOAD[art] === 0) { el.setAttribute('data-hasimg', '0'); return; }
    var back = ART_LAYERS[1 - ART_FRONT], front = ART_LAYERS[ART_FRONT];
    if (!back) { clearArt(); return; }
    var token = ART_TOKEN + 1;
    ART_TOKEN = token;
    back.classList.remove('is-on');
    back.style.backgroundImage = 'url("' + file + '")';
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () {
      if (token !== ART_TOKEN) return;
      ART_LOAD[art] = 1;
      ART_CUR = art;
      if (front) front.classList.remove('is-on');
      back.classList.add('is-on');
      ART_FRONT = 1 - ART_FRONT;
      el.setAttribute('data-hasimg', '1');
    };
    img.onerror = function () {
      if (token !== ART_TOKEN) return;
      ART_LOAD[art] = 0;
      back.classList.remove('is-on');
      back.style.backgroundImage = '';
      el.setAttribute('data-hasimg', '0');
    };
    img.src = file;
  }

  /* 切幕时预取下一幕 3 张（open/turn/close），下一幕换图不等网络 */
  function prefetchAct(act) {
    act = num(act) || 1;
    if (act >= 5) return;
    var n = act + 1;
    if (ART_PREFETCHED_ACT >= n) return;
    ART_PREFETCHED_ACT = n;
    ['open', 'turn', 'close'].forEach(function (k) {
      var art = 'act' + n + '-' + k;
      var f = artFile(art);
      if (!f || ART_PREFETCH[art]) return;
      ART_PREFETCH[art] = 1;
      try { var im = new Image(); im.decoding = 'async'; im.src = f; } catch (e) { }
    });
  }

  function paintArt(sc) {
    var el = document.getElementById('s2art');
    if (!el || !sc) return;
    var A = artData();
    var act = num(sc.act) || 1;
    var slot = A && A.slots ? A.slots[sc.id] : null;
    var base = A && A.acts ? A.acts[act] : null;
    var fb = A && A.fallback ? A.fallback : null;

    if (!A) {
      /* 美术数据还没加载：先显示一个中性占位，别留白 */
      el.className = 's2art s2art--generic';
      el.setAttribute('data-slot', sc.id);
      el.setAttribute('data-act', String(act));
      el.removeAttribute('data-art');
      el.removeAttribute('data-variant');
      el.style.setProperty('--s2art-a', '#0e0f0a');
      el.style.setProperty('--s2art-b', '#33351f');
      clearArt();
      var c0 = document.getElementById('s2artcap');
      var i0 = document.getElementById('s2artid');
      if (c0) c0.textContent = '本场 · ' + actLabel(act);
      if (i0) i0.textContent = 'generic';
      return;
    }

    var pal = (base && base.palette) || (fb && fb.palette) || ['#14150f', '#3a3a18'];
    var art = (slot && slot.art) || (fb && fb.art) || ('act' + act + '-generic');
    var motif = (base && base.motif) || (fb && fb.motif) || 'grid';
    var motion = (base && base.motion) || (fb && fb.motion) || 'drift';
    var variant = artVariant(art);
    /* 旧的明暗变体类保留：既给 CSS 兜底，也让老验收脚本的 motif 断言继续成立 */
    var vcls = variant === 'open' ? 'wide' : variant === 'turn' ? 'dark' : variant === 'close' ? 'wash' : '';

    el.className = 's2art s2art--' + motif + ' s2art--m-' + motion + (vcls ? ' s2art--' + vcls : '');
    el.setAttribute('data-slot', sc.id);
    el.setAttribute('data-art', art);
    el.setAttribute('data-act', String(act));
    if (variant) el.setAttribute('data-variant', variant);
    else el.removeAttribute('data-variant');
    el.style.setProperty('--s2art-a', pal[0] || '#14150f');
    el.style.setProperty('--s2art-b', pal[1] || '#3a3a18');
    el.style.setProperty('--s2art-c', pal[2] || '');

    var cap = document.getElementById('s2artcap');
    if (cap) cap.textContent = '本场 · ' + ((slot && slot.subject) || sc.title || sc.id);
    var idEl = document.getElementById('s2artid');
    if (idEl) idEl.textContent = art;

    paintLayer(art, artFile(art), el);
    prefetchAct(act);
  }

  function hideArt() {
    var el = document.getElementById('s2art');
    if (!el) return;
    el.className = 's2art s2art--none';
    el.setAttribute('data-slot', '');
    el.removeAttribute('data-art');
    el.removeAttribute('data-variant');
    clearArt();
  }

  /* 结局背景：该幕 close CG 压暗 70%（filter brightness .3）只铺在舞台外圈，
   * 舞台本身是不透明面板，正文可读性不受影响；图失败就是纯黑背景。 */
  function setFinaleBg(act) {
    var box = document.getElementById('s2finalbg');
    if (!box) return;
    var file = artFile('act' + (num(act) || 1) + '-close');
    box.style.backgroundImage = file ? 'url("' + file + '")' : '';
    box.className = file ? 's2finalbg is-on' : 's2finalbg';
  }
  function clearFinaleBg() {
    var box = document.getElementById('s2finalbg');
    if (!box) return;
    box.style.backgroundImage = '';
    box.className = 's2finalbg';
  }

  /* ── 头部：幕 / 幕名 / 本幕进度 ── */
  function paintHead(sc) {
    var D = window.BAKER_STORY2 || {};
    var E = eng();
    var act = num(sc.act) || 1;
    var actsTotal = (D.acts || []).length || 5;
    var actEl = document.getElementById('s2act');
    if (actEl) actEl.textContent = actLabel(act);
    var nEl = document.getElementById('s2actn');
    if (nEl) nEl.textContent = '第 ' + act + ' 幕 / 共 ' + actsTotal + ' 幕';

    var seen = (E && E.s2 && E.s2.seen) || {};
    var total = 0, got = 0;
    (D.scenes || []).forEach(function (x) {
      if (num(x.act) !== act) return;
      total++;
      if (seen[x.id]) got++;
    });
    if (!seen[sc.id] && total) got += 1;   /* 正在看的这一场也算看过 */
    var pEl = document.getElementById('s2prog');
    if (pEl) pEl.textContent = total ? ('本幕 ' + Math.min(got, total) + ' / ' + total) : '';
  }

  function paintMood(sc) {
    var ch = document.getElementById('s2ch');
    if (!ch) return;
    ch.textContent = sc.mood === 'greed' ? '交易' : sc.mood === 'loss' ? '失手' : sc.mood === 'tense' ? '紧' : '日常';
  }

  /* ── 场景 ── */
  function show(sc, opts) {
    build();
    if (!sc) return;
    clearTimers();
    resetOverlays();
    clearFinaleBg();
    closePanel();
    UNREAD = false;
    cur = sc;
    var E = eng();
    if (!E) return;

    host.className = 's2host';
    host.removeAttribute('data-final');
    host.removeAttribute('data-picker');
    host.removeAttribute('data-fail');
    host.setAttribute('data-mode', 'scene');
    shownAct = num(sc.act) || shownAct || 1;

    paintHead(sc);
    paintMood(sc);
    paintArt(sc);
    var tEl = document.getElementById('s2title');
    if (tEl) tEl.textContent = sc.title || '';

    var fx = document.getElementById('s2fx');
    if (fx) {
      fx.innerHTML = (sc.shock || []).map(function (x) {
        return '<span class="s2tag">' + esc(x.note || x.code || '') + '</span>';
      }).join('');
    }

    renderChoices(sc);
    renderText(sc, E);

    var meta = document.getElementById('s2meta');
    if (meta) meta.textContent = 'D' + pad2(E.turn) + ' · 第 ' + (num(sc.act) || 1) + ' 幕';
    var sk = document.getElementById('s2skip');
    if (sk) sk.textContent = '收起';

    /* v19.18：舞台一显示就记「打开」，刷新/收起后按同一节点恢复；
     * 自动展开只发生在开场（auto:true），其余都来自玩家点入口/继续剧情。 */
    persistUI(true, sc.id);
    noteOpen(sc, opts && opts.auto);
    syncEntry();
  }

  function renderChoices(sc) {
    var box = document.getElementById('s2choices');
    if (!box) return;
    box.className = 's2choices s2choices--off';
    box.innerHTML = (sc.choices || []).map(function (c, i) {
      return '<button class="s2c" data-s2c="' + i + '" type="button">' +
        '<span class="s2ct">' + esc(c.t || ('选项 ' + (i + 1))) + '</span>' +
        (c.hint ? '<span class="s2hint">' + esc(c.hint) + '</span>' : '') +
        '</button>';
    }).join('');
    enableChoices(false);
  }

  function hide() {
    if (host) host.classList.add('hide');
    clearTimers();
    if (interTimer) { clearTimeout(interTimer); interTimer = 0; }
    cur = null;
    T = { q: [], i: 0, el: null, pos: 0, timer: 0, mode: 'idle', body: null };
    persistUI(false, '');
    syncEntry();
  }

  function resetOverlays() {
    var ask = document.getElementById('s2ask');
    if (ask && ask.parentNode) ask.parentNode.removeChild(ask);
    if (host) host.removeAttribute('data-confirm');
    var card = document.getElementById('s2inter');
    if (card && card.parentNode) card.parentNode.removeChild(card);
    if (host) host.removeAttribute('data-inter');
    interDone = null;
  }

  /* ══ v19.18 · 顶栏入口 / 目标面板 / 节奏门控 ═══════════════════════
   * 入口由本文件注入 app.html 的 .topbtns，story.html 用静态同款（见 story.html）。
   * 收起只关 DOM：E.s2、cur、T 与已渲染的节点都保留；重开回到同一节点。
   */
  function ensureEntry() {
    if (ENTRY && document.body && document.body.contains(ENTRY)) return;
    var top = document.querySelector('header#top .topbtns') || document.querySelector('.topbtns');
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 's2-entry';
    b.className = 'tb s2-entry';
    b.setAttribute('aria-label', '剧情舞台');
    b.setAttribute('aria-expanded', 'false');
    b.innerHTML = '<span class="s2e-dot" aria-hidden="true"></span>' +
      '<span class="s2e-t">剧情</span>' +
      '<span class="s2e-n" aria-hidden="true"></span>';
    b.addEventListener('click', onEntryClick);
    if (top) top.insertBefore(b, top.firstChild);
    else { b.className += ' s2-entry--float'; document.body.appendChild(b); }
    ENTRY = b;
  }

  function entryNode(sel) {
    if (!ENTRY) return null;
    return ENTRY.querySelector(sel);
  }

  function syncEntry() {
    if (!ENTRY) return;
    var E = eng();
    if (!E) return;
    var G = goals(), p = null;
    if (E.s2) { try { p = G ? G.progress(E) : null; } catch (e) { p = null; } }
    var stageOpen = !!(host && !host.classList.contains('hide'));
    var panelOpen = !!(PANEL && !PANEL.classList.contains('hide'));
    var state = 'idle', dot = false, label = '剧情', title = '剧情舞台';
    if (E.s2 && E.s2.ended) {
      state = 'ended'; label = '已结案'; title = '本局已收束 · 点开看结局账单';
    } else if (!E.s2) {
      state = 'idle'; label = '剧情'; title = '进入剧情模式';
    } else if (stageOpen || panelOpen) {
      state = 'open'; label = '收起'; title = '收起剧情舞台';
    } else {
      var reason = p ? p.reason : '';
      var can = canGo(E);
      var all = allActDone(E);
      if (reason === 'end') {
        state = 'ready'; label = '结案'; title = '剧情已收束 · 点开结算'; dot = true;
        UNREAD = true;
      } else if (can && reason === '') {
        /* 同一节点内的下一张卡不需要目标，入口直接给「继续」 */
        state = 'ready'; label = '继续'; title = '点开继续剧情'; dot = true;
      } else if (can && (reason === 'gap' || reason === 'turn') && all) {
        state = 'ready'; label = '继续'; title = '目标已完成 · 点开继续剧情'; dot = true;
      } else if (reason === 'goals' || !all) {
        state = 'wait'; label = '目标'; title = '本幕目标未完成';
      } else {
        state = 'wait'; label = '剧情'; title = '等待下一段剧情';
      }
      dot = dot || UNREAD;
    }
    ENTRY.setAttribute('data-s2-state', state);
    ENTRY.setAttribute('aria-expanded', (stageOpen || panelOpen) ? 'true' : 'false');
    ENTRY.setAttribute('title', title);
    ENTRY.classList.toggle('is-ready', state === 'ready');
    ENTRY.classList.toggle('is-wait', state === 'wait');
    ENTRY.classList.toggle('is-open', state === 'open');
    ENTRY.classList.toggle('is-ended', state === 'ended');
    ENTRY.classList.toggle('is-unread', !!(dot && !stageOpen && !panelOpen));
    var t = entryNode('.s2e-t');
    if (t) t.textContent = label;
    var n = entryNode('.s2e-n');
    if (n) {
      var left = (p && p.total > p.done) ? (p.total - p.done) : 0;
      n.textContent = (state === 'wait' && left) ? String(left) : '';
    }
  }

  function onEntryClick(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var E = eng();
    if (!E) return;
    UNREAD = false;
    if (host && !host.classList.contains('hide')) { collapse(); return; }
    if (PANEL && !PANEL.classList.contains('hide')) { closePanel(); return; }
    if (!E.s2) { startPicker(); syncEntry(); return; }
    if (E.s2.ended) { finale(E.s2.ended); return; }
    if (!cur) {
      var p = null;
      try { p = goals() ? goals().progress(E) : null; } catch (e) { p = null; }
      if (p && p.reason === 'end') { closeOut(E); return; }
    }
    if (cur) { reopenStage(); return; }
    openPanel();
  }

  function buildPanel() {
    if (PANEL) return;
    var d = document.createElement('div');
    d.id = 's2panel';
    d.className = 's2panel hide';
    d.setAttribute('aria-hidden', 'true');
    d.innerHTML =
      '<div class="s2p-veil" aria-hidden="true"></div>' +
      '<div class="s2panel__card" role="dialog" aria-modal="false" aria-label="本幕目标">' +
      '  <div class="s2panel__head">' +
      '    <span class="s2panel__act" id="s2p-act"></span>' +
      '    <span class="s2panel__prog" id="s2p-prog"></span>' +
      '    <button class="s2panel__x" id="s2p-x" type="button" aria-label="收起目标面板">×</button>' +
      '  </div>' +
      '  <h3 class="s2panel__title">本幕目标</h3>' +
      '  <div class="s2panel__list" id="s2p-list"></div>' +
      '  <div class="s2panel__hint" id="s2p-hint" aria-live="polite" aria-atomic="true"></div>' +
      '  <div class="s2panel__foot">' +
      '    <button class="s2panel__close" id="s2p-close" type="button">收起</button>' +
      '    <button class="s2panel__go" id="s2p-go" type="button">继续剧情</button>' +
      '  </div>' +
      '</div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest('#s2p-go')) { continueStory(); return; }
      if (t.closest('#s2p-x') || t.closest('#s2p-close') || t.classList.contains('s2p-veil')) closePanel();
    });
    PANEL = d;
  }

  function openPanel() {
    buildPanel();
    if (!PANEL) return;
    /* 打开目标面板 = 玩家的明确暂停：取消同一节点里排队等播的下一张卡 */
    if (pending) { clearTimeout(pending); pending = 0; }
    UNREAD = false;
    renderPanel();
    PANEL.classList.remove('hide');
    PANEL.setAttribute('aria-hidden', 'false');
    syncEntry();
  }

  function closePanel() {
    if (!PANEL) return;
    PANEL.classList.add('hide');
    PANEL.setAttribute('aria-hidden', 'true');
    syncEntry();
  }

  /* ── 板块解锁引导卡 ── */
  function tipFlags(E) {
    if (!E || !E.s2) return null;
    if (!E.s2.flags) E.s2.flags = {};
    return E.s2.flags;
  }

  /* 'baker:unlock' 的 detail 兼容 {panel,act} / ['a','b'] / 'a,b' */
  function tipPanels(detail) {
    var d = detail, out = [], i, p;
    if (!d) return out;
    if (typeof d === 'string') d = d.split(',');
    else if (Array.isArray(d)) { /* 原样 */ }
    else if (typeof d === 'object' && d.panel) d = String(d.panel).split(',');
    else return out;
    for (i = 0; i < d.length; i++) {
      p = String(d[i] || '').replace(/^\s+|\s+$/g, '');
      if (p && p !== '*' && TIPS[p] && out.indexOf(p) < 0) out.push(p);
    }
    return out;
  }

  function initTips() {
    if (TIP_BOUND) return;
    TIP_BOUND = true;
    window.addEventListener('baker:unlock', function (ev) { onUnlock(ev && ev.detail); });
    /* 兼容 unlock.js 在 document 上手派事件（不冒泡）的自测/联调路径 */
    document.addEventListener('baker:unlock', function (ev) { onUnlock(ev && ev.detail); });
  }

  function onUnlock(detail) {
    var E = eng(), flags = tipFlags(E), list = tipPanels(detail), i, p;
    if (!flags) return;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      if (flags['tip_' + p]) continue;
      if (TIP && TIP.panel === p) continue;
      if (TIPQ.indexOf(p) >= 0) continue;
      TIPQ.push(p);
    }
    pumpTip();
  }

  function pumpTip() {
    if (TIP || !TIPQ.length) return;
    var p = TIPQ.shift(), E = eng(), flags = tipFlags(E);
    if (!flags || !TIPS[p] || flags['tip_' + p]) { pumpTip(); return; }
    /* 先落标记再上屏：刷新/崩溃也不会重复打扰；flags 随 E.s2 一起序列化 */
    flags['tip_' + p] = true;
    try { window.__autosave && window.__autosave(true); } catch (e) { }
    showTip(p);
  }

  function showTip(p) {
    var t = TIPS[p];
    if (!t) return;
    closeTip(true);
    var d = document.createElement('div');
    d.id = 's2tip';
    d.className = 's2tip';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', t.t + ' 已解锁');
    d.innerHTML =
      '<div class="s2tip__veil" aria-hidden="true"></div>' +
      '<div class="s2tip__card">' +
      '  <span class="s2tip__k">板块解锁</span>' +
      '  <h3 class="s2tip__t"></h3>' +
      '  <p class="s2tip__d"></p><p class="s2tip__d"></p>' +
      '  <button class="s2tip__go" type="button">知道了</button>' +
      '</div>';
    d.querySelector('.s2tip__t').textContent = t.t + ' 已解锁';
    var ps = d.querySelectorAll('.s2tip__d');
    ps[0].textContent = t.d[0];
    ps[1].textContent = t.d[1];
    d.addEventListener('click', function (ev) {
      var x = ev.target;
      if (!x || !x.closest) return;
      if (x.closest('.s2tip__go') || (x.classList && x.classList.contains('s2tip__veil'))) closeTip();
    });
    document.body.appendChild(d);
    TIP = { panel: p, el: d };
    TIP_TIMER = setTimeout(function () { closeTip(); }, TIP_MS);
  }

  function closeTip(quiet) {
    if (TIP_TIMER) { clearTimeout(TIP_TIMER); TIP_TIMER = 0; }
    if (TIP && TIP.el && TIP.el.parentNode) TIP.el.parentNode.removeChild(TIP.el);
    TIP = null;
    if (!quiet) setTimeout(pumpTip, 220);
  }

  function goalLine(g) {
    var need = Math.max(1, num(g.need)), got = num(g.progress);
    var pct = Math.min(100, Math.round(got / need * 100));
    var unit = g.kind === 'tradeLots' ? ' 手' : '';
    return '<div class="s2goal' + (g.done ? ' is-done' : '') + '">' +
      '<span class="s2goal__k" aria-hidden="true">' + (g.done ? '✓' : '') + '</span>' +
      '<div class="s2goal__b">' +
      '  <b>' + esc(g.desc || g.id) + '</b>' +
      '  <i><em>' + got + ' / ' + need + unit + '</em>' +
      '  <span class="s2goal__bar"><span style="width:' + pct + '%"></span></span></i>' +
      '</div></div>';
  }

  function renderPanel() {
    var E = eng(), G = goals();
    if (!E || !E.s2) return;
    var act = num(E.s2.act) || 1;
    var p = null;
    try { p = G ? G.progress(E) : null; } catch (e) { p = null; }
    var list = [];
    try { list = G ? G.list(E).filter(function (g) { return num(g.act) === act; }) : []; } catch (e) { list = []; }
    var actEl = document.getElementById('s2p-act');
    if (actEl) actEl.textContent = actLabel(act);
    var progEl = document.getElementById('s2p-prog');
    if (progEl) progEl.textContent = p ? ('目标 ' + p.done + ' / ' + p.total) : '目标 —';
    var listEl = document.getElementById('s2p-list');
    if (listEl) {
      listEl.innerHTML = list.length ? list.map(goalLine).join('') :
        '<div class="s2goal s2goal--none"><span class="s2goal__k">·</span>' +
        '<div class="s2goal__b"><b>本幕目标已清空</b><i>等下一段剧情接上</i></div></div>';
    }
    var hint = document.getElementById('s2p-hint');
    if (hint) { hint.textContent = panelHint(E); hint.className = 's2panel__hint'; }
    var go = document.getElementById('s2p-go');
    if (go) {
      var can = canGo(E);
      var atEnd = !!(p && p.reason === 'end');
      go.classList.toggle('is-off', !(can || atEnd));
      go.setAttribute('aria-disabled', (can || atEnd) ? 'false' : 'true');
      go.textContent = atEnd ? '收尾结算' : (can ? '继续剧情' : '目标未完成');
    }
  }

  /* 强调一次未完成提示：先让 renderPanel 把文案/结构落定，再在真实节点上加 is-flash 帧；
   * 不能先 flash 再 render（旧 bug：同一 tick 重建 className，闪烁帧被吃掉）。
   * prefers-reduced-motion 下不闪，改为 aria-live 播报一次静态文案。 */
  function flashPanel(msg) {
    var hint = document.getElementById('s2p-hint');
    if (!hint) return;
    if (msg) hint.textContent = msg;
    var reduce = false;
    try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduce = false; }
    if (FLASH_TIMER) { clearTimeout(FLASH_TIMER); FLASH_TIMER = 0; }
    hint.className = 's2panel__hint';
    if (reduce) return;
    void hint.offsetWidth;            /* 强制重排：确保紧随其后的 class 变化真正起动画 */
    hint.className = 's2panel__hint is-flash';
    FLASH_TIMER = setTimeout(function () {
      FLASH_TIMER = 0;
      var h = document.getElementById('s2p-hint');
      if (h) h.className = 's2panel__hint';
    }, 260);
  }

  function allActDone(E) {
    var G = goals();
    if (!G || !E || !E.s2) return true;
    var act = num(E.s2.act) || 1;
    var list;
    try { list = G.list(E).filter(function (g) { return num(g.act) === act; }); } catch (e) { return true; }
    if (!list.length) return true;
    for (var i = 0; i < list.length; i++) if (!list[i].done) return false;
    return true;
  }

  function canGo(E) {
    var G = goals();
    if (!G || !E || !E.s2) return true;
    var p = null;
    try { p = G.progress(E); } catch (e) { return true; }
    if (!p) return true;
    if (p.reason === '') return true;
    if (p.reason === 'gap' || p.reason === 'turn') return allActDone(E);
    return false;
  }

  function panelHint(E) {
    if (!E || !E.s2) return '进入剧情模式后显示本幕目标。';
    if (E.s2.ended) return '本局已结案 · 点「剧情」入口可重看结局账单。';
    var G = goals();
    if (!G) return '旧版剧情引擎：没有目标数据，剧情按原节奏自动推进。';
    var p = null;
    try { p = G.progress(E); } catch (e) { p = null; }
    if (!p) return '';
    var all = allActDone(E);
    if (p.reason === 'goals') {
      var left = Math.max(0, p.total - p.done);
      return '还有 ' + left + ' 个目标没完成，继续剧情不会推进。' +
        (p.nextTurn ? ('D' + pad2(p.nextTurn) + ' 后若仍未完成，剧情会强行推进。') : '');
    }
    if (p.reason === 'gap') {
      return all ? ('目标已完成 · 再推进到 D' + pad2(p.nextTurn || (num(E.turn) + 1)) + ' 接入下一段。')
        : '目标还没完成，先把本幕目标做完。';
    }
    if (p.reason === 'turn') {
      return all ? ('目标已完成 · 下一段在 D' + pad2(p.nextTurn || num(E.turn)) + '。')
        : ('本幕目标还没完成 · D' + pad2(p.nextTurn || num(E.turn)) + ' 起可推进。');
    }
    if (p.reason === 'prev') return '上一段剧情还没走完，先把当前节点看完。';
    if (p.reason === 'end') return '本局剧情已经收束 · 点「收尾结算」看完结局账单。';
    return '下一段剧情已就绪，点「继续剧情」。';
  }

  /* 目标门控下唯一允许的推进：玩家明确点了「继续剧情」，且本幕目标已全部完成。
   * 若只差回合锚点/节奏闸，按引擎给的 nextTurn 一回合、一回合推到节点，绝不静默空转。 */
  function continueStory() {
    var E = eng();
    if (!E || !E.s2 || E.s2.ended) return;
    UNREAD = false;
    var p0 = null;
    try { p0 = goals() ? goals().progress(E) : null; } catch (e0) { p0 = null; }
    if (p0 && p0.reason === 'end') { closePanel(); closeOut(E); return; }
    if (!canGo(E)) {
      var p = null;
      try { p = goals() ? goals().progress(E) : null; } catch (e) { p = null; }
      renderPanel();
      flashPanel(p && p.reason === 'goals' ? ('还有 ' + Math.max(0, p.total - p.done) + ' 个目标没完成（不推进）。') : panelHint(E));
      return;
    }
    var G = goals();
    var sc = null;
    if (G) { try { sc = G.next(E); } catch (e) { sc = null; } }
    if (!sc) sc = fastForward(E);
    if (sc) { closePanel(); present(sc, { manual: true }); return; }
    if (isEnd(E) || (E.state && E.state !== 'run')) { closePanel(); finishNow(E); return; }
    renderPanel();
    flashPanel('剧情还没接上，先推进一步。');
  }

  function fastForward(E) {
    var G = goals();
    if (!G) { legacyNext(E); return S2.pick(E); }
    var p = null;
    try { p = G.progress(E); } catch (e) { p = null; }
    var target = (p && p.nextTurn) ? num(p.nextTurn) : (num(E.turn) + 1);
    var guard = 0;
    STEPPING = 1;
    try {
      while (num(E.turn) < target && guard++ < 24) {
        var before = num(E.turn);
        AUTO++;
        try { E.advance(); } catch (e) { }
        AUTO--;
        if (num(E.turn) === before) break;
        if (E.state && E.state !== 'run') break;
        var sc = null;
        try { sc = G.next(E); } catch (e2) { sc = null; }
        if (sc) return sc;
        var p2 = null;
        try { p2 = G.progress(E); } catch (e3) { p2 = null; }
        if (p2 && p2.nextTurn) target = Math.max(target, num(p2.nextTurn));
        if (p2 && p2.reason === 'goals') break;
      }
    } finally { STEPPING = 0; }
    try { return G.next(E); } catch (e4) { return null; }
  }

  function closeOut(E) {
    E = E || eng();
    if (!E || !E.s2 || E.s2.ended) return;
    var guard = 0;
    STEPPING = 1;
    try {
      while (num(E.turn) < 90 && guard++ < 12) {
        var before = num(E.turn);
        AUTO++;
        try { E.advance(); } catch (e) { }
        AUTO--;
        if (num(E.turn) === before) break;
        if (E.state && E.state !== 'run') break;
      }
    } finally { STEPPING = 0; }
    finishNow(E);
  }

  function present(sc, opts) {
    build();
    if (!sc) return;
    if (PANEL && !PANEL.classList.contains('hide')) closePanel();
    var act = num(sc.act) || 1;
    if (act > shownAct) {
      playInter(act, function () { shownAct = act; show(sc, opts); });
      return;
    }
    if (opts && opts.inter) {
      playInter(act, function () { shownAct = act; show(sc, opts); });
    } else {
      show(sc, opts);
    }
  }

  function noteOpen(sc, auto) {
    var E = eng();
    OPENS.push({
      id: sc.id, act: num(sc.act) || 1, turn: num(E && E.turn),
      auto: !!auto, at: Date.now()
    });
  }

  function openOpening() {
    var E = eng();
    if (!E || !E.s2) return;
    var sc = null;
    try { sc = S2.pick(E); } catch (e) { sc = null; }
    /* 开局第一夜可能还没到第一个锚点（D1）：只补这一步，且算 AUTO，不重复弹 */
    if (!sc) {
      var G = goals();
      var p = null;
      if (G) { try { p = G.progress(E); } catch (e2) { p = null; } }
      if (p && p.reason === 'turn' && p.nextTurn && num(E.turn) < num(p.nextTurn)) {
        var guard = 0;
        while (num(E.turn) < num(p.nextTurn) && guard++ < 3) {
          AUTO++;
          try { E.advance(); } catch (e3) { }
          AUTO--;
        }
        try { sc = S2.pick(E); } catch (e4) { sc = null; }
      }
    }
    if (sc) { present(sc, { auto: true }); return; }
    syncEntry();
    if (isEnd(E)) finishNow(E);
  }

  function findScene(id) {
    var D = window.BAKER_STORY2 || {};
    var list = D.scenes || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function dismiss() {
    if (host) host.classList.add('hide');
    clearTimers();
    cur = null;
    T = { q: [], i: 0, el: null, pos: 0, timer: 0, mode: 'idle', body: null };
    persistUI(false, '');
    syncEntry();
  }

  function persistUI(open, id) {
    var E = eng();
    if (!E || !E.s2) return;
    E.s2.ui = E.s2.ui || {};
    E.s2.ui.open = !!open;
    E.s2.ui.id = id || '';
  }

  function collapse() {
    if (!host || host.classList.contains('hide')) return;
    if (host.getAttribute('data-confirm') === '1') return;
    if (T.mode === 'typing' || T.mode === 'wait') jumpAll();
    if (interTimer) { clearTimeout(interTimer); interTimer = 0; }
    host.classList.add('hide');
    /* 收起后入口亮未读角标：舞台里还有没走完的当前节点 */
    UNREAD = true;
    persistUI(false, cur && cur.id || '');
    syncEntry();
  }

  function reopenStage() {
    if (!host) return;
    host.classList.remove('hide');
    if (host.getAttribute('data-inter') === '1' && interDone && !interTimer) {
      interTimer = setTimeout(endInter, 1200);
    }
    if (T.mode === 'done' || host.getAttribute('data-picker') === '1' || host.getAttribute('data-final') === '1') enableChoices(true);
    persistUI(true, cur && cur.id || '');
    syncEntry();
  }

  function finishNow(E) {
    E = E || eng();
    if (!E || !E.s2 || E.s2.ended) return;
    var id = S2.finish(E);
    try { window.__autosave && window.__autosave(true); } catch (e) { }
    pending = setTimeout(function () { finale(id); }, 380);
  }

  function markFact(kind, val) {
    var E = eng(), G = goals();
    if (!E || !E.s2 || !G || !G.mark) return;
    try { G.mark(E, kind, val); } catch (e) { }
    syncEntry();
    if (PANEL && !PANEL.classList.contains('hide')) renderPanel();
  }

  /* 目标完成回调：只高亮入口，不自动弹舞台 / 不推回合 */
  function onGoalDone() {
    UNREAD = true;
    syncEntry();
    if (PANEL && !PANEL.classList.contains('hide')) renderPanel();
  }

  /* 同一节点内的连播（引擎节点 2-5 张卡）：不推回合，不算自动展开 */
  function afterRun(sc, prevAct, newAct) {
    var E = eng();
    if (!E) return;
    var G = goals();
    if (G && sc && sc.node) {
      var nx = null;
      try { nx = G.next(E); } catch (e) { nx = null; }
      if (nx && nx.node && nx.node === sc.node) {
        pending = setTimeout(function () { present(nx, { manual: true }); }, 380);
        return;
      }
    }
    if (!G) { legacyNext(E); return; }
    UNREAD = true;
    syncEntry();
    var p = null;
    try { p = G.progress(E); } catch (e1) { p = null; }
    try {
      if (window.__toast) {
        window.__toast(p && p.reason === 'end'
          ? '剧情已收束 · 点顶栏「剧情」看完结局账单'
          : '目标已更新 · 点顶栏「剧情」查看本幕目标', 'ok');
      }
    } catch (e2) { }
    try { window.__autosave && window.__autosave(true); } catch (e3) { }
  }

  /* 旧引擎（无 S2Goals）降级：保留原来的自动跑，避免白屏；新引擎不会走这里 */
  function legacyNext(E) {
    E = E || eng();
    if (!E || !E.s2 || E.s2.ended) return;
    var sc = null;
    try { sc = S2.pick(E); } catch (e) { sc = null; }
    var hop = 0;
    while (!sc && !isEnd(E) && hop++ < 60) {
      var before = num(E.turn);
      AUTO++;
      try { E.advance(); } catch (e2) { }
      AUTO--;
      if (num(E.turn) === before) break;
      if (E.state && E.state !== 'run') break;
      try { sc = S2.pick(E); } catch (e3) { sc = null; }
    }
    if (sc) { present(sc, { auto: true }); return; }
    if (isEnd(E) || (E.state && E.state !== 'run')) finishNow(E);
  }

  /* ── 选择 ── */
  function choose(i) {
    var E = eng(), sc = cur;
    if (!E || !sc) return;
    if (T.mode !== 'done') { textClick(); return; }
    var c = (sc.choices || [])[i];
    if (!c) return;
    if (needAsk(c)) { openAsk(sc, i, c); return; }
    run(sc, i);
  }

  function opsOf(c) {
    var ops = c && (c.do || c.ops);
    if (!ops) return [];
    return Array.isArray(ops) ? ops : [ops];
  }

  function needAsk(c) {
    var ops = opsOf(c);
    for (var i = 0; i < ops.length; i++) {
      var o = ops[i];
      if (!o) continue;
      if (o.op === 'intel' || o.op === 'tipoff' || o.op === 'borrow') return true;
    }
    return false;
  }

  function run(sc, i) {
    var E = eng();
    if (!E || !sc) return;
    var prevAct = num(E.s2 && E.s2.act) || 1;
    var r;
    try { r = S2.apply(E, sc, i) || {}; }
    catch (err) { r = { ok: false, notes: [String((err && err.message) || err || '执行出错')] }; }
    var newAct = num(E.s2 && E.s2.act) || prevAct;
    try { window.__renderAll && window.__renderAll(); } catch (e) { }
    try { window.__autosave && window.__autosave(true); } catch (e) { }

    if (r.ok === false || num(r.failed) > 0) { fail(sc, i, r, prevAct, newAct); return; }
    try { if (window.__toast) window.__toast(r.reply || '已记录', 'ok'); } catch (e) { }
    hide();
    afterRun(sc, prevAct, newAct);
  }

  /* 失败：红色 toast + 选项下方常驻小红字，扫一眼再走 */
  function whyOf(r, sc, i) {
    if (r && r.why) return r.why;
    var E = eng();
    var c = (sc.choices || [])[i] || {};
    var notes = (r && r.notes) || [];
    for (var j = 0; j < notes.length; j++) {
      var n0 = String(notes[j] || '');
      if (/保证金/.test(n0)) return '保证金不足';
      if (/现金不足/.test(n0)) return '现金不足';
      if (/未就绪/.test(n0)) return n0.slice(0, 14);
    }
    var ops = opsOf(c);
    for (var k = 0; k < ops.length; k++) {
      var o = ops[k] || {};
      if (o.op === 'cash' && num(o.amt) < 0 && num(E.cash) < -num(o.amt)) return '现金不足';
      if (o.op === 'borrow' && num(o.amt) > 0 && !E.s2) return '负债账未开';
    }
    for (var j = notes.length - 1; j >= 0; j--) {
      var n = String(notes[j] || '');
      if (/不足|失败|未就绪|超限|不允许|不够|没有/.test(n)) return n.slice(0, 22);
    }
    if (notes.length) return String(notes[notes.length - 1]).slice(0, 22);
    return (r && r.msg) || '条件不够';
  }

  function fail(sc, i, r, prevAct, newAct) {
    var why = whyOf(r, sc, i);
    redToast('没办成 · ' + why);
    markFail(i, '没办成 · ' + why);
    stopTimer();
    setTyping(false);
    setWait(false);
    T.mode = 'done';
    enableChoices(false);
    if (host) host.setAttribute('data-fail', '1');
    var sk = document.getElementById('s2skip');
    if (sk) sk.textContent = '继续 →';
    pendingMeta = { sc: sc, prevAct: prevAct, newAct: newAct };
  }

  var pendingMeta = null;

  function resumeRun() {
    if (pending) { clearTimeout(pending); pending = 0; }
    var meta = pendingMeta;
    pendingMeta = null;
    if (!host || host.getAttribute('data-fail') !== '1') return;
    host.removeAttribute('data-fail');
    hide();
    if (meta) {
      var E = eng();
      var G = goals();
      var nx = null;
      if (E && G) { try { nx = G.next(E); } catch (e) { nx = null; } }
      if (nx) { present(nx, { manual: true }); return; }
      afterRun(meta.sc, meta.prevAct, meta.newAct);
    }
  }

  function redToast(msg) {
    var old = document.getElementById('s2toast');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var d = document.createElement('div');
    d.id = 's2toast';
    d.className = 's2toast';
    d.textContent = msg;
    document.body.appendChild(d);
    setTimeout(function () { d.className = 's2toast s2toast--fade'; }, FAIL_MS - 500);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, FAIL_MS);
  }

  function markFail(i, why) {
    var box = document.getElementById('s2choices');
    if (!box) return;
    var b = box.querySelector('[data-s2c="' + i + '"]');
    if (!b) return;
    b.className += ' s2c--fail';
    var s = document.createElement('span');
    s.className = 's2cwhy';
    s.textContent = why;
    b.appendChild(s);
  }

  /* ── 确认弹窗（intel / tipoff / borrow） ── */
  function openAsk(sc, i, c) {
    var E = eng();
    if (!E) return;
    var b = briefOf(c, E);
    var d = document.createElement('div');
    d.className = 's2ask';
    d.id = 's2ask';
    d.innerHTML =
      '<div class="s2ask__card" role="dialog" aria-modal="true" aria-label="确认动作">' +
      '  <div class="s2ask__k">动手之前</div>' +
      '  <h3 class="s2ask__t">' + esc(b.title) + '</h3>' +
      '  <div class="s2ask__l">' + b.lines.map(function (x, k) {
        return '<div class="s2ask__r"><em>' + ['要花', '会留下', '能不能挽回'][k] + '</em><span>' + esc(x) + '</span></div>';
      }).join('') + '</div>' +
      '  <div class="s2ask__b">' +
      '    <button class="s2ask__no" data-s2no="1" type="button">再想想</button>' +
      '    <button class="s2ask__yes" data-s2yes="1" type="button">确认</button>' +
      '  </div>' +
      '</div>';
    host.appendChild(d);
    host.setAttribute('data-confirm', '1');
    askState = { sc: sc, i: i, c: c };
    var yes = d.querySelector('[data-s2yes]');
    if (yes && yes.focus) { try { yes.focus(); } catch (e) { } }
  }

  var askState = null;

  function closeAsk(ok) {
    var d = document.getElementById('s2ask');
    if (d && d.parentNode) d.parentNode.removeChild(d);
    if (host) host.removeAttribute('data-confirm');
    var st = askState;
    askState = null;
    if (!ok) {
      resetChoicesState();
      return;
    }
    if (st) run(st.sc, st.i);
  }

  function resetChoicesState() {
    var box = document.getElementById('s2choices');
    if (!box) return;
    box.className = 's2choices';
    enableChoices(T.mode === 'done');
  }

  function briefOf(c, E) {
    var s = E.s2 || {};
    var ops = opsOf(c);
    var cash = 0, borrow = 0, intel = null, tip = null;
    ops.forEach(function (o) {
      if (!o) return;
      if (o.op === 'cash') cash += num(o.amt);
      else if (o.op === 'borrow') borrow += num(o.amt);
      else if (o.op === 'intel') intel = o.kind || 'data';
      else if (o.op === 'tipoff') tip = o.target || 'inside';
    });

    var fx = c.fx || {};
    var dl = fx.delta || fx;
    var risk = num(dl.risk), rep = num(dl.rep), trust = num(dl.trust), clue = num(dl.clue);
    var title = String(c.t || '这一步').replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').trim();

    /* 1 要花多少钱 */
    var l1;
    if (borrow > 0) {
      var rate = num(s.rate) || 0.008;
      var after = num(s.debt) + borrow;
      l1 = '借 ' + money(borrow) + '，负债 ' + money(num(s.debt)) + ' → ' + money(after) +
        '；每回合利息约 ' + money(Math.round(after * rate));
    } else if (cash < 0) {
      l1 = '花 ' + money(-cash) + '，付完账上剩 ' + money(num(E.cash) + cash);
      if (num(E.cash) + cash < 0) l1 += '（不够，可能办不成）';
    } else {
      l1 = '不花现钱，只押上后面的账';
    }

    /* 2 会留下什么 */
    var marks = [];
    if (fx.flag) marks.push('旗标 ' + fx.flag);
    if (risk) marks.push('风险 ' + (risk > 0 ? '+' : '') + risk);
    if (rep) marks.push('声望 ' + (rep > 0 ? '+' : '') + rep);
    if (trust) marks.push('信任 ' + (trust > 0 ? '+' : '') + trust);
    if (clue) marks.push('线索 ' + (clue > 0 ? '+' : '') + clue);
    var l2 = marks.length ? marks.join('，') : '不留记录';
    if (intel) l2 += '；货架上多一条「' + intel + '」';
    if (tip) l2 += '；把柄 +1（' + tip + '）';

    /* 3 之后能不能挽回 */
    var l3;
    if (tip) l3 = '把柄在别人手里，撤不回来';
    else if (borrow > 0) l3 = '可以提前还，但利息按天照算';
    else if (intel) l3 = '情报进了档案，钱退不回';
    else if (fx.flag) l3 = '旗标写进账本，本局不可撤销';
    else if (risk > 0) l3 = '风险抬上去，只能靠后面收手压回';
    else l3 = '可以退，选错不额外扣钱';

    return { title: title || '这一步', lines: [l1, l2, l3] };
  }

  /* ── 幕间过场 ── */
  function playInter(act, cb) {
    build();
    if (!host) { if (cb) cb(); return; }
    var lines = INTER[act] || [];
    if (!lines.length) { if (cb) cb(); return; }
    resetOverlays();
    clearFinaleBg();
    host.className = 's2host';
    host.setAttribute('data-inter', '1');
    var card = document.createElement('div');
    card.className = 's2inter';
    card.id = 's2inter';
    card.innerHTML = '<div class="s2inter__in">' +
      lines.map(function (l, i) {
        return '<p class="s2inter__l" style="animation-delay:' + (i * 0.6) + 's">' + esc(l) + '</p>';
      }).join('') +
      '<div class="s2inter__f">' + esc(actLabel(act)) + '</div>' +
      '<div class="s2inter__k">点任意处继续</div>' +
      '</div>';
    /* 幕间背景：该幕 open CG 虚化压暗；图没来就是原来的纯黑卡，不留白 */
    var bgFile = artFile('act' + (num(act) || 1) + '-open');
    if (bgFile) {
      var bg = document.createElement('div');
      bg.className = 's2inter__bg';
      bg.setAttribute('aria-hidden', 'true');
      bg.style.backgroundImage = 'url("' + bgFile + '")';
      card.insertBefore(bg, card.firstChild);
      if (REDUCE) card.className += ' s2inter--calm';
      try { var im = new Image(); im.src = bgFile; } catch (e) { }
    }
    host.appendChild(card);
    interDone = cb || null;
    interTimer = setTimeout(endInter, INTER_MS);
  }

  function endInter() {
    if (!host || host.getAttribute('data-inter') !== '1') return;
    host.removeAttribute('data-inter');
    if (interTimer) { clearTimeout(interTimer); interTimer = 0; }
    var card = document.getElementById('s2inter');
    if (card && card.parentNode) card.parentNode.removeChild(card);
    var cb = interDone;
    interDone = null;
    if (cb) cb();
  }

  /* ── 收尾与推进 ── */
  function isEnd(E) {
    var st = E && E.s2;
    if (!st || st.ended) return false;
    if (num(E.turn) >= 90) return true;
    var sc = (window.BAKER_STORY2 && window.BAKER_STORY2.scenes) || [];
    if (!sc.length) return false;
    for (var i = 0; i < sc.length; i++) if (!st.seen[sc[i].id]) return false;
    return true;
  }

  /* v19.18：next() 无参、一次只走一步。真正的「下一步」由目标门控决定：
   * - 本幕目标未完成 → 不推进，只同步入口/面板；
   * - 门控放行 → 只取当前该演的那一场，绝不静默连推空回合。 */
  function next() {
    var E = eng();
    if (!E || !E.s2 || E.s2.ended) return;
    tick();
  }

  function tick() {
    var E = eng();
    if (!E || !E.s2 || E.s2.ended) return;
    if (STEPPING) return;
    build();
    var G = goals();
    if (G) {
      if (!canGo(E)) {
        syncEntry();
        if (PANEL && !PANEL.classList.contains('hide')) renderPanel();
        return;
      }
      var gsc = null;
      try { gsc = G.next(E); } catch (e) { gsc = null; }
      if (gsc) { present(gsc, { auto: true }); return; }
      if (isEnd(E)) { finishNow(E); return; }
      syncEntry();
      return;
    }

    /* 旧引擎降级（没有 S2Goals）：保留原来的自动跑，最多 60 回合；
     * 新引擎不会走这里，保留只为 v19.17 旧存档不白屏。 */
    var sc = null;
    try { sc = S2.pick(E); } catch (e) { sc = null; }
    var startTurn = num(E.turn);
    var hop = 0;
    while (!sc && !isEnd(E) && hop++ < 60) {
      var before = num(E.turn);
      if (typeof E.advance === 'function') {
        AUTO++;
        try { E.advance(); } catch (e2) { }
        AUTO--;
      } else {
        E.turn = before + 1;
      }
      if (num(E.turn) === before) break;
      if (E.state && E.state !== 'run') break;
      try { sc = S2.pick(E); } catch (e3) { sc = null; }
    }
    if (num(E.turn) !== startTurn) {
      try { window.__autosave && window.__autosave(true); } catch (e) { }
    }
    if (sc) {
      var act = num(sc.act) || 1;
      if (act > shownAct) {
        playInter(act, function () { shownAct = act; show(sc); });
      } else {
        show(sc);
      }
      return;
    }
    if (isEnd(E) || (E.state && E.state !== 'run')) {
      var id = S2.finish(E);
      try { window.__autosave && window.__autosave(true); } catch (e) { }
      pending = setTimeout(function () { finale(id); }, 380);
    }
  }

  /* ── 结局账单 ── */
  function equityOf(E) {
    var eq = num(E.cash);
    try { if (typeof E.positionValue === 'function') eq += num(E.positionValue()); } catch (e) { }
    return Math.round(eq);
  }

  function annalsRow(E) {
    var best = null, worst = null;
    try {
      var raw = null;
      try { raw = localStorage.getItem('baker.annals'); } catch (e) { }
      if (!raw) { try { raw = localStorage.getItem('baker.annals.v1'); } catch (e) { } }
      if (!raw) return '';
      var ob = JSON.parse(raw);
      var arr = Array.isArray(ob) ? ob : (ob && (ob.records || ob.list || ob.items)) || [];
      if (!Array.isArray(arr)) return '';
      arr.forEach(function (r) {
        if (!r) return;
        var v = typeof r.equity === 'number' ? r.equity : (typeof r.eq === 'number' ? r.eq : null);
        if (v === null) return;
        if (!best || v > best.v) best = { v: v, t: r.turn };
        if (!worst || v < worst.v) worst = { v: v, t: r.turn };
      });
    } catch (e) { return ''; }
    if (!best) return '';
    function cell(k, o) {
      if (!o) return '';
      return '<span class="s2annals__c"><em>' + k + '</em><b>' + money(o.v) + '</b>' +
        (typeof o.t === 'number' ? '<i>D' + pad2(o.t) + '</i>' : '') + '</span>';
    }
    return '<div class="s2annals" id="s2annals">' +
      cell('历史最佳', best) + cell('历史最差', worst) +
      '<span class="s2annals__c s2annals__c--now"><em>本局</em><b>' + money(equityOf(E)) + '</b></span>' +
      '</div>';
  }

  function finale(id) {
    var E = eng();
    if (!E) return;
    var D = window.BAKER_STORY2 || {};
    var en = (D.endings || []).filter(function (x) { return x.id === id; })[0] || {};
    build();
    clearTimers();
    resetOverlays();
    /* v19.14 遗留：失败红条可能在 2.4s 内被结局追上来；进结局先把 toast 与幕间残留清干净 */
    var oldToast = document.getElementById('s2toast');
    if (oldToast && oldToast.parentNode) oldToast.parentNode.removeChild(oldToast);
    if (interTimer) { clearTimeout(interTimer); interTimer = 0; }
    interDone = null;
    cur = null;
    var hostEl = host;
    hostEl.className = 's2host';
    hostEl.removeAttribute('data-mode');
    hostEl.removeAttribute('data-picker');
    hostEl.removeAttribute('data-fail');
    hostEl.setAttribute('data-final', '1');
    hideArt();
    /* 结局背景：该幕 close CG 压暗 70%，铺在舞台外圈；不影响正文可读性 */
    setFinaleBg(num(E.s2 && E.s2.act) || shownAct || 1);
    T.mode = 'done';

    var actEl = document.getElementById('s2act');
    if (actEl) actEl.textContent = '结局';
    var nEl = document.getElementById('s2actn');
    if (nEl) nEl.textContent = '';
    var ch = document.getElementById('s2ch');
    if (ch) ch.textContent = en.tag || '收束';
    var prog = document.getElementById('s2prog');
    if (prog) prog.textContent = '';
    var tEl = document.getElementById('s2title');
    if (tEl) tEl.textContent = id + ' · ' + (en.name || '结束');

    var body = document.getElementById('s2body');
    if (body) {
      body.className = 's2body';
      body.innerHTML = (en.text || ['故事在这里停下。']).map(function (p) {
        return '<p>' + esc(fmt(p, E)) + '</p>';
      }).join('');
    }

    var fxHtml = '';
    try {
      var bill = S2.bill(E) || [];
      fxHtml = '<table class="s2bill">' + bill.map(function (r) {
        return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>';
      }).join('') + '</table>';
    } catch (e) { }
    fxHtml += annalsRow(E);
    var fxEl = document.getElementById('s2fx');
    if (fxEl) fxEl.innerHTML = fxHtml;

    var box = document.getElementById('s2choices');
    if (box) {
      box.className = 's2choices';
      box.innerHTML = '<button class="s2c" data-s2c="-1" type="button">' +
        '<span class="s2ct">合上账本</span><span class="s2hint">存档并回到自由模式</span></button>';
      enableChoices(true);
    }

    var meta = document.getElementById('s2meta');
    if (meta) meta.textContent = '共 ' + ((E.s2.history || []).length) + ' 次抉择';
    var sk = document.getElementById('s2skip');
    if (sk) sk.textContent = '关闭';
  }

  /* ── 开局选择 ── */
  function startPicker() {
    var D = window.BAKER_STORY2 || {};
    build();
    clearTimers();
    resetOverlays();
    clearFinaleBg();
    var hostEl = host;
    hostEl.className = 's2host';
    hostEl.removeAttribute('data-final');
    hostEl.removeAttribute('data-mode');
    hostEl.setAttribute('data-picker', '1');
    hideArt();
    T.mode = 'done';

    var actEl = document.getElementById('s2act');
    if (actEl) actEl.textContent = '剧情模式 2.0';
    var nEl = document.getElementById('s2actn');
    if (nEl) nEl.textContent = '';
    var ch = document.getElementById('s2ch');
    if (ch) ch.textContent = '选择开局';
    var prog = document.getElementById('s2prog');
    if (prog) prog.textContent = '';
    var tEl = document.getElementById('s2title');
    if (tEl) tEl.textContent = (D.title || '龙门残卷') + ' · ' + (D.sub || '');

    var body = document.getElementById('s2body');
    if (body) {
      body.className = 's2body';
      body.innerHTML = '<p>三张开局，三条不同的账本。选择会一直影响到第五幕的结局。</p>';
    }
    var fxEl = document.getElementById('s2fx');
    if (fxEl) fxEl.innerHTML = '';

    var box = document.getElementById('s2choices');
    if (box) {
      box.className = 's2choices';
      box.innerHTML = (D.starts || []).map(function (s, i) {
        return '<button class="s2c s2start" data-s2c="' + i + '" type="button">' +
          '<span class="s2ct">' + esc(s.name) + ' <em>' + esc(s.tag || '') + '</em></span>' +
          '<span class="s2hint">' + esc(s.blurb || '') + '</span>' +
          '<span class="s2sub">起始 ' + money(s.cash) + (s.debt ? ' · 负债 ' + money(s.debt) : '') + '</span>' +
          '</button>';
      }).join('');
      enableChoices(true);
    }
    var meta = document.getElementById('s2meta');
    if (meta) meta.textContent = '独立存档 · 不影响自由/无限模式';
    var sk = document.getElementById('s2skip');
    if (sk) sk.textContent = '收起';
  }

  function pickStart(i) {
    var D = window.BAKER_STORY2 || {};
    var st = (D.starts || [])[i];
    if (st) begin(st.id);
  }

  function begin(startId) {
    var E = eng();
    if (!E) return;
    clearTimers();
    resetOverlays();
    clearFinaleBg();
    E.s2 = null;
    S2.ensure(E, startId);
    build();
    host.removeAttribute('data-picker');
    hide();
    try { window.__renderAll && window.__renderAll(); } catch (e) { }
    pending = setTimeout(function () {
      playInter(1, function () { shownAct = 1; pending = setTimeout(openOpening, 220); });
    }, 320);
  }

  /* 面板事实投递：只在玩家真的点到已解锁板块时计数，不替引擎改目标 */
  function unlockedHas(E, tab) {
    var G = goals();
    if (!G || !G.unlocked) return true;
    var u = null;
    try { u = G.unlocked(E); } catch (e) { return true; }
    if (!u) return false;
    if (Object.prototype.toString.call(u) === '[object Array]') return u.indexOf(tab) >= 0;
    if (u.tabs) return u.tabs.indexOf(tab) >= 0;
    return !!u[tab];
  }

  function bindFacts() {
    if (bindFacts.done) return;
    bindFacts.done = true;
    document.addEventListener('click', function (ev) {
      var E = eng();
      if (!E || !E.s2) return;
      var t = ev.target;
      if (!t || !t.closest) return;
      try {
        if (t.closest('[data-act="save"]')) markFact('save', 1);
        var news = t.closest('#pane-news .news');
        if (news) {
          var key = news.getAttribute('data-id') || news.id ||
            String(news.textContent || '').replace(/\s+/g, '').slice(0, 16);
          markFact('news', key);
        }
        var tb = t.closest('[data-tab]');
        if (tb) {
          var tab = tb.getAttribute('data-tab');
          if (tab && unlockedHas(E, tab)) markFact('panel', tab);
        }
      } catch (e) { }
    }, true);
  }

  function restoreOpen(E) {
    E = E || eng();
    var st = E && E.s2;
    if (!st) return false;
    var ui = st.ui || {};
    if (!ui.open || !ui.id) return false;
    var sc = findScene(ui.id);
    if (!sc) return false;
    shownAct = num(sc.act) || 1;
    present(sc, { manual: true });
    return true;
  }

  /* ── 接管 ── */
  function hook() {
    var E = eng();
    if (!E || !window.BakerEngine) { setTimeout(hook, 300); return; }
    var P = window.BakerEngine.prototype;

    if (!P.__s2ser) {
      P.__s2ser = true;
      var _ser = P.serialize;
      P.serialize = function () {
        var raw = _ser.call(this);
        /* engine.js 的 serialize() 返回 JSON 字符串：直接在返回值上挂 s.s2 是无效的，
         * 剧情状态因此从来没进过存档。这里解成对象塞进 s2 再序列化，
         * Engine.fromJSON 会把除 __v 外的键原样带回，读档即可续上。 */
        try {
          var o = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
          o.s2 = this.s2 || null;
          return JSON.stringify(o);
        } catch (e) { return raw; }
      };
      var _adv = P.advance;
      P.advance = function () {
        var r = _adv.apply(this, arguments);
        var self = this;
        if (self === eng() && self.s2) {
          try { S2.tick(self); } catch (e) { }
          /* v19.18：主界面推进回合只更新入口状态，不再自动弹舞台。
           * 下一步什么时候演，由玩家的「继续剧情」与目标门控决定。 */
          syncEntry();
        }
        return r;
      };
    }

    ensureEntry();
    buildPanel();
    bindFacts();
    initTips();
    var G0 = goals();
    if (G0 && G0.onDone) { try { G0.onDone(onGoalDone); } catch (e0) { } }

    var want = QS.get('start');
    var E2 = eng();
    /* ?load=auto：v18n.js 只在 story=1 时接这个参数，2.0 自己读（save.js 的 baker.story2） */
    if (QS.get('load') === 'auto' && !E2.s2 && window.__loadSlot) {
      try { window.__loadSlot('auto'); } catch (e) { }
      E2 = eng();
    }
    if (!E2.s2) {
      if (want) begin(want);
      else startPicker();
      syncEntry();
      return;
    }
    shownAct = num(E2.s2.act) || 1;
    if (QS.get('panel') === '1') { openPanel(); return; }
    if (FORCE_INTER && !REDUCE) {
      var a0 = num(E2.s2.act) || 1;
      pending = setTimeout(function () {
        playInter(a0, function () {
          shownAct = a0;
          if (!restoreOpen(eng())) syncEntry();
        });
      }, 500);
      return;
    }
    /* 刷新/读档：剧情舞台按上次关掉的节点恢复；否则只亮入口，不自动弹 */
    if (!restoreOpen(E2)) syncEntry();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();

  window.__story2 = {
    tick: tick, show: show, begin: begin, finale: finale, S2: S2,
    opens: OPENS, syncEntry: syncEntry, collapse: collapse, openPanel: openPanel,
    continueStory: continueStory, goals: goals, present: present,
    tipOpen: function () { return TIP ? TIP.panel : null; },
    closeTip: closeTip
  };
})();
