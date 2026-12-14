/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v18.3 运营板块 · UI 层
   一级「运营」页签 + 7 个子页：总览 / 产线 / 物流 / 订单 / 人力 / 研发 / 合规
   只读优先；所有写操作调引擎方法，成功后自动存档。
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var W = typeof window !== 'undefined' ? window : root;
  if (W.BakerOps18) return;

  var B = W.BAKER_DATA18B || {};
  var STEPS = B.STEPS || [];
  var ROUTES = B.ROUTES || [];
  var RND = B.RND_PROJECTS || [];
  var SKILLS = B.SKILLS || [];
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
    if (W.__toast) { try { W.__toast(msg); return; } catch (e) {} }
    if (W.toast) { try { W.toast(msg); return; } catch (e) {} }
    var el = $('#hint');
    if (el) { el.textContent = msg; }
  }
  function rerender() {
    if (W.__renderAll) { try { W.__renderAll(); return; } catch (e) {} }
    render();
  }
  function eng() { return W.__baker; }
  function routeMeta(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return ROUTES[i];
    return ROUTES[0] || { id: 'std', name: '常规干线', fee: 0.006, days: 1, risk: 0.002, minQty: 0 };
  }
  function rndMeta(id) {
    for (var i = 0; i < RND.length; i++) if (RND[i].id === id) return RND[i];
    return null;
  }
  function srcName(code) {
    var D = W.BAKER_DATA || {};
    var list = D.SOURCES || D.SRC || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].code === code || list[i].key === code) return list[i].name || code;
    }
    return code;
  }

  /* ── 顶部 ─────────────────────────────────────────────────── */
  function head(e) {
    var S = e.ops18init();
    var steps = (S.trace && S.trace.steps) || [];
    var chips = '';
    for (var i = 0; i < STEPS.length; i++) {
      var sp = null;
      for (var j = 0; j < steps.length; j++) if (steps[j].n === STEPS[i].n) sp = steps[j];
      var val = sp ? (sp.rev > 0 ? '+' + M(sp.rev) : (sp.cost > 0 ? '−' + M(sp.cost) : '·')) : '·';
      chips += '<span class="o18step' + (sp && sp.rev > 0 ? ' rev' : (sp && sp.cost > 0 ? ' cost' : '')) + '">' +
        '<i>' + STEPS[i].n + '</i>' + esc(STEPS[i].short) + '<b>' + val + '</b></span>';
    }
    return '<div class="o18head">' +
      '<b>运营</b><span class="o18sub">八步日结 · 每笔账可追</span>' +
      '<span class="o18tag">第 ' + (e.turn || 0) + ' 回合</span>' +
      '<span class="o18tag">现金 ' + M(e.cash) + '</span>' +
      '<span class="o18tag">合规 ' + (S.compliance.score || 100) + '</span>' +
      '</div>' +
      '<div class="o18chips">' + chips + '</div>' +
      '<div class="o18subnav">' + subsNav() + '</div>';
  }

  var SUBS = [
    { id: 'ov', name: '总览' }, { id: 'line', name: '产线' }, { id: 'logi', name: '物流' },
    { id: 'order', name: '订单' }, { id: 'staff', name: '人力' }, { id: 'rnd', name: '研发' },
    { id: 'comp', name: '合规' }
  ];
  function subsNav() {
    return SUBS.map(function (s) {
      return '<button class="o18tab' + (st.sub === s.id ? ' on' : '') + '" data-act="ops18-sub" data-sub="' + s.id + '">' + s.name + '</button>';
    }).join('');
  }

  /* ── 总览 ─────────────────────────────────────────────────── */
  function viewOv(e) {
    var ov = e.ops18overview();
    var S = e.ops18init();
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
      '<div class="o18qcard"><div class="o18qh">哪条线在亏</div>' + loseHtml + '<div class="o18qn">净额 ' + (ov.last.net >= 0 ? '+' : '') + M(ov.last.net) + '</div></div>' +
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
      '<div class="o18filter">产线：<select data-act="ops18-ledger-line">' +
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

  function lineName(e, id) {
    var s = (e.ops.sites || []).filter(function (x) { return x.id === id; })[0];
    return s ? (s.name || s.type) : String(id);
  }

  /* ── 产线 ─────────────────────────────────────────────────── */
  function viewLine(e) {
    var S = e.ops18init();
    var sites = e.ops.sites || [];
    if (!sites.length) {
      return '<div class="o18empty">还没有产线。去「经营」页先建一条，或者在这里选一个类型建厂：</div>' +
        '<div class="o18grid">' + [['mine', '源石采矿站', 62000], ['refine', '棱晶精炼厂', 88000], ['plant', '设备装配厂', 134000]]
          .map(function (x) {
            return '<div class="o18card"><b>' + x[1] + '</b><span class="o18n">造价 ' + M(x[2]) + '</span>' +
              '<button class="o18btn" data-act="ops18-build" data-type="' + x[0] + '">建厂</button></div>';
          }).join('') + '</div>';
    }
    var stats = e.ops18lineStats();
    return '<div class="o18grid">' + sites.map(function (s) {
      var L = S.lines[s.id] || { route: 'std' };
      var r = routeMeta(L.route);
      var p = stats[s.id] || { rev: 0, cost: 0, net: 0 };
      var cond = s.cond === undefined ? 100 : s.cond;
      var condK = cond >= 60 ? 'ok' : (cond >= 40 ? 'mid' : 'bad');
      return '<div class="o18card o18line">' +
        '<div class="o18lh"><b>' + esc(lineName(e, s.id)) + '</b><span class="o18lv">Lv.' + (s.lv || 1) + '</span></div>' +
        '<div class="o18meter"><i class="' + condK + '" style="width:' + Math.max(2, Math.min(100, cond)) + '%"></i><span>耐久 ' + Math.round(cond) + '%</span></div>' +
        '<div class="o18meta">工艺 ' + (s.qual || 0) + ' · 自动化 ' + (s.auto || 0) + ' · 日净 ' +
        '<b class="' + (p.net >= 0 ? 'pos' : 'neg') + '">' + M(p.net) + '</b></div>' +
        '<div class="o18routes">' + ROUTES.map(function (x) {
          return '<button class="o18r' + (L.route === x.id ? ' on' : '') + '" data-act="ops18-route" data-site="' + esc(s.id) + '" data-r="' + x.id + '" title="' + esc(x.note || '') + '">' + x.name + '</button>';
        }).join('') + '</div>' +
        '<div class="o18acts">' +
        '<button class="o18btn" data-act="ops18-repair" data-site="' + esc(s.id) + '">检修</button>' +
        '<button class="o18btn" data-act="ops18-qual" data-site="' + esc(s.id) + '">品质 +</button>' +
        '<button class="o18btn" data-act="ops18-auto" data-site="' + esc(s.id) + '">自动化 +</button>' +
        '<button class="o18btn gold" data-act="ops18-proj" data-site="' + esc(s.id) + '">推演 6 回合</button>' +
        '</div>' +
        '<div class="o18n">本次路线 ' + esc(r.name) + ' · 费率 ' + (r.fee * 100).toFixed(1) + '% · ' + (r.days === 0 ? '当日达' : r.days + ' 日达') + '</div>' +
        '</div>';
    }).join('') + '</div>';
  }

  /* ── 物流 ─────────────────────────────────────────────────── */
  function viewLogi(e) {
    var S = e.ops18init();
    var sites = e.ops.sites || [];
    var count = {};
    sites.forEach(function (s) { var l = S.lines[s.id] || {}; var k = l.route || 'std'; count[k] = (count[k] || 0) + 1; });
    var last = S.last || {};
    return '<div class="o18sec">四条路线 <span class="o18n">费率按成交额计，另有货损风险；改路线请到「产线」页</span></div>' +
      '<div class="o18grid">' + ROUTES.map(function (r) {
        return '<div class="o18card"><div class="o18lh"><b>' + esc(r.name) + '</b><span class="o18lv">' + (count[r.id] || 0) + ' 条线</span></div>' +
          '<div class="o18meta">运费 ' + (r.fee * 100).toFixed(1) + '% · ' + (r.days === 0 ? '当日达' : r.days + ' 日达') + ' · 事故率 ' + (r.risk * 100).toFixed(1) + '%' +
          (r.minQty ? ' · 起运 ' + r.minQty : '') + '</div>' +
          '<div class="o18n">' + esc(r.note || '') + '</div></div>';
      }).join('') + '</div>' +
      '<div class="o18sec">上回合发运</div>' +
      '<div class="o18q"><div class="o18qcard"><div class="o18qh">运费</div><div class="o18big">' + M(last.fee || 0) + '</div></div>' +
      '<div class="o18qcard"><div class="o18qh">事故赔付</div><div class="o18big">' + M(last.acc || 0) + '</div></div>' +
      '<div class="o18qcard"><div class="o18qh">占收入</div><div class="o18big">' + (last.rev > 0 ? (((last.fee || 0) + (last.acc || 0)) / last.rev * 100).toFixed(1) : '0.0') + '%</div></div></div>' +
      '<div class="o18n">研发「港口调度算法」可让运费 −8%；「安全培训体系」可降低劳资事件。</div>';
  }

  /* ── 订单 ─────────────────────────────────────────────────── */
  function viewOrder(e) {
    var o = e.ops || {};
    var cs = (o.contracts || []).filter(function (c) { return (c.left || 0) > 0; });
    return '<div class="o18sec">长协交付 <span class="o18n">违约按货值 12% 罚</span></div>' +
      (cs.length ? '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>合同</th><th>品类</th><th class="r">数量</th><th class="r">单价</th><th class="r">剩余回款</th></tr></thead><tbody>' +
        cs.map(function (c) {
          return '<tr><td>' + esc(c.id || '—') + '</td><td>' + esc(codeName(e, c.code)) + '</td><td class="r">' + (c.qty || 0) +
            '</td><td class="r">' + M(c.px || 0) + '</td><td class="r">' + M((c.left || 0) * (c.px || 0)) + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<div class="o18empty">没有待交付长协；缺订单收入时可以去「经营」页谈长协。</div>') +
      '<div class="o18sec">公司招标 / 合同</div>' +
      (e.corp ? '<div class="o18n">公司「' + esc(e.corp.name || '未命名') + '」在营，招标与公司合同请在「经营」页处理（v18.3 先只读汇总）。</div>'
        : '<div class="o18empty">尚未成立公司；沉浸模式进入后会自带公司。</div>') +
      '<div class="o18n">提示：交付层健康度看的是“长协窗口”，不是“货有没有”。</div>';
  }

  function codeName(e, code) {
    if (!code) return '—';
    if (e.cm && e.cm[code]) return e.cm[code].name || code;
    return code;
  }

  /* ── 人力 ─────────────────────────────────────────────────── */
  function viewStaff(e) {
    var o = e.ops || {};
    var S = e.ops18init();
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
      '<button class="o18btn" data-act="ops18-hire" data-n="10">招募 10 人（' + M(8000) + '）</button>' +
      '<button class="o18btn" data-act="ops18-fire" data-n="5">裁撤 5 人</button>' +
      '<button class="o18btn" data-act="ops18-train">岗位培训（' + M(12000) + '）</button>' +
      '</div>' +
      (S.compliance.strike ? '<div class="o18t warn">劳资事件：' + esc(S.compliance.strike.text) + '</div>' : '') +
      '<div class="o18sec">技能清单</div><div class="o18tags">' + SKILLS.map(function (k) {
        return '<span class="o18tg" title="' + esc(k.note) + '">' + esc(k.name) + '</span>';
      }).join('') + '</div>';
  }

  /* ── 研发 ─────────────────────────────────────────────────── */
  function viewRnd(e) {
    var S = e.ops18init();
    var active = S.rnd.projects || [];
    var done = S.rnd.finished || [];
    var corpRd = (e.corp && e.corp.rd) || e.opsRnd && e.opsRnd();
    var avail = RND.filter(function (p) { return done.indexOf(p.id) < 0 && !active.filter(function (a) { return a.id === p.id; }).length; });
    return '<div class="o18sec">在建项目 <span class="o18n">最多同时 ' + (B.CAP ? B.CAP.projects : 3) + ' 个；完成后永久生效</span></div>' +
      (active.length ? active.map(function (p) {
        var meta = rndMeta(p.id) || { name: p.id, turns: 3, eff: '' };
        var w = Math.max(2, Math.min(100, (p.p || 0) / meta.turns * 100));
        return '<div class="o18card"><div class="o18lh"><b>' + esc(meta.name) + '</b><span class="o18lv">' + (p.p || 0) + '/' + meta.turns + ' 回合</span></div>' +
          '<div class="o18lbar"><i style="width:' + w + '%"></i></div><div class="o18n">' + esc(meta.eff) + '</div></div>';
      }).join('') : '<div class="o18empty">没有在建项目。研发的钱是一次性的，省下来的是以后每次停机的损失。</div>') +
      (corpRd ? '<div class="o18n">公司研发等级：' + corpRd + '</div>' : '') +
      '<div class="o18sec">可立项</div>' +
      '<div class="o18grid">' + (avail.map(function (p) {
        return '<div class="o18card"><div class="o18lh"><b>' + esc(p.name) + '</b><span class="o18lv">' + M(p.cost) + '</span></div>' +
          '<div class="o18meta">' + p.turns + ' 回合 · ' + esc(codeName(e, p.product === '*' ? '' : p.product) || '全线') + '</div>' +
          '<div class="o18n">' + esc(p.eff) + '</div>' +
          '<button class="o18btn gold" data-act="ops18-rnd" data-id="' + p.id + '">立项</button></div>';
      }).join('') || '<div class="o18empty">所有项目都已完成或在建。</div>') + '</div>' +
      (done.length ? '<div class="o18sec">已完成</div><div class="o18tags">' + done.map(function (id) {
        var m = rndMeta(id); return '<span class="o18tg done">' + esc(m ? m.name : id) + '</span>';
      }).join('') + '</div>' : '');
  }

  /* ── 合规 ─────────────────────────────────────────────────── */
  function viewComp(e) {
    var S = e.ops18init();
    var sus = e.sus || {};
    var keys = Object.keys(sus).filter(function (k) { return typeof sus[k] === 'number' && sus[k] > 0; });
    var score = e.ops18score();
    return '<div class="o18q"><div class="o18qcard"><div class="o18qh">合规分</div><div class="o18big">' + score + '</div>' +
      '<div class="o18n">收买/造谣会拉低；内部审计能降可疑度。</div></div>' +
      '<div class="o18qcard"><div class="o18qh">冻结</div><div class="o18big">' + ((e.freezeUntil || 0) > (e.turn || 0) ? ((e.freezeUntil || 0) - (e.turn || 0)) + ' 天' : '未冻结') + '</div></div>' +
      '<div class="o18qcard"><div class="o18qh">审计次数</div><div class="o18big">' + (S.compliance.auditAt || []).length + '</div></div></div>' +
      '<div class="o18acts big"><button class="o18btn gold" data-act="ops18-audit">内部审计（' + M(8000) + '，可疑度 −8%）</button></div>' +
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
      '<div class="o18mh"><b>' + esc(d.name) + ' · 未来 6 回合推演</b><button class="o18x" data-act="ops18-close">×</button></div>' +
      '<div class="o18n">只读投影：按当前耐久、路线与需求推未来价格压力；不写入存档。理论价 = spot×(1+0.35%×月)。</div>' +
      '<div class="tblwrap"><table class="o18tbl"><thead><tr><th>回合</th><th class="r">耐久</th><th class="r">产量</th><th class="r">spot</th><th class="r">理论价</th><th class="r">压力</th><th class="r">对冲缺口</th></tr></thead><tbody>' +
      d.rows.map(function (r) {
        return '<tr><td>' + r.tt + '</td><td class="r">' + r.cond + '%</td><td class="r">' + r.made + '</td><td class="r">' + r.spot +
          '</td><td class="r">' + r.theo + '</td><td class="r">' + r.impact + '%</td><td class="r ' + (r.gap > 0 ? 'neg' : 'pos') + '">' + M(r.gap) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="o18mfoot"><span>6 回合合计出货 ' + d.total + ' 单位</span>' +
      '<span>已持多头 ' + d.hedged + ' 单位 · 缺口按“出货量 − 持仓”估算</span></div>' +
      '<div class="o18nf">注：若你准备做空对冲，缺口为正表示空头不足以覆盖产量；若只做现货，关注 pressure 与 spot 的回落。</div>' +
      '</div>';
    document.body.appendChild(box);
  }
  function closeProj() { var el = $('#o18modal'); if (el) el.remove(); }

  /* ── 主渲染 ───────────────────────────────────────────────── */
  function render() {
    var pane = $('#pane-ops');
    if (!pane) return;
    var e = eng();
    if (!e || !e.ops18init) { pane.innerHTML = '<div class="o18empty">引擎未就绪。</div>'; return; }
    try { if (e.ops18migrate) e.ops18migrate(); } catch (err) {}
    var body = '';
    if (st.sub === 'line') body = viewLine(e);
    else if (st.sub === 'logi') body = viewLogi(e);
    else if (st.sub === 'order') body = viewOrder(e);
    else if (st.sub === 'staff') body = viewStaff(e);
    else if (st.sub === 'rnd') body = viewRnd(e);
    else if (st.sub === 'comp') body = viewComp(e);
    else body = viewOv(e);
    pane.innerHTML = head(e) + '<div class="o18body">' + body + '</div>';
  }

  /* ── 交互 ─────────────────────────────────────────────────── */
  function after() {
    if (W.__autosave) { try { W.__autosave(); } catch (e) {} }
    rerender();
  }

  function handle(act, el) {
    var e = eng(); if (!e) return;
    var res = null;
    if (act === 'ops18-sub') { st.sub = el.getAttribute('data-sub') || 'ov'; closeProj(); render(); return; }
    if (act === 'ops18-close') { closeProj(); return; }
    if (act === 'ops18-proj') { openProj(el.getAttribute('data-site')); return; }
    if (act === 'ops18-route') {
      res = e.ops18route(el.getAttribute('data-site'), el.getAttribute('data-r'));
      toast(res && res.ok ? '路线已改为 ' + res.route.name : (res ? res.msg : '改线失败'));
      after(); return;
    }
    if (act === 'ops18-build') {
      res = e.opsBuild ? e.opsBuild(el.getAttribute('data-type')) : null;
      toast(res && res.ok ? '建厂已下单' : (res && res.msg ? res.msg : '建厂失败'));
      after(); return;
    }
    if (act === 'ops18-repair' || act === 'ops18-auto' || act === 'ops18-qual') {
      var fn = act === 'ops18-repair' ? 'ops11Repair' : (act === 'ops18-auto' ? 'ops11Auto' : 'ops11Qual');
      res = e[fn] ? e[fn](el.getAttribute('data-site')) : null;
      toast(res && res.ok ? '操作已执行' : (res && res.msg ? res.msg : '操作失败'));
      after(); return;
    }
    if (act === 'ops18-train') {
      res = e.ops18train ? e.ops18train() : null;
      toast(res && res.ok ? '培训完成，技能 ' + (res.skill || '') : (res && res.msg ? res.msg : '培训失败'));
      after(); return;
    }
    if (act === 'ops18-audit') {
      res = e.ops18audit ? e.ops18audit() : null;
      toast(res && res.ok ? '审计完成：可疑度 ' + res.before + ' → ' + res.after : (res && res.msg ? res.msg : '审计失败'));
      after(); return;
    }
    if (act === 'ops18-hire') {
      res = e.ops11Hire ? e.ops11Hire(Number(el.getAttribute('data-n') || 10)) : null;
      toast(res && res.ok !== false ? '已招募' : (res && res.msg ? res.msg : '招募失败'));
      after(); return;
    }
    if (act === 'ops18-fire') {
      res = e.ops11Fire ? e.ops11Fire(Number(el.getAttribute('data-n') || 5)) : null;
      toast(res && res.ok !== false ? '已裁撤' : (res && res.msg ? res.msg : '裁撤失败'));
      after(); return;
    }
    if (act === 'ops18-rnd') {
      res = e.ops18rndStart ? e.ops18rndStart(el.getAttribute('data-id')) : null;
      toast(res && res.ok ? '已立项：' + res.project.name : (res ? res.msg : '立项失败'));
      after(); return;
    }
  }

  if (!W.__ops18Listeners) {
    W.__ops18Listeners = 1;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== document.body) {
        var act = t.getAttribute && t.getAttribute('data-act');
        if (act) { if (act.indexOf('ops18') === 0) { ev.preventDefault(); ev.stopPropagation(); handle(act, t); } return; }
        if (t.id === 'o18modal') { closeProj(); return; }
        t = t.parentNode;
      }
    }, true);
    document.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      if (t.getAttribute('data-act') === 'ops18-ledger-line') {
        st.ledgerLine = t.value || 'all';
        rerender();
      }
    });
  }

  W.BakerOps18 = { render: render, openProj: openProj };
})(typeof window !== 'undefined' ? window : globalThis);
