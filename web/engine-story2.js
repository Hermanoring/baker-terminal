/* Baker Terminal · 剧情模式 2.0 · 叙事引擎
 * 只负责：状态（暗线/负债/旗标）、场景筛选、选择执行（真实落地）、结局判定。
 * 不碰 DOM，可在 node 里直接跑测试。
 */
(function (root) {
  'use strict';

  var CODES = {
    fut: ['TSE.GLD', 'TSE.DEV', 'TSE.ORG', 'TSE.TUR', 'TPE.ING', 'TPE.PRS', 'TPE.IRN', 'TPE.PLY'],
    stk: ['RHODES', 'LONGMEN', 'RHINE', 'PENG', 'ENDF', 'KHONGSHAN', 'URSUS', 'KAZI']
  };

  function num(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function pad2(n) { n = Math.round(num(n)); return (n < 0 ? '-' : '') + (Math.abs(n) < 10 ? '0' : '') + Math.abs(n); }
  function money(n) {
    var v = Math.round(num(n));
    return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('en-US');
  }

  /* 失败回报：msg 给人看全文，why 给界面判定用（apply 会把第一个失败的 why 挂到返回值上）。
   * 这样 UI 不必再猜 notes 里的字符串。 */
  function bad(msg, why) { return { ok: false, msg: msg, why: why || msg }; }

  /* 保证金口径：与 engine.js 的成交校验一致（trade(): notional = price * lots * UNIT，
   * margin = notional * MARGIN；常量 MARGIN = 0.12、UNIT = 10，并挂在 window.BakerConst 上）。
   * 这里优先读引擎实例 / BakerConst 上的值，读不到才退回写死的默认值。 */
  var UNIT_DEF = 10;
  var MARGIN_DEF = 0.12;
  var STOCK_UNIT_DEF = 100;
  var STOCK_MARGIN_DEF = 0.5;

  function codeKey(code) {
    return String(code == null ? '' : code).replace(/-D\d+$/, '');
  }

  /* 现价：期货取 E.cm[code].spot，股票取 E.stk[code].price */
  function pxOf(E, code) {
    var c = codeKey(code);
    var m = E && E.cm && E.cm[c];
    if (m) return num(m.spot) > 0 ? num(m.spot) : num(m.prevSpot);
    var k = c.indexOf('STK.') === 0 ? c.slice(4) : c;
    var s = E && E.stk && E.stk[k];
    if (s) return num(s.price);
    return 0;
  }

  /* 一手要占多少保证金 = price * UNIT * MARGIN */
  function perLotMargin(E, code) {
    var px = pxOf(E, code);
    if (!(px > 0)) return 0;
    var C = root.BakerConst || {};
    var c = codeKey(code);
    var isStk = !(E && E.cm && E.cm[c]) && !!(E && E.stk && E.stk[c.indexOf('STK.') === 0 ? c.slice(4) : c]);
    var unit = isStk ? (num(C.STOCK_UNIT) || STOCK_UNIT_DEF) : (num(E && E.UNIT) || num(C.UNIT) || UNIT_DEF);
    var mg = isStk ? (num(C.STOCK_MARGIN) || STOCK_MARGIN_DEF) : (num(E && E.MARGIN) || num(C.MARGIN) || MARGIN_DEF);
    return px * unit * mg;
  }

  /* 可用现金（= 还能拿来开新仓的保证金）。
   * 口径说明：engine.js 开仓时已经把保证金从 this.cash 里扣走（trade(): this.cash -= margin + fee，
   * 平仓 settlePos 时再退回），所以 E.cash 本身就是「扣掉已有保证金占用之后」的可用现金，
   * 不能再减一次 usedMargin()，否则同一笔保证金会被扣两遍、qty 被严重低估。
   * 只有拿不到 E.cash、但拿得到 equity 的引擎上，才用 equity - usedMargin 兜底。 */
  function availOf(E) {
    if (!E) return 0;
    if (typeof E.cash === 'number') return Math.max(0, num(E.cash));
    var eq = 0, used = 0;
    try { eq = typeof E.equity === 'function' ? num(E.equity()) : num(E.equity); } catch (e) { eq = 0; }
    try {
      if (typeof E.usedMargin === 'function') used = num(E.usedMargin());
      else if (typeof E.usedMargin === 'number') used = num(E.usedMargin);
      else if (typeof E.marginUsed === 'function') used = num(E.marginUsed());
      else if (typeof E.marginUsed === 'number') used = num(E.marginUsed);
    } catch (e) { used = 0; }
    return Math.max(0, eq - used);
  }

  var S2 = {
    KEY: 'baker.story2',
    CODES: CODES,

    /* ── 状态 ── */
    blank: function (startId) {
      var D = root.BAKER_STORY2;
      var st = (D && D.starts || []).filter(function (s) { return s.id === startId; })[0]
        || (D && D.starts && D.starts[0]) || { id: 'mortgage', cash: 50000, delta: {} };
      var d = st.delta || {};
      return {
        start: st.id, act: 1, turn0: true,
        rep: num(d.rep), risk: num(d.risk), trust: num(d.trust), clue: num(d.clue),
        debt: num(st.debt), rate: num(st.rate != null ? st.rate : st.debtRate), cash0: num(st.cash),
        flags: {}, seen: {}, shown: {}, log: [], ended: null, last: '',
        dirt: [],
        history: [],
        /* v19.18 目标驱动推进：goals / 解锁 / 事实源 / 节奏锚点全部由引擎持有，UI 只读 */
        goals: [], unlocks: {}, unlockSeen: {}, unlockAct: 0,
        facts: { lots: 0, trades: 0, panels: {}, news: {}, saves: 0 },
        pace: {
          cur: null, lastPopAt: null, enterAt: null, ready: '', block: '',
          autoAct: 0, autoN: 0, lastAutoTurn: null, forced: 0
        }
      };
    },

    ensure: function (E, startId) {
      if (!E) return null;
      if (!E.s2) {
        E.s2 = this.blank(startId);
        var D = root.BAKER_STORY2;
        var st = (D && D.starts || []).filter(function (s) { return s.id === E.s2.start; })[0];
        if (st) {
          if (typeof st.cash === 'number') { E.cash = st.cash; E.startCash = st.cash; }
        }
        if (E.pushLog) E.pushLog('【剧情 2.0】' + (st && st.name || '开局') + '：账上 ' + Math.round(E.cash));
      }
      /* v19.18：旧存档（E.s2 已存在但没有 goals）在这里补齐——视为全解锁、目标全部完成；
       * 新档在这里物化 14 个目标（progress=0），并同步第一幕的解锁面板。 */
      this.goalInit(E);
      this.actSync(E);
      return E.s2;
    },

    debt: function (E) {
      var s = E && E.s2;
      return s ? num(s.debt) : 0;
    },

    /* 当前现金下最多能开几手（期货按保证金口径，不再按现价全额）。
     * 一手占用 = price * UNIT * MARGIN（见 perLotMargin）；可用现金见 availOf()，
     * 那里已经把「已有保证金占用」算进去了（E.cash 本身已扣过占用）。
     * 返回 0 表示没有行情或一手都买不起。 */
    qtyOf: function (E, code) {
      var per = perLotMargin(E, code);
      if (!(per > 0)) return 0;
      return Math.max(0, Math.floor(availOf(E) / per));
    },

    /* 旧名别名：ui-story2.js 里无论写 S2.qty 还是 S2.qtyOf，都指到同一实现 */
    qty: function (E, code) { return S2.qtyOf(E, code); },

    /* 文本占位符渲染：{cash} {eq} {debt} {start} {turn} {spot:CODE} {prev:CODE} {qty:CODE} {goldqty}
     * 与 ui-story2.js 的本地 fmt 同格式，区别只在 qty/goldqty 走保证金口径。
     * UI 把本地 fmt(text,E) 换成 S2.fmt(text,E)，{qty:CODE} 的高估就修掉了。 */
    fmt: function (text, E) {
      return String(text || '').replace(/\{([a-z]+)(?::([A-Za-z0-9.\-]+))?\}/g, function (m, k, code) {
        try {
          var c = code ? codeKey(code) : '';
          if (k === 'cash') return money(E.cash);
          if (k === 'eq') return money(num(E.cash) + (typeof E.positionValue === 'function' ? num(E.positionValue()) : 0));
          if (k === 'debt') return money(S2.debt(E));
          if (k === 'start') return money(E.startCash || E.cash);
          if (k === 'turn') return 'D' + pad2(E.turn);
          if (k === 'spot' && E.cm && E.cm[c]) return money(E.cm[c].spot);
          if (k === 'prev' && E.cm && E.cm[c]) return money(E.cm[c].prevSpot);
          if (k === 'qty' && E.cm && E.cm[c]) return S2.qtyOf(E, c);
          if (k === 'goldqty') return S2.qtyOf(E, 'TSE.GLD');
        } catch (e) { }
        return m;
      });
    },

    /* 每回合：负债计息 + 高风险事件 */
    tick: function (E) {
      var s = this.ensure(E);
      if (!s || s.ended) return null;
      var out = [];
      if (s.debt > 0) {
        var it = Math.round(s.debt * (s.rate || 0.008));
        if (it > 0) { s.debt += it; out.push('负债计息 ' + it); }
      }
      if (s.risk >= 70 && Math.random() < 0.22) {
        var hit = Math.round(num(E.cash) * 0.05);
        E.cash = Math.max(0, num(E.cash) - hit);
        s.risk = clamp(s.risk - 4, 0, 100);
        out.push('风险事件：被抽走 ' + hit);
      }
      if (E.pushLog && out.length) E.pushLog('【剧情 2.0】' + out.join('；'));
      /* v19.18：每推进一回合统一结算一次目标（profit/cash 这类会随行情漂移的进度在这里滚） */
      this.goalSettle(E, 'tick');
      return out;
    },

    /* ── 场景筛选 ── */
    inGuard: function (s, guard) {
      if (!guard) return true;
      for (var k in guard) {
        if (!Object.prototype.hasOwnProperty.call(guard, k)) continue;
        var r = guard[k];
        if (!r || r.length !== 2) continue;
        var v = num(s[k]);
        if (v < r[0] || v > r[1]) return false;
      }
      return true;
    },

    /* 场景条件：既支持 when:{...} 也支持平铺字段（start/flag/notFlag/turn/act/guard） */
    cond: function (sc) {
      var w = (sc && sc.when) || {};
      if (!sc) return {};
      return {
        start: w.start != null ? w.start : sc.start,
        flag: w.flag != null ? w.flag : sc.flag,
        notFlag: w.notFlag != null ? w.notFlag : sc.notFlag,
        turn: w.turn != null ? w.turn : sc.turn,
        act: w.act != null ? w.act : null,
        guard: w.guard != null ? w.guard : sc.guard
      };
    },

    eligible: function (E, sc) {
      var s = E && E.s2;
      if (!s || !sc) return false;
      var w = this.cond(sc);
      if (s.seen[sc.id]) return false;
      if (w.start) {
        if (Array.isArray(w.start)) { if (w.start.indexOf(s.start) < 0) return false; }
        else if (w.start !== s.start) return false;
      }
      if (w.flag && !s.flags[w.flag]) return false;
      if (w.notFlag && s.flags[w.notFlag]) return false;
      if (typeof w.turn === 'number' && num(E.turn) < w.turn) return false;
      if (typeof sc.maxTurn === 'number' && num(E.turn) > sc.maxTurn) return false;
      if (w.act != null && num(sc.act) !== num(w.act)) return false;
      if (!this.inGuard(s, w.guard)) return false;
      return true;
    },

    /* 当前该出现的场景（v19.18 目标驱动版）。
     * 走节点节奏：一个节点只有「前驱节点已放完 + 幕已到 + 本节点目标全部完成 + 距上次自动弹出
     * ≥gap 回合」才可 pick；不满足返回 null（UI 用 S2Goals.blocked() 区分是目标没做完还是节奏没到）。
     * 同一节点内的连播不算「自动弹出」：上一张选完，下一次 pick 返回同节点的下一张，不推回合。
     * 数据里没有 nodes（旧数据 / node 单测桩）时自动退回 pickLegacy()，行为与旧版完全一致。 */
    pick: function (E) {
      var D = root.BAKER_STORY2, s = E && E.s2;
      if (!D || !s) return null;
      var g = this.gate(E);
      if (g.phase === 'legacy') return this.pickLegacy(E);
      if (g.phase === 'scene') { s.pace.ready = ''; s.pace.block = ''; return g.scene; }
      if (g.phase === 'enter' || g.phase === 'force' || g.phase === 'end-node') {
        if (g.phase === 'force') this.goalForce(E, g.node, g.pending);
        if (s.pace.cur !== g.node.id) {
          s.pace.cur = g.node.id;
          s.pace.lastPopAt = num(E.turn);
          s.pace.enterAt = num(E.turn);
          s.pace.ready = '';
          if (num(s.pace.autoAct) !== (num(s.act) || 1)) { s.pace.autoAct = num(s.act) || 1; s.pace.autoN = 0; }
          s.pace.autoN = num(s.pace.autoN) + 1;
          s.pace.lastAutoTurn = num(E.turn);
          if (E.pushLog) E.pushLog('【剧情 2.0】第 ' + (num(s.act) || 1) + ' 幕 · 节点 ' + g.node.id + '（第 ' + num(E.turn) + ' 回合）');
        }
        s.pace.block = '';
        return this.firstInNode(E, g.node) || null;
      }
      s.pace.block = g.phase;
      return null;
    },

    /* 旧版挑法（数据里没有 nodes 时）：回合最早、幕最早者优先 */
    pickLegacy: function (E) {
      var D = root.BAKER_STORY2, s = E && E.s2;
      if (!D || !s) return null;
      var best = null, bestTurn = -1, bestGuard = 0, bestAct = 99;
      (D.scenes || []).forEach(function (sc) {
        if (!this.eligible(E, sc)) return;
        var c = this.cond(sc);
        var t = num(c.turn);
        var g = c.guard ? 1 : 0;
        var act = num(sc.act) || 99;
        if (!best) { best = sc; bestTurn = t; bestGuard = g; bestAct = act; return; }
        // 先演最早欠着的场景（不然后面的会饿死前面的）；同回合时有守卫条件者优先
        if (t < bestTurn ||
            (t === bestTurn && g > bestGuard) ||
            (t === bestTurn && g === bestGuard && act < bestAct)) {
          best = sc; bestTurn = t; bestGuard = g; bestAct = act;
        }
      }, this);
      return best;
    },

    /* ── v19.18：目标驱动推进 ──────────────────────────────────────────
     * 数据侧（data-story2.js）：
     *   BAKER_STORY2.nodes = [{id, act, at, prev, kind:'decision'|'beat', grace, goals:[goalId], scenes:[sceneId]}]
     *   每个场景声明 node，节点锚点 at 就是该轴场景的 when.turn；幕上挂 goals[] 与 unlock[]。
     * 口径：
     *   · 节点可 pick = 前驱节点放完 + 幕已到 + 本节点 goals 全完成 + 距上次自动弹出 ≥ gap 回合；
     *   · 节点内连播（上一张选完 → 下一张）不算自动弹出，不推回合；
     *   · 目标完成不自动推进，只把 s.pace.ready 置成节点 id，界面显示「可继续」；
     *   · 超时软兜底：锚点 + grace 回合还没做完 → 标 skipped 放行，绝不把剧情锁死；
     *   · 旧档（无 goals）/ 自由、无限模式（无 E.s2）→ 一律视为全解锁。
     * 进度只由 apply / advance / tick / mark 结算，UI 不直接改 E.s2.goals。
     * ───────────────────────────────────────────────────────────────── */

    paceCfg: function () {
      var D = root.BAKER_STORY2, p = (D && D.pace) || {};
      return { gap: num(p.gap) || 6, grace: num(p.grace) || 3, total: num(p.total) || 90 };
    },

    sceneMap: function () {
      var D = root.BAKER_STORY2, list = (D && D.scenes) || [];
      if (this._scSrc === D && this._scLen === list.length && this._scMap) return this._scMap;
      var m = {};
      list.forEach(function (sc) { if (sc && sc.id) m[sc.id] = sc; });
      this._scSrc = D; this._scLen = list.length; this._scMap = m;
      return m;
    },

    nodeList: function () {
      var D = root.BAKER_STORY2;
      return (D && D.nodes) || [];
    },

    nodeMap: function () {
      var D = root.BAKER_STORY2, list = this.nodeList();
      if (this._ndSrc === D && this._ndLen === list.length && this._ndMap) return this._ndMap;
      var m = {};
      list.forEach(function (n) { if (n && n.id) m[n.id] = n; });
      this._ndSrc = D; this._ndLen = list.length; this._ndMap = m;
      return m;
    },

    /* 场景条件（不含 seen / maxTurn）：与 eligible 同一口径，节点内检测「还欠哪张」用。
     * noTurn=true 时忽略 when.turn —— 节点自己的 at 就是该轴场景的入场回合，
     * 「节点放完没」不能把「锚点还没到」误判成「这个节点的戏都演过了」。 */
    condOk: function (E, sc, noTurn) {
      var s = E && E.s2;
      if (!s || !sc) return false;
      var w = this.cond(sc);
      if (w.start) {
        if (Array.isArray(w.start)) { if (w.start.indexOf(s.start) < 0) return false; }
        else if (w.start !== s.start) return false;
      }
      if (w.flag && !s.flags[w.flag]) return false;
      if (w.notFlag && s.flags[w.notFlag]) return false;
      if (!noTurn && typeof w.turn === 'number' && num(E.turn) < w.turn) return false;
      if (typeof sc.maxTurn === 'number' && num(E.turn) > sc.maxTurn) return false;
      if (w.act != null && num(sc.act) !== num(w.act)) return false;
      if (!this.inGuard(s, w.guard)) return false;
      return true;
    },

    /* 节点内下一张能演的卡（按数据顺序）；没有返回 null */
    firstInNode: function (E, n) {
      var s = E && E.s2, map = this.sceneMap();
      if (!s || !n) return null;
      for (var i = 0; i < (n.scenes || []).length; i++) {
        var sc = map[n.scenes[i]];
        if (!sc || s.seen[sc.id]) continue;
        if (!this.condOk(E, sc)) continue;
        return sc;
      }
      return null;
    },

    /* 节点是否已放完 = 它所有「条件成立但还没看过」的场景都耗尽（不看 when.turn，见 condOk 注释） */
    nodeDone: function (E, n) {
      var s = E && E.s2, map = this.sceneMap();
      if (!s || !n) return true;
      for (var i = 0; i < (n.scenes || []).length; i++) {
        var sc = map[n.scenes[i]];
        if (!sc || s.seen[sc.id]) continue;
        if (this.condOk(E, sc, true)) return false;
      }
      return true;
    },

    goalOf: function (E, id) {
      var s = E && E.s2, hit = null;
      if (!s) return null;
      (s.goals || []).forEach(function (g) { if (!hit && g && g.id === id) hit = g; });
      return hit;
    },

    goalPending: function (E, n) {
      var out = [], self = this;
      ((n && n.goals) || []).forEach(function (id) {
        var g = self.goalOf(E, id);
        if (g && !g.done) out.push(g);
      });
      return out;
    },

    facts: function (E) {
      var s = E && E.s2, F = s && s.facts;
      if (!F) {
        F = { lots: 0, trades: 0, panels: {}, news: {}, saves: 0 };
        if (s) s.facts = F;
      }
      F.lots = num(F.lots); F.trades = num(F.trades); F.saves = num(F.saves);
      F.panels = F.panels || {}; F.news = F.news || {};
      return F;
    },

    /* 记账事实：成交手数 / 成交笔数（只有真实成功的 op 才记） */
    factAdd: function (E, kind, n) {
      var s = E && E.s2;
      if (!s) return;
      var F = this.facts(E);
      if (kind === 'trade') {
        F.lots = num(F.lots) + Math.max(0, Math.round(num(n)));
        F.trades = num(F.trades) + 1;
      }
    },

    equity: function (E) {
      var pv = 0;
      try { if (E && typeof E.positionValue === 'function') pv = num(E.positionValue()); } catch (e) { pv = 0; }
      return num(E && E.cash) + pv;
    },

    /* 目标定义（数据：BAKER_STORY2.acts[].goals[]） */
    goalDefs: function () {
      var D = root.BAKER_STORY2, list = [], byId = {};
      ((D && D.acts) || []).forEach(function (a) {
        ((a && a.goals) || []).forEach(function (d) {
          if (!d || !d.id) return;
          list.push({
            id: d.id, act: num(a.id), kind: d.kind, desc: d.desc || d.id,
            need: num(d.need) || 1, panel: d.panel || '', from: d.from || '',
            reward: d.reward || null
          });
          byId[d.id] = list[list.length - 1];
        });
      });
      return { list: list, byId: byId };
    },

    /* 旧存档：还没有 goals 字段、但游戏已经推进过 → 不再做目标门控（兼容要求：视为全部解锁）。
     * 「推进过」的判据用历史/最后一张/结局，而不是单看回合数：
     * 回合数在「开局就中途加载」的极端情况下会误伤新档（新档必须从 0 开始数目标）。 */
    isLegacySave: function (E) {
      var s = E && E.s2;
      if (!s) return false;
      if (Array.isArray(s.goals) && s.goals.length) return false;
      if (s.legacy) return true;
      if (s.ended) return true;
      if (s.last) return true;
      if (s.history && s.history.length) return true;
      if (s.log && s.log.length) return true;
      if (s.seen && Object.keys(s.seen).length) return true;
      return false;
    },

    /* 物化目标状态（幂等）：新档 progress=0；旧档全部记为已完成 */
    goalInit: function (E) {
      var s = E && E.s2, defs, legacy, have = {};
      if (!s) return s;
      if (!Array.isArray(s.goals)) s.goals = [];
      legacy = this.isLegacySave(E);
      if (legacy) s.legacy = true;
      defs = this.goalDefs();
      s.goals.forEach(function (g) { if (g && g.id) have[g.id] = true; });
      defs.list.forEach(function (def) {
        if (have[def.id]) return;
        var g = {
          id: def.id, act: def.act, kind: def.kind, desc: def.desc,
          need: def.need, progress: 0, done: false, doneTurn: null
        };
        if (def.panel) g.panel = def.panel;
        if (def.from) g.from = def.from;
        if (def.reward) g.reward = def.reward;
        if (legacy) { g.progress = def.need; g.done = true; g.doneTurn = num(E.turn); g.legacy = true; }
        s.goals.push(g);
      });
      return s;
    },

    /* 进度：全部从引擎事实推导（UI 只通过 mark() 投递面板/新闻/存档事实） */
    goalProgress: function (E, def, g) {
      var s = E && E.s2, F = this.facts(E);
      var kind = (g && g.kind) || (def && def.kind) || '';
      var from = (g && g.from) || (def && def.from) || '';
      var p = (g && g.panel) || (def && def.panel) || '';
      var k, n;
      switch (kind) {
        case 'tradeLots': return num(F.lots);
        case 'trades': return num(F.trades);
        case 'profit': return this.equity(E) - num(s.cash0);
        case 'cash': return from === 'start' ? num(E.cash) - num(s.cash0) : num(E.cash);
        case 'clue': return num(s.clue);
        case 'panelOpen':
          if (p) return F.panels[p] ? 1 : 0;
          n = 0;
          for (k in F.panels) if (own(F.panels, k) && F.panels[k]) n++;
          return n;
        case 'readNews':
          n = 0;
          for (k in F.news) if (own(F.news, k) && F.news[k]) n++;
          return n;
        case 'save': return num(F.saves);
        default: return 0;
      }
    },

    /* 目标奖励只走「数值 + 旗标」：绝不直接改 E.cash（test/story2b 的回血断言依赖 fx 现金通道） */
    goalReward: function (E, def, g) {
      var s = E && E.s2, r = (g && g.reward) || (def && def.reward) || null;
      if (!s || !r) return null;
      if (r.rep) s.rep = clamp(s.rep + num(r.rep), 0, 100);
      if (r.trust) s.trust = clamp(s.trust + num(r.trust), 0, 100);
      if (r.risk) s.risk = clamp(s.risk + num(r.risk), 0, 100);
      if (r.clue) s.clue = Math.max(0, s.clue + num(r.clue));
      if (r.flag) s.flags[r.flag] = true;
      return r;
    },

    /* 派发解锁事件：window 上 'baker:unlock'，detail={panel, act} */
    emitUnlock: function (panel, act) {
      try {
        var w = root, det = { panel: String(panel), act: num(act) }, ev;
        if (!w || typeof w.dispatchEvent !== 'function') return false;
        if (typeof w.CustomEvent === 'function') {
          ev = new w.CustomEvent('baker:unlock', { detail: det, bubbles: true });
        } else if (w.document && w.document.createEvent) {
          ev = w.document.createEvent('CustomEvent');
          ev.initCustomEvent('baker:unlock', true, true, det);
        } else {
          ev = { type: 'baker:unlock', detail: det };
        }
        w.dispatchEvent(ev);
        return true;
      } catch (e) { return false; }
    },

    /* 幕与解锁同步：s.act 只前进；已到幕的 unlock 面板写进 s.unlocks，每个面板只派发一次事件 */
    actSync: function (E) {
      var D = root.BAKER_STORY2, s = E && E.s2, out = [], acts, i, j, a, list, panel, turn, byTurn = 1, from;
      if (!D || !s) return out;
      acts = D.acts || [];
      turn = num(E.turn);
      if (!s.unlocks) s.unlocks = {};
      if (!s.unlockSeen) s.unlockSeen = {};
      for (i = 0; i < acts.length; i++) {
        a = acts[i];
        if (!a) continue;
        from = a.from != null ? num(a.from) : 0;
        if (from && turn >= from) byTurn = Math.max(byTurn, num(a.id));
      }
      s.act = Math.max(num(s.act) || 1, byTurn);
      for (i = 0; i < acts.length; i++) {
        a = acts[i];
        if (!a || num(a.id) > num(s.act)) continue;
        list = a.unlock || [];
        for (j = 0; j < list.length; j++) {
          panel = String(list[j] || '');
          if (!panel) continue;
          if (!s.unlocks[panel]) s.unlocks[panel] = num(a.id);
          if (s.unlockSeen[panel]) continue;
          s.unlockSeen[panel] = num(a.id);
          out.push({ panel: panel, act: num(a.id) });
          this.emitUnlock(panel, num(a.id));
        }
      }
      s.unlockAct = Math.max(num(s.unlockAct) || 0, byTurn);
      return out;
    },

    /* 超时放行：锚点 + grace 已过、目标仍没做完 → 标 skipped 往下走，避免剧情死锁 */
    goalForce: function (E, n, pend) {
      var s = E && E.s2;
      (pend || []).forEach(function (g) {
        if (!g || g.done) return;
        g.done = true; g.skipped = true; g.doneTurn = num(E.turn);
        g.progress = Math.max(num(g.progress), num(g.need));
      });
      if (s && s.pace) s.pace.forced = num(s.pace.forced) + 1;
      if (pend && pend.length && E.pushLog) {
        E.pushLog('【剧情 2.0】目标没做完也先往下走：' + pend.map(function (g) { return g.desc || g.id; }).join('、'));
      }
    },

    /* 节奏闸（纯读，不落地）：返回当前该做什么，pick 才真正进入节点 */
    gate: function (E) {
      var s = E && E.s2, nodes = this.nodeList(), cfg, turn, map, pace, i, n, last, left, pend, grace, at, sc, cur;
      if (!s) return { phase: 'none' };
      if (s.ended) return { phase: 'end' };
      if (!nodes.length) return { phase: 'legacy' };
      cfg = this.paceCfg();
      turn = num(E.turn);
      map = this.nodeMap();
      pace = s.pace || (s.pace = {});
      for (i = 0; i < nodes.length; i++) {
        n = nodes[i];
        if (!n || !n.id) continue;
        if (this.nodeDone(E, n)) continue;
        if (num(n.at) > turn) return { phase: 'turn', node: n, at: num(n.at) };
        if (n.prev && map[n.prev] && !this.nodeDone(E, map[n.prev])) return { phase: 'prev', node: n };
        cur = pace.cur;
        if (cur !== n.id) {
          last = pace.lastPopAt;
          if (last != null && num(last) > 0) {
            left = cfg.gap - (turn - num(last));
            if (left > 0) return { phase: 'gap', node: n, gapLeft: left };
          }
          pend = this.goalPending(E, n);
          if (pend.length) {
            grace = n.grace != null ? num(n.grace) : cfg.grace;
            at = num(n.at) + Math.max(0, grace);
            if (turn < at) return { phase: 'goal', node: n, pending: pend, forceAt: at };
            return { phase: 'force', node: n, pending: pend, forceAt: at };
          }
          return { phase: 'enter', node: n };
        }
        sc = this.firstInNode(E, n);
        if (sc) return { phase: 'scene', node: n, scene: sc };
      }
      return { phase: 'end' };
    },

    /* 统一结算：apply / advance / tick / mark 都走这里。返回 {done, unlocked, ready, act} */
    goalSettle: function (E, via) {
      var s = E && E.s2, out = { done: [], unlocked: [], ready: false, act: 1 }, defs, self = this, g;
      if (!s) return out;
      if (s.ended) { out.act = num(s.act) || 1; return out; }
      this.goalInit(E);
      defs = this.goalDefs();
      (s.goals || []).forEach(function (g2) {
        if (!g2) return;
        var def = defs.byId[g2.id] || {};
        var p = self.goalProgress(E, def, g2);
        g2.progress = p;
        if (g2.done) return;
        if (p >= (num(g2.need) || 1)) {
          g2.done = true; g2.doneTurn = num(E.turn); g2.via = via || '';
          self.goalReward(E, def, g2);
          out.done.push(g2.id);
        }
      });
      out.unlocked = this.actSync(E);
      g = this.gate(E);
      if (g.phase === 'enter' || g.phase === 'gap') {
        /* 目标已清、只差节奏闸：标「可继续」，但绝不自动推进 */
        s.pace.ready = g.node.id;
        out.ready = true;
      } else {
        s.pace.ready = '';
      }
      out.act = num(s.act) || 1;
      this.fireDone(E, out.done);
      return out;
    },

    fireDone: function (E, ids) {
      var cbs = this._done || [], self = this;
      if (!ids || !ids.length || !cbs.length) return;
      ids.forEach(function (id) {
        var g = self.goalOf(E, id);
        cbs.slice().forEach(function (fn) { try { fn(g, E); } catch (e) { } });
      });
    },

    onDone: function (fn) {
      if (typeof fn !== 'function') return function () { };
      if (!this._done) this._done = [];
      this._done.push(fn);
      var self = this;
      return function () { self._done = (self._done || []).filter(function (f) { return f !== fn; }); };
    },

    /* 界面推进一步（回合 +1 由界面负责），引擎统一结算目标 */
    advance: function (E) {
      var s = E && E.s2;
      if (!s) return { done: [], unlocked: [], ready: false, act: 1 };
      return this.goalSettle(E, 'advance');
    },

    /* UI 投递事实（面板打开 / 新闻已读 / 手动存档 / 成交手数）——只投事实，不碰目标状态；
     * 没有剧情状态（自由 / 无限模式）时直接忽略，绝不顺手建一份剧情存档。 */
    mark: function (E, kind, val) {
      var s = E && E.s2;
      if (!s) return null;
      var F = this.facts(E), k = String(kind || ''), id;
      if (k === 'panel' || k === 'panelOpen') {
        id = String(val || '');
        if (id) F.panels[id] = 1;
      } else if (k === 'news' || k === 'readNews') {
        id = String(val || '');
        if (!id) id = 'auto' + (Object.keys(F.news).length + 1);
        F.news[id] = 1;
      } else if (k === 'save') {
        F.saves = num(F.saves) + 1;
      } else if (k === 'trade') {
        F.lots = num(F.lots) + Math.max(1, Math.round(num(val) || 1));
        F.trades = num(F.trades) + 1;
      } else if (k === 'clue') {
        s.clue = Math.max(0, s.clue + num(val));
      }
      return this.goalSettle(E, 'mark');
    },

    unlocked: function (E, panel) {
      var s = E && E.s2, u;
      if (!s) return true;                                          /* 自由 / 无限模式不受影响 */
      if (!Array.isArray(s.goals) || !s.goals.length) return true;  /* 旧档 / 无目标数据：全开 */
      if (s.legacy) return true;                                    /* 旧档补齐的目标：不做解锁门控 */
      u = s.unlocks || {};
      if (!Object.keys(u).length) return true;
      return !!u[String(panel == null ? '' : panel)];
    },

    unlockList: function (E) {
      var D = root.BAKER_STORY2, s = E && E.s2, out = [], hit = {};
      if (!D) return out;
      ((D.acts) || []).forEach(function (a) {
        ((a && a.unlock) || []).forEach(function (p) {
          p = String(p);
          if (!p || hit[p]) return;
          hit[p] = true;
          out.push({ panel: p, act: num(a.id), open: !s || !!((s.unlocks || {})[p]) });
        });
      });
      return out;
    },

    /* 读档后补发已解锁事件（界面绑定监听器之后调一次） */
    replayUnlocks: function (E) {
      var s = E && E.s2, out = [];
      if (!s) return out;
      var u = s.unlocks || {};
      Object.keys(u).forEach(function (p) {
        out.push({ panel: p, act: num(u[p]) });
        S2.emitUnlock(p, num(u[p]));
      });
      return out;
    },

    /* 这一张卡现在能不能 pick（供界面做「目标未完成」的提示） */
    canPick: function (E, id) {
      var sc = this.sceneMap()[id], g, x;
      if (!sc) return false;
      g = this.gate(E);
      if (g.phase === 'scene') return !!(g.scene && g.scene.id === id);
      if (g.phase === 'enter' || g.phase === 'force') {
        x = this.firstInNode(E, g.node);
        return !!(x && x.id === id);
      }
      return false;
    },

    /* 目标列表（当前幕排最前；progress 实时）。
     * 纯读：没有剧情状态（自由 / 无限模式）返回空表，绝不顺手建一份剧情存档。 */
    list: function (E) {
      var s = E && E.s2, out = [], defs, act, arr;
      if (!s) return out;
      this.goalInit(E);
      defs = this.goalDefs();
      act = num(s.act) || 1;
      arr = (s.goals || []).slice();
      arr.sort(function (a, b) {
        var ca = (num(a.act) === act) ? 0 : 1, cb = (num(b.act) === act) ? 0 : 1;
        if (ca !== cb) return ca - cb;
        return num(a.act) - num(b.act);
      });
      arr.forEach(function (g) {
        var p = S2.goalProgress(E, defs.byId[g.id] || {}, g);
        g.progress = p;
        out.push({
          id: g.id, act: num(g.act), kind: g.kind, desc: g.desc || g.id,
          need: num(g.need) || 1, progress: p, done: !!g.done,
          doneTurn: g.doneTurn == null ? undefined : num(g.doneTurn)
        });
      });
      return out;
    },

    progress: function (E) {
      var s = E && E.s2, act, cur, done, g, out;
      if (!s) return { act: 1, done: 0, total: 0, ready: false, reason: 'none' };
      this.goalInit(E);
      act = num(s.act) || 1;
      cur = this.list(E).filter(function (x) { return x.act === act; });
      done = cur.filter(function (x) { return x.done; }).length;
      g = this.gate(E);
      out = {
        act: act, done: done, total: cur.length,
        ready: (g.phase === 'enter' || g.phase === 'gap'),
        reason: this.blocked(E)
      };
      if (g.phase === 'goal' || g.phase === 'force') out.nextTurn = num(g.forceAt);
      else if (g.phase === 'gap') out.nextTurn = num(E.turn) + num(g.gapLeft);
      else if (g.phase === 'turn') out.nextTurn = num(g.at);
      return out;
    },

    /* 当前卡住的唯一原因：''=有卡可弹 | goals=目标没做完 | gap=节奏没到 | turn=幕没到 | prev=前驱节点 | end=结束 */
    blocked: function (E) {
      var g = this.gate(E);
      switch (g.phase) {
        case 'scene': case 'enter': case 'force': return '';
        case 'goal': return 'goals';
        case 'gap': return 'gap';
        case 'turn': return 'turn';
        case 'prev': return 'prev';
        case 'end': return 'end';
        case 'legacy': return '';
        default: return 'none';
      }
    },

    waiting: function (E) {
      var b = this.blocked(E);
      return b === 'goals' || b === 'gap' || b === 'turn' || b === 'prev';
    },

    check: function (E) {
      var g = this.gate(E);
      return g.phase !== 'goal' && g.phase !== 'force';
    },

    pending: function (E) {
      var g = this.gate(E);
      if (g.phase !== 'goal' && g.phase !== 'force') return [];
      return (g.pending || []).map(function (x) {
        return { id: x.id, desc: x.desc || x.id, need: num(x.need), progress: num(x.progress), done: !!x.done };
      });
    },

    /* 下一个能弹的卡（无副作用，不落节奏锚） */
    next: function (E) {
      var g = this.gate(E);
      if (g.phase === 'scene') return g.scene;
      if (g.phase === 'enter' || g.phase === 'force') return this.firstInNode(E, g.node);
      return null;
    },

    ready: function (E) {
      var g = this.gate(E);
      return g.phase === 'enter' || g.phase === 'gap';
    },

    /* 节奏事实：本幕自动展开次数 / 上次自动展开回合 / 现在能不能自动展开 */
    pace: function (E) {
      var s = E && E.s2, cfg = this.paceCfg(), g = this.gate(E), st = (s && s.pace) || {};
      return {
        act: num(s && s.act) || 1,
        autoUsed: num(st.autoN),
        lastAutoTurn: st.lastAutoTurn == null ? null : num(st.lastAutoTurn),
        canAuto: g.phase === 'enter',
        gap: cfg.gap,
        gapLeft: g.phase === 'gap' ? num(g.gapLeft) : 0,
        forced: num(st.forced),
        cur: st.cur || null
      };
    },

    /* ── 动作 ── */
    contractOf: function (E, code) {
      var exps = (E && E.exps && E.exps.length) ? E.exps : [10, 20, 30];
      var exp = exps[0];
      (exps || []).forEach(function (e) { if (e < exp) exp = e; });
      var cur = num(E && E.turn);
      var best = exps[0], bestGap = Infinity;
      (exps || []).forEach(function (e) {
        var gap = e - (cur % 30 || 0);
        if (gap <= 0) gap += 30;
        if (gap < bestGap) { bestGap = gap; best = e; }
      });
      return code + '-D' + best;
    },

    shock: function (E, x) {
      if (!E || !x) return;
      if (x.stk) {
        var st = E.stk && E.stk[x.stk];
        if (!st) return;
        st.sent = num(st.sent) + x.dir * x.mag * 1.6;
        st.price = Math.max(2, num(st.price) * (1 + x.dir * x.mag * 0.75));
        if (st.eps) st.eps = Math.max(0.4, st.eps * (1 + x.dir * x.mag * 0.5));
        return;
      }
      var c = E.cm && E.cm[x.code];
      if (!c) return;
      if (typeof c.truth === 'number') c.truth *= (1 + x.dir * x.mag);
      var lim = (root.BakerConst && root.BakerConst.LIMIT_FUT) || 0.08;
      var prev = num(c.prevSpot) || num(c.spot);
      var band = prev * lim;
      var tgt = num(c.spot) + (num(c.truth) - num(c.spot)) * 0.85;
      c.spot = Math.max(prev - band, Math.min(prev + band, tgt));
    },

    /* 单个动作，返回 {ok, msg, why}（why 只在失败时有值，供 apply 透传） */
    op: function (E, o) {
      if (!E || !o) return bad('空动作', '空动作');
      var self = this;
      try {
        switch (o.op) {
          case 'trade':
          case 'spot': {
            /* v19.15：剧情的 op:'spot'（现货）没有独立成交链，统一按 trade 的保证金口径成交，
             * 免得整段选项因为「未知动作 spot」静默失败（§10 遗留的同一类时点错位）。 */
            var ct = Math.max(1, Math.floor(typeof o.lots === 'number' ? o.lots : 1));
            var isCom = E.cm && E.cm[o.code];
            /* 落单前先按保证金口径核一遍手数：数据写死的手数超过买得起的手数就不静默成交。
             * 只核对得清行情的品种，未知品种仍交给下面报「未知品种」。 */
            if (isCom || (E.stk && E.stk[o.code])) {
              var maxLots = self.qtyOf(E, o.code);
              if (typeof o.lots === 'number' && ct > maxLots) {
                return bad('保证金不足：' + o.code + ' 最多 ' + maxLots + ' 手（数据要 ' + o.lots + ' 手）', '保证金不足');
              }
            }
            if (!isCom && E.stk && E.stk[o.code] && typeof E.tradeStock === 'function') {
              var rs = E.tradeStock(o.code, o.dir, ct);
              var okS = !!(rs && rs.ok);
              return { ok: okS, why: okS ? '' : ((rs && rs.msg) || '股票下单失败'), msg: (rs && rs.msg) || (o.code + ' 股票 ' + ct + ' 手') };
            }
            if (!isCom) return bad('未知品种 ' + o.code, '未知品种');
            var r = E.trade(self.contractOf(E, o.code), o.dir, ct);
            var okT = !!(r && r.ok);
            return {
              ok: okT, why: okT ? '' : ((r && r.msg) || '成交被拒'),
              msg: (r && r.msg) || (o.code + ' ' + (o.dir > 0 ? '多' : '空') + ' ' + ct + ' 手')
            };
          }
          case 'stock': {
            var r2 = E.tradeStock('STK.' + o.code, o.dir, Math.max(1, Math.floor(o.lots || 1)));
            var ok2 = !!(r2 && r2.ok);
            return { ok: ok2, why: ok2 ? '' : ((r2 && r2.msg) || '股票下单失败'), msg: (r2 && r2.msg) || (o.code + ' 股票 ' + (o.lots || 1) + ' 手') };
          }
          case 'order': {
            var px = o.price;
            if (!px && o.pct && E.cm && E.cm[o.code]) {
              px = Math.round(num(E.cm[o.code].spot) * (1 + o.dir * o.pct) * 100) / 100;
            }
            if (!px) return bad('缺价格', '缺价格');
            var r3 = E.placeOrder(self.contractOf(E, o.code), o.dir, Math.max(1, Math.floor(o.lots || 1)), 'limit', px);
            var ok3 = !!(r3 && r3.ok);
            return { ok: ok3, why: ok3 ? '' : ((r3 && r3.msg) || '挂单被拒'), msg: (r3 && r3.msg) || ('挂单 ' + o.code + ' @' + px) };
          }
          case 'cash': {
            var amt = num(o.amt);
            if (amt < 0 && num(E.cash) + amt < 0) {
              E.cash = 0;
              return bad('现金不足，已扣到 0', '现金不足');
            }
            E.cash = num(E.cash) + amt;
            return { ok: true, msg: '现金 ' + (amt >= 0 ? '+' : '') + amt };
          }
          case 'borrow': {
            var b = Math.max(0, num(o.amt));
            E.cash = num(E.cash) + b;
            E.s2.debt = num(E.s2.debt) + b;
            if (o.rate) E.s2.rate = o.rate;
            return { ok: true, msg: '借入 ' + b + '，负债 ' + Math.round(E.s2.debt) };
          }
          case 'contract': {
            /* v19.15：剧情合同按「品种 code」签，不再把 code 当 poolId 直接丢给 i196Sign
             *（i196 的合约是「每回合重建的挂出列表」，id 形如 C7，隔一回合就没了 → 旧写法必然撞「合同不在了」）。
             * 预检两条：① 该品种当期已无报价（下市/停牌）→ 判「合同已到期」，一分钱不扣；
             *          ② 品种有报价但本回合没挂出 → 按剧情手数/写定价补挂一份当期合同，再走正常签单。
             * 注意：i196Codes() 只返回前 14 个在册品种（行情表切片），不能当「是否过期」的判据；
             *       「过期」的判据是 i196SpotOf() 有没有报价。 */
            if (typeof E.i196Sign !== 'function') return bad('合同系统未就绪', '合同系统未就绪');
            var ccode = String(o.code || '');
            var st96 = E.i196;
            var pool = [];
            try {
              if (typeof E.i196Contracts === 'function') pool = E.i196Contracts() || [];
              else if (st96 && st96.pool && st96.pool.list) pool = st96.pool.list;
            } catch (eC1) { pool = []; }
            var hit = null, hi;
            for (hi = 0; hi < pool.length; hi++) {
              if (pool[hi] && (pool[hi].id === ccode || pool[hi].code === ccode)) { hit = pool[hi]; break; }
            }
            if (!hit) {
              var cspot = 0;
              try { cspot = num(typeof E.i196SpotOf === 'function' ? E.i196SpotOf(ccode) : 0); } catch (eC2) { cspot = 0; }
              if (!cspot) return { ok: false, why: '合同已到期', msg: '合同已到期（' + ccode + ' 当期无报价）' };
              if (!st96 || !st96.pool || !Array.isArray(st96.pool.list)) {
                return { ok: false, why: '合同已到期', msg: '合同已到期（合同簿未就绪）' };
              }
              hit = {
                id: 'C' + (st96.seq++), tpl: '剧情长协',
                code: ccode, name: (typeof E.i196NameOf === 'function' ? E.i196NameOf(ccode) : ccode),
                qty: Math.max(1, Math.round(num(o.qty) || 10)),
                price: Math.round(num(o.price) || cspot),
                due: num(E.turn) + 30, deposit: 0
              };
              st96.pool.list.push(hit);
            }
            var rcp = E.i196Sign(hit.id);
            var okc = !!(rcp && rcp.ok);
            if (okc && st96 && Array.isArray(st96.contracts)) {
              var cdays = num(o.days) || 30;
              var kc = st96.contracts[st96.contracts.length - 1];
              if (kc && kc.code === ccode) kc.due = num(E.turn) + cdays;
            }
            return { ok: okc, why: okc ? '' : ((rcp && rcp.msg) || '合同被拒'), msg: (rcp && rcp.msg) || '签下交付合同' };
          }
          case 'intel': {
            /* v19.15：剧情情报按「kind / 货架 id」买，不再拿 kind 当 id 丢给 i195Buy
             *（i195 的货架条目 id 形如 i12，kind 是 rumor/data/ledger/relation，隔几回合会下架）。
             * 预检：货架里没有这一类 → 判「情报已下架」，一分钱不扣。 */
            if (typeof E.i195Buy !== 'function') return bad('情报系统未就绪', '情报系统未就绪');
            var shelf = [];
            try { if (typeof E.i195Shelf === 'function') shelf = E.i195Shelf() || []; } catch (eI1) { shelf = []; }
            var wid = String(o.id || ''), wkind = String(o.kind || '');
            var pick = null, si;
            for (si = 0; si < shelf.length; si++) {
              var sh = shelf[si];
              if (!sh) continue;
              if (wid && sh.id === wid) { pick = sh; break; }
              if (!pick && wkind && sh.kind === wkind) pick = sh;
            }
            if (!pick) return { ok: false, why: '情报已下架', msg: '情报已下架（货架没有「' + (wkind || wid || '该类') + '」情报）' };
            if (num(E.cash) < num(pick.ask)) return { ok: false, why: '现金不足', msg: '现金不足，报价 ' + money(pick.ask) };
            var ri = E.i195Buy(pick.id);
            var oki = !!(ri && ri.ok);
            return { ok: oki, why: oki ? '' : ((ri && ri.msg) || '情报没买到'), msg: (ri && ri.msg) || '买入情报' };
          }
          case 'tipoff': {
            if (typeof E.i197Add !== 'function') return bad('把柄系统未就绪', '把柄系统未就绪');
            var rt = E.i197Add(o.target || 'inside', 2);
            /* 真实引擎的 i197Add 返回 items 数组（不是 {ok}）：只要没抛异常就算留下了把柄 */
            var tipOk = !!(rt && rt.ok !== false);
            if (tipOk) {
              var ti = o.target || 'inside';
              var si = E.s2;
              if (si) {
                if (!Array.isArray(si.dirt)) si.dirt = [];
                si.dirt.push({ kind: 'tipoff', target: ti, turn: num(E.turn) });
                if (si.dirt.length > 20) si.dirt = si.dirt.slice(si.dirt.length - 20);
                if (!si.flags) si.flags = {};
                si.flags['tipoff_' + ti] = true;
              }
            }
            return { ok: tipOk, why: tipOk ? '' : ((rt && rt.msg) || '把柄没留下'), msg: (rt && rt.msg) || '留下一条把柄' };
          }
          case 'shock': {
            (o.list || [o]).forEach(function (x) { self.shock(E, x); });
            return { ok: true, msg: '行情异动' };
          }
          default:
            return bad('未知动作 ' + o.op, '未知动作');
        }
      } catch (e) {
        return bad('执行失败：' + (e && e.message), '执行失败');
      }
    },

    /* 选择落地：先做 do，再记 fx；返回结果给 UI 展示。
     * 失败时把「第一个失败的 why」挂到返回值上（why 为空即全部成功），
     * UI 直接读 r.why 即可，不必再解析 notes 猜是哪种不足。 */
    apply: function (E, sc, idx) {
      var s = this.ensure(E);
      if (!s || !sc || !sc.choices) return bad('无效选择', '无效选择');
      var c = sc.choices[idx];
      if (!c) return bad('无效选项', '无效选项');
      var notes = [], failed = 0, why = '';

      var ops = c.do || c.ops || [];
      if (!Array.isArray(ops)) ops = [ops];
      var results = [];
      ops.forEach(function (o) {
        if (!o) return;
        var r = this.op(E, o);
        results.push({ o: o, r: r });
        if (r && r.msg) notes.push(r.msg);
        if (!r || !r.ok) {
          failed++;
          if (!why) why = String((r && (r.why || r.msg)) || ('动作 ' + o.op + ' 未执行'));
        }
      }, this);
      /* v19.18：真实成交记成事实（kind=tradeLots 的唯一来源；界面只调 S2Goals.mark 投面板/新闻/存档） */
      results.forEach(function (x) {
        if (!x.r || !x.r.ok) return;
        if (x.o.op !== 'trade' && x.o.op !== 'spot' && x.o.op !== 'stock') return;
        this.factAdd(E, 'trade', Math.max(1, Math.round(num(x.o.lots) || 1)));
      }, this);

      var fx = c.fx || {};
      var cashDone = ops.some(function (o) { return o && o.op === 'cash'; });
      if (typeof fx.cash === 'number' && !cashDone) {
        /* v19.15：fx 通道的现金同样「扣到 0 封底」，与 op.cash 语义一致，避免出现负现金（§10 遗留） */
        E.cash = Math.max(0, num(E.cash) + fx.cash);
        notes.push('现金 ' + (fx.cash >= 0 ? '+' : '') + fx.cash);
      }
      var d = fx.delta || fx;
      s.rep = clamp(s.rep + num(d.rep), 0, 100);
      s.risk = clamp(s.risk + num(d.risk), 0, 100);
      s.trust = clamp(s.trust + num(d.trust), 0, 100);
      s.clue = Math.max(0, s.clue + num(d.clue));
      if (fx.flag) s.flags[fx.flag] = true;
      if (fx.unflag) delete s.flags[fx.unflag];

      (sc.shock || []).forEach(function (x) { this.shock(E, x); }, this);

      s.seen[sc.id] = true;
      s.last = sc.id;
      s.history.push({ id: sc.id, ch: idx, turn: num(E.turn), title: sc.title });
      s.act = Math.max(s.act, num(sc.act));

      if (root.BAKER_STORY2 && root.BAKER_STORY2.acts) {
        var acts = root.BAKER_STORY2.acts;
        for (var i = 0; i < acts.length; i++) {
          if (num(E.turn) >= num(acts[i].from) && num(E.turn) <= num(acts[i].to)) s.act = Math.max(s.act, num(acts[i].id));
        }
      }
      if (E.pushLog) E.pushLog('【剧情 2.0】' + (sc.title || sc.id) + ' → ' + (c.t || '').slice(0, 26));
      /* v19.18：选择落地后统一结算目标（含幕推进与解锁） */
      var gt = this.goalSettle(E, 'apply');
      if (gt && gt.done.length && E.pushLog) E.pushLog('【剧情 2.0】目标达成：' + gt.done.join('、'));
      return {
        ok: failed === 0, failed: failed, why: why, notes: notes,
        reply: (c.reply || '') + (notes.length ? '（' + notes.join('；') + '）' : ''),
        goals: gt
      };
    },

    /* ── 结局 ── */
    /* 放宽匹配的固定幅度（只在终局判定用一次，绝不影响中途任何逻辑）：
     * clue/rep/trust 是「越高越难」的门槛，往下放；risk 是「越高越难」的指标，
     * 门槛往上放。区间上下界同时外扩，所以放宽只会让结局更容易拿到、不会变难。 */
    RELAX: { clue: 2, rep: 8, risk: 8, trust: 8 },

    relaxWhen: function (when) {
      var out = {};
      for (var k in when) {
        if (!own(when, k)) continue;
        var r = when[k];
        if (!r || r.length !== 2) { out[k] = r; continue; }
        var d = own(this.RELAX, k) ? this.RELAX[k] : 0;
        out[k] = [num(r[0]) - d, num(r[1]) + d];
      }
      return out;
    },

    /* 结局判定：两级匹配。
     * 第一级：按 ENDINGS 原条件顺序扫，第一个命中就返回（行为与旧版一致）。
     * 第二级：第一级一个都没命中（只剩兜底 F）时，才用放宽条件再扫一遍 A/B/C/D/E；
     *         放宽后仍不中，才落到无 when 的兜底结局（F）。
     * 调用点（finish / checkFor）签名不变。 */
    evalEnding: function (E) {
      var D = root.BAKER_STORY2, s = E && E.s2;
      if (!D || !s) return null;
      var v = { rep: s.rep, risk: s.risk, trust: s.trust, clue: s.clue, debt: s.debt, cash: num(E.cash), turn: num(E.turn) };
      var list = D.endings || [];
      var i, en, hasWhen;
      for (i = 0; i < list.length; i++) {
        en = list[i];
        hasWhen = !!(en && en.when && Object.keys(en.when).length);
        if (!hasWhen) continue;
        if (this.checkFor(en.when, v)) return en;
      }
      for (i = 0; i < list.length; i++) {
        en = list[i];
        hasWhen = !!(en && en.when && Object.keys(en.when).length);
        if (!hasWhen) continue;
        if (this.checkFor(this.relaxWhen(en.when), v)) return en;
      }
      for (i = 0; i < list.length; i++) {
        en = list[i];
        if (!en || !en.when || !Object.keys(en.when).length) return en;
      }
      return null;
    },

    checkFor: function (when, v) {
      for (var k in when) {
        if (!Object.prototype.hasOwnProperty.call(when, k)) continue;
        var r = when[k];
        if (!r || r.length !== 2) return false;
        var x = num(v[k]);
        if (x < r[0] || x > r[1]) return false;
      }
      return true;
    },

    /* ── 跨模式遗留（单向：剧情 → 自由模式）──
     * 规则：只允许剧情带出到自由模式，不允许自由模式回灌剧情。
     * 双向会让自由模式的存档（仓位、现金、把柄）污染剧情判定，剧情结局可以被自由模式刷出来。
     * 这里只返回纯数据快照，真正落到自由模式引擎上由 story2-bridge.js 负责。 */
    legacy: function (E, s) {
      s = s || (E && E.s2);
      if (!s) return null;
      var dirt = [];
      if (Array.isArray(s.dirt) && s.dirt.length) {
        dirt = s.dirt.slice(0, 20).map(function (x) {
          return { kind: (x && x.kind) || 'tipoff', target: (x && x.target) || '', turn: num(x && x.turn) };
        });
      } else if (s.flags) {
        /* 老存档没有 s.dirt：按 op.tipoff 写入的 'tipoff_<target>' 旗标反推，实在没有就是空数组 */
        for (var k in s.flags) {
          if (!own(s.flags, k) || k.indexOf('tipoff_') !== 0 || !s.flags[k]) continue;
          dirt.push({ kind: 'tipoff', target: k.slice(7), turn: num(E && E.turn) });
        }
      }
      return {
        rep: clamp(num(s.rep), 0, 100),
        risk: clamp(num(s.risk), 0, 100),
        trust: clamp(num(s.trust), 0, 100),
        clue: Math.max(0, num(s.clue)),
        dirt: dirt,
        at: Date.now(),
        turn: num(s.endTurn != null ? s.endTurn : (E && E.turn))
      };
    },

    finish: function (E) {
      var s = E && E.s2;
      if (!s || s.ended) return s && s.ended;
      var en = this.evalEnding(E);
      s.ended = en ? en.id : 'F';
      s.endTurn = num(E.turn);
      s.endName = (en && en.name) || '';
      if (E.pushLog) E.pushLog('【剧情 2.0】结局 ' + s.ended + ' · ' + s.endName);
      return s.ended;
    },

    /* 五幕进度：给界面用 */
    acts: function (E) {
      var D = root.BAKER_STORY2, s = E && E.s2;
      if (!D) return [];
      return (D.acts || []).map(function (a) {
        var st = 'todo';
        if (s && num(E.turn) > a.to) st = 'done';
        else if (s && num(E.turn) >= a.from) st = 'now';
        return { id: a.id, name: a.name, sub: a.sub, from: a.from, to: a.to, state: st };
      });
    },

    /* 账单：结算时列出真正做过的事 */
    bill: function (E) {
      var s = E && E.s2;
      if (!s) return [];
      var trades = 0;
      try { trades = (E.positions || []).length; } catch (e) { }
      var eq = num(E.cash);
      try { if (typeof E.positionValue === 'function') eq += num(E.positionValue()); } catch (e) { }
      var rows = [
        ['开局', (function () {
          var arr = (root.BAKER_STORY2 && root.BAKER_STORY2.starts) || [];
          var hit = arr.filter(function (x) { return x && x.id === s.start; })[0];
          return (hit && hit.name) || s.start;
        })()],
        ['起始现金', Math.round(s.cash0)],
        ['当前净值', Math.round(eq)],
        ['负债', Math.round(num(s.debt))],
        ['信誉 / 风险 / 信任 / 线索', s.rep + ' / ' + s.risk + ' / ' + s.trust + ' / ' + s.clue],
        ['做出的选择', s.history.length],
        ['持仓', trades]
      ];
      return rows;
    }
  };

  /* ── 对外唯一目标接口：window.S2Goals ───────────────────────────────
   * 约定：
   *  · list/progress/next/blocked/pending/waiting/ready/check/pace/unlocked 都是纯读；
   *  · pick 由 S2.pick 负责且有副作用（进入节点、落节奏锚），S2Goals.next 只 peek；
   *  · 目标进度由 apply / advance / tick / mark 在引擎里统一结算，界面不得直接改 E.s2.goals；
   *  · mark(E, 'panel'|'news'|'save'|'trade', val) 是界面投递「事实」的唯一入口；
   *  · onDone(fn) 返回退订函数。
   * ───────────────────────────────────────────────────────────────── */
  var S2Goals = {
    list: function (E) { return S2.list(E); },
    progress: function (E) { return S2.progress(E); },
    next: function (E) { return S2.next(E); },
    blocked: function (E) { return S2.blocked(E); },
    pending: function (E) { return S2.pending(E); },
    waiting: function (E) { return S2.waiting(E); },
    ready: function (E) { return S2.ready(E); },
    check: function (E) { return S2.check(E); },
    pace: function (E) { return S2.pace(E); },
    unlocked: function (E, panel) { return S2.unlocked(E, panel); },
    unlockList: function (E) { return S2.unlockList(E); },
    canPick: function (E, id) { return S2.canPick(E, id); },
    /* 写入口（界面用；引擎内部同样走这几个） */
    mark: function (E, kind, val) { return S2.mark(E, kind, val); },
    settle: function (E) { return S2.goalSettle(E, 'ui'); },
    advance: function (E) { return S2.advance(E); },
    attach: function (E) { S2.ensure(E); S2.goalInit(E); S2.actSync(E); return true; },
    replayUnlocks: function (E) { return S2.replayUnlocks(E); },
    onDone: function (fn) { return S2.onDone(fn); }
  };

  root.S2Goals = S2Goals;
  root.BakerStory2 = S2;
})(typeof window !== 'undefined' ? window : this);
