/* Baker Terminal v6 扩展层
   ① 事件图传播  ② 贝叶斯真值  ③ L0/L1 生成 + 四道闸  ④ 新闻记忆与引用
   ⑤ 预生成池与缓存  ⑥ 评测指标  附：市场情绪 / 传导阻尼 / 价格复杂性
   设计原则：本层只做「加法」，核心资产定价仍在 engine.js；所有随机数走 this.rand()，可存档复现。 */
(function (root) {
  'use strict';
  var Engine = root.BakerEngine;
  if (!Engine) return;
  var D = root.BAKER_DATA, C = root.BakerConst, P = Engine.prototype;

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function pick(arr, r) { return arr[Math.min(arr.length - 1, Math.floor(r * arr.length))]; }

  /* ───────── 0. 初始化（惰性，存档读档后也能补齐） ───────── */
  P.v6init = function () {
    if (this.__v6) return this;
    this.__v6 = 1;
    this.mood = this.mood || { idx: 50, conf: 55, trend: 0, hist: [] };
    this.srcStat = this.srcStat || {};
    this.prePool = this.prePool || [];
    this.pendingProp = this.pendingProp || [];
    this.genLog = this.genLog || [];
    this.events = this.events || {};          // 事件线：lineId -> {code, tree:[newsId]}
    this.metrics = this.metrics || { gen: 0, pass: 0, num: 0, cons: 0, repeat: 0 };
    var self = this;
    // 品种的宏观敏感度与产业链紧密度（缺省值兜底，data.js 不强制改）
    var MB = { 'TSE.GLD': 1.35, 'TSE.DEV': 1.15, 'TSE.ORG': 0.85, 'TSE.TUR': 1.00,
      'TPE.ING': 1.25, 'TPE.PRS': 1.30, 'TPE.IRN': 1.05, 'TPE.PLY': 1.20 };
    var LK = { 'TSE.GLD': 0.80, 'TSE.DEV': 0.55, 'TSE.ORG': 0.45, 'TSE.TUR': 0.60,
      'TPE.ING': 0.75, 'TPE.PRS': 0.65, 'TPE.IRN': 0.55, 'TPE.PLY': 0.70 };
    D.COMMODITIES.forEach(function (m) {
      var meta = D.COMMODITY_META[m.code] || (D.COMMODITY_META[m.code] = {});
      if (meta.macroBeta === undefined) meta.macroBeta = MB[m.code] === undefined ? 1 : MB[m.code];
      if (meta.link === undefined) meta.link = LK[m.code] === undefined ? 0.5 : LK[m.code];
    });
    Object.keys(D.SOURCES).forEach(function (k) {
      if (!self.srcStat[k]) self.srcStat[k] = { hit: 6 + Math.round(D.SOURCES[k].truth * 8), total: 18 };
    });
    D.COMMODITIES.forEach(function (m) {
      var c = self.cm[m.code];
      if (c && c.sent === undefined) { c.sent = 0; c.mom = 0; }
    });
    return this;
  };

  /* ───────── 1. 价格：情绪 / 非线性库存 / 流动性 / 动量 / 软阻尼 ───────── */
  P.sentTick = function () {
    var self = this;
    var idx = 1000;
    var sum = 0, n = 0;
    D.COMMODITIES.forEach(function (m) {
      var c = self.cm[m.code];
      if (c && c.prevSpot) { sum += c.spot / c.prevSpot - 1; n++; }
    });
    var avg = n ? sum / n : 0;
    var mo = this.mood;
    mo.trend = mo.trend * 0.6 + avg * 0.4;
    // 情绪有惯性、也会均值回归；极端值裂口更大
    var shock = this.rand() < 0.06 ? (this.rand() - 0.5) * 20 : 0;
    mo.idx = clamp(mo.idx + avg * 260 + (50 - mo.idx) * 0.08 + (this.rand() - 0.5) * 3 + shock, 5, 95);
    mo.conf = clamp(mo.conf + (mo.idx - 50) * 0.05 + (this.rand() - 0.5) * 2, 5, 95);
    mo.hist.push(Math.round(mo.idx));
    if (mo.hist.length > 40) mo.hist.shift();
    this.index.val = Math.round((this.index.val * 0.85 + (500 + mo.idx * 10) * 0.15) * 10) / 10;
  };

  P.walkSpot = function (tArg) {
    var self = this, LIM = C.LIMIT_FUT;
    this.v6init();
    var t = tArg === undefined ? this.turn : tArg;
    var moodPush = (this.mood.idx - 50) / 50;
    D.COMMODITIES.forEach(function (m) {
      var c = self.cm[m.code];
      var o = c.spot, prev = c.spot;
      c.prevSpot = c.spot;
      var meta = D.COMMODITY_META[m.code] || {};
      var beta = meta.macroBeta === undefined ? 1 : meta.macroBeta;

      // ① 基本面：随机漂移
      c.truth *= (1 + (self.rand() - 0.5) * 2 * c.vol * 0.55);

      // ② 需求 / 库存（非线性：短缺比过剩敏感得多）
      if (self.complex) {
        var pull = (self.macro.demand - 50) * 0.0011 * (c.burn || 1) * beta;
        var shortage = c.inv < 0.85 ? -(0.85 - c.inv) * 0.018 : 0;
        var glut = c.inv > 1.1 ? -(c.inv - 1.1) * 0.006 : 0;
        var carry = -(self.macro.rate - 0.0425) * 0.6 * beta;   // 高利率压库存、压价格
        c.truth *= (1 + pull + shortage + glut + carry);
        c.inv = clamp(c.inv + (1.05 - c.inv) * 0.05 + (self.rand() - 0.5) * 0.02, 0.3, 2.6);
      }

      // ③ 向真值收敛
      c.spot += (c.truth - c.spot) * 0.18;

      // ④ 情绪溢价（短期，会衰减）
      var sent = c.sent || 0;
      c.spot *= (1 + sent * 0.10 + moodPush * 0.0025 * beta);

      // ⑤ 动量 / 羊群
      var mom = prev ? (c.spot / prev - 1) : 0;
      c.mom = (c.mom || 0) * 0.55 + mom * 0.45;
      c.spot *= (1 + clamp(c.mom, -0.03, 0.03) * 0.45);

      // ⑥ 噪声：盘口越浅越吵
      var liquidity = clamp((m.depth || 900) / 900, 0.45, 2);
      c.spot *= (1 + (self.rand() - 0.5) * 2 * c.vol * 0.30 / liquidity);
      c.sent = sent * 0.66;

      // ⑦ 软阻尼：当日总幅度（含新闻落地带来的跳空）收敛到 ±6.5%
      var st = (self._turnStart && self._turnStart[m.code]) || prev;
      c.spot = clamp(c.spot, st * 0.935, st * 1.065);
      var move = clamp(c.spot / prev - 1, -0.045, 0.045);
      c.spot = prev * (1 + move);

      // ⑧ 涨跌停硬约束
      var band = prev * LIM, raw = c.spot;
      c.spot = clamp(c.spot, prev - band, prev + band);
      c.limit = raw > prev + band ? 1 : raw < prev - band ? -1 : 0;
      c.spot = Math.max(c.spot, m.base * 0.3);
      c.truth = Math.max(c.truth, m.base * 0.35);

      self.pushCandle(self.k, m.code, t, o, c.spot, c.vol);
    });
    this.walkStocks(t);
  };

  /* ───────── 2. 贝叶斯真值：信源命中率 + 交叉印证 ───────── */
  P.bayesP = function (srcKey, code, dir, cred) {
    var s = this.srcStat[srcKey] || { hit: 9, total: 18 };
    var rate = (s.hit + 2) / (s.total + 4);        // 拉普拉斯平滑
    var p = 0.16 + 0.62 * rate + (cred - 0.5) * 0.35;
    // 交叉印证：3 回合内同品种同向的另一家信源，可信度上调
    var self = this;
    var confirm = this.news.filter(function (n) {
      return !n.resolved && n.code === code && n.src !== srcKey &&
        Math.sign(n.dir) === Math.sign(dir) && Math.abs(self.turn - n.turn) <= 3;
    }).length;
    p += confirm * 0.075;
    // 题材先验：谣言类天生更假
    return clamp(p, 0.05, 0.94);
  };

  P.updateSrcStat = function (n) {
    if (!n || !n.src || n.macro || n.stk) return;
    var s = this.srcStat[n.src] || (this.srcStat[n.src] = { hit: 9, total: 18 });
    s.total++;
    if (n.truthy) s.hit++;
  };

  /* ───────── 3. L1 生成：槽位 + 媒体口吻 + 四道闸 ───────── */
  var VOICE = {
    AA: { pre: ['据悉，', '本社消息，', ''], suf: ['相关方未予置评。', '本报将持续跟进。'], tone: 0 },
    EI: { pre: ['协议委员会简报显示，', '内部通报称，', ''], suf: ['下游厂商已据此调整排产。', '相关方未予置评。'], tone: 1 },
    LN: { pre: ['商会联络人称，', '多位贸易商表示，', ''], suf: ['短期波动难以避免。', '业内有观点认为，影响被高估。'], tone: 2 },
    RI: { pre: ['谨慎评估后认为，', '多方渠道交叉印证，', ''], suf: ['建议保持观察。', '数据仍待进一步确认。'], tone: 1 },
    '2P': { pre: ['跑线的兄弟说，', '码头传回来的说法是，', ''], suf: ['具体还得看下周。', '反正货是紧的。'], tone: 3 },
    T2: { pre: ['塔卫二观测记录：', '', '远距阵列读到，'], suf: ['地表尚无进一步反馈。', '观测窗口有限。'], tone: 3 },
    BM: { pre: ['线报：', '有人在大举囤积，', ''], suf: ['别问是谁说的。', '信不信由你。'], tone: 4 }
  };
  var GLOSSARY = ['源石', '赤金', '折光棱晶', '装置', '固源岩', '扭转醇', '冷却剂', '高能聚合物',
    '协议委员会', '泰拉中央银行', '罗德岛', '龙门', '莱茵生命', '企鹅物流', '乌萨斯', '卡西米尔',
    '宏山重工', '终末地工业', '侵蚀', '天灾', '塔卫二', '产区', '交割', '产地', '排产'];

  P.genText = function (tpl, m, srcKey, n) {
    var v = VOICE[srcKey] || VOICE.AA;
    var r = this.rand();
    var core = String(tpl.txt || tpl.t || '').replace(/\{c\}/g, m.name);
    var pre = r < 0.45 ? pick(v.pre, this.rand()) : '';
    var suf = this.rand() < 0.55 ? pick(v.suf, this.rand()) : (this.rand() < 0.5 ? D.CLOSERS[Math.floor(this.rand() * D.CLOSERS.length)] : '');
    var head = pre + core;
    var head2 = String(head).replace(/[。！？，、；：]+$/, '');
    var body = head2 + (suf ? '。' + suf : '。');
    return { head: head, body: body };
  };

  /* 四道闸：数字白名单 / 术语表 / 历史一致性 / 立场一致 */
  P.gates = function (n, text) {
    var issues = [];
    // ① 数字白名单：文本里的数字必须能对应到事实（允许 0.1 精度与取整两种写法）
    var facts = [
      (n.mag * 100).toFixed(0), (n.mag * 100).toFixed(1),
      String(Math.round(n.mag * 100)),
      n.cred.toFixed(2), n.cred.toFixed(0),
      String(n.onset), String(Math.round(n.onset))
    ];
    var nums = (text.match(/\d+(\.\d+)?/g) || []);
    var numBad = nums.filter(function (x) {
      return facts.indexOf(x) < 0 && Math.abs(parseFloat(x)) < 1000 && parseFloat(x) > 0;
    }).length;
    if (numBad) issues.push('数字白名单：' + numBad + ' 处');
    // ② 术语表：不允许出现未登记的专有名词（粗检：残留花括号 / 空名）
    if (/\{|\}/.test(text) || !text.trim()) issues.push('术语表：模板未填满');
    // ③ 历史一致性：正文不得与该标的上一轮已落地的同题材新闻相反
    var self = this;
    var last = this.news.filter(function (x) { return x.code === n.code && x.resolved && x.id !== n.id; }).pop();
    if (last && last.cat === n.cat && Math.sign(last.dir) !== Math.sign(n.dir) &&
      Math.abs(n.turn - last.turn) <= 1) issues.push('历史一致性：与上一轮同题材相反');
    // ④ 立场一致：口吻与信源匹配（黑市不能写成官方通稿）
    if (n.src === 'BM' && /(委员会|通报|简报)/.test(text)) issues.push('立场：黑市口吻不匹配');
    if ((n.src === 'AA' || n.src === 'EI') && /(线报|兄弟说)/.test(text)) issues.push('立场：官方信源用了黑话');
    return issues;
  };

  P.makeDraft = function (m, tpl, srcKey, src, pubTurn, asTip) {
    var self = this;
    this.v6init();
    var cat = tpl.cat || tpl.tag || '动态';
    var dir = tpl.dir === 'up' ? 1 : tpl.dir === 'down' ? -1 : (tpl.dir === -1 ? -1 : 1);
    var mag = tpl.lo !== undefined ? (tpl.lo + this.rand() * (tpl.hi - tpl.lo)) : (tpl.mag || 0.04);
    var cred = clamp(src.truth + (this.rand() - 0.5) * 0.16, 0.12, 0.95);
    var pTrue = this.bayesP(srcKey, m.code, dir, cred);
    var truthy = this.rand() < pTrue;
    var onset = pubTurn + 1 + Math.floor(this.rand() * 3);
    if (onset > this.maxTurn + 2) onset = this.maxTurn + 2;
    var n = {
      id: 'NW-' + pad(pubTurn, 2) + '-' + pad(++this.seq.news, 4),
      code: m.code, codeName: m.name, src: srcKey, cat: cat, dir: dir, mag: mag,
      cred: cred, pTrue: pTrue, truthy: truthy, turn: pubTurn, onset: onset,
      resolved: false, status: '未落地', hidden: !!asTip,
      publicizedTurn: asTip ? pubTurn + (1 + Math.floor(this.rand() * 2)) : pubTurn,
      headline: '', body: '', tags: [], checks: [], verify: null,
      tpl: tpl.id || cat, voice: srcKey
    };
    // 生成：L1 模板改写 或 L1+ 本地叙事引擎（零依赖）
    var g = this.narrMode === 'L1+' ? this.narrate(m, tpl, dir, mag, srcKey, null) : this.genText(tpl, m, srcKey);
    n.headline = this.fillSlots(g.head, n);
    n.body = this.fillSlots(g.body, n);
    g = { head: n.headline, body: n.body };
    var issues = this.gates(n, g.head + g.body);
    n.gate = issues.length ? issues : null;
    this.metrics.gen++;
    if (!issues.length) this.metrics.pass++;
    this.genLog.push({ id: n.id, turn: pubTurn, src: srcKey, issues: issues });
    if (this.genLog.length > 240) this.genLog.shift();
    n.tags = this.tagOf(n);
    return n;
  };

  P.commitDraft = function (n, m, asTip) {
    // 新闻记忆：挂在事件线上，后续新闻可引用
    var line = null;
    var self = this;
    if (m && this.metrics) {
      var cand = Object.keys(this.events).filter(function (k) {
        var e = self.events[k];
        return e.code === n.code && Math.abs(n.turn - e.turn) <= 4;
      })[0];
      if (cand) {
        line = cand;
        this.events[cand].tree.push(n.id);
        var root = this.events[cand].tree[0];
        n.refText = '继 ' + root + ' 之后';
      } else {
        line = 'EV-' + pad(n.turn, 2) + '-' + pad(Object.keys(this.events).length + 1, 3);
        this.events[line] = { code: n.code, turn: n.turn, tree: [n.id] };
      }
    }
    n.line = line;
    this.news.push(n);
    if (!asTip) this.addArchive('news', n.id, n.code, n.headline, n.tags.slice(), { src: n.src, cred: n.cred, line: line });
    return n;
  };

  P.makeNews = function (m, tpl, srcKey, src, pubTurn, asTip) {
    this.v6init();
    var draft = this.makeDraft(m, tpl, srcKey, src, pubTurn, asTip);
    return this.commitDraft(draft, m, asTip);
  };

  /* ───────── 4. 预生成池：进新回合先备 4 条，取完再补 ───────── */
  P.fillPool = function (want) {
    this.v6init();
    var need = (want || 4) - this.prePool.length;
    if (need <= 0) return;
    for (var i = 0; i < need; i++) {
      var m = D.COMMODITIES[Math.floor(this.rand() * D.COMMODITIES.length)];
      var pool = D.EVENT_TPL.filter(function (t) { return t.ex === m.ex; });
      if (!pool.length) continue;
      var self = this;
      var tpl = this.wpick ? this.wpick(pool, function (t) { return self.newsScore(t, m); }, function () { return self.rand(); })
        : pool[Math.floor(this.rand() * pool.length)];
      var srcPool = Object.keys(D.SOURCES).filter(function (k) { return D.SOURCES[k].ex === '*' || D.SOURCES[k].ex === m.ex; });
      var srcKey = srcPool[Math.floor(this.rand() * srcPool.length)];
      if (tpl.cat === '地下' || tpl.cat === '谣言') srcKey = this.rand() < 0.55 ? 'BM' : srcKey;
      this.prePool.push(this.makeDraft(m, tpl, srcKey, D.SOURCES[srcKey], this.turn));
    }
  };

  var baseSpawn = Engine.prototype.spawnNews;
  P.spawnNews = function (count) {
    this.v6init();
    if (!this.prePool.length) this.fillPool(4);
    for (var i = 0; i < count; i++) {
      if (!this.prePool.length) this.fillPool(4);
      var d = this.prePool.shift();
      if (!d) return;
      var m = D.COMMODITIES.filter(function (x) { return x.code === d.code; })[0];
      this.commitDraft(d, m, false);
    }
    if (this.prePool.length < 2) this.fillPool(4);
  };

  /* ───────── 5. 事件图传播：一跳 0.34、二跳 0.11，总量封顶 ───────── */
  P.propagate = function (n) {
    if (!this.complex || !n || n.macro || n.stk) return;
    var self = this;
    var ex = String(n.code || '').split('.')[0];
    var base = (n.dir || 1) * (n.mag || 0.03) * 0.34;
    var peers = D.COMMODITIES.filter(function (x) { return x.ex === ex && x.code !== n.code; });
    peers.forEach(function (x) {
      var meta = D.COMMODITY_META[x.code] || {};
      var link = meta.link === undefined ? 0.5 : meta.link;   // 产业链紧密度
      var hop1 = base * 0.5 * link;
      var lag = 1 + (self.rand() < 0.3 ? 1 : 0);
      self.pendingProp.push({ turn: self.turn + lag, code: x.code, delta: hop1, from: n.id, hop: 1 });
      // 二跳：只传给该品种的下游/上游，且更弱
      if (self.rand() < 0.45) {
        var others = D.COMMODITIES.filter(function (y) { return y.code !== x.code && y.ex === ex; });
        var t2 = others[Math.floor(self.rand() * others.length)];
        if (t2) self.pendingProp.push({ turn: self.turn + lag + 1, code: t2.code, delta: hop1 * 0.33, from: n.id, hop: 2 });
      }
    });
    // 情绪外溢：同类冲击会给全市场情绪加一点分
    this.mood.idx = clamp(this.mood.idx + (n.dir || 1) * (n.mag || 0.03) * 8, 5, 95);
  };

  var baseResolve = Engine.prototype.resolveNews;
  P.resolveNews = function () {
    this.v6init();
    var before = {}, self = this;
    this.news.forEach(function (n) { if (n.resolved) before[n.id] = 1; });
    baseResolve.call(this);
    this.news.forEach(function (n) {
      if (!n.resolved || before[n.id]) return;
      self.updateSrcStat(n);
      if (!n.propagated) { n.propagated = 1; self.propagate(n); }
    });
  };

  var baseAdvance = Engine.prototype.advance;
  P.advance = function () {
    this.v6init();
    // 记录本回合开盘价，用于「当日总振幅」阻尼
    var self0 = this;
    this._turnStart = {};
    D.COMMODITIES.forEach(function (m) { self0._turnStart[m.code] = self0.cm[m.code].spot; });
    var r = baseAdvance.call(this);
    if (!r || !r.ok || r.done) return r;
    // 落地传导（带阻尼与封顶）
    var self = this;
    this.pendingProp.slice().forEach(function (p) {
      if (p.turn > self.turn) return;
      self.pendingProp.splice(self.pendingProp.indexOf(p), 1);
      var c = self.cm[p.code];
      if (!c) return;
      var d = clamp(p.delta, -0.012, 0.012);
      if (p.hop === 2) d *= 0.5;
      c.truth *= (1 + d);
      c.sent = (c.sent || 0) + d * 0.4;
      self.pushLog('传导：' + p.code + ' 受 ' + p.from + ' 影响 ' + (d * 100).toFixed(2) + '%（' + p.hop + ' 跳）');
    });
    this.sentTick();
    this.fillPool(4);
    return r;
  };

  /* 存档：把 v6 状态一并写进去 */
  var baseSerialize = Engine.prototype.serialize;
  P.serialize = function () {
    var o = JSON.parse(baseSerialize.call(this));
    o.__v = 6;
    var self = this;
    ['mood', 'srcStat', 'prePool', 'pendingProp', 'genLog', 'events', 'metrics', '__v6', 'tickIdx', 'narrMode', '_turnStart'].forEach(function (k) {
      if (self[k] !== undefined) o[k] = self[k];
    });
    return JSON.stringify(o);
  };

  /* ───────── 6. 评测指标 ───────── */
  P.evalMetrics = function () {
    this.v6init();
    var heads = this.news.map(function (n) { return n.headline; });
    var uniq = {}, dup = 0;
    heads.forEach(function (h) { if (uniq[h]) dup++; else uniq[h] = 1; });
    var bad = this.genLog.filter(function (g) { return g.issues.length; }).length;
    var num = this.genLog.filter(function (g) { return g.issues.some(function (x) { return /数字/.test(x); }); }).length;
    var cons = this.genLog.filter(function (g) { return g.issues.some(function (x) { return /一致|立场|术语/.test(x); }); }).length;
    var self = this;
    var keys = Object.keys(this.events);
    var linked = keys.filter(function (k) { return self.events[k].tree.length > 1; }).length;
    return {
      gen: this.genLog.length,
      passRate: this.genLog.length ? 1 - bad / this.genLog.length : 1,
      repeatRate: heads.length > 3 ? dup / (heads.length - 1) : 0,
      numErr: num, consErr: cons,
      lines: keys.length, linkedLines: linked,
      prop: this.pendingProp.length,
      src: this.srcStat,
      mood: this.mood
    };
  };

  /* ───────── 7. L2 接口（预留本地小模型）：只渲染，不改事实 ───────── */
  P.llmRender = function (facts) {
    // 未来接本地小模型：输入 facts，输出 {head, body}，返回 null 表示降级到 L1
    if (!this.llmEnabled || typeof root.BAKER_LLM !== 'function') return null;
    try {
      var out = root.BAKER_LLM(facts);
      if (!out || !out.head) return null;
      var issues = this.gates(facts, out.head + out.body);
      return issues.length ? null : out;
    } catch (e) { return null; }
  };

  /* ───────── 8. 日内 tick（实时推进）：1 日 = 8 tick ───────── */
  P.TICKS_PER_DAY = 8;

  P.priceTick = function () {
    var self = this;
    D.COMMODITIES.forEach(function (m) {
      var c = self.cm[m.code];
      var st = (self._turnStart && self._turnStart[m.code]) || c.spot;
      var o = c.spot;
      c.spot *= (1 + (self.rand() - 0.5) * 2 * c.vol * 0.22);
      if (self.complex) c.spot *= (1 + (self.mood.idx - 50) / 50 * 0.0008);
      c.spot = clamp(c.spot, st * 0.935, st * 1.065);
      c.mom = (c.mom || 0) * 0.9 + (c.spot / o - 1) * 0.1;
      // 就地更新当日 K 线（不新增柱子）
      var arr = self.k[m.code];
      if (arr && arr.length) {
        var last = arr[arr.length - 1];
        if (last.t === self.turn) {
          last.c = c.spot;
          if (c.spot > last.h) last.h = c.spot;
          if (c.spot < last.l) last.l = c.spot;
          last.v += 40 + self.rand() * 120;
        }
      }
    });
    this.resolveOrders();
  };

  P.tick = function () {
    this.v6init();
    if (this.state !== 'run') return { ok: false, done: true };
    var self = this;
    if (!this._turnStart) {
      this._turnStart = {};
      D.COMMODITIES.forEach(function (m) { self._turnStart[m.code] = self.cm[m.code].spot; });
    }
    this.tickIdx = this.tickIdx || 0;
    if (this.tickIdx < this.TICKS_PER_DAY - 1) {
      this.tickIdx++;
      this.priceTick();
      return { ok: true, day: false, tick: this.tickIdx, of: this.TICKS_PER_DAY };
    }
    this.tickIdx = 0;
    var r = this.advance();
    return { ok: true, day: true, done: !!(r && r.done), result: r };
  };

  /* ───────── 9. L1+ 本地叙事引擎（零依赖、无需安装模型） ───────── */
  var NARR = {
    subj: ['协议委员会的例行通报显示', '一线采购员的说法是', '几家厂商的排产单显示',
      '运输队的调度记录写着', '产地盘库结果反映'],
    verbUp: ['抬高了', '推升了', '把报价顶了上去'],
    verbDn: ['压低了', '拖住了', '把报价打了下去'],
    obj: ['{{NAME}}的现货报价', '{{NAME}}的近月合约', '{{NAME}}的到厂成本'],
    cause: {
      '供给冲击': ['产区突发检修', '主矿区断电停产', '一条主产线提前进入维护'],
      '物流': ['运输线延误', '一批货在卡口滞留', '临时改道增加了成本'],
      '需求变化': ['下游订单集中释放', '几家工厂同时补库', '替代品需求转移过来'],
      '政策': ['新一轮配额调整落地', '进出口关税口径变化', '补贴口径重新核定'],
      '谣言': ['一则未经证实的消息', '坊间流传的说法', '两个互相矛盾的版本'],
      '灾害': ['天灾过境', '一场沙暴切断补给', '侵蚀带向外扩张'],
      '丑闻': ['合规调查展开', '一份内部报告外泄', '供应商资质被暂停'],
      '阵营动向': ['阵营集中采购', '一座移动城市的调拨', '军方订单落地'],
      '侵蚀事件': ['侵蚀异常外溢', '观测站记录到异动', '隔离区边界移动'],
      '地下': ['黑市出现大额扫货', '地下渠道收紧', '匿名账户连续建仓'],
      '财报': ['季度报告披露', '管理层给出新的指引', '一份审计意见附注'],
      '公司动态': ['一纸公告', '管理层变动', '一份战略合作意向']
    },
    tail: ['短期波动难以避免。', '相关方未予置评。', '本报将持续跟进。',
      '数据仍待进一步确认。', '具体影响还要看下周的排产。'],
    fear: ['恐慌情绪在扩散。', '有人开始不计成本出货。'],
    greed: ['追涨的资金还在进场。', '买方比卖方更急。']
  };

  P.narrate = function (m, tpl, dir, mag, srcKey, ctx) {
    var cat = tpl.cat || tpl.tag || '动态';
    var pool = NARR.cause[cat] || NARR.cause['公司动态'];
    var cause = pool[Math.floor(this.rand() * pool.length)];
    var subj = NARR.subj[Math.floor(this.rand() * NARR.subj.length)];
    var obj = NARR.obj[Math.floor(this.rand() * NARR.obj.length)].replace('{{NAME}}', m.name);
    var vpool = dir > 0 ? NARR.verbUp : NARR.verbDn;
    var verb = vpool[Math.floor(this.rand() * vpool.length)];
    var head = cause + '，' + obj + verb + ' {{PCT}}';
    var mood = this.mood ? this.mood.idx : 50;
    var extra = '';
    if (mood < 38 && dir < 0) extra = NARR.fear[Math.floor(this.rand() * NARR.fear.length)];
    else if (mood > 62 && dir > 0) extra = NARR.greed[Math.floor(this.rand() * NARR.greed.length)];
    var tail = NARR.tail[Math.floor(this.rand() * NARR.tail.length)];
    var ctx2 = (ctx && ctx.prev) ? '此前已有类似迹象。' : '';
    var body = head + '。' + subj + '，' + (dir > 0 ? '买盘在等更明确的信号' : '卖盘急于兑现') + '。' + ctx2 + tail + extra;
    return { head: head, body: body };
  };

  /* 占位符回填：模型/叙事引擎只写 {{PCT}}，数字由引擎填 */
  P.fillSlots = function (text, n) {
    return String(text)
      .replace(/\{\{PCT\}\}/g, (Math.abs(n.mag) * 100).toFixed(1))
      .replace(/\{\{CODE\}\}/g, n.code || '')
      .replace(/\{\{NAME\}\}/g, n.codeName || '');
  };

  root.BakerV6 = { installed: true };
})(typeof globalThis !== 'undefined' ? globalThis : this);
