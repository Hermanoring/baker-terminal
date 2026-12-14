/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v18.4 运营补全 · 引擎层
   在 v18.3 运营板块上补：
     · 合同板：每回合 3 份报价，签约复用 engine11 长协交付/违约机制
     · 品牌：履约升、违约降、营销买，影响报价溢价与渠道准入
     · 8 城 24 线：城市运费/风险/需求系数，路线已并入 data18b
     · 渠道：直销/批发/出口/零售，改报价量、单价与运费
     · 区域风险：按城市风险额外事故成本
   不改 v18.3 的 8 步口径，只在日结后做「市场层」归因。
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var E = root.BakerEngine;
  if (!E) return;
  var P = E.prototype;
  if (P.ops184init) return;

  var C = root.BAKER_DATA18C || {};
  var CITIES = C.CITIES || [];
  var CHANNELS = C.CHANNELS || [];
  var CONTRACT = C.CONTRACT || { maxOffers: 3, expireTurns: 3, qtyBase: 24, premiumBase: 0.02, premiumBrand: 0.05, premiumRand: 0.02, turnsMin: 4, turnsMax: 10, brandStart: 50, marketCost: 20000, marketGain: 6 };

  var TYPE_PROD = {
    mine: 'TPE.ING', refine: 'TPE.PRS', plant: 'TSE.DEV', power: null,
    rnd: null, logistics: null, datacenter: 'COIN.SRC', chem: 'TPE.PLY', machine: 'TPE.IRN'
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round2(v) { return Math.round(v * 100) / 100; }
  function cityOf(id) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].id === id) return CITIES[i];
    return CITIES[0] || { id: 'lm', name: '龙门', demandMul: 1, feeAdd: 0, riskAdd: 0, daysAdd: 0 };
  }
  function chOf(id) {
    for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].id === id) return CHANNELS[i];
    return CHANNELS[0] || { id: 'direct', name: '直销', pxMul: 1, demandMul: 1, feeMul: 1, brandReq: 0 };
  }

  /* ── 初始化 ──────────────────────────────────────────────── */
  P.ops184init = function () {
    if (this.ops18init) this.ops18init();
    if (!this.ops) this.ops = { sites: [], inv: {}, sold: {}, contracts: [], staff: 0, morale: 72 };
    var F = this.ops184;
    if (!F || typeof F !== 'object') {
      F = this.ops184 = {
        inited: 1, brand: CONTRACT.brandStart, marketing: 0, board: [],
        miss: 0, delivered: 0, signed: 0, log: [], lastGen: -1, seq: 0,
        channel: {}, city: {}, terms: {}
      };
    }
    F.board = F.board || [];
    F.log = F.log || [];
    F.channel = F.channel || {};
    F.city = F.city || {};
    F.terms = F.terms || {};
    F.brand = typeof F.brand === 'number' ? F.brand : CONTRACT.brandStart;
    (this.ops.sites || []).forEach(function (s) {
      if (!F.city[s.id]) F.city[s.id] = 'lm';
      if (!F.channel[s.id]) F.channel[s.id] = 'direct';
    });
    return F;
  };

  P.ops184stats = function () {
    var F = this.ops184init();
    return {
      brand: Math.round(F.brand), marketing: F.marketing || 0,
      delivered: F.delivered || 0, miss: F.miss || 0, signed: F.signed || 0,
      board: this.ops184Offers().length, log: (F.log || []).slice(-12).reverse()
    };
  };

  /* ── 城市 / 渠道设置 ─────────────────────────────────────── */
  P.ops184City = function (siteId, cityId) {
    var F = this.ops184init();
    if (!this.ops18line) return { ok: false, msg: '没有这条产线' };
    var hit = this.ops18line(siteId);
    if (!hit) return { ok: false, msg: '没有这条产线' };
    var c = cityOf(cityId);
    F.city[siteId] = c.id;
    return { ok: true, city: c };
  };

  P.ops184Channel = function (siteId, chId) {
    var F = this.ops184init();
    var hit = this.ops18line ? this.ops18line(siteId) : null;
    if (!hit) return { ok: false, msg: '没有这条产线' };
    var ch = chOf(chId);
    if ((F.brand || 0) < (ch.brandReq || 0)) return { ok: false, msg: '品牌不足 ' + ch.brandReq + '，开不了' + ch.name };
    F.channel[siteId] = ch.id;
    return { ok: true, channel: ch };
  };

  /* ── 营销 ────────────────────────────────────────────────── */
  P.ops184Market = function () {
    var F = this.ops184init();
    if (this.cash < CONTRACT.marketCost) return { ok: false, msg: '现金不足 ' + CONTRACT.marketCost };
    this.cash -= CONTRACT.marketCost;
    F.marketing = (F.marketing || 0) + CONTRACT.marketCost;
    F.brand = clamp((F.brand || 50) + CONTRACT.marketGain, CONTRACT.brandMin, CONTRACT.brandMax);
    if (this.ops18row) this.ops18row('*', '品牌营销', 0, CONTRACT.marketCost, 'market');
    this.pushLog('品牌营销：品牌 +' + CONTRACT.marketGain + '（当前 ' + Math.round(F.brand) + '）');
    return { ok: true, brand: Math.round(F.brand) };
  };

  /* ── 合同板 ──────────────────────────────────────────────── */
  P.ops184Offers = function () {
    var F = this.ops184init();
    var t = this.turn || 0;
    F.board = (F.board || []).filter(function (o) { return !o.sig && (o.exp || 0) >= t; });
    return F.board;
  };

  P.ops184GenBoard = function (force) {
    var F = this.ops184init();
    var t = this.turn || 0;
    if (!force && F.lastGen === t) return this.ops184Offers();
    if (!force && F.lastGen >= t) return this.ops184Offers();
    F.lastGen = t;
    var self = this;
    var codes = [];
    (this.ops.sites || []).forEach(function (s) {
      var code = TYPE_PROD[s.type];
      if (code && codes.indexOf(code) < 0) codes.push(code);
    });
    if (!codes.length) codes = ['TPE.ING'];
    var n = Math.min(CONTRACT.maxOffers, Math.max(1, codes.length));
    for (var i = 0; i < n; i++) {
      var code = codes[i % codes.length];
      var site = null;
      (this.ops.sites || []).forEach(function (s) { if (!site && TYPE_PROD[s.type] === code) site = s; });
      var sid = site ? site.id : null;
      var ch = chOf((F.channel && F.channel[sid]) || 'direct');
      var city = cityOf((F.city && F.city[sid]) || 'lm');
      var cm = this.cm && this.cm[code];
      if (!cm) continue;
      var spot = cm.spot || 100;
      var prem = CONTRACT.premiumBase + (F.brand || 50) / 100 * CONTRACT.premiumBrand + this.rand() * CONTRACT.premiumRand;
      var px = round2(spot * (1 + prem) * ch.pxMul);
      var qty = Math.max(5, Math.round(CONTRACT.qtyBase * ch.demandMul * city.demandMul * (0.75 + this.rand() * 0.5) + (F.brand || 50) * 0.15));
      qty = Math.min(220, qty);
      var turns = CONTRACT.turnsMin + Math.floor(this.rand() * (CONTRACT.turnsMax - CONTRACT.turnsMin + 1));
      F.board.push({
        id: 'OFR-' + String(++F.seq), tt: t, exp: t + CONTRACT.expireTurns,
        code: code, name: cm.name || code, qty: qty, px: px, turns: turns,
        ch: ch.id, city: city.id, site: sid, prem: round2(prem * 100), sig: 0
      });
    }
    return this.ops184Offers();
  };

  P.ops184Sign = function (offerId) {
    var F = this.ops184init();
    var off = null;
    (F.board || []).forEach(function (o) { if (o.id === offerId && !o.sig) off = o; });
    if (!off) return { ok: false, msg: '报价已失效' };
    if ((this.turn || 0) > (off.exp || 0)) return { ok: false, msg: '报价已过期' };
    if (!this.ops11Contract) return { ok: false, msg: '长协模块未就绪' };
    // 运营补全允许「先签单、后补注册」：没有公司时自动注册一家（走 v16 的注册费）
    if (!this.corp && this.corpCreate) {
      var cr = this.corpCreate('塔卫二实业', 'mine');
      if (!cr.ok) return cr;
    }
    var r = this.ops11Contract(off.code, off.qty, off.turns);
    if (!r.ok) return r;
    var list = this.ops.contracts || [];
    var ct = list.length ? list[list.length - 1] : null;
    if (ct) {
      ct.px = off.px;
      ct.v184 = { ch: off.ch, city: off.city, prem: off.prem };
      F.terms[ct.id] = { qty: off.qty, turns: off.turns, judgeTurn: (this.turn || 0) - 1, born: this.turn || 0 };
    }
    off.sig = 1;
    F.signed = (F.signed || 0) + 1;
    F.log.push({ tt: this.turn || 0, kind: 'sign', text: '签约 ' + off.id + '：' + off.name + ' ' + off.qty + '/回合 × ' + off.turns + ' 回合 @ ' + off.px });
    this.pushLog('签约 ' + off.id + '：' + off.name + ' ' + off.qty + '/回合，价 ' + off.px.toFixed(2));
    return { ok: true, contract: ct, offer: off };
  };

  P.ops184Decline = function (offerId) {
    var F = this.ops184init();
    F.board = (F.board || []).filter(function (o) { return o.id !== offerId; });
    return { ok: true };
  };

  P.ops184Cancel = function (id) {
    if (!this.ops11CancelContract) return { ok: false, msg: '长协模块未就绪' };
    var r = this.ops11CancelContract(id);
    var F = this.ops184init();
    if (r.ok) {
      F.log.push({ tt: this.turn || 0, kind: 'cancel', text: '解约 ' + id });
      if (F.terms) delete F.terms[id];
    }
    return r;
  };

  /* ── 日结后：履约 / 品牌 / 区域风险 ─────────────────────── */
  P.ops184after = function (rep) {
    var F = this.ops184init();
    var lines = (rep && rep.lines) || [];
    var turn = this.turn || 0;
    /* 解析本回合长协交付（按合同 id 汇总单位数） */
    var delMap = {}, units = 0, penMiss = 0;
    lines.forEach(function (l) {
      if (typeof l !== 'string' || l.indexOf('长协') < 0) return;
      if (l.indexOf('违约') >= 0) { penMiss++; return; }
      var m = /长协\s+(\S+)\s+交付\s+([\d.]+)/.exec(l);
      if (m) {
        var q = parseFloat(m[2]) || 0;
        delMap[m[1]] = (delMap[m[1]] || 0) + q;
        units += q;
      }
    });
    /* 合同板签的合同：上一回合就存在的，本回合交付不足 50% 记一次违约 */
    var del = 0, miss = penMiss;
    Object.keys(F.terms || {}).forEach(function (id) {
      var tm = F.terms[id];
      if (!tm || tm.judgeTurn >= turn) return;      // 本回合刚签，下一回合才判
      var d = delMap[id] || 0;
      tm.judgeTurn = turn;
      if (d <= 0.01 || d < (tm.qty || 0) * 0.5) miss++;
      else del++;
      var alive = (this.ops.contracts || []).some(function (ct) { return ct.id === id; });
      if (!alive && turn - (tm.born || 0) > 12) delete F.terms[id];
    }, this);
    F.delivered = (F.delivered || 0) + Math.round(units);
    F.miss = (F.miss || 0) + miss;
    var delta = del * 0.8 - miss * 3 + Math.min(units, 40) * 0.02;
    // 缓慢回归 50，避免品牌单调爬满
    delta += (50 - (F.brand || 50)) * 0.01;
    F.brand = clamp((F.brand || 50) + delta, CONTRACT.brandMin, CONTRACT.brandMax);

    // 区域风险：按城市风险额外事故成本（每回合最多 2 起）
    var self = this, o = this.ops, events = 0, extra = 0;
    ((rep && rep.items) || []).forEach(function (it) {
      if (events >= 2) return;
      if (!(it.sold > 0) || !it.id || events >= 2) return;
      var c = cityOf((F.city && F.city[it.id]) || 'lm');
      if (self.rand() >= (c.riskAdd || 0)) return;
      var loss = (it.revenue || 0) * 0.02;
      if (loss <= 0) return;
      events++;
      extra += loss;
      o.morale = clamp((o.morale || 72) - 1, 20, 100);
      self.ops18row(it.id, '区域事故·' + c.name, 0, loss, 'risk');
      self.pushLog('区域事故：' + c.name + ' 线 ' + (it.name || '') + ' 赔付 ' + Math.round(loss));
    });
    if (extra > 0) {
      this.cash -= extra;
      o.cost = (o.cost || 0) + extra;
      rep.cost = (rep.cost || 0) + extra;
      o.profit = (o.profit || 0) - extra;
    }
    F.log.push({
      tt: this.turn || 0, kind: 'day',
      text: '履约 ' + del + ' · 违约 ' + miss + ' · 品牌 ' + Math.round(F.brand) + (events ? (' · 区域事故 ' + events + ' 起 −' + Math.round(extra)) : '')
    });
    if (F.log.length > 80) F.log.splice(0, F.log.length - 80);
    F.lastGen = this.turn || 0;
    this.ops184GenBoard(true);
    return { del: del, miss: miss, brand: Math.round(F.brand), events: events, extra: round2(extra) };
  };

  /* ── 挂钩：在 v18.3 日结之后跑市场层 ─────────────────────── */
  var baseOpsAdvance184 = P.opsAdvance;
  if (typeof baseOpsAdvance184 === 'function') {
    P.opsAdvance = function () {
      var r = baseOpsAdvance184.apply(this, arguments);
      try { this.ops184after(r); } catch (e) { if (root.console) console.warn('ops184after', e && e.message); }
      return r;
    };
  }

  /* ── 存档 ────────────────────────────────────────────────── */
  var baseSer184 = P.serialize;
  P.serialize = function () {
    var s = baseSer184.call(this);
    try {
      var o = JSON.parse(s);
      o.__v = Math.max(o.__v || 0, 184);
      if (this.ops184) o.ops184 = this.ops184;
      return JSON.stringify(o);
    } catch (e) { return s; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
