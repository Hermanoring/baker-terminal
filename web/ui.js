/* Baker Terminal v3 — UI 层：K 线、股票、渠道、存档 */
(function () {
  'use strict';
  var D = window.BAKER_DATA;
  var C = window.BakerConst;
  var QS = new URLSearchParams(location.search);
  var legacy = QS.get('mode');
  var isComplex = legacy === 'complex';
  var seat = legacy === 'multi' ? 'multi' : (QS.get('seat') === 'multi' ? 'multi' : 'solo');
  var mode = isComplex ? 'complex' : 'simple';

  var E = new BakerEngine(mode, Math.floor(Math.random() * 1e6), seat);
  window.__baker = E;   // 调试句柄
  window.__bakerRender = renderAll;   // v10 供调试面板刷新
  /* v19.19：外部（事件盘/设置/消息中心）切板块；renderMarket 是唯一入口 */
  window.__bakerSetMkt = function (m) {
    state.mkt = m;
    renderMarket();
    requestAnimationFrame(function () { drawChart(); drawEquity(); });
  };
  // v7 实验入口：实时推进 + 本地叙事引擎
  var RT = QS.get('rt') === '1';
  E.narrMode = QS.get('narr') === 'L1' ? 'L1' : 'L1+';
  var rt = { on: RT, paused: false, speed: 1, timer: null, base: 5000 };
  window.__rt = rt;   // v18.2 实时浮动控制需要

  var UP = '#ff6b6b', DOWN = '#3ddc97';

  var state = {
    sel: 'TSE.GLD',
    selStock: 'RHODES',
    mkt: 'fut',
    tabInfo: 'news',
    tabSide: 'pos',
    contract: '',
    arQuery: '',
    arKind: '',
    view: 'candle',
    ma: 5,
    ov: { fut: true, pos: true, ev: true, vol: true },
    hover: null,
    fcDir: 1,
    ordType: 'market',
    ordPrice: null,
    verifyNews: null,
    arbNear: 10,
    arbFar: 20
  };
  state.contract = state.sel + '-D10';

  /* ───────── 工具 ───────── */
  function $(s) { return document.querySelector(s); }
  function money(n) { var v = Math.round(n); return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('en-US'); }
  /* 表格内用的紧凑金额：¥1,234,567 → ¥123.5万，保证窄屏不挤掉操作按钮 */
  function moneyShort(n) {
    var v = Math.round(n || 0), a = Math.abs(v), s = v < 0 ? '-¥' : '¥';
    if (a >= 1e8) return s + (a / 1e8).toFixed(2) + '亿';
    if (a >= 1e6) return s + (a / 1e4).toFixed(0) + '万';
    if (a >= 1e4) return s + (a / 1e4).toFixed(1) + '万';
    return s + a.toLocaleString('en-US');
  }
  function pct(n, d) { return (n >= 0 ? '+' : '') + (n * 100).toFixed(d === undefined ? 2 : d) + '%'; }
  function cls(n) { return n > 0 ? 'up' : n < 0 ? 'down' : 'flat'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function instOf() { return state.mkt === 'stk' ? 'STK.' + state.selStock : state.sel; }

  function toast(msg, kind) {
    document.querySelectorAll('.toast').forEach(function (n) { n.remove(); });
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.classList.add('fade'); }, 1700);
    setTimeout(function () { el.remove(); }, 2300);
  }

  /* ───────── v18.1 存档：模式分流 + 自动裁剪 + 配额兜底 ───────── */
  var saveWarned = false, saveTimer = 0;
  function sKey(slot) {
    return window.BakerSave ? BakerSave.key(slot) : 'baker.' + slot;
  }
  function saveNow() {
    if (!window.BakerSave || !E) return;
    var r = BakerSave.write('auto', E.serialize());
    if (!r.ok && !saveWarned) {
      saveWarned = true;
      toast('自动存档失败：' + r.error + '。本局仍可继续，但刷新会丢失进度', 'bad');
    }
  }
  /* 常规一局里每 5 天落一次盘，并延迟到点击间隙执行，避免长局 serialize 卡手 */
  function autosave(force) {
    if (!window.BakerSave) {
      try { localStorage.setItem('baker.auto', E.serialize()); } catch (e) { }
      return;
    }
    if (!force && (E.turn % 5)) return;
    if (saveTimer) { if (!force) return; clearTimeout(saveTimer); saveTimer = 0; }
    saveTimer = setTimeout(saveNow, force ? 0 : 220);
  }
  window.addEventListener('pagehide', function () { try { if (window.BakerSave && E) BakerSave.write('auto', E.serialize()); } catch (e) { } });
  /* 供 v18.3 运营板块等扩展层调用 */
  window.__autosave = autosave;
  window.__toast = toast;
  window.__renderAll = renderAll;

  /* 委托类型 + 价格 + 盘口 */
  function ordRow(bid, ask) {
    var t = state.ordType || 'market';
    var val = state.ordPrice != null ? state.ordPrice : (t === 'limit' ? bid : ask);
    return '<div class="trow"><label>委托</label>'
      + '<select id="ord-type" data-bid="' + bid.toFixed(2) + '" data-ask="' + ask.toFixed(2) + '">'
      + '<option value="market"' + (t === 'market' ? ' selected' : '') + '>市价单（吃单成交）</option>'
      + '<option value="limit"' + (t === 'limit' ? ' selected' : '') + '>限价单（挂单等成交）</option>'
      + '<option value="stop"' + (t === 'stop' ? ' selected' : '') + '>止损单（触价成交）</option>'
      + '</select>'
      + '<input id="ord-price" type="number" step="0.1" value="' + Number(val).toFixed(1) + '"' + (t === 'market' ? ' disabled' : '') + '>'
      + '<span class="dim">买一 <b>' + bid.toFixed(2) + '</b> / 卖一 <b>' + ask.toFixed(2) + '</b> · 价差 ' + (ask - bid).toFixed(2) + '</span></div>';
  }


  function renderTop() {
    var eq = E.equity(), ret = eq / E.startCash - 1, sus = E.susTotal();
    var susLv = sus >= 300 ? 'dead' : sus >= 200 ? 'bad' : sus >= 100 ? 'warn' : 'ok';
    $('#mode-badge').textContent = (E.complex ? '复杂模式' : '简易模式') + ' · ' + (E.mode === 'multi' ? '多人席位' : '单人剧情');
    $('#mode-badge').className = 'sub ' + (E.mode === 'multi' ? 'multi' : 'solo');
    var extra = '';
    if (E.complex) {
      var ix = E.index || { val: 1000, prev: 1000 };
      extra += '<div class="st"><label>泰拉指数</label><b>' + ix.val.toFixed(1) + '<i> ' + pct(ix.val / (ix.prev || ix.val) - 1, 2) + '</i></b></div>'
        + '<div class="st"><label>政策利率</label><b>' + (E.macro.rate * 100).toFixed(2) + '%</b></div>'
        + '<div class="st"><label>需求</label><b>' + E.macro.demand.toFixed(0) + '</b></div>'
        + '<div class="st"><label>情绪</label><b class="' + (E.mood.idx >= 50 ? 'up' : 'down') + '">' + E.mood.idx.toFixed(0) + '</b></div>';
    }
    $('#stats').innerHTML = ''
      + '<div class="st"><label>回合</label><b>D' + String(Math.min(E.turn, E.maxTurn)).padStart(2, '0') + '<i>/' + (E.endless ? '∞' : 30) + '</i></b></div>'
      + '<div class="st"><label>现金</label><b>' + money(E.cash) + '</b></div>'
      + '<div class="st"><label>净值</label><b>' + money(eq) + '</b><em class="' + cls(ret) + '">' + pct(ret, 1) + '</em></div>'
      + '<div class="st"><label>知名度</label><b>' + Math.round(E.fame) + '</b></div>'
      + '<div class="st"><label>渠道</label><b>L' + E.channels.lv + '</b></div>'
      + extra
      + (E.frozenLeft && E.frozenLeft() > 0 ? '<div class="st sus-bad"><label>禁入</label><b>' + E.frozenLeft() + '<i>回合</i></b></div>' : '')
      + '<div class="st sus-' + susLv + '"><label>监察值</label><b>' + sus + '<i>/300</i></b></div>';
  }

  /* ───────── 市场：K 线 + 行情表 + 交易台 ───────── */
  /* 关注按钮：行情表每行一个，点 + 加入消息中心关注（再点为取消） */
  function watchBtn(code) {
    var S = window.BAKER_ALERTS;
    var on = !!(S && S.watch && S.watch.indexOf(code) >= 0);
    return '<button class="wadd' + (on ? ' on' : '') + '" data-act="watchadd" data-code="' + code + '"'
      + ' title="' + (on ? '取消关注' : '加入关注') + '">' + (on ? '★' : '+') + '</button>';
  }

  function renderMarket() {
    var isStk = state.mkt === 'stk';
    var isArb = state.mkt === 'arb' && E.complex;
    var isOps = state.mkt === 'ops';
    var isFund = state.mkt === 'fund';
    var isBin = state.mkt === 'bin' && E.complex && !!window.__bakerBinView;
    var head = '<div class="mktabs">'
      + '<button class="' + (!isStk && !isArb && !isOps && !isFund && !isBin ? 'on' : '') + '" data-act="mkt" data-m="fut">期货 · 商品</button>'
      + '<button class="' + (isStk ? 'on' : '') + '" data-act="mkt" data-m="stk">股票 · 公司</button>'
      + (E.complex ? '<button class="' + (isArb ? 'on' : '') + '" data-act="mkt" data-m="arb">跨期套利</button>' : '')
      + '<button class="' + (isFund ? 'on' : '') + '" data-act="mkt" data-m="fund">基金 · 代币</button>'
      + (E.complex && window.__bakerBinView ? '<button class="' + (isBin ? 'on' : '') + '" data-act="mkt" data-m="bin">事件盘</button>' : '')
      + '<button class="' + (isOps ? 'on' : '') + '" data-act="mkt" data-m="ops">经营 · 产线</button>'
      + '</div>';

    if (isBin) {
      $('#pane-market').innerHTML = head + '<div class="v16-wrap" id="v16-bin">' + window.__bakerBinView(E) + '</div>';
      requestAnimationFrame(drawEquity);
      return;
    }

    if (isOps || isFund) {

      var v8 = window.BAKER_UI8;
      $('#pane-market').innerHTML = head + (v8 ? (isOps ? v8.opsView() : v8.fundView()) : '');
      requestAnimationFrame(drawEquity);
      return;
    }

    if (isArb) {
      $('#pane-market').innerHTML = head + arbView();
      requestAnimationFrame(drawEquity);
      return;
    }

    var q = E.quotes();
    var selQ = q.filter(function (x) { return x.code === state.sel; })[0] || q[0];
    var st = E.stk[state.selStock] || null;
    var title = isStk
      ? '<b>' + st.name + '</b> <span class="mono dim">STK.' + st.code + '</span> · ' + st.sector
      : '<b>' + selQ.name + '</b> <span class="mono dim">' + selQ.code + '</span> · ' + (state.sel.split('.')[0] === 'TSE' ? '泰拉' : '塔卫二');

    var ovRow = '<div class="ovrow">'
      + '<span class="ovl">视图</span>'
      + '<button class="chip ' + (state.view === 'candle' ? 'on' : '') + '" data-act="view" data-v="candle">K线</button>'
      + '<button class="chip ' + (state.view === 'line' ? 'on' : '') + '" data-act="view" data-v="line">分时</button>'
      + '<span class="ovl">均线</span>'
      + [0, 5, 10, 20].map(function (n) {
        return '<button class="chip ' + (state.ma === n ? 'on' : '') + '" data-act="ma" data-n="' + n + '">' + (n ? 'MA' + n : '关') + '</button>';
      }).join('')
      + '<span class="ovl">叠加</span>'
      + (isStk ? '' : '<button class="chip ' + (state.ov.fut ? 'on' : '') + '" data-act="ov" data-k="fut">期货</button>')
      + '<button class="chip ' + (state.ov.pos ? 'on' : '') + '" data-act="ov" data-k="pos">持仓线</button>'
      + '<button class="chip ' + (state.ov.ev ? 'on' : '') + '" data-act="ov" data-k="ev">事件</button>'
      + '<button class="chip ' + (state.ov.vol ? 'on' : '') + '" data-act="ov" data-k="vol">成交量</button>'
      + '</div>';

    var table, ticket;

    if (isStk) {
      var sq = E.stockQuotes();
      table = '<table class="qtable"><thead><tr><th>代码</th><th>公司</th><th>现价</th><th>涨跌</th><th>PE</th><th>市值(亿)</th><th>持有</th></tr></thead><tbody>'
        + sq.map(function (x) {
          var held = E.positions.filter(function (p) { return p.kind === 'stock' && p.code === x.code; })
            .reduce(function (a, p) { return a + p.lots * p.dir; }, 0);
          var wOn = !!(window.BAKER_ALERTS && window.BAKER_ALERTS.watch && window.BAKER_ALERTS.watch.indexOf('STK.' + x.code) >= 0);
          return '<tr data-act="selstk" data-code="' + x.code + '" class="' + (x.code === state.selStock ? 'sel' : '') + (wOn ? ' watched' : '') + '">'
            + '<td class="mono">' + x.inst + watchBtn('STK.' + x.code) + '</td><td>' + x.name + '</td>'
            + '<td class="num">' + x.price.toFixed(2) + '</td>'
            + '<td class="num ' + cls(x.chg) + '">' + pct(x.chg, 2) + '</td>'
            + '<td class="num">' + x.pe.toFixed(1) + '</td>'
            + '<td class="num">' + x.mcap.toFixed(0) + '</td>'
            + '<td class="num dim">' + (held ? (held > 0 ? '+' : '') + held + '手' : '—') + '</td></tr>';
        }).join('') + '</tbody></table>';

      var lotsEl = $('#inp-lots');
      var lots = lotsEl ? Math.max(1, parseInt(lotsEl.value, 10) || 1) : 1;
      var estM = st.price * lots * C.STOCK_UNIT * C.STOCK_MARGIN;
      var halfS = Math.max(0.02, st.price * 0.0008);
      ticket = '<div class="ticket">'
        + '<div class="trow"><label>公司</label><select id="sel-stock">'
        + sq.map(function (x) { return '<option value="' + x.code + '"' + (x.code === state.selStock ? ' selected' : '') + '>' + x.inst + ' ' + x.name + ' @' + x.price.toFixed(2) + '</option>'; }).join('')
        + '</select></div>'
        + '<div class="trow"><label>手数</label><input id="inp-lots" type="number" min="1" max="500" value="' + lots + '">'
        + '<span class="dim" id="est">1 手 = 100 股 · 保证金约 ' + money(estM) + ' · 费率 ' + (C.STOCK_FEE * 100).toFixed(2) + '%</span></div>'
        + ordRow(st.price - halfS, st.price + halfS)
        + '<div class="trow btns"><button class="buy" data-act="trade" data-dir="1">买多 BUY</button>'
        + '<button class="sell" data-act="trade" data-dir="-1">卖空 SELL</button></div></div>';
    } else {
      var rows = q.map(function (x) {
        var ch = x.prev ? (x.spot / x.prev - 1) : 0;
        var held = E.positions.filter(function (p) { return p.kind !== 'stock' && p.code === x.code; })
          .reduce(function (a, p) { return a + p.lots * p.dir; }, 0);
        var wOn = !!(window.BAKER_ALERTS && window.BAKER_ALERTS.watch && window.BAKER_ALERTS.watch.indexOf(x.code) >= 0);
        return '<tr data-act="select" data-code="' + x.code + '" class="' + (x.code === state.sel ? 'sel' : '') + (wOn ? ' watched' : '') + '">'
          + '<td class="mono">' + x.code + watchBtn(x.code) + '</td>'
          + '<td>' + x.name + (held ? ' <span class="held" title="净持仓（手）">' + (held > 0 ? '+' : '') + held + '手</span>' : '') + '</td>'
          + '<td class="num">' + x.spot.toFixed(1) + '</td>'
          + '<td class="num ' + cls(ch) + '">' + pct(ch, 2) + '</td>'
          + [10, 20, 30].map(function (e) { return '<td class="num fut">' + (x.f[e] ? x.f[e].toFixed(1) : '—') + '</td>'; }).join('')
          + '</tr>';
      }).join('');
      table = '<table class="qtable"><thead><tr><th>代码</th><th>品种</th><th>现货</th><th>涨跌</th><th>D10</th><th>D20</th><th>D30</th></tr></thead><tbody>' + rows + '</tbody></table>';

      var exps = (E.exps || C.EXPIRIES).filter(function (e) { return e > E.turn; });
      if (!exps.length) { exps = []; }
      if (exps.length && !exps.some(function (e) { return state.contract === state.sel + '-D' + e; })) {
        state.contract = state.sel + '-D' + exps[0];
      }
      var opts = exps.map(function (e) {
        var code = state.sel + '-D' + e;
        return '<option value="' + code + '"' + (code === state.contract ? ' selected' : '') + '>' + code + ' @ ' + E.future(state.sel, e).toFixed(1) + '</option>';
      }).join('');
      var lotsEl2 = $('#inp-lots');
      var lots2 = lotsEl2 ? Math.max(1, parseInt(lotsEl2.value, 10) || 5) : 5;
      var selExp = exps.length ? exps[0] : 0;
      exps.forEach(function (e) { if (state.contract === state.sel + '-D' + e) selExp = e; });
      var bkF = E.book(state.sel, selExp || 0);
      var estM2 = exps.length ? E.future(state.sel, selExp) * lots2 * C.UNIT * C.MARGIN : 0;
      ticket = '<div class="ticket">'
        + '<div class="trow"><label>合约</label><select id="sel-contract">' + (opts || '<option value="">无可用合约</option>') + '</select></div>'
        + '<div class="trow"><label>手数</label><input id="inp-lots" type="number" min="1" max="40" value="' + lots2 + '">'
        + '<span class="dim" id="est">保证金约 ' + money(estM2) + ' · 费率 ' + (C.FEE * 100).toFixed(2) + '%</span></div>'
        + ordRow(bkF.bid, bkF.ask)
        + '<div class="trow btns"><button class="buy" data-act="trade" data-dir="1">做多 BUY</button>'
        + '<button class="sell" data-act="trade" data-dir="-1">做空 SELL</button></div></div>';
    }

    $('#pane-market').innerHTML = head
      + '<div class="chart-wrap"><div class="ctitle">' + title + '</div>' + ovRow + '<canvas id="cv-price"></canvas></div>'
      + table
      + ticket
      + '<div class="chart-wrap mini"><div class="ctitle">净值曲线</div><canvas id="cv-eq"></canvas></div>';
  }

  /* ───────── 跨期套利台 ───────── */
  function arbView() {
    var rows = E.quotes().map(function (x) {
      var sp = E.spreadQuote(x.code);
      if (!sp) return '';
      var dev = sp.spread - sp.mean;
      var sig = sp.rank > 0.72 ? '偏高·反套' : sp.rank < 0.28 ? '偏低·正套' : '中性';
      return '<tr data-act="select" data-code="' + x.code + '" class="' + (x.code === state.sel ? 'sel' : '') + '">'
        + '<td class="mono">' + x.code + '</td><td>' + x.name + '</td>'
        + '<td class="num">' + sp.near.toFixed(1) + '</td><td class="num">' + sp.far.toFixed(1) + '</td>'
        + '<td class="num">' + sp.spread.toFixed(1) + '</td>'
        + '<td class="num ' + cls(dev) + '">' + (dev >= 0 ? '+' : '') + dev.toFixed(1) + '</td>'
        + '<td class="num">' + (sp.rank * 100).toFixed(0) + '%</td>'
        + '<td class="num dim">' + sig + '</td></tr>';
    }).join('');
    var sp = E.spreadQuote(state.sel) || { near: 0, far: 0, spread: 0, mean: 0, rank: 0.5 };
    var hist = (E.spreadHist && E.spreadHist[state.sel]) || [];
    var lotsEl = $('#arb-lots');
    var lots = lotsEl ? Math.max(1, parseInt(lotsEl.value, 10) || 5) : 5;
    var fa = E.future(state.sel, 10), fb = E.future(state.sel, 20);
    var margin = (fa + fb) * lots * C.UNIT * C.MARGIN * 0.45;
    var open = E.positions.filter(function (p) { return p.kind === 'spread'; });
    return '<div class="chart-wrap"><div class="ctitle"><b>跨期套利台</b> <span class="mono dim">' + state.sel
      + '</span> · D10 / D20 · 价差历史 ' + hist.length + ' 点</div>'
      + '<div class="ovrow"><span class="ovl">当前价差</span><b class="mono">' + sp.spread.toFixed(1)
      + '</b><span class="ovl">均值</span><span class="mono">' + sp.mean.toFixed(1)
      + '</span><span class="ovl">偏离</span><span class="mono ' + cls(sp.spread - sp.mean) + '">'
      + (sp.spread - sp.mean >= 0 ? '+' : '') + (sp.spread - sp.mean).toFixed(1) + '</span>'
      + '<span class="ovl">分位</span><span class="mono">' + (sp.rank * 100).toFixed(0) + '%</span></div></div>'
      + '<table class="qtable"><thead><tr><th>代码</th><th>品种</th><th>D10</th><th>D20</th><th>价差</th><th>偏离均值</th><th>历史分位</th><th>信号</th></tr></thead><tbody>'
      + rows + '</tbody></table>'
      + (open.length ? '<div class="tblwrap"><table class="qtable small act-tbl"><thead><tr><th>套利仓</th><th>组合</th><th>方向</th><th>手</th><th>开仓价差</th><th>浮动</th><th class="act"></th></tr></thead><tbody>'
        + open.map(function (p) {
          var v = E.spreadValue(p);
          return '<tr><td class="mono">' + p.id + '</td><td>' + p.code + ' D' + p.legs.near + '/D' + p.legs.far + '</td>'
            + '<td>' + (p.legs.dir > 0 ? '正套' : '反套') + '</td><td class="num">' + p.lots + '</td>'
            + '<td class="num">' + p.entry.toFixed(1) + '</td>'
            + '<td class="num ' + cls(v) + '" title="' + money(v) + '">' + moneyShort(v) + '</td>'
            + '<td class="act"><button class="mini" data-act="close" data-id="' + p.id + '">平仓</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '')
      + '<div class="ticket">'
      + '<div class="trow"><label>手数</label><input id="arb-lots" type="number" min="1" max="40" value="' + lots + '">'
      + '<span class="dim" id="est">保证金约 ' + money(margin) + ' · 双边佣金 · 价差优惠 45%</span></div>'
      + '<div class="trow btns"><button class="buy" data-act="arb" data-dir="1">正套 买近卖远</button>'
      + '<button class="sell" data-act="arb" data-dir="-1">反套 买远卖近</button></div></div>'
      + '<div class="chart-wrap mini"><div class="ctitle">净值曲线</div><canvas id="cv-eq"></canvas></div>';
  }

  /* ───────── 宏观 · 传导链 ───────── */
  function renderMacro() {
    var m = E.macro, self = E;
    var ch = E.chainVals();
    var kv = function (l, v, c) { return '<div class="kv"><span>' + l + '</span><b class="' + (c || '') + '">' + v + '</b></div>'; };
    var head = '<div class="secttl">宏观状态 · D' + E.turn + '</div>'
      + '<div class="macrogrid">'
      + '<div class="mg"><label>政策利率</label><b>' + (m.rate * 100).toFixed(2) + '%</b></div>'
      + '<div class="mg"><label>信用利差</label><b>' + (m.credit * 10000).toFixed(0) + 'bp</b></div>'
      + '<div class="mg"><label>通胀 CPI</label><b>' + (m.cpi * 100).toFixed(1) + '%</b></div>'
      + '<div class="mg"><label>制造业 PMI</label><b>' + m.pmi.toFixed(1) + '</b></div>'
      + '<div class="mg"><label>需求指数</label><b>' + m.demand.toFixed(0) + '</b></div>'
      + '<div class="mg"><label>流动性</label><b>' + m.liquidity.toFixed(0) + '</b></div>'
      + '</div>';

    var chain = '<div class="secttl">价值传导链</div><div class="chain">'
      + '<div class="cnode"><span>政策利率</span><b>' + (ch.rate * 100).toFixed(2) + '%</b></div>'
      + '<div class="cedge">＋信用利差</div>'
      + '<div class="cnode"><span>资金成本</span><b>' + (ch.funding * 100).toFixed(2) + '%</b></div>'
      + '<div class="cedge">＋风险溢价</div>'
      + '<div class="cnode"><span>贴现率</span><b>' + (ch.discount * 100).toFixed(2) + '%</b></div>'
      + '<div class="cedge">贴现率↑ 估值↓</div>'
      + '<div class="cnode"><span>市场估值</span><b>' + ch.valuation.toFixed(1) + '×</b></div>'
      + '<div class="cedge">× EPS = 股价</div>'
      + '<div class="cnode"><span>持有多头成本</span><b>' + (ch.carry * 100).toFixed(2) + '%</b></div>'
      + '<div class="cedge">成本进基差</div>'
      + '<div class="cnode"><span>需求指数</span><b>' + ch.demand.toFixed(0) + '</b></div>'
      + '<div class="cedge">拉动 / 库存压制</div>'
      + '<div class="cnode"><span>库销比</span><b>' + ch.stock.toFixed(2) + '×</b></div>'
      + '<div class="cedge">→ 现货中枢</div>'
      + '<div class="cnode"><span>现货中枢</span><b>' + ch.spot.toFixed(0) + '</b></div>'
      + '<div class="cedge">→ 近月基差</div>'
      + '<div class="cnode"><span>近月基差</span><b>' + (ch.basis * 100).toFixed(2) + '%</b></div>'
      + '</div>';

    var secs = '<div class="secttl">板块景气</div><div class="sectorlist">'
      + E.sectors.map(function (s) {
        return '<div class="secrow"><span>' + s.name + '</span><i class="bar"><b style="width:' + Math.round(s.idx) + '%"></b></i><em>' + s.idx.toFixed(0) + '</em></div>';
      }).join('') + '</div>';

    var nextM = (m.meetings || []).filter(function (t) { return t >= E.turn; })[0];
    var cal = '<div class="secttl">日历</div>'
      + kv('下次议息', nextM ? 'D' + String(nextM).padStart(2, '0') : '—')
      + kv('下次数据发布', ((m.dataTurns || []).filter(function (t) { return t >= E.turn; })[0] || 0) ?
        'D' + String((m.dataTurns.filter(function (t) { return t >= E.turn; })[0])).padStart(2, '0') : '—')
      + kv('待承接大宗', E.blockOrders.length + ' 笔');

    $('#pane-macro').innerHTML = head + chain + secs + cal;
  }

  /* ───────── 我的账本 ───────── */
  function renderBooks() {
    var b = E.bookStatement(), h = E.marginHealth();
    var line = function (l, v, c) { return '<div class="kv"><span>' + l + '</span><b class="' + (c || '') + '">' + money(v) + '</b></div>'; };
    var html = '<div class="secttl">损益表（本季累计）</div>'
      + line('已实现盈亏', b.realized, cls(b.realized))
      + line('浮动盈亏', b.unrealized, cls(b.unrealized))
      + line('手续费', -b.commission, 'down')
      + line('买卖价差', -b.spreadCost, 'down')
      + line('印花税', -b.stamp, 'down')
      + line('资金/借券利息', -b.interest, 'down')
      + line('交割费', -b.delivery, 'down')
      + line('强平罚息', -b.penalty, 'down')
      + line('已缴税款', -b.tax, 'down')
      + line('避税额（非法）', b.avoided, 'up')
      + '<div class="kv total"><span>净损益</span><b class="' + cls(b.net) + '">' + money(b.net) + '</b></div>';

    html += '<div class="secttl">融资融券账户</div>'
      + '<div class="kv"><span>负债总额</span><b>' + money(b.debt) + '</b></div>'
      + '<div class="kv"><span>融资额度</span><b>' + money(b.credit) + '</b></div>'
      + '<div class="kv"><span>维持担保比例</span><b class="' + (h.ratio === Infinity ? 'dim' : h.level === 'call' ? 'down' : h.level === 'warn' ? 'up' : '') + '">'
      + (h.ratio === Infinity ? '—' : (h.ratio * 100).toFixed(0) + '%') + '</b></div>'
      + '<div class="kv"><span>警戒 / 追保 / 平仓</span><b class="small dim">150% / 130% / 110%</b></div>'
      + '<div class="kv"><span>已付利息</span><b>' + money(E.marginAcc.interest + E.marginAcc.borrowFee) + '</b></div>'
      + (b.debt > 0 ? '<button class="mini wide" data-act="repay">偿还全部融资</button>' : '')
      + '<div class="kv"><span>可用融资额</span><b>' + money(Math.max(0, b.credit - b.debt)) + '</b></div>';

    html += '<div class="secttl">融资融券下单</div>'
      + '<div class="finrow"><select id="fv-stock">'
      + E.stockQuotes().map(function (x) { return '<option value="' + x.code + '"' + (x.code === state.selStock ? ' selected' : '') + '>' + x.name + ' @' + x.price.toFixed(2) + '</option>'; }).join('')
      + '</select><input id="fv-lots" type="number" min="1" max="200" value="1">'
      + '<button class="mini" data-act="fin-ord" data-kind="long">融资买入</button>'
      + '<button class="mini" data-act="fin-ord" data-kind="short">融券卖出</button></div>';

    html += '<div class="secttl">大宗交易 · 可承接</div>';
    if (!E.blockOrders.length) html += '<div class="empty">暂无大宗挂盘，回合推进后会出现</div>';
    else html += '<table class="qtable small"><thead><tr><th>编号</th><th>标的</th><th>类型</th><th>我方</th><th>手</th><th>价格</th><th></th></tr></thead><tbody>'
      + E.blockOrders.map(function (x) {
        var dir = x.side > 0 ? '卖出' : '买入';
        return '<tr><td class="mono">' + x.id + '</td><td class="mono">' + x.code + '</td>'
          + '<td class="small">' + x.tpl + '</td><td class="' + (x.side > 0 ? 'down' : 'up') + '">' + dir + '</td>'
          + '<td class="num">' + x.lots + '</td><td class="num">' + x.px.toFixed(2) + '</td>'
          + '<td><button class="mini" data-act="block" data-id="' + x.id + '">承接</button></td></tr>';
      }).join('') + '</tbody></table>'
      + '<div class="dim small" style="padding:6px 4px">承接即按挂盘价立刻成交，不占盘口冲击；折价进货 / 溢价出货，但会被记为一次大额交易。</div>';

    $('#pane-books').innerHTML = html;
  }

  /* ───────── K 线绘制 ───────── */
  function drawChart() {
    var cv = $('#cv-price');
    if (!cv) return;
    var inst = instOf();
    var all = E.candlesOf(inst) || [];
    if (!all.length) return;
    var arr = all.slice(-64);
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth || 640, h = cv.clientHeight || 250;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = '10px Consolas, monospace';

    var padL = 6, padR = 60, padT = 14, padB = 16;
    var volH = state.ov.vol ? Math.round((h - padT - padB) * 0.20) : 0;
    var gap = volH ? 6 : 0;
    var priceH = h - padT - padB - volH - gap;
    var plotW = w - padL - padR;
    var bw = plotW / arr.length;

    var closes = all.map(function (c) { return c.c; });
    var idx0 = all.length - arr.length;
    function maSeries(n) {
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var gi = idx0 + i;
        if (gi + 1 < n) { out.push(null); continue; }
        var s = 0;
        for (var j = gi - n + 1; j <= gi; j++) s += closes[j];
        out.push(s / n);
      }
      return out;
    }
    var maArr = state.ma ? maSeries(state.ma) : null;

    var histMap = {};
    if (state.ov.fut && state.mkt === 'fut') E.hist.forEach(function (r) { histMap[r.turn] = r; });
    function futAt(c) {
      var r = histMap[c.t];
      if (!r || !r.fut[inst]) return null;
      var f = r.fut[inst];
      var ks = Object.keys(f).map(Number).sort(function (a, b) { return a - b; });
      return ks.length ? f[ks[0]] : null;
    }
    var futArr = arr.map(function (c) { return futAt(c); });

    var posArr = [];
    if (state.ov.pos) {
      var ps = E.positions.filter(function (p) {
        return p.kind === 'stock' ? p.contract === inst : p.code === inst;
      });
      if (ps.length) {
        var tot = ps.reduce(function (a, p) { return a + Math.abs(p.lots); }, 0);
        posArr.push(ps.reduce(function (a, p) { return a + p.entry * Math.abs(p.lots); }, 0) / tot);
      }
    }

    var lo = Infinity, hi = -Infinity;
    arr.forEach(function (c) { if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; });
    if (maArr) maArr.forEach(function (v) { if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    futArr.forEach(function (v) { if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    posArr.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; });
    var rg = hi - lo || 1;
    lo -= rg * 0.06; hi += rg * 0.06; rg = hi - lo;
    var Y = function (v) { return padT + priceH * (1 - (v - lo) / rg); };
    var X = function (i) { return padL + bw * (i + 0.5); };

    // 网格
    ctx.strokeStyle = 'rgba(255,255,255,.055)';
    ctx.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var yy = padT + priceH * g / 4;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(w - padR, yy); ctx.stroke();
      ctx.fillStyle = 'rgba(170,190,215,.5)';
      ctx.fillText((hi - rg * g / 4).toFixed(hi > 5000 ? 0 : 1), w - padR + 5, yy + 3);
    }

    // 事件标记
    if (state.ov.ev) {
      var evNews = E.news.filter(function (n) { return n.code === inst; });
      evNews.forEach(function (n) {
        var i = -1;
        for (var k = 0; k < arr.length; k++) if (arr[k].t === n.onset) { i = k; break; }
        if (i < 0) return;
        var x = X(i);
        var col = n.resolved ? (n.truthy ? UP : '#7d8ba1') : '#f5b842';
        ctx.fillStyle = col;
        ctx.beginPath();
        var ty = n.dir > 0 ? padT + 4 : padT + 12;
        ctx.moveTo(x, ty); ctx.lineTo(x - 3, ty + 6); ctx.lineTo(x + 3, ty + 6); ctx.closePath(); ctx.fill();
      });
    }

    // 蜡烛 / 分时
    if (state.view === 'candle') {
      arr.forEach(function (c, i) {
        var x = X(i), up = c.c >= c.o;
        var col = up ? UP : DOWN;
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, Y(c.h)); ctx.lineTo(x, Y(c.l)); ctx.stroke();
        var bwid = Math.max(1.4, bw * 0.62);
        var yA = Y(Math.max(c.o, c.c)), yB = Y(Math.min(c.o, c.c));
        ctx.fillStyle = up ? 'rgba(255,107,107,.82)' : 'rgba(61,220,151,.82)';
        ctx.fillRect(x - bwid / 2, yA, bwid, Math.max(1, yB - yA));
      });
    } else {
      ctx.strokeStyle = '#e8eef7';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      arr.forEach(function (c, i) { var x = X(i), y = Y(c.c); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    }

    // 均线
    if (maArr) {
      ctx.strokeStyle = '#f5b842';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      var st = false;
      maArr.forEach(function (v, i) {
        if (v == null) { st = false; return; }
        if (!st) { ctx.moveTo(X(i), Y(v)); st = true; } else ctx.lineTo(X(i), Y(v));
      });
      ctx.stroke();
    }

    // 期货叠加
    if (state.ov.fut && state.mkt === 'fut') {
      ctx.strokeStyle = 'rgba(110,231,255,.75)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      var st2 = false;
      futArr.forEach(function (v, i) {
        if (v == null) { st2 = false; return; }
        if (!st2) { ctx.moveTo(X(i), Y(v)); st2 = true; } else ctx.lineTo(X(i), Y(v));
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 持仓成本线
    if (posArr.length) {
      ctx.strokeStyle = 'rgba(255,209,102,.85)';
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(padL, Y(posArr[0])); ctx.lineTo(w - padR, Y(posArr[0])); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,209,102,.9)';
      ctx.fillText('成本 ' + posArr[0].toFixed(1), padL + 2, Y(posArr[0]) - 3);
    }

    // 成交量
    if (volH) {
      var vmax = Math.max.apply(null, arr.map(function (c) { return c.v; })) || 1;
      arr.forEach(function (c, i) {
        var x = X(i), up = c.c >= c.o;
        var bh = (c.v / vmax) * (volH - 4);
        ctx.fillStyle = up ? 'rgba(255,107,107,.38)' : 'rgba(61,220,151,.38)';
        ctx.fillRect(x - Math.max(1, bw * 0.3), h - padB - bh, Math.max(1.4, bw * 0.6), bh);
      });
    }

    // 十字光标
    if (state.hover != null && state.hover >= 0 && state.hover < arr.length) {
      var c = arr[state.hover], x = X(state.hover);
      ctx.strokeStyle = 'rgba(200,214,232,.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + priceH); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(padL, Y(c.c)); ctx.lineTo(w - padR, Y(c.c)); ctx.stroke();
      ctx.setLineDash([]);
      var txt = (c.t > 0 ? 'D' + c.t : 'T' + c.t) + '  开 ' + c.o.toFixed(1) + '  高 ' + c.h.toFixed(1)
        + '  低 ' + c.l.toFixed(1) + '  收 ' + c.c.toFixed(1) + '  量 ' + c.v;
      ctx.fillStyle = 'rgba(10,13,18,.86)';
      var tw = ctx.measureText(txt).width + 10;
      ctx.fillRect(padL + 2, padT - 12, Math.min(tw, w - padR - padL - 4), 14);
      ctx.fillStyle = '#e8eef7';
      ctx.fillText(txt, padL + 7, padT - 2);
    }

    // x 轴
    var step = Math.max(1, Math.ceil(arr.length / 8));
    ctx.fillStyle = 'rgba(170,190,215,.45)';
    arr.forEach(function (c, i) {
      if (i % step) return;
      var lab = c.t > 0 ? 'D' + c.t : 'T' + c.t;
      ctx.fillText(lab, X(i) - 6, h - 4);
    });
  }

  function drawEquity() {
    var cv = $('#cv-eq');
    if (!cv) return;
    var hist = E.hist;
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth || 400, h = cv.clientHeight || 90;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var vals = hist.map(function (x) { return x.eq; }).concat([E.startCash]);
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (min === max) { min -= 1; max += 1; }
    var pad = { l: 6, r: 52, t: 6, b: 12 };
    var X = function (i) { return pad.l + (w - pad.l - pad.r) * (hist.length < 2 ? 0 : i / (hist.length - 1)); };
    var Y = function (v) { return pad.t + (h - pad.t - pad.b) * (1 - (v - min) / (max - min)); };
    ctx.strokeStyle = 'rgba(245,184,66,.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(pad.l, Y(E.startCash)); ctx.lineTo(w - pad.r, Y(E.startCash)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#f5b842';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    hist.forEach(function (r, i) { var x = X(i), y = Y(r.eq); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
    ctx.fillStyle = 'rgba(170,190,215,.5)';
    ctx.font = '10px Consolas, monospace';
    ctx.fillText(Math.round(max).toLocaleString(), w - pad.r + 4, pad.t + 8);
    ctx.fillText(Math.round(min).toLocaleString(), w - pad.r + 4, h - pad.b - 1);
  }

  /* ───────── 情报流 ───────── */
  function newsCard(n, isTip) {
    var stCls = { '未落地': 'pending', '已落地': 'done', '已证伪': 'fake' }[n.status] || 'pending';
    var badge = isTip
      ? '<span class="badge tip">未公开 · D' + n.publicizedTurn + ' 前后见报</span>'
      : '<span class="badge ' + stCls + '">' + n.status + '</span>';
    var vtag = '';
    if (n.checks && n.checks.length) {
      var last = n.checks[n.checks.length - 1];
      vtag = '<div class="verdict">核实结果：真概率约 <b class="' + (last.est >= 0.5 ? 'up' : 'down') + '">'
        + Math.round(last.est * 100) + '%</b> <span class="dim">（' + last.name + ' · 命中率 ' + Math.round(last.acc * 100) + '%）</span></div>';
    }
    var acts = '';
    if (!n.resolved) {
      var qc = E.verifyQuote(n.id, 'quick');
      acts += '<button class="mini' + (qc.ok ? '' : ' ghost') + '" data-act="verify" data-id="' + n.id + '">'
        + '核实 ' + (qc.ok ? '¥' + qc.cost : '已限') + '</button>';
    }
    acts += '<button class="mini ghost" data-act="focus" data-code="' + n.code + '">看图</button>';
    acts += '<button class="mini ghost" data-act="watch" data-code="' + n.code + '">入档</button>';
    return '<div class="news ' + (isTip ? 'istip' : '') + '">'
      + '<div class="nhead"><span class="mono nid">' + n.id + '</span>' + badge + '<b>' + esc(n.headline) + '</b></div>'
      + '<div class="nbody">' + esc(n.body) + '</div>'
      + '<div class="nmeta"><span>' + (D.SOURCES[n.src] ? D.SOURCES[n.src].name : '私家侦探') + '</span>'
      + '<span>可信度 ' + n.cred.toFixed(2) + '</span>'
      + '<span>预期 ' + (n.dir > 0 ? '+' : '') + (n.mag * 100).toFixed(1) + '%</span>'
      + '<span>落地 D' + String(n.onsetDisp || n.onset).padStart(2, '0') + '</span>'
      + '<span class="t">' + n.code + '</span>'
      + (n.line ? '<span class="t dim">' + n.line + '</span>' : '')
      + (n.checks && n.checks.length ? '<span class="warn">核实 ' + n.checks.length + '/' + C.MAX_CHECK_NEWS + '</span>' : '')
      + '</div>'
      + (n.refText ? '<div class="dim small">' + esc(n.refText) + '</div>' : '')
      + vtag
      + '<div class="nact">' + acts + '</div></div>';
  }

  function renderNews() {
    var tips = E.tips().filter(function (n) { return !n.resolved; });
    var pub = E.publicNews().slice(0, 26);
    var html = '';
    if (tips.length) {
      html += '<div class="sechead warn">未公开情报 · 仅你可见（提前交易 = 内幕）</div>';
      html += tips.map(function (n) { return newsCard(n, true); }).join('');
    }
    html += '<div class="sechead">公开情报流 <span class="dim">· 渠道 L' + E.channels.lv + '</span></div>';
    html += pub.map(function (n) { return newsCard(n, false); }).join('');
    $('#pane-news').innerHTML = html;
  }

  /* ───────── 核实弹窗 ───────── */
  function showVerifyModal(id) {
    var n = E.news.filter(function (x) { return x.id === id; })[0];
    if (!n) return;
    state.verifyNews = id;
    var rows = D.VERIFY_TIERS.map(function (t) {
      var q = E.verifyQuote(id, t.k);
      var mods = [];
      if (q.wMult > 1.001) mods.push('频率 ×' + q.wMult.toFixed(2));
      if (q.nMult > 1.001) mods.push('复核 ×' + q.nMult.toFixed(2));
      return '<button class="vtier ' + (q.ok ? '' : 'off') + '" data-act="vtier" data-id="' + id + '" data-k="' + t.k + '"'
        + (q.ok ? '' : ' disabled') + '>'
        + '<b>' + t.name + '</b>'
        + '<span class="vprice">' + money(q.cost || t.cost) + (mods.length ? ' <i class="vwas">原价 ' + money(t.cost) + '</i>' : '') + '</span>'
        + '<span class="vacc">命中率 ' + Math.round(t.acc * 100) + '%' + (mods.length ? ' · ' + mods.join(' · ') : '') + '</span>'
        + '<span class="vdesc">' + t.desc + '</span>'
        + (!q.ok
          ? '<span class="vlock">' + (q.reason || '不可用') + '</span>'
          : (q.susAdd > 3 ? '<span class="vlock">监察风险 +' + q.susAdd.toFixed(1) + '</span>' : '<span class="vlock ok">监察风险 +' + q.susAdd.toFixed(1) + '</span>'))
        + '</button>';
    }).join('');
    var past = (n.checks || []).map(function (c) {
      return '<div class="kv"><span>D' + c.turn + ' ' + c.name + '</span><b class="' + (c.est >= 0.5 ? 'up' : 'down') + '">'
        + Math.round(c.est * 100) + '%</b></div>';
    }).join('');
    $('#modal').classList.remove('hide');
    $('#modal').innerHTML = '<div class="mbox wide2">'
      + '<h2>核实情报</h2>'
      + '<div class="vhead mono">' + n.id + ' · ' + n.code + ' · 已核实 ' + (n.checks || []).length + '/' + C.MAX_CHECK_NEWS + ' 次</div>'
      + '<div class="vhead">' + esc(n.headline) + '</div>'
      + '<div class="hintline">核实只给「为真概率」，绝不给结论。'
      + '近 ' + C.VERIFY_WINDOW + ' 回合已核实 <b class="' + (E.verifyFreq() >= 3 ? 'up' : '') + '">' + E.verifyFreq() + '</b>/' + C.MAX_CHECK_WINDOW + ' 次——'
      + '窗口内越频繁，费用越贵（频率系数）且监察风险越高；隔几回合再来，价格会自己降回去。</div>'
      + '<div class="vtiers">' + rows + '</div>'
      + (past ? '<div class="sechead">历史核实</div>' + past : '')
      + '<div class="mbtns"><button data-act="close-modal">取消</button></div>'
      + '</div>';
  }

  /* ───────── 预测 ───────── */
  function renderForecast() {
    var mine = E.forecasts.filter(function (f) { return f.author === '你'; });
    var ai = E.forecasts.filter(function (f) { return f.author !== '你' && !f.resolved; });
    var hit = mine.filter(function (f) { return f.resolved; });
    var acc = hit.length ? (hit.filter(function (f) { return f.hit; }).length / hit.length * 100).toFixed(0) + '%' : '—';
    var opts = E.quotes().map(function (q) {
      return '<option value="' + q.code + '"' + (q.code === state.sel ? ' selected' : '') + '>' + q.code + ' ' + q.name + '</option>';
    }).join('');

    var mineList = mine.slice().reverse().map(function (f) {
      return '<div class="frow"><span class="mono">' + f.id + '</span>'
        + '<span class="' + (f.dir > 0 ? 'up' : 'down') + '">' + (f.dir > 0 ? '看多' : '看空') + '</span>'
        + '<span>' + f.code + ' ' + (f.mag * 100).toFixed(1) + '%</span>'
        + '<span class="dim">D' + f.turn + ' → D' + f.targetTurn + '</span>'
        + '<span class="' + (f.resolved ? (f.hit ? 'up' : 'down') : 'dim') + '">'
        + (f.resolved ? (f.hit ? '命中' : '未中') : '进行中') + '</span></div>';
    }).join('') || '<div class="empty">还没有发布过研报</div>';

    var aiList = ai.slice(-6).map(function (f) {
      return '<div class="frow"><span class="dim">' + esc(f.author) + '</span>'
        + '<span class="' + (f.dir > 0 ? 'up' : 'down') + '">' + (f.dir > 0 ? '多' : '空') + '</span>'
        + '<span>' + f.code + '</span><span class="dim">名气 ' + Math.round(f.fame) + '</span></div>';
    }).join('') || '<div class="empty">暂无分析师观点</div>';

    $('#pane-fc').innerHTML = ''
      + '<div class="card"><div class="cardhead">发布研报 <span class="dim">渠道费 ¥2,000 · 每回合 1 次</span></div>'
      + '<div class="row"><label>标的</label><select id="fc-code">' + opts + '</select></div>'
      + '<div class="row"><label>方向</label>'
      + '<button class="seg ' + (state.fcDir > 0 ? 'on' : '') + '" data-act="fc-dir" data-dir="1">看多</button>'
      + '<button class="seg ' + (state.fcDir < 0 ? 'on' : '') + '" data-act="fc-dir" data-dir="-1">看空</button></div>'
      + '<div class="row"><label>幅度</label><input id="fc-mag" type="number" value="6" min="2" max="15" step="1">%</div>'
      + '<div class="row"><label>目标回合</label><input id="fc-target" type="number" value="' + (E.turn + 3) + '" min="' + (E.turn + 1) + '" max="30"></div>'
      + '<button class="wide" data-act="pubfc">发布</button>'
      + '<div class="hintline">知名度越高，同样研报对共识的推动越大：Δ = 名气/100 × 幅度 × 0.6</div></div>'
      + '<div class="card"><div class="cardhead">信誉</div>'
      + '<div class="kv"><span>知名度</span><b>' + Math.round(E.fame) + '</b></div>'
      + '<div class="kv"><span>研报命中率</span><b>' + acc + '</b><span class="dim">(' + hit.length + ' 份已结算)</span></div></div>'
      + '<div class="sechead">我的研报</div>' + mineList
      + '<div class="sechead">分析师动向</div>' + aiList;
  }

  /* ───────── 渠道 ───────── */
  function renderChannels() {
    var lv = E.channels.lv;
    var cards = D.CHANNELS.map(function (c) {
      var cur = c.lv === lv, owned = c.lv < lv, next = c.lv === lv + 1;
      return '<div class="chancard ' + (cur ? 'on' : '') + '">'
        + '<div class="chhead"><b>L' + c.lv + ' ' + c.name + '</b>'
        + (cur ? '<span class="badge done">当前</span>' : owned ? '<span class="badge">已开通</span>' : '<span class="dim mono">' + money(c.cost) + '</span>')
        + '</div><div class="chdesc">' + c.desc + '</div>'
        + (next ? '<button class="wide" data-act="upchan"' + (E.turn >= c.minTurn && E.cash >= c.cost ? '' : ' disabled') + '>'
          + '开通 · ' + money(c.cost) + '（D' + c.minTurn + ' 起）</button>' : '')
        + '</div>';
    }).join('');
    var fx = {
      1: '只读公开报道。核实可用：快速/标准。',
      2: '每回合额外一期机构内刊；可解锁深度核实。',
      3: '可购买未公开内幕；同类交易将计入内幕监察。',
      4: '私家侦探：最高档核实，并可调查指定公司的下期业绩。'
    };
    $('#pane-chan').innerHTML = ''
      + '<div class="sechead">信息渠道档位 <span class="dim">已投入 ' + money(E.channels.paid) + '</span></div>'
      + cards
      + '<div class="card"><div class="cardhead">当前档位效果</div><div class="hintline">' + fx[lv] + '</div>'
      + '<div class="kv"><span>核实档位上限</span><b>' + ({ 1: '标准（78%）', 2: '深度（90%）', 3: '深度（90%）', 4: '私家侦探（97%）' })[lv] + '</b></div>'
      + '<div class="kv"><span>可购内幕</span><b>' + (lv >= 3 ? '是' : '否') + '</b></div>'
      + '<div class="kv"><span>私家侦探</span><b>' + (lv >= 4 ? '可用' : '未开通') + '</b></div>'
      + '</div>';
  }

  /* ───────── 档案库 ───────── */
  var KIND_LABEL = { news: '情报', trade: '交易', forecast: '预测', audit: '监察', verify: '核实', tip: '内幕', target: '关注', channel: '渠道' };

  function renderArchive() {
    var kinds = ['news', 'trade', 'forecast', 'audit', 'tip', 'target', 'verify', 'channel'];
    $('#pane-ar').innerHTML = ''
      + '<div class="arhead">'
      + '<input id="ar-q" placeholder="搜代码 / 标签 / 标题，如 #信源:BM 或 TPE.PRS" value="' + esc(state.arQuery) + '">'
      + '<select id="ar-kind"><option value="">全部类型</option>'
      + kinds.map(function (k) { return '<option value="' + k + '"' + (state.arKind === k ? ' selected' : '') + '>' + KIND_LABEL[k] + '</option>'; }).join('')
      + '</select></div>'
      + '<div class="arstat dim">共 ' + E.archive.length + ' 条档案</div>'
      + '<div id="ar-list"></div>';
    renderArchiveList();
  }

  function renderArchiveList() {
    var list = E.query(state.arKind || null, state.arQuery).slice().reverse().slice(0, 90);
    var html = list.map(function (e) {
      var tags = (e.tags || []).map(function (t) { return '<i class="tag">' + esc(t) + '</i>'; }).join('');
      return '<div class="arow ' + e.kind + '"><span class="mono tt">D' + String(e.turn).padStart(2, '0') + '</span>'
        + '<span class="kk">' + (KIND_LABEL[e.kind] || e.kind) + '</span>'
        + '<div class="atext"><b>' + esc(e.title) + '</b><div class="tags">' + tags + '</div></div></div>';
    }).join('');
    $('#ar-list').innerHTML = html || '<div class="empty">没有匹配的档案</div>';
  }

  /* ───────── 持仓 ───────── */
  function renderPositions() {
    var rows = E.positions.map(function (p) {
      var pv = E.positionValue(p);
      var isStk = p.kind === 'stock';
      return '<tr><td class="mono">' + p.id + '</td>'
        + '<td>' + (isStk ? 'STK.' + p.code : p.contract) + '</td>'
        + '<td class="' + (p.dir > 0 ? 'up' : 'down') + '">' + (p.dir > 0 ? '多' : '空') + '</td>'
        + '<td class="num">' + p.lots + '</td>'
        + '<td class="num">' + p.entry.toFixed(1) + '</td>'
        + '<td class="num ' + cls(pv) + '" title="' + money(pv) + '">' + moneyShort(pv) + '</td>'
        + '<td class="act"><button class="mini" data-act="close" data-id="' + p.id + '">平仓</button></td></tr>';
    }).join('');
    var closed = E.closed.slice(-8).reverse().map(function (p) {
      return '<div class="crow"><span class="mono">' + p.id + '</span>'
        + '<span class="' + (p.pnl >= 0 ? 'up' : 'down') + '">' + (p.pnl >= 0 ? '盈' : '亏') + ' ' + money(Math.abs(p.pnl)) + '</span>'
        + '<span class="dim">税 ' + money(p.tax) + (p.note ? ' · ' + p.note : '') + '</span></div>';
    }).join('');
    var orders = E.orders.map(function (o) {
      return '<tr><td class="mono">' + o.id + '</td>'
        + '<td>' + o.inst + '</td>'
        + '<td>' + (o.type === 'limit' ? '限价' : '止损') + '</td>'
        + '<td class="' + (o.dir > 0 ? 'up' : 'down') + '">' + (o.dir > 0 ? '买' : '卖') + '</td>'
        + '<td class="num">' + o.lots + '</td>'
        + '<td class="num">' + o.price.toFixed(1) + '</td>'
        + '<td class="num dim" title="' + money(o.frozen) + '">' + moneyShort(o.frozen) + '</td>'
        + '<td class="act"><button class="mini" data-act="cancel" data-id="' + o.id + '">撤单</button></td></tr>';
    }).join('');
    $('#pane-pos').innerHTML = ''
      + (E.positions.length
        ? '<div class="tblwrap"><table class="qtable small act-tbl"><thead><tr><th>交易码</th><th>标的</th><th>向</th><th>手</th><th>成本</th><th>浮动</th><th class="act"></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<div class="empty">空仓</div>')
      + (E.orders.length
        ? '<div class="sechead warn">挂单 ' + E.orders.length + ' 笔 · 冻结 ' + money(E.orders.reduce(function (a, o) { return a + o.frozen; }, 0)) + '</div>'
          + '<div class="tblwrap"><table class="qtable small act-tbl"><thead><tr><th>挂单号</th><th>标的</th><th>类型</th><th>向</th><th>手</th><th>价格</th><th>冻结</th><th class="act"></th></tr></thead><tbody>'
          + orders + '</tbody></table></div>'
        : '')
      + '<div class="sechead">最近平仓</div>' + (closed || '<div class="empty">无</div>');
  }

  /* ───────── 风控 ───────── */
  function renderRisk() {
    var s = E.sus, total = E.susTotal();
    var used = E.usedMargin(), ratio = E.marginRatio();
    var ratioPct = Math.max(0, Math.min(100, ratio / 3 * 100));
    var bars = [
      { k: '内幕关联', v: s.insider }, { k: '避税额', v: s.tax },
      { k: '异常收益', v: s.abnormal }, { k: '时点可疑', v: s.timing },
      { k: '核实频率', v: s.verify || 0 }
    ];
    var segs = bars.map(function (b) {
      var p = Math.min(100, b.v / 300 * 100);
      return '<div class="bar"><span>' + b.k + '</span><div class="track"><i style="width:' + p + '%"></i></div><b>' + Math.round(b.v) + '</b></div>';
    }).join('');
    var lv = total >= 300 ? 'dead' : total >= 200 ? 'bad' : total >= 100 ? 'warn' : 'ok';
    function schemeBtn(k, label, desc) {
      return '<button class="scheme ' + (E.scheme === k ? 'on' : '') + '" data-act="scheme" data-s="' + k + '">'
        + '<b>' + label + '</b><span>' + desc + '</span></button>';
    }
    var analysts = E.analysts.map(function (a) {
      return '<option value="' + a.id + '">' + a.name + '（名气 ' + Math.round(a.fame) + '）</option>';
    }).join('');
    $('#pane-risk').innerHTML = ''
      + '<div class="card"><div class="cardhead">保证金 <b class="' + (ratio < 1 ? 'down' : 'ok') + '">' + (used ? Math.round(ratio * 100) + '%' : '—') + '</b></div>'
      + '<div class="track big"><i class="' + (ratio < 0.9 ? 'thin' : '') + '" style="width:' + ratioPct + '%"></i>'
      + '<span class="mk" style="left:27%"></span><span class="mk" style="left:21%"></span></div>'
      + '<div class="scale"><span>0</span><span>62% 强平</span><span>80% 追保</span><span>300%</span></div>'
      + '<div class="kv"><span>占用保证金</span><b>' + money(used) + '</b></div>'
      + '<div class="kv"><span>权益 / 保证金</span><b>' + (used ? ratio.toFixed(2) : '—') + '</b></div>'
      + '<div class="kv"><span>维持线</span><b>' + Math.round(C.MAINT * 100) + '%</b></div>'
      + (E.marginCall ? '<div class="warnbox">本局已触发 ' + E.marginCall + ' 次追保/强平</div>' : '')
      + '</div>'
      + '<div class="card"><div class="cardhead">成本明细</div>'
      + '<div class="kv"><span>手续费</span><b>' + money(E.fees.commission) + '</b></div>'
      + '<div class="kv"><span>买卖价差</span><b>' + money(E.fees.spread) + '</b></div>'
      + '<div class="kv"><span>印花税</span><b>' + money(E.fees.stamp) + '</b></div>'
      + '<div class="kv"><span>资金利息</span><b>' + money(E.fees.funding) + '</b></div>'
      + '<div class="kv"><span>交割费</span><b>' + money(E.fees.delivery) + '</b></div>'
      + '<div class="kv"><span>强平罚息</span><b>' + money(E.fees.penalty) + '</b></div>'
      + '</div>'
      + '<div class="card"><div class="cardhead">监察值 <b class="sus-' + lv + '">' + total + ' / 300</b></div>'
      + '<div class="track big"><i class="sus-' + lv + '" style="width:' + Math.min(100, total / 3) + '%"></i>'
      + '<span class="mk" style="left:33%"></span><span class="mk" style="left:66%"></span></div>'
      + '<div class="scale"><span>0</span><span>100 立案</span><span>200 处罚</span><span>300 禁入</span></div>'
      + segs
      + (E.inInvestigation() ? '<div class="warnbox">调查期至 D' + E.investigationUntil + '：内幕情报失效，大额交易需申报</div>' : '')
      + '</div>'
      + '<div class="card"><div class="cardhead">税务方案 <span class="dim">交易税率 8%</span></div>'
      + schemeBtn('std', '标准申报', '足额纳税，最安全')
      + schemeBtn('related', '关联账户', '少缴 40%，每笔监察 +25')
      + schemeBtn('offshore', '离岸结算', '全免，监察 +60 且 3 回合后必审计（需名气 ≥30）')
      + '<div class="kv"><span>已缴税</span><b>' + money(E.paidTax) + '</b></div>'
      + '<div class="kv"><span>累计避税</span><b class="warn">' + money(E.avoidedTax) + '</b></div></div>'
      + '<div class="card"><div class="cardhead">操作入口</div>'
      + '<button class="wide danger" data-act="buytip">购买内幕（需 L3 · ¥5,000~11,000）</button>'
      + '<div class="row"><label>收买分析师</label><select id="br-analyst">' + analysts + '</select></div>'
      + '<button class="wide danger" data-act="bribe">买通发布看多报告</button>'
      + '<div class="hintline">内幕在公开前买卖 = 内幕交易；公开后再交易完全合法。收买报告会留下 #风险:操纵市场 记录。</div></div>';
  }

  /* ───────── 公司面板 ───────── */
  function renderCompany() {
    var sq = E.stockQuotes();
    var x = sq.filter(function (s) { return s.code === state.selStock; })[0] || sq[0];
    var pos = E.positions.filter(function (p) { return p.kind === 'stock' && p.code === x.code; });
    var heldLots = pos.reduce(function (a, p) { return a + p.lots * p.dir; }, 0);
    var pv = pos.reduce(function (a, p) { return a + E.positionValue(p); }, 0);
    var links = (x.link || []).map(function (cd) {
      var c = E.cm[cd];
      var ch = c.prevSpot ? (c.spot / c.prevSpot - 1) : 0;
      return '<span class="chip on mini2">' + cd + ' <em class="' + cls(ch) + '">' + pct(ch, 2) + '</em></span>';
    }).join('');
    var news = E.stockNews(x.code).slice(0, 6).map(function (n) {
      return '<div class="crow"><span class="mono dim">' + n.id + '</span><span>' + esc(n.headline) + '</span></div>';
    }).join('') || '<div class="empty">暂无公司公告</div>';
    var rise = pos.length && heldLots !== 0 ? '' : '';
    $('#pane-co').innerHTML = ''
      + '<div class="card"><div class="cardhead">' + x.name + ' <span class="mono dim">' + x.inst + '</span></div>'
      + '<div class="kv"><span>现价</span><b>' + x.price.toFixed(2) + ' <em class="' + cls(x.chg) + '">' + pct(x.chg, 2) + '</em></b></div>'
      + '<div class="kv"><span>市值</span><b>' + x.mcap.toFixed(0) + ' 亿</b></div>'
      + '<div class="kv"><span>市盈率 PE</span><b>' + x.pe.toFixed(1) + '</b></div>'
      + '<div class="kv"><span>市净率 PB</span><b>' + x.pb.toFixed(2) + '</b></div>'
      + '<div class="kv"><span>每股收益</span><b>' + x.eps.toFixed(2) + '</b></div>'
      + '<div class="kv"><span>资产负债率</span><b>' + Math.round(x.debt * 100) + '%</b></div>'
      + '<div class="kv"><span>股息率</span><b>' + x.div.toFixed(1) + '%</b></div>'
      + '<div class="kv"><span>Beta</span><b>' + x.beta.toFixed(2) + '</b></div>'
      + '</div>'
      + '<div class="card"><div class="cardhead">主营与股权</div>'
      + '<div class="hintline">' + esc(x.profile) + '</div>'
      + '<div class="kv"><span>主要股东</span><b class="small">' + esc(x.holders) + '</b></div>'
      + '<div class="kv"><span>流通股本</span><b>' + x.shares + ' 亿股</b></div>'
      + '</div>'
      + '<div class="card"><div class="cardhead">关联品种</div><div class="chips">' + links + '</div></div>'
      + '<div class="card"><div class="cardhead">我的持仓</div>'
      + (heldLots ? '<div class="kv"><span>' + (heldLots > 0 ? '多' : '空') + ' ' + Math.abs(heldLots) + ' 手</span><b class="' + cls(pv) + '">' + money(pv) + '</b></div>'
        : '<div class="empty">未持有</div>')
      + '<button class="wide" data-act="hire" data-code="' + x.code + '">私家侦探调查（需 L4 · ¥12,000）</button>'
      + '<div class="hintline">侦探会给出「下期业绩预告」，只有七成是真的，且会推高时点可疑度。</div>'
      + '</div>'
      + '<div class="sechead">公司公告</div>' + news;
  }

  /* ───────── 日志 ───────── */
  function renderLog() {
    var mx = null;
    try { mx = E.evalMetrics(); } catch (e) { mx = null; }
    var top = '<div class="secttl">叙事引擎</div>'
      + '<div class="kv"><span>当前档位</span><b>' + (E.narrMode || 'L1+') + '</b></div>'
      + '<div class="kv"><span>本地模型（L2）</span><b class="dim">' + (window.BAKER_LLM ? '已注入' : '未连接 · 可选') + '</b></div>'
      + '<div class="kv"><span>事实契约</span><b class="dim">数字一律 {{PCT}} 占位</b></div>'
      + '<div class="nact"><button class="mini" data-act="narr">切换 L1 / L1+</button></div>';
    if (mx) {
      var srcRows = Object.keys(mx.src).map(function (k) {
        var s = mx.src[k], rate = (s.hit + 2) / (s.total + 4);
        return '<div class="kv small"><span>' + esc(D.SOURCES[k] ? D.SOURCES[k].name : k) + '</span>'
          + '<b class="' + (rate >= 0.5 ? 'up' : 'down') + '">' + (rate * 100).toFixed(0) + '%</b></div>';
      }).join('');
      top += '<div class="secttl">生成评测 · v6</div>'
        + '<div class="kv"><span>生成条数</span><b>' + mx.gen + '</b></div>'
        + '<div class="kv"><span>闸门通过率</span><b class="' + (mx.passRate >= 0.9 ? 'up' : 'down') + '">' + (mx.passRate * 100).toFixed(1) + '%</b></div>'
        + '<div class="kv"><span>标题重复率</span><b>' + (mx.repeatRate * 100).toFixed(1) + '%</b></div>'
        + '<div class="kv"><span>数字 / 一致性告警</span><b>' + mx.numErr + ' / ' + mx.consErr + '</b></div>'
        + '<div class="kv"><span>事件线（含后续引用）</span><b>' + mx.lines + '（' + mx.linkedLines + '）</b></div>'
        + '<div class="kv"><span>市场情绪 / 待传导</span><b>' + mx.mood.idx.toFixed(0) + ' / ' + mx.prop + '</b></div>'
        + '<div class="secttl">信源命中率（贝叶斯先验）</div>' + srcRows;
    }
    var html = E.log.slice().reverse().slice(0, 120).map(function (l) {
      return '<div class="lrow"><span class="mono dim">D' + String(l.turn).padStart(2, '0') + '</span>' + esc(l.text) + '</div>';
    }).join('');
    $('#pane-log').innerHTML = top + '<div class="secttl">运行日志</div>' + (html || '<div class="empty">暂无</div>');
  }

  /* ───────── 渲染总控 ───────── */
  function renderAll() {
    renderTop();
    renderMarket();
    renderNews();
    renderForecast();
    renderChannels();
    renderArchive();
    renderPositions();
    renderRisk();
    renderCompany();
    renderLog();
    if (E.complex) { renderMacro(); renderBooks(); }
    var op18 = document.querySelector('#pane-ops');
    if (op18 && !op18.classList.contains('hide') && window.BakerOps18) {
      try { window.BakerOps18.render(); } catch (err) { }
    }
    var sp18 = document.querySelector('#pane-spot');
    if (sp18 && !sp18.classList.contains('hide') && window.BakerSpot18) {
      try { window.BakerSpot18.render(); } catch (err) { }
    }
    var kl18 = document.querySelector('#pane-kline');
    if (kl18 && !kl18.classList.contains('hide') && window.BakerKlineUI) {
      try { window.BakerKlineUI.render(); } catch (err) { }
    }
    var fx18 = document.querySelector('#pane-fx');
    if (fx18 && !fx18.classList.contains('hide') && window.BakerFx18) {
      try { window.BakerFx18.render(); } catch (err) { }
    }
    requestAnimationFrame(function () { drawChart(); drawEquity(); });
    $('#hint').textContent = E.state === 'over'
      ? '本局已结束'
      : (E.inInvestigation() ? '调查期内：内幕失效、大额交易延迟' : '提示：核实只给概率，仓位要留给「概率高 + 幅度大」的机会');
  }

  /* ───────── 事件 ───────── */
  document.addEventListener('click', function (ev) {
    var tabBtn = ev.target.closest('.tabs button');
    if (tabBtn) {
      var group = tabBtn.parentNode.dataset.group;
      var map = group === 'info'
        ? { news: '#pane-news', fc: '#pane-fc', chan: '#pane-chan', macro: '#pane-macro', world: '#pane-world', media: '#pane-media', ops: '#pane-ops', spot: '#pane-spot', kline: '#pane-kline', fx: '#pane-fx', city: '#pane-city', ar: '#pane-ar' }
        : { pos: '#pane-pos', risk: '#pane-risk', books: '#pane-books', co: '#pane-co', log: '#pane-log' };
      [].forEach.call(tabBtn.parentNode.children, function (b) { b.classList.toggle('on', b === tabBtn); });
      Object.keys(map).forEach(function (k) { $(map[k]).classList.toggle('hide', k !== tabBtn.dataset.tab); });
      if (group === 'info') state.tabInfo = tabBtn.dataset.tab; else state.tabSide = tabBtn.dataset.tab;
      if (tabBtn.dataset.tab === 'kline' && window.BakerKlineUI) { try { window.BakerKlineUI.render(); } catch (err) { } }
      if (tabBtn.dataset.tab === 'spot' && window.BakerSpot18) { try { window.BakerSpot18.render(); } catch (err) { } }
      if (tabBtn.dataset.tab === 'fx' && window.BakerFx18) { try { window.BakerFx18.render(); } catch (err) { } }
      if (tabBtn.dataset.tab === 'city' && window.BakerCity19) { try { window.BakerCity19.render(document.getElementById('pane-city')); } catch (err) { } }
      return;
    }

    var el = ev.target.closest('[data-act]');
    if (!el) return;
    var act = el.dataset.act, r;
    if (act && act.indexOf('kl-') === 0 && window.BakerKlineUI) { window.BakerKlineUI.act(el); return; }
    if (act && act.indexOf('spot-') === 0 && window.BakerSpot18) { window.BakerSpot18.act(el); return; }
    if (act && act.indexOf('fxo-') === 0 && window.BakerFx18) { window.BakerFx18.act(el); return; }
    if (act && act.indexOf('city-') === 0 && window.BakerCity19) { window.BakerCity19.act(el); return; }

    if (act === 'rt-toggle') {
      if (window.__rtLocked) { toast('面对现实：时间流动无法暂停', 'bad'); return; }
      rt.paused = !rt.paused; renderRtBar(); return;
    }
    if (act === 'rt-speed') {
      rt.speed = parseInt(el.dataset.s, 10) || 1;
      rtStop(); rtStart(); renderRtBar(); return;
    }
    if (act === 'rt-skip') {
      if (E.state === 'over') { showResult(); return; }
      E.advance(); E.tickIdx = 0;
      autosave();
      renderAll(); renderRtBar();
      if (E.state === 'over') { rtStop(); showResult(); }
      return;
    }
    if (act === 'narr') {
      E.narrMode = E.narrMode === 'L1+' ? 'L1' : 'L1+';
      toast('叙事引擎切换为 ' + E.narrMode, 'ok');
      renderLog(); return;
    }
    if (act === 'watchadd') {
      var wc = el.dataset.code;
      if (window.bakerWatchToggle) window.bakerWatchToggle(wc);
      renderMarket();
      return;
    }
    if (act === 'mkt') {
      state.mkt = el.dataset.m;
      renderMarket();
      requestAnimationFrame(function () { drawChart(); drawEquity(); });
      return;
    }
    if (act === 'arb') {
      var al = $('#arb-lots');
      var an = Math.max(1, parseInt(al && al.value, 10) || 5);
      r = E.tradeSpread(state.sel, state.arbNear || 10, state.arbFar || 20, parseInt(el.dataset.dir, 10), an);
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'block') {
      r = E.takeBlock(el.dataset.id, 0);
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'fin-ord') {
      var fv = $('#fv-stock'), fl = $('#fv-lots');
      var fc = fv ? fv.value : 'RHODES';
      var fn = Math.max(1, parseInt(fl && fl.value, 10) || 1);
      r = el.dataset.kind === 'short' ? E.shortSell(fc, fn) : E.finBuyStock(fc, fn);
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'repay') {
      r = E.repayCredit(1e12);
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'finbuy') {
      r = E.finBuy(el.dataset.c, parseInt(el.dataset.l, 10));
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'short') {
      r = E.shortSell(el.dataset.c, parseInt(el.dataset.l, 10));
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'view') { state.view = el.dataset.v; renderMarket(); requestAnimationFrame(drawChart); return; }
    if (act === 'ma') { state.ma = parseInt(el.dataset.n, 10); renderMarket(); requestAnimationFrame(drawChart); return; }
    if (act === 'ov') { state.ov[el.dataset.k] = !state.ov[el.dataset.k]; renderMarket(); requestAnimationFrame(drawChart); return; }
    if (act === 'select') {
      state.sel = el.dataset.code;
      state.mkt = 'fut';
      renderMarket(); requestAnimationFrame(function () { drawChart(); drawEquity(); });
      return;
    }
    if (act === 'selstk') {
      state.selStock = el.dataset.code;
      state.mkt = 'stk';
      renderMarket(); renderCompany();
      requestAnimationFrame(drawChart);
      return;
    }
    if (act === 'focus') {
      var c0 = el.dataset.code;
      if (/^STK\./.test(c0)) { state.selStock = c0.slice(4); state.mkt = 'stk'; }
      else { state.sel = c0; state.mkt = 'fut'; }
      renderMarket(); requestAnimationFrame(drawChart);
      return;
    }
    if (act === 'verify') { showVerifyModal(el.dataset.id); return; }
    if (act === 'vtier') {
      r = E.verify(el.dataset.id, el.dataset.k);
      $('#modal').classList.add('hide');
      toast(r.msg, r.ok ? (r.est >= 0.5 ? 'ok' : 'bad') : 'bad');
      renderAll(); return;
    }
    if (act === 'close-modal') { $('#modal').classList.add('hide'); return; }
    if (act === 'watch') {
      var code = el.dataset.code;
      E.addArchive('target', 'WT-' + String(Date.now()).slice(-4), code,
        '加入关注：' + code, ['#标的:' + code, '#类型:关注'], {});
      toast('已入档 ' + code, 'ok');
      renderArchive(); return;
    }
    if (act === 'trade') {
      var dir = parseInt(el.dataset.dir, 10);
      var lots = Math.max(1, parseInt($('#inp-lots').value, 10) || 1);
      var c = state.mkt === 'stk' ? 'STK.' + $('#sel-stock').value : $('#sel-contract').value;
      if (!c) { toast('无可用合约', 'bad'); return; }
      var ot = ($('#ord-type') || {}).value || 'market';
      var op = parseFloat(($('#ord-price') || {}).value) || 0;
      r = ot === 'market' ? E.trade(c, dir, lots) : E.placeOrder(c, dir, lots, ot, op);
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'cancel') {
      r = E.cancelOrder(el.dataset.id);
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'close') {
      r = E.closePos(el.dataset.id);
      toast(r.msg + ' ' + (r.pnl >= 0 ? '+' : '') + money(r.pnl), r.pnl >= 0 ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'scheme') { r = E.setScheme(el.dataset.s); toast(r.msg, r.ok ? 'ok' : 'bad'); renderAll(); return; }
    if (act === 'buytip') { r = E.buyTip(); toast(r.msg, r.ok ? 'ok' : 'bad'); renderAll(); return; }
    if (act === 'bribe') { r = E.bribe($('#br-analyst').value, state.sel, 1); toast(r.msg, r.ok ? 'ok' : 'bad'); renderAll(); return; }
    if (act === 'upchan') {
      r = E.upgradeChannel();
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'hire') {
      r = E.hireStock(el.dataset.code);
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'pubfc') {
      var code2 = $('#fc-code').value;
      var mag = parseFloat($('#fc-mag').value) / 100;
      var tg = parseInt($('#fc-target').value, 10);
      r = E.publishForecast(code2, state.fcDir || 1, mag, tg);
      toast(r.msg, r.ok ? 'ok' : 'bad');
      renderAll(); return;
    }
    if (act === 'fc-dir') {
      state.fcDir = parseInt(el.dataset.dir, 10);
      [].forEach.call(el.parentNode.querySelectorAll('.seg'), function (b) { b.classList.toggle('on', b === el); });
      return;
    }

    /* 存档 / 读档 */
    if (act === 'save') { showSaveModal('save'); return; }
    if (act === 'load') { showSaveModal('load'); return; }
    if (act === 'slot-save') { doSave(el.dataset.slot); return; }
    if (act === 'slot-load') { doLoad(el.dataset.slot); return; }
    if (act === 'slot-del') {
      if (window.BakerSave) BakerSave.remove(el.dataset.slot);
      else localStorage.removeItem('baker.' + el.dataset.slot);
      showSaveModal('load'); return;
    }
    if (act === 'continue-run') {
      var cr = E.revive();
      $('#modal').classList.add('hide');
      renderAll(); autosave();
      toast(cr.msg, cr.ok ? 'ok' : 'bad');
      return;
    }
  });

  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'ar-q') { state.arQuery = ev.target.value; renderArchiveList(); }
    if (ev.target.id === 'inp-lots') {
      var lots = Math.max(1, parseInt(ev.target.value, 10) || 1);
      if (state.mkt === 'stk') {
        var st = E.stk[state.selStock];
        if (st && $('#est')) $('#est').textContent = '1 手 = 100 股 · 保证金约 ' +
          money(st.price * lots * C.STOCK_UNIT * C.STOCK_MARGIN) + ' · 费率 ' + (C.STOCK_FEE * 100).toFixed(2) + '%';
      } else {
        var exps = (E.exps || C.EXPIRIES).filter(function (e) { return e > E.turn; });
        if (exps.length && $('#est')) {
          $('#est').textContent = '保证金约 ' + money(E.future(state.sel, exps[0]) * lots * C.UNIT * C.MARGIN)
            + ' · 费率 ' + (C.FEE * 100).toFixed(2) + '%';
        }
      }
    }
  });

  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'ar-kind') { state.arKind = ev.target.value; renderArchiveList(); }
    if (ev.target.id === 'sel-contract') state.contract = ev.target.value;
    if (ev.target.id === 'sel-stock') { state.selStock = ev.target.value; renderCompany(); requestAnimationFrame(drawChart); }
    if (ev.target.id === 'ord-type') {
      var t = ev.target.value;
      state.ordType = t;
      var bid = parseFloat(ev.target.dataset.bid) || 0;
      var ask = parseFloat(ev.target.dataset.ask) || 0;
      var pi = $('#ord-price');
      if (pi) {
        pi.disabled = t === 'market';
        if (t === 'limit') pi.value = (bid * 0.995).toFixed(1);
        if (t === 'stop') pi.value = (bid * 0.98).toFixed(1);
        state.ordPrice = null;
      }
    }
  });

  /* 十字光标 */
  document.addEventListener('mousemove', function (ev) {
    var cv = ev.target;
    if (!cv || cv.id !== 'cv-price') { if (state.hover != null) { state.hover = null; drawChart(); } return; }
    var rect = cv.getBoundingClientRect();
    var arr = (E.candlesOf(instOf()) || []).slice(-64);
    if (!arr.length) return;
    var padL = 6, padR = 60;
    var plotW = rect.width - padL - padR;
    var i = Math.floor((ev.clientX - rect.left - padL) / (plotW / arr.length));
    if (i < 0 || i >= arr.length) i = null;
    if (i !== state.hover) { state.hover = i; drawChart(); }
  });

  /* ───────── 存档 ───────── */
  var SLOTS = ['slot1', 'slot2', 'slot3', 'auto'];

  function slotInfo(key) {
    if (window.BakerSave) return BakerSave.info(key);
    var raw = localStorage.getItem('baker.' + key);
    if (!raw) return null;
    try {
      var d = JSON.parse(raw);
      return { turn: d.turn, mode: d.mode, eq: null, savedAt: d.savedAt, size: raw.length };
    } catch (e) { return null; }
  }

  function showSaveModal(kind) {
    var u = window.BakerSave ? BakerSave.usage() : null;
    var rows = SLOTS.map(function (k) {
      var info = slotInfo(k);
      var label = k === 'auto' ? '自动存档' : '存档位 ' + k.slice(4);
      var desc = info
        ? 'D' + info.turn + ' · ' + (info.mode === 'multi' ? '多人' : '单人') + ' · '
          + (info.size / 1024).toFixed(0) + ' KB · ' + new Date(info.savedAt).toLocaleString('zh-CN')
        : '空';
      return '<div class="slot"><div><b>' + label + '</b><span class="dim">' + desc + '</span></div><div class="slotbtns">'
        + '<button class="mini" data-act="slot-save" data-slot="' + k + '"' + (k === 'auto' ? ' disabled' : '') + '>存</button>'
        + '<button class="mini" data-act="slot-load" data-slot="' + k + '"' + (info ? '' : ' disabled') + '>读</button>'
        + (info ? '<button class="mini ghost" data-act="slot-del" data-slot="' + k + '">删</button>' : '')
        + '</div></div>';
    }).join('');
    var difName = (window.BakerData182 && window.__E && window.__E.diff) ? BakerData182.labelOf(window.__E.diff) : '';
    var scope = u
      ? '<div class="hintline">当前存档区：<b>' + u.label + (difName ? ' · 难度 ' + difName : '') + '</b> · 本区已用 ' + (u.total / 1024).toFixed(0) + ' KB'
        + (u.available ? '' : ' · <b class="down">本地存储不可用</b>') + '</div>'
      : '';
    $('#modal').classList.remove('hide');
    $('#modal').innerHTML = '<div class="mbox">'
      + '<h2>' + (kind === 'save' ? '存档' : '读档') + '</h2>'
      + scope
      + '<div class="hintline">剧情 / 沉浸 / 单人 / 多人各自独立存档，读档不会串档。存档会保留随机数状态，读档后新闻与事件的走向与存档那一刻一致。</div>'
      + rows
      + '<div class="mbtns"><button data-act="close-modal">关闭</button></div></div>';
  }

  function doSave(key) {
    if (window.BakerSave) {
      var r = BakerSave.write(key, E.serialize());
      if (r.ok) toast('已存档到 ' + key + '（' + (r.bytes / 1024).toFixed(0) + ' KB）', 'ok');
      else toast('存档失败：' + r.error, 'bad');
    } else {
      try {
        localStorage.setItem('baker.' + key, E.serialize());
        toast('已存档到 ' + key, 'ok');
      } catch (e) { toast('存档失败：' + e.message, 'bad'); }
    }
    showSaveModal('save');
  }

  function doLoad(key) {
    var raw = window.BakerSave ? BakerSave.read(key) : localStorage.getItem('baker.' + key);
    if (!raw) return toast('存档不存在', 'bad');
    try {
      E = BakerEngine.fromJSON(raw);
      E.endless = true;
      if (!(E.maxTurn >= 1e6)) E.maxTurn = 1e6;
      var revived = false;
      if (E.state === 'over') { E.revive(); revived = true; }
      window.__baker = E;
      window.__E = E;
      $('#modal').classList.add('hide');
      state.hover = null;
      renderAll();
      toast('已读档：D' + E.turn + (revived ? '（旧终局已取消，继续经营）' : ''), 'ok');
    } catch (e) { toast('读档失败：' + e.message, 'bad'); }
  }
  /* v18.5 剧情模式独立入口用：让叙事层能请求自动读档 */
  window.__loadSlot = doLoad;

  var advLock = false;
  $('#btn-next').addEventListener('click', function () {
    if (advLock) return;
    if (E.state === 'over') { showResult(); return; }
    advLock = true;
    setTimeout(function () { advLock = false; }, 260);
    E.advance();
    autosave();
    renderAll();
    if (E.state === 'over') showResult();
  });

  function showResult() {
    var r = E.result || { ret: E.equity() / E.startCash - 1, sus: E.susTotal(), rating: 'C', equity: E.equity() };
    var m = $('#modal');
    m.classList.remove('hide');
    m.innerHTML = '<div class="mbox">'
      + '<div class="mgrade g-' + r.rating + '">' + r.rating + '</div>'
      + '<h2>' + (E.endless ? '本局结算（可继续）' : '本季结算') + '</h2>'
      + '<div class="kv"><span>期末净值</span><b>' + money(r.equity) + '</b></div>'
      + '<div class="kv"><span>收益率</span><b class="' + cls(r.ret) + '">' + pct(r.ret, 1) + '</b></div>'
      + '<div class="kv"><span>监察值</span><b>' + r.sus + '</b></div>'
      + '<div class="kv"><span>知名度</span><b>' + Math.round(E.fame) + '</b></div>'
      + '<div class="kv"><span>已缴 / 避税</span><b>' + money(E.paidTax) + ' / ' + money(E.avoidedTax) + '</b></div>'
      + '<div class="mbtns">'
      + (E.endless ? '<button data-act="continue-run">继续经营</button>' : '')
      + '<button onclick="location.reload()">再来一局</button>'
      + '<a class="mbtn" href="index.html">返回大厅</a></div></div>';
  }

  if (!E.complex) {
    ['#tab-macro', '#tab-books'].forEach(function (sel) {
      var n = $(sel);
      if (n) n.style.display = 'none';
    });
    var pm = $('#pane-macro'), pb = $('#pane-books');
    if (pm) pm.classList.add('hide');
    if (pb) pb.classList.add('hide');
    if (state.mkt === 'arb') state.mkt = 'fut';
  }

  renderAll();
  window.__E = E;

  /* ───────── v7：实时推进 ───────── */
  function rtTick() {
    if (E.state === 'over') { rtStop(); showResult(); return; }
    var r = E.tick();
    autosave();
    renderAll();
    if (r && r.day) renderRtBar();
    if (r && r.done) { rtStop(); showResult(); }
  }
  function rtStart() {
    if (!rt.on || rt.timer) return;
    rt.timer = setInterval(function () {
      if (rt.paused) return;
      rtTick();
    }, rt.base / rt.speed);
  }
  function rtStop() {
    if (rt.timer) { clearInterval(rt.timer); rt.timer = null; }
  }
  function renderRtBar() {
    var bar = $('#rtbar');
    if (!rt.on) { if (bar) bar.classList.add('hide'); return; }
    if (bar) bar.classList.remove('hide');
    var b = $('#btn-next');
    if (b) b.classList.add('hide');
    if (!bar) return;
    var t = E.tickIdx || 0;
    var phase = window.__rtLocked
      ? '<span class="rtbtn on rtlk">⏳ 时间锁</span>'
      : '<button class="rtbtn' + (rt.paused ? ' warn' : '') + '" data-act="rt-toggle">'
        + (rt.paused ? (E.turn <= 1 ? '▶ 开始' : '▶ 继续') : '⏸ 暂停') + '</button>';
    bar.innerHTML = phase
      + [1, 2, 4, 6, 8].map(function (s) {
        return '<button class="rtbtn' + (rt.speed === s ? ' on' : '') + '" data-act="rt-speed" data-s="' + s + '">' + s + '×</button>';
      }).join('')
      + '<button class="rtbtn" data-act="rt-skip">跳到日终 ⏭</button>'
      + '<span class="rtclock">D' + String(Math.min(E.turn, E.maxTurn)).padStart(2, '0')
      + ' · ' + (t + 1) + '/' + (E.TICKS_PER_DAY || 8) + ' 时</span>';
  }
  if (rt.on) {
    renderRtBar();
    rtStart();
  }
  /* v18.2：把实时控制暴露给实验版入口 */
  window.__rtCtl = { start: rtStart, stop: rtStop, tick: rtTick, render: renderRtBar, state: rt };
})();
