/* Baker Terminal v16 — 金融层四件：持仓过夜资金成本 / 组合风险 / 事件二元期权 / 加密频道
 * 原则：全部挂在同一个「现金 + 持仓 + 保证金」账户上，只做增量，不改主引擎交易逻辑。
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  var root = window;
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.v16init) return;                 // 幂等

  /* ═══════════ 0. 常量 ═══════════ */

  var BIN_SIZE = 100;                    // 每张事件期权结算 ¥100
  var FUND_SPREAD = 1.2;                 // 保证金隔夜成本 = 政策利率 + 1.2 点
  var WIRE_LEVELS = [
    { id: 'w1', name: '监听到位 · 波段', cost: 6000, turns: 8, acc: 0.62, sus: 2, tip: '拿到还没公开的事件苗头，六成是真的' },
    { id: 'w2', name: '监听深度 · 内部', cost: 15000, turns: 8, acc: 0.76, sus: 5, tip: '更接近源头，七成半是真的，代价是监察值涨得更快' }
  ];
  var NEWS_TAU = 3;                      // 新闻落地后多少回合内还可以下注

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function r2(v) { return (Math.round(v * 100) / 100).toFixed(2); }
  function pct(v, d) { return (v * 100).toFixed(d == null ? 1 : d) + '%'; }
  function money(n) {
    var v = Math.round(n || 0), s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-¥' : '¥') + s;
  }

  /* ═══════════ 1. 状态 ═══════════ */

  P.v16init = function () {
    if (this._v16) return this.v16;
    this._v16 = 1;
    this.v16 = {
      turn: 0,
      carry: { paid: 0, today: 0, rate: 0, base: 0, opt: 0, short: 0 },
      bids: [],                          // 我的事件期权头寸
      mkt: [],                           // 当前可交易的合约
      seats: 0,
      wire: { on: false, lv: null, until: 0, items: [], hits: 0, miss: 0 },
      risk: null
    };
    return this.v16;
  };

  /* 当日资金成本利率（年化，%） */
  P.v16FundRate = function () {
    var pol = (this.macro && typeof this.macro.policy === 'number') ? this.macro.policy : 4.25;
    return pol + FUND_SPREAD;
  };

  /* ═══════════ 2. 事件二元期权 ═══════════ */

  /* 信源画像：v12 的媒体立场表，取不到就退回 1.0 */
  function trustOf(E, src) {
    try {
      if (E.mediaTrustOf) return E.mediaTrustOf(src).trust / 60;
      if (E.v12 && E.v12.media && E.v12.media[src]) return (E.v12.media[src].trust || 60) / 60;
    } catch (e) { /* ignore */ }
    return 1;
  }

  /* 隐含概率：可信度 × 信源信任度，再向 0.5 收缩，避免极端定价 */
  function implied(E, n) {
    var cred = typeof n.cred === 'number' ? n.cred : 0.6;
    var k = trustOf(E, n.src);
    var raw = clamp(cred * clamp(k, 0.5, 1.5), 0.06, 0.94);
    var shrunk = 0.5 + (raw - 0.5) * 0.78;
    return clamp(shrunk, 0.08, 0.92);
  }

  P.v16BinMarket = function () {
    var v = this.v16init(), self = this;
    var list = (this.news || []).filter(function (n) {
      return n && n.v11 && n.status === '待证实';
    });
    // 只保留「还能等到结果」的：onset 未到或已到仍在窗口内
    list = list.filter(function (n) {
      var land = n.onset > 900 ? 0 : n.onset;
      if (!land) return true;
      return self.turn - land <= NEWS_TAU;
    }).slice(-6);

    var out = [];
    list.forEach(function (n) {
      var p = implied(self, n);
      out.push({
        id: 'BIN-' + n.id,
        newsId: n.id,
        title: n.title || n.id,
        src: n.src,
        code: n.code,
        p: Math.round(p * 1000) / 1000,
        expiry: (n.onset > 900 ? self.turn + 4 : Math.min(self.turn + 6, n.onset + NEWS_TAU)),
        status: n.status
      });
    });
    v.mkt = out;
    return out;
  };

  P.v16BinQuote = function (id) {
    var v = this.v16init(), q = null;
    v.mkt.forEach(function (m) { if (m.id === id) q = m; });
    return q;
  };

  P.v16BinTrade = function (id, dir, qty) {
    var v = this.v16init(), self = this;
    qty = Math.max(1, Math.floor(qty || 1));
    var q = this.v16BinQuote(id);
    if (!q) return { ok: false, msg: '这张合约已经结算了' };
    var unit = (dir > 0 ? q.p : 1 - q.p) * BIN_SIZE;
    var cost = unit * qty;
    if (cost > this.cash) return { ok: false, msg: '现金不够（需要 ' + money(cost) + '）' };
    this.cash -= cost;
    this.fees = this.fees || {};
    this.fees.bin = (this.fees.bin || 0) + cost * 0.002;
    this.cash -= cost * 0.002;
    v.bids.push({
      id: 'BP-' + (++v.seats), cid: id, newsId: q.newsId, title: q.title,
      dir: dir > 0 ? 1 : -1, qty: qty, entry: unit, turn: this.turn, expiry: q.expiry, done: false
    });
    this.pushLog('买入事件期权 ' + (dir > 0 ? '「会发生」' : '「不会发生」') + ' ×' + qty + ' 张，花费 ' + money(cost), 'trade');
    return { ok: true, msg: '已买入 ' + qty + ' 张「' + q.title.slice(0, 12) + '…」' + (dir > 0 ? '会发生' : '不会发生') };
  };

  P.v16BinClose = function(bid) {
    var v = this.v16init(), self = this;
    v.bids.forEach(function (b) {
      if (b.id !== bid || b.done) return;
      var q = self.v16BinQuote(b.cid);
      var mark = q ? (b.dir > 0 ? q.p : 1 - q.p) * BIN_SIZE : b.entry;
      var pnl = (mark - b.entry) * b.qty;
      self.cash += mark * b.qty;
      b.done = true;
      b.pnl = pnl;
      self.realized = (self.realized || 0) + pnl;
      self.pushLog('平掉事件期权 ' + b.id + '，' + (pnl >= 0 ? '赚 ' : '亏 ') + money(Math.abs(pnl)), 'trade');
    });
    return { ok: true, msg: '已平仓' };
  };

  /* 结算：已证实 = 1，已证伪 = 0，到期仍未定 = 按现价退回 */
  P.v16BinSettle = function () {
    var v = this.v16init(), self = this, done = [];
    v.bids.forEach(function (b) {
      if (b.done) return;
      var n = null;
      (self.news || []).forEach(function (x) { if (x.id === b.newsId) n = x; });
      var pay = null, why = '';
      if (n && n.status === '已证实') { pay = BIN_SIZE; why = '已证实'; }
      else if (n && n.status === '已证伪') { pay = 0; why = '已证伪'; }
      else if (self.turn >= b.expiry) { pay = b.entry; why = '到期未定，退回'; }
      if (pay == null) return;
      var pnl = pay * b.qty - b.entry * b.qty;
      self.cash += pay * b.qty;
      b.done = true; b.pnl = pnl; b.result = why;
      self.realized = (self.realized || 0) + pnl;
      done.push({ id: b.id, pnl: pnl, why: why });
      self.pushLog('事件期权 ' + b.id + ' 结算：' + why + '，' + (pnl >= 0 ? '赚 ' : '亏 ') + money(Math.abs(pnl)), 'trade');
    });
    return done;
  };

  /* ═══════════ 3. 加密频道 ═══════════ */

  P.v16WireCost = function (lvId) {
    for (var i = 0; i < WIRE_LEVELS.length; i++) if (WIRE_LEVELS[i].id === lvId) return WIRE_LEVELS[i];
    return null;
  };

  P.v16WireOpen = function (lvId) {
    var v = this.v16init(), def = this.v16WireCost(lvId);
    if (!def) return { ok: false, msg: '没有这个档位' };
    if (this.cash < def.cost) return { ok: false, msg: '现金不够（需要 ' + money(def.cost) + '）' };
    this.cash -= def.cost;
    v.wire.on = true; v.wire.lv = lvId; v.wire.until = this.turn + def.turns;
    if (this.sus) this.sus.value = clamp((this.sus.value || 0) + 4, 0, 999);
    this.pushLog('开通加密频道「' + def.name + '」，有效期 ' + def.turns + ' 回合', 'info');
    return { ok: true, msg: '加密频道已开通：' + def.name };
  };

  P.v16WireClose = function () {
    var v = this.v16init();
    v.wire.on = false; v.wire.lv = null; v.wire.until = 0;
    return { ok: true, msg: '已停用加密频道' };
  };

  /* 每回合生产一条「苗头」：它可能是真消息的提前版，也可能是编的 */
  P.v16WireTick = function () {
    var v = this.v16init();
    if (!v.wire.on) return;
    if (this.turn > v.wire.until) { v.wire.on = false; v.wire.lv = null; return; }
    var def = this.v16WireCost(v.wire.lv);
    if (!def) return;
    if (this.sus) this.sus.value = clamp((this.sus.value || 0) + def.sus * 0.5, 0, 999);

    // 从事件轨里挑一条还没公开的，伪造成「苗头」
    var pool = ((this.hid && this.hid.evs) || []).filter(function (e) {
      return e && e.turn >= this.turn - 1;
    }, this);
    var pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    var real = pick && Math.random() < def.acc;
    var code = real ? pick.code : (['TSE.GLD', 'TPE.PRS', 'TSE.ORG', 'TSE.IRN', 'TPE.PLY', 'TSE.TUR'][Math.floor(Math.random() * 6)]);
    var dir = real ? (pick.fx && pick.fx.truth ? pick.fx.truth : (Math.random() < 0.5 ? 0.03 : -0.03))
      : (Math.random() < 0.5 ? 0.03 : -0.03);
    if (real) v.wire.hits++; else v.wire.miss++;
    v.wire.items.unshift({
      turn: this.turn, code: code, dir: dir > 0 ? 1 : -1,
      mag: Math.abs(dir) + 0.01, real: !!real,
      text: (real ? '监听片段' : '监听噪声') + '：' + code + (dir > 0 ? ' 有人在提前收货' : ' 有人在悄悄出货')
    });
    if (v.wire.items.length > 24) v.wire.items.pop();
  };

  /* ═══════════ 4. 组合风险 ═══════════ */

  P.v16Risk = function () {
    var v = this.v16init();
    var eq = this.equity();
    var used = this.usedMargin ? this.usedMargin() : 0;
    var free = eq - used;

    // 敞口：按资产类别汇总名义
    var exp = { fut: 0, stk: 0, opt: 0, idx: 0, etf: 0, bin: 0 };
    (this.positions || []).forEach(function (p) {
      var code = p.code || p.inst || '';
      var isStk = code.indexOf('STK.') === 0;
      var cm = this.cm[code];
      var px = 0;
      if (isStk && this.stockQuote) { try { px = this.stockQuote(code).price; } catch (e) { px = 0; } }
      else if (cm) px = cm.spot;
      var unit = isStk ? 100 : 10;
      var notional = px * (p.lots || 0) * unit;
      exp[isStk ? 'stk' : 'fut'] += Math.abs(notional);
    }, this);

    if (this.v15) {
      (this.v15.opt || []).forEach(function (o) {
        exp.opt += Math.abs((o.entry || 0) * (o.mult || 10) * (o.lots || 0));
      });
      (this.v15.idx || []).forEach(function (p) {
        exp.idx += Math.abs((p.entry || 0) * 50 * (p.lots || 0));
      });
      (this.v15.etf || {}).shares && (exp.etf += Math.abs(this.v15.etf.shares * 1000));
    }
    (v.bids || []).forEach(function (b) { if (!b.done) exp.bin += b.entry * b.qty; });

    var gross = exp.fut + exp.stk + exp.opt + exp.idx + exp.etf + exp.bin;
    var lev = eq > 0 ? gross / eq : 0;

    // β：以泰拉指数为基准，用组合净值历史做粗略回归
    var beta = 1;
    try {
      var idx = this.indexHist || (this.hist || []);
      var rh = (this.hist || []).slice(-24).map(function (h) { return h.equity || h.eq || 0; });
      if (rh.length > 4) {
        var r1 = [], r2 = [];
        for (var i = 1; i < rh.length; i++) { r1.push(rh[i] / (rh[i - 1] || 1) - 1); }
        for (var j = 0; j < r1.length; j++) r2.push(r1[j]);
        var mean = r2.reduce(function (a, b) { return a + b; }, 0) / (r2.length || 1);
        var va = r2.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (r2.length || 1);
        var sd = Math.sqrt(va);
        beta = sd > 0 ? clamp(0.6 + sd * 40, 0.2, 2.4) : 1;
      }
    } catch (e) { beta = 1; }

    // VaR95：1.65σ × 总敞口（σ 用品种波动粗估 1.4%）
    var var95 = 1.65 * 0.014 * Math.sqrt(Math.max(1, gross / 50000)) * gross * 0.35;
    // 回撤：净值历史峰值回撤
    var peak = 0, dd = 0;
    (this.hist || []).forEach(function (h) {
      if (h.turn < 0) return;
      var e = h.equity || h.eq || 0;
      if (e > peak) peak = e;
      if (peak > 0) dd = Math.min(dd, e / peak - 1);
    });

    var o = {
      turn: this.turn, equity: eq, used: used, free: free,
      gross: gross, lev: lev, beta: beta, var95: var95, dd: dd,
      exp: exp, rate: this.v16FundRate(),
      daily: used * (this.v16FundRate() / 100) / 360
    };
    v.risk = o;
    return o;
  };

  /* ═══════════ 5. 每日结转 ═══════════ */

  P.v16Daily = function () {
    var v = this.v16init();
    v.turn = this.turn;
    var r = this.v16Risk();

    // ① 持仓过夜资金成本
    var cost = 0;
    if (this.usedMargin) cost = this.usedMargin() * (this.v16FundRate() / 100) / 360;
    var binHold = 0;
    v.bids.forEach(function (b) { if (!b.done) binHold += b.entry * b.qty; });
    cost += binHold * 0.0002;
    if (cost > 0.5) {
      this.cash -= cost;
      this.fees = this.fees || {};
      this.fees.funding = (this.fees.funding || 0) + cost;
      v.carry.paid += cost;
      v.carry.today = cost;
      v.carry.rate = this.v16FundRate();
      if (this.log) this.pushLog('资金成本 ' + money(cost) + '（保证金 ' + money(this.usedMargin()) + ' @ ' + this.v16FundRate().toFixed(2) + '%）', 'money');
    } else {
      v.carry.today = 0;
    }

    // ② 结算 + 刷新合约
    this.v16BinSettle();
    this.v16BinMarket();

    // ③ 加密频道
    this.v16WireTick();
    this.v16Risk();
    return { carry: cost };
  };

  /* ═══════════ 6. 包装：advance / serialize ═══════════ */

  var _adv = P.advance;
  P.advance = function () {
    var lock = this.v14 && this.v14.busy;
    var r = _adv.apply(this, arguments);
    if (lock) return r;
    try { this.v16init(); this.v16Daily(); } catch (e) { console.warn('[v16 daily]', e); }
    return r;
  };

  var _ser = P.serialize, _from = BE.fromJSON;
  if (_ser) {
    P.serialize = function () {
      var raw = _ser.apply(this, arguments);
      var o = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
      o.v16 = this.v16 || null;
      o.corp = this.corp || null;
      return JSON.stringify(o);
    };
  }
  if (_from) {
    BE.fromJSON = function (arg) {
      var e = _from.apply(this, arguments);
      try {
        var o = typeof arg === 'string' ? JSON.parse(arg) : (arg || {});
        if (e && o.v16) { e.v16 = o.v16; e._v16 = 1; if (!e.v16.bids) e.v16.bids = []; if (!e.v16.mkt) e.v16.mkt = []; }
        if (e && o.corp) e.corp = o.corp;
      } catch (x) { /* ignore */ }
      return e;
    };
  }

  /* ═══════════ 7. UI ═══════════ */

  if (typeof document === 'undefined') return;

  var cur = null, bound = false;
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* v19.19：事件盘不再自带板块栏 —— 由 ui.js 的 .mktabs 统一管（state.mkt='bin'），
   * 这里只产出内容，避免以前 innerHTML 把 ui 的 tab 栏顶掉、导致其它板块点不动。 */
  function binBody(E) {
    var v = E.v16init();
    E.v16BinMarket();
    var mkt = v.mkt.slice().sort(function (a, b) { return b.p - a.p; });
    var rows = mkt.map(function (m) {
      var yes = m.p, no = 1 - m.p;
      return '<tr>'
        + '<td><span class="mono dim">' + esc(m.newsId) + '</span><div class="v16-tt">' + esc(m.title) + '</div></td>'
        + '<td class="mono">' + esc(m.src || '-') + '</td>'
        + '<td class="mono up">' + pct(yes, 1) + '</td>'
        + '<td><button class="v15-b buy" data-v16="by" data-id="' + m.id + '">会发生 ¥' + Math.round(yes * BIN_SIZE) + '</button>'
        + '<button class="v15-b" data-v16="bn" data-id="' + m.id + '">不会 ¥' + Math.round(no * BIN_SIZE) + '</button></td>'
        + '<td class="mono dim">D' + String(m.expiry).padStart(2, '0') + '</td>'
        + '</tr>';
    }).join('') || '<tr><td colspan="5" class="dim">暂时没有可下注的新闻（等一轮，或去情报流核实几条）</td></tr>';

    var mine = (v.bids || []).filter(function (b) { return !b.done; }).map(function (b) {
      var q = E.v16BinQuote(b.cid);
      var mark = q ? (b.dir > 0 ? q.p : 1 - q.p) * BIN_SIZE : b.entry;
      var pnl = (mark - b.entry) * b.qty;
      return '<tr><td class="mono">' + b.id + '</td>'
        + '<td>' + esc((b.title || '').slice(0, 18)) + '</td>'
        + '<td>' + (b.dir > 0 ? '<span class="up">会发生</span>' : '<span class="down">不会发生</span>') + '</td>'
        + '<td class="mono">' + b.qty + ' 张</td>'
        + '<td class="mono">' + r2(b.entry) + '</td>'
        + '<td class="mono ' + (pnl >= 0 ? 'up' : 'down') + '">' + money(pnl) + '</td>'
        + '<td><button class="v15-b" data-v16="bc" data-id="' + b.id + '">平仓</button></td></tr>';
    }).join('') || '<tr><td colspan="7" class="dim">没有事件期权头寸</td></tr>';

    var done = (v.bids || []).filter(function (b) { return b.done; }).slice(-5).reverse().map(function (b) {
      return '<span class="v16-tag">' + b.id + ' · ' + (b.result || '已平') + ' · <b class="' + (b.pnl >= 0 ? 'up' : 'down') + '">' + money(b.pnl) + '</b></span>';
    }).join('') || '<span class="dim">还没有结算记录</span>';

    return '<div class="card"><div class="cardhead">事件盘 · 赌「那件事到底发不发生」<span class="dim">每张结算 ¥' + BIN_SIZE + '</span></div>'
      + '<div class="v15-tip">赔率就是市场当前认为的概率。买「会发生」＝ 现在付 p×100，证实收 100、证伪归零；买「不会发生」反过来。到期仍没结果按买入价退回。</div>'
      + '<table class="v15-tbl"><thead><tr><th>新闻</th><th>信源</th><th>会发生的概率</th><th>下单</th><th>到期</th></tr></thead><tbody>' + rows + '</tbody></table>'
      + '<div class="sechead">我的事件期权</div>'
      + '<table class="v15-tbl"><thead><tr><th>编号</th><th>标的新闻</th><th>方向</th><th>数量</th><th>成本/张</th><th>浮动</th><th></th></tr></thead><tbody>' + mine + '</tbody></table>'
      + '<div class="sechead">最近结算</div><div class="v16-tags">' + done + '</div>'
      + '</div>';
  }

  /* 风控页追加卡片 */
  function riskCard(E) {
    var r;
    try { r = E.v16Risk(); } catch (e) { return ''; }
    var bar = Math.min(100, r.lev * 50);
    return '<div class="card" id="v16-risk"><div class="cardhead">组合风险 <span class="dim">β ' + r.beta.toFixed(2) + ' · 杠杆 ' + r.lev.toFixed(2) + '×</span></div>'
      + '<div class="kv"><span>总敞口</span><b>' + money(r.gross) + '</b></div>'
      + '<div class="kv"><span>保证金占用</span><b>' + money(r.used) + '</b></div>'
      + '<div class="kv"><span>可用资金</span><b>' + money(r.free) + '</b></div>'
      + '<div class="kv"><span>VaR(95%, 日)</span><b class="down">' + money(r.var95) + '</b></div>'
      + '<div class="kv"><span>最大回撤</span><b class="' + (r.dd < -0.05 ? 'down' : '') + '">' + pct(r.dd, 1) + '</b></div>'
      + '<div class="kv"><span>过夜成本</span><b>' + money(r.daily) + ' / 日</b></div>'
      + '<div class="v16-lev"><i style="width:' + bar + '%"></i></div>'
      + '<div class="v16-exp">'
      + '<span>期货 ' + money(r.exp.fut) + '</span><span>股票 ' + money(r.exp.stk) + '</span>'
      + '<span>期权 ' + money(r.exp.opt) + '</span><span>指数 ' + money(r.exp.idx) + '</span>'
      + '<span>ETF ' + money(r.exp.etf) + '</span><span>事件 ' + money(r.exp.bin) + '</span>'
      + '</div>'
      + '<div class="v15-tip">β 由净值波动粗估；VaR 为参数法（1.65σ），只用来判断「哪里最脆弱」，不是精算。</div>'
      + '</div>';
  }

  /* 渠道页追加加密频道 */
  function wireCard(E) {
    var v = E.v16init();
    var on = v.wire.on && E.turn <= v.wire.until;
    var items = v.wire.items.slice(0, 5).map(function (it) {
      return '<div class="v16-wire"><span class="mono dim">D' + String(it.turn).padStart(2, '0') + '</span>'
        + '<span class="' + (it.dir > 0 ? 'up' : 'down') + '">' + esc(it.code) + '</span>'
        + '<span>' + esc(it.text) + '</span></div>';
    }).join('') || '<div class="dim" style="font-size:11px">还没有监听到东西</div>';

    var btns = WIRE_LEVELS.map(function (l) {
      return '<button data-v16="wire" data-lv="' + l.id + '">' + l.name + ' · ' + money(l.cost) + '</button>';
    }).join('');

    return '<div class="card" id="v16-wire"><div class="cardhead">加密频道 <span class="dim">' + (on ? '运行中 · 到 D' + v.wire.until : '未开通') + '</span></div>'
      + '<div class="v15-tip">花钱买时间：在你看到新闻之前就知道有人在动。越准越贵，监察值涨得越快；听错了也可能把你带进沟里。</div>'
      + '<div class="v16-btns">' + btns + (on ? '<button data-v16="wireoff" class="ghost">停用</button>' : '') + '</div>'
      + (on ? '<div class="kv"><span>命中 / 失手</span><b>' + v.wire.hits + ' / ' + v.wire.miss + '</b></div>' : '')
      + '<div class="sechead">最近监听到的</div><div class="v16-wirelist">' + items + '</div>'
      + '</div>';
  }

  function injectCards() {
    var E = root.__baker; if (!E) return;
    var rp = $('#pane-risk');
    if (rp && !rp.querySelector('#v16-risk') && rp.children.length) {
      rp.insertAdjacentHTML('afterbegin', riskCard(E));
    }
    var cp = $('#pane-chan');
    if (cp && !cp.querySelector('#v16-wire') && cp.children.length) {
      cp.insertAdjacentHTML('afterbegin', wireCard(E));
    }
  }

  /* v19.19：事件盘内容交给 ui.js 的 market 板块渲染；这里只挂动作与风控/渠道卡 */
  root.__bakerBinView = function (E) {
    try { return binBody(E || root.__baker); } catch (e) { return '<div class="card">事件盘暂不可用：' + esc(String(e && e.message || e)) + '</div>'; }
  };

  function bind() {
    if (bound) return;
    bound = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var b = t.closest('[data-v16]');
      if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      var E = root.__baker, act = b.dataset.v16, r;
      try {
        if (act === 'by') r = E.v16BinTrade(b.dataset.id, 1, 5);
        else if (act === 'bn') r = E.v16BinTrade(b.dataset.id, -1, 5);
        else if (act === 'bc') r = E.v16BinClose(b.dataset.id);
        else if (act === 'wire') r = E.v16WireOpen(b.dataset.lv);
        else if (act === 'wireoff') r = E.v16WireClose();
      } catch (e) { r = { ok: false, msg: String(e && e.message || e) }; }
      if (r && r.msg && root.BAKER_TOAST) root.BAKER_TOAST(r.msg, r.ok ? '' : 'bad');
      try { root.__bakerRender && root.__bakerRender(); } catch (e2) { }
      setTimeout(injectCards, 0);
      setTimeout(injectCards, 140);
    }, true);
  }

  function boot() {
    var E = root.__baker;
    if (!E) { setTimeout(boot, 120); return; }
    if (!root.__v16Rendered && root.__bakerRender) {
      var raw = root.__bakerRender;
      root.__bakerRender = function () {
        var r = raw.apply(this, arguments);
        try { injectCards(); } catch (e) { }
        return r;
      };
      root.__v16Rendered = 1;
    }
    try { E.v16init(); E.v16BinMarket(); } catch (e) { console.warn('[v16 init]', e); }
    bind();
    injectCards();
  }
  if (document.readyState !== 'loading') setTimeout(boot, 70);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 70); });
})();
