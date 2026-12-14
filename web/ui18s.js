/* Baker Terminal v18.5 — 现货面板（左栏「现货」标签）
 */
(function (root) {
  'use strict';
  var D = root.BAKER_DATA18S || { GOODS: [], CONST: {} };
  var G = D.GOODS || [];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function n(v) { return (Math.round(v * 100) / 100).toLocaleString('zh-CN'); }
  function M(v) {
    if (v == null || !isFinite(v)) return '—';
    var a = Math.abs(v);
    if (a >= 1e8) return (v / 1e8).toFixed(2) + ' 亿';
    if (a >= 1e4) return (v / 1e4).toFixed(2) + ' 万';
    return n(v);
  }

  function priceRow(E, s) {
    var px = E.spot18Price(s.code);
    var prev = E.spot18Prev(s.code) || px;
    var chg = prev ? (px / prev - 1) * 100 : 0;
    var cls = chg > 0.15 ? 'up' : chg < -0.15 ? 'down' : '';
    var held = E.spot18Held(s.code);
    var avg = E.spot18Avg(s.code);
    var used = E.spot18Used(s.code);
    var cap = s.depth * (D.CONST.TURN_CAP || 4);
    return '<tr data-good="' + s.code + '">'
      + '<td><b>' + esc(s.name) + '</b><div class="sub">' + esc(s.code) + ' · ' + esc(s.cat) + ' · 单位 ' + esc(s.unit) + '</div></td>'
      + '<td class="num"><b>' + n(px) + '</b><div class="sub ' + cls + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%</div></td>'
      + '<td class="num">' + held + (held ? '<div class="sub">均价 ' + n(avg) + '</div>' : '') + '</td>'
      + '<td class="num sub">' + used + '/' + cap + '</td>'
      + '<td class="good-ops">'
      + '<input class="qin" type="number" min="1" step="1" value="1" id="sq-' + s.code + '">'
      + '<button class="btn mini" data-act="spot-buy" data-code="' + s.code + '">买入</button>'
      + '<button class="btn mini" data-act="spot-sell" data-code="' + s.code + '"' + (held ? '' : ' disabled') + '>卖出</button>'
      + '<button class="btn mini ghost" data-act="spot-toops" data-code="' + s.code + '"' + (held ? '' : ' disabled') + '>转产线</button>'
      + '</td></tr>';
  }

  function render() {
    var pane = document.querySelector('#pane-spot');
    if (!pane) return;
    var E = root.__baker || root.__E;
    if (!E || !E.spot18init) { pane.innerHTML = '<div class="secttl">现货交易</div><div class="empty">引擎未就绪</div>'; return; }
    var F = E.spot18init();
    var val = E.spot18Value();
    var realized = F.realized || 0;
    var rows = G.map(function (s) { return priceRow(E, s); }).join('');
    var log = (F.log || []).slice(-8).reverse().map(function (l) {
      return '<div class="spot-log-row"><span class="sub">第 ' + l.turn + ' 回合</span> ' + esc(l.text) + '</div>';
    }).join('') || '<div class="empty">暂无成交</div>';
    pane.innerHTML =
      '<div class="spot-head">'
      + '<div><div class="secttl">现货交易</div><div class="sub">可交割实物库存；价格锚定同品类期货现价，另加合成品自身漂移。</div></div>'
      + '<div class="spot-kpi"><div><span>库存市值</span><b>¥' + M(val) + '</b></div>'
      + '<div><span>已实现盈亏</span><b class="' + (realized >= 0 ? 'up' : 'down') + '">' + (realized >= 0 ? '+' : '') + M(realized) + '</b></div>'
      + '<div><span>累计费用</span><b>¥' + M(F.fees || 0) + '</b></div>'
      + '<div><span>可用现金</span><b>¥' + M(E.cash) + '</b></div></div>'
      + '</div>'
      + '<div class="spot-scroll"><table class="spot-tbl"><thead><tr><th>品种</th><th>现价 / 日涨跌</th><th>库存 / 均价</th><th>今日额度</th><th>操作</th></tr></thead><tbody>'
      + rows + '</tbody></table></div>'
      + '<div class="secttl" style="margin-top:12px">成交记录</div><div class="spot-log">' + log + '</div>';
  }

  function num(str) { var v = parseFloat(str); return isFinite(v) ? v : 0; }

  function act(el) {
    var E = root.__baker || root.__E;
    if (!E) return;
    var code = el.dataset.code;
    var inp = document.getElementById('sq-' + code);
    var qty = inp ? num(inp.value) : 0;
    var r;
    if (el.dataset.act === 'spot-buy') r = E.spot18Buy(code, qty);
    else if (el.dataset.act === 'spot-sell') r = E.spot18Sell(code, qty);
    else if (el.dataset.act === 'spot-toops') r = E.spot18ToOps(code, qty);
    else return;
    if (window.__toast) window.__toast(r.msg, r.ok ? 'ok' : 'warn');
    if (window.renderAll) window.renderAll();
  }

  root.BakerSpot18 = { render: render, act: act };
})(typeof window !== 'undefined' ? window : globalThis);
