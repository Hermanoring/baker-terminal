/* ═══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v14「稳定与可玩性」
   1) 数值平衡第二轮：设施造价/维护、累进税率、核实成本斜率
   2) 回合推进加锁 + 幂等校验 + 结算摘要卡片
   3) 新手任务链（5 步）
   4) 全局快捷键 + 上一笔/下一笔快速操作
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var W = root, D = W.BAKER_DATA;
  var BE = W.BakerEngine;
  if (!BE || !BE.prototype) return;
  var P = BE.prototype;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };

  /* ─────────── 1. 平衡第二轮 ─────────── */

  var BAL = {
    opsCost: 1.18,        // 设施造价 +18%
    opsUpkeep: 1.08,      // 维护 +8%
    taxBands: [[20000, 0.05], [80000, 0.09], [Infinity, 0.13]],
    // 吞吐：成品线原来产能太低，固定成本摊不薄，这里按日产量上调
    capBoost: { plant: 150, chem: 130, machine: 140 },
    // 原料长协折扣（低于现价买入，等价于年度供货协议）
    inDiscount: { refine: 0.72, plant: 0.72, chem: 0.74, machine: 0.72 },
    // 出厂结算系数（含长协溢价与品牌溢价；不是自由市场现价）
    va: { mine: 1.00, refine: 1.45, plant: 1.87, chem: 1.45, machine: 1.55 },
    coinScale: 4.5,       // 数据中心产币系数
    ops: {}
  };
  // 供 engine11 的 opsAdvance 读取
  root.BAKER_BAL14 = {
    inDiscount: BAL.inDiscount, va: BAL.va, coinScale: BAL.coinScale
  };

  function roundK(v) { return Math.round(v / 1000) * 1000; }

  function applyBalance() {
    var V8 = W.BAKER_V8;
    if (V8 && V8.OPS_TYPES) {
      V8.OPS_TYPES.forEach(function (t) {
        if (t._v14) return;
        t._v14 = 1;
        var c0 = t.cost, u0 = t.upkeep, cap0 = t.cap;
        t.cost = roundK(t.cost * BAL.opsCost);
        t.upkeep = Math.round(t.upkeep * BAL.opsUpkeep);
        if (BAL.capBoost[t.type]) t.cap = BAL.capBoost[t.type];
        BAL.ops[t.type] = { from: c0, to: t.cost, upkeepFrom: u0, upkeepTo: t.upkeep, capFrom: cap0, capTo: t.cap };
      });
    }
    var UP = W.BAKER_DATA11 && W.BAKER_DATA11.OPS11_UP;
    if (UP) {
      ['auto', 'qual', 'storage'].forEach(function (k) {
        if (!UP[k] || !UP[k].cost || UP[k]._v14) return;
        UP[k]._v14 = 1;
        UP[k].cost = UP[k].cost.map(function (c) { return c ? roundK(c * BAL.opsCost) : 0; });
      });
    }
  }
  applyBalance();

  /* 累进税率：把「固定 8%」换成三档边际税率 */
  P.taxOn = function (pnl) {
    var p = Math.max(0, pnl || 0), tax = 0, last = 0;
    BAL.taxBands.forEach(function (b) {
      if (p <= last) return;
      var seg = Math.min(p, b[0]) - last;
      tax += seg * b[1];
      last = b[0];
    });
    return tax;
  };
  P.taxRateOf = function (pnl) {
    var p = Math.max(1, pnl || 0);
    return this.taxOn(p) / p;
  };

  /* ─────────── 2. 推进加锁 / 幂等 / 摘要 ─────────── */

  function snap(E) {
    var conf = 0, bust = 0;
    (E.news || []).forEach(function (n) {
      if (n.status === '已落地') conf++;
      else if (n.status === '已证伪') bust++;
    });
    var lots = 0;
    (E.positions || []).forEach(function (p) { lots += p.lots || 0; });
    return {
      turn: E.turn, cash: E.cash, eq: E.equity(),
      conf: conf, bust: bust, news: (E.news || []).length,
      lots: lots, logs: (E.logs || []).length
    };
  }

  var baseAdvance = P.advance;
  P.advance = function (token) {
    var now = Date.now();

    // 重入锁
    if (this._advBusy) return { ok: false, dup: true, msg: '结算进行中' };
    // 幂等：同一 token 在 2 秒内重复调用直接返回上次结果
    if (token && this._lastToken === token && now - (this._lastAt || 0) < 2000) {
      var lr = this._lastResult || { ok: true, done: false };
      return { ok: lr.ok !== false, done: !!lr.done, dup: true, msg: '重复调用已被幂等拦截' };
    }

    var before = snap(this);
    this._advBusy = true;
    var res;
    try {
      res = baseAdvance.call(this);
    } finally {
      this._advBusy = false;
    }
    var after = snap(this);

    // 幂等校验：一次调用只能前进一回合
    var bad = [];
    if (!res || res.done !== true) {
      if (after.turn !== before.turn + 1) bad.push('回合未前进或前进了多步（' + before.turn + '→' + after.turn + '）');
    }
    if (!isFinite(after.eq)) bad.push('净值为非有限数');
    if (after.cash < -1) bad.push('现金为负：' + Math.round(after.cash));
    if (bad.length) {
      this.integrity = this.integrity || [];
      this.integrity.push({ turn: after.turn, at: now, issues: bad });
      this.lastAdvanceError = bad.join('；');
      if (W.console) console.warn('[v14 幂等校验] D' + after.turn + '：' + bad.join('；'));
    }

    var sum = {
      turn: after.turn, done: !!(res && res.done),
      eq: after.eq, eqDelta: after.eq - before.eq,
      eqPct: before.eq ? (after.eq / before.eq - 1) * 100 : 0,
      cashDelta: after.cash - before.cash,
      conf: after.conf - before.conf, bust: after.bust - before.bust,
      newNews: after.news - before.news,
      lotsDelta: after.lots - before.lots,
      logs: after.logs - before.logs,
      warn: bad.length ? bad.join('；') : ''
    };
    this.lastSummary = sum;
    this.summaries = this.summaries || [];
    this.summaries.push(sum);
    if (this.summaries.length > 30) this.summaries.shift();

    this._lastToken = token;
    this._lastAt = now;
    this._lastResult = res;

    if (W.__v14onAdvance) W.__v14onAdvance(sum);
    return res;
  };

  /* 存档补丁：把 onboarding / integrity 一起存 */
  var baseSer = P.serialize;
  P.serialize = function () {
    var raw = baseSer.call(this);
    try {
      var o = JSON.parse(raw);
      o.onboard = this.onboard;
      o.integrity = this.integrity;
      return JSON.stringify(o);
    } catch (e) { return raw; }
  };
  var baseFrom = BE.fromJSON;
  BE.fromJSON = function (raw) {
    var e = baseFrom.call(BE, raw);
    try {
      var d = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (d && d.onboard) e.onboard = d.onboard;
      if (d && d.integrity) e.integrity = d.integrity;
    } catch (x) { }
    return e;
  };

  /* ─────────── 3. 新手任务链 ─────────── */

  var STEPS = [
    { k: 'read', t: '看一条情报', d: '情报流里点任意一条的「看图」或「入档」' },
    { k: 'verify', t: '核实一条情报', d: '点「核实」，只给概率，不给答案' },
    { k: 'open', t: '开一单', d: '交易台选合约、填手数，做多或做空' },
    { k: 'close', t: '平掉一单', d: '持仓表里点「平仓」，落袋才算数' },
    { k: 'ledger', t: '看一眼账本', d: '右栏「账本」（简易模式为「日志」）' }
  ];
  var OB_KEY = 'baker.onboard.hidden';

  P.v14init = function () {
    if (this._v14) return;
    this._v14 = 1;
    this.onboard = this.onboard || { done: {} };
  };

  function obDone(E, k) { return !!(E.onboard && E.onboard.done && E.onboard.done[k]); }
  function obMark(k, E) {
    E = E || W.__baker; if (!E) return;
    E.v14init();
    if (obDone(E, k)) return;
    E.onboard.done[k] = E.turn || 1;
    renderTasks();
    if (W.__v14toast) {
      var left = STEPS.filter(function (s) { return !obDone(E, s.k); }).length;
      W.__v14toast(left ? '任务完成：' + stepName(k) + '（还剩 ' + left + ' 步）' : '新手任务全部完成 ✓', 'ok');
    }
  }
  function stepName(k) {
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i].k === k) return STEPS[i].t;
    return k;
  }

  // 引擎侧钩子
  ['verify', 'trade', 'tradeStock', 'tradeSpread', 'closePos'].forEach(function (fn) {
    var base = P[fn];
    if (typeof base !== 'function') return;
    P[fn] = function () {
      var r = base.apply(this, arguments);
      var ok = !!(r && r.ok !== false);
      if (!ok) return r;
      if (fn === 'verify') obMark('verify', this);
      else if (fn === 'closePos') obMark('close', this);
      else obMark('open', this);
      return r;
    };
  });

  /* ─────────── 4. 界面：任务卡 / 摘要卡 / 帮助 ─────────── */

  function el(tag, cls, html) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }

  function mountUI() {
    if ($('#v14-task')) return;
    var card = el('div', 'v14-task', '');
    card.id = 'v14-task';
    document.body.appendChild(card);

    var sum = el('div', 'v14-sum hide', '');
    sum.id = 'v14-sum';
    document.body.appendChild(sum);

    var help = el('div', 'v14-modal hide', '');
    help.id = 'v14-help';
    help.innerHTML = '<div class="v14-box">'
      + '<div class="v14-bh"><b>快捷键</b><span class="v14-x" data-v14="close-help">✕</span></div>'
      + '<div class="v14-keys">'
      + '<div><kbd>N</kbd> / <kbd>Enter</kbd><span>推进回合</span></div>'
      + '<div><kbd>B</kbd> / <kbd>S</kbd><span>按交易台参数买入 / 卖出</span></div>'
      + '<div><kbd>V</kbd><span>核实当前选中的情报</span></div>'
      + '<div><kbd>[</kbd> / <kbd>]</kbd><span>上一条 / 下一条情报（持仓页则切持仓）</span></div>'
      + '<div><kbd>X</kbd><span>平掉选中的持仓</span></div>'
      + '<div><kbd>1</kbd>–<kbd>6</kbd><span>切左栏页签</span></div>'
      + '<div><kbd>Shift</kbd>+<kbd>1</kbd>–<kbd>6</kbd><span>切右栏页签</span></div>'
      + '<div><kbd>?</kbd><span>打开/关闭本帮助</span></div>'
      + '<div><kbd>Esc</kbd><span>关闭弹层</span></div>'
      + '</div>'
      + '<div class="v14-foot">输入框内不拦截按键；弹窗打开时只有 Esc 生效。</div>'
      + '</div>';
    document.body.appendChild(help);

    renderTasks();
    renderSummary(null);
  }

  function renderTasks() {
    if (typeof document === 'undefined') return;
    var E = W.__baker, card = $('#v14-task');
    if (!E || !card) return;
    if (localStorage.getItem(OB_KEY) === '1') { card.classList.add('hide'); return; }
    E.v14init();
    var doneN = STEPS.filter(function (s) { return obDone(E, s.k); }).length;
    if (doneN >= STEPS.length) {
      card.innerHTML = '<div class="v14-th"><b>新手任务</b><span class="v14-ok">全部完成 ✓</span>'
        + '<span class="v14-x" data-v14="hide-task">✕</span></div>'
        + '<div class="v14-tip">已跑通「看情报 → 核实 → 开平仓 → 看账本」。关掉这条提示不会影响游戏。</div>';
      card.classList.remove('hide');
      return;
    }
    var cur = STEPS.filter(function (s) { return !obDone(E, s.k); })[0];
    var list = STEPS.map(function (s, i) {
      var done = obDone(E, s.k);
      var on = cur && cur.k === s.k;
      return '<div class="v14-step' + (done ? ' done' : '') + (on ? ' on' : '') + '">'
        + '<i>' + (done ? '✓' : (i + 1)) + '</i>'
        + '<b>' + s.t + '</b>'
        + '<span>' + (done ? '已完成' : (on ? s.d : '')) + '</span></div>';
    }).join('');
    card.innerHTML = '<div class="v14-th"><b>新手任务</b><span class="v14-cnt">' + doneN + ' / ' + STEPS.length + '</span>'
      + '<span class="v14-x" data-v14="hide-task">✕</span></div>'
      + '<div class="v14-list">' + list + '</div>';
    card.classList.remove('hide');
  }

  function fmtMoney(v) { return (v >= 0 ? '+' : '−') + '¥' + Math.abs(Math.round(v)).toLocaleString(); }

  function renderSummary(s) {
    if (typeof document === 'undefined') return;
    var box = $('#v14-sum');
    if (!box) return;
    if (!s) { box.classList.add('hide'); return; }
    var bits = [];
    if (s.conf) bits.push('证实 ' + s.conf);
    if (s.bust) bits.push('证伪 ' + s.bust);
    if (s.newNews) bits.push('新情报 ' + s.newNews);
    if (s.lotsDelta) bits.push('持仓 ' + (s.lotsDelta > 0 ? '+' : '') + s.lotsDelta + ' 手');
    box.innerHTML = '<div class="v14-sh"><b>D' + String(s.turn).padStart(2, '0') + '</b> 结算'
      + (s.done ? ' · 本局结束' : '')
      + '<span class="v14-sd ' + (s.eqDelta >= 0 ? 'up' : 'down') + '">' + fmtMoney(s.eqDelta)
      + ' <em>' + (s.eqPct >= 0 ? '+' : '') + s.eqPct.toFixed(2) + '%</em></span></div>'
      + (bits.length ? '<div class="v14-sb">' + bits.join(' · ') + '</div>' : '')
      + (s.warn ? '<div class="v14-sw">校验：' + s.warn + '</div>' : '');
    box.classList.remove('hide');
    box.classList.remove('out');
    clearTimeout(renderSummary._t1);
    clearTimeout(renderSummary._t2);
    // 不自动消失：下一次推进时才被覆盖，避免玩家没看清就没了
    if (!box.dataset.bound) {
      box.dataset.bound = '1';
      box.addEventListener('click', function () { box.classList.add('hide'); });
      box.title = '点一下收起';
    }
  }
  W.__v14onAdvance = renderSummary;

  /* ─────────── 5. 选择与快捷键 ─────────── */

  var sel = { news: -1, pos: -1 };

  function newsPaneActive() {
    var p = $('#pane-news'); return p && !p.classList.contains('hide');
  }
  function posPaneActive() {
    var p = $('#pane-pos'); return p && !p.classList.contains('hide');
  }
  function newsCards() { return $$('#pane-news .news'); }
  function posRows() { return $$('#pane-pos tbody tr'); }

  function paint() {
    newsCards().forEach(function (c, i) { c.classList.toggle('v14sel', i === sel.news); });
    posRows().forEach(function (r, i) { r.classList.toggle('v14sel', i === sel.pos); });
  }

  function moveNews(d) {
    var list = newsCards();
    if (!list.length) return;
    sel.news = sel.news < 0 ? 0 : (sel.news + d + list.length) % list.length;
    paint();
    var c = list[sel.news];
    if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function movePos(d) {
    var rows = posRows();
    if (!rows.length) { if (W.__v14toast) W.__v14toast('当前没有持仓', 'bad'); return; }
    sel.pos = sel.pos < 0 ? 0 : (sel.pos + d + rows.length) % rows.length;
    paint();
    var r = rows[sel.pos];
    if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function modalHidden() {
    var m = document.getElementById('modal');
    return !m || m.classList.contains('hide');
  }

  function currentNewsId() {
    var list = newsCards();
    if (sel.news < 0 || !list[sel.news]) return null;
    var b = list[sel.news].querySelector('[data-act="verify"]');
    return b ? b.dataset.id : null;
  }
  function clickIn(scope, selector) {
    var n = $(selector, scope);
    if (n) { n.click(); return true; }
    return false;
  }

  function toast(msg, kind) {
    if (typeof document === 'undefined') return;
    if (W.__v14toastHook) { W.__v14toastHook(msg, kind); return; }
    var t = el('div', 'toast ' + (kind || ''), msg);
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 1800);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2300);
  }
  W.__v14toast = toast;

  var TABS_INFO = ['news', 'fc', 'chan', 'macro', 'world', 'ar'];
  var TABS_SIDE = ['pos', 'risk', 'books', 'co', 'factory', 'log'];

  function hitTab(group, i) {
    var btns = $$('.tabs[data-group="' + group + '"] button');
    var b = btns[i];
    if (b) b.click();
  }

  function bindUI() {
  document.addEventListener('keydown', function (ev) {
    var tag = (ev.target && ev.target.tagName || '').toLowerCase();
    var editing = tag === 'input' || tag === 'textarea' || tag === 'select' || (ev.target && ev.target.isContentEditable);
    var helpOpen = $('#v14-help') && !$('#v14-help').classList.contains('hide');

    if (ev.key === 'Escape') {
      if (helpOpen) { $('#v14-help').classList.add('hide'); ev.preventDefault(); return; }
      var m = $('#modal');
      if (m && !m.classList.contains('hide')) { m.classList.add('hide'); ev.preventDefault(); return; }
      return;
    }
    if (editing || ev.ctrlKey || ev.metaKey || ev.altKey) return;

    if (ev.key === '?' || (ev.key === '/' && ev.shiftKey)) {
      $('#v14-help').classList.toggle('hide'); ev.preventDefault(); return;
    }
    if (helpOpen) return;

    var k = ev.key;
    if (k === 'n' || k === 'N' || k === 'Enter') {
      var nx = $('#btn-next');
      if (nx) { nx.click(); ev.preventDefault(); }
      return;
    }
    if (k === 'b' || k === 'B') { clickIn(document, '#btn-buy'); ev.preventDefault(); return; }
    if (k === 's' || k === 'S') { clickIn(document, '#btn-sell'); ev.preventDefault(); return; }
    if (k === 'v' || k === 'V') {
      // 核实弹层已开：1-4 选档位，V 直接走最快一档
      if (!modalHidden()) {
        var usable = Array.prototype.filter.call(document.querySelectorAll('.vtiers .vtier'), function (x) { return !x.classList.contains('off'); });
        if (usable.length) usable[0].click();
        ev.preventDefault(); return;
      }
      var id = currentNewsId() || (newsCards()[0] ? newsCards()[0].querySelector('[data-act="verify"]') : null);
      if (!id) { toast('没有可核实的情报', 'bad'); return; }
      if (id.click) id.click(); else $(('[data-act="verify"][data-id="' + id + '"]')).click();
      ev.preventDefault(); return;
    }
    if (k === '[') { newsPaneActive() ? moveNews(-1) : movePos(-1); ev.preventDefault(); return; }
    if (k === ']') { newsPaneActive() ? moveNews(1) : movePos(1); ev.preventDefault(); return; }
    if (k === 'x' || k === 'X') {
      var rows = posRows();
      var row = rows[sel.pos];
      if (!row) { toast('先用 [ ] 选一笔持仓', 'bad'); return; }
      var b = row.querySelector('[data-act="close"]');
      if (b) b.click();
      ev.preventDefault(); return;
    }
    if (/^[1-6]$/.test(k)) {
      if (ev.shiftKey) hitTab('side', parseInt(k, 10) - 1);
      else hitTab('info', parseInt(k, 10) - 1);
      ev.preventDefault(); return;
    }
  }, true);

  /* 点击委托：任务链里的「看情报 / 看账本」 */
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var wt = t.closest('[data-act="watch"], [data-act="focus"]');
    if (wt) obMark('read');
    var tab = t.closest('.tabs[data-group="side"] button');
    if (tab && (tab.dataset.tab === 'books' || tab.dataset.tab === 'log')) obMark('ledger');
    var v14 = t.closest('[data-v14]');
    if (v14) {
      var a = v14.dataset.v14;
      if (a === 'close-help') $('#v14-help').classList.add('hide');
      if (a === 'hide-task') {
        localStorage.setItem(OB_KEY, '1');
        var c = $('#v14-task'); if (c) c.classList.add('hide');
      }
    }
    // 重新渲染后保持选择高亮
    if (t.closest('#pane-news') || t.closest('#pane-pos')) setTimeout(paint, 0);
  }, false);
  }

  /* 每帧后补渲染：ui.js 每次 renderAll 会覆盖 innerHTML */
  function tick() {
    var E = W.__baker;
    if (E) { E.v14init(); renderTasks(); }
    paint();
    requestAnimationFrame(function () { setTimeout(tick, 400); });
  }

  function boot() {
    mountUI();
    bindUI();
    setTimeout(tick, 200);
    // 暴露给测试
    W.__v14 = { STEPS: STEPS, BAL: BAL, sel: sel, renderTasks: renderTasks, renderSummary: renderSummary };
  }
  if (typeof document === 'undefined') return;   // node 环境：只挂引擎补丁
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : this);
