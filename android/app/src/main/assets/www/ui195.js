/* BAKER TERMINAL · v19.5 情报资产（界面层）
   新增左栏「情报」页：货架 / 分析师 / 预测台账 / 卷宗。
   只挂载自己的 pane 与按钮，不碰 ef-theme 的任何既有样式。 */
(function (root) {
  'use strict';
  if (root.BakerIntel195) return;
  var w = root, d = root.document;
  if (!d) return;

  var MOUNTED = false;

  function E() { return w.__baker; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function money(v) { return '¥' + Math.round(v).toLocaleString('en-US'); }
  function pct(v) { return (v * 100).toFixed(2) + '%'; }

  function mount() {
    if (MOUNTED) return true;
    var anchor = d.getElementById('pane-news');
    if (!anchor) return false;
    var col = anchor.parentNode;
    var pane = d.getElementById('pane-intel');
    if (!pane) {
      pane = d.createElement('section');
      pane.className = 'pane hide';
      pane.id = 'pane-intel';
      col.insertBefore(pane, anchor.nextSibling);
    }
    var tabs = d.querySelector('.tabs[data-group="info"]');
    if (tabs && !tabs.querySelector('[data-tab="intel"]')) {
      var b = d.createElement('button');
      b.setAttribute('data-tab', 'intel');
      b.textContent = '情报';
      tabs.appendChild(b);
    }
    MOUNTED = true;
    return true;
  }

  function shelfHtml(e) {
    var list = (e.i195Shelf && e.i195Shelf()) || [];
    if (!list.length) return '<div class="i195-empty">这回合没人来兜售，等下一轮。</div>';
    return list.map(function (it) {
      var left = it.expire - e.turn;
      return '' +
        '<div class="i195-card">' +
        '<div class="i195-cardtop"><span class="i195-badge i195-' + it.kind + '">' + esc(it.kindName) + '</span>' +
        '<span class="i195-tag">' + esc(it.tag) + '</span>' +
        '<span class="i195-left">剩 ' + left + ' 回合</span></div>' +
        '<p class="i195-text">' + esc(it.text) + '</p>' +
        '<div class="i195-meta"><span>' + esc(it.code) + '</span>' +
        '<span>置信度 <b>' + Math.round(it.q * 100) + '%</b> 是这份报告本身的可靠度，不等于真假</span></div>' +
        '<div class="i195-buy"><span class="i195-price">' + money(it.ask) + '</span>' +
        '<button class="i195-btn" data-i195="buy" data-id="' + it.id + '">买入</button></div>' +
        '</div>';
    }).join('');
  }

  function analystsHtml(e) {
    var ids = ['a1', 'a2', 'a3'], out = [];
    ids.forEach(function (id) {
      var a = e.i195Analyst(id); if (!a) return;
      var act = a.subscribed
        ? '<button class="i195-btn ghost" data-i195="unsub" data-id="' + id + '">退订</button>'
        : '<button class="i195-btn" data-i195="sub" data-id="' + id + '">订阅 ' + money(a.fee) + '</button>';
      out.push('' +
        '<div class="i195-card">' +
        '<div class="i195-cardtop"><span class="i195-badge">' + esc(a.schoolName) + '</span>' +
        '<span class="i195-left">' + (a.subscribed ? '订阅中' : '未订阅') + '</span></div>' +
        '<p class="i195-name">' + esc(a.name) + '</p>' +
        '<p class="i195-text small">' + esc(a.note) + '</p>' +
        '<div class="i195-meta"><span>累计命中 <b>' + (a.n ? Math.round(a.acc * 100) + '%' : '—') + '</b></span>' +
        '<span>' + (a.n ? a.hits + ' / ' + a.n + ' 次' : '还没有样本') + '</span></div>' +
        '<div class="i195-buy">' + act + '</div>' +
        '</div>');
    });
    return out.join('');
  }

  function callsHtml(e) {
    var list = (e.i195Calls && e.i195Calls()) || [];
    if (!list.length) return '<div class="i195-empty">还没有预测。订阅分析师后，每回合会出一条。</div>';
    return list.slice(0, 8).map(function (c) {
      var st = c.hit === null ? '<span class="i195-pend">待结算 D' + c.due + '</span>'
        : (c.hit ? '<span class="i195-hit">命中</span>' : '<span class="i195-miss">落空</span>');
      return '<div class="i195-row"><span class="i195-who">' + esc(c.name) + '</span>' +
        '<span class="i195-call">' + esc(c.code) + ' ' + (c.dir > 0 ? '看涨' : '看跌') +
        ' ' + (c.mag * 100).toFixed(1) + '%</span>' +
        '<span class="i195-prob">承诺 ' + Math.round(c.prob * 100) + '%</span>' + st + '</div>';
    }).join('');
  }

  function dossierHtml(e, filter) {
    var list = (e.i19 && e.i19.dossier) || [];
    if (filter) list = list.filter(function (x) { return (x.tag || '') === filter; });
    if (!list.length) return '<div class="i195-empty">卷宗还是空的。买一条情报，或在货架上翻翻。</div>';
    return list.slice(0, 20).map(function (x) {
      var verdict = x.dir === 0 ? '' :
        '<span class="i195-dir">' + (x.dir > 0 ? '↑ 偏多' : '↓ 偏空') + '</span>';
      var truth = x.truth ? '<span class="i195-hit">可核</span>' : '<span class="i195-miss">存疑</span>';
      return '<div class="i195-row"><span class="i195-who">D' + String(x.turn).padStart(2, '0') + '</span>' +
        '<span class="i195-doc">' + esc(x.text) + '</span>' +
        '<span class="i195-tag">' + esc(x.tag) + '</span>' + verdict + truth + '</div>';
    }).join('');
  }

  var filter = '';

  function render() {
    var e = E(); if (!e || !e.i195Analyst) return;
    if (!mount()) return;
    var pane = d.getElementById('pane-intel'); if (!pane) return;
    var ops = (e.i195Ops && e.i195Ops()) || { rate: 0, counts: {}, dossier: 0, calls: 0 };
    var counts = ops.counts || {};
    var tags = ((w.BakerData195 && w.BakerData195.TOPICS) || []);
    var chips = ['<button class="i195-chip' + (filter ? '' : ' on') + '" data-i195="filter" data-tag="">全部</button>']
      .concat(tags.map(function (t) {
        return '<button class="i195-chip' + (filter === t ? ' on' : '') + '" data-i195="filter" data-tag="' + t + '">' + t + '</button>';
      })).join('');

    pane.innerHTML = '' +
      '<div class="i195-head">' +
      '<div class="i195-title">情报资产 <span class="i195-sub">货架 · 卷宗 · 分析师</span></div>' +
      '<div class="i195-tax">信息税 <b>' + (ops.rate >= 0 ? '+' : '') + pct(ops.rate) + '</b>' +
      '<span class="i195-sep">·</span> 买过 ' + (counts.bought || 0) + ' 条' +
      '<span class="i195-sep">·</span> 花掉 ' + money(counts.spent || 0) +
      '<span class="i195-sep">·</span> 预测 ' + (counts.hit || 0) + ' 中 / ' + (counts.miss || 0) + ' 空</div>' +
      '</div>' +
      '<div class="i195-note">持仓越集中、卷宗越薄，信息税越高（最高 +0.15%）；近三回合有买卖情报记录可抵一部分。这一层不加价，只加「你在明处」的成本。</div>' +

      '<div class="i195-sec">情报货架<span class="i195-hint">买下来就进卷宗；假情报也会进，而且会误导方向</span></div>' +
      '<div class="i195-shelf">' + shelfHtml(E()) + '</div>' +

      '<div class="i195-sec">分析师<span class="i195-hint">学派决定它在什么行情下准</span></div>' +
      '<div class="i195-shelf">' + analystsHtml(E()) + '</div>' +

      '<div class="i195-sec">预测台账<span class="i195-hint">订阅后每回合一条，三回合后结算</span></div>' +
      '<div class="i195-rows">' + callsHtml(E()) + '</div>' +

      '<div class="i195-sec">卷宗<span class="i195-hint">按主题归档，右上信息税会读这份档案</span></div>' +
      '<div class="i195-chips">' + chips + '</div>' +
      '<div class="i195-rows">' + dossierHtml(E(), filter) + '</div>';

    if (!pane.dataset.ready) pane.dataset.ready = '1';
  }

  function act(el) {
    var e = E(); if (!e) return;
    var a = el.getAttribute('data-i195');
    var id = el.getAttribute('data-id');
    var r;
    if (a === 'buy') r = e.i195Buy(id);
    else if (a === 'sub') r = e.i195Subscribe(id);
    else if (a === 'unsub') r = e.i195Unsub(id);
    else if (a === 'filter') { filter = el.getAttribute('data-tag') || ''; render(); return; }
    if (r && r.msg && w.__bakerToast) w.__bakerToast(r.msg);
    else if (r && r.msg) { try { console.log('i195', r.msg); } catch (err) { } }
    render();
    try { w.__bakerRender && w.__bakerRender(); } catch (err) { }
  }

  function boot() {
    if (!E()) { setTimeout(boot, 300); return; }
    mount();
    try {
      if (E().i195init) E().i195init();
    } catch (err) { /* 静默 */ }
    render();
  }

  d.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-i195]') : null;
    if (!t) return;
    ev.preventDefault();
    ev.stopPropagation();
    act(t);
  }, true);

  w.BakerIntel195 = { render: render, mount: mount, version: '19.5.0' };

  var _r = w.__bakerRender;
  if (_r) w.__bakerRender = function () {
    var v = _r.apply(this, arguments);
    try { var p = d.getElementById('pane-intel'); if (p && !p.classList.contains('hide')) render(); } catch (err) { }
    return v;
  };

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 200);
})(typeof window !== 'undefined' ? window : this);
