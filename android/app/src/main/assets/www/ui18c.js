/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v18.4 运营补全 · UI 层
   一级「运营」页签 + 10 个子页：
     总览 / 产线 / 物流 / 订单 / 合同板 / 城市 / 渠道 / 人力 / 研发 / 合规
   接管 v18.3 的运营渲染（W.BakerOps18），动作统一 ops4-* 前缀，
   避免与 v18.3 的 ops18-* 捕获监听互相吞事件。
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var W = typeof window !== 'undefined' ? window : root;
  var B3 = W.BAKER_DATA18B || {};
  var B4 = W.BAKER_DATA18C || {};
  var CITIES = B4.CITIES || [];
  var CHANNELS = B4.CHANNELS || [];
  var STEPS = B3.STEPS || [];
  var ROUTES = B3.ROUTES || [];
  var RND = B3.RND_PROJECTS || [];
  var SKILLS = B3.SKILLS || [];

  var st = { sub: 'ov', ledgerLine: 'all' };

  function $(s) { return document.querySelector(s); }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function M(n) {
    n = Math.round(Number(n) || 0);
    var a = Math.abs(n), s = n < 0 ? '-¥' : '¥';
    if (a >= 1e8) return s + (a / 1e8).toFixed(2) + '亿';
    if (a >= 1e6) return s + (a / 1e4).toFixed(0) + '万';
    if (a >= 1e4) return s + (a / 1e4).toFixed(1) + '万';
    return s + a.toLocaleString('en-US');
  }
  function toast(msg) {
    if (W.__toast) { try { W.__toast(msg); return; } catch (e) { } }
    if (W.toast) { try { W.toast(msg); return; } catch (e) { } }
    var el = $('#hint'); if (el) el.textContent = msg;
  }
  function rerender() {
    if (W.__renderAll) { try { W.__renderAll(); return; } catch (e) { } }
    render();
  }
  function eng() { return W.__baker; }
  function after() {
    if (W.__autosave) { try { W.__autosave(); } catch (e) { } }
    rerender();
  }
  function routeMeta(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return ROUTES[i];
    return ROUTES[0] || { id: 'std', name: '常规干线', fee: 0.006, days: 1, risk: 0.002, minQty: 0 };
  }
  function cityMeta(id) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].id === id) return CITIES[i];
    return CITIES[0] || { id: 'lm', name: '龙门', demandMul: 1, feeAdd: 0, riskAdd: 0, daysAdd: 0 };
  }
  function chanMeta(id) {
    for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].id === id) return CHANNELS[i];
    return CHANNELS[0] || { id: 'direct', name: '直销', pxMul: 1, demandMul: 1, feeMul: 1, brandReq: 0 };
  }
  function rndMeta(id) {
    for (var i = 0; i < RND.length; i++) if (RND[i].id === id) return RND[i];
    return null;
  }
  function srcName(code) {
    var D = W.BAKER_DATA || {};
    var list = D.SOURCES || D.SRC || [];
    for (var i = 0; i < list.length; i++) if (list[i].code === code || list[i].key === code) return list[i].name || code;
    return code;
  }
  function lineName(e, id) {
    var s = (e.ops.sites || []).filter(function (x) { return x.id === id; })[0];
    return s ? (s.name || s.type) : String(id);
  }
  function codeName(e, code) {
    if (!code) return '—';
    if (e.cm && e.cm[code]) return e.cm[code].name || code;
    return code;
  }

  /* ── 顶部 ─────────────────────────────────────────────────── */
  function head(e) {
    var S = e.ops18init();
    var F = e.ops184init();
    var steps = (S.trace && S.trace.steps) || [];
    var chips = '';
    for (var i = 0; i < STEPS.length; i++) {
      var sp = null;
      for (var j = 0; j < steps.length; j++) if (steps[j].n === STEPS[i].n) sp = steps[j];
      var val = sp ? (sp.rev > 0 ? '+' + M(sp.rev) : (sp.cost > 0 ? '−' + M(sp.cost) : '·')) : '·';
      chips += '<span class="o18step' + (sp && sp.rev > 0 ? ' rev' : (sp && sp.cost > 0 ? ' cost' : '')) + '">' +
        '<i>' + STEPS[i].n + '</i>' + esc(STEPS[i].short) + '<b>' + val + '</b></span>';
    }
    var open = (e.ops184Offers ? e.ops184Offers().length : 0);
    return '<div class="o18head">' +
      '<b>运营</b><span class="o18sub">八步日结 · 合同与渠道</span>' +
      '<span class="o18tag">第 ' + (e.turn || 0) + ' 回合</span>' +
      '<span class="o18tag">现金 ' + M(e.cash) + '</span>' +
      '<span class="o18tag">品牌 ' + Math.round(F.brand || 50) + '</span>' +
      '<span class="o18tag">合同 ' + open + ' 份待签</span>' +
      '</div>' +
      '<div class="o18chips">' + chips + '</div>' +
      '<div class="o18subnav">' + subsNav() + '</div>';
  }

  var SUBS = [
    { id: 'ov', name: '总览' }, { id: 'line', name: '产线' }, { id: 'logi', name: '物流' },
    { id: 'order', name: '订单' }, { id: 'board', name: '合同板' }, { id: 'city', name: '城市' },
    { id: 'chan', name: '渠道' }, { id: 'staff', name: '人力' }, { id: 'rnd', name: '研发' },
    { id: 'comp', name: '合规' }
  ];
  function subsNav() {
    return SUBS.map(function (s) {
      return '<button class="o18tab' + (st.sub === s.id ? ' on' : '') + '" data-act="ops4-sub" data-sub="' + s.id + '">' + s.name + '</button>';
    }).join('');
  }

  /* ── 总览（沿用 v18.3 口径，加品牌/合同提示） ─────────────── */
  function viewOv(e) {
    var ov = e.ops18overview();
    var S = e.ops18init(), F = e.ops184init();
    var trace = S.trace || { steps: [] };
    var led = e.ops18ledger({ limit: 200 }).filter(function (r) { return r.tt === (trace.tt || 0); });
    function moneyTop(key) {
      return led.slice().sort(function (a, b) { return (b[key] || 0) - (a[key] || 0); })
        .filter(function (r) { return (r[key] || 0) > 0.5; }).slice(0, 3)
        .map(function (r) { return '<div class="o18qrow"><span>' + esc(r.name) + '</span><b>' + M(r[key]) + '</b></div>'; })
        .join('') || '<div class="o18empty">本回合没有发生</div>';
    }
    var lose = Object.keys(ov.stats).map(function (k) { return ov.stats[k]; })
      .filter(function (x) { return x.net < -1; })
      .sort(function (a, b) { return a.net - b.net; }).slice(0, 3);
    var loseHtml = lose.length ? lose.map(function (x) {
      return '<div class="o18qrow"><span>' + esc(lineName(e, x.id)) + '</span><b class="neg">' + M(x.net) + '</b></div>';
    }).join('') : '<div class="o18empty">没有持续亏损的产线</div>';
    return '<div class="o18q">' +
      '<div class="o18qcard"><div class="o18qh">钱从哪来</div>' + moneyTop('rev') + '<div class="o18qn">上回合收入 ' + M(ov.last.rev) + '</div></div>' +
      '<div class="o18qcard"><div class="o18qh">钱花在哪</div>' + moneyTop('cost') + '<div class="o18qn">上回合支出 ' + M(ov.last.cost) + '</div></div>' +
      '<div class="o18qcard"><div class="o18qh">品牌 / 合同</div>' +
      '<div class="o18qrow"><span>品牌</span><b>' + Math.round(F.brand || 50) + ' / 100</b></div>' +
      '<div class="o18qrow"><span>待签报价</span><b>' + (e.ops184Offers().length) + ' 份</b></div>' +
      '<div class="o18qrow"><span>累计履约 / 违约</span><b>' + (F.delivered || 0) + ' / ' + (F.miss || 0) + '</b></div></div>' +
      '</div>' +
      '<div class="o18layers">' + ov.layers.map(function (l) {
        return '<div class="o18layer"><div class="o18lh"><span>' + esc(l.name) + '</span><b>' + l.score + '</b></div>' +
          '<div class="o18lbar"><i style="width:' + Math.max(2, Math.min(100, l.score)) + '%"></i></div>' +
          '<div class="o18lq">' + esc(l.q) + '</div></div>';
      }).join('') + '</div>' +
      '<div class="o18sec">现在该做什么</div>' +
      '<div class="o18todo">' + ov.todos.map(function (t) {
        return '<div class="o18t ' + esc(t.kind) + '">' + esc(t.text) + '</div>';
      }).join('') + '</div>' +
      '<div class="o18sec">产出账 <span class="o18n">收入 / 支出两列，点行看明细</span></div>' +
      '<div class="o18filter">产线：<select data-act="ops4-ledger-line">' +
      '<option value="all">全部</option>' + (e.ops.sites || []).map(function (s) {
        return '<option value="' + esc(s.id) + '"' + (st.ledgerLine === s.id ? ' selected' : '') + '>' + esc(s.name || lineName(e, s.id)) + '</option>';
      }).join('') + '</select></div>' +
      ledgerTable(e, st.ledgerLine);
  }

  function ledgerTable(e, line) {
    var rows = e.ops18ledger({ limit: 16, line: line });
    if (!rows.length) return '<div class="o18empty">还没有账目：先建产线、卖一轮货。</div>';
    return '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>回合</th><th>科目</th><th class="r">收入</th><th class="r">支出</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td class="dim">' + (r.tt || 0) + '</td><td>' + esc(r.name) +
          (r.line && r.line !== '*' ? '<span class="o18l">' + esc(lineName(e, r.line)) + '</span>' : '') +
          '</td><td class="r">' + (r.rev ? M(r.rev) : '·') + '</td><td class="r neg">' + (r.cost ? M(r.cost) : '·') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ── 产线（含城市/路线/渠道摘要） ─────────────────────────── */
  function viewLine(e) {
    var S = e.ops18init(), F = e.ops184init();
    var sites = e.ops.sites || [];
    if (!sites.length) {
      return '<div class="o18empty">还没有产线。先建一条，再谈城市与渠道：</div>' +
        '<div class="o18grid">' + [['mine', '源石采矿站', 62000], ['refine', '棱晶精炼厂', 88000], ['plant', '设备装配厂', 134000]]
          .map(function (x) {
            return '<div class="o18card"><b>' + x[1] + '</b><span class="o18n">造价 ' + M(x[2]) + '</span>' +
              '<button class="o18btn" data-act="ops4-build" data-type="' + x[0] + '">建厂</button></div>';
          }).join('') + '</div>';
    }
    var stats = e.ops18lineStats();
    return '<div class="o18grid">' + sites.map(function (s) {
      var L = S.lines[s.id] || { route: 'std' };
      var city = cityMeta(F.city[s.id] || 'lm');
      var ch = chanMeta(F.channel[s.id] || 'direct');
      var r = routeMeta(L.route);
      var p = stats[s.id] || { rev: 0, cost: 0, net: 0 };
      var cond = s.cond === undefined ? 100 : s.cond;
      var condK = cond >= 60 ? 'ok' : (cond >= 40 ? 'mid' : 'bad');
      var cityRoutes = (B4.routesFor ? B4.routesFor(city.id) : ROUTES.slice(0, 3));
      return '<div class="o18card o18line">' +
        '<div class="o18lh"><b>' + esc(lineName(e, s.id)) + '</b><span class="o18lv">Lv.' + (s.lv || 1) + '</span></div>' +
        '<div class="o18meter"><i class="' + condK + '" style="width:' + Math.max(2, Math.min(100, cond)) + '%"></i><span>耐久 ' + Math.round(cond) + '%</span></div>' +
        '<div class="o18meta">工艺 ' + (s.qual || 0) + ' · 自动化 ' + (s.auto || 0) + ' · 日净 ' +
        '<b class="' + (p.net >= 0 ? 'pos' : 'neg') + '">' + M(p.net) + '</b></div>' +
        '<div class="o18meta">城市 ' + esc(city.name) + ' · 渠道 ' + esc(ch.name) + ' · 路线 ' + esc(r.name) + '</div>' +
        '<div class="o18routes">' + cityRoutes.map(function (x) {
          return '<button class="o18r' + (L.route === x.id ? ' on' : '') + '" data-act="ops4-route" data-site="' + esc(s.id) + '" data-r="' + x.id + '" title="' + esc(x.note || '') + '">' + esc(x.name.split('·')[1] || x.name) + '</button>';
        }).join('') + '</div>' +
        '<div class="o18acts">' +
        '<button class="o18btn" data-act="ops4-repair" data-site="' + esc(s.id) + '">检修</button>' +
        '<button class="o18btn" data-act="ops4-qual" data-site="' + esc(s.id) + '">品质 +</button>' +
        '<button class="o18btn" data-act="ops4-auto" data-site="' + esc(s.id) + '">自动化 +</button>' +
        '<button class="o18btn gold" data-act="ops4-proj" data-site="' + esc(s.id) + '">推演 6 回合</button>' +
        '</div>' +
        '<div class="o18n">费率 ' + (r.fee * 100).toFixed(2) + '% · ' + (r.days === 0 ? '当日达' : r.days + ' 日达') + ' · 事故 ' + (r.risk * 100).toFixed(2) + '%（含城市风险 ' + (city.riskAdd * 100).toFixed(2) + '%）</div>' +
        '</div>';
    }).join('') + '</div>';
  }

  /* ── 物流 ─────────────────────────────────────────────────── */
  function viewLogi(e) {
    var S = e.ops18init(), F = e.ops184init();
    var sites = e.ops.sites || [];
    var count = {};
    sites.forEach(function (s) { var l = S.lines[s.id] || {}; var k = l.route || 'std'; count[k] = (count[k] || 0) + 1; });
    var last = S.last || {};
    return '<div class="o18sec">城市专线 <span class="o18n">费率按成交额计；改路线去「产线」页，每个城市三条线</span></div>' +
      '<div class="o18grid">' + CITIES.map(function (c) {
        var rs = B4.routesFor ? B4.routesFor(c.id) : [];
        return '<div class="o18card"><div class="o18lh"><b>' + esc(c.name) + '</b><span class="o18lv">' + esc(c.region) + '</span></div>' +
          '<div class="o18meta">需求 ×' + c.demandMul.toFixed(2) + ' · 运费 +' + (c.feeAdd * 100).toFixed(2) + '% · 风险 +' + (c.riskAdd * 100).toFixed(2) + '% · 在途 +' + c.daysAdd + ' 天</div>' +
          '<div class="o18n">' + esc(c.note) + '</div>' +
          '<div class="o18n">' + rs.map(function (r) { return esc(r.name.split('·')[1]); }).join(' / ') + '</div></div>';
      }).join('') + '</div>' +
      '<div class="o18sec">上回合发运</div>' +
      '<div class="o18q"><div class="o18qcard"><div class="o18qh">运费</div><div class="o18big">' + M(last.fee || 0) + '</div></div>' +
      '<div class="o18qcard"><div class="o18qh">事故赔付</div><div class="o18big">' + M(last.acc || 0) + '</div></div>' +
      '<div class="o18qcard"><div class="o18qh">占收入</div><div class="o18big">' + (last.rev > 0 ? (((last.fee || 0) + (last.acc || 0)) / last.rev * 100).toFixed(1) : '0.0') + '%</div></div></div>' +
      '<div class="o18n">研发「港口调度算法」运费 −8%；城市风险会额外触发区域事故赔付。</div>';
  }

  /* ── 订单 ─────────────────────────────────────────────────── */
  function viewOrder(e) {
    var o = e.ops || {};
    var cs = (o.contracts || []).filter(function (c) { return (c.left || 0) > 0; });
    return '<div class="o18sec">长协交付 <span class="o18n">违约按货值 12% 罚；解约另付 5%</span></div>' +
      (cs.length ? '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>合同</th><th>品类</th><th class="r">每回合</th><th class="r">单价</th><th class="r">剩余回款</th><th></th></tr></thead><tbody>' +
        cs.map(function (c) {
          var dt = c.v184 ? ('<span class="o18l">' + esc(chanMeta(c.v184.ch).name) + ' · ' + esc(cityMeta(c.v184.city).name) + '</span>') : '';
          return '<tr><td>' + esc(c.id || '—') + dt + '</td><td>' + esc(codeName(e, c.code)) + '</td><td class="r">' + (c.qty || 0) +
            '</td><td class="r">' + M(c.px || 0) + '</td><td class="r">' + M((c.left || 0) * (c.qty || 0) * (c.px || 0)) + '</td>' +
            '<td><button class="o18btn" data-act="ops4-cancel" data-id="' + esc(c.id) + '">解约</button></td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<div class="o18empty">没有待交付长协；去「合同板」签一份。</div>') +
      '<div class="o18sec">公司招标 / 合同</div>' +
      (e.corp ? '<div class="o18n">公司「' + esc(e.corp.name || '未命名') + '」在营，招标请在「经营」页处理。</div>'
        : '<div class="o18empty">尚未成立公司；沉浸模式进入后会自带公司。</div>') +
      '<div class="o18n">提示：交付层健康度看的是“长协窗口”，不是“货有没有”。</div>';
  }

  /* ── 合同板 ───────────────────────────────────────────────── */
  function viewBoard(e) {
    var F = e.ops184init();
    var offers = e.ops184Offers().slice().sort(function (a, b) { return b.px - a.px; });
    var brand = Math.round(F.brand || 50);
    return '<div class="o18q">' +
      '<div class="o18qcard"><div class="o18qh">品牌</div><div class="o18big">' + brand + '</div>' +
      '<div class="o18meter"><i class="' + (brand >= 60 ? 'ok' : (brand >= 30 ? 'mid' : 'bad')) + '" style="width:' + Math.max(2, brand) + '%"></i></div>' +
      '<div class="o18n">履约 +0.8/单，违约 −3/单；越高报价溢价越高、越能开出口/零售。</div></div>' +
      '<div class="o18qcard"><div class="o18qh">累计</div><div class="o18qrow"><span>签约</span><b>' + (F.signed || 0) + ' 份</b></div>' +
      '<div class="o18qrow"><span>履约</span><b>' + (F.delivered || 0) + '</b></div>' +
      '<div class="o18qrow"><span>违约</span><b class="neg">' + (F.miss || 0) + '</b></div></div>' +
      '<div class="o18qcard"><div class="o18qh">营销</div><div class="o18big">' + M(B4.CONTRACT && B4.CONTRACT.marketCost || 20000) + '</div>' +
      '<div class="o18n">一次买断品牌 +' + ((B4.CONTRACT && B4.CONTRACT.marketGain) || 6) + '；累计投入 ' + M(F.marketing || 0) + '。</div></div>' +
      '</div>' +
      '<div class="o18acts big"><button class="o18btn gold" data-act="ops4-market">品牌营销（' + M(B4.CONTRACT && B4.CONTRACT.marketCost || 20000) + '）</button></div>' +
      '<div class="o18sec">待签报价 <span class="o18n">报价随现货价浮动，3 回合过期；签约后由长协系统自动交付</span></div>' +
      (offers.length ? '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>报价</th><th>品类</th><th class="r">每回合</th><th class="r">单价</th><th class="r">溢价</th><th class="r">期限</th><th>渠道 / 城市</th><th></th></tr></thead><tbody>' +
        offers.map(function (o) {
          return '<tr><td>' + esc(o.id) + '</td><td>' + esc(o.name || codeName(e, o.code)) + '</td><td class="r">' + o.qty +
            '</td><td class="r">' + M(o.px) + '</td><td class="r">+' + (o.prem || 0) + '%</td><td class="r">' + o.turns + ' 回合</td>' +
            '<td>' + esc(chanMeta(o.ch).name) + ' · ' + esc(cityMeta(o.city).name) + '</td>' +
            '<td><button class="o18btn gold" data-act="ops4-sign" data-id="' + esc(o.id) + '">签约</button>' +
            '<button class="o18btn" data-act="ops4-decline" data-id="' + esc(o.id) + '">拒绝</button></td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<div class="o18empty">本回合没有新报价；过一回合会再来。</div>') +
      '<div class="o18sec">最近履约日志</div>' +
      ((F.log || []).length ? '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>回合</th><th>事件</th></tr></thead><tbody>' +
        F.log.slice(-10).reverse().map(function (l) {
          return '<tr><td class="dim">' + (l.tt || 0) + '</td><td>' + esc(l.text) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="o18empty">还没有履约记录。</div>');
  }

  /* ── 城市 ─────────────────────────────────────────────────── */
  function viewCity(e) {
    var F = e.ops184init();
    var sites = e.ops.sites || [];
    return '<div class="o18sec">城市环境</div>' +
      '<div class="o18grid">' + CITIES.map(function (c) {
        var n = sites.filter(function (s) { return (F.city[s.id] || 'lm') === c.id; }).length;
        return '<div class="o18card"><div class="o18lh"><b>' + esc(c.name) + '</b><span class="o18lv">' + esc(c.region) + ' · ' + n + ' 条线</span></div>' +
          '<div class="o18meta">需求 ×' + c.demandMul.toFixed(2) + ' · 运费 +' + (c.feeAdd * 100).toFixed(2) + '%</div>' +
          '<div class="o18meta">风险 +' + (c.riskAdd * 100).toFixed(2) + '% · 在途 +' + c.daysAdd + ' 天</div>' +
          '<div class="o18n">' + esc(c.note) + '</div></div>';
      }).join('') + '</div>' +
      '<div class="o18sec">产线所在城市 <span class="o18n">城市决定需求、运费与事故风险，不影响已签合同</span></div>' +
      (sites.length ? '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>产线</th><th>当前城市</th><th>改派</th></tr></thead><tbody>' +
        sites.map(function (s) {
          var cur = cityMeta(F.city[s.id] || 'lm');
          return '<tr><td>' + esc(lineName(e, s.id)) + '</td><td>' + esc(cur.name) + '</td><td>' +
            '<select data-act="ops4-city" data-site="' + esc(s.id) + '">' + CITIES.map(function (c) {
              return '<option value="' + c.id + '"' + (c.id === cur.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
            }).join('') + '</select></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="o18empty">还没有产线。</div>');
  }

  /* ── 渠道 ─────────────────────────────────────────────────── */
  function viewChan(e) {
    var F = e.ops184init();
    var sites = e.ops.sites || [];
    var brand = Math.round(F.brand || 50);
    return '<div class="o18sec">四条渠道 <span class="o18n">渠道决定合同报价的单价、数量与运费系数</span></div>' +
      '<div class="o18grid">' + CHANNELS.map(function (c) {
        var ok = brand >= (c.brandReq || 0);
        return '<div class="o18card' + (ok ? '' : ' dim') + '"><div class="o18lh"><b>' + esc(c.name) + '</b><span class="o18lv">' + (ok ? '可开' : '需品牌 ' + c.brandReq) + '</span></div>' +
          '<div class="o18meta">单价 ×' + c.pxMul.toFixed(2) + ' · 需求 ×' + c.demandMul.toFixed(2) + ' · 运费 ×' + c.feeMul.toFixed(2) + '</div>' +
          '<div class="o18n">' + esc(c.note) + '</div></div>';
      }).join('') + '</div>' +
      '<div class="o18sec">产线渠道</div>' +
      (sites.length ? '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>产线</th><th>当前渠道</th><th>改派</th></tr></thead><tbody>' +
        sites.map(function (s) {
          var cur = chanMeta(F.channel[s.id] || 'direct');
          return '<tr><td>' + esc(lineName(e, s.id)) + '</td><td>' + esc(cur.name) + '</td><td>' +
            '<select data-act="ops4-chan" data-site="' + esc(s.id) + '">' + CHANNELS.map(function (c) {
              var ok = brand >= (c.brandReq || 0);
              return '<option value="' + c.id + '"' + (c.id === cur.id ? ' selected' : '') + (ok ? '' : ' disabled') + '>' + esc(c.name) + (ok ? '' : '（品牌不足）') + '</option>';
            }).join('') + '</select></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="o18empty">还没有产线。</div>');
  }

  /* ── 人力 / 研发 / 合规（承接 v18.3） ─────────────────────── */
  function viewStaff(e) {
    var o = e.ops || {}, S = e.ops18init();
    var need = e.staffNeed ? e.staffNeed() : 0;
    var have = o.staff || 0;
    var morale = Math.round(o.morale || 72);
    var short = need > have;
    return '<div class="o18grid">' +
      '<div class="o18card"><div class="o18lh"><b>在岗</b><span class="o18lv">' + (short ? '缺编' : '满编') + '</span></div>' +
      '<div class="o18big">' + have + ' / ' + need + '</div><div class="o18n">缺编会拖低效率；自动补员只在现金 > 2000 时发生。</div></div>' +
      '<div class="o18card"><div class="o18lh"><b>士气</b><span class="o18lv">' + (morale >= 70 ? '稳' : (morale >= 50 ? '低' : '危险')) + '</span></div>' +
      '<div class="o18big">' + morale + '</div><div class="o18meter"><i class="' + (morale >= 70 ? 'ok' : (morale >= 50 ? 'mid' : 'bad')) + '" style="width:' + Math.max(2, morale) + '%"></i></div></div>' +
      '<div class="o18card"><div class="o18lh"><b>技能</b><span class="o18lv">训练 ' + (S.staff.training || 0) + ' 次</span></div>' +
      '<div class="o18big">' + (S.staff.skill || 3).toFixed(1) + '</div><div class="o18n">培训提升研发推进与良率口径（展示向）。</div></div>' +
      '</div>' +
      '<div class="o18acts big">' +
      '<button class="o18btn" data-act="ops4-hire" data-n="10">招募 10 人（' + M(8000) + '）</button>' +
      '<button class="o18btn" data-act="ops4-fire" data-n="5">裁撤 5 人</button>' +
      '<button class="o18btn" data-act="ops4-train">岗位培训（' + M(12000) + '）</button>' +
      '</div>' +
      (S.compliance.strike ? '<div class="o18t warn">劳资事件：' + esc(S.compliance.strike.text) + '</div>' : '') +
      '<div class="o18sec">技能清单</div><div class="o18tags">' + SKILLS.map(function (k) {
        return '<span class="o18tg" title="' + esc(k.note) + '">' + esc(k.name) + '</span>';
      }).join('') + '</div>';
  }

  function viewRnd(e) {
    var S = e.ops18init();
    var active = S.rnd.projects || [], done = S.rnd.finished || [];
    var avail = RND.filter(function (p) { return done.indexOf(p.id) < 0 && !active.filter(function (a) { return a.id === p.id; }).length; });
    return '<div class="o18sec">在建项目 <span class="o18n">最多同时 ' + ((B3.CAP && B3.CAP.projects) || 3) + ' 个</span></div>' +
      (active.length ? active.map(function (p) {
        var meta = rndMeta(p.id) || { name: p.id, turns: 3, eff: '' };
        var w = Math.max(2, Math.min(100, (p.p || 0) / meta.turns * 100));
        return '<div class="o18card"><div class="o18lh"><b>' + esc(meta.name) + '</b><span class="o18lv">' + (p.p || 0) + '/' + meta.turns + ' 回合</span></div>' +
          '<div class="o18lbar"><i style="width:' + w + '%"></i></div><div class="o18n">' + esc(meta.eff) + '</div></div>';
      }).join('') : '<div class="o18empty">没有在建项目。</div>') +
      '<div class="o18sec">可立项</div>' +
      '<div class="o18grid">' + (avail.map(function (p) {
        return '<div class="o18card"><div class="o18lh"><b>' + esc(p.name) + '</b><span class="o18lv">' + M(p.cost) + '</span></div>' +
          '<div class="o18meta">' + p.turns + ' 回合 · ' + esc(codeName(e, p.product === '*' ? '' : p.product) || '全线') + '</div>' +
          '<div class="o18n">' + esc(p.eff) + '</div>' +
          '<button class="o18btn gold" data-act="ops4-rnd" data-id="' + p.id + '">立项</button></div>';
      }).join('') || '<div class="o18empty">所有项目都已完成或在建。</div>') + '</div>' +
      (done.length ? '<div class="o18sec">已完成</div><div class="o18tags">' + done.map(function (id) {
        var m = rndMeta(id); return '<span class="o18tg done">' + esc(m ? m.name : id) + '</span>';
      }).join('') + '</div>' : '');
  }

  function viewComp(e) {
    var S = e.ops18init();
    var sus = e.sus || {};
    var keys = Object.keys(sus).filter(function (k) { return typeof sus[k] === 'number' && sus[k] > 0; });
    var score = e.ops18score();
    return '<div class="o18q"><div class="o18qcard"><div class="o18qh">合规分</div><div class="o18big">' + score + '</div>' +
      '<div class="o18n">收买/造谣会拉低；内部审计能降可疑度。</div></div>' +
      '<div class="o18qcard"><div class="o18qh">冻结</div><div class="o18big">' + ((e.freezeUntil || 0) > (e.turn || 0) ? ((e.freezeUntil || 0) - (e.turn || 0)) + ' 天' : '未冻结') + '</div></div>' +
      '<div class="o18qcard"><div class="o18qh">审计次数</div><div class="o18big">' + (S.compliance.auditAt || []).length + '</div></div></div>' +
      '<div class="o18acts big"><button class="o18btn gold" data-act="ops4-audit">内部审计（' + M(8000) + '，可疑度 −8%）</button></div>' +
      '<div class="o18sec">可疑度分项</div>' +
      (keys.length ? '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>来源</th><th class="r">可疑度</th></tr></thead><tbody>' + keys.map(function (k) {
        return '<tr><td>' + esc(srcName(k)) + '</td><td class="r">' + sus[k].toFixed(1) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="o18empty">账目干净，没有可疑度。</div>') +
      '<div class="o18sec">审计记录</div>' +
      ((S.compliance.auditAt || []).length ? '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>回合</th><th class="r">支出</th><th class="r">可疑度</th><th class="r">合规分</th></tr></thead><tbody>' +
        S.compliance.auditAt.slice(-6).reverse().map(function (a) {
          return '<tr><td>' + (a.tt || 0) + '</td><td class="r">' + M(a.cost) + '</td><td class="r">' + a.before + ' → ' + a.after + '</td><td class="r">' + a.score + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="o18empty">还没有审计记录。</div>');
  }

  /* ── 推演弹层 ─────────────────────────────────────────────── */
  function openProj(siteId) {
    var e = eng(); if (!e || !e.ops18project) return;
    var d = e.ops18project(siteId, 6);
    if (!d) { toast('这条产线没有可推演的商品'); return; }
    var old = $('#o18modal'); if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'o18modal';
    box.className = 'o18modal';
    box.innerHTML = '<div class="o18mbox" role="dialog" aria-label="推演">' +
      '<div class="o18mh"><b>' + esc(d.name) + ' · 未来 6 回合推演</b><button class="o18x" data-act="ops4-close">×</button></div>' +
      '<div class="o18n">只读投影：按当前耐久、路线与需求推未来价格压力；不写入存档。</div>' +
      '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>回合</th><th class="r">耐久</th><th class="r">产量</th><th class="r">spot</th><th class="r">理论价</th><th class="r">压力</th><th class="r">对冲缺口</th></tr></thead><tbody>' +
      d.rows.map(function (r) {
        return '<tr><td>' + r.tt + '</td><td class="r">' + r.cond + '%</td><td class="r">' + r.made + '</td><td class="r">' + r.spot +
          '</td><td class="r">' + r.theo + '</td><td class="r">' + r.impact + '%</td><td class="r ' + (r.gap > 0 ? 'neg' : 'pos') + '">' + M(r.gap) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="o18mfoot"><span>6 回合合计出货 ' + d.total + ' 单位</span>' +
      '<span>已持多头 ' + d.hedged + ' 单位</span></div></div>';
    document.body.appendChild(box);
  }
  function closeProj() { var el = $('#o18modal'); if (el) el.remove(); }

  /* ── 主渲染 ───────────────────────────────────────────────── */
  function render() {
    var pane = $('#pane-ops');
    if (!pane) return;
    var e = eng();
    if (!e || !e.ops184init) { pane.innerHTML = '<div class="o18empty">引擎未就绪。</div>'; return; }
    try { if (e.ops18migrate) e.ops18migrate(); } catch (err) { }
    try { e.ops184GenBoard(false); } catch (err) { }
    var body = '';
    if (st.sub === 'line') body = viewLine(e);
    else if (st.sub === 'logi') body = viewLogi(e);
    else if (st.sub === 'order') body = viewOrder(e);
    else if (st.sub === 'board') body = viewBoard(e);
    else if (st.sub === 'city') body = viewCity(e);
    else if (st.sub === 'chan') body = viewChan(e);
    else if (st.sub === 'staff') body = viewStaff(e);
    else if (st.sub === 'rnd') body = viewRnd(e);
    else if (st.sub === 'comp') body = viewComp(e);
    else body = viewOv(e);
    pane.innerHTML = head(e) + '<div class="o18body">' + body + '</div>';
  }

  /* ── 交互 ─────────────────────────────────────────────────── */
  function handle(act, el) {
    var e = eng(); if (!e) return;
    var res = null;
    if (act === 'ops4-sub') { st.sub = el.getAttribute('data-sub') || 'ov'; closeProj(); render(); return; }
    if (act === 'ops4-close') { closeProj(); return; }
    if (act === 'ops4-proj') { openProj(el.getAttribute('data-site')); return; }
    if (act === 'ops4-route') {
      res = e.ops18route(el.getAttribute('data-site'), el.getAttribute('data-r'));
      toast(res && res.ok ? '路线已改为 ' + res.route.name : (res ? res.msg : '改线失败'));
      after(); return;
    }
    if (act === 'ops4-mark') { /* 保留 */ return; }
    if (act === 'ops4-build') {
      res = e.opsBuild ? e.opsBuild(el.getAttribute('data-type')) : null;
      toast(res && res.ok ? '建厂已下单' : (res && res.msg ? res.msg : '建厂失败'));
      after(); return;
    }
    if (act === 'ops4-repair' || act === 'ops4-auto' || act === 'ops4-qual') {
      var fn = act === 'ops4-repair' ? 'ops11Repair' : (act === 'ops4-auto' ? 'ops11Auto' : 'ops11Qual');
      res = e[fn] ? e[fn](el.getAttribute('data-site')) : null;
      toast(res && res.ok ? '操作已执行' : (res && res.msg ? res.msg : '操作失败'));
      after(); return;
    }
    if (act === 'ops4-train') {
      res = e.ops18train ? e.ops18train() : null;
      toast(res && res.ok ? '培训完成，技能 ' + (res.skill || '') : (res && res.msg ? res.msg : '培训失败'));
      after(); return;
    }
    if (act === 'ops4-audit') {
      res = e.ops18audit ? e.ops18audit() : null;
      toast(res && res.ok ? '审计完成：可疑度 ' + res.before + ' → ' + res.after : (res && res.msg ? res.msg : '审计失败'));
      after(); return;
    }
    if (act === 'ops4-hire') {
      res = e.ops11Hire ? e.ops11Hire(Number(el.getAttribute('data-n') || 10)) : null;
      toast(res && res.ok !== false ? '已招募' : (res && res.msg ? res.msg : '招募失败'));
      after(); return;
    }
    if (act === 'ops4-fire') {
      res = e.ops11Fire ? e.ops11Fire(Number(el.getAttribute('data-n') || 5)) : null;
      toast(res && res.ok !== false ? '已裁撤' : (res && res.msg ? res.msg : '裁撤失败'));
      after(); return;
    }
    if (act === 'ops4-rnd') {
      res = e.ops18rndStart ? e.ops18rndStart(el.getAttribute('data-id')) : null;
      toast(res && res.ok ? '已立项：' + res.project.name : (res ? res.msg : '立项失败'));
      after(); return;
    }
    if (act === 'ops4-market') {
      res = e.ops184Market ? e.ops184Market() : null;
      toast(res && res.ok ? '营销完成：品牌 ' + res.brand : (res && res.msg ? res.msg : '营销失败'));
      after(); return;
    }
    if (act === 'ops4-sign') {
      res = e.ops184Sign ? e.ops184Sign(el.getAttribute('data-id')) : null;
      toast(res && res.ok ? '已签约：' + (res.offer ? res.offer.name : '') : (res && res.msg ? res.msg : '签约失败'));
      after(); return;
    }
    if (act === 'ops4-decline') {
      res = e.ops184Decline ? e.ops184Decline(el.getAttribute('data-id')) : null;
      toast('已拒绝报价');
      after(); return;
    }
    if (act === 'ops4-cancel') {
      res = e.ops184Cancel ? e.ops184Cancel(el.getAttribute('data-id')) : null;
      toast(res && res.ok ? '已解约（含 5% 违约金）' : (res && res.msg ? res.msg : '解约失败'));
      after(); return;
    }
  }

  if (!W.__ops184Listeners) {
    W.__ops184Listeners = 1;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== document.body) {
        var act = t.getAttribute && t.getAttribute('data-act');
        if (act) {
          if (act.indexOf('ops4-') === 0) { ev.preventDefault(); ev.stopPropagation(); handle(act, t); return; }
          if (act.indexOf('ops18-') === 0) { ev.preventDefault(); ev.stopPropagation(); return; }
          return;
        }
        if (t.id === 'o18modal') { closeProj(); return; }
        t = t.parentNode;
      }
    }, true);
    document.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var act = t.getAttribute('data-act');
      if (act === 'ops4-ledger-line') { st.ledgerLine = t.value || 'all'; rerender(); }
      if (act === 'ops4-city') {
        var e = eng(); var r = e && e.ops184City ? e.ops184City(t.getAttribute('data-site'), t.value) : null;
        toast(r && r.ok ? '已改派到 ' + r.city.name : (r ? r.msg : '改派失败'));
        after();
      }
      if (act === 'ops4-chan') {
        var e2 = eng(); var r2 = e2 && e2.ops184Channel ? e2.ops184Channel(t.getAttribute('data-site'), t.value) : null;
        toast(r2 && r2.ok ? '渠道已改为 ' + r2.channel.name : (r2 ? r2.msg : '改渠道失败'));
        after();
      }
    });
  }

  W.BakerOps18 = { render: render, openProj: openProj, st: st };
})(typeof window !== 'undefined' ? window : globalThis);
