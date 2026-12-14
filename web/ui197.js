/* ===== BAKER TERMINAL · v19.7 把柄界面 ===== */
(function () {
  'use strict';
  var root = window, d = document;
  if (root.BakerDirt197) return;

  function E() { return root.__baker; }
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]; }); }
  function money(n) { return '¥' + Math.round(n).toLocaleString('en-US'); }

  function mount() {
    var col = d.querySelector('.col-info') || d.querySelector('.col');
    if (!col) return;
    var pane = d.getElementById('pane-dirt');
    if (!pane) {
      pane = d.createElement('section');
      pane.className = 'pane hide';
      pane.id = 'pane-dirt';
      col.appendChild(pane);
    }
    var tabs = col.querySelector('.tabs');
    if (tabs && !tabs.querySelector('[data-tab="dirt"]')) {
      var b = d.createElement('button');
      b.type = 'button';
      b.setAttribute('data-tab', 'dirt');
      b.textContent = '把柄';
      tabs.appendChild(b);
    }
  }

  function render() {
    var pane = d.getElementById('pane-dirt');
    if (!pane) return;
    var e = E(); if (!e || !e.i197init) return;
    var st = e.i197init();
    var risk = e.i197Risk();
    var h = '';

    h += '<div class="d197-card"><div class="d197-row"><b>风险敞口</b>' +
      '<span class="d197-chip ' + (risk > 0.3 ? 'hot' : '') + '">本回合泄漏 ' + (risk * 100).toFixed(0) + '%</span>' +
      '<span class="d197-dim">把柄 ' + st.items.length + ' 条 · 已曝光 ' + st.exposed.length + ' 次 · 审计 ' + st.audits + ' 次</span></div>' +
      '<div class="d197-bar"><i style="width:' + Math.min(100, risk * 100) + '%"></i></div>' +
      '<div class="d197-dim d197-note">热度越高越容易漏；监察值高会加速。泄漏一次：声誉 −10、监察 +8，三成概率触发审计巡视。</div></div>';

    if (e.i197AuditLocked && e.i197AuditLocked()) {
      h += '<div class="d197-alert">审计巡视中：本回合不能签合同，收买一律走不通。</div>';
    }

    h += '<div class="d197-h">在手把柄</div>';
    if (!st.items.length) h += '<div class="d197-empty">账上干净。别得意，干净通常意味着还没人开始查。</div>';
    for (var i = 0; i < st.items.length; i++) {
      var it = st.items[i];
      h += '<div class="d197-card"><div class="d197-row"><b>' + esc(it.label) + '</b>' +
        '<span class="d197-chip">热度 ' + it.heat + '</span>' +
        '<span class="d197-dim">D' + String(it.turn).padStart(2, '0') + ' 起</span>' +
        '<span class="d197-left">' + money(it.purge) + '</span></div>' +
        '<div class="d197-row"><span class="d197-dim">消档有 ' + Math.round((0.7 - it.heat * 0.03) * 100) + '% 成功率，失败热度 +2</span>' +
        '<button class="d197-btn" data-i197="purge" data-id="' + esc(it.id) + '">处理档案</button></div></div>';
    }

    h += '<div class="d197-h">曝光记录</div>';
    if (!st.exposed.length) h += '<div class="d197-empty">还没有人翻过你的账。</div>';
    else {
      h += '<div class="d197-log">';
      for (var j = st.exposed.length - 1; j >= 0; j--) {
        var x = st.exposed[j];
        h += '<div class="d197-logrow"><span class="d197-dim">D' + String(x.exposedTurn || 0).padStart(2, '0') + '</span>' + esc(x.label) + ' 被公开</div>';
      }
      h += '</div>';
    }

    h += '<div class="d197-h">把柄从哪来</div>' +
      '<div class="d197-card d197-note">' +
      '<div>· 在「情报」页买 <b>内部消息</b> → 内幕交易</div>' +
      '<div>· 在「情报」页买 <b>账目</b> 类 → 账目疑点</div>' +
      '<div>· 在「商会」页 <b>合同违约</b> → 交付纠纷</div>' +
      '<div>· 收买媒体（v17）→ 收买记录</div>' +
      '</div>';

    pane.innerHTML = h;
  }

  function act(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-i197]') : null;
    if (!btn) return;
    ev.preventDefault(); ev.stopPropagation();
    var e = E(); if (!e) return;
    if (btn.getAttribute('data-i197') === 'purge') {
      var r = e.i197Purge(btn.getAttribute('data-id'));
      if (r && r.msg && root.__bakerToast) { try { root.__bakerToast(r.msg); } catch (err) { } }
      else if (r && r.msg) { try { console.log(r.msg); } catch (err2) { } }
    }
    render();
  }

  function boot() {
    mount();
    d.addEventListener('click', act, true);
    var e = E();
    if (e && e.i197init) { try { e.i197init(); } catch (err) { } }
    var p = d.getElementById('pane-dirt');
    if (p && !p.classList.contains('hide')) render();
  }

  root.BakerDirt197 = { render: render, mount: mount, version: '19.7.0' };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
