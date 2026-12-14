/* BAKER TERMINAL · v9 界面：运营控制条 + 市场容量 + 外汇四币 */
(function (root) {
  'use strict';
  if (!root.BAKER_DATA9) return;
  var D9 = root.BAKER_DATA9;
  function $(s) { return document.querySelector(s); }
  function money(n) {
    var v = Math.round(n || 0);
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-¥' : '¥') + s;
  }
  function eng() { return root.__baker; }
  function toast9(msg, ok) {
    var old = document.querySelectorAll('.toast');
    for (var i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
    var d = document.createElement('div');
    d.className = 'toast ' + (ok ? 'ok' : 'bad');
    d.textContent = msg;
    document.body.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2600);
  }
  function rerender() {
    var b = document.querySelector('[data-act="mkt"][data-m="ops"]');
    if (b) b.click();
  }
  function fresh() {
    var e = eng();
    if (!e) return e;
    // 顺序很重要：op2 建在 v8 的 ops 之上，先保证 v8 已初始化
    if (e.v8init) e.v8init();
    if (e.v9init) e.v9init();
    return e;
  }

  /* ── 运营控制 + 市场容量 ── */
  function opsBar() {
    var e = fresh();
    if (!e || !e.op2) return '';
    var lev = e.op2.lev, util = e.op2.util, mode = e.op2.mode;
    var mcap = e.mcap || {}, supp = e.supply || {};
    var rows = Object.keys(mcap).map(function (k) {
      var cm = e.cm[k];
      if (!cm) return '';
      var pr = Math.min(1, supp[k] || 0);
      var px = e.opsRealPrice ? e.opsRealPrice(k, 0) : cm.spot;
      return '<tr><td>' + cm.name + '</td>'
        + '<td class="num">' + mcap[k].toLocaleString() + '</td>'
        + '<td><div class="pbar"><i style="width:' + Math.round(pr * 100) + '%"></i></div></td>'
        + '<td class="num ' + (pr > 0.5 ? 'down' : 'dim') + '">' + (pr * 100).toFixed(0) + '%</td>'
        + '<td class="num">' + px.toFixed(1) + '</td>'
        + '<td><button class="mini" data-act="ops-cap" data-c="' + k + '">开拓 +22%</button></td></tr>';
    }).join('');

    var levBtns = [0.5, 1, 1.5, 2].map(function (v) {
      return '<button class="mini' + (Math.abs(lev - v) < 0.01 ? ' on' : '') + '" data-act="ops-lev" data-v="' + v + '">' + v.toFixed(1) + '×</button>';
    }).join('');
    var utilBtns = [[0.6, '60%'], [0.8, '80%'], [1, '100%'], [1.15, '115%']].map(function (p) {
      return '<button class="mini' + (Math.abs(util - p[0]) < 0.01 ? ' on' : '') + '" data-act="ops-util" data-v="' + p[0] + '">' + p[1] + '</button>';
    }).join('');
    var modeBtns = [['spot', '随行就市'], ['hold', '囤货待涨'], ['contract', '长协锁价']].map(function (p) {
      return '<button class="mini' + (mode === p[0] ? ' on' : '') + '" data-act="ops-mode" data-v="' + p[0] + '">' + p[1] + '</button>';
    }).join('');

    return '<div class="v9card">'
      + '<div class="secttl">运营控制 <span class="dim">杠杆 / 利用率 / 销售模式 / 分红</span></div>'
      + '<div class="v9row"><span class="v9lab">资金杠杆</span>' + levBtns
      + '<span class="v9lab" style="margin-left:16px">产能利用率</span>' + utilBtns + '</div>'
      + '<div class="v9row"><span class="v9lab">销售模式</span>' + modeBtns
      + '<span class="v9lab" style="margin-left:16px">宣布派息</span>'
      + '<input id="v9-div" class="num-in" type="number" step="0.1" min="0" value="0.5"><span class="dim">元/股</span>'
      + '<button class="mini" data-act="ops-div">派息</button></div>'
      + '<div class="secttl" style="margin-top:14px">市场容量 · 出货压力 <span class="dim">出货越多价越低；开拓市场可扩容</span></div>'
      + '<table class="qtable v9tbl"><thead><tr><th>品种</th><th class="num">容量</th><th>压力</th><th class="num">%</th><th class="num">出厂价</th><th></th></tr></thead>'
      + '<tbody>' + (rows || '<tr><td colspan="6" class="dim">—</td></tr>') + '</tbody></table>'
      + '</div>';
  }

  /* ── 外汇四币 ── */
  function fxCard() {
    var e = fresh();
    if (!e || !e.fx) return '';
    var cards = e.fx.cur.map(function (c) {
      var chg = c.prev ? (c.rate / c.prev - 1) * 100 : 0;
      var hold = c.code === 'LMD' ? null : (e.fx.hold[c.code] || 0);
      return '<div class="fxc"><div class="fxn">' + c.name + ' <span class="dim">' + c.code + '</span></div>'
        + '<div class="fxr">' + (c.code === 'LMD' ? '1.0000' : c.rate.toFixed(4))
        + ' <span class="' + (chg >= 0 ? 'up' : 'down') + '">' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%</span></div>'
        + '<div class="fxm">稳定性 ' + c.st + ' · 年息 ' + (c.itr * 100).toFixed(1) + '%'
        + (hold === null ? '' : ' · 持仓 ' + hold.toFixed(1)) + '</div>'
        + '<div class="fxd">' + c.note + '</div></div>';
    }).join('');

    var opts = e.fx.cur.filter(function (c) { return c.code !== 'LMD'; })
      .map(function (c) { return '<option value="' + c.code + '">' + c.name + ' ' + c.code + '</option>'; }).join('');

    var tri = e.fxTriangle().slice(0, 6).map(function (q) {
      return '<tr><td>' + q.a + ' → ' + q.b + '</td>'
        + '<td class="num ' + (q.gap >= 0 ? 'up' : 'down') + '">' + (q.gap >= 0 ? '+' : '') + q.gap.toFixed(3) + '%</td>'
        + '<td><button class="mini" data-act="fx-arb" data-a="' + q.a + '" data-b="' + q.b + '">套利</button></td></tr>';
    }).join('');

    return '<div class="v9card">'
      + '<div class="secttl">外汇 · 四币 <span class="dim">现汇买卖 / 三角套利</span></div>'
      + '<div class="fxgrid">' + cards + '</div>'
      + '<div class="v9row"><span class="v9lab">兑换</span><select id="v9-fxc">' + opts + '</select>'
      + '<input id="v9-fxamt" class="num-in" type="number" min="1" value="10000">'
      + '<button class="mini" data-act="fx-buy">龙门币买入</button>'
      + '<button class="mini" data-act="fx-sell">卖出换龙门币</button>'
      + '<span class="v9lab" style="margin-left:16px">套利本金</span>'
      + '<input id="v9-arbamt" class="num-in" type="number" min="1" value="20000">'
      + '<button class="mini" data-act="fx-arb">按首选路径套利</button></div>'
      + '<table class="qtable v9tbl"><thead><tr><th>三角路径</th><th class="num">相对理论价偏离</th><th></th></tr></thead>'
      + '<tbody>' + (tri || '<tr><td colspan="3" class="dim">—</td></tr>') + '</tbody></table>'
      + '<div class="v9note">偏离为正说明该路径市场报价高于理论叉盘，从龙门币出发走一圈能赚；偏离为负则反向。</div>'
      + '</div>';
  }

  /* ── 注入 ── */
  function hook() {
    var U8 = root.BAKER_UI8;
    if (!U8 || !U8.opsView || U8.opsView.__v9) return;
    var orig = U8.opsView;
    var wrapped = function () {
      var tail = '';
      try { tail = fxCard(); } catch (e) { tail = ''; }
      var head = '';
      try { head = opsBar(); } catch (e) { head = ''; }
      return head + orig.apply(this, arguments) + tail;
    };
    wrapped.__v9 = 1;
    U8.opsView = wrapped;
    setTimeout(function () {
      var b = document.querySelector('[data-act="mkt"][data-m="ops"].on');
      if (b) b.click();
    }, 300);
  }

  /* ── 事件 ── */
  function num(sel, dflt) {
    var n = $(sel);
    var v = n ? Number(n.value) : NaN;
    return isFinite(v) && v > 0 ? v : dflt;
  }

  root.addEventListener('click', function (ev) {
    var t = ev.target;
    while (t && t !== document && !(t.getAttribute && t.getAttribute('data-act'))) t = t.parentNode;
    if (!t || t === document || !t.getAttribute) return;
    var act = t.getAttribute('data-act');
    var e = fresh();
    if (!e) return;
    var r = null;

    if (act === 'ops-lev') r = e.opsLeverage(Number(t.getAttribute('data-v')));
    else if (act === 'ops-util') r = e.opsUtil(Number(t.getAttribute('data-v')));
    else if (act === 'ops-mode') r = e.opsMode(t.getAttribute('data-v'));
    else if (act === 'ops-div') r = e.opsDividend(num('#v9-div', 0.5));
    else if (act === 'ops-cap') r = e.opsMarketExpand(t.getAttribute('data-c'));
    else if (act === 'fx-buy') {
      var c1 = $('#v9-fxc');
      r = e.fxTrade('LMD', c1 ? c1.value : 'FGB', num('#v9-fxamt', 10000));
    } else if (act === 'fx-sell') {
      var c2 = $('#v9-fxc');
      r = e.fxTrade(c2 ? c2.value : 'FGB', 'LMD', num('#v9-fxamt', 10000));
    } else if (act === 'fx-arb') {
      var a = t.getAttribute('data-a'), b = t.getAttribute('data-b');
      if (!a || !b) {
        var q = e.fxTriangle()[0];
        a = q.a; b = q.b;
      }
      r = e.fxArb(a, b, num('#v9-arbamt', 20000));
    } else return;

    if (r) {
      ev.preventDefault();
      ev.stopPropagation();
      toast9(r.msg || (r.ok ? '完成' : '失败'), !!r.ok);
      rerender();
    }
  }, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
  setTimeout(hook, 60);
  root.BAKER_UI9 = { opsBar: opsBar, fxCard: fxCard, hook: hook };
})(typeof window !== 'undefined' ? window : this);
