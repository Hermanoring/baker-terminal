/* Baker Terminal v18.5 — 金融生态面板（左栏「交易所」）
 * 28 个品种的盘口总览 + 双边 10 档订单簿 + 现货市价/条件单。
 */
(function (root) {
  'use strict';
  var D = root.BAKER_DATA18F;

  function E() { return root.__baker; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  function M(v) {
    if (!isFinite(v)) return '—';
    if (Math.abs(v) >= 1e8) return '¥' + (v / 1e8).toFixed(2) + '亿';
    if (Math.abs(v) >= 1e4) return '¥' + (v / 1e4).toFixed(1) + '万';
    return '¥' + Math.round(v).toLocaleString('zh-CN');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function r2(v) { return (Math.round(v * 100) / 100).toLocaleString('zh-CN'); }

  var sel = 'sp:SPOT.AU';
  var timer = null;
  var note = '';
  function say(t) { note = t || ''; }

  function pane() { return document.querySelector('#pane-fx'); }
  function visible() { var p = pane(); return p && !p.classList.contains('hide') && p.offsetParent !== null; }

  function kpi(F) {
    var s = E().fx18Stats();
    return '<div class="fx-kpi">'
      + '<div><span>品种</span><b>' + s.n + '</b></div>'
      + '<div><span>总深度</span><b>' + M(s.depth) + '</b></div>'
      + '<div><span>今日成交</span><b>' + M(s.vol) + '</b></div>'
      + '<div><span>未成交单</span><b>' + s.orders.length + '</b></div>'
      + '</div>';
  }

  function moverHtml() {
    var s = E().fx18Stats();
    if (!s.movers.length) return '';
    return '<div class="fx-movers">' + s.movers.map(function (m) {
      var chg = m.prev ? (m.mid / m.prev - 1) : 0;
      return '<span class="mv" data-act="fxo-sel" data-c="' + m.code + '">' + esc(m.name)
        + ' <b class="' + (chg >= 0 ? 'up' : 'down') + '">' + (chg * 100).toFixed(2) + '%</b></span>';
    }).join('') + '</div>';
  }

  function tableHtml() {
    var e = E(), F = e.fx18init();
    var codes = Object.keys(F.by);
    var rows = codes.map(function (code) {
      var st = F.by[code], b = F.book[code];
      if (!b) return '';
      var chg = b.prev ? (b.mid / b.prev - 1) : 0;
      var senti = e.fx18Senti(st.anchor);
      var cls = D.clsLabel(st.cls);
      var bid = b.bids[0] ? b.bids[0].p : 0, ask = b.asks[0] ? b.asks[0].p : 0;
      return '<tr class="' + (code === sel ? 'on' : '') + '" data-act="fxo-sel" data-c="' + code + '">'
        + '<td><div class="nm">' + esc(st.name) + '</div><div class="sub">' + cls + ' · ' + code + '</div></td>'
        + '<td class="num">' + r2(b.mid) + '</td>'
        + '<td class="num ' + (chg >= 0 ? 'up' : 'down') + '">' + (chg * 100).toFixed(2) + '%</td>'
        + '<td class="num dim2">' + r2(bid) + '</td>'
        + '<td class="num dim2">' + r2(ask) + '</td>'
        + '<td class="num ' + (senti >= 0 ? 'up' : 'down') + '">' + (senti >= 0 ? '+' : '') + senti.toFixed(2) + '</td>'
        + '</tr>';
    }).join('');
    return '<div class="fx-scroll"><table class="fx-tbl"><thead><tr><th>品种</th><th class="num">中间价</th><th class="num">涨跌</th><th class="num">买一</th><th class="num">卖一</th><th class="num">情绪</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function bookHtml() {
    var e = E(), book = e.fx18Depth(sel, D.CONST.LEVELS);
    var st = e.fx18init().by[sel];
    if (!book || !st) return '';
    var maxQ = 1;
    book.bids.concat(book.asks).forEach(function (l) { maxQ = Math.max(maxQ, l.q); });
    function rows(levels, side) {
      var arr = levels.slice();
      if (side === 'ask') arr = arr.reverse();
      return arr.map(function (l) {
        var w = Math.max(2, Math.round(l.q / maxQ * 100));
        return '<div class="lvl ' + side + '"><span class="p">' + r2(l.p) + '</span>'
          + '<span class="bar" style="width:' + w + '%"></span>'
          + '<span class="q">' + Math.round(l.q) + '</span></div>';
      }).join('');
    }
    return '<div class="fx-book">'
      + '<div class="bk-head"><b>' + esc(st.name) + '</b><span class="sub">' + D.clsLabel(st.cls) + ' · 中价 ' + r2(book.mid) + ' · 价差 ' + r2(book.spread) + '</span></div>'
      + '<div class="bk-asks">' + rows(book.asks, 'ask') + '</div>'
      + '<div class="bk-mid">' + r2(book.mid) + '</div>'
      + '<div class="bk-bids">' + rows(book.bids, 'bid') + '</div>'
      + '</div>';
  }

  function tradeHtml() {
    var e = E(), F = e.fx18init();
    var st = F.by[sel];
    if (!st) return '';
    var isSp = st.cls === 'sp';
    var held = isSp ? e.spot18Held(st.tradeCode) : 0;
    var gd = isSp && root.BAKER_DATA18S ? (root.BAKER_DATA18S.GOODS.filter(function (g) { return g.code === st.tradeCode; })[0] || {}) : {};
    var orders = F.orders.filter(function (o) { return o.state === 'open'; });
    return '<div class="fx-trade">'
      + '<div class="tr-row"><span class="sub">' + (isSp ? ('库存 ' + held + ' ' + (gd.unit || '单位')) : '该品种只观察，交易请回原面板') + '</span></div>'
      + (isSp ? '<div class="tr-row"><label>数量<input id="fx-qty" class="qin" value="10"></label>'
        + '<button class="btn mini" data-act="fxo-buy">市价买</button>'
        + '<button class="btn mini ghost" data-act="fxo-sell">市价卖</button></div>'
        + '<div class="tr-row"><label>到价<input id="fx-px" class="qin" value="' + Math.round(e.fx18Price(sel) * 100) / 100 + '"></label>'
        + '<button class="btn mini" data-act="fxo-limit" data-side="buy">条件买</button>'
        + '<button class="btn mini ghost" data-act="fxo-limit" data-side="sell">条件卖</button></div>' : '')
      + (orders.length ? '<div class="fx-orders">' + orders.map(function (o) {
        return '<div class="fo-row"><span>' + esc(o.name) + '</span><span class="' + (o.side === 'buy' ? 'up' : 'down') + '">' + (o.side === 'buy' ? '买' : '卖') + ' ' + o.qty + ' @' + r2(o.px) + '</span>'
          + '<button class="btn mini ghost" data-act="fxo-cancel" data-id="' + o.id + '">撤</button></div>';
      }).join('') + '</div>' : '')
      + '</div>';
  }

  function shell() {
    var e = E(); if (!e) return;
    var F = e.fx18init();
    if (!F.by[sel]) sel = 'sp:' + sel.replace(/^sp:/, '');
    var p = pane(); if (!p) return;
    p.innerHTML = '<div class="secttl">金融生态 · 订单簿</div>'
      + kpi() + moverHtml() + tableHtml() + bookHtml() + tradeHtml()
      + (note ? '<div class="fx-msg">' + esc(note) + '</div>' : '')
      + '<div class="fx-note">盘口由媒体情绪与资金流驱动；玩家吃单消耗档位并推动中价，日终按 2% 上限回写官方价，大额成交会被媒体写成盘面新闻。</div>';
  }

  function render() {
    var p = pane(); if (!p) return;
    if (!p.dataset.ready) { shell(); p.dataset.ready = '1'; }
    else {
      /* 局部刷新：数字变了就整体重绘（28 行，开销可接受） */
      var y = p.scrollTop;
      shell();
      p.scrollTop = y;
    }
    if (!timer) timer = setInterval(function () { if (visible()) render(); }, 1500);
  }

  function act(el) {
    var a = el.dataset.act, e = E(); if (!e) return;
    if (a === 'fxo-sel') { sel = el.dataset.c; render(); return; }
    if (a === 'fxo-cancel') { var r = e.fx18Cancel(el.dataset.id); say(r.msg); render(); return; }
    if (a === 'fxo-buy' || a === 'fxo-sell') {
      var qty = parseInt((document.getElementById('fx-qty') || {}).value, 10) || 0;
      var stt = e.fx18init().by[sel] || {};
      var tc = stt.tradeCode || sel;
      var rr = a === 'fxo-buy' ? e.spot18Buy(tc, qty) : e.spot18Sell(tc, qty);
      say(rr.msg);
      if (root.__bakerRender) root.__bakerRender();
      render(); return;
    }
    if (a === 'fxo-limit') {
      var q2 = parseInt((document.getElementById('fx-qty') || {}).value, 10) || 0;
      var px = parseFloat((document.getElementById('fx-px') || {}).value) || 0;
      var ro = e.fx18Order(sel, el.dataset.side, px, q2);
      say(ro.msg);
      render(); return;
    }
  }

  root.BakerFx18 = { render: render, act: act, select: function (c) { sel = c; } };
})(typeof window !== 'undefined' ? window : globalThis);
