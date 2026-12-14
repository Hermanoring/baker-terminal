/* ===== BAKER TERMINAL · v19.9 研究室界面 ===== */
(function () {
  'use strict';
  var root = window, d = document;
  if (root.BakerLab199) return;

  function E() { return root.__baker; }
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]; }); }
  function money(n) { return '¥' + Math.round(n).toLocaleString('en-US'); }

  function mount() {
    var col = d.querySelector('.col-info') || d.querySelector('.col');
    if (!col) return;
    var pane = d.getElementById('pane-lab');
    if (!pane) {
      pane = d.createElement('section');
      pane.className = 'pane hide';
      pane.id = 'pane-lab';
      col.appendChild(pane);
    }
    var tabs = col.querySelector('.tabs');
    if (tabs && !tabs.querySelector('[data-tab="lab"]')) {
      var b = d.createElement('button');
      b.type = 'button';
      b.setAttribute('data-tab', 'lab');
      b.textContent = '研究室';
      tabs.appendChild(b);
    }
  }

  function codes() {
    var e = E();
    try { return e.i196Codes ? e.i196Codes().slice(0, 10) : []; } catch (err) { return []; }
  }

  function render() {
    var pane = d.getElementById('pane-lab');
    if (!pane) return;
    var e = E(); if (!e || !e.i199init) return;
    var st = e.i199init();
    var team = e.i199Team();
    var h = '';

    h += '<div class="l199-card"><div class="l199-row"><b>研究室</b>' +
      '<span class="l199-chip">' + team.length + ' 人</span>' +
      '<span class="l199-dim">派研 ¥1,200 / 两回合　培训随等级涨价　忠诚 < 30 会被挖</span></div>' +
      '<div class="l199-dim l199-note">等级每级 +2% 预测准确率；专精品种再 +8%。忠诚每回合自然 −2。</div></div>';

    if (!team.length) {
      h += '<div class="l199-empty">还没订阅任何分析师。先去「情报」页订阅（¥6,000 / ¥9,000 / ¥14,000）。</div>';
    }

    for (var i = 0; i < team.length; i++) {
      var r = team[i];
      var busy = r.busy && r.busy > st.turn;
      h += '<div class="l199-card">' +
        '<div class="l199-row"><b>' + esc(r.name) + '</b>' +
        '<span class="l199-chip">Lv' + r.lv + '</span>' +
        (r.spec ? '<span class="l199-chip spec">专精 ' + esc(r.spec) + '</span>' : '') +
        (busy ? '<span class="l199-chip warn">调研中 D' + r.busy + '</span>' : '') +
        '<span class="l199-left">忠诚 ' + r.loyal + '</span></div>' +
        '<div class="l199-bar"><i style="width:' + r.loyal + '%"></i></div>' +
        '<div class="l199-row"><span class="l199-dim">月薪 ' + money(r.salary) + ' · 加成 +' + (e.i199Bonus(r.id, r.spec || '') * 100).toFixed(0) + '%</span></div>' +
        '<div class="l199-row">' +
        '<select class="l199-sel" data-spec="' + esc(r.id) + '">' +
        codes().map(function (c) { return '<option value="' + esc(c) + '"' + (c === r.spec ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
        '</select>' +
        '<button class="l199-btn" data-i199="send" data-id="' + esc(r.id) + '">派去调研</button>' +
        '<button class="l199-btn ghost" data-i199="train" data-id="' + esc(r.id) + '">培训</button>' +
        '<button class="l199-btn ghost" data-i199="raise" data-id="' + esc(r.id) + '">涨薪</button>' +
        '</div></div>';
    }

    h += '<div class="l199-h">研究室日志</div>';
    if (!st.log.length) h += '<div class="l199-empty">还没有记录。</div>';
    else {
      h += '<div class="l199-log">';
      for (var j = st.log.length - 1; j >= 0 && j > st.log.length - 10; j--) h += '<div class="l199-logrow">' + esc(st.log[j]) + '</div>';
      h += '</div>';
    }
    pane.innerHTML = h;
  }

  function act(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-i199]') : null;
    if (!btn) return;
    ev.preventDefault(); ev.stopPropagation();
    var e = E(); if (!e) return;
    var kind = btn.getAttribute('data-i199');
    var id = btn.getAttribute('data-id');
    var r = null;
    if (kind === 'send') {
      var sel = d.querySelector('[data-spec="' + id + '"]');
      r = e.i199Send(id, sel ? sel.value : '');
    } else if (kind === 'train') r = e.i199Train(id);
    else if (kind === 'raise') r = e.i199Raise(id);
    if (r && r.msg) { try { if (root.__bakerToast) root.__bakerToast(r.msg); } catch (err) { } }
    render();
  }

  function boot() {
    mount();
    d.addEventListener('click', act, true);
    var e = E();
    if (e && e.i199init) { try { e.i199init(); } catch (err) { } }
    var p = d.getElementById('pane-lab');
    if (p && !p.classList.contains('hide')) render();
  }

  root.BakerLab199 = { render: render, mount: mount, version: '19.9.0' };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 0);
})();
