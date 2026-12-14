/* ===== BAKER TERMINAL · v19.8 情报二级市场界面 ===== */
(function () {
  'use strict';
  var root = window, d = document;
  if (root.BakerResale198) return;

  function E() { return root.__baker; }
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]; }); }
  function money(n) { return (n < 0 ? '-¥' : '¥') + Math.abs(Math.round(n)).toLocaleString('en-US'); }

  function mount() {
    var col = d.querySelector('.col-info') || d.querySelector('.col');
    if (!col) return;
    var pane = d.getElementById('pane-resale');
    if (!pane) {
      pane = d.createElement('section');
      pane.className = 'pane hide';
      pane.id = 'pane-resale';
      col.appendChild(pane);
    }
    var tabs = col.querySelector('.tabs');
    if (tabs && !tabs.querySelector('[data-tab="resale"]')) {
      var b = d.createElement('button');
      b.type = 'button';
      b.setAttribute('data-tab', 'resale');
      b.textContent = '二级';
      tabs.appendChild(b);
    }
  }

  function render() {
    var pane = d.getElementById('pane-resale');
    if (!pane) return;
    var e = E(); if (!e || !e.i198init) return;
    var st = e.i198init();
    var stock = e.i198Stock();
    var h = '';

    h += '<div class="r198-card"><div class="r198-row"><b>同业信誉</b>' +
      '<span class="r198-chip">' + st.rep + ' / 100</span>' +
      '<span class="r198-dim">已卖出 ' + st.sold.length + ' 条 · 待复核 ' + st.pending.length + ' 条 · 伪造 ' + st.forged + ' 次 / 被识破 ' + st.busted + ' 次</span></div>' +
      '<div class="r198-bar"><i style="width:' + st.rep + '%"></i></div>' +
      '<div class="r198-dim r198-note">卖真货涨信誉；卖假货两回合内会被复核，退款并 −8。信誉越高，报价越高、伪造越不容易被识破。</div></div>';

    h += '<div class="r198-h">可转卖的情报</div>';
    if (!stock.length) h += '<div class="r198-empty">卷宗里没有可卖的条目。先去「情报」页进点货。</div>';
    for (var i = 0; i < stock.length && i < 12; i++) {
      var s = stock[i];
      var q = e.i198Quote(s.id);
      h += '<div class="r198-card"><div class="r198-row"><b>' + esc((s.text || s.title || s.id || '（无标题）').slice(0, 26)) + '</b>' +
        '<span class="r198-left">估值 ' + (q.ok ? money(q.price) : '-') + '</span></div>' +
        '<div class="r198-row"><span class="r198-dim">买方不验货，报价随同业信誉浮动</span>' +
        '<button class="r198-btn" data-i198="sell" data-id="' + esc(s.id) + '">卖出</button></div></div>';
    }

    h += '<div class="r198-h">伪造一条</div>' +
      '<div class="r198-card"><div class="r198-row"><span class="r198-dim">成本 ¥1,500，成品按行情脱手；被识破则信誉 −6、监察 +6，并留下一条把柄。</span>' +
      '<button class="r198-btn danger" data-i198="forge">伪造并出售</button></div></div>';

    h += '<div class="r198-h">卖出记录</div>';
    if (!st.sold.length) h += '<div class="r198-empty">还没有成交。</div>';
    else {
      h += '<div class="r198-log">';
      for (var j = st.sold.length - 1; j >= 0 && j > st.sold.length - 10; j--) {
        var x = st.sold[j];
        h += '<div class="r198-logrow"><span class="r198-dim">D' + String(x.turn).padStart(2, '0') + '</span>' +
          esc((x.title || '').slice(0, 18)) + '<span class="r198-gain">+' + x.price + '</span></div>';
      }
      h += '</div>';
    }

    pane.innerHTML = h;
  }

  function act(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-i198]') : null;
    if (!btn) return;
    ev.preventDefault(); ev.stopPropagation();
    var e = E(); if (!e) return;
    var r = null;
    if (btn.getAttribute('data-i198') === 'sell') r = e.i198Sell(btn.getAttribute('data-id'));
    else r = e.i198Forge();
    if (r && r.msg) { try { if (root.__bakerToast) root.__bakerToast(r.msg); } catch (err) { } }
    render();
  }

  function boot() {
    mount();
    d.addEventListener('click', act, true);
    var e = E();
    if (e && e.i198init) { try { e.i198init(); } catch (err) { } }
    var p = d.getElementById('pane-resale');
    if (p && !p.classList.contains('hide')) render();
  }

  root.BakerResale198 = { render: render, mount: mount, version: '19.8.0' };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
