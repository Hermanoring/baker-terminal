/* ══ BAKER v11 · 双轨 UI（世界线 / 工厂） ═══════════════════ */
(function (root) {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var D = root.BAKER_DATA, D11 = root.BAKER_DATA11;

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function money(n) { return '¥' + Math.round(n || 0).toLocaleString('en-US'); }
  function pct(x) { return (x * 100).toFixed(1) + '%'; }

  function E() { return root.__baker; }

  /* ── 隐藏/显示自有面板 ── */
  var MY = { info: '#pane-world', side: '#pane-factory' };
  function showMine(group, tab) {
    var mine = MY[group];
    if (!mine) return;
    var col = $(mine).parentNode;
    var all = col.querySelectorAll('.pane');
    [].forEach.call(all, function (p) { p.classList.add('hide'); });
    if (tab === (group === 'info' ? 'world' : 'factory')) $(mine).classList.remove('hide');
    else {
      // 交还给 ui.js：它只切自己 map 里的面板，这里把兄弟面板都放开
      var map = group === 'info'
        ? { news: '#pane-news', fc: '#pane-fc', chan: '#pane-chan', macro: '#pane-macro', ar: '#pane-ar' }
        : { pos: '#pane-pos', risk: '#pane-risk', books: '#pane-books', co: '#pane-co', log: '#pane-log' };
      Object.keys(map).forEach(function (k) { if (k === tab) $(map[k]).classList.remove('hide'); });
    }
  }

  /* ── 世界线 ── */
  function renderWorld() {
    var e = E(); if (!e) return;
    var pane = $('#pane-world'); if (!pane) return;
    e.v11init();
    var sig = e.signals(), dig = e.hidDigest(), st = e.newsStats();
    var html = '';

    html += '<div class="v11head"><b>双轨世界</b>'
      + '<span class="v11sub">事件轨 = 真实供需，隐形；新闻轨 = 滞后报道，显性</span></div>';

    // 隐形事件信号
    html += '<div class="v11sec"><div class="v11ttl">隐形事件信号 <em>只给定性，不给方向</em></div><div class="v11sig">';
    D.COMMODITIES.forEach(function (m) {
      var s = sig[m.code] || {};
      var invState = s.inv < 0.9 ? '紧' : (s.inv > 1.15 ? '松' : '平');
      var invCls = s.inv < 0.9 ? 'hot' : (s.inv > 1.15 ? 'cold' : '');
      var capCls = s.cap < 0.95 ? 'hot' : '';
      html += '<div class="v11sigrow">'
        + '<div class="v11l1"><span class="v11nm">' + esc(m.name) + '</span>'
        + '<span class="v11tag ' + invCls + '">库存 ' + invState + ' ' + (s.inv || 1).toFixed(2) + '</span>'
        + '<span class="v11tag ' + capCls + '">产能 ' + (s.cap || 1).toFixed(2) + '</span></div>'
        + '<div class="v11bar"><i class="' + invCls + '" style="width:' + Math.round((s.invBar || 0.3) * 100) + '%"></i></div>'
        + '<div class="v11note">' + esc((s.tags || []).join(' · ') || '未见异常') + '</div>'
        + '</div>';
    });
    html += '</div></div>';

    // 线索（渠道决定能看多少）
    html += '<div class="v11sec"><div class="v11ttl">已入手的线索 <em>渠道 L' + dig.lv + (dig.lv < 3 ? ' · 升到 L3 才能看到模糊事件' : '') + '</em></div>';
    if (!dig.items.length) {
      html += '<div class="v11empty">渠道等级不足，或近期没有值得追的异常。' + (dig.lv < 3 ? '去「渠道」页升级情报档位。' : '') + '</div>';
    } else {
      dig.items.forEach(function (it) {
        html += '<div class="v11clue"><i>◈</i><span>' + esc(it.text) + '</span><em>' + esc(it.id) + '</em></div>';
      });
    }
    html += '</div>';

    // 新闻轨
    var list = (e.news || []).filter(function (n) { return n.v11; }).slice(0, 12);
    html += '<div class="v11sec"><div class="v11ttl">新闻轨 <em>近 ' + list.length + ' 条 · 待证实 ' + (list.filter(function (n) { return !n.resolved; }).length) + '</em></div>';
    if (!list.length) html += '<div class="v11empty">还没有报道。</div>';
    list.forEach(function (n) {
      var stCls = n.status === '已证实' ? 'ok' : n.status === '已证伪' ? 'bad' : 'wait';
      var imp = Math.min(1, Math.abs(n.mag) / 0.12);
      html += '<div class="v11news">'
        + '<div class="v11nl"><span class="v11id">' + esc(n.id) + '</span>'
        + '<span class="v11persp">' + esc(n.perspName || n.persp) + '</span>'
        + '<span class="v11src">' + esc(n.src) + '</span>'
        + '<span class="v11st ' + stCls + '">' + esc(n.status) + '</span></div>'
        + '<div class="v11nh">' + esc(n.headline) + '</div>'
        + '<div class="v11nb">' + esc(n.body) + '</div>'
        + '<div class="v11nf"><span>可信度 ' + (n.cred).toFixed(2) + '</span>'
        + '<span class="v11barw"><span class="v11bar"><i class="hot" style="width:' + Math.round(imp * 100) + '%"></i></span></span>'
        + '<span>' + esc(n.codeName) + '</span></div>'
        + '</div>';
    });
    html += '</div>';

    // 信源画像
    var s2 = st.stats || {};
    html += '<div class="v11sec"><div class="v11ttl">信源画像 <em>只统计已结案的报道</em></div>'
      + '<div class="v11mix">'
      + '<span>准确 <b>' + (s2.acc || 0) + '</b></span>'
      + '<span>失真 <b>' + (s2.partial || 0) + '</b></span>'
      + '<span>反向 <b>' + (s2.reverse || 0) + '</b></span>'
      + '<span>无中生有 <b>' + (s2.fake || 0) + '</b></span>'
      + '</div>'
      + '<div class="v11note2">发出的报道越多，越能看出哪家信源在编故事——但每次误信都要用钱来交学费。</div>'
      + '</div>';

    pane.innerHTML = html;
  }

  /* ── 工厂 ── */
  function renderFactory() {
    var e = E(); if (!e) return;
    var pane = $('#pane-factory'); if (!pane) return;
    e.v11init();
    var o = e.ops || {};
    var need = e.staffNeed(), staff = o.staff || 0;
    var invTot = e.invTotal(), cap = e.storageCap();
    var html = '';

    html += '<div class="v11head"><b>终末地工业 · 厂区</b><span class="v11sub">耐久 / 人力 / 品质 / 仓储 / 长协</span></div>';
    html += '<div class="v11grid4">'
      + '<div><em>资金库</em><b>' + money(e.cash) + '</b></div>'
      + '<div><em>仓储</em><b>' + Math.round(invTot) + ' / ' + cap + '</b></div>'
      + '<div><em>人力</em><b class="' + (staff < need ? 'bad' : '') + '">' + staff + ' / ' + need + '</b></div>'
      + '<div><em>士气</em><b>' + Math.round(o.morale || 72) + '</b></div>'
      + '</div>';

    // 设施
    html += '<div class="v11ttl">设施 <em>' + (o.sites || []).length + ' 座 · 许可 ' + (o.permits || 1) + ' 级</em></div>';
    if (!(o.sites || []).length) html += '<div class="v11empty">还没有产线。先去中栏「经营 · 产线」建第一座采矿站。</div>';
    (o.sites || []).forEach(function (s) {
      var t = null;
      (root.BAKER_V8 && root.BAKER_V8.OPS_TYPES || []).forEach(function (x) { if (x.type === s.type) t = x; });
      if (!t) return;
      var cond = s.cond === undefined ? 100 : s.cond;
      var condCls = cond < 38 ? 'bad' : cond < 65 ? 'warn' : 'ok';
      var building = s.ready && s.ready > e.turn;
      html += '<div class="v11site' + (building ? ' building' : '') + '">'
        + '<div class="v11sl"><b>' + esc(t.name) + '</b><span class="v11id">' + esc(s.id) + ' · Lv' + s.lv + '</span>'
        + (building ? '<span class="v11st wait">建造中 ' + (s.ready - e.turn) + ' 日</span>' : '')
        + '</div>'
        + '<div class="v11cond"><span>耐久</span><div class="v11bar"><i class="' + condCls + '" style="width:' + Math.round(cond) + '%"></i></div><b>' + Math.round(cond) + '%</b></div>'
        + '<div class="v11sl2">'
        + '<span>自动化 <b>' + (s.auto || 0) + '/3</b></span>'
        + '<span>品质 <b>' + (s.qual || 0) + '/3</b></span>'
        + '<span>产出 <b>' + esc(t.out ? t.out.code : 'SRC') + '</b></span>'
        + '</div>'
        + '<div class="v11btns">'
        + '<button data-v11="repair" data-id="' + s.id + '">检修</button>'
        + '<button data-v11="auto" data-id="' + s.id + '">自动化+</button>'
        + '<button data-v11="qual" data-id="' + s.id + '">品质+</button>'
        + '<button data-v11="sell" data-id="' + s.id + '" class="ghost">出售</button>'
        + '</div>'
        + '</div>';
    });

    // 扩展操作
    html += '<div class="v11ttl">扩建与用工</div>'
      + '<div class="v11row">'
      + '<button data-v11="storage">仓储扩容</button>'
      + '<button data-v11="hire">招募 5 人</button>'
      + '<button data-v11="fire">裁撤 5 人</button>'
      + '</div>';

    // 长协
    html += '<div class="v11ttl">长期供货协议 <em>锁价 +' + Math.round(D11.OPS11_CONST.CONTRACT_PREMIUM * 100) + '%，违约罚 ' + Math.round(D11.OPS11_CONST.CONTRACT_PENALTY * 100) + '%</em></div>';
    if (!(o.contracts || []).length) html += '<div class="v11empty">没有在履行的长协。</div>';
    (o.contracts || []).forEach(function (ct) {
      html += '<div class="v11ct"><b>' + esc(ct.id) + '</b><span>' + esc(ct.name) + '</span>'
        + '<span>' + ct.qty + '/回合</span><span>@' + ct.px.toFixed(2) + '</span>'
        + '<span>剩 ' + ct.left + ' 回合</span>'
        + '<button data-v11="cancelct" data-id="' + ct.id + '" class="ghost">解约</button></div>';
    });
    html += '<div class="v11form">'
      + '<select id="ct-code">'
      + D.COMMODITIES.map(function (m) { return '<option value="' + m.code + '">' + esc(m.name) + '</option>'; }).join('')
      + '</select>'
      + '<input id="ct-qty" type="number" value="10" min="1" step="1">'
      + '<input id="ct-turns" type="number" value="8" min="3" max="20" step="1">'
      + '<button data-v11="contract">签长协</button>'
      + '</div>';

    pane.innerHTML = html;
  }

  function drawBoth() { renderWorld(); renderFactory(); }

  /* ── 交互 ── */
  document.addEventListener('click', function (ev) {
    var tab = ev.target.closest('.tabs button');
    if (tab) {
      var grp = tab.parentNode.dataset.group;
      var t = tab.dataset.tab;
      if (grp === 'info' || grp === 'side') showMine(grp, t);
      if (t === 'world') { renderWorld(); return; }
      if (t === 'factory') { renderFactory(); return; }
    }
    var el = ev.target.closest('[data-v11]');
    if (!el) return;
    var e = E(); if (!e) return;
    var act = el.dataset.v11, r;
    if (act === 'repair') r = e.ops11Repair(el.dataset.id);
    else if (act === 'auto') r = e.ops11Auto(el.dataset.id);
    else if (act === 'qual') r = e.ops11Qual(el.dataset.id);
    else if (act === 'sell') r = e.opsSell(el.dataset.id);
    else if (act === 'storage') r = e.ops11Storage();
    else if (act === 'hire') r = e.ops11Hire(5);
    else if (act === 'fire') r = e.ops11Fire(5);
    else if (act === 'cancelct') r = e.ops11CancelContract(el.dataset.id);
    else if (act === 'contract') {
      var code = $('#ct-code') ? $('#ct-code').value : 'TPE.PLY';
      var qty = parseInt($('#ct-qty') ? $('#ct-qty').value : '10', 10) || 10;
      var turns = parseInt($('#ct-turns') ? $('#ct-turns').value : '8', 10) || 8;
      r = e.ops11Contract(code, qty, turns);
    }
    if (r) {
      toast(r.msg || (r.ok ? '完成' : '失败'), r.ok);
      drawBoth();
      if (root.__bakerRender) { /* ui.js 自己的面板也刷新一下 */ }
    }
  });

  function toast(msg, ok) {
    var t = document.createElement('div');
    t.className = 'toast ' + (ok === false ? 'bad' : 'ok');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 1800);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2400);
  }

  /* ── 每次推进后刷新 ── */
  function hookAdvance() {
    var E = root.BakerEngine;
    if (!E || E.prototype.__v11uiHooked) return;
    E.prototype.__v11uiHooked = 1;
    var orig = E.prototype.advance;
    E.prototype.advance = function () {
      var r = orig.apply(this, arguments);
      try { drawBoth(); } catch (err) { }
      return r;
    };
  }

  function boot() {
    hookAdvance();
    drawBoth();
    // ui.js 读档 / 沉浸等操作后会自己重绘，这里再补一次
    var ticks = 0;
    var iv = setInterval(function () {
      ticks++;
      if (ticks > 40) { clearInterval(iv); return; }
      if ($('#pane-world') && !$('#pane-world').innerHTML) drawBoth();
    }, 250);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  root.__v11draw = drawBoth;
})(typeof window !== 'undefined' ? window : globalThis);
