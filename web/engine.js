/* Baker Terminal v2 — 内核 Engine（无 DOM 依赖，可被 node 直接测试） */
(function (root) {
  'use strict';
  var D = root.BAKER_DATA;

  var UNIT = 10;          // 每手单位
  var STOCK_UNIT = 100;   // 股票每手 = 100 股
  var STOCK_MARGIN = 0.5; // 股票融资/融券保证金率
  var STOCK_FEE = 0.0015; // 股票手续费率
  var MARGIN = 0.12;      // 保证金率
  var FEE = 0.0012;       // 手续费率
  var INV_FEE = 0.0035;   // 每回合库存占用费（按库存价值）
  var TAX = 0.08;         // 结算税率
  var MAX_TURN = 30;
  var EXPIRIES = [10, 20, 30];
  // ── 核实频率约束 ──
  var VERIFY_WINDOW = 5;      // 频率统计窗口（回合）
  var MAX_CHECK_NEWS = 3;     // 单条情报最多核实次数
  var MAX_CHECK_WINDOW = 4;   // 窗口内最多核实次数
  // ── 金融市场机制 ──
  var FUNDING = 0.005;        // 期货保证金资金利息 / 回合
  var BORROW = 0.003;         // 股票融资融券利息 / 回合
  var STAMP = 0.001;          // 印花税（股票卖出单边）
  var DELIVERY = 0.002;       // 交割手续费（按名义金额）
  var MAINT = 0.80;           // 维持保证金率：权益/占用保证金 低于此值强制平仓
  var LIMIT_FUT = 0.08;       // 期货单日涨跌停幅度
  var LIMIT_STK = 0.10;       // 股票单日涨跌停幅度
  var PENALTY = 0.003;        // 强平罚息（按名义金额）

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function pad(n, l) { n = String(n); while (n.length < l) n = '0' + n; return n; }
  function money(v) { return Math.round(v * 100) / 100; }
  function sign(v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }

  /* 加权抽取：供「状态驱动」的新闻模板选择使用 */
  function wpick(list, wf, rnd) {
    var ws = [], total = 0, i;
    for (i = 0; i < list.length; i++) { var w = Math.max(0.0001, wf(list[i])); ws.push(w); total += w; }
    var r = rnd() * total;
    for (i = 0; i < list.length; i++) { r -= ws[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }

  function Engine(mode, seed, seat) {
    this.mode = (mode === 'multi' || seat === 'multi') ? 'multi' : 'solo';
    this.rngState = (seed || 20261206) >>> 0;
    this.turn = 1;
    this.maxTurn = MAX_TURN;
    this.exps = EXPIRIES.slice();   // v10 滚动到期表
    this.endless = true;            // v10 无限模式
    this.state = 'run';
    this.cash = 200000;
    this.startCash = 200000;
    this.fame = 20;
    this.scheme = 'std';          // std | related | offshore
    this.avoidedTax = 0;
    this.paidTax = 0;
    this.sus = { insider: 0, tax: 0, abnormal: 0, timing: 0, verify: 0 };
    this.verifyLog = [];          // 核实流水：用于频率计费与风险累计
    this.orders = [];             // 挂单（限价 / 止损）
    this.fees = { commission: 0, stamp: 0, funding: 0, delivery: 0, spread: 0, penalty: 0 };
    this.marginCall = 0;
    this.investigationUntil = 0;
    this.pendingAudits = [];
    this.seq = { news: 0, trade: 0, fc: 0, audit: 0, tip: 0, order: 0 };
    this.news = [];
    this.forecasts = [];
    this.positions = [];
    this.closed = [];
    this.audits = [];
    this.archive = [];
    this.log = [];
    this.hist = [];
    this.cm = {};
    this.k = {};
    this.stk = {};
    this.sk = {};
    this.channels = { lv: 1, paid: 0 };
    this.detective = {};
    this.spreadHist = {};
    /* ── v5 复杂模式：宏观 / 传导链 / 大宗 / 融资融券 / 事件链 ── */
    this.complex = mode === 'complex';
    this.macro = {
      rate: D.MACRO.rate, credit: D.MACRO.credit, cpi: D.MACRO.cpi,
      pmi: D.MACRO.pmi, demand: D.MACRO.demand, liquidity: D.MACRO.liquidity,
      meetings: D.MACRO.meetings.slice(), dataTurns: D.MACRO.dataTurns.slice(), lastMove: 0
    };
    this.sectors = D.SECTORS.map(function (s) { return { id: s.id, name: s.name, idx: s.idx }; });
    this.pendingFollow = [];     // 事件链队列 {tpl, code, due}
    this.blockOrders = [];       // 大宗交易挂盘
    this.marginAcc = { loan: 0, interest: 0, shortVal: 0, borrowFee: 0, warns: 0 };
    this.ledger = [];            // 我的账本（现金流水）
    this.index = { base: 1000, val: 1000, prev: 1000, hist: [] };
    this.chain = { grading: '' };
    this.qReport = null;
    this.analysts = D.AI_ANALYSTS.map(function (a) {
      return { id: a.id, name: a.name, fame: a.fame, acc: a.acc };
    });
    this.desks = (this.mode === 'multi' ? D.DESKS : []).map(function (d) {
      return { id: d.id, name: d.name, style: d.style, cash: d.cash, aggr: d.aggr, pos: {} };
    });
    var self = this;
    D.COMMODITIES.forEach(function (m) {
      var truth = m.base * (0.95 + self.rand() * 0.10);
      var meta = D.COMMODITY_META[m.code] || { stor: 0.008, inv: 1.0, burn: 1 };
      self.cm[m.code] = {
        code: m.code, name: m.name, ex: m.ex, unit: m.unit,
        vol: m.vol, depth: m.depth,
        truth: truth, spot: truth, prevSpot: truth,
        stor: meta.stor, inv: meta.inv * (0.9 + self.rand() * 0.2), burn: meta.burn
      };
    });
    // ── 上市公司初始化 ──
    D.COMPANIES.forEach(function (co) {
      var px = co.price * (0.70 + self.rand() * 0.60) * (0.92 + self.rand() * 0.16);
      self.stk[co.code] = {
        code: co.code, inst: 'STK.' + co.code, name: co.name, ex: co.ex, sector: co.sector,
        price: px, prev: px, eps: co.eps, bvps: co.bvps, debt: co.debt, div: co.div,
        beta: co.beta, link: co.link.slice(), shares: co.shares,
        totalShares: co.shares * 1e8,
        profile: co.profile, holders: co.holders,
        volMul: 0.7 + self.rand() * 0.6, sent: 0,
        pe: px / Math.max(0.1, co.eps), reports: [], rev: co.eps * co.shares * 1e8 * 4.2,
        net: co.eps * co.shares * 1e8, roe: 0.12 + self.rand() * 0.08
      };
      self.sk[co.code] = [];
    });
    // 预热 24 根 K 线（够 MA20），最后 8 天同时写入净值历史
    for (var w = 23; w >= 0; w--) {
      this.walkSpot(-w);
      if (w <= 7) this.hist.push(this.histRow(-w));
    }
    // 复杂模式：给跨期价差补一段历史（14 点），让分位判断一开始就有意义
    if (this.complex) {
      var self2 = this;
      D.COMMODITIES.forEach(function (mm) {
        var arr = (self2.spreadHist[mm.code] = self2.spreadHist[mm.code] || []);
        var base = self2.future(mm.code, 20) - self2.future(mm.code, 10);
        for (var i = 0; i < 14; i++) {
          var wob = (self2.rand() - 0.5) * 0.18;
          arr.push(money(base * (1 + wob) + (self2.rand() - 0.5) * 0.8));
        }
      });
    }
    this.spawnNews(3);
    this.spawnStockNews(2);
    this.analystsAct();
    this.snapshotHist();
    this.pushLog('交易日 D01 开市，共 8 个品种、8 只股票、3 档交割月。');
  }

  /* ───────────── 随机数（状态可存档） ───────────── */
  Engine.prototype.rand = function () {
    var a = this.rngState = (this.rngState + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };

  /* ───────────── K 线 ───────────── */
  Engine.prototype.pushCandle = function (store, code, t, o, c, vol) {
    var hi = Math.max(o, c), lo = Math.min(o, c);
    var wick = vol * 0.65;
    hi = hi * (1 + this.rand() * wick);
    lo = lo * (1 - this.rand() * wick);
    var arr = store[code] || (store[code] = []);
    arr.push({ t: t, o: money(o), h: money(hi), l: money(lo), c: money(c), v: Math.round(220 + this.rand() * 900) });
    if (arr.length > 140) arr.shift();
  };

  Engine.prototype.candlesOf = function (inst) {
    if (/^STK\./.test(inst)) return this.sk[inst.slice(4)] || [];
    return this.k[inst] || [];
  };

  Engine.prototype.walkStocks = function (t) {
    var self = this;
    var mkt = 0, n = 0;
    D.COMMODITIES.forEach(function (m) {
      var c = self.cm[m.code];
      mkt += c.spot / (c.prevSpot || c.spot) - 1; n++;
    });
    mkt = mkt / Math.max(1, n);
    D.COMPANIES.forEach(function (co) {
      var s = self.stk[co.code];
      if (!s) return;
      var o = s.price;
      var link = 0, ln = 0;
      (co.link || []).forEach(function (cd) {
        var c = self.cm[cd];
        if (c) { link += c.spot / (c.prevSpot || c.spot) - 1; ln++; }
      });
      link = ln ? link / ln : 0;
      s.prev = s.price;
      var rawPx;
      if (self.complex) {
        // 估值链：政策利率 → 资金成本 → 贴现率 → 目标 PE → 股价 = EPS × PE
        var ch = self.chainVals();
        var sec = self.sectorOf(co.sector);
        var targetPe = (1 / Math.max(0.045, ch.discount + 0.018)) * (0.72 + sec.idx / 190) * (1 + (co.beta || 0.8) * 0.10);
        s.pe += (targetPe - s.pe) * 0.18;
        s.eps = Math.max(0.3, co.eps * (1 + link * 0.85 + (sec.idx - 50) / 800) + s.sent * 0.45);
        var idio2 = (self.rand() - 0.5) * 0.030 * s.volMul;
        rawPx = s.eps * s.pe * (1 + s.sent * 0.20 + idio2);
      } else {
        s.eps = Math.max(0.4, co.eps * (1 + link * 0.9) + s.sent * 0.6);
        var idio = (self.rand() - 0.5) * 0.055 * s.volMul;
        rawPx = s.price * (1 + (co.beta * mkt * 0.45 + link * 0.38 + idio + s.sent * 0.5));
      }
      s.sent *= 0.72;
      var bandS = o * LIMIT_STK;
      s.price = Math.max(2, clamp(rawPx, o - bandS, o + bandS));
      s.limit = rawPx > o + bandS ? 1 : rawPx < o - bandS ? -1 : 0;
      self.pushCandle(self.sk, co.code, t, o, s.price, 0.030 * s.volMul);
    });
  };

  Engine.prototype.stockQuotes = function () {
    var self = this;
    return D.COMPANIES.map(function (co) {
      var s = self.stk[co.code];
      return {
        code: co.code, inst: s.inst, name: co.name, sector: co.sector,
        price: money(s.price), prev: money(s.prev), chg: s.price / s.prev - 1,
        eps: money(s.eps), pe: money(s.price / Math.max(0.2, s.eps)),
        bvps: co.bvps, pb: money(s.price / co.bvps),
        mcap: money(s.price * co.shares), debt: co.debt, div: co.div,
        beta: co.beta, link: co.link, profile: co.profile, holders: co.holders,
        shares: co.shares
      };
    });
  };

  Engine.prototype.stockNews = function (code) {
    return this.news.filter(function (n) { return n.stk === code; }).slice(-12).reverse();
  };

  Engine.prototype.spawnStockNews = function (count) {
    for (var i = 0; i < count; i++) {
      if (this.rand() < 0.20) continue;
      var co = D.COMPANIES[Math.floor(this.rand() * D.COMPANIES.length)];
      var tpl = D.STOCK_TPL[Math.floor(this.rand() * D.STOCK_TPL.length)];
      var srcKey = co.ex === 'TSE' ? (this.rand() < 0.5 ? 'LN' : '2P') : (this.rand() < 0.5 ? 'EI' : 'AA');
      var src = D.SOURCES[srcKey];
      var mag = tpl.lo + this.rand() * (tpl.hi - tpl.lo);
      var pTrue = clamp(src.truth + (this.rand() - 0.5) * 0.18, 0.10, 0.92);
      var onset = this.turn + 1 + Math.floor(this.rand() * 3);
      if (onset > this.maxTurn + 2) onset = this.maxTurn + 2;
      var n = {
        id: 'NW-' + pad(this.turn, 2) + '-' + pad(++this.seq.news, 4),
        code: 'STK.' + co.code, codeName: co.name, stk: co.code,
        src: srcKey, cat: tpl.cat, dir: tpl.dir === 'up' ? 1 : -1,
        mag: mag, cred: clamp(src.truth + (this.rand() - 0.5) * 0.16, 0.12, 0.95),
        pTrue: pTrue, truthy: this.rand() < pTrue,
        turn: this.turn, onset: onset, resolved: false, status: '未落地',
        hidden: false, publicizedTurn: this.turn,
        headline: tpl.txt.replace(/\{c\}/g, co.name),
        body: '', tags: [], checks: [], verify: null
      };
      n.body = n.headline + '。' + D.CLOSERS[Math.floor(this.rand() * D.CLOSERS.length)];
      n.tags = this.tagOf(n);
      this.news.push(n);
      this.addArchive('news', n.id, n.code, n.headline, n.tags.slice(),
        { src: n.src, cred: n.cred, stk: co.code });
    }
  };

  /* ───────────── 基础工具 ───────────── */
  Engine.prototype.tagOf = function (n) {
    return ['#标的:' + n.code, '#信源:' + n.src, '#类型:' + n.cat,
      '#状态:' + (n.resolved ? n.status : '未落地')];
  };
  Engine.prototype.addArchive = function (kind, id, code, title, tags, extra) {
    var e = Object.assign({ id: id, kind: kind, code: code, title: title, tags: tags || [], turn: this.turn }, extra || {});
    this.archive.push(e);
    if (this.archive.length > 600) this.archive.shift();
    return e;
  };
  Engine.prototype.pushLog = function (t) {
    this.log.push({ turn: this.turn, text: t });
  };

  /* ───────────── 信源 / 新闻生成 ───────────── */
  Engine.prototype.spawnNews = function (count) {
    var self = this;
    for (var i = 0; i < count; i++) {
      // ① 宏观窗口：议息 / 数据发布回合优先出宏观新闻
      if (this.complex && (this.macro.meetings.indexOf(this.turn) >= 0 || this.macro.dataTurns.indexOf(this.turn) >= 0) && this.rand() < 0.72) {
        this.spawnMacroNews();
        continue;
      }
      // ② 事件链：已排队的后续报道优先落地，让新闻之间有因果，而不是彼此孤立的抽签
      if (this.complex && this.pendingFollow.length && this.rand() < 0.5) {
        var f = this.pendingFollow.shift();
        var mf = D.COMMODITIES.filter(function (x) { return x.code === f.code; })[0];
        if (mf) { this.makeNews(mf, f.tpl, f.src || 'RI', D.SOURCES[f.src || 'RI'], this.turn); continue; }
      }
      var m = D.COMMODITIES[Math.floor(this.rand() * D.COMMODITIES.length)];
      var pool = D.EVENT_TPL.filter(function (t) { return t.ex === m.ex; });
      if (!pool.length) continue;
      // ③ 不再是均匀抽取：按当前库存 / 需求 / 利率给模板打分
      var tpl = wpick(pool, function (t) { return self.newsScore(t, m); }, function () { return self.rand(); });
      var srcPool = Object.keys(D.SOURCES).filter(function (k) {
        var s = D.SOURCES[k]; return s.ex === '*' || s.ex === m.ex;
      });
      var srcKey = srcPool[Math.floor(this.rand() * srcPool.length)];
      var src = D.SOURCES[srcKey];
      if (tpl.cat === '地下' || tpl.cat === '谣言') {
        srcKey = this.rand() < 0.55 ? 'BM' : srcKey; src = D.SOURCES[srcKey];
      }
      this.makeNews(m, tpl, srcKey, src, this.turn);
    }
  };

  Engine.prototype.makeNews = function (m, tpl, srcKey, src, pubTurn, asTip) {
    var txt = tpl.txt || tpl.t || '';
    var dirIn = tpl.dir === 'up' ? 1 : tpl.dir === 'down' ? -1 : (tpl.dir === -1 ? -1 : 1);
    var mag = tpl.lo !== undefined ? (tpl.lo + this.rand() * (tpl.hi - tpl.lo)) : (tpl.mag || 0.04);
    var cat = tpl.cat || tpl.tag || '动态';
    var cred = clamp(src.truth + (this.rand() - 0.5) * 0.16, 0.12, 0.95);
    var pTrue = clamp(cred + (this.rand() - 0.5) * 0.14, 0.08, 0.94);
    var truthy = this.rand() < pTrue;
    var onset = pubTurn + 1 + Math.floor(this.rand() * 3);
    if (onset > this.maxTurn + 2) onset = this.maxTurn + 2;
    var n = {
      id: 'NW-' + pad(pubTurn, 2) + '-' + pad(++this.seq.news, 4),
      code: m.code, codeName: m.name, src: srcKey, cat: cat,
      dir: dirIn, mag: mag, cred: cred, pTrue: pTrue, truthy: truthy,
      turn: pubTurn, onset: onset, resolved: false, status: '未落地',
      hidden: !!asTip, publicizedTurn: asTip ? pubTurn + (1 + Math.floor(this.rand() * 2)) : pubTurn,
      headline: String(txt).replace(/\{c\}/g, m.name),
      body: '',
      tags: [],
      checks: [],
      verify: null
    };
    n.body = n.headline + '。' + D.CLOSERS[Math.floor(this.rand() * D.CLOSERS.length)];
    n.tags = this.tagOf(n);
    this.news.push(n);
    if (!asTip) {
      this.addArchive('news', n.id, n.code, n.headline, n.tags.slice(), { src: n.src, cred: n.cred });
    }
    return n;
  };

  Engine.prototype.publicNews = function () {
    return this.news.filter(function (n) { return !n.hidden; });
  };
  Engine.prototype.tips = function () {
    return this.news.filter(function (n) { return n.hidden; });
  };

  /* 窗口内已核实次数（含本回合） */
  Engine.prototype.verifyFreq = function (w) {
    var self = this, win = w || VERIFY_WINDOW;
    return this.verifyLog.filter(function (v) { return v.turn > self.turn - win; }).length;
  };

  /* 核实报价：费用随「窗口内频率」与「本条复核次数」双重上浮 */
  Engine.prototype.verifyQuote = function (newsId, tierKey) {
    var n = this.news.filter(function (x) { return x.id === newsId; })[0];
    if (!n) return { ok: false, reason: '情报不存在', cost: 0, done: 0, remain: 0, freq: 0 };
    var tier = D.VERIFY_TIERS.filter(function (t) { return t.k === (tierKey || 'std'); })[0] || D.VERIFY_TIERS[1];
    var done = (n.checks || []).length;
    var freq = this.verifyFreq();
    var base = {
      done: done, remain: Math.max(0, MAX_CHECK_NEWS - done), freq: freq, cost: 0,
      window: VERIFY_WINDOW, limit: MAX_CHECK_WINDOW, maxPerNews: MAX_CHECK_NEWS,
      base: tier.cost, tier: tier
    };
    if (this.channels.lv < tier.minLv) return Object.assign(base, { ok: false, reason: '需渠道 L' + tier.minLv });
    if (n.resolved) return Object.assign(base, { ok: false, reason: '该情报已落地，无需核实' });
    if (done >= MAX_CHECK_NEWS) return Object.assign(base, { ok: false, reason: '该情报已核实 ' + done + ' 次（上限 ' + MAX_CHECK_NEWS + '）' });
    if (freq >= MAX_CHECK_WINDOW) return Object.assign(base, { ok: false, reason: '近 ' + VERIFY_WINDOW + ' 回合已核实 ' + freq + ' 次（上限 ' + MAX_CHECK_WINDOW + '），请等冷却' });
    var wMult = clamp(1 + 0.22 * freq, 1, 2.2);    // v14：频率斜率放缓
    var nMult = 1 + 0.55 * done;               // v14：复核加成放缓
    var cost = Math.round(tier.cost * wMult * nMult / 10) * 10;
    var susAdd = 1.5 + Math.max(0, freq - 1) * 2.5 + done * 1.5;
    return Object.assign(base, {
      ok: this.cash >= cost, reason: this.cash < cost ? '现金不足' : '',
      cost: cost, wMult: wMult, nMult: nMult, susAdd: susAdd
    });
  };

  Engine.prototype.verify = function (newsId, tierKey) {
    var n = this.news.filter(function (x) { return x.id === newsId; })[0];
    var q = this.verifyQuote(newsId, tierKey);
    if (!q.ok) return { ok: false, msg: q.reason };
    var tier = q.tier;
    this.cash -= q.cost;
    var p = (typeof n.pTrue === 'number') ? n.pTrue : (n.truthy ? 0.9 : 0.1);
    var hit = this.rand() < tier.acc;
    var est = hit ? p : 1 - p;
    est = clamp(est + (this.rand() - 0.5) * 0.12, 0.02, 0.98);
    n.checks = n.checks || [];
    n.checks.push({ tier: tier.k, name: tier.name, cost: q.cost, acc: tier.acc, est: est, turn: this.turn });
    n.verify = est >= 0.5 ? 'likely' : 'unlikely';
    this.verifyLog.push({ turn: this.turn, newsId: newsId, tier: tier.k, cost: q.cost, sus: q.susAdd });
    this.sus.verify = (this.sus.verify || 0) + q.susAdd;
    var pct = Math.round(est * 100);
    n.tags = this.tagOf(n).concat(['#核实:' + pct + '%']);
    var res = '该情报为真概率约 ' + pct + '%（' + tier.name + ' · 命中率 ' + Math.round(tier.acc * 100) + '%）';
    this.addArchive('verify', n.id, n.code, '核实 ' + n.id + ' → ' + pct + '%',
      ['#标的:' + n.code, '#核实:' + pct + '%', '#档位:' + tier.name, '#费用:¥' + q.cost],
      { cost: q.cost, est: est, acc: tier.acc, wMult: q.wMult, nMult: q.nMult });
    this.pushLog('核实 ' + n.id + '（' + tier.name + ' ¥' + q.cost + '，频率 ×' + q.wMult.toFixed(2)
      + ' · 复核 ×' + q.nMult.toFixed(2) + '，监察 +' + q.susAdd.toFixed(1) + '）：' + res);
    if (q.susAdd > 3) this.pushLog('核实频率偏高，已引起监察注意（窗口内 ' + (q.freq + 1) + '/' + MAX_CHECK_WINDOW + ' 次）。');
    this.checkSus();
    return {
      ok: true, msg: res + ' · ¥' + q.cost, est: est, tier: tier.k,
      cost: q.cost, susAdd: q.susAdd, remain: q.remain - 1
    };
  };

  /* ───────────── 定价 ───────────── */
  Engine.prototype.nearFactor = function (turnsAway) {
    if (turnsAway <= 1) return 1.0;
    if (turnsAway === 2) return 0.84;
    if (turnsAway === 3) return 0.70;
    return 0.58;
  };

  Engine.prototype.premium = function (code) {
    if (!this.cm[code]) return 0;
    var p = 0, self = this;
    this.news.forEach(function (n) {
      if (n.code !== code || n.resolved) return;
      var away = n.onset - self.turn;
      if (away < 0) return;
      var modeNews = self.mode === 'multi' ? 0.80 : 1.0;  // 单人消息权重大
      p += n.dir * n.mag * n.cred * self.nearFactor(away) * 0.72 * modeNews;
    });
    this.forecasts.forEach(function (f) {
      if (f.code !== code || f.resolved || f.targetTurn <= self.turn) return;
      var left = f.targetTurn - self.turn;
      var decay = Math.pow(0.82, Math.max(0, self.turn - f.turn));
      p += f.dir * f.mag * (f.fame / 100) * 0.6 * decay * (left > 0 ? 1 : 0);
    });
    if (this.complex) p += this.macroPrem();
    return p;
  };

  Engine.prototype.future = function (code, exp) {
    var c = this.cm[code];
    var rate = 0.012;
    if (this.complex && this.chain && this.chain.carry) rate = this.chain.carry;
    var carry = 1 + rate * Math.max(0, exp - this.turn) / 10;
    return money(c.spot * (1 + this.premium(code)) * carry);
  };

  Engine.prototype.quotes = function () {
    var self = this;
    return D.COMMODITIES.map(function (m) {
      var c = self.cm[m.code];
      var q = {
        code: m.code, name: m.name, ex: m.ex, unit: m.unit,
        spot: money(c.spot), prev: money(c.prevSpot), truth: c.truth, f: {}
      };
      (self.exps || EXPIRIES).forEach(function (e) { q.f[e] = e > self.turn ? self.future(m.code, e) : null; });
      return q;
    });
  };

  /* ───────────── 交易 ───────────── */
  Engine.prototype.parseContract = function (c) {
    var mm = /^(.+)-D(\d+)$/.exec(c);
    if (!mm) return null;
    return { code: mm[1], exp: parseInt(mm[2], 10) };
  };

  Engine.prototype.lotsOn = function (contract) {
    var s = 0;
    this.positions.forEach(function (p) { if (p.contract === contract) s += Math.abs(p.lots); });
    return s;
  };

  Engine.prototype.slipOf = function (code, lots) {
    var k = this.mode === 'multi' ? 1.0 : 0.35;
    return Math.min(0.006, lots / this.cm[code].depth * 0.5 * k);
  };

  /* ───────────── 盘口与挂单 ───────────── */
  Engine.prototype.book = function (code, exp) {
    var mid = exp ? this.future(code, exp) : this.cm[code].spot;
    var c = this.cm[code];
    var tick = mid > 800 ? 1 : mid > 200 ? 0.5 : 0.2;
    var half = Math.max(tick, mid * 0.00055 + mid * 0.0002 * (900 / Math.max(300, c.depth)));
    return { mid: mid, bid: mid - half, ask: mid + half, tick: tick, spread: 2 * half };
  };

  Engine.prototype.placeOrder = function (contract, dir, lots, type, price) {
    if (this.state !== 'run') return { ok: false, msg: '本局已结束' };
    if (this.tradingFrozen()) return { ok: false, msg: '账户冻结中，剩余 ' + this.frozenLeft() + ' 回合禁止开新仓' };
    var isStk = /^STK\./.test(contract);
    var pc = isStk ? null : this.parseContract(contract);
    if (!isStk && !pc) return { ok: false, msg: '合约无效' };
    var inst = isStk ? contract : pc.code;
    if (isStk && !this.stk[inst.slice(4)]) return { ok: false, msg: '标的无效' };
    lots = Math.max(1, Math.floor(lots || 1));
    var u = isStk ? STOCK_UNIT : UNIT;
    var ref = isStk ? this.stk[inst.slice(4)].price : this.future(pc.code, pc.exp);
    var px = Math.max(0.1, Number(price) || ref);
    if (type === 'limit') {
      if (dir > 0 && px >= ref) return { ok: false, msg: '限价买入需低于现价 ' + ref.toFixed(1) };
      if (dir < 0 && px <= ref) return { ok: false, msg: '限价卖出需高于现价 ' + ref.toFixed(1) };
    }
    var margin = px * lots * u * (isStk ? STOCK_MARGIN : MARGIN);
    if (this.cash < margin) return { ok: false, msg: '冻结保证金不足 ¥' + Math.round(margin) };
    this.cash -= margin;
    var id = 'OD-' + pad(this.turn, 2) + '-' + pad(++this.seq.order, 3);
    this.orders.push({
      id: id, contract: contract, code: isStk ? inst : pc.code, exp: isStk ? 999 : pc.exp,
      inst: inst, dir: dir, lots: lots, type: type, price: px, frozen: margin, turn: this.turn
    });
    this.addArchive('order', id, inst, (type === 'limit' ? '限价' : '止损') + (dir > 0 ? '买入' : '卖出')
      + ' ' + lots + ' 手 @' + px.toFixed(1), ['#标的:' + inst, '#类型:挂单'], { price: px, lots: lots });
    this.pushLog('挂单 ' + id + '：' + (type === 'limit' ? '限价' : '止损') + (dir > 0 ? '买' : '卖')
      + ' ' + inst + ' ' + lots + ' 手 @' + px.toFixed(1) + '（冻结 ¥' + Math.round(margin) + '）');
    return { ok: true, msg: '已挂单 ' + id, id: id };
  };

  Engine.prototype.cancelOrder = function (id) {
    var i = this.orders.findIndex(function (o) { return o.id === id; });
    if (i < 0) return { ok: false, msg: '找不到该挂单' };
    var o = this.orders[i];
    this.cash += o.frozen;
    this.orders.splice(i, 1);
    this.pushLog('撤单 ' + id + '，返回冻结 ¥' + Math.round(o.frozen));
    return { ok: true, msg: '已撤单 ' + id };
  };

  /* 用「下一根 K 线」的高低点撮合挂单 */
  Engine.prototype.resolveOrders = function () {
    var self = this;
    this.orders.slice().forEach(function (o) {
      var candle, tick;
      if (o.inst.slice(0, 4) === 'STK.') {
        var arr = (self.sk[o.code] = self.sk[o.code] || []);
        candle = arr[arr.length - 1];
      } else {
        var ka = self.k[o.code] || [];
        candle = ka[ka.length - 1];
      }
      if (!candle) return;
      var fill = null;
      if (o.type === 'limit') {
        if (o.dir > 0 && candle.l <= o.price) fill = Math.min(o.price, candle.h);
        if (o.dir < 0 && candle.h >= o.price) fill = Math.max(o.price, candle.l);
      } else { // stop
        if (o.dir > 0 && candle.h >= o.price) fill = Math.max(o.price, candle.c);
        if (o.dir < 0 && candle.l <= o.price) fill = Math.min(o.price, candle.c);
      }
      if (fill == null) return;
      // 退回冻结，再用成交价重新下单
      self.cash += o.frozen;
      self.orders.splice(self.orders.indexOf(o), 1);
      var res = o.inst.slice(0, 4) === 'STK.'
        ? self.tradeStock(o.inst, o.dir, o.lots, fill)
        : self.trade(o.contract, o.dir, o.lots, fill);
      if (!res || !res.ok) {
        self.pushLog('挂单 ' + o.id + ' 触发但未能成交：' + (res ? res.msg : '未知原因'));
      } else {
        self.pushLog('挂单 ' + o.id + ' 触发成交 @' + fill.toFixed(1));
      }
    });
  };

  /* ───────────── 保证金 ───────────── */
  Engine.prototype.usedMargin = function () {
    var m = 0;
    this.positions.forEach(function (p) { m += p.margin; });
    this.orders.forEach(function (o) { m += o.frozen; });
    return m;
  };

  Engine.prototype.marginRatio = function () {
    var m = this.usedMargin();
    if (m <= 0) return 99;
    return this.equity() / m;
  };

  Engine.prototype.checkMarginCall = function () {
    if (this.state !== 'run') return;
    var r = this.marginRatio();
    if (r >= MAINT) return;
    var self = this;
    this.marginCall++;
    if (r < 0.62) {
      var closed = 0;
      this.positions.slice().forEach(function (p) {
        var px = p.kind === 'stock' ? self.stk[p.code].price : (p.exp > self.turn ? self.future(p.code, p.exp) : self.cm[p.code].spot);
        self.settlePos(p, px, 'margin');
        closed++;
      });
      this.orders.slice().forEach(function (o) { self.cash += o.frozen; });
      this.orders = [];
      this.sus.abnormal += 8;
      this.pushLog('保证金率 ' + (r * 100).toFixed(0) + '% 跌破强平线，强制平仓 ' + closed + ' 笔并加收罚息。');
      this.addArchive('audit', 'MC-' + pad(this.turn, 2), '*', '强制平仓（保证金率 ' + (r * 100).toFixed(0) + '%）',
        ['#监察:强平'], { ratio: r, count: closed });
    } else {
      this.pushLog('追保通知：保证金率 ' + (r * 100).toFixed(0) + '%（维持线 ' + (MAINT * 100).toFixed(0) + '%），请减仓或注资。');
    }
  };

  Engine.prototype.trade = function (contract, dir, lots, fillPx, opt) {
    if (this.state !== 'run') return { ok: false, msg: '本局已结束' };
    if (this.tradingFrozen()) return { ok: false, msg: '账户冻结中，剩余 ' + this.frozenLeft() + ' 回合禁止开新仓' };
    if (/^STK\./.test(contract)) return this.tradeStock(contract, dir, lots, fillPx, opt);
    var pc = this.parseContract(contract);
    if (!pc || !this.cm[pc.code]) return { ok: false, msg: '合约代码无效' };
    lots = Math.floor(lots);
    if (!(lots > 0)) return { ok: false, msg: '手数须为正整数' };
    var capLots = (opt && opt.block) ? 400 : 40;
    if (lots > capLots) return { ok: false, msg: '单笔上限 ' + capLots + ' 手' };
    if (pc.exp <= this.turn) return { ok: false, msg: 'D' + pc.exp + ' 合约已到期' };
    if (this.lotsOn(contract) + lots > (opt && opt.block ? 400 : 60)) return { ok: false, msg: '该合约持仓上限 ' + (opt && opt.block ? 400 : 60) + ' 手' };
    var bk = this.book(pc.code, pc.exp);
    var slip = this.slipOf(pc.code, lots);
    // 买在卖一、卖在买一，再叠加冲击滑点
    var touch = fillPx || (dir > 0 ? bk.ask : bk.bid);
    var price = touch * (1 + dir * slip);
    var notional = price * lots * UNIT;
    var margin = notional * MARGIN;
    var fee = notional * FEE;
    if (this.cash < margin + fee) return { ok: false, msg: '保证金不足，需 ¥' + Math.ceil(margin + fee) };

    var insider = this.insiderMatch(pc.code, dir);
    var id = 'TX-' + pad(this.turn, 2) + '-' + pad(++this.seq.trade, 4) + (dir > 0 ? 'L' : 'S');
    var pos = {
      id: id, kind: 'fut', contract: contract, code: pc.code, exp: pc.exp, dir: dir, lots: lots,
      entry: price, margin: margin, fee: fee, turn: this.turn,
      insider: !!insider, tipId: insider ? insider.id : null, tags: []
    };
    pos.tags = ['#标的:' + pc.code, '#合约:' + contract, '#方向:' + (dir > 0 ? '多' : '空')];
    if (insider) pos.tags.push('#风险:内幕');

    this.cash -= margin + fee;
    this.fees.commission += fee;
    this.fees.spread += Math.abs(price - bk.mid) * lots * UNIT;
    this.positions.push(pos);
    this.impact(pc.code, dir, lots, false);

    if (insider) {
      this.sus.insider += 3 * lots;
      this.pushLog('成交 ' + id + '（该笔建仓对应未公开情报 ' + insider.id + '）');
    } else {
      this.pushLog('成交 ' + id + ' ' + (dir > 0 ? '买入' : '卖出') + ' ' + lots + ' 手 ' + contract + ' @' + price);
    }
    this.checkTimingRisk(pc.code, dir, lots);
    this.addArchive('trade', id, pc.code,
      (dir > 0 ? '多' : '空') + ' ' + lots + ' 手 ' + contract, pos.tags.slice(),
      { lots: lots, price: price, action: '开仓' });
    return { ok: true, msg: '成交 ' + id, id: id, price: price };
  };

  Engine.prototype.insiderMatch = function (code, dir) {
    var hit = null, self = this;
    this.news.forEach(function (n) {
      if (!n.hidden || n.resolved) return;
      if (n.code !== code) return;
      if (sign(n.dir) !== sign(dir)) return;
      hit = n;
    });
    return hit;
  };

  Engine.prototype.checkTimingRisk = function (code, dir, lots) {
    var self = this, risk = 0;
    this.news.forEach(function (n) {
      if (n.hidden || n.resolved || !n.truthy) return;
      if (n.code !== code || sign(n.dir) !== sign(dir)) return;
      var away = n.onset - self.turn;
      if (away >= 0 && away <= 2) {
        var r = 1.2 * lots * (1 - away * 0.2);
        // 有核实记录（哪怕是便宜档）可减免六成半的时点可疑度
        if (n.checks && n.checks.length) r *= 0.35;
        risk += r;
      }
    });
    if (risk > 0) this.sus.timing += risk;
  };

  Engine.prototype.impact = function (code, dir, lots, external) {
    var c = this.cm[code];
    if (!c) return;
    var k = this.mode === 'multi' ? 1.0 : 0.35;
    if (external) k *= 0.18;
    var d = sign(dir) * lots / c.depth * 0.45 * k;
    d = clamp(d, -0.06, 0.06);
    c.spot *= (1 + d);
    if (!external) c.truth += (c.spot - c.truth) * 0.12;
  };

  Engine.prototype.positionValue = function (p) {
    if (p.kind === 'spread') return this.spreadValue(p);
    if (p.kind === 'stock') {
      var s = this.stk[p.code];
      return (s.price - p.entry) * p.lots * STOCK_UNIT * p.dir;
    }
    var px = this.future(p.code, p.exp);
    var sub = this.cm[p.code].spot;
    var mark = p.exp > this.turn ? (px + sub) / 2 : sub;
    return (mark - p.entry) * p.lots * UNIT * p.dir;
  };

  Engine.prototype.closePos = function (id) {
    var idx = -1;
    for (var i = 0; i < this.positions.length; i++) if (this.positions[i].id === id) { idx = i; break; }
    if (idx < 0) return { ok: false, msg: '找不到该持仓' };
    var p = this.positions[idx];
    if (p.kind === 'spread') return this.settleSpread(p);
    if (p.kind === 'stock') {
      if (p.turn >= this.turn) return { ok: false, msg: 'T+1 制度：当日买入的股票要到下一交易日才能卖出' };
      var s = this.stk[p.code];
      var half = Math.max(0.02, s.price * 0.0008);
      var spx = s.price - p.dir * half;
      s.price = Math.max(2, s.price * (1 - p.dir * Math.min(0.03, p.lots * STOCK_UNIT / s.totalShares * 3)));
      this.fees.spread += Math.abs(half) * p.lots * STOCK_UNIT;
      return this.settlePos(p, spx, 'close');
    }
    var bk = this.book(p.code, p.exp > this.turn ? p.exp : 0);
    var touch = p.dir > 0 ? bk.bid : bk.ask;
    var price = touch * (1 - p.dir * this.slipOf(p.code, p.lots));
    this.fees.spread += Math.abs(price - bk.mid) * p.lots * UNIT;
    this.impact(p.code, -p.dir, p.lots, false);
    return this.settlePos(p, price, 'close');
  };

  Engine.prototype.settlePos = function (p, price, why) {
    if (p.kind === 'spread') return this.settleSpread(p);
    var u = p.kind === 'stock' ? STOCK_UNIT : UNIT;
    var notional = price * p.lots * u;
    var fee = notional * (p.kind === 'stock' ? STOCK_FEE : FEE);
    var stamp = (p.kind === 'stock' && p.dir > 0) ? notional * STAMP : 0;
    var delivery = why === 'expiry' ? notional * DELIVERY : 0;
    var penalty = why === 'margin' ? notional * PENALTY : 0;
    var pnl = (price - p.entry) * p.lots * u * p.dir - fee - stamp - delivery - penalty;
    if (this.diffPnL) pnl = this.diffPnL(pnl);   // v18.2 难度：盈利/亏损倍率
    this.fees.commission += fee;
    this.fees.stamp += stamp;
    this.fees.delivery += delivery;
    this.fees.penalty += penalty;
    var grossTax = this.taxOn ? this.taxOn(pnl) : Math.max(0, pnl) * TAX;   // v14 累进税率
    var tax = grossTax, avoided = 0, closedTurn = this.turn, note = '';

    if (this.scheme === 'related' && grossTax > 0) {
      tax = grossTax * 0.6; avoided = grossTax * 0.4;
      this.sus.tax += 2.5 * (avoided / 10000);
      note = '关联账户';
    } else if (this.scheme === 'offshore' && grossTax > 0) {
      tax = 0; avoided = grossTax;
      this.sus.tax += 60;
      this.pendingAudits.push({ dueTurn: this.turn + 3, ref: p.id });
      note = '离岸结算';
    } else if (why === 'expiry' && grossTax > 0) {
      tax = grossTax * 0.5; avoided = grossTax * 0.5;
      note = '实物交割';
    }
    this.avoidedTax += avoided;
    this.paidTax += tax;
    this.cash += p.margin + pnl - tax;

    if (pnl > 50000) this.sus.abnormal += 2.5 * pnl / 50000;

    var selfPump = this.checkSelfPump(p, pnl);
    if (selfPump) { this.sus.abnormal += 80; }

    p.exit = price; p.pnl = pnl; p.tax = tax; p.avoided = avoided;
    p.closedTurn = closedTurn; p.closeReason = why; p.note = note;
    this.positions.splice(this.positions.indexOf(p), 1);
    this.closed.push(p);

    var tags = p.tags.slice().concat(['#结果:' + (pnl >= 0 ? '盈利' : '亏损')]);
    if (note) tags.push('#避税:' + note);
    if (selfPump) tags.push('#风险:自我拉抬');
    this.addArchive('trade', p.id, p.code,
      (p.dir > 0 ? '多' : '空') + ' ' + p.lots + ' 手 ' + p.contract + ' 平仓',
      tags, { lots: p.lots, price: price, pnl: money(pnl), tax: money(tax), action: '平仓', reason: why });

    this.pushLog('平仓 ' + p.id + (pnl >= 0 ? ' 盈利 ¥' : ' 亏损 ¥') + Math.abs(money(pnl)) + (note ? '（' + note + '）' : ''));
    this.checkSus();
    return { ok: true, pnl: money(pnl), msg: '已平仓 ' + p.id };
  };

  Engine.prototype.settleSpread = function (p) {
    var a = this.future(p.code, p.legs.near), b = this.future(p.code, p.legs.far);
    var notional = ((a || 0) + (b || 0)) * p.lots * UNIT;
    var fee = notional * FEE;
    this.fees.commission += fee;
    var val = this.spreadValue(p);
    var pnl = val - fee;
    if (this.diffPnL) pnl = this.diffPnL(pnl);   // v18.2 难度：盈利/亏损倍率
    this.cash += p.margin + pnl;
    var idx = this.positions.indexOf(p);
    if (idx >= 0) this.positions.splice(idx, 1);
    this.closed.push({ id: p.id, code: p.code, kind: 'spread', pnl: money(pnl), turn: this.turn, why: 'close' });
    var tax = this.taxOn ? this.taxOn(pnl) : Math.max(0, pnl) * TAX;   // v14 累进税率
    this.paidTax += tax; this.cash = Math.max(0, this.cash - tax);
    this.addArchive('trade', p.id + '-C', p.code, '平仓套利 ' + p.id + ' PnL ' + Math.round(pnl),
      ['#类型:套利', '#状态:已平仓'], { pnl: money(pnl) });
    this.pushLog('平仓套利 ' + p.id + '：' + (pnl >= 0 ? '+' : '') + Math.round(pnl) + '（税 ' + Math.round(tax) + '）');
    return { ok: true, msg: '套利仓已平仓 ' + p.id + ' ' + (pnl >= 0 ? '+' : '') + Math.round(pnl), pnl: money(pnl) };
  };

  Engine.prototype.checkSelfPump = function (p, pnl) {
    // 只有「先建仓 → 同向研报 → 其后 5 回合内平仓且真赚到 > ¥50,000」才算自我拉抬
    if (pnl <= 50000) return false;
    var self = this, hit = false;
    this.forecasts.forEach(function (f) {
      if (f.author !== '你' || f.code !== p.code || f.dir !== p.dir) return;
      if (f.turn >= p.turn - 3 && f.turn <= p.turn && self.turn - f.turn <= 5) hit = true;
    });
    return hit;
  };

  /* ───────────── 监察 ───────────── */
  Engine.prototype.susTotal = function () {
    var s = this.sus;
    return Math.round(s.insider + s.tax + s.abnormal + s.timing + (s.verify || 0));
  };

  /* 情节严重：强制清算 + 限期禁入。
     无限回合模式下任何监察路径都不允许把 state 改成 over —— 本局必须能继续。 */
  Engine.prototype.applyBan = function () {
    if (this._banning) return;
    this._banning = true;
    var self = this, closed = 0;
    this.positions.slice().forEach(function (p) {
      if (self.positions.indexOf(p) < 0) return;   // 已被前一笔的递归清算处理过
      var px = p.kind === 'stock' ? self.stk[p.code].price
        : (p.exp > self.turn ? self.future(p.code, p.exp) : self.cm[p.code].spot);
      self.settlePos(p, px, 'ban');
      closed++;
    });
    this.orders.slice().forEach(function (o) { self.cash += o.frozen; });
    this.orders = [];
    var fine = Math.min(Math.max(0, this.cash) * 0.05, 200000);
    this.cash = Math.max(0, this.cash - fine);
    ['insider', 'tax', 'abnormal', 'timing', 'verify'].forEach(function (k) {
      self.sus[k] = Math.round((self.sus[k] || 0) * 0.5);
    });
    this.freezeUntil = this.turn + 15;
    this.banCount = (this.banCount || 0) + 1;
    this.fame = clamp(this.fame - 20, 0, 100);
    this._banning = false;
    this.pushLog('监察机构认定情节严重：强制平仓 ' + closed + ' 笔、罚款 ¥' + Math.round(fine)
      + '，账户冻结 15 回合（不可开新仓）。时间继续流动。');
    this.addArchive('audit', 'BAN-' + pad(this.turn, 2) + '-' + pad(this.banCount, 2), '*',
      '情节严重：强制清算并冻结 15 回合', ['#监察:冻结'], { fine: fine, closed: closed });
  };

  Engine.prototype.tradingFrozen = function () {
    return this.state === 'run' && this.turn < (this.freezeUntil || 0);
  };
  Engine.prototype.frozenLeft = function () {
    return Math.max(0, (this.freezeUntil || 0) - this.turn);
  };

  /* 无限推进的内存节流：长局里只保留近期记录 + 未落地内容，
     让 serialize / 自动存档的开销不随回合数无限膨胀。 */
  Engine.prototype.compactMemory = function () {
    function tail(arr, cap) {
      return Array.isArray(arr) && arr.length > cap ? arr.slice(arr.length - cap) : arr;
    }
    this.hist = tail(this.hist, 400);
    if (this.index && Array.isArray(this.index.hist)) this.index.hist = tail(this.index.hist, 400);
    this.log = tail(this.log, 500);
    this.closed = tail(this.closed, 400);
    this.archive = tail(this.archive, 900);
    this.verifyLog = tail(this.verifyLog, 300);
    this.audits = tail(this.audits, 250);
    this.qReports = tail(this.qReports, 30);
    if (Array.isArray(this.news)) {
      var pending = this.news.filter(function (n) { return n && !n.resolved; });
      var recent = this.news.slice(Math.max(0, this.news.length - 900));
      var merged = recent.slice();
      pending.forEach(function (n) { if (merged.indexOf(n) < 0) merged.push(n); });
      this.news = merged;
    }
    if (this.s18 && Array.isArray(this.s18.articles)) this.s18.articles = tail(this.s18.articles, 500);
  };

  Engine.prototype.checkSus = function () {
    if (this._banning) return;   // 清算过程中 settlePos 会回调 checkSus，避免递归处罚
    var t = this.susTotal();
    var lim = this.susLimits || { warn: 100, fine: 200, ban: 300 };   // v18.2 难度可改阈值
    if (t >= lim.ban && this.state === 'run') {
      if (this.endless !== false) { this.applyBan(); return; }
      this.state = 'over';
      this.pushLog('监察机构认定情节严重，账户被永久禁入。');
      return;
    }
    if (t >= lim.fine && !this._sus200) {
      this._sus200 = true;
      var fine = Math.round(this.avoidedTax * 2);
      this.cash -= fine;
      var lid = 'AU-' + pad(this.turn, 2) + '-' + pad(++this.seq.audit, 3);
      this.audits.push({ id: lid, turn: this.turn, kind: '处罚', fine: fine });
      this.addArchive('audit', lid, '*',
        '行政处罚：罚款 ¥' + fine, ['#监察:处罚'], { fine: fine });
      this.pushLog('监察立案：处罚 ¥' + fine + '，并没收部分异常收益。');
    }
    if (t >= lim.warn && this.turn >= this.investigationUntil && !this._sus100) {
      this._sus100 = true;
      this.investigationUntil = this.turn + 3;
      this.fame = clamp(this.fame - 15, 0, 100);
      var aid = 'AU-' + pad(this.turn, 2) + '-' + pad(++this.seq.audit, 3);
      this.audits.push({ id: aid, turn: this.turn, kind: '立案' });
      this.addArchive('audit', aid, '*',
        '立案调查（3 回合）：大额交易需申报，内幕情报失效', ['#监察:立案'], { until: this.investigationUntil });
      this.pushLog('监察立案：进入 3 回合调查期，内幕情报失效、大额交易延迟。');
    }
  };

  Engine.prototype.inInvestigation = function () { return this.turn < this.investigationUntil; };

  /* ───────────── 预测 / 知名度 ───────────── */
  Engine.prototype.publishForecast = function (code, dir, mag, targetTurn) {
    if (this.state !== 'run') return { ok: false, msg: '本局已结束' };
    if (!this.cm[code]) return { ok: false, msg: '标的无效' };
    if (this.cash < 2000) return { ok: false, msg: '渠道费不足 ¥2,000' };
    if (this._fcTurn === this.turn) return { ok: false, msg: '本回合已发布过研报' };
    targetTurn = parseInt(targetTurn, 10) || (this.turn + 3);
    if (targetTurn <= this.turn) return { ok: false, msg: '目标回合须晚于当前回合' };
    if (targetTurn > this.maxTurn) targetTurn = this.maxTurn;
    mag = clamp(mag || 0.06, 0.02, 0.15);
    this.cash -= 2000;
    this._fcTurn = this.turn;
    var id = 'FC-' + pad(this.turn, 2) + '-' + pad(++this.seq.fc, 3);
    var f = {
      id: id, author: '你', code: code, dir: sign(dir), mag: mag,
      turn: this.turn, targetTurn: targetTurn, fame: this.fame,
      resolved: false, hit: null, base: this.cm[code].spot
    };
    this.forecasts.push(f);
    this.addArchive('forecast', id, code,
      '发布研报：' + (dir > 0 ? '看多' : '看空') + ' ' + Math.round(mag * 100) + '%（D' + targetTurn + ' 前）',
      ['#标的:' + code, '#信源:本社', '#类型:研报', '#状态:已发布'], { mag: mag, target: targetTurn });
    this.pushLog('发布研报 ' + id + '：' + (dir > 0 ? '看多' : '看空') + ' ' + code + ' ' + Math.round(mag * 100) + '%');
    return { ok: true, msg: '研报已发布 ' + id, id: id };
  };

  Engine.prototype.analystsAct = function () {
    var self = this;
    this.analysts.forEach(function (a) {
      if (self.rand() > 0.40) return;
      var busy = self.forecasts.some(function (f) { return f.author === a.name && !f.resolved; });
      if (busy) return;
      var m = D.COMMODITIES[Math.floor(self.rand() * D.COMMODITIES.length)];
      var dir = self.rand() < 0.5 ? 1 : -1;
      var mag = 0.04 + self.rand() * 0.07;
      self.forecasts.push({
        id: 'FC-' + pad(self.turn, 2) + '-A' + pad(++self.seq.fc, 3),
        author: a.name, code: m.code, dir: dir, mag: mag, turn: self.turn,
        targetTurn: Math.min(self.maxTurn, self.turn + 2 + Math.floor(self.rand() * 3)),
        fame: a.fame, resolved: false, hit: null, base: self.cm[m.code].spot
      });
    });
  };

  Engine.prototype.bribe = function (analystId, code, dir) {
    var a = this.analysts.filter(function (x) { return x.id === analystId; })[0];
    if (!a) return { ok: false, msg: '分析师不存在' };
    var cost = Math.round(8000 + a.fame * 160);
    if (this.cash < cost) return { ok: false, msg: '现金不足 ¥' + cost };
    this.cash -= cost;
    this.sus.timing += 15;
    this.forecasts.push({
      id: 'FC-' + pad(this.turn, 2) + '-B' + pad(++this.seq.fc, 3),
      author: a.name, code: code, dir: sign(dir), mag: 0.07, turn: this.turn,
      targetTurn: Math.min(this.maxTurn, this.turn + 3), fame: a.fame,
      resolved: false, hit: null, base: this.cm[code].spot, bribed: true
    });
    this.addArchive('audit', 'BR-' + pad(this.turn, 2), code,
      '收买 ' + a.name + ' 发布' + (dir > 0 ? '看多' : '看空') + '报告', ['#风险:操纵市场', '#标的:' + code], { cost: cost });
    this.pushLog('以 ¥' + cost + ' 买通 ' + a.name + ' 发布' + (dir > 0 ? '看多' : '看空') + '报告。');
    return { ok: true, msg: '已买通 ' + a.name + '（¥' + cost + '）' };
  };

  Engine.prototype.buyTip = function () {
    if (this.state !== 'run') return { ok: false, msg: '本局已结束' };
    if (this.channels.lv < 3) return { ok: false, msg: '需要 L3 内部消息渠道（当前 L' + this.channels.lv + '）' };
    var cost = Math.round(5000 + this.rand() * 6000);
    if (this.cash < cost) return { ok: false, msg: '现金不足 ¥' + cost };
    this.cash -= cost;
    this.sus.insider += 10;
    var m = D.COMMODITIES[Math.floor(this.rand() * D.COMMODITIES.length)];
    var pool = D.EVENT_TPL.filter(function (t) { return t.ex === m.ex && t.cat !== '谣言'; });
    var tpl = pool[Math.floor(this.rand() * pool.length)];
    var srcKey = m.ex === 'TSE' ? 'LN' : 'EI';
    var n = this.makeNews(m, tpl, srcKey, D.SOURCES[srcKey], this.turn, true);
    n.truthy = this.rand() < 0.72;   // 内幕也未必真
    n.onset = this.turn + 2 + Math.floor(this.rand() * 2);
    n.publicizedTurn = this.turn + 1 + Math.floor(this.rand() * 2);
    n.tags = this.tagOf(n).concat(['#内幕:已购']);
    this.addArchive('tip', n.id, n.code, '内幕：' + n.headline, n.tags.slice(), { cost: cost });
    this.pushLog('花 ¥' + cost + ' 打通关系，拿到一条未公开情报（' + n.code + '，D' + n.publicizedTurn + ' 前后公开）。');
    return { ok: true, msg: '购得内幕 ' + n.id + '，花费 ¥' + cost, newsId: n.id };
  };

  Engine.prototype.setScheme = function (s) {
    if (s === 'offshore' && this.fame < 30) return { ok: false, msg: '离岸通道需知名度 ≥ 30' };
    this.scheme = s;
    return { ok: true, msg: '税务方案已切换' };
  };

  /* ───────────── 回合推进 ───────────── */
  Engine.prototype.advance = function () {
    if (this.state !== 'run') return { ok: false, msg: '本局已结束' };
    this.resolveSettlements();
    this.resolveNews();
    this.resolveForecasts();
    this.accrueInventoryFee();
    if (this.mode === 'multi') this.desksAct();
    if (this.complex) this.stepChain();
    this.walkSpot();
    this.resolveOrders();
    this.checkMarginCall();
    this.runAudits();
    this.checkSus();
    if (this.complex) this.checkMarginHealth();

    this.turn++;
    if (this.endless) {
      var lastE = this.exps[this.exps.length - 1];
      while (lastE < this.turn + 30) { lastE += 10; this.exps.push(lastE); }
      while (this.exps.length > 6) this.exps.shift();
    } else if (this.turn > this.maxTurn) {
      this.snapshotHist(); this.finish(); return { ok: true, done: true };
    }

    this.spawnNews(1 + (this.rand() < 0.35 ? 1 : 0));
    if (this.rand() < 0.55) this.spawnStockNews(1);
    if (this.channels.lv >= 2 && this.rand() < 0.45) this.spawnInstitution();
    if (this.complex) {
      this.tickBlocks();
      if (this.rand() < 0.45) this.spawnBlockOrder();
      if (this.turn === 9 || this.turn === 17 || this.turn === 25) this.publishReports();
    }
    this.analystsAct();
    this.snapshotHist();
    if (this.turn % 10 === 0) this.compactMemory();
    return { ok: true, done: false };
  };

  Engine.prototype.histRow = function (t) {
    var self = this;
    var row = { turn: t, eq: Math.round(this.equity()), spot: {}, fut: {} };
    D.COMMODITIES.forEach(function (m) {
      row.spot[m.code] = money(self.cm[m.code].spot);
      row.fut[m.code] = {};
      (self.exps || EXPIRIES).forEach(function (e) { if (e > self.turn) row.fut[m.code][e] = money(self.future(m.code, e)); });
    });
    return row;
  };

  Engine.prototype.snapshotHist = function () {
    this.hist.push(this.histRow(this.turn));
  };

  Engine.prototype.resolveSettlements = function () {
    var self = this;
    this.positions.slice().forEach(function (p) {
      if (p.exp === self.turn) {
        self.settlePos(p, self.cm[p.code].spot, 'expiry');
      }
    });
  };

  Engine.prototype.resolveNews = function () {
    var self = this;
    this.news.forEach(function (n) {
      if (n.hidden && self.turn >= n.publicizedTurn) {
        n.hidden = false;
        self.addArchive('news', n.id, n.code, '【公开】' + n.headline, self.tagOf(n), { src: n.src, cred: n.cred });
      }
      if (n.resolved || n.onset !== self.turn) return;
      n.resolved = true;
      if (n.macro) {
        // 宏观事件：直接改「真值层」的利率 / 需求，再通过传导链影响所有资产
        if (n.truthy) {
          n.status = '已落地';
          var e = n.eff || {};
          if (e.rate) self.macro.rate = clamp(self.macro.rate + e.rate, 0.005, 0.12);
          if (e.demand) self.macro.demand = clamp(self.macro.demand + e.demand, 20, 85);
          if (e.pmi) self.macro.pmi = clamp(self.macro.pmi + e.demand, 30, 70);
          self.macro.lastMove = e.rate || 0;
          self.pushLog('宏观落地：' + n.headline + '（利率 ' + (self.macro.rate * 100).toFixed(2) + '%）');
        } else {
          n.status = '已证伪';
        }
        n.tags = self.tagOf(n);
        self.addArchive('news', n.id, '*', (n.truthy ? '【落地】' : '【证伪】') + n.headline, n.tags, { result: n.truthy });
        self.pushLog(n.id + (n.truthy ? ' 落地：' : ' 被证伪：') + n.headline);
        return;
      }
      if (n.stk) {
        var st = self.stk[n.stk];
        if (n.truthy) {
          n.status = '已落地';
          st.sent += n.dir * n.mag * 1.6;
          st.price = Math.max(2, st.price * (1 + n.dir * n.mag * 0.75));
          st.eps = Math.max(0.4, st.eps * (1 + n.dir * n.mag * 0.5));
        } else {
          n.status = '已证伪';
          st.price = Math.max(2, st.price * (1 - n.dir * n.mag * 0.25));
        }
      } else {
        var c = self.cm[n.code];
        if (n.truthy) {
          n.status = '已落地';
          c.truth *= (1 + n.dir * n.mag);
          var k = self.mode === 'multi' ? 0.60 : 0.85;
          c.spot += (c.truth - c.spot) * k;
          // 涨跌停封板：当天只能走这么多，剩下的缺口留给后续交易日
          var bandN = c.prevSpot * LIMIT_FUT;
          c.spot = clamp(c.spot, c.prevSpot - bandN, c.prevSpot + bandN);
        } else {
          n.status = '已证伪';
        }
      }
      n.tags = self.tagOf(n);
      self.addArchive('news', n.id, n.code, (n.truthy ? '【落地】' : '【证伪】') + n.headline,
        n.tags, { result: n.truthy });
      self.pushLog(n.id + (n.truthy ? ' 落地：' : ' 被证伪：') + n.headline);
      // v5 事件链：真消息落地后排一条后续报道，让新闻之间产生因果
      if (self.complex && n.truthy && !n.stk && n.mag > 0.03 && self.rand() < 0.55) {
        var ft = D.FOLLOW_TPL[Math.floor(self.rand() * D.FOLLOW_TPL.length)];
        self.pendingFollow.push({ code: n.code, tpl: ft, due: self.turn + 2 + Math.floor(self.rand() * 3), src: 'RI' });
      }
    });
  };

  Engine.prototype.resolveForecasts = function () {
    var self = this;
    this.forecasts.forEach(function (f) {
      if (f.resolved || f.targetTurn !== self.turn) return;
      f.resolved = true;
      var move = self.cm[f.code].spot / f.base - 1;
      f.hit = sign(move) === sign(f.dir) && Math.abs(move) > 0.004;
      if (f.author === '你') {
        var d;
        if (f.hit) {
          var early = f.targetTurn - f.turn;
          d = Math.min(12, 4 + f.mag * 50 + early * 1.2);
        } else {
          d = -(6 + f.mag * 50);
        }
        self.fame = clamp(self.fame + d, 0, 100);
        self.addArchive('forecast', f.id, f.code,
          '研报结算：' + (f.hit ? '命中' : '未中') + '（' + (move * 100).toFixed(2) + '%）',
          ['#标的:' + f.code, '#结果:' + (f.hit ? '命中' : '未中')], { hit: f.hit, fameDelta: d });
        self.pushLog('研报 ' + f.id + (f.hit ? ' 命中' : ' 未中') + '，知名度 ' + (d > 0 ? '+' : '') + d.toFixed(1));
      } else {
        var a = self.analysts.filter(function (x) { return x.name === f.author; })[0];
        if (a) a.fame = clamp(a.fame + (f.hit ? 1.2 : -1.5), 5, 100);
      }
    });
  };

  Engine.prototype.accrueInventoryFee = function () {
    if (!this.positions.length) return;
    var self = this, fee = 0;
    this.positions.forEach(function (p) {
      // 期货：保证金资金利息 FUNDING/回合；股票：按名义额收融资利息 0.08%/回合
      var mg = p.margin || 0;
      if (p.kind === 'stock') fee += (p.price || 0) * p.lots * STOCK_UNIT * 0.0008;
      else if (p.kind === 'spread') fee += mg * FUNDING * 0.5;
      else fee += mg * FUNDING;
    });
    this.cash -= fee;
    this.fees.funding += fee;
    if (fee > 1) this.pushLog('资金利息 ¥' + Math.round(fee) + '（按占用保证金计）');
  };

  Engine.prototype.walkSpot = function (tArg) {
    var self = this;
    var t = tArg === undefined ? this.turn : tArg;
    D.COMMODITIES.forEach(function (m) {
      var c = self.cm[m.code];
      var o = c.spot;
      c.prevSpot = c.spot;
      c.truth *= (1 + (self.rand() - 0.5) * 2 * c.vol * 0.55);
      // v5：需求指数拉动 / 库销比压制
      if (self.complex) {
        var pull = (self.macro.demand - 50) * 0.0012 * c.burn;
        var push = -(c.inv - 1.05) * 0.0045;
        c.truth *= (1 + pull + push);
        c.inv = clamp(c.inv + (1.05 - c.inv) * 0.05 + (self.rand() - 0.5) * 0.02, 0.35, 2.4);
      }
      c.truth = Math.max(c.truth, m.base * 0.35);
      c.spot += (c.truth - c.spot) * 0.18 + (self.rand() - 0.5) * 2 * c.spot * c.vol * 0.35;
      c.spot = Math.max(c.spot, m.base * 0.3);
      // 单日涨跌停
      var band = c.prevSpot * LIMIT_FUT;
      var raw = c.spot;
      c.spot = clamp(c.spot, c.prevSpot - band, c.prevSpot + band);
      c.limit = raw > c.prevSpot + band ? 1 : raw < c.prevSpot - band ? -1 : 0;
      self.pushCandle(self.k, m.code, t, o, c.spot, c.vol);
    });
    this.walkStocks(t);
  };

  Engine.prototype.runAudits = function () {
    var self = this;
    this.pendingAudits.slice().forEach(function (a) {
      if (a.dueTurn > self.turn) return;
      self.pendingAudits.splice(self.pendingAudits.indexOf(a), 1);
      self.sus.insider += 25;
      self.audits.push({ id: 'AU-' + pad(self.turn, 2) + '-' + pad(++self.seq.audit, 3), turn: self.turn, kind: '审计', ref: a.ref });
      self.addArchive('audit', 'AU-' + pad(self.turn, 2) + '-' + pad(self.seq.audit, 3), '*',
        '离岸结算专项审计（' + a.ref + '）', ['#监察:审计'], { ref: a.ref });
      self.pushLog('离岸专项审计启动，涉案交易 ' + a.ref + '。');
    });
  };

  /* ───────────── 多人对手盘 ───────────── */
  Engine.prototype.desksAct = function () {
    var self = this;
    this.desks.forEach(function (d) {
      var w = self.mode === 'multi' ? 1 : 0;
      if (!w) return;
      var target = null, dir = 1;
      if (d.style === 'news') {
        var big = self.news.filter(function (n) { return !n.hidden && !n.resolved && !n.stk && n.onset - self.turn <= 2; })
          .sort(function (a, b) { return Math.abs(b.mag * b.cred) - Math.abs(a.mag * a.cred); })[0];
        if (big) { target = big.code; dir = big.dir; }
      } else if (d.style === 'trend') {
        var best = null, bb = 0;
        D.COMMODITIES.forEach(function (m) {
          var c = self.cm[m.code];
          var ch = c.spot / c.prevSpot - 1;
          if (Math.abs(ch) > Math.abs(bb)) { bb = ch; best = m.code; }
        });
        if (best) { target = best; dir = sign(bb); }
      } else if (d.style === 'hoard') {
        var cheap = null, lo = 1e9;
        D.COMMODITIES.forEach(function (m) {
          var c = self.cm[m.code];
          if (c.spot < m.base * 0.97 && c.spot < lo) { lo = c.spot; cheap = m.code; }
        });
        if (cheap) { target = cheap; dir = 1; }
      } else if (d.style === 'rumor') {
        var rum = self.news.filter(function (n) { return !n.hidden && !n.resolved && !n.stk && n.src === 'BM'; })[0];
        if (rum) { target = rum.code; dir = rum.dir; }
      } else if (d.style === 'contrarian') {
        var ex = null, ec = 0;
        D.COMMODITIES.forEach(function (m) {
          var c = self.cm[m.code];
          var ch = c.spot / c.prevSpot - 1;
          if (Math.abs(ch) > Math.abs(ec)) { ec = ch; ex = m.code; }
        });
        if (ex) { target = ex; dir = -sign(ec); }
      } else {
        return;
      }
      if (!target) return;
      var lots = Math.max(2, Math.round((3 + self.rand() * 9) * d.aggr));
      d.pos[target] = (d.pos[target] || 0) + dir * lots;
      self.impact(target, dir, lots, true);
    });
  };

  /* ═════════════════ v5：复杂模式内核 ═════════════════ */
  Engine.prototype.sectorOf = function (name) {
    for (var i = 0; i < this.sectors.length; i++) if (this.sectors[i].name === name) return this.sectors[i];
    return { id: 'other', name: name || '其他', idx: 50 };
  };

  /* 价值传导链：给定宏观状态，算出各环节的数值 */
  Engine.prototype.chainVals = function () {
    var m = this.macro, self = this;
    var funding = m.rate + m.credit;
    var discount = funding + 0.045;
    var valuation = 1 / Math.max(0.045, discount + 0.018);
    var carry = funding * 0.55 + 0.004;
    var inv = 0, n = 0, spot = 0, basis = 0, bn = 0;
    D.COMMODITIES.forEach(function (x) {
      var c = self.cm[x.code]; if (!c) return;
      inv += c.inv; spot += c.spot; n++;
      var f = self.future(x.code, 10);
      if (f) { basis += (f / c.spot - 1); bn++; }
    });
    return {
      rate: m.rate, funding: funding, discount: discount, valuation: valuation,
      carry: carry, demand: m.demand,
      stock: n ? inv / n : 1, spot: n ? spot / n : 0,
      basis: (bn ? basis / bn : 0) + carry * 0.4
    };
  };

  /* 每回合：宏观漂移 + 板块景气漂移 + 缓存链条 */
  Engine.prototype.stepChain = function () {
    var m = this.macro, self = this;
    var noise = function () { return (self.rand() - 0.5); };
    m.pmi = clamp(m.pmi + (50.6 - m.pmi) * 0.10 + noise() * 1.6 - (m.rate - 0.0425) * 22, 34, 68);
    m.cpi = clamp(m.cpi + (0.030 - m.cpi) * 0.12 + noise() * 0.004 + (m.demand - 50) * 0.0004, -0.02, 0.14);
    m.credit = clamp(m.credit + (0.011 - m.credit) * 0.16 + noise() * 0.0016, 0.002, 0.05);
    m.demand = clamp(m.demand + (m.pmi - 50) * 0.30 + noise() * 1.2 - (m.rate - 0.0425) * 40, 22, 82);
    m.liquidity = clamp(m.liquidity + noise() * 8 + (0.0425 - m.rate) * 900, 60, 140);
    this.sectors.forEach(function (s) {
      s.idx = clamp(s.idx + (m.demand - 50) * 0.10 + noise() * 1.4, 22, 78);
    });
    // 价差历史（供套利分位使用）
    this.spreadHist = this.spreadHist || {};
    D.COMMODITIES.forEach(function (x) {
      var a = self.future(x.code, 10), b = self.future(x.code, 20);
      if (!a || !b) return;
      var arr = (self.spreadHist[x.code] = self.spreadHist[x.code] || []);
      arr.push(money(b - a));
      if (arr.length > 40) arr.shift();
    });
    this.chain = this.chainVals();
    // 股指
    var v = this.indexValue();
    this.index.prev = this.index.val;
    this.index.val = v;
    this.index.hist.push(money(v));
    if (this.index.hist.length > 60) this.index.hist.shift();
  };

  Engine.prototype.indexValue = function () {
    var self = this, cap = 0, num = 0;
    D.COMPANIES.forEach(function (co) {
      var s = self.stk[co.code]; if (!s) return;
      var w = s.totalShares;
      cap += w; num += w * s.price;
    });
    return cap ? money(num / cap * 4.2) : this.index.base;
  };

  /* 宏观新闻 */
  Engine.prototype.spawnMacroNews = function () {
    var self = this;
    var tpl = wpick(D.MACRO_TPL, function (t) { return t.w; }, function () { return self.rand(); });
    var bp = Math.round((0.15 + this.rand() * 0.35) * 100);
    var srcKey = this.rand() < 0.62 ? 'AA' : 'EI';
    var txt = tpl.t.replace('{bank}', '泰拉中央银行')
      .replace('{bp}', bp)
      .replace('{cpi}', (this.macro.cpi * 100).toFixed(1))
      .replace('{pmi}', this.macro.pmi.toFixed(1))
      .replace('{cs}', Math.round(this.macro.credit * 10000));
    var cred = clamp(0.80 + (this.rand() - 0.5) * 0.16, 0.55, 0.96);
    var pTrue = clamp(cred + (this.rand() - 0.5) * 0.10, 0.25, 0.95);
    var n = {
      id: 'NW-' + pad(this.turn, 2) + '-' + pad(++this.seq.news, 4),
      code: '*', codeName: '大盘', src: srcKey, cat: tpl.tag,
      dir: tpl.dir, mag: tpl.mag, cred: cred, pTrue: pTrue, truthy: this.rand() < pTrue,
      turn: this.turn, onset: this.turn + 1 + Math.floor(this.rand() * 2),
      resolved: false, status: '未落地', hidden: false, publicizedTurn: this.turn, macro: true,
      eff: { rate: tpl.tag === '政策' ? -tpl.dir * 0.0025 : 0, demand: tpl.dir * 1.6 },
      headline: txt,
      body: txt + '。' + D.CLOSERS[Math.floor(this.rand() * D.CLOSERS.length)],
      tags: ['#类型:宏观', '#信源:' + srcKey], checks: [], verify: null
    };
    this.news.push(n);
    this.addArchive('news', n.id, '*', n.headline, n.tags.slice(), { src: srcKey, cred: cred });
    return n;
  };

  /* 待落地宏观预期的溢价（计入所有商品） */
  Engine.prototype.macroPrem = function () {
    if (!this.complex) return 0;
    var self = this, s = 0;
    this.news.forEach(function (n) {
      if (n.macro && !n.resolved) s += n.dir * n.mag * n.cred * 0.35;
    });
    return s;
  };

  /* 新闻模板打分：让新闻随市场状态倾斜，而不是均匀抽签 */
  Engine.prototype.newsScore = function (tpl, m) {
    var s = tpl.w || 1;
    if (!this.complex) return s;
    var c = this.cm[m.code];
    if (tpl.cat === '供给冲击' || tpl.cat === '供应链') s *= clamp(1 + (1.10 - c.inv) * 0.9, 0.5, 2.2);
    if (tpl.cat === '需求变化') s *= clamp(0.6 + (this.macro.demand - 40) / 40, 0.4, 2.0);
    if (tpl.cat === '政策' || tpl.cat === '监管') s *= clamp(0.7 + this.macro.rate * 14, 0.5, 2.0);
    s *= tpl.dir === 'up'
      ? clamp(1 + (this.macro.demand - 50) / 60, 0.6, 1.8)
      : clamp(1 - (this.macro.demand - 50) / 60, 0.6, 1.8);
    return s;
  };

  /* ── 大宗交易 ── */
  Engine.prototype.spawnBlockOrder = function () {
    var self = this;
    var tpl = wpick(D.BLOCK_TPL, function (t) { return t.w; }, function () { return self.rand(); });
    var isStk = this.rand() < 0.7;
    var code, inst, base, lots, contract = null;
    if (isStk) {
      var co = D.COMPANIES[Math.floor(this.rand() * D.COMPANIES.length)];
      code = co.code; inst = 'STK.' + co.code; base = this.stk[code].price;
      lots = 3 + Math.floor(this.rand() * 30);
    } else {
      var m = D.COMMODITIES[Math.floor(this.rand() * D.COMMODITIES.length)];
      code = m.code; inst = code; base = this.cm[code].spot;
      lots = 20 + Math.floor(this.rand() * 160);
      contract = code + '-D10';
    }
    var px = money(base * (1 + tpl.side * tpl.disc * (0.6 + this.rand() * 0.8)));
    var b = {
      id: 'BK-' + pad(this.turn, 2) + '-' + pad(this.blockOrders.length + 1, 3),
      code: code, inst: inst, contract: contract, isStk: isStk,
      side: tpl.side, lots: lots, px: px, ref: money(base),
      tpl: tpl.t, note: tpl.note, ttl: 2, turn: this.turn
    };
    this.blockOrders.push(b);
    this.pushLog('大宗挂盘 ' + b.id + '：' + tpl.t + ' · ' + (isStk ? code : code) + ' ' + lots + ' 手 @ ' + px);
    return b;
  };

  Engine.prototype.tickBlocks = function () {
    var self = this;
    this.blockOrders = this.blockOrders.filter(function (b) {
      b.ttl -= 1;
      return b.ttl > 0;
    });
  };

  Engine.prototype.takeBlock = function (id, lots) {
    var b = null;
    for (var i = 0; i < this.blockOrders.length; i++) if (this.blockOrders[i].id === id) { b = this.blockOrders[i]; break; }
    if (!b) return { ok: false, msg: '该大宗单已过期' };
    var n = Math.max(1, Math.min(b.lots, lots || b.lots));
    var dir = b.side > 0 ? -1 : 1;   // 对方要买 → 我方卖出；对方要卖 → 我方买入
    // 现金不够就部分承接
    var per = b.isStk ? b.px * STOCK_UNIT * STOCK_MARGIN : b.px * UNIT * MARGIN;
    var afford = Math.floor((this.cash * 0.85) / (per * 1.03));
    var partial = false;
    if (afford < n) { n = Math.max(1, afford); partial = afford >= 1; }
    var r = b.isStk ? this.tradeStock(b.inst, dir, n, b.px, { block: true }) : this.trade(b.contract, dir, n, b.px, { block: true });
    if (r && r.ok && partial) r.msg = '部分承接 ' + n + '/' + b.lots + ' 手（保证金限制）· ' + r.msg;
    if (r && r.ok) {
      b.lots -= n;
      this.pushLog('承接大宗 ' + b.id + ' ' + n + ' 手 @ ' + b.px + '（' + b.tpl + '）');
      if (b.lots <= 0) this.blockOrders.splice(this.blockOrders.indexOf(b), 1);
    }
    return r;
  };

  /* ── 融资融券 ── */
  Engine.prototype.creditLine = function () {
    var free = Math.max(0, this.equity() - this.usedMargin());
    return Math.min(400000, free * 1.2);
  };

  Engine.prototype.debtValue = function () {
    return this.marginAcc.loan + this.marginAcc.shortVal;
  };

  Engine.prototype.finBuy = function (contract, lots) {
    if (!this.complex) return { ok: false, msg: '简易模式不含融资融券' };
    var e = this.parseContract(contract);
    if (!e) return { ok: false, msg: '合约不存在' };
    var px = this.book(e.code, e.exp).ask;
    var need = px * lots * UNIT * MARGIN;
    if (need > this.creditLine()) return { ok: false, msg: '超出融资额度 ¥' + Math.round(this.creditLine()) };
    this.marginAcc.loan += need;
    var r = this.trade(contract, 1, lots);
    if (r && r.ok) {
      r.msg = '融资买入 ' + lots + ' 手，借款 ¥' + Math.round(need) + '（利率 ' + ((this.macro.rate + 0.03) * 100).toFixed(2) + '%）';
      this.pushLog(r.msg);
    }
    return r;
  };

  /* 融资买入股票：借款进现金，再按普通买入成交 */
  Engine.prototype.finBuyStock = function (inst, lots) {
    if (!this.complex) return { ok: false, msg: '简易模式不含融资融券' };
    var code = String(inst).replace(/^STK\./, '');
    var s = this.stk[code];
    if (!s) return { ok: false, msg: '无此标的' };
    lots = Math.max(1, Math.floor(lots));
    var need = s.price * lots * STOCK_UNIT * STOCK_MARGIN;
    if (this.marginAcc.loan + need > this.creditLine()) return { ok: false, msg: '超出融资额度（可用 ' + money(this.creditLine() - this.marginAcc.loan) + '）' };
    this.marginAcc.loan += need;
    this.cash += need;
    var r = this.tradeStock('STK.' + code, 1, lots);
    if (r && r.ok) {
      r.msg = '融资买入 ' + code + ' ' + lots + ' 手，借款 ' + money(need) + '（年化 ' + ((this.macro.rate + 0.03) * 100).toFixed(2) + '%）';
      this.pushLog(r.msg);
    } else {
      this.marginAcc.loan -= need;
      this.cash -= need;
    }
    return r;
  };

  Engine.prototype.shortSell = function (inst, lots) {
    if (!this.complex) return { ok: false, msg: '简易模式不含融资融券' };
    var code = String(inst).replace(/^STK\./, '');
    var s = this.stk[code];
    if (!s) return { ok: false, msg: '无此标的' };
    var pool = s.borrowPool === undefined ? (s.borrowPool = Math.round(s.totalShares * 0.004)) : s.borrowPool;
    var need = lots * STOCK_UNIT;
    if (need > pool) return { ok: false, msg: '券源不足（可借 ' + pool + ' 股）' };
    var r = this.tradeStock(/^STK\./.test(inst) ? inst : 'STK.' + code, -1, lots);
    if (r && r.ok) {
      s.borrowPool = pool - need;
      this.marginAcc.shortVal += s.price * lots * STOCK_UNIT * 0.5;
      r.msg = '融券卖出 ' + lots + ' 手，借券费 ' + ((this.macro.rate + 0.02) * 100).toFixed(2) + '%/回合';
      this.pushLog(r.msg);
    }
    return r;
  };

  Engine.prototype.repayCredit = function (amt) {
    var pay = Math.min(this.cash, Math.min(amt, this.marginAcc.loan));
    if (pay <= 0) return { ok: false, msg: '无可偿还金额' };
    this.cash -= pay; this.marginAcc.loan -= pay;
    this.pushLog('偿还融资 ¥' + Math.round(pay) + '，剩余负债 ¥' + Math.round(this.marginAcc.loan));
    return { ok: true, msg: '已偿还 ¥' + Math.round(pay) };
  };

  /* 维持担保比例：担保物 / 负债 */
  Engine.prototype.marginHealth = function () {
    var debt = this.debtValue();
    if (debt <= 0) return { ratio: Infinity, level: 'ok', debt: 0 };
    var cover = this.equity();
    var ratio = cover / debt;
    var level = ratio < 1.10 ? 'call' : ratio < 1.30 ? 'warn' : ratio < 1.50 ? 'watch' : 'ok';
    return { ratio: ratio, level: level, debt: money(debt), cover: money(cover) };
  };

  Engine.prototype.checkMarginHealth = function () {
    var self = this, h = this.marginHealth();
    if (h.level === 'call') {
      this.marginAcc.warns += 1;
      this.pushLog('融资账户维持担保比例 ' + (h.ratio * 100).toFixed(0) + '%，触发强制平仓线（110%）');
      this.positions.slice().forEach(function (p) {
        if (p.financed || (p.kind === 'stock' && p.dir < 0)) {
          var px = p.kind === 'stock' ? self.stk[p.code].price : self.cm[p.code].spot;
          self.settlePos(p, px, 'margin');
        }
      });
      this.marginAcc.loan = Math.max(0, this.marginAcc.loan * 0.6);
      this.marginAcc.shortVal = Math.max(0, this.marginAcc.shortVal * 0.6);
      this.sus.abnormal += 8;
    }
    // 利息计提（按年化摊到「交易日」：30 回合约等于 1.25 个月，除 24）
    if (this.marginAcc.loan > 0) {
      var it = this.marginAcc.loan * (this.macro.rate + 0.03) / 24;
      this.marginAcc.interest += it;
      this.cash = Math.max(0, this.cash - it);
      this.fees.funding += it;
    }
    if (this.marginAcc.shortVal > 0) {
      var bf = this.marginAcc.shortVal * (this.macro.rate + 0.02) / 24;
      this.marginAcc.shortVal = Math.max(0, this.marginAcc.shortVal - this.cash * 0);
      this.marginAcc.borrowFee += bf;
      this.cash = Math.max(0, this.cash - bf);
      this.fees.funding += bf;
    }
  };

  /* ── 跨期套利 ── */
  Engine.prototype.spreadQuote = function (code) {
    var a = this.future(code, 10), b = this.future(code, 20);
    if (!a || !b) return null;
    var cur = money(b - a);
    var arr = (this.spreadHist && this.spreadHist[code]) || [cur];
    var mean = arr.reduce(function (x, y) { return x + y; }, 0) / arr.length;
    var ax = arr.slice().sort(function (x, y) { return x - y; });
    var pct = 0.5;
    if (ax.length > 1) {
      var rank = 0;
      for (var i = 0; i < ax.length; i++) if (ax[i] < cur) rank++;
      pct = rank / (ax.length - 1);
    }
    pct = clamp(pct, 0, 1);
    return {
      code: code, near: money(a), far: money(b), spread: cur,
      mean: money(mean), dev: money(cur - mean), rank: pct,
      hist: arr.slice(-24)
    };
  };

  Engine.prototype.tradeSpread = function (code, near, far, dir, lots) {
    if (!this.complex) return { ok: false, msg: '简易模式不含跨期套利' };
    if (this.tradingFrozen()) return { ok: false, msg: '账户冻结中，剩余 ' + this.frozenLeft() + ' 回合禁止开新仓' };
    var fa = this.future(code, near), fb = this.future(code, far);
    if (!fa || !fb) return { ok: false, msg: '交割月不可用' };
    var margin = (fa + fb) * lots * UNIT * MARGIN * 0.45;
    if (this.cash < margin) return { ok: false, msg: '保证金不足，需要 ¥' + Math.round(margin) };
    var fee = (fa + fb) * lots * UNIT * FEE;
    this.cash -= margin + fee;
    this.fees.commission += fee;
    var p = {
      id: 'SP-' + pad(this.turn, 2) + '-' + pad(++this.seq.order, 3),
      kind: 'spread', code: code, legs: { near: near, far: far, dir: dir },
      lots: lots, entry: money((fb - fa) * dir), margin: margin, turn: this.turn,
      financed: false
    };
    this.positions.push(p);
    this.addArchive('trade', p.id, code, '跨期套利 D' + near + '/D' + far + (dir > 0 ? ' 正套' : ' 反套'),
      ['#类型:套利', '#标的:' + code], { lots: lots, spread: p.entry });
    this.pushLog('开仓跨期套利 ' + p.id + '：D' + near + '/D' + far + (dir > 0 ? ' 买近卖远' : ' 买远卖近') + ' ' + lots + ' 手');
    return { ok: true, msg: '套利仓 ' + p.id + ' 已建立', id: p.id };
  };

  Engine.prototype.spreadValue = function (p) {
    var a = this.future(p.code, p.legs.near), b = this.future(p.code, p.legs.far);
    if (!a || !b) return 0;
    return (money(b - a) - p.entry) * p.lots * UNIT * p.legs.dir;
  };

  /* ── 我的账面（损益与成本） ── */
  Engine.prototype.bookStatement = function () {
    var self = this;
    var realized = this.closed.reduce(function (a, c) { return a + (c.pnl || 0); }, 0);
    var unreal = this.positions.reduce(function (a, p) { return a + self.positionValue(p); }, 0);
    var f = this.fees;
    var feeAll = f.commission + f.spread + f.stamp + f.delivery + f.penalty + this.marginAcc.interest + this.marginAcc.borrowFee;
    return {
      realized: money(realized), unrealized: money(unreal),
      fees: money(feeAll), commission: money(f.commission), spreadCost: money(f.spread),
      stamp: money(f.stamp), interest: money(this.marginAcc.interest + this.marginAcc.borrowFee),
      delivery: money(f.delivery), penalty: money(f.penalty),
      tax: money(this.paidTax), avoided: money(this.avoidedTax),
      net: money(realized + unreal - feeAll - this.paidTax),
      debt: money(this.debtValue()), credit: money(this.creditLine())
    };
  };

  /* ── 季度财报 ── */
  Engine.prototype.publishReports = function () {
    var self = this;
    this.qReports = this.qReports || [];
    D.COMPANIES.forEach(function (co) {
      var s = self.stk[co.code];
      var sec = self.sectorOf(co.sector);
      var surprise = (self.rand() - 0.45) * 0.18 + (sec.idx - 50) / 500;
      var net = co.eps * co.shares * 1e8 * (1 + surprise);
      var rev = net * (3.4 + self.rand() * 1.2);
      var rep = {
        turn: self.turn, code: co.code, name: co.name, quarter: 'Q' + (self.qReports.length + 1),
        rev: Math.round(rev), net: Math.round(net), eps: money(net / s.totalShares),
        roe: money(net / (co.bvps * s.totalShares) * 4), debt: co.debt,
        cf: Math.round(net * (0.6 + self.rand() * 0.7))
      };
      s.reports.push(rep);
      s.rev = rev; s.net = net;
      s.sent += surprise * 1.2;
      self.qReports.push(rep);
      self.pushLog('季报：' + co.name + ' 营收 ¥' + (rep.rev / 1e8).toFixed(2) + ' 亿，每股收益 ¥' + rep.eps.toFixed(2));
    });
  };

  /* ═══════════ 结算 ═══════════ */
  Engine.prototype.equity = function () {
    var self = this, v = this.cash;
    this.positions.forEach(function (p) { v += p.margin + self.positionValue(p); });
    return v;
  };

  Engine.prototype.finish = function () {
    var self = this;
    this.positions.slice().forEach(function (p) {
      var px = p.kind === 'stock' ? self.stk[p.code].price : self.cm[p.code].spot;
      self.settlePos(p, px, 'final');
    });
    this.state = 'over';
    var ret = this.equity() / this.startCash - 1;
    var sus = this.susTotal();
    var rating = 'C';
    if (sus >= 200) rating = 'C';
    else if (ret >= 0.6 && sus < 100) rating = 'S';
    else if (ret >= 0.3) rating = 'A';
    else if (ret >= 0.05) rating = 'B';
    else if (ret > -0.15) rating = 'C';
    else rating = 'D';
    this.result = { ret: ret, sus: sus, rating: rating, equity: this.equity(), fame: this.fame, tax: this.paidTax, avoided: this.avoidedTax };
    this.pushLog('本季结束：净值 ¥' + Math.round(this.equity()) + '，收益率 ' + (ret * 100).toFixed(1) + '%，评级 ' + rating);
  };

  /* 无限回合的最终保险：任何已经 over 的存档都可以原地复活 */
  Engine.prototype.revive = function () {
    if (this.state !== 'over') return { ok: false, msg: '本局尚未结束' };
    this.state = 'run';
    this.result = null;
    this.endless = true;
    if (!(this.maxTurn >= 1e6)) this.maxTurn = 1e6;
    this.pushLog('继续经营：终局取消，时间继续流动。');
    return { ok: true, msg: '本局已继续' };
  };

  /* ───────────── 档案查询 ───────────── */
  Engine.prototype.query = function (kind, q) {
    var list = this.archive.filter(function (e) { return !kind || e.kind === kind; });
    if (!q) return list;
    var k = q.toLowerCase();
    return list.filter(function (e) {
      if (e.title.toLowerCase().indexOf(k) >= 0) return true;
      if ((e.code || '').toLowerCase().indexOf(k) >= 0) return true;
      return e.tags.some(function (t) { return t.toLowerCase().indexOf(k) >= 0; });
    });
  };

  /* ───────────── 渠道 / 股票交易 / 存档 ───────────── */
  Engine.prototype.upgradeChannel = function () {
    var lv = this.channels.lv, next = null;
    for (var i = 0; i < D.CHANNELS.length; i++) if (D.CHANNELS[i].lv === lv + 1) next = D.CHANNELS[i];
    if (!next) return { ok: false, msg: '已是最高档渠道（L4 私家侦探）' };
    if (this.turn < next.minTurn) return { ok: false, msg: '需到 D' + next.minTurn + ' 才可开通' };
    if (this.cash < next.cost) return { ok: false, msg: '开通费不足 ¥' + next.cost };
    this.cash -= next.cost;
    this.channels.lv = next.lv;
    this.channels.paid += next.cost;
    this.addArchive('channel', 'CH-' + next.lv, '*', '开通信息渠道 L' + next.lv + ' ' + next.name,
      ['#渠道:L' + next.lv, '#类型:渠道'], { cost: next.cost });
    this.pushLog('信息渠道升级至 L' + next.lv + ' ' + next.name + '（¥' + next.cost + '）');
    return { ok: true, msg: '渠道升级：L' + next.lv + ' ' + next.name };
  };

  Engine.prototype.spawnInstitution = function () {
    var m = D.COMMODITIES[Math.floor(this.rand() * D.COMMODITIES.length)];
    var pool = D.EVENT_TPL.filter(function (t) { return t.ex === m.ex && t.cat !== '谣言'; });
    var tpl = pool[Math.floor(this.rand() * pool.length)];
    var srcKey = m.ex === 'TSE' ? 'LN' : 'EI';
    var n = this.makeNews(m, tpl, srcKey, D.SOURCES[srcKey], this.turn);
    n.tags = this.tagOf(n).concat(['#渠道:机构']);
    this.pushLog('机构内刊：' + n.id + ' ' + n.headline);
  };

  Engine.prototype.tradeStock = function (inst, dir, lots, fillPx, opt) {
    if (this.state !== 'run') return { ok: false, msg: '本局已结束' };
    if (this.tradingFrozen()) return { ok: false, msg: '账户冻结中，剩余 ' + this.frozenLeft() + ' 回合禁止开新仓' };
    var mm = /^STK\.(.+)$/.exec(inst);
    if (!mm || !this.stk[mm[1]]) return { ok: false, msg: '股票代码无效' };
    var s = this.stk[mm[1]];
    lots = Math.floor(lots);
    if (!(lots > 0)) return { ok: false, msg: '手数须为正整数' };
    if (lots > ((opt && opt.block) ? 5000 : 500)) return { ok: false, msg: '单笔上限 ' + ((opt && opt.block) ? 5000 : 500) + ' 手' };
    var half = Math.max(0.02, s.price * 0.0008);
    var price = fillPx || (s.price + dir * half);
    var notional = price * lots * STOCK_UNIT;
    var margin = notional * STOCK_MARGIN;
    var fee = notional * STOCK_FEE;
    if (this.cash < margin + fee) return { ok: false, msg: '保证金不足，需 ¥' + Math.ceil(margin + fee) };

    var insider = this.insiderMatch(inst, dir);
    var id = 'TX-' + pad(this.turn, 2) + '-' + pad(++this.seq.trade, 4) + (dir > 0 ? 'L' : 'S');
    var pos = {
      id: id, kind: 'stock', contract: inst, code: s.code, inst: inst, exp: 999,
      dir: dir, lots: lots, entry: price, margin: margin, fee: fee, turn: this.turn,
      insider: !!insider, tipId: insider ? insider.id : null, tags: []
    };
    pos.tags = ['#标的:' + inst, '#股票:' + s.name, '#方向:' + (dir > 0 ? '多' : '空')];
    if (insider) pos.tags.push('#风险:内幕');
    this.cash -= margin + fee;
    this.fees.commission += fee;
    this.fees.spread += Math.abs(half) * lots * STOCK_UNIT;
    this.positions.push(pos);
    var d = Math.min(0.03, lots * STOCK_UNIT / s.totalShares * 3);
    s.price = Math.max(2, s.price * (1 + dir * d));
    if (insider) this.sus.insider += 3 * lots;
    this.pushLog('成交 ' + id + ' 股票' + (dir > 0 ? '买入' : '卖空') + ' ' + s.name + ' ' + (lots * 100) + ' 股 @' + price.toFixed(2));
    this.addArchive('trade', id, inst, (dir > 0 ? '多' : '空') + ' ' + (lots * 100) + ' 股 ' + s.name,
      pos.tags.slice(), { lots: lots, price: price, action: '开仓' });
    return { ok: true, msg: '成交 ' + id, id: id, price: price };
  };

  Engine.prototype.hireStock = function (code) {
    if (this.channels.lv < 4) return { ok: false, msg: '需要 L4 私家侦探渠道' };
    var s = this.stk[code];
    if (!s) return { ok: false, msg: '公司不存在' };
    var cost = 12000;
    if (this.cash < cost) return { ok: false, msg: '现金不足 ¥12,000' };
    this.cash -= cost;
    this.sus.timing += 6;
    var truthy = this.rand() < 0.70;
    var dir = this.rand() < 0.55 ? 1 : -1;
    var mag = 0.05 + this.rand() * 0.07;
    var n = {
      id: 'NW-' + pad(this.turn, 2) + '-' + pad(++this.seq.news, 4),
      code: 'STK.' + code, codeName: s.name, stk: code, src: 'PI', cat: '财报预告',
      dir: dir, mag: mag, cred: 0.90, pTrue: truthy ? 0.88 : 0.12, truthy: truthy,
      turn: this.turn, onset: this.turn + 2 + Math.floor(this.rand() * 2),
      resolved: false, status: '未落地', hidden: true, publicizedTurn: 99,
      headline: '侦探回报：' + s.name + '下期业绩' + (dir > 0 ? '将大幅超预期' : '存在显著下修风险'),
      body: '', tags: [], checks: [], verify: null
    };
    n.body = n.headline + '。报告附有仓储与出货单据影印件。';
    n.tags = this.tagOf(n).concat(['#渠道:侦探', '#内幕:已购']);
    this.news.push(n);
    this.addArchive('tip', n.id, n.code, '侦探报告：' + n.headline, n.tags.slice(), { cost: cost });
    this.pushLog('雇佣私家侦探调查 ' + s.name + '（¥' + cost + '），回报已放入内幕通道。');
    return { ok: true, msg: '侦探已出发，报告见内幕通道（' + n.id + '）', newsId: n.id };
  };

  var SAVE_FIELDS = ['mode', 'rngState', 'seed0', 'turn', 'maxTurn', 'exps', 'endless', 'startCash', 'cash', 'state',
    'fame', 'scheme', 'avoidedTax', 'paidTax', 'sus', 'investigationUntil', 'pendingAudits',
    'seq', 'news', 'forecasts', 'positions', 'closed', 'audits', 'archive', 'log', 'hist',
    'cm', 'k', 'stk', 'sk', 'channels', 'detective', 'analysts', 'desks',
    'verifyLog', 'orders', 'fees', 'marginCall',
    'complex', 'macro', 'sectors', 'pendingFollow', 'blockOrders', 'marginAcc', 'index',
    'spreadHist', 'chain', 'qReports',
    '_fcTurn', '_sus100', '_sus200', 'result', 'freezeUntil', 'banCount',
    'diff', 'diffApplied', 'susLimits'];

  Engine.prototype.serialize = function () {
    var self = this, o = { __v: 5, savedAt: Date.now() };
    SAVE_FIELDS.forEach(function (k) { if (self[k] !== undefined) o[k] = self[k]; });
    return JSON.stringify(o);
  };

  Engine.fromJSON = function (json) {
    var d = typeof json === 'string' ? JSON.parse(json) : json;
    var e = Object.create(Engine.prototype);
    Object.keys(d).forEach(function (k) { if (k !== '__v') e[k] = d[k]; });
    e.k = e.k || {};
    e.sk = e.sk || {};
    e.stk = e.stk || {};
    e.channels = e.channels || { lv: 1, paid: 0 };
    e.detective = e.detective || {};
    e.orders = e.orders || [];
    e.verifyLog = e.verifyLog || [];
    e.fees = e.fees || { commission: 0, stamp: 0, funding: 0, delivery: 0, spread: 0, penalty: 0 };
    e.marginCall = e.marginCall || 0;
    e.sus = e.sus || {};
    if (typeof e.sus.verify !== 'number') e.sus.verify = 0;
    e.complex = !!e.complex;
    e.macro = e.macro || { rate: 0.0425, credit: 0.011, cpi: 0.031, pmi: 50.6, demand: 52, liquidity: 100, meetings: [], dataTurns: [], lastMove: 0 };
    e.sectors = e.sectors || [];
    e.pendingFollow = e.pendingFollow || [];
    e.blockOrders = e.blockOrders || [];
    e.marginAcc = e.marginAcc || { loan: 0, interest: 0, shortVal: 0, borrowFee: 0, warns: 0 };
    e.index = e.index || { base: 1000, val: 1000, prev: 1000, hist: [] };
    e.spreadHist = e.spreadHist || {};
    e.chain = e.chain || {};
    e.news.forEach(function (n) { if (!n.checks) n.checks = []; });
    return e;
  };

  root.BakerEngine = Engine;
  root.BakerConst = {
    UNIT: UNIT, MARGIN: MARGIN, FEE: FEE, INV_FEE: INV_FEE, TAX: TAX, EXPIRIES: EXPIRIES,
    STOCK_UNIT: STOCK_UNIT, STOCK_MARGIN: STOCK_MARGIN, STOCK_FEE: STOCK_FEE,
    FUNDING: FUNDING, BORROW: BORROW, STAMP: STAMP, DELIVERY: DELIVERY, MAINT: MAINT,
    LIMIT_FUT: LIMIT_FUT, LIMIT_STK: LIMIT_STK, PENALTY: PENALTY,
    VERIFY_WINDOW: VERIFY_WINDOW, MAX_CHECK_NEWS: MAX_CHECK_NEWS, MAX_CHECK_WINDOW: MAX_CHECK_WINDOW
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
