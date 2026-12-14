/* BAKER TERMINAL · v19.0 城市面板（左栏「城市」页） */
(function (root) {
  'use strict';
  var w = root, D = root.BAKER_DATA19 || {};
  function E() { return w.__baker; }
  function money(v) { return (v < 0 ? '-' : '') + Math.abs(Math.round(v || 0)).toLocaleString(); }

  function render(el) {
    el = el || document.getElementById('pane-city');
    if (!el) return;
    var e = E();
    if (!e || !e.ops19world) { el.innerHTML = '<div class="v19-empty">城市经济未就绪：当前存档不是 v19 入口。</div>'; return; }
    var wd = e.ops19world();
    var tot = wd.total;
    var html = '<div class="v19-head"><b>城市经济</b><span>' + wd.rows.length + ' 城 · 需求 / 拥堵 / 库存 / 仓储 / 保险 / 港口</span></div>';
    html += '<div class="v19-total">累计 · 仓储+拥堵+保费 ' + money(tot.store + tot.cong + tot.ins)
      + ' ｜ 货损自担 ' + money(tot.loss) + ' ｜ 消化 ' + Math.round(tot.cons) + ' 单位 ｜ 港口事件 ' + tot.port + ' 次</div>';
    html += '<div class="v19-grid">';
    wd.rows.forEach(function (c) {
      var dcls = c.demand >= 1.1 ? 'up' : (c.demand < 0.8 ? 'downv' : '');
      html += '<div class="v19-card' + (c.down ? ' down' : '') + '">'
        + '<div class="v19-city"><b>' + c.name + '</b><span>' + c.tag + ' · 人口 ' + c.pop.toFixed(2) + ' · 容量 ' + c.cap + '</span>' + (c.port ? '<i>港</i>' : '') + '</div>'
        + '<div class="v19-row"><span>需求指数</span><b class="' + dcls + '">' + c.demand.toFixed(2) + '</b></div>'
        + '<div class="v19-row"><span>拥堵</span><b>' + c.cong + '%</b></div>'
        + '<div class="v19-row"><span>在库 / 免费仓</span><b>' + c.stock + ' / ' + c.free + '</b></div>'
        + '<div class="v19-row"><span>上回合消耗</span><b>' + c.lastCons + '</b></div>'
        + '<div class="v19-row"><span>上回合费用</span><b>' + money(c.lastFee) + '</b></div>'
        + '<div class="v19-row"><span>保险</span><b>' + (c.ins ? '已投保 ' + money(c.prem) + '/回合' : '未投保') + '</b></div>'
        + (c.down ? '<div class="v19-down">停航 ' + c.down + ' 回合</div>' : '')
        + '<button class="v19-btn" data-act="city-ins" data-city="' + c.id + '">' + (c.ins ? '退保' : '投保') + '</button>'
        + '</div>';
    });
    html += '</div>';
    el.innerHTML = html;
  }

  function act(el) {
    var a = el && el.getAttribute('data-act');
    if (!a) return;
    var e = E();
    if (!e) return;
    if (a === 'city-ins') {
      var id = el.getAttribute('data-city');
      var r = e.ops19ToggleIns ? e.ops19ToggleIns(id) : { ok: false };
      if (r && !r.ok && w.toast) w.toast(r.msg || '操作失败', 'bad');
      render(document.getElementById('pane-city'));
      if (w.renderAll) { try { w.renderAll(); } catch (err) { } }
    }
  }

  w.BakerCity19 = { render: render, act: act, version: '19.0.0' };
})(typeof window !== 'undefined' ? window : globalThis);
