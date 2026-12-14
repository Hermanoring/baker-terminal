/* ══ BAKER v11 · 双轨内核 ═════════════════════════════════════
   事件轨：真实、隐形，只改库存 / 需求 / 产能 / 真值
   新闻轨：滞后、显性、多视角，只改情绪 / 预期溢价
   经营扩展：耐久 · 自动化 · 品质 · 仓储 · 人力 · 长协
   ═══════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var E = root.BakerEngine;
  if (!E) return;
  var P = E.prototype;
  var D = root.BAKER_DATA;
  var D9 = root.BAKER_DATA9 || {};
  var D11 = root.BAKER_DATA11;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function money(n) { return '¥' + Math.round(n || 0).toLocaleString('en-US'); }
  function pick(arr, r) { return arr[Math.min(arr.length - 1, Math.floor(r * arr.length))]; }
  function wpick(arr, r) {
    var total = 0, i;
    for (i = 0; i < arr.length; i++) total += (arr[i].w || 1);
    var x = r * total;
    for (i = 0; i < arr.length; i++) { x -= (arr[i].w || 1); if (x <= 0) return arr[i]; }
    return arr[arr.length - 1];
  }
  function V8D() { return root.BAKER_V8 || { OPS_TYPES: [] }; }
  function typeOf11(type) {
    var list = V8D().OPS_TYPES || [], t = null;
    list.forEach(function (x) { if (x.type === type) t = x; });
    return t;
  }
  var C11 = D11.OPS11_CONST;

  /* ══════════ 1. 初始化 ══════════ */
  P.v11init = function () {
    if (this._v11) return this;
    this._v11 = 1;
    this.v11 = true;
    // 新产线并入全局定义表（engine9 的循环按 BAKER_V8.OPS_TYPES 查找）
    var tbl = V8D().OPS_TYPES || (root.BAKER_V8 = root.BAKER_V8 || { OPS_TYPES: [] }).OPS_TYPES;
    D11.OPS11_NEW.forEach(function (t) {
      var dup = false;
      tbl.forEach(function (x) { if (x.type === t.type) dup = true; });
      if (!dup) tbl.push(t);
    });
    this.hid = this.hid || { evs: [], next: 1, log: [] };
    this.ns = this.ns || { queue: [], stats: { acc: 0, partial: 0, reverse: 0, fake: 0 }, emitted: 0, resolved: 0 };
    if (typeof this.v8init === 'function') this.v8init();
    var o = this.ops;
    if (o) {
      (o.sites || []).forEach(function (s) {
        if (s.cond === undefined) s.cond = 100;
        if (s.auto === undefined) s.auto = 0;
        if (s.qual === undefined) s.qual = 0;
      });
      if (o.staff === undefined) o.staff = 0;
      if (o.morale === undefined) o.morale = C11.MORALE_BASE;
      if (o.storageLv === undefined) o.storageLv = 0;
      if (!o.contracts) o.contracts = [];
      if (!o.halted) o.halted = {};
      if (o.cseq === undefined) o.cseq = 0;
    }
    // 开局铺两条背景事件，让 D01 的情报流不是空的
    if (!this.__v11seed && (this.turn || 1) <= 1 && !this._v11restored) {
      this.__v11seed = 1;
      // 清掉构造函数里由 v6 spawnNews 生成的旧新闻，新闻轨从零开始
      this.news = (this.news || []).filter(function (n) { return n && n.v11; });
      this.spawnHidden(true);
      this.spawnHidden(true);
      var self = this;
      this.hid.evs.forEach(function (ev) {
        var first = self.emitV11News({ evId: ev.id, usedPersp: [] });
        if (self.rand() < 0.7) self.emitV11News({ evId: ev.id, usedPersp: first ? [first.persp] : [] });
      });
    }
    return this;
  };

  /* ══════════ 2. 事件轨（隐形） ══════════ */
  P.spawnHidden = function (force) {
    this.v11init();
    var self = this;
    var md = D.COMMODITIES.map(function (m) { return m.code; });
    // 偏向库存偏离常态的品种：危机更容易发生在绷得最紧的地方
    var weighted = [];
    md.forEach(function (code) {
      var c = self.cm[code];
      var w = 1 + Math.abs((c.inv || 1) - 1) * 3;
      weighted.push({ code: code, w: w });
    });
    var tot = 0; weighted.forEach(function (x) { tot += x.w; });
    var x = this.rand() * tot, code = md[0];
    weighted.forEach(function (it) { x -= it.w; if (x <= 0 && code === md[0]) code = it.code; });
    var kind = wpick(D11.EV_KINDS, this.rand());
    var k = 0.7 + this.rand() * 0.7;
    var ev = {
      id: 'EV-' + pad(this.turn, 2) + '-' + pad(this.hid.next++, 3),
      turn: this.turn, code: code, kind: kind.k, name: kind.name, cat: kind.cat,
      dir: kind.dir, mag: kind.mag * k, dur: kind.dur,
      fx: { inv: (kind.fx.inv || 0) * k, demand: (kind.fx.demand || 0) * k, cap: (kind.fx.cap || 0) * k, truth: (kind.fx.truth || 0) * k },
      appliedTurns: 0, sched: 0
    };
    this.hid.evs.push(ev);
    this.hid.log.push({ turn: this.turn, id: ev.id, code: code, kind: kind.name, dir: ev.dir, mag: ev.mag });
    if (this.hid.log.length > 120) this.hid.log.shift();
    return ev;
  };

  P.stepHidden = function () {
    this.v11init();
    var self = this;
    this.hid.evs.forEach(function (ev) {
      if (self.turn < ev.turn || self.turn > ev.turn + ev.dur) return;
      var c = self.cm[ev.code];
      if (!c) return;
      if (ev.fx.inv) c.inv = clamp((c.inv || 1) + ev.fx.inv, 0.35, 2.6);
      if (ev.fx.demand && self.macro) self.macro.demand = clamp(self.macro.demand + ev.fx.demand, 20, 85);
      if (ev.fx.truth) c.truth *= (1 + ev.fx.truth);
      ev.appliedTurns += 1;
    });
    if (!this.hid.evs.length || this.rand() < 0.55) this.spawnHidden(true);
    this.hid.evs = this.hid.evs.filter(function (e) { return e.turn + e.dur >= self.turn - 6; });
  };

  /* 事件对产能的即时压制（供经营面板使用） */
  P.capMod = function (code) {
    this.v11init();
    var m = 0, t = this.turn;
    this.hid.evs.forEach(function (ev) {
      if (ev.code === code && t >= ev.turn && t <= ev.turn + ev.dur) m += (ev.fx.cap || 0);
    });
    return clamp(1 + m, 0.45, 1.6);
  };

  /* 隐形信号：只给「紧张 / 宽松」的定性，不给方向与幅度 */
  P.signals = function () {
    this.v11init();
    var self = this, out = {};
    D.COMMODITIES.forEach(function (m) {
      var c = self.cm[m.code] || {};
      var inv = c.inv || 1;
      var dem = (self.macro ? self.macro.demand : 50) - 50;
      var cap = self.capMod(m.code);
      var tags = [];
      var pool = D11.SIGNAL_TEXT;
      if (inv < 0.9) tags.push(pick(pool.tight, self.rand()));
      if (inv > 1.15) tags.push(pick(pool.loose, self.rand()));
      if (dem > 2) tags.push(pick(pool.demandUp, self.rand()));
      if (dem < -2) tags.push(pick(pool.demandDown, self.rand()));
      if (cap < 0.95) tags.push('产区作业面不稳定');
      out[m.code] = {
        inv: Math.round(inv * 100) / 100,
        invBar: clamp((inv - 0.4) / 1.8, 0.02, 1),
        dem: Math.round(dem * 10) / 10,
        cap: Math.round(cap * 100) / 100,
        tags: tags
      };
    });
    return out;
  };

  /* 渠道够高时，能看到「模糊事件」的数量与板块，不给具体结论 */
  P.hidDigest = function () {
    this.v11init();
    var lv = (this.channels && this.channels.lv) || 1;
    if (lv < 3) return { lv: lv, items: [] };
    var self = this, items = [];
    this.hid.evs.forEach(function (ev) {
      if (self.turn > ev.turn + ev.dur + 1) return;
      var c = self.cm[ev.code];
      var nm = c ? c.name : ev.code;
      var blur = lv >= 4 ? ev.name : (ev.cat + '类异常');
      items.push({
        id: ev.id, code: ev.code, name: nm,
        text: lv >= 4 ? (nm + '：' + blur + '，已持续 ' + Math.max(1, self.turn - ev.turn + 1) + ' 回合')
                      : (nm + ' 出现了' + blur + '，方向未明')
      });
    });
    return { lv: lv, items: items.slice(0, 6) };
  };

  /* ══════════ 3. 新闻轨（显性，滞后，多视角） ══════════ */
  var FAKE_HEADS = [
    '{name}被曝出现大规模交割违约，交易所已介入',
    '传{name}龙头厂商资金链断裂，供应商停止发货',
    '{name}被列入限制清单，跨境结算通道或将关闭',
    '内部文件流出：{name}库存数据涉嫌系统性造假',
    '{name}产区传出群体性中毒事件，作业区全面封闭'
  ];
  var FAKE_BODY = [
    '据称有内部文件与现场照片流出，但本社未能获得独立验证。',
    '多方转述同一说法，源头指向一名不愿具名的中层人员。',
    '消息在盘间快速传播，相关方暂未回应置评请求。'
  ];

  P.classifyNews = function (srcKey) {
    var mix = D11.MIX[srcKey] || D11.MIX.DEFAULT;
    var r = this.rand();
    if (r < mix.acc) return 'acc';
    if (r < mix.acc + mix.partial) return 'partial';
    if (r < mix.acc + mix.partial + mix.reverse) return 'reverse';
    return 'fake';
  };

  P.perspectiveOf = function (srcKey, used) {
    var pool = D11.PERSPECTIVES.filter(function (p) {
      return (!used || used.indexOf(p.k) < 0) && p.srcs.indexOf(srcKey) >= 0;
    });
    if (!pool.length) pool = D11.PERSPECTIVES.filter(function (p) { return !used || used.indexOf(p.k) < 0; });
    return wpick(pool.length ? pool : D11.PERSPECTIVES, this.rand());
  };

  P.emitV11News = function (q) {
    this.v11init();
    var self = this;
    var ev = null, i;
    for (i = 0; i < this.hid.evs.length; i++) if (this.hid.evs[i].id === q.evId) ev = this.hid.evs[i];
    var code, nm, dir, mag, kindName, cat;
    if (ev) {
      code = ev.code; dir = ev.dir; mag = ev.mag;
      kindName = ev.name; cat = ev.cat;
    } else {
      // 无中生有：没有底层事件
      code = D.COMMODITIES[Math.floor(this.rand() * D.COMMODITIES.length)].code;
      dir = this.rand() < 0.5 ? 1 : -1;
      mag = 0.04 + this.rand() * 0.05;
      kindName = '传闻'; cat = '传闻';
    }
    var c = this.cm[code];
    nm = c ? c.name : code;

    var srcsPool = Object.keys(D.SOURCES).filter(function (k) {
      var s = D.SOURCES[k];
      return s.ex === '*' || s.ex === code.split('.')[0];
    });
    var srcKey = srcsPool[Math.floor(this.rand() * srcsPool.length)] || 'AA';
    var persp = this.perspectiveOf(srcKey, q.usedPersp || []);
    // 视角优先选择与信源匹配的，再决定准确性
    var cls = this.classifyNews(srcKey);
    if (!ev) cls = 'fake';

    var head, body;
    if (cls === 'fake') {
      head = pick(FAKE_HEADS, this.rand()).replace('{name}', nm);
      body = persp.lead + pick(FAKE_BODY, this.rand()) + persp.tail;
      dir = dir; // 保持随机方向
      mag = 0.035 + this.rand() * 0.055;
    } else {
      var kd = D11.EV_KINDS.filter(function (x) { return x.k === ev.kind; })[0] || D11.EV_KINDS[0];
      var up = (dir > 0);
      var t = kd.t[up ? 'up' : 'down'];
      if (!t) t = (up ? kd.t.up : kd.t.down) || (up ? '{name}供给端出现变化' : '{name}需求端出现变化');
      var b = kd.b[up ? 'up' : 'down'] || '';
      head = '【' + persp.name + '】' + t.replace('{name}', nm);
      if (cls === 'partial') mag *= D11.CLS.partial.magK;
      if (cls === 'reverse') { dir = -dir; mag *= D11.CLS.reverse.magK; }
      body = persp.lead + b + D11.CLS[cls].cTail + persp.tail;
    }

    var cred = c ? clamp((D.SOURCES[srcKey] ? D.SOURCES[srcKey].truth : 0.7) + (this.rand() - 0.5) * 0.14, 0.15, 0.95) : 0.6;
    var truthy = (cls !== 'fake' && cls !== 'reverse') && !!ev;
    var n = {
      id: 'NW-' + pad(this.turn, 2) + '-' + pad(++this.seq.news, 4),
      code: code, codeName: nm, src: srcKey, cat: cat, dir: dir, mag: mag,
      cred: cred, pTrue: truthy ? 0.62 : 0.38, truthy: truthy,
      turn: this.turn, onset: this.turn + 999, resolved: false, status: '待证实',
      hidden: false, publicizedTurn: this.turn, checks: [], verify: null,
      headline: head, body: body, tags: [], tpl: cat, voice: srcKey,
      v11: 1, evId: ev ? ev.id : null, persp: persp.k, perspName: persp.name,
      cls: cls, lagResolve: this.turn + 3 + Math.floor(this.rand() * 3)
    };
    n.tags = ['#标的:' + code, '#信源:' + srcKey, '#类型:' + cat, '#状态:待证实'];
    n.onsetDisp = n.lagResolve;
    this.news.unshift(n);
    this.ns.emitted++;
    this.ns.stats[cls] = (this.ns.stats[cls] || 0) + 1;
    // 只改情绪：短期脉冲，随后按 sentTick 自然衰减
    var mk = this.mode === 'multi' ? 0.85 : 1.0;
    if (c) c.sent = (c.sent || 0) + dir * mag * 0.9 * mk;
    if (this.mood) this.mood.idx = clamp(this.mood.idx + dir * mag * 14 * mk, 5, 95);
    this.pushLog('新闻：' + head);
    return n;
  };

  P.queueNews = function () {
    this.v11init();
    var self = this;
    this.hid.evs.forEach(function (ev) {
      if (self.turn > ev.turn || self.turn - ev.turn > 2 || ev.sched) return;
      ev.sched = 1;
      if (self.rand() < 0.88) {
        var cnt = self.rand() < 0.45 ? 2 : 1;
        var used = [];
        for (var i = 0; i < cnt; i++) {
          self.ns.queue.push({ due: self.turn + 1 + Math.floor(self.rand() * 3), evId: ev.id, usedPersp: used.slice() });
        }
      }
    });
    if (this.rand() < 0.15) {
      this.ns.queue.push({ due: this.turn + 1 + Math.floor(this.rand() * 3), evId: null, usedPersp: [] });
    }
  };

  P.emitQueued = function () {
    this.v11init();
    var self = this;
    this.ns.queue.slice().forEach(function (q) {
      if (q.due > self.turn) return;
      self.ns.queue.splice(self.ns.queue.indexOf(q), 1);
      self.emitV11News(q);
    });
  };

  P.resolveV11News = function () {
    this.v11init();
    var self = this;
    this.news.forEach(function (n) {
      if (!n.v11 || n.resolved) return;
      if (self.turn < n.lagResolve) return;
      n.resolved = true;
      var c = self.cm[n.code];
      if (n.truthy) {
        n.status = '已证实';
        if (self.mood) self.mood.idx = clamp(self.mood.idx + n.mag * 4, 5, 95);
      } else {
        n.status = '已证伪';
        if (c) c.sent = (c.sent || 0) - n.dir * n.mag * 0.55;
        if (self.mood) self.mood.idx = clamp(self.mood.idx - n.mag * 10, 5, 95);
      }
      var st = self.srcStat[n.src] || (self.srcStat[n.src] = { hit: 9, total: 18 });
      st.total += 1;
      if (n.truthy) st.hit += 1;
      self.ns.resolved++;
      self.pushLog(n.id + (n.truthy ? ' 证实：' : ' 证伪：') + n.headline);
      if (self.addArchive) {
        self.addArchive('news', n.id, n.code, (n.truthy ? '【证实】' : '【证伪】') + n.headline,
          n.tags, { result: n.truthy, persp: n.persp, cls: n.cls });
      }
    });
  };

  /* 新闻轨统计（给 UI 的「信源画像」） */
  P.newsStats = function () {
    this.v11init();
    var s = this.ns.stats, tot = 0, i;
    Object.keys(s).forEach(function (k) { tot += s[k]; });
    return { stats: s, total: tot, emitted: this.ns.emitted, resolved: this.ns.resolved, queued: this.ns.queue.length };
  };

  /* ══════════ 4. 经营扩展 ══════════ */
  P.storageCap = function () { this.v11init(); return C11.STORAGE_BASE + (this.ops.storageLv || 0) * C11.STORAGE_STEP; };

  P.invTotal = function () {
    var o = this.ops || {}, tot = 0;
    Object.keys(o.inv || {}).forEach(function (k) { tot += o.inv[k] || 0; });
    return tot;
  };

  P.staffNeed = function () {
    this.v11init();
    var need = 0;
    (this.ops.sites || []).forEach(function (s) {
      var t = typeOf11(s.type);
      if (!t) return;
      need += t.labor * s.lv * Math.pow(C11.AUTO_LABOR, s.auto || 0);
    });
    return Math.round(need);
  };

  P.ops11Repair = function (id) {
    this.v11init();
    var s = null;
    this.ops.sites.forEach(function (x) { if (x.id === id) s = x; });
    if (!s) return { ok: false, msg: '设施不存在' };
    if (s.cond >= 99.5) return { ok: false, msg: '该设施状态良好，无需检修' };
    var cost = D11.OPS11_UP.repair.costOf(100 - s.cond);
    if (this.cash < cost) return { ok: false, msg: '资金库不足，检修需 ' + money(cost) };
    this.cash -= cost;
    s.cond = 100;
    this.pushLog('检修完成 ' + s.id + '（' + money(cost) + '）');
    return { ok: true, msg: s.id + ' 已恢复至最佳状态' };
  };

  P.ops11Auto = function (id) {
    this.v11init();
    var s = null;
    this.ops.sites.forEach(function (x) { if (x.id === id) s = x; });
    if (!s) return { ok: false, msg: '设施不存在' };
    var lv = s.auto || 0;
    if (lv >= 3) return { ok: false, msg: '自动化已是满级' };
    var cost = D11.OPS11_UP.auto.cost[lv + 1];
    if (this.cash < cost) return { ok: false, msg: '资金库不足，升级需 ' + money(cost) };
    this.cash -= cost;
    s.auto = lv + 1;
    this.pushLog('自动化升级 ' + s.id + ' → ' + s.auto + ' 级');
    return { ok: true, msg: s.id + ' 自动化 ' + s.auto + ' 级（人力需求降低）' };
  };

  P.ops11Qual = function (id) {
    this.v11init();
    var s = null;
    this.ops.sites.forEach(function (x) { if (x.id === id) s = x; });
    if (!s) return { ok: false, msg: '设施不存在' };
    var lv = s.qual || 0;
    if (lv >= 3) return { ok: false, msg: '品质已是满级' };
    var cost = D11.OPS11_UP.qual.cost[lv + 1];
    if (this.cash < cost) return { ok: false, msg: '资金库不足，升级需 ' + money(cost) };
    this.cash -= cost;
    s.qual = lv + 1;
    this.pushLog('品质工艺升级 ' + s.id + ' → ' + s.qual + ' 级');
    return { ok: true, msg: s.id + ' 品质 ' + s.qual + ' 级（售价 +' + Math.round(s.qual * C11.QUAL_PRICE * 100) + '%）' };
  };

  P.ops11Storage = function () {
    this.v11init();
    var lv = this.ops.storageLv || 0;
    if (lv >= 3) return { ok: false, msg: '仓储已是上限' };
    var cost = D11.OPS11_UP.storage.cost[lv + 1];
    if (this.cash < cost) return { ok: false, msg: '资金库不足，扩容需 ' + money(cost) };
    this.cash -= cost;
    this.ops.storageLv = lv + 1;
    this.pushLog('仓储扩容 → ' + this.ops.storageLv + ' 级（容量 ' + this.storageCap() + '）');
    return { ok: true, msg: '仓储升至 ' + this.ops.storageLv + ' 级，容量 ' + this.storageCap() };
  };

  P.ops11Hire = function (n) {
    this.v11init();
    n = Math.max(1, Math.min(50, n || 1));
    var cost = D11.OPS11_UP.staff.cost * n;
    if (this.cash < cost) return { ok: false, msg: '资金库不足，招募需 ' + money(cost) };
    this.cash -= cost;
    this.ops.staff = (this.ops.staff || 0) + n;
    this.pushLog('招募工人 ' + n + ' 人（' + money(cost) + '）');
    return { ok: true, msg: '新增 ' + n + ' 名工人' };
  };

  P.ops11Fire = function (n) {
    this.v11init();
    n = Math.max(1, n || 1);
    var before = this.ops.staff || 0;
    this.ops.staff = Math.max(0, before - n);
    this.ops.morale = clamp((this.ops.morale || 72) - 1.5 * Math.min(n, before), 20, 100);
    return { ok: true, msg: '裁撤 ' + Math.min(n, before) + ' 人，士气下滑' };
  };

  P.ops11Contract = function (code, qty, turns) {
    this.v11init();
    var c = this.cm[code];
    if (!c) return { ok: false, msg: '标的无效' };
    qty = Math.max(1, Math.round(qty || 0));
    turns = Math.max(3, Math.min(20, Math.round(turns || 8)));
    var px = c.spot * (1 + C11.CONTRACT_PREMIUM);
    var ct = { id: 'CT-' + pad(++this.ops.cseq, 2), code: code, name: c.name, qty: qty, px: px, left: turns };
    this.ops.contracts.push(ct);
    this.pushLog('签订长协 ' + ct.id + '：' + c.name + ' ' + qty + '/回合 × ' + turns + ' 回合，价 ' + px.toFixed(2));
    return { ok: true, msg: '长协 ' + ct.id + ' 已生效（' + money(px * qty) + '/回合）' };
  };

  P.ops11CancelContract = function (id) {
    this.v11init();
    var ct = null, self = this;
    this.ops.contracts.forEach(function (x) { if (x.id === id) ct = x; });
    if (!ct) return { ok: false, msg: '合约不存在' };
    var fee = ct.px * ct.qty * 0.05;
    this.cash -= fee;
    this.ops.contracts = this.ops.contracts.filter(function (x) { return x.id !== id; });
    this.ops.morale = clamp((this.ops.morale || 72) - 4, 20, 100);
    return { ok: true, msg: '已解约 ' + id + '，违约金 ' + money(fee) };
  };

  P.ops11SellInv = function (code, qty) {
    this.v11init();
    var o = this.ops, have = o.inv[code] || 0;
    qty = Math.min(have, qty || 0);
    if (qty <= 0.01) return { ok: false, msg: '库存不足' };
    var px = this.cm[code] ? this.cm[code].spot : 0;
    o.inv[code] = have - qty;
    this.cash += qty * px * 0.985;
    if (this.pressureDelta) this.pressureDelta(code, -qty);
    this.pushLog('抛售库存 ' + code + ' ' + qty.toFixed(1) + ' → ' + money(qty * px * 0.985));
    return { ok: true, msg: '已售出 ' + qty.toFixed(1) + ' 单位' };
  };

  /* 新建设施时补齐 v11 字段（engine9 的 opsBuild 只写基础字段） */
  var baseBuild11 = P.opsBuild;
  P.opsBuild = function (type) {
    this.v11init();
    var r = baseBuild11.apply(this, arguments);
    if (r && r.ok) {
      (this.ops.sites || []).forEach(function (s) {
        if (s.cond === undefined) s.cond = 100;
        if (s.auto === undefined) s.auto = 0;
        if (s.qual === undefined) s.qual = 0;
      });
    }
    return r;
  };

  /* 经营日结（覆盖 engine9 版本，加入耐久 / 人力 / 品质 / 仓储 / 长协） */
  P.opsAdvance = function () {
    this.v11init();
    if (typeof this.v9init === 'function') this.v9init();
    var self = this, o = this.ops, op = this.op2 || {};
    var rep = { revenue: 0, cost: 0, lines: [], coin: 0, press: {}, done: [], broken: [], items: [] };
    if (op.debt > 0 && D9.LEV_RATE) {
      var it = op.debt * D9.LEV_RATE;
      o.cost += it; rep.cost += it; op.debt -= Math.min(op.debt, it * 0.4);
      rep.items.push({ id: '_fin', name: '财务费用', product: null, revenue: 0, cost: it, inCost: 0, fixed: it, made: 0, outQty: 0, sold: 0, halted: false, overflow: 0 });
    }
    if (!o.sites.length) {
      o.lastReport = rep; this.supply = {};
      o.morale = clamp((o.morale || 72) + 0.5, 20, 100);
      return rep;
    }

    var pw = this.opsPower();
    var ratio = pw.need ? Math.min(1, pw.supply / pw.need) : 1;
    var need = this.staffNeed();
    var staffRatio = need > 0 ? clamp((o.staff || 0) / need, 0.25, 1.6) : 1;
    var moraleK = 0.75 + ((o.morale || 72) / 100) * 0.45;
    var eff = (0.55 + 0.45 * ratio) * (1 + 0.06 * this.opsRnd()) * (op.util || 1) *
      clamp(staffRatio, 0.3, 1.15) * moraleK;
    var demand = (this.chain && typeof this.chain.demand === 'number') ? this.chain.demand : 50;
    var demandMul = 0.85 + (demand - 50) * 0.004;
    var wageMul = (op.util || 1) > 1 ? 1 + ((op.util || 1) - 1) * (D9.OVERWORK || 0.6) : 1 - (1 - (op.util || 1)) * (D9.IDLE_SAVE || 0.5);

    // 长协交付
    var deliver = {};
    (o.contracts || []).forEach(function (ct) { deliver[ct.code] = deliver[ct.code] || []; deliver[ct.code].push(ct); });

    o.sites.forEach(function (s) {
      if (s.ready && s.ready > self.turn) return;
      var t = typeOf11(s.type);
      if (!t) return;
      var it = {
        id: s.id, name: t.name, product: (t.out && t.out.code) || (t.coin ? 'COIN.SRC' : null),
        made: 0, outQty: 0, sold: 0, revenue: 0, cost: 0, inCost: 0, fixed: 0,
        halted: false, overflow: 0, qual: s.qual || 0
      };
      rep.items.push(it);
      var BAL14 = root.BAKER_BAL14 || {};                                // v14 平衡杠杆
      var inD = (BAL14.inDiscount && BAL14.inDiscount[t.type]) || 1;     // 原料长协折扣
      var vaK = (BAL14.va && BAL14.va[t.type]) || 1;                     // 加工附加值
      var ck14 = BAL14.coinScale || 1;                                   // 数据中心产出系数

      // 耐久：损耗 → 停机 → 检修
      s.cond = clamp((s.cond === undefined ? 100 : s.cond) - C11.COND_DECAY * (1 + 0.15 * (s.lv - 1)), 0, 100);
      var condK = 0.45 + 0.55 * (s.cond / 100);
      var halted = false;
      if (s.cond < C11.COND_HALT && self.rand() < C11.HALT_CHANCE) { halted = true; rep.broken.push(s.id + ' ' + t.name); }

      var autoK = 1 + (s.auto || 0) * C11.AUTO_EFF;
      var wage = t.labor * s.lv * Math.pow(C11.AUTO_LABOR, s.auto || 0) * (D9.WAGE9 || 26) * wageMul;
      var powerCost = (t.power > 0 ? t.power * s.lv * (D9.POWER_PRICE || 9) : 0);
      var maint = t.cost * (D9.MAINT_RATE || 0.004) * s.lv;
      var fixed = wage + powerCost + maint;
      rep.cost += fixed; o.cost += fixed;
      it.fixed += fixed; it.cost += fixed;

      if (halted) {
        it.halted = true; rep.lines.push(t.name + ' 停机检修（耐久 ' + Math.round(s.cond) + '%）'); return; }

      if (t.coin) {
        var q = t.coin * s.lv * eff * condK * C11.OUT_SCALE * ck14;
        if (self.coins && self.coins[0]) {
          var pc = self.coins[0].price;
          var cashIn = q * pc * (1 - 0.002);
          self.cash += cashIn; o.revenue += cashIn; rep.revenue += cashIn; rep.coin += q;
          it.made += q; it.outQty += q; it.sold += q; it.revenue += cashIn;
          self.coins[0].price *= (1 - Math.min(0.02, q * 0.00004));
          rep.lines.push(t.name + ' 产出 SRC ' + q.toFixed(2) + ' → ' + money(cashIn));
        }
        return;
      }
      if (!t.out) return;

      var capMod = self.capMod ? self.capMod(t.out.code) : 1;
      var made = t.cap * s.lv * eff * condK * autoK * demandMul * capMod * C11.OUT_SCALE;
      it.made = made;
      var can = made;
      Object.keys(t.inp || {}).forEach(function (code) {
        var needIn = t.inp[code] * made;
        var have = o.inv[code] || 0;
        var buy = Math.max(0, needIn - have);
        var px = (self.cm[code] ? self.cm[code].spot : 0) * 1.004 * inD;
        if (buy > 0 && self.cash >= buy * px) {
          self.cash -= buy * px; o.cost += buy * px; rep.cost += buy * px;
          it.inCost += buy * px; it.cost += buy * px;
          if (self.pressureDelta) self.pressureDelta(code, buy * 0.35);
          o.inv[code] = have + buy;
        } else if (buy > 0) {
          can = Math.min(can, have / t.inp[code]);
        }
        o.inv[code] = Math.max(0, (o.inv[code] || 0) - can * t.inp[code]);
      });
      var outQty = can * t.out.qty;
      it.outQty = outQty;
      if (outQty <= 0) { rep.lines.push(t.name + ' 停工（原料不足）'); return; }
      o.inv[t.out.code] = (o.inv[t.out.code] || 0) + outQty;

      var qualK = 1 + (s.qual || 0) * C11.QUAL_PRICE;
      // 长协优先交付
      var list = deliver[t.out.code] || [];
      var left = outQty;
      list.forEach(function (ct) {
        if (ct.left <= 0 || left <= 0.01) return;
        var d = Math.min(ct.left <= 0 ? 0 : left, ct.qty, o.inv[ct.code] || 0);
        if (d <= 0.01) {
          var pen = ct.px * ct.qty * C11.CONTRACT_PENALTY;
          self.cash -= pen; o.cost += pen; rep.cost += pen;
          it.cost += pen;
          o.morale = clamp((o.morale || 72) - 3, 20, 100);
          rep.lines.push('长协 ' + ct.id + ' 违约，罚金 ' + money(pen));
          ct.left -= 1;
          return;
        }
        o.inv[ct.code] -= d;
        var cash2 = d * ct.px * qualK;
        self.cash += cash2; o.revenue += cash2; rep.revenue += cash2;
        it.revenue += cash2; it.sold += d;
        left -= d;
        ct.left -= 1;
        rep.lines.push('长协 ' + ct.id + ' 交付 ' + d.toFixed(1) + ' → ' + money(cash2));
      });
      o.contracts = (o.contracts || []).filter(function (ct) { return ct.left > 0; });

      if (op.mode === 'hold') { rep.lines.push(t.name + ' 入库 ' + outQty.toFixed(1) + ' 待涨'); return; }
      var sellQty = left;
      if (sellQty <= 0.01) return;
      var px2 = op.mode === 'contract' && op.contractPx ? (op.contractPx[t.out.code] || self.opsRealPrice(t.out.code, sellQty))
                                                       : self.opsRealPrice(t.out.code, sellQty);
      px2 *= qualK * vaK;
      var cashIn2 = sellQty * px2;
      self.cash += cashIn2;
      o.revenue += cashIn2; rep.revenue += cashIn2;
      it.revenue += cashIn2; it.sold += sellQty;
      o.inv[t.out.code] = Math.max(0, (o.inv[t.out.code] || 0) - sellQty);
      if (self.pressureDelta) {
        var imp = self.pressureDelta(t.out.code, -sellQty);
        rep.press[t.out.code] = (rep.press[t.out.code] || 0) + sellQty;
        rep.lines.push(t.name + ' ' + sellQty.toFixed(1) + ' → ' + money(cashIn2) + '（压价 ' + (imp * 100).toFixed(1) + '%）');
      } else {
        rep.lines.push(t.name + ' ' + sellQty.toFixed(1) + ' → ' + money(cashIn2));
      }
      o.sold[t.out.code] = (o.sold[t.out.code] || 0) + sellQty;
    });

    // 超仓折价抛售：库存超过仓容的部分自动清仓
    var cap = this.storageCap(), tot = this.invTotal();
    if (tot > cap) {
      var over = tot - cap;
      Object.keys(o.inv).forEach(function (code) {
        if (over <= 0.01) return;
        var q = Math.min(o.inv[code], over);
        if (q <= 0.01) return;
        var sp = self.cm[code] ? self.cm[code].spot : 0;
        var cash3 = q * sp * (1 - C11.OVERFLOW_DISCOUNT);
        self.cash += cash3; o.revenue += cash3; rep.revenue += cash3;
        rep.items.push({ id: '_ov_' + code, name: '超仓清货', product: code, revenue: cash3, cost: 0, inCost: 0, fixed: 0, made: 0, outQty: 0, sold: q, halted: false, overflow: q });
        o.inv[code] -= q; over -= q;
        rep.lines.push('超仓清货 ' + code + ' ' + q.toFixed(1) + ' → ' + money(cash3));
      });
    }

    // 士气：盈利与满编改善，缺编恶化
    var shortStaff = need > 0 && (o.staff || 0) < need;
    o.morale = clamp((o.morale || 72) + (rep.revenue > rep.cost ? 1.2 : -1.0) - (shortStaff ? 2.2 : 0), 20, 100);
    // 缺编时自动补员：留出 2000 现金缓冲，每回合最多招 10 人，按财力封顶
    var unitCost = D11.OPS11_UP.staff.cost;
    var afford = Math.floor(Math.max(0, this.cash - 2000) / unitCost);
    var hire = Math.min(need - (o.staff || 0), 10, afford);
    if (hire > 0) {
      var hc = hire * unitCost;
      this.cash -= hc; o.staff += hire; o.cost += hc; rep.cost += hc;
      rep.items.push({ id: '_staff', name: '补员 ' + hire + ' 人', product: null, revenue: 0, cost: hc, inCost: 0, fixed: hc, made: 0, outQty: 0, sold: 0, halted: false, overflow: 0 });
      rep.lines.push('自动补员 ' + hire + ' 人');
    }

    var big = null;
    Object.keys(rep.press).forEach(function (k) {
      var capM = self.mcap[k] || 5000;
      if (rep.press[k] / capM > 0.10) big = k;
    });
    if (big && this.rand() < 0.5 && this.emitOpsNews) {
      var nm = this.cm[big] ? this.cm[big].name : big;
      this.emitOpsNews('供需失衡', big, -1, 0.02, '终末地工业' + nm + '出货量激增，市场担忧短期供给过剩');
    }

    o.profit += rep.revenue - rep.cost;
    o.lastReport = rep;
    this.supply = rep.press;
    this.pushLog('经营日结：收入 ' + money(rep.revenue) + ' · 成本 ' + money(rep.cost)
      + ' · 净 ' + money(rep.revenue - rep.cost) + (rep.broken.length ? ' · ⚠ ' + rep.broken.length + ' 条线停机' : ''));
    return rep;
  };

  /* ══════════ 5. 推进链路 ══════════ */
  var baseAdvance11 = P.advance;
  P.advance = function () {
    this.v11init();
    var r = baseAdvance11.call(this);
    if (!r || !r.ok || r.done) return r;
    this.stepHidden();
    this.queueNews();
    this.emitQueued();
    this.resolveV11News();
    return r;
  };

  /* 关闭 v6 的纯随机新闻：v11 的新闻全部由事件轨驱动 */
  var baseSpawn11 = P.spawnNews;
  P.spawnNews = function (count) {
    // v11：新闻全部由「事件轨」驱动，停用 v6 的纯随机新闻生成
    return [];
  };

  /* ══════════ 6. 存档 ══════════ */
  var baseSer11 = P.serialize;
  P.serialize = function () {
    this.v11init();
    var s = baseSer11.call(this);
    try {
      var o = JSON.parse(s);
      o.__v = 11;
      o.hid = this.hid; o.ns = this.ns; o.v11 = 1;
      return JSON.stringify(o);
    } catch (e) { return s; }
  };

  var baseFrom11 = E.fromJSON;
  E.fromJSON = function (js) {
    var d = typeof js === 'string' ? JSON.parse(js) : js;
    var e = baseFrom11.apply(E, arguments);
    if (!e || !d) return e;
    e._v11 = 1;
    e.v11 = true;
    e._v11restored = 1;
    e.hid = d.hid || { evs: [], next: 1, log: [] };
    e.ns = d.ns || { queue: [], stats: { acc: 0, partial: 0, reverse: 0, fake: 0 }, emitted: 0, resolved: 0 };
    if (!e.ns.queue) e.ns.queue = [];
    if (!e.ns.stats) e.ns.stats = { acc: 0, partial: 0, reverse: 0, fake: 0 };
    if (e.ops) {
      (e.ops.sites || []).forEach(function (s) {
        if (s.cond === undefined) s.cond = 100;
        if (s.auto === undefined) s.auto = 0;
        if (s.qual === undefined) s.qual = 0;
      });
      if (e.ops.staff === undefined) e.ops.staff = 0;
      if (e.ops.morale === undefined) e.ops.morale = 72;
      if (e.ops.storageLv === undefined) e.ops.storageLv = 0;
      if (!e.ops.contracts) e.ops.contracts = [];
      if (!e.ops.halted) e.ops.halted = {};
      if (e.ops.cseq === undefined) e.ops.cseq = 0;
    }
    return e;
  };
  /* ══════════ 7. 净值口径：把厂区按净值 60% 计入 ══════════ */
  var baseEquity11 = P.equity;
  P.equity = function () {
    var v = baseEquity11.apply(this, arguments);
    var o = this.ops;
    if (o && o.sites) {
      var book = 0;
      o.sites.forEach(function (s) {
        var t = typeOf11(s.type);
        if (!t) return;
        var k = s.cond === undefined ? 1 : Math.max(0.2, s.cond / 100);
        book += t.cost * k;
      });
      v += book * 0.6;
    }
    return v;
  };
})(typeof window !== 'undefined' ? window : globalThis);
