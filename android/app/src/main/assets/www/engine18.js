/* BAKER TERMINAL · v18 引擎：媒体生态 2.0 + 信息分层（engine18.js）
 * 不改动既有引擎逻辑，只在 commitDraft / resolveNews / advance 上挂钩。
 * 数据来自 data18.js（window.BakerData18）。
 */
(function (root) {
  'use strict';

  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.v18init) return;

  var D18 = root.BakerData18 || {};
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var rnd = function () { return Math.random(); };
  var pad = function (n, w) { var s = String(Math.round(n)); while (s.length < w) s = '0' + s; return s; };

  var LAND = ['协议区一号矿区', '塔卫二东港', '龙门码头', '维多利亚工业区', '汐斯塔旧港', '荒野补给站', '龙门十七区'];
  var UNITS = ['吨', '箱', '批次', '车皮'];

  /* 模板方向分类：粗略按措辞判断偏多/偏空/中性 */
  function tplClass(txt) {
    if (/偏多|看多|支撑|反弹|低估|上行|抬升|偏强/.test(txt)) return 1;
    if (/偏空|看空|下调|谨慎|回落|跌破|受限|走弱|偏弱/.test(txt)) return -1;
    return 0;
  }
  function poolWith(list, dir) {
    var same = list.filter(function (t) { return tplClass(t.txt) === dir; });
    if (same.length) return same;
    var neu = list.filter(function (t) { return tplClass(t.txt) === 0; });
    return neu.length ? neu : list;
  }

  /* ── 初始化 ───────────────────────────────── */
  P.v18init = function () {
    if (this.s18 && this.s18.ver >= 1) return;
    var self = this;
    var outs = {};
    (D18.OUTLETS || []).forEach(function (o) {
      outs[o.code] = {
        code: o.code, name: o.name, short: o.short, type: o.type,
        line: o.line, base: o.line, reach: o.reach,
        acc: o.acc, acc0: o.acc, sensational: o.sensational,
        drift: o.drift, beats: (o.beats || []).slice(), quote: o.quote,
        published: 0, hits: 0, misses: 0, debunked: 0, grudge: 0,
        lastDir: 0
      };
    });
    // 既有 7 家信源若未在媒体表里，补登记
    (this.srcStat ? Object.keys(this.srcStat) : []).forEach(function (k) {
      if (outs[k]) return;
      outs[k] = {
        code: k, name: k, short: k, type: 'wire', line: 0, base: 0,
        reach: 0.5, acc: 0.6, acc0: 0.6, sensational: 0.4, drift: 0.03,
        beats: ['industry'], quote: '据信源',
        published: 0, hits: 0, misses: 0, debunked: 0, grudge: 0, lastDir: 0
      };
    });
    this.s18 = {
      ver: 1, pace: 'normal', outs: outs,
      jr: JSON.parse(JSON.stringify(D18.JOURNALISTS || [])),
      articles: [], ledger: [], seqArt: 0, seqLed: 0
    };
  };

  P.v18Outlet = function (code) {
    this.v18init();
    return this.s18.outs[code] || this.s18.outs.AA;
  };

  /* ── 记者抽取：同一家媒体内轮换，观众会记住人 ── */
  P.v18PickJournalist = function (code) {
    this.v18init();
    var list = this.s18.jr.filter(function (j) { return j.outlet === code; });
    if (!list.length) {
      return { id: 'j-gen-' + code, outlet: code, name: '值班编辑', trait: '照本宣科', acc: 0.7, bias: 0, beat: 'industry', famous: false };
    }
    // 熟脸优先：名人出镜率更高
    var famous = list.filter(function (j) { return j.famous; });
    var pick = (famous.length && rnd() < 0.45) ? famous[Math.floor(rnd() * famous.length)]
      : list[Math.floor(rnd() * list.length)];
    return pick;
  };

  /* ── 稿件类型：来源 + 机构性质决定分布 ────── */
  P.v18KindOf = function (newsItem) {
    var o = this.v18Outlet(newsItem.src);
    var r = rnd();
    if (o.type === 'underground') return r < 0.68 ? 'rumor' : r < 0.90 ? 'verdict' : 'fact';
    if (o.type === 'wire') return r < 0.70 ? 'fact' : r < 0.80 ? 'verdict' : r < 0.90 ? 'forecast' : 'rumor';
    if (o.type === 'institution') return r < 0.26 ? 'fact' : r < 0.62 ? 'verdict' : r < 0.90 ? 'forecast' : 'rumor';
    if (o.type === 'finance') return r < 0.18 ? 'fact' : r < 0.46 ? 'verdict' : r < 0.90 ? 'forecast' : 'rumor';
    // general
    return r < 0.34 ? 'fact' : r < 0.62 ? 'verdict' : r < 0.90 ? 'forecast' : 'rumor';
  };

  P.v18Fill = function (tpl, n, ctx) {
    var s = tpl.txt;
    s = s.replace(/\{p\}/g, n.codeName || n.code)
      .replace(/\{loc\}/g, ctx.loc)
      .replace(/\{d\}/g, 'D' + pad(n.turn, 2))
      .replace(/\{q\}/g, String(ctx.q))
      .replace(/\{u\}/g, ctx.u)
      .replace(/\{c\}/g, ctx.co);
    return s;
  };

  /* ── 事实型校验：判断词出现即降级 ─────────── */
  P.v18FactClean = function (text) {
    var bad = (D18.LEXICON && D18.LEXICON.factBlack) || [];
    for (var i = 0; i < bad.length; i++) if (text.indexOf(bad[i]) >= 0) return bad[i];
    return null;
  };

  /* ── 生成一条稿件（挂在新闻上） ───────────── */
  P.v18Attach = function (n, asTip) {
    if (!n || n.v18) return;
    this.v18init();
    var o = this.v18Outlet(n.src);
    var j = this.v18PickJournalist(n.src);
    var kind = this.v18KindOf(n);
    // 不是商品（公司/股票/指数等）就走金融与社会口径
    var isStock = !(this.cm && this.cm[n.code]);
    var ctx = {
      loc: isStock ? (['龙门金融街', '维多利亚商会', '塔卫二证交中心', '龙门十七区'][Math.floor(rnd() * 4)])
        : LAND[Math.floor(rnd() * LAND.length)],
      q: 4 + Math.floor(rnd() * 40),
      u: UNITS[Math.floor(rnd() * UNITS.length)],
      co: (n.codeName && /^(赤金|装置)/.test(n.codeName)) ? '终末地工业' : '龙门商业联合会'
    };
    var srcPool = kind === 'fact' ? (D18.FACT_TPL || [])
      : kind === 'verdict' ? (D18.VERDICT_TPL || [])
        : kind === 'forecast' ? (D18.FORECAST_TPL || []) : (D18.RUMOR_TPL || []);
    // 股票类新闻只走金融/社会口径，避免"12 批银行装船"
    if (isStock) {
      var fin = srcPool.filter(function (t) { return !t.beat || t.beat === 'finance' || t.beat === 'society'; });
      if (fin.length) srcPool = fin;
    }
    var pool = kind === 'rumor' ? srcPool : poolWith(srcPool, n.dir);
    var tpl = pool[Math.floor(rnd() * pool.length)] || { id: 'x', txt: '{p}相关消息仍在核实。' };
    var text = this.v18Fill(tpl, n, ctx);
    // 事实型出现判断词 → 降级为判断型（记一次内部校验）
    var dirty = kind === 'fact' ? this.v18FactClean(text) : null;
    if (dirty) { kind = 'verdict'; }
    var dirWord = n.dir > 0 ? '偏多' : '偏空';
    var head = kind === 'fact' ? text.slice(0, 26)
      : kind === 'rumor' ? '【' + ctx.loc + '】' + text.slice(0, 22)
        : '【' + dirWord + '】' + text.slice(0, 22);
    var spot = (this.cm && this.cm[n.code]) ? this.cm[n.code].spot : 0;
    // 可核验原子事实：至少 2 条（主体 / 代码 / 现价 / 时段 / 来源）
    var claims = [];
    claims.push({
      subject: n.codeName || n.code, metric: '交易代码', value: String(n.code || '—'),
      unit: '', asOf: 'D' + pad(n.turn, 2)
    });
    if (spot) claims.push({
      subject: n.codeName || n.code, metric: '现价', value: Math.round(spot * 10) / 10,
      unit: '龙门币', asOf: 'D' + pad(n.turn, 2)
    });
    claims.push({
      subject: o.name, metric: '见报时段', value: 'D' + pad(n.turn, 2),
      unit: '', asOf: 'D' + pad(n.turn, 2)
    });
    n.v18 = {
      outlet: n.src, jid: j.id, jname: j.name, trait: j.trait, famous: !!j.famous,
      kind: kind, tpl: tpl.id, loc: ctx.loc,
      claims: claims,
      clocks: { onset: n.turn, land: n.onset, priced: n.onset + 1 },
      chain: [], brief: !!asTip, bad: dirty || null
    };
    // 稿件入流（最近 200 条）
    var pace = this.s18.pace || 'normal';
    var per = pace === 'dense' ? 6 : pace === 'calm' ? 1 : 3;
    var today = this.s18.articles.filter(function (a) { return a.turn === n.turn; }).length;
    var brief = today >= per;
    var art = {
      id: 'AR-' + pad(n.turn, 2) + '-' + pad(++this.s18.seqArt, 3),
      turn: n.turn, outlet: n.src, oname: o.name, jid: j.id, jname: j.name,
      kind: kind, head: head, body: text, newsId: n.id, code: n.code,
      claims: claims,
      dir: n.dir, truthy: n.truthy, brief: brief,
      repostOf: null, debunk: null, read: false
    };
    this.s18.articles.push(art);
    o.published++;
    n.v18.artId = art.id;
    if (this.s18.articles.length > 220) this.s18.articles.shift();
    // 转载：传播半径高的媒体会被别家搬走
    if (!brief && o.reach >= 0.6 && rnd() < 0.22 * o.reach) this.v18Repost(art);
    return art;
  };

  P.v18Repost = function (art) {
    var keys = Object.keys(this.s18.outs);
    var self = this;
    var cand = keys.filter(function (k) {
      return k !== art.outlet && self.s18.outs[k].reach >= 0.35;
    });
    if (!cand.length) return;
    var k = cand[Math.floor(rnd() * cand.length)];
    var o = this.s18.outs[k];
    var j = this.v18PickJournalist(k);
    var rep = {
      id: 'AR-' + pad(art.turn, 2) + '-' + pad(++this.s18.seqArt, 3),
      turn: art.turn, outlet: k, oname: o.name, jid: j.id, jname: j.name,
      kind: art.kind, head: '〔转〕' + art.head, body: '据' + art.oname + '：' + art.body,
      newsId: art.newsId, code: art.code, dir: art.dir, truthy: art.truthy,
      brief: false, repostOf: art.id, debunk: null, read: false
    };
    this.s18.articles.push(rep);
    o.published++;
    art.reposts = (art.reposts || 0) + 1;
    if (!art || !art.id) return;
  };

  /* ── 结果结算：落地后记命中/打假 ──────────── */
  P.v18Settle = function () {
    this.v18init();
    var self = this;
    this.news.forEach(function (n) {
      if (!n.resolved || !n.v18 || n.v18.settled) return;
      n.v18.settled = 1;
      var o = self.s18.outs[n.v18.outlet];
      if (!o) return;
      var arts = self.s18.articles.filter(function (a) { return a.newsId === n.id; });
      if (n.truthy) {
        o.hits++;
        o.acc = clamp(o.acc * 0.96 + 0.04, 0.05, 0.98);
        if (n.dir) o.lastDir = n.dir;
      } else {
        o.misses++;
        o.acc = clamp(o.acc * 0.94, 0.05, 0.98);
        arts.forEach(function (a) { a.debunk = '已证伪'; });
        var line = self.s18.ledger;
        line.push({
          id: 'LG-' + pad(self.turn, 2) + '-' + pad(++self.s18.seqLed, 3),
          turn: self.turn, newsId: n.id, art: arts[0] ? arts[0].id : null,
          outlet: o.code, oname: o.name, outcome: '证伪',
          headline: n.headline, by: '市场'
        });
      }
    });
  };

  /* 玩家主动打假：拿到证据后公开戳穿 */
  P.v18Debunk = function (newsId) {
    this.v18init();
    var n = this.news.filter(function (x) { return x.id === newsId; })[0];
    if (!n || !n.v18) return { ok: false, msg: '没有这条存档' };
    if (n.v18.debunked) return { ok: false, msg: '已经打过了' };
    n.v18.debunked = 1;
    var o = this.s18.outs[n.v18.outlet];
    var self = this;
    var arts = this.s18.articles.filter(function (a) { return a.newsId === n.id; });
    arts.forEach(function (a) { a.debunk = '玩家打假'; a.read = true; });
    if (o) {
      o.debunked++;
      o.acc = clamp(o.acc * 0.90, 0.05, 0.98);
      o.line = clamp(o.line * 0.9, -0.8, 0.8);
      o.grudge = (o.grudge || 0) + 1;
    }
    this.s18.ledger.push({
      id: 'LG-' + pad(this.turn, 2) + '-' + pad(++this.s18.seqLed, 3),
      turn: this.turn, newsId: n.id, art: arts[0] ? arts[0].id : null,
      outlet: n.v18.outlet, oname: o ? o.name : n.v18.outlet, outcome: '玩家打假',
      headline: n.headline, by: '你'
    });
    return { ok: true, msg: '已打假：' + (o ? o.name : n.v18.outlet) + ' 的准确率下调，关系恶化' };
  };

  /* ── 每回合：立场漂移 + 稿件计时 ──────────── */
  P.v18Tick = function () {
    this.v18init();
    var self = this;
    Object.keys(this.s18.outs).forEach(function (k) {
      var o = self.s18.outs[k];
      // 命中多的媒体更敢下判断，错过多的往回收
      var pull = (o.hits - o.misses) * 0.004;
      o.line = clamp(o.line * 0.92 + pull + (o.base - o.line) * 0.02 + (rnd() - 0.5) * o.drift, -0.85, 0.85);
    });
    // 稿件到期标记
    this.s18.articles.forEach(function (a) {
      a.age = self.turn - a.turn;
    });
  };

  /* ── 扫描：把所有还没上过版面的新闻登记成稿件 ──
     引擎有 8 处 push/unshift 新闻的入口（engine/6/9/11/12/v15），
     统一在 advance 之后按 id 差分扫描，比逐个挂钩稳。 */
  P.v18Scan = function () {
    this.v18init();
    var self = this, added = 0;
    this.news.forEach(function (n) {
      if (!n || n.v18) return;
      if (added >= 10) return;
      try { self.v18Attach(n, !!n.hidden); added++; } catch (e) { }
    });
    return added;
  };

  /* ── 挂钩：resolveNews / advance ── */
  var baseResolve = P.resolveNews;
  P.resolveNews = function () {
    var r = baseResolve.call(this);
    try { this.v18Settle(); } catch (e) { if (root.console) console.warn('v18settle', e); }
    return r;
  };

  var baseAdvance = P.advance;
  P.advance = function () {
    var r = baseAdvance.apply(this, arguments);
    if (!r || !r.ok || r.done) return r;
    try { this.v18Scan(); this.v18Tick(); } catch (e) { if (root.console) console.warn('v18tick', e); }
    return r;
  };

  /* ── 查询接口（UI 用） ───────────────────── */
  P.v18Pace = function (k) {
    this.v18init();
    if (!k) return this.s18.pace;
    if (['dense', 'normal', 'calm'].indexOf(k) < 0) return this.s18.pace;
    this.s18.pace = k;
    this.pushLog && this.pushLog('版面节奏 → ' + (k === 'dense' ? '紧凑' : k === 'calm' ? '从容' : '标准'));
    return this.s18.pace;
  };

  P.v18Feed = function (limit) {
    this.v18init();
    return this.s18.articles.slice(-(limit || 8)).reverse();
  };

  P.v18Stats = function () {
    this.v18init();
    var self = this;
    var kinds = { fact: 0, verdict: 0, forecast: 0, rumor: 0 };
    this.s18.articles.forEach(function (a) { kinds[a.kind] = (kinds[a.kind] || 0) + 1; });
    var outs = Object.keys(this.s18.outs).map(function (k) { return self.s18.outs[k]; });
    outs.sort(function (a, b) { return b.published - a.published; });
    return {
      articles: this.s18.articles.length,
      kinds: kinds,
      pace: this.s18.pace,
      outlets: outs,
      ledger: this.s18.ledger.slice(-8).reverse(),
      debunked: this.s18.ledger.filter(function (l) { return l.outcome === '玩家打假'; }).length
    };
  };

  /* ── 存档 ─────────────────────────────────── */
  var baseSer = P.serialize;
  P.serialize = function () {
    var o = JSON.parse(baseSer.call(this));
    o.__v = Math.max(o.__v || 0, 18);
    if (this.s18) o.s18 = this.s18;
    return JSON.stringify(o);
  };
})(typeof window !== 'undefined' ? window : this);
