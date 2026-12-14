/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v18.3 运营板块 · 引擎层
   在既有经营系统（v9 ops / v11 产线 / v16ops 公司）之上，
   补一层「管理 + 审计 + 账本」：
     · 8 步回合序：采购→排产→质检→入库→发运→交付→维护→人力
     · 物流路线 / 研发项目 / 员工技能 / 罢工事件
     · 每笔产出账可下钻（ledger）
     · 6 回合推演（只读投影，不写盘）
   口径：不改 v11 的数值公式，只做归因与在既有成本上补发运费；
   运营量仍经 chain.demand / OUT_SCALE 传导，新闻只改 premium。
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var E = root.BakerEngine;
  if (!E) return;
  var P = E.prototype;
  if (P.ops18init) return;

  var B = root.BAKER_DATA18B || {};
  var STEPS = B.STEPS || [];
  var ROUTES = B.ROUTES || [];
  var RND = B.RND_PROJECTS || [];
  var STRIKES = B.STRIKES || [];
  var CAP = B.CAP || { ledger: 900, traces: 40, projects: 3 };

  var TYPE_PROD = {
    mine: 'TPE.ING', refine: 'TPE.PRS', plant: 'TSE.DEV', power: null,
    rnd: null, logistics: null, datacenter: 'COIN.SRC', chem: 'TPE.PLY', machine: 'TPE.IRN'
  };
  var TYPE_NAME = {
    mine: '源石采矿站', refine: '棱晶精炼厂', plant: '设备装配厂', power: '源石发电站',
    rnd: '研发中心', logistics: '物流枢纽', datacenter: '数据中心', chem: '化工合成厂', machine: '机械加工厂'
  };
  var TYPE_CAP = { mine: 120, refine: 80, plant: 46, power: 0, rnd: 0, logistics: 0, datacenter: 0, chem: 64, machine: 70 };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round2(v) { return Math.round(v * 100) / 100; }
  function routeOf(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return ROUTES[i];
    return ROUTES[0];
  }
  function rndOf(id) {
    for (var i = 0; i < RND.length; i++) if (RND[i].id === id) return RND[i];
    return null;
  }

  /* ── 初始化 ──────────────────────────────────────────────── */
  P.ops18init = function () {
    if (!this.ops && this.v11init) this.v11init();
    if (!this.ops) this.ops = { sites: [], inv: {}, sold: {}, contracts: [], staff: 0, morale: 72, util: 1, mode: 'sell', lastReport: null, profit: 0 };
    var S = this.ops18;
    if (!S || typeof S !== 'object') {
      S = this.ops18 = {
        inited: 1, enabled: true, turn0: this.turn || 0,
        lines: {}, ledger: [], trace: { tt: 0, steps: [] }, traces: [],
        staff: { skill: 3, union: 6, training: 0 },
        rnd: { projects: [], finished: [] },
        tech: {}, ship: {}, compliance: { score: 100, auditAt: [], strike: null },
        seq: 0, last: null
      };
    }
    S.lines = S.lines || {};
    S.ledger = S.ledger || [];
    S.rnd = S.rnd || { projects: [], finished: [] };
    S.tech = S.tech || {};
    S.ship = S.ship || {};
    S.compliance = S.compliance || { score: 100, auditAt: [], strike: null };
    S.compliance.auditAt = S.compliance.auditAt || [];
    S.trace = S.trace || { tt: 0, steps: [] };
    S.traces = S.traces || [];
    S.staff = S.staff || { skill: 3, union: 6, training: 0 };
    if (typeof S.staff.skill !== 'number') S.staff.skill = 3;
    (this.ops.sites || []).forEach(function (s) {
      if (!S.lines[s.id]) S.lines[s.id] = { route: 'std', tech: 0 };
    });
    return S;
  };

  P.ops18Enabled = function (v) {
    var S = this.ops18init();
    if (v === undefined) return !!S.enabled;
    S.enabled = !!v;
    return S.enabled;
  };

  P.ops18line = function (siteId) {
    var S = this.ops18init();
    var o = this.ops;
    var s = (o.sites || []).filter(function (x) { return x.id === siteId; })[0];
    if (!s) return null;
    var L = S.lines[siteId] || (S.lines[siteId] = { route: 'std', tech: 0 });
    return { site: s, line: L };
  };

  P.ops18route = function (siteId, routeId) {
    var hit = this.ops18line(siteId);
    if (!hit) return { ok: false, msg: '没有这条产线' };
    var r = routeOf(routeId);
    hit.line.route = r.id;
    return { ok: true, route: r };
  };

  /* ── 研发 ────────────────────────────────────────────────── */
  P.ops18rndStart = function (id) {
    var S = this.ops18init();
    var p = rndOf(id);
    if (!p) return { ok: false, msg: '没有这个项目' };
    if (S.rnd.projects.filter(function (x) { return x.id === id; }).length) return { ok: false, msg: '已经在跑了' };
    if (S.rnd.finished.indexOf(id) >= 0) return { ok: false, msg: '已经完成' };
    if (S.rnd.projects.length >= CAP.projects) return { ok: false, msg: '同时最多 ' + CAP.projects + ' 个研发项目' };
    if (this.cash < p.cost) return { ok: false, msg: '现金不足，需要 ' + p.cost };
    this.cash -= p.cost;
    S.rnd.projects.push({ id: id, tt: this.turn || 0, p: 0 });
    this.ops18row('*', '研发立项 ' + p.name, 0, p.cost, 'rnd');
    this.pushLog('研发立项：' + p.name + '（' + p.turns + ' 回合）');
    return { ok: true, project: p };
  };

  P.ops18HasRnd = function (id) {
    var S = this.ops18init();
    return S.rnd.finished.indexOf(id) >= 0;
  };

  /* ── 人力 / 合规 ─────────────────────────────────────────── */
  P.ops18train = function () {
    var S = this.ops18init();
    if (this.cash < 12000) return { ok: false, msg: '现金不足 12000' };
    this.cash -= 12000;
    S.staff.skill = Math.min(9, round2(S.staff.skill + 0.3));
    this.ops.staff += 0;
    this.ops.morale = clamp((this.ops.morale || 72) + 1, 20, 100);
    S.staff.training += 1;
    this.ops18row('*', '岗位培训', 0, 12000, 'staff');
    this.pushLog('岗位培训完成，技能 ' + S.staff.skill.toFixed(1) + ' 级');
    return { ok: true, skill: S.staff.skill };
  };

  P.ops18audit = function () {
    var S = this.ops18init();
    if (this.cash < 8000) return { ok: false, msg: '现金不足 8000' };
    this.cash -= 8000;
    var before = 0, after = 0;
    var self = this;
    Object.keys(this.sus || {}).forEach(function (k) {
      if (typeof self.sus[k] !== 'number') return;
      before += self.sus[k];
      self.sus[k] = Math.max(0, Math.round(self.sus[k] * 0.92 * 100) / 100);
      after += self.sus[k];
    });
    var sc = this.ops18score();
    S.compliance.auditAt.push({ tt: this.turn || 0, cost: 8000, before: round2(before), after: round2(after), score: sc });
    this.ops18row('*', '内部审计', 0, 8000, 'audit');
    this.pushLog('内部审计完成：可疑度 ' + round2(before) + ' → ' + round2(after) + '，合规分 ' + sc);
    return { ok: true, before: round2(before), after: round2(after), score: sc };
  };

  P.ops18score = function () {
    this.ops18init();
    var self = this, total = 0;
    Object.keys(this.sus || {}).forEach(function (k) {
      if (typeof self.sus[k] === 'number') total += self.sus[k];
    });
    var frozen = (this.freezeUntil || 0) > (this.turn || 0) ? 20 : 0;
    var bonus = this.ops18HasRnd('rd-clean') ? 6 : 0;
    return clamp(Math.round(100 - total * 0.35 - frozen + bonus), 0, 100);
  };

  /* ── 账本 ────────────────────────────────────────────────── */
  P.ops18row = function (line, name, rev, cost, kind) {
    var S = this.ops18init();
    S.ledger.push({
      tt: this.turn || 0, line: line || '*', name: name,
      rev: round2(rev || 0), cost: round2(cost || 0), kind: kind || 'ops'
    });
    if (S.ledger.length > CAP.ledger) S.ledger.splice(0, S.ledger.length - CAP.ledger);
  };

  /* ── 8 步回合 ────────────────────────────────────────────── */
  P.ops18step = function (rep) {
    var S = this.ops18init();
    if (!S.enabled) return;
    var o = this.ops;
    var sites = o.sites || [];
    var items = (rep && rep.items) || [];
    var steps = [];
    var push = function (n, rev, cost, text) {
      var meta = STEPS[n - 1] || { name: '步骤 ' + n };
      steps.push({ n: n, name: meta.name, rev: round2(rev || 0), cost: round2(cost || 0), text: text || '' });
    };

    if (!sites.length) {
      for (var z = 1; z <= 8; z++) push(z, 0, 0, '没有产线');
      S.trace = { tt: this.turn || 0, steps: steps };
      return;
    }

    // 1 采购
    var buy = 0, buyNames = [];
    items.forEach(function (it) { if (it.inCost > 0) { buy += it.inCost; buyNames.push(it.name); } });
    push(1, 0, buy, buy > 0 ? ('为 ' + buyNames.slice(0, 3).join('、') + (buyNames.length > 3 ? ' 等' : '') + ' 采购原料') : '本回合没有原料采购');

    // 2 排产
    var made = 0, halts = [];
    items.forEach(function (it) {
      made += it.made || 0;
      if (it.halted) halts.push(it.name);
    });
    push(2, 0, 0, halts.length ? ('停机 ' + halts.length + ' 条：' + halts.join('、')) : ('排产 ' + round2(made) + ' 单位'));

    // 3 质检
    var avgQual = 0, qn = 0;
    items.forEach(function (it) { avgQual += (it.qual || 0); qn++; });
    avgQual = qn ? avgQual / qn : 0;
    var pass = clamp(0.80 + 0.05 * avgQual + (this.ops18HasRnd('rd-qc') ? 0.02 : 0), 0.80, 0.98);
    push(3, 0, 0, '平均工艺等级 ' + avgQual.toFixed(1) + '，一次合格率约 ' + Math.round(pass * 100) + '%');

    // 4 入库
    var inQty = 0, overflow = 0;
    items.forEach(function (it) { inQty += it.outQty || 0; overflow += it.overflow || 0; });
    push(4, 0, 0, '入库 ' + round2(inQty) + ' 单位' + (overflow > 0 ? ('，超仓折价清货 ' + round2(overflow) + ' 单位') : ''));

    // 5 发运（新增真实成本：运费 + 货损）
    var fee = 0, acc = 0, shipNotes = [];
    var self = this;
    items.forEach(function (it) {
      if (!(it.sold > 0) || !it.product || it.product === 'COIN.SRC') return;
      var L = S.lines[it.id] || { route: 'std' };
      var r = routeOf(L.route);
      if (r.minQty > 0 && it.sold < r.minQty) {
        shipNotes.push(it.name + ' 未满 ' + r.minQty + ' 单位，改走常规干线');
        r = routeOf('std');
      }
      var base = it.revenue * r.fee * (self.ops18HasRnd('rd-logi') ? 0.92 : 1);
      base = Math.min(base, it.revenue * 0.06);
      fee += base;
      if (self.rand() < r.risk) {
        acc += it.revenue * 0.03;
        self.ops.morale = clamp((self.ops.morale || 72) - 1, 20, 100);
        shipNotes.push(it.name + ' 运输事故，赔付 ' + Math.round(it.revenue * 0.03));
      }
    });
    push(5, 0, fee + acc, (fee > 0 || acc > 0) ? ('运费 ' + Math.round(fee) + (acc > 0 ? (' · 事故赔付 ' + Math.round(acc)) : '') + (shipNotes.length ? ('；' + shipNotes.slice(0, 2).join('；')) : '')) : '本回合没有发运');

    // 6 交付结算
    var rev = 0;
    items.forEach(function (it) { rev += it.revenue || 0; });
    push(6, rev, 0, '交付并结算 ' + round2(rev));

    // 7 维护与折旧
    var fixed = 0, techBonus = 0;
    items.forEach(function (it) { fixed += it.fixed || 0; });
    // 研发的品线耐久加成
    sites.forEach(function (s) {
      var code = TYPE_PROD[s.type];
      if (!code) return;
      var cnt = S.tech[code] || 0;
      if (cnt > 0) { s.cond = clamp((s.cond === undefined ? 100 : s.cond) + 1.2 * cnt, 0, 100); techBonus += 1.2 * cnt; }
    });
    // 电力需量补贴（研发 rd-elec）
    var power = 0;
    if (this.ops18HasRnd('rd-elec')) {
      sites.forEach(function (s) {
        var pw = { mine: 40, refine: 70, plant: 95, chem: 60, machine: 55, datacenter: 60, logistics: 25, rnd: 45 }[s.type] || 0;
        power += pw * (s.lv || 1) * 9;
      });
      power = power * 0.06;
      this.cash += power;
      this.ops18row('*', '电力需量补贴', power, 0, 'rnd');
    }
    push(7, 0, fixed, '固定维护 ' + Math.round(fixed) + (techBonus > 0 ? ('；研发提升产线耐久 +' + techBonus.toFixed(1)) : '') + (power > 0 ? ('；需量补贴 ' + Math.round(power)) : ''));

    // 8 人力与合规
    var need = this.staffNeed ? this.staffNeed() : 0;
    var shortStaff = need > 0 && (o.staff || 0) < need;
    var morale = o.morale || 72;
    var strike = null;
    var chance = (morale < 50 ? 0.05 : 0.02) * (this.ops18HasRnd('rd-safe') ? 0.75 : 1);
    if (this.rand() < chance) {
      var ev = STRIKES[Math.floor(this.rand() * STRIKES.length)] || STRIKES[0];
      strike = { id: ev.id, text: ev.text, tt: this.turn || 0 };
      if (ev.eff === 'cond') sites.forEach(function (s) { s.cond = clamp((s.cond || 100) - 4, 0, 100); });
      else if (ev.eff === 'morale') o.morale = clamp(morale - 4, 20, 100);
      else if (ev.eff === 'audit') this.sus = this.sus || {};
      else o.morale = clamp(morale - 2, 20, 100);
      S.compliance.strike = strike;
      this.pushLog('劳资事件：' + ev.text);
    } else if (morale > 76 && !shortStaff) {
      o.morale = clamp(morale + 0.6, 20, 100);
    }
    var sc = this.ops18score();
    S.compliance.score = sc;
    push(8, 0, 0, '在岗 ' + (o.staff || 0) + '/' + need + '，士气 ' + Math.round(o.morale || 72) + '，合规分 ' + sc + (strike ? ('；' + strike.text) : ''));

    // 研发推进（计入第 8 步的人力/研发活动）
    var finishedNow = [];
    S.rnd.projects = S.rnd.projects.filter(function (p) {
      p.p = (p.p || 0) + 1 + (S.staff.skill >= 6 ? 0.1 : 0);
      var meta = rndOf(p.id);
      if (meta && p.p >= meta.turns) {
        finishedNow.push(meta);
        S.rnd.finished.push(p.id);
        if (meta.product !== '*') S.tech[meta.product] = (S.tech[meta.product] || 0) + 1;
        return false;
      }
      return true;
    });
    finishedNow.forEach(function (p) { this.pushLog('研发完成：' + p.name + '（' + p.eff + '）'); }, this);

    // 运费/事故真实入账：加进本回合成本与利润
    var extra = fee + acc;
    if (extra > 0) {
      this.cash -= extra;
      o.cost = (o.cost || 0) + extra;
      rep.cost = (rep.cost || 0) + extra;
      rep.revenue = rep.revenue || 0;
      o.profit = (o.profit || 0) - extra;
      this.ops18row('*', '发运与事故', 0, extra, 'ship');
    }

    // 账本：逐条产线一行（两列：收入/支出）
    items.forEach(function (it) {
      if (!it.id) return;
      if ((it.revenue || 0) === 0 && (it.cost || 0) === 0) return;
      this.ops18row(it.id, it.name, it.revenue || 0, it.cost || 0, it.halted ? 'halt' : 'line');
    }, this);
    // 劳资事件只挂 3 个回合
    if (S.compliance.strike && (this.turn || 0) - (S.compliance.strike.tt || 0) > 2) S.compliance.strike = null;

    S.last = { rev: rep.revenue || 0, cost: rep.cost || 0, fee: round2(fee), acc: round2(acc), net: round2((rep.revenue || 0) - (rep.cost || 0)) };
    S.trace = { tt: this.turn || 0, steps: steps, net: S.last.net };
    S.traces.push({ tt: this.turn || 0, steps: steps, net: S.last.net });
    if (S.traces.length > CAP.traces) S.traces.splice(0, S.traces.length - CAP.traces);
  };

  /* ── 只读推演：未来 N 回合的价格压力与对冲缺口 ───────────── */
  P.ops18project = function (siteId, n) {
    this.ops18init();
    n = clamp(Math.round(n || 6), 1, 12);
    var hit = this.ops18line(siteId);
    if (!hit) return null;
    var s = hit.site, code = TYPE_PROD[s.type];
    if (!code) return null;
    var cm = this.cm[code];
    if (!cm) return null;
    var baseCap = TYPE_CAP[s.type] || 60;
    var pw = this.opsPower(), ratio = pw.need ? Math.min(1, pw.supply / pw.need) : 1;
    var need = this.staffNeed ? this.staffNeed() : 0;
    var sr = need > 0 ? clamp((this.ops.staff || 0) / need, 0.25, 1.6) : 1;
    var moraleK = 0.75 + ((this.ops.morale || 72) / 100) * 0.45;
    var eff = (0.55 + 0.45 * ratio) * (1 + 0.06 * (this.opsRnd ? this.opsRnd() : 0)) * (this.ops.util || 1) *
      clamp(sr, 0.3, 1.15) * moraleK;
    var demand = (this.chain && typeof this.chain.demand === 'number') ? this.chain.demand : 50;
    var demandMul = 0.85 + (demand - 50) * 0.004;
    var autoK = 1 + (s.auto || 0) * 0.045;
    var tech = this.ops18.tech[code] || 0;
    var cond = s.cond === undefined ? 100 : s.cond;
    var spot = cm.spot || 100;
    var outScale = 0.15;
    var mcap = this.mcap[code] || 5000;
    var months = (this.m && this.m > 0) ? this.m : 1;
    var rows = [];
    var total = 0;
    for (var i = 1; i <= n; i++) {
      cond = clamp(cond - 1.7 * (1 + 0.15 * ((s.lv || 1) - 1)) + 1.2 * tech, 0, 100);
      var made = baseCap * (s.lv || 1) * eff * (0.45 + 0.55 * cond / 100) * autoK * demandMul * outScale;
      var impact = Math.min(0.09, made / mcap * 0.5);
      spot = spot * (1 - impact * 0.85);
      var theo = spot * (1 + 0.0035 * months);
      var hedged = 0;
      (this.positions || []).forEach(function (p) {
        if (p.code === code && (p.qty || 0) > 0) hedged += p.qty;
      });
      var gap = (made - hedged) * spot;
      total += made;
      rows.push({
        tt: (this.turn || 0) + i, cond: Math.round(cond), made: round2(made),
        spot: round2(spot), theo: round2(theo), impact: round2(impact * 100), gap: round2(gap)
      });
    }
    return { code: code, name: cm.name || code, from: cm.spot, rows: rows, total: round2(total), hedged: round2((this.positions || []).filter(function (p) { return p.code === code; }).reduce(function (a, p) { return a + (p.qty || 0); }, 0)) };
  };

  /* ── 查询接口（给 UI） ───────────────────────────────────── */
  P.ops18stats = function () {
    var S = this.ops18init();
    return { trace: S.trace, last: S.last, traces: S.traces.length, ledger: S.ledger.length };
  };

  P.ops18ledger = function (opt) {
    var S = this.ops18init();
    opt = opt || {};
    var rows = S.ledger;
    if (opt.line && opt.line !== 'all') rows = rows.filter(function (r) { return r.line === opt.line; });
    if (opt.kind) rows = rows.filter(function (r) { return r.kind === (opt.kind === 'line' ? 'line' : opt.kind); });
    rows = rows.slice().reverse();
    return rows.slice(0, opt.limit || 40);
  };

  P.ops18lineStats = function () {
    var S = this.ops18init();
    var map = {};
    S.ledger.forEach(function (r) {
      if (!r.line || r.line === '*' || String(r.line).charAt(0) === '_') return;
      var x = map[r.line] || (map[r.line] = { id: r.line, rev: 0, cost: 0, n: 0 });
      x.rev += r.rev; x.cost += r.cost; x.n += 1;
    });
    Object.keys(map).forEach(function (k) {
      map[k].rev = round2(map[k].rev); map[k].cost = round2(map[k].cost); map[k].net = round2(map[k].rev - map[k].cost);
    });
    return map;
  };

  P.ops18overview = function () {
    var S = this.ops18init();
    var o = this.ops, self = this;
    var sites = o.sites || [];
    var stats = this.ops18lineStats();
    var last = S.last || { rev: 0, cost: 0, net: 0 };
    var burn = Math.max(1, last.cost || 0);
    var asset = clamp(Math.round((this.cash / (burn * 20 || 1)) * 100), 0, 100);
    var avgCond = sites.length ? sites.reduce(function (a, s) { return a + (s.cond === undefined ? 100 : s.cond); }, 0) / sites.length : 100;
    var due = 0;
    (o.contracts || []).forEach(function (c) { if ((c.left || 0) > 0) due += 1; });
    var deliver = due > 0 ? (due >= 3 ? 45 : 62) : 92;
    var finance = last.net > 0 ? 88 : (last.net < 0 ? 42 : 60);
    var sc = this.ops18score();
    S.compliance.score = sc;
    var layers = [
      { id: 'asset', name: '资产层', score: asset, q: '现金能撑 ' + (burn > 0 ? Math.max(1, Math.round(this.cash / burn)) : 99) + ' 个经营日' },
      { id: 'produce', name: '生产层', score: Math.round(avgCond), q: '平均耐久 ' + Math.round(avgCond) + '%，' + (avgCond < 55 ? '有停机风险' : '运转正常') },
      { id: 'deliver', name: '交付层', score: deliver, q: due > 0 ? (due + ' 份长协待交付') : '没有拖期的交付' },
      { id: 'finance', name: '财务层', score: finance, q: '上回合净额 ' + (last.net >= 0 ? '+' : '') + last.net + '，合规分 ' + sc }
    ];
    var todos = [];
    sites.forEach(function (s) {
      var cond = s.cond === undefined ? 100 : s.cond;
      if (cond < 50) todos.push({ kind: 'warn', text: (s.name || TYPE_NAME[s.type] || '产线') + ' 耐久 ' + Math.round(cond) + '%：先检修，再谈扩产。' });
    });
    if (this.cash < 20000) todos.push({ kind: 'warn', text: '现金只剩 ' + Math.round(this.cash) + '：先卖货、砍超仓，再谈扩产。' });
    if (due > 0) todos.push({ kind: 'info', text: '有 ' + due + ' 份长协未交付：违约罚金是货值的 12%。' });
    if (S.compliance.strike) todos.push({ kind: 'warn', text: '劳资事件：' + S.compliance.strike.text });
    if (S.rnd.projects.length < CAP.projects && this.cash > 50000) todos.push({ kind: 'info', text: '研发线空着：立项一个品线项目，长期可以少停机。' });
    Object.keys(stats).forEach(function (k) {
      if (stats[k].n >= 3 && stats[k].net < 0) todos.push({ kind: 'warn', text: (sites.filter(function (s) { return s.id === k; })[0] || {}).name + ' 连续 ' + stats[k].n + ' 天净亏 ' + Math.abs(stats[k].net) + '：先砍产量，再查价格。' });
    });
    if (!todos.length) todos.push({ kind: 'ok', text: '账目干净：上回合 ' + (last.net >= 0 ? '净赚 ' : '净亏 ') + Math.abs(last.net) + '，没有逾期交付。' });
    return { layers: layers, todos: todos.slice(0, 4), last: last, stats: stats, sites: sites.length };
  };

  /* ── 掉线补账：从旧档进入时初始化 ─────────────────────────── */
  P.ops18migrate = function () {
    var S = this.ops18init();
    if (!S.turn0 || S.turn0 > (this.turn || 0)) S.turn0 = this.turn || 0;
    if (!S.ledger.length && this.ops && this.ops.lastReport) {
      S.last = {
        rev: this.ops.lastReport.revenue || 0,
        cost: this.ops.lastReport.cost || 0,
        fee: 0, acc: 0,
        net: round2((this.ops.lastReport.revenue || 0) - (this.ops.lastReport.cost || 0))
      };
    }
    return S;
  };

  /* ── 挂钩：经营日结之后跑 8 步 ───────────────────────────── */
  var baseOpsAdvance = P.opsAdvance;
  if (typeof baseOpsAdvance === 'function') {
    P.opsAdvance = function () {
      var r = baseOpsAdvance.apply(this, arguments);
      try { this.ops18step(r); } catch (e) { if (root.console) console.warn('ops18step', e && e.message); }
      return r;
    };
  }

  /* ── 存档：ops18 随引擎一起序列化（fromJSON 会自动拷回） ── */
  var baseSer18 = P.serialize;
  P.serialize = function () {
    var s = baseSer18.call(this);
    try {
      var o = JSON.parse(s);
      o.__v = Math.max(o.__v || 0, 183);
      if (this.ops18) o.ops18 = this.ops18;
      return JSON.stringify(o);
    } catch (e) { return s; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
