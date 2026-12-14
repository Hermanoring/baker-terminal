/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL v12 · 前端
   舆论面板（媒体立场漂移）/ 公司季度报表 / 跨资产传导提示
   ══════════════════════════════════════════════════════════════ */
(function (w) {
  'use strict';
  var D = w.BAKER_DATA, D12 = w.BAKER_DATA12;
  if (!D || !D12) return;

  function $(s) { return document.querySelector(s); }
  function E() { return w.__baker || null; }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function money(n) {
    var v = Math.round(n || 0);
    return (v < 0 ? '-¥' : '¥') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function big(n) {
    n = n || 0;
    if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(2) + ' 亿';
    if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(1) + ' 万';
    return String(Math.round(n));
  }

  /* 把 STK.RHODES / FX.FGB / COIN.SRC 这类代码翻译成人话 */
  var CUR_NAME = { LMD: '龙门币', FGB: '折金票', GVD: '谷地调度券', WUL: '武陵调度券' };
  var COIN_NAME = { SRC: '源石币', TWB: '塔卫币', PRM: '棱晶币' };
  function targetName(t) {
    if (!t) return '';
    var parts = String(t).split('.');
    var head = parts[0], key = parts[1];
    var e = E();
    if (head === 'STK') {
      var co = (D.COMPANIES || []).filter(function (c) { return c.key === key; })[0];
      return co ? co.name : key;
    }
    if (head === 'FX') return (D12.FX_BASKET[key] && D12.FX_BASKET[key].name) || CUR_NAME[key] || key;
    if (head === 'COIN') return (D12.COIN_BASKET[key] && D12.COIN_BASKET[key].name) || COIN_NAME[key] || key;
    if (e && e.cm && e.cm[t]) return e.cm[t].name;
    return t;
  }

  /* ── 舆论面板 ───────────────────────────────────────── */
  function renderMedia() {
    var e = E(); if (!e) return;
    var pane = $('#pane-media'); if (!pane) return;
    var snap = e.mediaSnapshot();
    var html = '';

    html += '<div class="v12head"><b>舆论 · 媒体立场</b>' +
      '<span class="v12sub">信源不是标签，是会变的：连中会涨，连错会塌，长久只报一边就偏</span></div>';

    html += '<div class="v12note">拉黑能让你不看，但真相照样发生；被屏蔽的媒体报对了，监察会记你一笔「选择性失明」。</div>';

    html += '<div class="mlist">';
    snap.forEach(function (m) {
      var drift = m.hist.length > 1 ? (m.trust - m.hist[0].trust) : 0;
      var dcls = drift > 0.5 ? 'up' : (drift < -0.5 ? 'down' : 'flat');
      var biasCls = m.bias > 0.08 ? 'bull' : (m.bias < -0.08 ? 'bear' : 'mid');
      var biasTxt = m.bias > 0.08 ? '偏多' : (m.bias < -0.08 ? '偏空' : '中性');
      var accTxt = m.acc === null ? '—' : Math.round(m.acc * 100) + '%';
      var streakTxt = m.streak > 0 ? ('连中 ' + m.streak) : (m.streak < 0 ? ('连错 ' + (-m.streak)) : '—');
      html += '<div class="mrow' + (m.black ? ' off' : '') + '">'
        + '<div class="ml1">'
        + '<span class="mnm">' + esc(m.name) + '</span>'
        + '<span class="mtag">' + esc(m.lineLabel) + '</span>'
        + (m.black ? '<span class="mblk">已屏蔽</span>' : '')
        + '<span class="mtrust ' + dcls + '">' + m.trust + (drift ? (drift > 0 ? ' ▲' : ' ▼') : '') + '</span>'
        + '</div>'
        + '<div class="mbar"><i style="width:' + Math.max(2, m.trust) + '%"></i></div>'
        + '<div class="ml2">'
        + '<span>命中 ' + accTxt + '</span>'
        + '<span class="m' + biasCls + '">口径 ' + biasTxt + ' ' + (m.bias > 0 ? '+' : '') + m.bias + '</span>'
        + '<span>' + streakTxt + '</span>'
        + '<span>抢稿 ' + Math.round(m.temp * 100) + '%</span>'
        + '<button class="mbtn" data-v12="black" data-src="' + m.code + '">' + (m.black ? '恢复' : '屏蔽') + '</button>'
        + '</div>'
        + '<div class="mspark">';
      m.hist.slice(-12).forEach(function (pt) {
        html += '<i class="' + (pt.cls === 'acc' ? 'a' : pt.cls === 'partial' ? 'p' : pt.cls === 'reverse' ? 'r' : 'f') +
          '" title="D' + pt.turn + ' 信任' + pt.trust + ' ' + pt.cls + '" style="height:' + Math.max(2, pt.trust) + '%"></i>';
      });
      html += '</div></div>';
    });
    html += '</div>';

    /* 跨资产传导 */
    var lg = (e.crossLog || []).slice(0, 8);
    html += '<div class="v12sec"><div class="v12ttl">跨资产传导 <em>商品事件 → 股票 / 外汇 / 代币</em></div>';
    if (!lg.length) html += '<div class="v12empty">还没有发生传导：等一条事件落地。</div>';
    else {
      html += '<div class="xlist">';
      lg.forEach(function (c) {
        var nm = (e.cm[c.code] && e.cm[c.code].name) || c.code;
        html += '<div class="xrow"><span class="xd">D' + c.turn + '</span>'
          + '<span class="xn">' + esc(nm) + ' ' + (c.dir > 0 ? '↑' : '↓') + '</span>'
          + '<span class="xt">' + c.to.map(function (t) { return esc(targetName(t)); }).join(' · ') + '</span></div>';
      });
      html += '</div>';
    }
    html += '</div>';

    pane.innerHTML = html;
  }

  /* ── 公司季度报表（挂到 ui.js 的公司面板底部） ───────── */
  function companyBlock() {
    var e = E(); if (!e || !e.companyBook) return '';
    var code = (w.__bakerSelStock) || 'RHODES';
    var b = e.companyBook(code);
    if (!b) return '';
    var html = '<div class="v12sec qrep"><div class="v12ttl">季度报表 <em>' + esc(b.name) + ' · 每 ' + D12.C12.QUARTER + ' 回合结算一季</em></div>';
    if (!b.reports.length) {
      html += '<div class="v12empty">本季还没结算：财报在每 10 回合（D10 / D20 / D30）生成。</div></div>';
      return html;
    }
    html += '<table class="qtab"><thead><tr>'
      + '<th>季度</th><th>营收</th><th>净利</th><th>EPS</th><th>同比</th><th>评级</th>'
      + '</tr></thead><tbody>';
    b.reports.slice(-6).reverse().forEach(function (r) {
      var cls = r.line === 'beat' ? 'beat' : (r.line === 'miss' ? 'miss' : 'inline');
      var txt = r.line === 'beat' ? '超预期' : (r.line === 'miss' ? '不及预期' : '符合');
      html += '<tr>'
        + '<td>' + esc(r.label) + '</td>'
        + '<td>' + big(r.rev) + '</td>'
        + '<td>' + big(r.np) + '</td>'
        + '<td>' + r.eps.toFixed(2) + '</td>'
        + '<td class="' + (r.yoy >= 0 ? 'up' : 'down') + '">' + (r.yoy > 0 ? '+' : '') + r.yoy + '%</td>'
        + '<td class="' + cls + '">' + txt + '</td>'
        + '</tr>';
    });
    html += '</tbody></table>';
    if (b.last) {
      var qn = Math.min(4, b.reports.length);
      html += '<div class="qsum">最近 ' + qn + ' 季营收 <b>' + big(b.revTTM) + '</b>，净利 <b>' + big(b.npTTM) +
        '</b>；毛利率 <b>' + b.last.gross.toFixed(1) + '%</b>，当前 PE <b>' + (b.pe || '—') + '</b>，PB <b>' + b.pb +
        '</b>，总市值 <b>' + b.cap + ' 亿</b></div>';
    }
    html += '</div>';
    return html;
  }

  function ensureCompanyBlock() {
    var pane = $('#pane-co');
    if (!pane) return;
    if (pane.classList.contains('hide')) return;
    var old = pane.querySelector('.qrep');
    var html = companyBlock();
    if (!html) return;
    if (old) old.outerHTML = html;
    else pane.insertAdjacentHTML('beforeend', html);
  }

  /* ── 面板切换（舆论列为左栏新增 tab） ───────────────── */
  var LEFT = { news: '#pane-news', fc: '#pane-fc', chan: '#pane-chan', macro: '#pane-macro', world: '#pane-world', ar: '#pane-ar', media: '#pane-media', ops: '#pane-ops', spot: '#pane-spot', kline: '#pane-kline', fx: '#pane-fx', city: '#pane-city', intel: '#pane-intel', mch: '#pane-mch', dirt: '#pane-dirt', resale: '#pane-resale', lab: '#pane-lab', annals: '#pane-annals' };

  function showLeft(tab) {
    var col = document.querySelector('#pane-news').parentNode;
    [].forEach.call(col.querySelectorAll('.pane'), function (p) { p.classList.add('hide'); });
    var id = LEFT[tab] || LEFT.news;
    var el = $(id); if (el) el.classList.remove('hide');
    [].forEach.call(col.parentNode.querySelectorAll('[data-tab]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
    if (tab === 'media') renderMedia();
    if (tab === 'ops' && w.BakerOps18) w.BakerOps18.render();
    if (tab === 'spot' && w.BakerSpot18) { try { w.BakerSpot18.render(); } catch (e) { } }
    if (tab === 'kline' && w.BakerKlineUI) { try { w.BakerKlineUI.render(); } catch (e) { } }
    if (tab === 'fx' && w.BakerFx18) { try { w.BakerFx18.render(); } catch (e) { } }
    if (tab === 'city' && w.BakerCity19) { try { w.BakerCity19.render(document.getElementById('pane-city')); } catch (e) { } }
    if (tab === 'intel' && w.BakerIntel195) { try { w.BakerIntel195.render(); } catch (e) { } }
    if (tab === 'mch' && w.BakerMch196) { try { w.BakerMch196.render(); } catch (e) { } }
    if (tab === 'dirt' && w.BakerDirt197) { try { w.BakerDirt197.render(); } catch (e) { } }
    if (tab === 'resale' && w.BakerResale198) { try { w.BakerResale198.render(); } catch (e) { } }
    if (tab === 'lab' && w.BakerLab199) { try { w.BakerLab199.render(); } catch (e) { } }
    if (tab === 'annals' && w.BakerAnnals1100) { try { w.BakerAnnals1100.render(); } catch (e) { } }
  }

  /* ── 事件 ───────────────────────────────────────────── */
  function onClick(ev) {
    var t = ev.target.closest('[data-v12]');
    if (t) {
      var act = t.getAttribute('data-v12');
      if (act === 'black') {
        var e = E(); if (!e) return;
        var r = e.blacklistSource(t.getAttribute('data-src'));
        renderMedia();
        if (!r.ok) alert(r.msg);
        return;
      }
    }
    var tb = ev.target.closest('[data-tab]');
    if (tb) {
      var tab = tb.getAttribute('data-tab');
      if (LEFT[tab]) { ev.preventDefault(); ev.stopPropagation(); showLeft(tab); }
    }
  }

  function boot() {
    if (!E()) { setTimeout(boot, 250); return; }
    renderMedia();
    ensureCompanyBlock();
    setInterval(function () {
      try { ensureCompanyBlock(); } catch (err) { /* 静默 */ }
    }, 700);
  }

  document.addEventListener('click', onClick, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  w.__v12draw = function () { renderMedia(); ensureCompanyBlock(); };
})(window);
