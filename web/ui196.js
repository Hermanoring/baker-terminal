/* ===== BAKER TERMINAL · v19.6 商会界面 ===== */
(function () {
  'use strict';
  var root = window, d = document;
  if (root.BakerMch196) return;

  function E() { return root.__baker; }
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]; }); }
  function money(n) { return (n < 0 ? '-¥' : '¥') + Math.abs(Math.round(n * 100) / 100).toLocaleString('en-US'); }
  function pct(n) { return (n >= 0 ? '+' : '') + (n * 100).toFixed(2) + '%'; }

  function mount() {
    var e = E(); if (!e) return;
    var col = d.querySelector('.col-info') || d.querySelector('.col');
    if (!col) return;
    var pane = d.getElementById('pane-mch');
    if (!pane) {
      pane = d.createElement('section');
      pane.className = 'pane hide';
      pane.id = 'pane-mch';
      col.appendChild(pane);
    }
    var tabs = col.querySelector('.tabs');
    if (tabs && !tabs.querySelector('[data-tab="mch"]')) {
      var b = d.createElement('button');
      b.type = 'button';
      b.setAttribute('data-tab', 'mch');
      b.textContent = '商会';
      tabs.appendChild(b);
    }
  }

  function offerCard(o) {
    var st = E().i196;
    var isSell = o.dir === 'sell';
    var q = o.qty, p = o.their;
    return '<div class="m196-card" data-offer="' + esc(o.id) + '">' +
      '<div class="m196-row"><b>' + esc(o.dealerName) + '</b>' +
      '<span class="m196-chip">' + (isSell ? '对方要卖' : '对方要买') + '</span>' +
      '<span class="m196-dim">' + esc(o.name) + ' × ' + q + '</span>' +
      '<span class="m196-left">剩余 ' + Math.max(0, o.expire - st.turn) + ' 回合 / 可谈 ' + Math.max(0, Math.min(3, o.patience) - o.rounds) + ' 次</span></div>' +
      '<div class="m196-row m196-quote">对方开价 <b>' + p + '</b>' +
      '<span class="m196-dim">现货 ' + (o.spot0 || 0).toFixed(2) + '</span>' +
      '<span class="m196-dim">' + (isSell ? '低于此价对你有益' : '高于此价对你有益') + '</span></div>' +
      '<div class="m196-row">' +
      '<input class="m196-inp" type="number" step="0.1" value="' + (isSell ? (p * 0.985).toFixed(1) : (p * 1.015).toFixed(1)) + '" data-bid="' + esc(o.id) + '">' +
      '<button class="m196-btn" data-i196="bid" data-id="' + esc(o.id) + '">出价</button>' +
      '<button class="m196-btn ghost" data-i196="take" data-id="' + esc(o.id) + '">按对方价成交</button>' +
      '<button class="m196-btn ghost" data-i196="drop" data-id="' + esc(o.id) + '">搁置</button>' +
      '</div></div>';
  }

  function fwdRow(f, e) {
    var spot = e.i196SpotOf(f.code);
    var pnl = f.dir === 'sell' ? f.qty * (spot - f.price) : f.qty * (f.price - spot);
    return '<tr><td>' + esc(f.name) + '</td><td>' + (f.dir === 'sell' ? '买入' : '卖出') + '</td>' +
      '<td class="num">' + f.qty + '</td><td class="num">' + f.price + '</td>' +
      '<td class="num">D' + f.due + '</td>' +
      '<td class="num ' + (pnl >= 0 ? 'up' : 'down') + '">' + money(pnl) + '</td></tr>';
  }

  function render() {
    var pane = d.getElementById('pane-mch');
    if (!pane) return;
    var e = E(); if (!e || !e.i196init) return;
    var st = e.i196init();
    var h = '';

    h += '<div class="m196-card"><div class="m196-row"><b>商会声誉</b><span class="m196-chip">' + st.rep + ' / 100</span>' +
      '<span class="m196-dim">远期浮动 ' + money(e.i196ForwardPnl()) + '　合同在身 ' + st.contracts.length + '　已成交 ' + st.log.length + ' 笔</span></div>' +
      '<div class="m196-bar"><i style="width:' + st.rep + '%"></i></div>' +
      '<div class="m196-dim m196-note">名声影响议价让步与合同定金；压价会被记账，累计三次对方下次报价上浮 2%。</div></div>';

    h += '<div class="m196-h">场外报价 · 谈成即锁价，' + 8 + ' 回合后按现货差额结算</div>';
    if (!st.offers.length) h += '<div class="m196-empty">这回合没人上门。</div>';
    for (var i = 0; i < st.offers.length; i++) h += offerCard(st.offers[i]);

    h += '<div class="m196-h">在手远期</div>';
    if (!st.forwards.length) h += '<div class="m196-empty">还没有场外头寸。</div>';
    else {
      h += '<table class="qtable small"><thead><tr><th>标的</th><th>方向</th><th>数量</th><th>约定价</th><th>到期</th><th>浮动</th></tr></thead><tbody>';
      for (var j = 0; j < st.forwards.length; j++) h += fwdRow(st.forwards[j], e);
      h += '</tbody></table>';
    }

    h += '<div class="m196-h">交付合同 · 先锁销路，到期按现货交付</div>';
    var pool = e.i196Contracts();
    if (!pool.length) h += '<div class="m196-empty">暂无合同招标。</div>';
    for (var k = 0; k < pool.length; k++) {
      var c = pool[k];
      h += '<div class="m196-card"><div class="m196-row"><b>「' + esc(c.tpl) + '」</b><span class="m196-dim">' + esc(c.name) + ' × ' + c.qty + '</span>' +
        '<span class="m196-chip">D' + c.due + ' 前交付</span></div>' +
        '<div class="m196-row m196-quote">交付价 <b>' + c.price + '</b><span class="m196-dim">定金 ' + Math.round(c.qty * c.price * 0.1) + '</span>' +
        '<button class="m196-btn" data-i196="sign" data-id="' + esc(c.id) + '">签合同</button></div></div>';
    }
    if (st.contracts.length) {
      h += '<table class="qtable small"><thead><tr><th>合同</th><th>标的</th><th>数量</th><th>交付价</th><th>到期</th></tr></thead><tbody>';
      for (var m = 0; m < st.contracts.length; m++) {
        var kk = st.contracts[m];
        h += '<tr><td>' + esc(kk.tpl) + '</td><td>' + esc(kk.name) + '</td><td class="num">' + kk.qty + '</td>' +
          '<td class="num">' + kk.price + '</td><td class="num">D' + kk.due + '</td></tr>';
      }
      h += '</tbody></table>';
    }

    h += '<div class="m196-h">往来记录</div>';
    if (!st.log.length) h += '<div class="m196-empty">还没有往来。</div>';
    else {
      h += '<div class="m196-log">';
      for (var n = st.log.length - 1; n >= 0 && n > st.log.length - 12; n--) {
        h += '<div class="m196-logrow"><span class="m196-dim">D' + String(st.log[n].turn).padStart(2, '0') + '</span>' + esc(st.log[n].text) + '</div>';
      }
      h += '</div>';
    }

    pane.innerHTML = h;
  }

  function act(ev) {
    var t = ev.target;
    var btn = t && t.closest ? t.closest('[data-i196]') : null;
    if (!btn) return;
    var e = E(); if (!e) return;
    var kind = btn.getAttribute('data-i196');
    var id = btn.getAttribute('data-id');
    var res = null;
    ev.preventDefault();
    ev.stopPropagation();
    if (kind === 'bid') {
      var inp = d.querySelector('[data-bid="' + id + '"]');
      res = e.i196Bid(id, inp ? inp.value : 0);
    } else if (kind === 'take') {
      res = e.i196AcceptTheir(id);
    } else if (kind === 'drop') {
      res = e.i196Drop(id);
    } else if (kind === 'sign') {
      res = e.i196Sign(id);
    }
    if (res && res.msg) {
      if (e.toast) { try { e.toast(res.msg); } catch (err) { } }
      else if (root.__bakerToast) { try { root.__bakerToast(res.msg); } catch (err2) { } }
    }
    render();
  }

  function boot() {
    mount();
    d.addEventListener('click', act, true);
    var e = E();
    if (e && e.i196init) { try { e.i196init(); } catch (err) { } }
    var p = d.getElementById('pane-mch');
    if (p && !p.classList.contains('hide')) render();
  }

  root.BakerMch196 = { render: render, mount: mount, version: '19.6.0' };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
  root.__bakerRender196 = render;
})();
