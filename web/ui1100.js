/* ===== BAKER TERMINAL · v19.10 年鉴界面 ===== */
(function () {
  'use strict';
  var root = window, d = document;
  if (root.BakerAnnals1100) return;

  function E() { return root.__baker; }
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]; }); }
  function money(n) { return '¥' + Math.round(n).toLocaleString('en-US'); }

  function mount() {
    var col = d.querySelector('.col-info') || d.querySelector('.col');
    if (!col) return;
    var pane = d.getElementById('pane-annals');
    if (!pane) {
      pane = d.createElement('section');
      pane.className = 'pane hide';
      pane.id = 'pane-annals';
      col.appendChild(pane);
    }
    var tabs = col.querySelector('.tabs');
    if (tabs && !tabs.querySelector('[data-tab="annals"]')) {
      var b = d.createElement('button');
      b.type = 'button';
      b.setAttribute('data-tab', 'annals');
      b.textContent = '年鉴';
      tabs.appendChild(b);
    }
  }

  function render() {
    var pane = d.getElementById('pane-annals');
    if (!pane) return;
    var e = E(); if (!e || !e.i1100init) return;
    e.i1100init();
    var list = e.i1100List();
    var bonus = e.i1100Bonus();
    var h = '';

    h += '<div class="y1100-card"><div class="y1100-row"><b>跨局年鉴</b>' +
      '<span class="y1100-chip">' + list.length + ' 条</span>' +
      '<span class="y1100-left">下一局起始 +' + (bonus * 100).toFixed(0) + '%</span></div>' +
      '<div class="y1100-dim y1100-note">每 50 回合自动归档一条；年鉴越多，下一局起始现金越高（上限 +10%）。清空浏览器数据会一起清掉。</div>' +
      '<div class="y1100-row"><button class="y1100-btn" data-i1100="record">现在就归档</button>' +
      '<button class="y1100-btn ghost" data-i1100="export">导出 JSON</button></div></div>';

    h += '<div class="y1100-h">历史记录</div>';
    if (!list.length) h += '<div class="y1100-empty">还没有归档。玩满 50 回合会自动记第一条。</div>';
    else {
      h += '<table class="qtable small"><thead><tr><th>#</th><th>回合</th><th>净值</th><th>现金</th><th>声誉</th><th>命中率</th></tr></thead><tbody>';
      for (var i = list.length - 1; i >= 0 && i > list.length - 21; i--) {
        var r = list[i];
        h += '<tr><td class="num">' + (i + 1) + '</td><td class="num">D' + r.turn + '</td>' +
          '<td class="num">' + money(r.eq) + '</td><td class="num">' + money(r.cash) + '</td>' +
          '<td class="num">' + (r.rep == null ? '—' : r.rep) + '</td>' +
          '<td class="num">' + (r.acc == null ? '—' : (r.acc * 100).toFixed(0) + '%') + '</td></tr>';
      }
      h += '</tbody></table>';
    }

    h += '<div class="y1100-h">说明</div><div class="y1100-card y1100-note">' +
      '<div>· 归档不会中断当前局，只是留个记录</div>' +
      '<div>· 起始加成按条数线性给，5 条封顶（+10%）</div>' +
      '<div>· 这是 v20「共享世界 / NG+」的地基，先只做本地</div></div>';

    pane.innerHTML = h;
  }

  function act(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-i1100]') : null;
    if (!btn) return;
    ev.preventDefault(); ev.stopPropagation();
    var e = E(); if (!e) return;
    var kind = btn.getAttribute('data-i1100');
    if (kind === 'record') {
      var r = e.i1100Record();
      if (root.__bakerToast) { try { root.__bakerToast('已归档：净值 ' + r.eq); } catch (err) { } }
    } else if (kind === 'export') {
      try {
        var text = JSON.stringify(e.i1100List(), null, 2);
        if (root.navigator && root.navigator.clipboard) root.navigator.clipboard.writeText(text);
        if (root.__bakerToast) root.__bakerToast('已复制 ' + e.i1100List().length + ' 条年鉴到剪贴板');
      } catch (err) { }
    }
    render();
  }

  function boot() {
    mount();
    d.addEventListener('click', act, true);
    var e = E();
    if (e && e.i1100init) { try { e.i1100init(); } catch (err) { } }
    var p = d.getElementById('pane-annals');
    if (p && !p.classList.contains('hide')) render();
  }

  root.BakerAnnals1100 = { render: render, mount: mount, version: '19.10.0' };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
