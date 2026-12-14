/* BAKER TERMINAL · v18 界面：媒体生态 2.0（ui18.js） */
(function (w) {
  'use strict';
  var D18 = w.BakerData18 || {};
  if (!D18.OUTLETS) return;

  function $(s) { return document.querySelector(s); }
  function E() { return w.__baker || null; }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  var KIND_CLS = { fact: 'k-fact', verdict: 'k-verdict', forecast: 'k-forecast', rumor: 'k-rumor' };
  var KIND_CN = { fact: '事实', verdict: '判断', forecast: '预测', rumor: '传闻' };

  /* ── 媒体生态页 ───────────────────────────── */
  function renderMedia18() {
    var e = E(); if (!e || !e.v18Stats) return;
    var pane = $('#pane-media'); if (!pane) return;
    var st = e.v18Stats();
    var html = '';

    html += '<div class="v18head"><b>媒体生态</b>'
      + '<span class="v18sub">' + st.outlets.length + ' 家机构 · 已发 ' + st.articles + ' 篇 · 打假 ' + st.debunked + ' 次</span></div>';

    /* 版面节奏 */
    html += '<div class="v18pace"><span class="dim">版面节奏</span>';
    (D18.PACE || []).forEach(function (p) {
      html += '<button class="pacebtn' + (st.pace === p.k ? ' on' : '') + '" data-v18="pace" data-k="' + p.k + '" title="' + esc(p.desc) + '">' + p.name + '</button>';
    });
    html += '<span class="dim small">· 每回合上版面的篇数</span></div>';

    /* 稿件类型占比 */
    var tot = 0;
    Object.keys(st.kinds).forEach(function (k) { tot += st.kinds[k]; });
    if (tot) {
      var order = ['fact', 'verdict', 'forecast', 'rumor'];
      var colors = { fact: '#62a8d8', verdict: '#8fd694', forecast: '#f5b842', rumor: '#e0705f' };
      html += '<div class="kindbar">';
      order.forEach(function (k) {
        var pct = st.kinds[k] / tot * 100;
        if (pct < 0.5) return;
        html += '<i style="width:' + pct.toFixed(1) + '%;background:' + colors[k] + '" title="' + KIND_CN[k] + ' ' + pct.toFixed(0) + '%"></i>';
      });
      html += '</div><div class="kindlegend">';
      order.forEach(function (k) {
        html += '<span><i style="background:' + colors[k] + '"></i>' + KIND_CN[k] + ' ' + st.kinds[k] + '</span>';
      });
      html += '</div>';
    }

    /* 机构名录 */
    html += '<div class="v18sec">机构名录 <span class="dim small">· 口径 = 它现在倾向于把话说成哪一边</span></div>';
    html += '<div class="outlets">';
    st.outlets.forEach(function (o) {
      var w2 = Math.round(Math.abs(o.line) * 100);
      var side = o.line > 0.12 ? '偏多' : o.line < -0.12 ? '偏空' : '中性';
      var cls = o.line > 0.12 ? 'bull' : o.line < -0.12 ? 'bear' : 'mid';
      var accPct = Math.round(o.acc * 100);
      html += '<div class="outlet ' + cls + '">'
        + '<div class="oline"><b>' + esc(o.name) + '</b>'
        + '<span class="otype">' + (o.type === 'wire' ? '通讯社' : o.type === 'institution' ? '机构' : o.type === 'finance' ? '财经' : o.type === 'underground' ? '地下' : '综合') + '</span></div>'
        + '<div class="obar"><i style="width:' + w2 + '%"></i><span>' + side + ' ' + o.line.toFixed(2) + '</span></div>'
        + '<div class="ostat">准确率 ' + accPct + '% · 已发 ' + o.published + ' · 被证伪 ' + (o.debunked + o.misses)
        + (o.grudge ? ' · 记恨 ' + o.grudge : '') + '</div>'
        + '</div>';
    });
    html += '</div>';

    /* 稿件流 */
    html += '<div class="v18sec">稿件流 <span class="dim small">· 同一事件会换台再说一遍，方向未必一致</span></div>';
    var feed = e.v18Feed(10);
    if (!feed.length) html += '<div class="v18empty">还没有稿件。推进回合，事件落地后媒体就会发稿。</div>';
    feed.forEach(function (a) {
      html += '<div class="art ' + KIND_CLS[a.kind] + (a.brief ? ' brief' : '') + '">'
        + '<div class="ahead"><span class="kchip">' + KIND_CN[a.kind] + '</span>'
        + '<span class="aout">' + esc(a.oname) + '</span>'
        + '<span class="ajr">' + esc(a.jname) + '</span>'
        + (a.repostOf ? '<span class="arep">转载</span>' : '')
        + (a.debunk ? '<span class="adeb">' + esc(a.debunk) + '</span>' : '')
        + '</div>'
        + '<div class="atitle">' + esc(a.head) + '</div>'
        + (a.brief ? '' : '<div class="abody">' + esc(a.body) + '</div>')
        + '<div class="afoot"><span>' + esc(a.code) + '</span><span>D' + String(a.turn).padStart(2, '0') + '</span>'
        + '<span>' + esc(a.newsId) + '</span>'
        + (!a.debunk ? '<button class="mini ghost" data-v18="debunk" data-id="' + a.newsId + '">打假</button>' : '')
        + '</div></div>';
    });

    /* 打假台账 */
    html += '<div class="v18sec">打假台账 <span class="dim small">· 你戳穿的稿子，和它背后的机构</span></div>';
    if (!st.ledger.length) html += '<div class="v18empty">还没有记录。</div>';
    st.ledger.forEach(function (l) {
      html += '<div class="ledger"><span class="lturn">D' + String(l.turn).padStart(2, '0') + '</span>'
        + '<span class="lout">' + esc(l.oname) + '</span>'
        + '<span class="lres ' + (l.outcome === '玩家打假' ? 'by' : '') + '">' + esc(l.outcome) + '</span>'
        + '<span class="lhead">' + esc(l.headline) + '</span></div>';
    });

    pane.innerHTML = html;
  }

  /* ── 情报卡加类型徽章 ─────────────────────── */
  function decorateNews() {
    var e = E(); if (!e || !e.news) return;
    var cards = document.querySelectorAll('#pane-news .news');
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (c.getAttribute('data-v18')) continue;
      var nid = c.querySelector('.nid');
      if (!nid) continue;
      var id = nid.textContent.trim();
      var n = e.news.filter(function (x) { return x.id === id; })[0];
      if (!n || !n.v18) continue;
      var head = c.querySelector('.nhead');
      if (!head) continue;
      var span = document.createElement('span');
      span.className = 'kchip ' + KIND_CLS[n.v18.kind];
      span.textContent = KIND_CN[n.v18.kind];
      head.insertBefore(span, head.children[1] || null);
      c.setAttribute('data-v18', n.v18.kind);
      var meta = c.querySelector('.nmeta');
      if (meta && n.v18.jname && !meta.querySelector('.jr')) {
        var jr = document.createElement('span');
        jr.className = 'jr dim';
        jr.textContent = n.v18.jname;
        meta.appendChild(jr);
      }
    }
  }

  /* ── 交互 ─────────────────────────────────── */
  var renderAll18 = function () {
    var p = $('#pane-media');
    if (p && !p.classList.contains('hide')) renderMedia18();
    decorateNews();
  };

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var pace = t.closest && t.closest('[data-v18="pace"]');
    if (pace) {
      var e = E(); if (!e) return;
      e.v18Pace(pace.getAttribute('data-k'));
      renderMedia18();
      ev.preventDefault();
      return;
    }
    var db = t.closest && t.closest('[data-v18="debunk"]');
    if (db) {
      var e2 = E(); if (!e2) return;
      var r = e2.v18Debunk(db.getAttribute('data-id'));
      if (r && r.msg && w.__bakerToast) w.__bakerToast(r.msg);
      renderMedia18(); decorateNews();
      ev.preventDefault();
      return;
    }
    var tab = t.closest && t.closest('[data-tab="media"]');
    if (tab) setTimeout(renderMedia18, 40);
  }, true);

  /* 情报流重绘后补徽章 */
  function boot() {
    var pane = $('#pane-news');
    if (!pane || !w.MutationObserver) return;
    var mo = new MutationObserver(function () { decorateNews(); });
    mo.observe(pane, { childList: true, subtree: false });
    decorateNews();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 300); });
  } else {
    setTimeout(boot, 300);
  }

  w.__v18draw = renderMedia18;
  w.__v18decorate = decorateNews;
})(typeof window !== 'undefined' ? window : this);
