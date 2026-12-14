/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL v12 · 内核扩展
   ① 媒体立场漂移（信任 / 口径 / 连中连错 / 拉黑）
   ② L1 文案生成（同事件不同措辞）
   ③ 事件跨资产传导（商品 → 股票 / 外汇 / 代币）
   ④ 季度报表
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  if (!root.BakerEngine) return;
  var P = root.BakerEngine.prototype;
  var D = root.BAKER_DATA, D9 = root.BAKER_DATA9, D11 = root.BAKER_DATA11, D12 = root.BAKER_DATA12;
  var C = D12.C12, L1 = D12.L1;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pick(arr, r) { return arr[Math.floor(r * arr.length) % arr.length]; }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function re(n) { return Math.round(n); }

  /* ══════════ 0. 初始化 ══════════ */
  P.v12init = function () {
    if (this._v12) return;
    this._v12 = 1;
    var self = this;
    this.media = {};
    Object.keys(D12.MEDIA).forEach(function (k) {
      var m = D12.MEDIA[k];
      self.media[k] = {
        code: k, name: m.name, line: m.line, trust: m.trust, bias: m.bias,
        rigor: m.rigor, temp: m.temp, hits: 0, misses: 0, streak: 0,
        black: false, hist: [], lastCls: null
      };
    });
    this.qrep = {};
    this.crossLog = [];
    this.reportSeq = 0;
  };

  P.mediaOf = function (k) {
    this.v12init();
    return this.media[k] || (this.media[k] = {
      code: k, name: (D.SOURCES[k] && D.SOURCES[k].name) || k, line: 'observer',
      trust: 50, bias: 0, rigor: 0.5, temp: 0.5, hits: 0, misses: 0, streak: 0,
      black: false, hist: [], lastCls: null
    });
  };

  /* 给 UI：全部信源的当前立场 */
  P.mediaSnapshot = function () {
    this.v12init();
    var self = this;
    return Object.keys(this.media).map(function (k) {
      var m = self.media[k], tot = m.hits + m.misses;
      return {
        code: k, name: m.name, line: m.line, lineLabel: D12.LINE_LABEL[m.line] || m.line,
        trust: Math.round(m.trust), bias: +m.bias.toFixed(2), black: !!m.black,
        hits: m.hits, misses: m.misses, streak: m.streak,
        /* 贝叶斯平滑：少样本时向 0.45 收缩，避免「1 中 0 失 = 100%」 */
        acc: +(((m.hits + 1.35) / (tot + 3)).toFixed(2)),
        accRaw: tot ? +(m.hits / tot).toFixed(2) : null,
        temp: +m.temp.toFixed(2),
        hist: m.hist.slice(-12)
      };
    }).sort(function (a, b) { return b.trust - a.trust; });
  };

  /* ══════════ 1. 准确性抽样（按漂移后的立场） ══════════ */
  P.classify12 = function (srcKey) {
    var m = this.mediaOf(srcKey);
    var t = clamp(m.trust / 100, 0.05, 0.96);
    var acc = clamp(0.16 + t * 0.56 + m.rigor * 0.10 - m.temp * 0.06, 0.06, 0.88);
    var fake = clamp(0.04 + (1 - t) * 0.24 + m.temp * 0.13 - m.rigor * 0.08, 0.01, 0.44);
    var reverse = clamp(0.03 + (1 - t) * 0.11, 0.01, 0.24);
    var partial = clamp(1 - acc - fake - reverse, 0.04, 0.5);
    var r = this.rand();
    if (r < acc) return 'acc';
    if (r < acc + partial) return 'partial';
    if (r < acc + partial + reverse) return 'reverse';
    return 'fake';
  };

  /* ══════════ 2. 立场漂移 ══════════ */
  P.driftMedia = function (srcKey, cls, truthy, n) {
    this.v12init();
    var m = this.media[srcKey];
    if (!m) return null;
    var ok = (cls === 'acc' || cls === 'partial') && truthy;
    if (ok) {
      m.hits++;
      m.streak = m.streak >= 0 ? m.streak + 1 : 1;
      m.trust += C.HIT_GAIN * (1 + Math.min(3, m.streak) * 0.25);
    } else {
      m.misses++;
      m.streak = m.streak <= 0 ? m.streak - 1 : -1;
      m.trust -= C.MISS_LOSS * (1 + Math.min(3, -m.streak) * 0.25);
    }
    /* 口径漂移：长期只报一个方向，立场就偏了 */
    var tilt = (cls === 'partial' ? 1.6 : 1) * (cls === 'fake' ? 0.5 : 1);
    m.bias = clamp(m.bias * C.BIAS_DECAY + (n.dir || 0) * C.BIAS_GAIN * tilt, -0.9, 0.9);
    /* 热度：编造过的媒体更急于抢新闻 */
    m.temp = clamp(m.temp * 0.92 + (cls === 'fake' ? 0.11 : (cls === 'partial' ? 0.04 : 0.01)), 0.08, 1);
    m.trust = clamp(m.trust, C.TRUST_MIN, C.TRUST_MAX);
    m.lastCls = cls;
    m.hist.push({ turn: this.turn, trust: Math.round(m.trust), bias: +m.bias.toFixed(2), cls: cls });
    if (m.hist.length > 24) m.hist.shift();

    /* 被拉黑却报道了真事：选择性失明的代价 */
    if (m.black && ok) this.sus.media = (this.sus.media || 0) + C.BLIND_SUS;
    return {
      trust: Math.round(m.trust), bias: +m.bias.toFixed(2), ok: ok,
      streak: m.streak, line: m.line
    };
  };

  P.blacklistSource = function (k, on) {
    this.v12init();
    var m = this.media[k];
    if (!m) return { ok: false, msg: '无此信源' };
    var want = (on === undefined) ? !m.black : !!on;
    if (want === m.black) return { ok: true, msg: want ? '已在屏蔽名单' : '未屏蔽' };
    if (want) {
      var cnt = Object.keys(this.media).filter(function (x) { return this.media[x].black; }, this).length;
      if (cnt >= C.BLACKLIST_MAX) return { ok: false, msg: '屏蔽名单已满（上限 ' + C.BLACKLIST_MAX + ' 家）' };
    }
    m.black = want;
    this.pushLog((want ? '已屏蔽：' : '已恢复：') + m.name);
    return { ok: true, msg: (want ? '已屏蔽：' : '已恢复：') + m.name };
  };

  P.isBlacklisted = function (k) {
    this.v12init();
    return !!(this.media[k] && this.media[k].black);
  };

  /* 监察总值追加「选择性失明」项 */
  (function () {
    var base = P.susTotal;
    P.susTotal = function () {
      var t = base.call(this);
      return re(t + ((this.sus && this.sus.media) || 0));
    };
  })();

  /* ══════════ 3. L1 文案生成 ══════════ */
  P.composeL1 = function (n) {
    var self = this;
    var persp = (D11.PERSPECTIVES || []).filter(function (p) { return p.k === n.persp; })[0] ||
      { k: 'industry', name: '产业视角' };
    var k = persp.k;
    var open = pick(L1.open[k] || L1.open.industry, this.rand());
    var hedge = pick(L1.hedge[n.cls] || L1.hedge.acc, this.rand());
    var close = pick(L1.close[k] || L1.close.industry, this.rand());
    var nounA = pick(L1.noun[n.kindKey] || ['供给端变化'], this.rand());
    var nounB = pick(L1.noun[n.kindKey] || ['供给端变化'], this.rand());
    var verb = pick(n.dir > 0 ? L1.verb.up : L1.verb.down, this.rand());
    var strong = this.rand() < (n.cls === 'partial' ? 0.78 : 0.42);
    var adj = pick(strong ? L1.adj.strong : L1.adj.soft, this.rand());
    var vague = pick(L1.adj.vague, this.rand());
    var nm = n.codeName;
    var pct = (n.mag * 100).toFixed(1);
    var head, body;

    var pat = Math.floor(this.rand() * 5);
    if (n.cls === 'fake') {
      head = '【' + persp.name + '】' + nm + '传出' + nounA + '，市场一片哗然';
      body = open + '有人在传' + nm + '出了' + nounB + '，' + vague + '。' + hedge + close;
    } else if (pat === 0) {
      head = '【' + persp.name + '】' + nounA + '，' + nm + '预期' + verb;
      body = open + nounA + '之后，' + nm + '的' + (strong ? '远月' : '近月') + '预期被' + verb + '，' + adj + '。' + hedge + '，市场估计幅度在 ' + pct + '% 附近。' + close;
    } else if (pat === 1) {
      head = '【' + persp.name + '】' + nm + '：' + nounA + '，' + (n.dir > 0 ? '供给偏紧' : '需求转弱');
      body = open + nm + '这一端出现了' + nounA + '，' + adj + '。' + hedge + '，短期看 ' + (n.dir > 0 ? '上方仍有空间' : '下方压力更大') + '。' + close;
    } else if (pat === 2) {
      head = '【' + persp.name + '】传' + nounA + '，' + nm + verb + '约 ' + pct + '%';
      body = open + '多家渠道同时在说' + nounA + '这件事，' + nm + '因此' + verb + '了约 ' + pct + '%。' + hedge + '。' + close;
    } else if (pat === 3) {
      head = '【' + persp.name + '】' + nounA + '带动' + nm + (n.dir > 0 ? '走强' : '走弱');
      body = open + nounA + '是这轮变化的直接原因，' + nm + '随之' + (n.dir > 0 ? '走强' : '走弱') + '，' + adj + '。' + hedge + close;
    } else {
      head = '【' + persp.name + '】' + nm + (n.dir > 0 ? '偏强' : '偏弱') + '：' + nounA + '背后';
      body = open + '把' + nounA + '与' + nm + '的' + (n.dir > 0 ? '上行' : '下行') +
        '联系在一起的人不少，' + vague + '。' + hedge + close;
    }
    n.headline = head;
    n.body = body;
    n.voice12 = 1;
    return n;
  };

  /* ══════════ 4. 跨资产传导 ══════════ */
  P.coOf = function (code) {
    for (var i = 0; i < D.COMPANIES.length; i++) if (D.COMPANIES[i].code === code) return D.COMPANIES[i];
    return null;
  };

  P.applyCrossAssets = function (ev) {
    this.v12init();
    var self = this, code = ev.code, dir = ev.dir, mag = ev.mag, hits = [];
    /* 股票：公司 link 里点名了这个品种 */
    Object.keys(this.stk || {}).forEach(function (k) {
      var co = self.coOf(k);
      if (!co || !co.link || co.link.indexOf(code) < 0) return;
      var s = self.stk[k];
      s.sent = (s.sent || 0) + dir * mag * C.CROSS_STOCK * (0.6 + self.rand() * 0.8);
      s.epsBias = (s.epsBias || 0) + dir * mag * 0.35;
      hits.push('STK.' + k);
    });
    /* 外汇：出口篮子权重 */
    if (this.fx && this.fx.cur) {
      this.fx.cur.forEach(function (c) {
        var b = D12.FX_BASKET[c.code];
        if (!b) return;
        var w = b.w[code] || 0;
        if (!w) return;
        var d = dir * mag * w * b.k * C.CROSS_FX * 0.30;
        c.rate = c.rate * (1 + d);
        hits.push('FX.' + c.code);
      });
    }
    /* 代币 */
    (this.coins || []).forEach(function (c) {
      var b = D12.COIN_BASKET[c.code];
      if (!b) return;
      var w = b.w[code] || 0;
      if (!w) return;
      c.price = c.price * (1 + dir * mag * w * b.k * C.CROSS_COIN * 0.28);
      hits.push('COIN.' + c.code);
    });
    if (hits.length) {
      this.crossLog.unshift({ turn: this.turn, ev: ev.id, code: code, dir: dir, to: hits });
      if (this.crossLog.length > 40) this.crossLog.pop();
    }
    return hits;
  };

  /* stepHidden 之后补一刀：只对本回合新应用的事件做跨资产传导 */
  (function () {
    var base = P.stepHidden;
    P.stepHidden = function () {
      var r = base.call(this);
      var self = this;
      (this.hid && this.hid.evs || []).forEach(function (ev) {
        if (ev.xApplied) return;
        if (ev.turn !== self.turn) return;
        ev.xApplied = 1;
        self.applyCrossAssets(ev);
      });
      return r;
    };
  })();

  /* ══════════ 5. 季度报表 ══════════ */
  P.quarterOf = function (t) { return Math.floor((t - 1) / C.QUARTER) + 1; };

  P.makeReport = function (code, qn) {
    var s = this.stk[code];
    var co = this.coOf(code);
    if (!s || !co) return null;
    var arr = this.qrep[code] || (this.qrep[code] = []);
    var prev = arr[arr.length - 1] || null;
    var sec = co.sector;
    var cyc = D12.SECTOR_CYCLE[sec] || 0.7;
    var margin = D12.SECTOR_MARGIN[sec] || 0.13;
    var idx = (this.sectors && this.sectors[sec]) ? this.sectors[sec].idx : 100;

    var eps = s.eps * (0.88 + (idx / 100 - 1) * cyc + (this.rand() - 0.5) * 0.14);
    eps = Math.max(0.25, +eps.toFixed(2));
    var shares = co.shares * 1e8;
    var np = eps * shares;
    var rev = np / margin;
    var gross = +(margin * 1.55 * 100).toFixed(1);
    var yoy = prev ? +((eps / prev.eps - 1) * 100).toFixed(1) : +(4 + this.rand() * 14).toFixed(1);
    var qoq = prev ? +((eps / prev.eps - 1) * 100).toFixed(1) : null;
    var line = yoy > 6 ? 'beat' : (yoy < -4 ? 'miss' : 'inline');

    var rec = {
      q: qn, code: code, label: 'D' + pad(this.turn, 2) + ' 第' + qn + '季',
      turn: this.turn, rev: re(rev), np: re(np), eps: eps, gross: gross,
      margin: +(margin * 100).toFixed(1), yoy: yoy, qoq: qoq, line: line,
      sec: sec, price: s.price
    };
    arr.push(rec);
    if (arr.length > 10) arr.shift();
    this.reportSeq++;
    this.pushLog('财报：' + co.name + ' 第' + qn + '季 EPS ' + eps + '，同比 ' + (yoy > 0 ? '+' : '') + yoy + '%');
    return rec;
  };

  P.quarterTick = function () {
    this.v12init();
    if (this.turn < C.QUARTER) return;
    if (this.turn % C.QUARTER !== 0) return;
    var self = this, qn = this.quarterOf(this.turn), made = [];
    Object.keys(this.stk || {}).forEach(function (code) {
      var r = self.makeReport(code, qn);
      if (r) made.push(r);
    });
    if (!made.length) return;
    /* 挑一家最极端的发一条财报新闻（其余进公司面板） */
    made.sort(function (a, b) { return Math.abs(b.yoy) - Math.abs(a.yoy); });
    var top = made[0], co = this.coOf(top.code);
    var heads = D12.REPORT_LINE[top.line] || D12.REPORT_LINE.inline;
    var hl = '【财报】' + (co ? co.name : top.code) + '第' + top.q + '季：' + heads[Math.floor(this.rand() * heads.length)];
    var body = '营收 ' + top.rev.toLocaleString('en-US') + '，净利 ' + top.np.toLocaleString('en-US') +
      '，EPS ' + top.eps + '，毛利率 ' + top.gross + '%，同比 ' +
      (top.yoy > 0 ? '+' : '') + top.yoy + '%。';
    var n = {
      id: 'NW-' + pad(this.turn, 2) + '-' + pad(++this.seq.news, 4),
      code: 'STK.' + top.code, codeName: co ? co.name : top.code,
      src: 'AA', cat: '财报', dir: top.yoy > 0 ? 1 : -1, mag: Math.min(0.12, Math.abs(top.yoy) / 260),
      cred: 0.9, pTrue: 0.9, truthy: true,
      turn: this.turn, onset: this.turn + 999, onsetDisp: this.turn, lagResolve: this.turn + 1,
      resolved: false, status: '待证实', hidden: false, publicizedTurn: this.turn,
      checks: [], verify: null, headline: hl, body: body, tags: [],
      tpl: '财报', voice: 'AA', v11: 1, evId: null, persp: 'regulator',
      perspName: '监管口径', cls: 'acc', kindKey: 'report', v12report: 1, voice12: 1
    };
    n.tags = ['#标的:STK.' + top.code, '#信源:AA', '#类型:财报', '#状态:待证实'];
    this.news.unshift(n);
    this.ns.emitted++;
    this.ns.stats.acc = (this.ns.stats.acc || 0) + 1;
    var s = this.stk[top.code];
    if (s) s.sent = (s.sent || 0) + n.dir * 0.06;
    this.pushLog('新闻：' + hl);
    return made;
  };

  P.companyBook = function (code) {
    this.v12init();
    var s = this.stk[code], co = this.coOf(code);
    if (!s || !co) return null;
    var arr = (this.qrep[code] || []).slice();
    var last = arr[arr.length - 1] || null;
    var shares = co.shares * 1e8;
    var pe = s.eps > 0 ? +(s.price / s.eps).toFixed(2) : null;
    var pb = +(s.price / co.bvps).toFixed(2);
    var cap = +(s.price * shares / 1e8).toFixed(1);
    return {
      code: code, name: co.name, sector: co.sector, price: s.price,
      eps: +s.eps.toFixed(2), pe: pe, pb: pb, cap: cap,
      bvps: co.bvps, debt: co.debt, div: co.div, beta: co.beta,
      profile: co.profile, holders: co.holders, link: (co.link || []).slice(),
      reports: arr, last: last,
      revTTM: arr.slice(-4).reduce(function (a, r) { return a + r.rev; }, 0),
      npTTM: arr.slice(-4).reduce(function (a, r) { return a + r.np; }, 0)
    };
  };

  /* ══════════ 6. 包装 ══════════ */
  /* 6.1 emitV11News：换成漂移后的抽样 + L1 文案 */
  (function () {
    var base = P.emitV11News;
    P.emitV11News = function (q) {
      this.v12init();
      var self = this;
      /* 预筛：如果这个事件的候选信源全被拉黑，就换一家 */
      var n = base.call(this, q);
      if (!n) return n;
      var ev = null;
      (this.hid.evs || []).forEach(function (e) { if (e.id === n.evId) ev = e; });
      n.kindKey = ev ? ev.kind : 'rumor';
      var oldDir = n.dir, oldCls = n.cls;
      /* 用漂移后的媒体抽样重判一次准确性 */
      if (!ev) {
        n.cls = 'fake';
      } else {
        var c2 = this.classify12(n.src);
        if (c2 !== n.cls) {
          n.cls = c2;
          if (c2 === 'reverse') n.dir = -n.dir;
        }
      }
      /* 情绪回填：base 已按旧判定加过一次，这里补差额 */
      var cq = this.cm[n.code];
      var mk = this.mode === 'multi' ? 0.85 : 1.0;
      var dd = (n.dir - oldDir);
      if (dd && cq) cq.sent = (cq.sent || 0) + dd * n.mag * 0.9 * mk;
      if (dd && this.mood) this.mood.idx = clamp(this.mood.idx + dd * n.mag * 14 * mk, 5, 95);
      n.cred = clamp((this.mediaOf(n.src).trust / 100) + (this.rand() - 0.5) * 0.12, 0.12, 0.95);
      n.truthy = (n.cls === 'acc' || n.cls === 'partial') && !!ev;
      this.composeL1(n);
      return n;
    };
  })();

  /* 6.2 resolveV11News：结案时推动立场漂移 */
  (function () {
    var base = P.resolveV11News;
    P.resolveV11News = function () {
      this.v12init();
      var self = this;
      this.news.forEach(function (n) {
        if (!n.v11 || n.resolved || n._drift) return;
        if (self.turn < n.lagResolve) return;
        n._drift = 1;
        var d = self.driftMedia(n.src, n.cls, n.truthy, n);
        if (d) n.drift = d;
        /* 被屏蔽的信源：不推到玩家眼前，但仍计入历史 */
        if (self.isBlacklisted(n.src)) n.hidden = true;
      });
      return base.call(this);
    };
  })();

  /* 6.3 advance：财报季 */
  (function () {
    var base = P.advance;
    P.advance = function () {
      var r = base.call(this);
      try { this.quarterTick(); } catch (e) { this.pushLog('财报生成异常：' + e.message); }
      return r;
    };
  })();

  /* 6.4 存档 */
  (function () {
    var baseSer = P.serialize, baseFrom = root.BakerEngine.fromJSON;
    P.serialize = function () {
      this.v12init();
      var s = baseSer.call(this);
      var o = (typeof s === 'string') ? JSON.parse(s) : s;
      o.__v = 12;
      o.media = this.media;
      o.qrep = this.qrep;
      o.crossLog = this.crossLog;
      o.reportSeq = this.reportSeq;
      return (typeof s === 'string') ? JSON.stringify(o) : o;
    };
    root.BakerEngine.fromJSON = function (json) {
      var d = json, guard = 0;
      while (typeof d === 'string' && guard++ < 4) d = JSON.parse(d);
      var e = baseFrom.call(root.BakerEngine, d);
      if (!e) return e;
      e._v12 = 0; e.v12init();
      if (d.media) Object.keys(d.media).forEach(function (k) {
        if (e.media[k]) {
          var m = d.media[k];
          e.media[k].trust = m.trust; e.media[k].bias = m.bias;
          e.media[k].hits = m.hits || 0; e.media[k].misses = m.misses || 0;
          e.media[k].streak = m.streak || 0; e.media[k].black = !!m.black;
          e.media[k].temp = m.temp; e.media[k].hist = m.hist || [];
        }
      });
      if (d.qrep) e.qrep = d.qrep;
      if (d.crossLog) e.crossLog = d.crossLog;
      e.reportSeq = d.reportSeq || 0;
      return e;
    };
  })();
})(typeof window !== 'undefined' ? window : this);
