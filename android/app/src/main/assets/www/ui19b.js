/* Baker Terminal v19.2 — 撮合 2.0 界面：限价挂单 + 我的挂单 + 成交回报 */
(function (root) {
  'use strict';
  var w = root, d = w.document;
  if (!d) return;
  if (w.__bakerMt19Ui) return;
  w.__bakerMt19Ui = 1;

  function E() { return w.__baker; }
  function money(v) { return (v < 0 ? '-' : '') + Math.abs(Math.round(v || 0)).toLocaleString(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { return typeof v === 'number' ? v : (parseFloat(v) || 0); }
  function $(sel, r) { try { return (r || d).querySelector(sel); } catch (e) { return null; } }
  function toast(msg) {
    var box = $('#toast');
    if (!box) { box = d.createElement('div'); box.id = 'toast'; box.className = 'toast'; d.body.appendChild(box); }
    box.textContent = msg;
    box.classList.add('on');
    clearTimeout(box.__t);
    box.__t = setTimeout(function () { box.classList.remove('on'); }, 2200);
  }

  var sel = { code: '', side: 'buy', px: '', qty: '' };

  function ensureBox() {
    var pane = $('#pane-fx');
    if (!pane) return null;
    var box = $('#mt19box', pane);
    if (!box) {
      box = d.createElement('div');
      box.id = 'mt19box';
      box.className = 'mt19box';
      pane.insertBefore(box, pane.firstChild);
    }
    return box;
  }

  function render() {
    var e = E(); if (!e || !e.mt19Init) return;
    var box = ensureBox(); if (!box) return;
    var list = e.mt19List ? e.mt19List() : [];
    var st = e.mt19Stats ? e.mt19Stats() : { live: 0, openQty: 0, done: 0, liveList: [], doneList: [] };

    if (!sel.code && list.length) sel.code = list[0].key;
    var cur = null;
    for (var i = 0; i < list.length; i++) if (list[i].key === sel.code) cur = list[i];
    if (!cur && list.length) { sel.code = list[0].key; cur = list[0]; }
    if (cur && !sel.px) sel.px = cur.mid.toFixed(2);

    var liveRows = st.liveList.length ? st.liveList.map(function (o) {
      return '<tr>'
        + '<td class="c">' + esc(o.id) + '</td>'
        + '<td>' + esc(o.name) + '</td>'
        + '<td class="' + (o.side === 'buy' ? 'up' : 'dn') + '">' + (o.side === 'buy' ? '买' : '卖') + '</td>'
        + '<td class="r">' + o.px.toFixed(2) + '</td>'
        + '<td class="r">' + (o.qty - o.filled) + '/' + o.qty + '</td>'
        + '<td class="r">' + (o.expire - e.turn) + '</td>'
        + '<td class="r"><button class="mini" data-act="mt-cancel" data-id="' + esc(o.id) + '">撤单</button></td>'
        + '</tr>';
    }).join('') : '<tr><td colspan="7" class="empty">没有在场挂单</td></tr>';

    var doneRows = (st.doneList || []).slice(0, 6).map(function (o) {
      var t = o.state === 'filled' ? '全部成交' : (o.msg || o.state);
      return '<div class="mt-done"><b>' + esc(o.id) + '</b> ' + esc(o.name) + ' '
        + (o.side === 'buy' ? '买' : '卖') + ' ' + o.filled + '/' + o.qty + ' · ' + esc(t) + '</div>';
    }).join('');

    box.innerHTML = ''
      + '<div class="mt-head"><h3>撮合 2.0 · 限价挂单</h3>'
      + '<span class="mt-sub">在场 <b>' + st.live + '</b> 条 · 未成量 <b>' + st.openQty + '</b> · 回报 <b>' + st.done + '</b> 条</span>'
      + '</div>'
      + '<div class="mt-form">'
      + '<select data-act="mt-code">' + list.map(function (x) {
        return '<option value="' + esc(x.key) + '"' + (x.key === sel.code ? ' selected' : '') + '>'
          + esc(x.tradeCode.replace(/^SPOT\./, '')) + ' ' + esc(x.name) + '（中价 ' + x.mid.toFixed(2) + '）</option>';
      }).join('') + '</select>'
      + '<div class="mt-side">'
      + '<button class="mt-b' + (sel.side === 'buy' ? ' on buy' : '') + '" data-act="mt-side" data-side="buy">买入</button>'
      + '<button class="mt-b' + (sel.side === 'sell' ? ' on sell' : '') + '" data-act="mt-side" data-side="sell">卖出</button>'
      + '</div>'
      + '<input id="mt-px" type="number" step="0.01" value="' + esc(sel.px) + '" placeholder="限价">'
      + '<input id="mt-qty" type="number" step="1" value="' + esc(sel.qty || 10) + '" placeholder="数量">'
      + '<button class="mt-go' + (sel.side === 'buy' ? ' buy' : ' sell') + '" data-act="mt-place">挂单</button>'
      + '</div>'
      + (cur ? '<div class="mt-hint">' + esc(cur.name) + ' 盘口 买一 <b>' + (cur.bid ? cur.bid.toFixed(2) : '—')
        + '</b> / 卖一 <b>' + (cur.ask ? cur.ask.toFixed(2) : '—') + '</b> · 限价偏离中价 15% 内有效</div>' : '')
      + '<table class="qtable small mt-live"><thead><tr>'
      + '<th class="c">编号</th><th>品种</th><th>方向</th><th class="r">限价</th><th class="r">未成/总量</th><th class="r">存活</th><th class="r">操作</th>'
      + '</tr></thead><tbody>' + liveRows + '</tbody></table>'
      + (doneRows ? '<div class="mt-donelist">' + doneRows + '</div>' : '');
  }

  function onAct(ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (act.indexOf('mt-') !== 0) return;
    var e = E(); if (!e) return;
    ev.preventDefault();

    if (act === 'mt-code') { sel.code = t.value; sel.px = ''; render(); return; }
    if (act === 'mt-side') { sel.side = t.getAttribute('data-side') === 'sell' ? 'sell' : 'buy'; render(); return; }
    if (act === 'mt-place') {
      var pxEl = $('#mt-px'), qtyEl = $('#mt-qty');
      var px = num(pxEl && pxEl.value), qty = num(qtyEl && qtyEl.value);
      var r = e.mt19Place(sel.code, sel.side, px, qty);
      toast(r.msg || (r.ok ? '已挂单' : '挂单失败'));
      if (r.ok) sel.qty = '';
      if (w.__bakerRender) w.__bakerRender();
      render();
      return;
    }
    if (act === 'mt-cancel') {
      var r2 = e.mt19Cancel(t.getAttribute('data-id'));
      toast(r2.msg || '已撤单');
      if (w.__bakerRender) w.__bakerRender();
      render();
      return;
    }
  }

  d.addEventListener('click', onAct, false);
  d.addEventListener('change', onAct, false);

  /* 切页签 / 推进后刷新：轻量轮询，只在本面板可见时工作 */
  function tick() {
    var pane = $('#pane-fx');
    if (pane && !pane.classList.contains('hide')) {
      var box = $('#mt19box', pane);
      if (!box || !box.innerHTML) render();
    }
  }
  /* 切到交易所页签时立即补渲染（面板会被上层重绘清空） */
  d.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-tab]') : null;
    if (!t) return;
    if (t.getAttribute('data-tab') === 'fx') setTimeout(render, 40);
  }, true);
  var _r = w.__bakerRender;
  if (_r) w.__bakerRender = function () { var v = _r.apply(this, arguments); try { render(); } catch (e) { } return v; };
  setInterval(tick, 900);
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', render); else setTimeout(render, 300);
  w.__mt19Render = render;
})(typeof window !== 'undefined' ? window : globalThis);
