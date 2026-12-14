/* Baker Terminal v16ops — 经营线：公司主体 / 账本 / 招标 / 研发 / 物流路线
 * 规则：
 *  · 普通模式开局没有公司，必须先注册（付注册费、满足最低资本）；
 *  · 沉浸模式默认是「终末地工业 · 塔卫二分部」，直接接手营业线与账本；
 *  · 所有经营动作走同一本账：收入 / 成本 / 研发 / 招标 / 物流。
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  var root = window;
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.corpInit) return;

  var REG_FEE = 5000;              // 注册费
  var MIN_CAPITAL = 50000;         // 最低实缴资本
  var RD_COST = 20000;             // 一次研发
  var RD_MAX = 5;
  var TENDER_EVERY = 6;            // 每 6 回合一次招标

  var SECTORS = {
    mine: { id: 'mine', name: '采掘与初加工', code: 'TSE.ORG', desc: '拿矿、粗炼、赚周期的钱', px: 1.0 },
    maker: { id: 'maker', name: '装备与制造', code: 'TSE.DEV', desc: '装配、精加工、吃订单的钱', px: 1.04 },
    trade: { id: 'trade', name: '贸易与物流', code: 'TPE.PLY', desc: '搬运、套利、赚差价的钱', px: 0.97 }
  };
  var ROUTES = {
    std: { id: 'std', name: '常规路线', cost: 1.0, speed: 1.0, note: '不额外花钱，也不额外快' },
    fast: { id: 'fast', name: '加急路线', cost: 1.12, speed: 1.35, note: '运费 +12%，交付更快' },
    bulk: { id: 'bulk', name: '大宗路线', cost: 0.9, speed: 0.82, note: '运费 −10%，但交付更慢' }
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function money(n) {
    var v = Math.round(n || 0), s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-¥' : '¥') + s;
  }

  /* ═══════════ 1. 公司主体 ═══════════ */

  P.corpInit = function () {
    if (this._v16ops) return this.corp;
    this._v16ops = 1;
    if (this.corp === undefined) this.corp = null;
    this.corpSeq = this.corpSeq || 0;
    // 沉浸模式：默认接手终末地工业塔卫二分部
    if (!this.corp && this.immersive) {
      this.corp = {
        name: '终末地工业 · 塔卫二分部',
        sector: 'mine',
        branch: true,
        regTurn: this.turn || 1,
        cash: 0, rdLv: 0, route: 'std',
        revenue: 0, cost: 0, rdSpend: 0, tenderPnl: 0,
        tenders: [], done: 0, fail: 0, tender: null, seq: 0,
        log: [{ turn: this.turn || 1, txt: '接手塔卫二分部，账本从今天开始记' }]
      };
    }
    return this.corp;
  };

  P.corpCreate = function (name, sectorId) {
    var self = this;
    this.corpInit();
    if (this.corp) return { ok: false, msg: '你已经有一家公司了' };
    var sec = SECTORS[sectorId] || SECTORS.mine;
    name = String(name || '').trim().slice(0, 18) || (sec.name + '合作社');
    if (this.cash < MIN_CAPITAL + REG_FEE) {
      return { ok: false, msg: '实缴资本至少 ' + money(MIN_CAPITAL) + '，再加注册费 ' + money(REG_FEE) };
    }
    this.cash -= REG_FEE;
    this.fees = this.fees || {};
    this.fees.reg = (this.fees.reg || 0) + REG_FEE;
    this.corp = {
      name: name, sector: sec.id, regTurn: this.turn, cash: 0,
      rdLv: 0, route: 'std',
      revenue: 0, cost: 0, rdSpend: 0, tenderPnl: 0,
      tenders: [], done: 0, fail: 0, tender: null, seq: 0,
      log: [{ turn: this.turn, txt: '注册成立，注册资本 ' + money(MIN_CAPITAL) + '（实缴）' }]
    };
    this.pushLog('公司「' + name + '」注册成立，支付注册费 ' + money(REG_FEE), 'info');
    return { ok: true, msg: '公司「' + name + '」已成立' };
  };

  P.corpSectors = function () { return SECTORS; };
  P.corpRoutes = function () { return ROUTES; };

  P.corpRoute = function (k) {
    var c = this.corpInit(); if (!c) return { ok: false, msg: '先成立公司' };
    if (!ROUTES[k]) return { ok: false, msg: '没有这条路线' };
    c.route = k;
    return { ok: true, msg: '物流改为「' + ROUTES[k].name + '」：' + ROUTES[k].note };
  };

  P.corpRd = function () {
    var c = this.corpInit(); if (!c) return { ok: false, msg: '先成立公司' };
    if (c.rdLv >= RD_MAX) return { ok: false, msg: '研发已到顶（' + RD_MAX + ' 级）' };
    if (this.cash < RD_COST) return { ok: false, msg: '研发要 ' + money(RD_COST) + '，现金不够' };
    this.cash -= RD_COST;
    c.rdSpend += RD_COST;
    c.rdLv += 1;
    c.log.push({ turn: this.turn, txt: '研发投入 ' + money(RD_COST) + '，工艺等级升到 Lv' + c.rdLv });
    this.pushLog('研发投入 ' + money(RD_COST) + '，经营效率与售价系数提升', 'info');
    return { ok: true, msg: '研发升到 Lv' + c.rdLv + '（售价 +' + Math.round(c.rdLv * 2.5) + '%，成本 −' + Math.round(c.rdLv * 1.5) + '%）' };
  };

  /* 售价 / 成本的经营加成 */
  P.corpPxMul = function () {
    var c = this.corp; if (!c) return 1;
    var sec = SECTORS[c.sector] || SECTORS.mine;
    var rt = ROUTES[c.route] || ROUTES.std;
    return sec.px * (1 + (c.rdLv || 0) * 0.025) / rt.cost;
  };
  P.corpCostMul = function () {
    var c = this.corp; if (!c) return 1;
    var rt = ROUTES[c.route] || ROUTES.std;
    return rt.cost * (1 - (c.rdLv || 0) * 0.015);
  };

  /* ═══════════ 2. 招标 ═══════════ */

  P.corpNewTender = function () {
    var c = this.corpInit(); if (!c) return null;
    var codes = ['TSE.GLD', 'TSE.DEV', 'TSE.ORG', 'TPE.PRS', 'TSE.IRN', 'TPE.PLY'];
    var code = codes[Math.floor(Math.random() * codes.length)];
    var cm = this.cm && this.cm[code];
    var px = cm ? cm.spot : 1000;
    var lots = 20 + Math.floor(Math.random() * 40);          // 20–59 单位
    var prem = 1.03 + Math.random() * 0.09;                  // 比现货高 3%–12%
    var sec = SECTORS[c.sector] || SECTORS.mine;
    c.seq += 1;
    var t = {
      id: 'T-' + c.seq, code: code, qty: lots,
      price: Math.round(px * prem * sec.px * 100) / 100,
      deadline: this.turn + 5 + Math.floor(Math.random() * 4),
      taken: false, filled: 0, turn: this.turn
    };
    c.tender = t;
    return t;
  };

  P.corpTakeTender = function () {
    var c = this.corpInit(); if (!c) return { ok: false, msg: '先成立公司' };
    var t = c.tender;
    if (!t || t.taken) return { ok: false, msg: '当前没有可接的招标' };
    t.taken = true;
    this.pushLog('接下订单 ' + t.id + '：' + t.qty + ' 单位 ' + t.code + ' @ ¥' + t.price, 'info');
    return { ok: true, msg: '已接单 ' + t.id + '，' + t.qty + ' 单位，D' + t.deadline + ' 前交付' };
  };

  /* 每回合把仓库里的货按订单交付 */
  P.corpDeliver = function () {
    var c = this.corp, o = this.ops;
    if (!c || !o) return null;
    var t = c.tender;
    if (!t || !t.taken) return null;
    var inv = (o.inv || {})[t.code] || 0;
    var rt = ROUTES[c.route] || ROUTES.std;
    var cap = Math.ceil(t.qty * 0.45 * rt.speed);
    var q = Math.min(cap, Math.max(0, t.qty - t.filled), inv);
    if (q <= 0) return null;
    o.inv[t.code] = inv - q;
    t.filled += q;
    var amt = q * t.price;
    this.cash += amt;
    c.revenue += amt;
    c.tenderPnl += amt - q * (this.opsRealPrice ? this.opsRealPrice(t.code, q) : t.price * 0.95);
    if (t.filled >= t.qty) {
      c.done += 1;
      c.tenders.push({ id: t.id, code: t.code, qty: t.qty, price: t.price, ok: true });
      c.log.push({ turn: this.turn, txt: '订单 ' + t.id + ' 全部交付，收入 ' + money(amt) + '（+奖金 3%）' });
      this.cash += amt * 0.03;
      c.revenue += amt * 0.03;
      c.tender = null;
    }
    return { qty: q, amt: amt };
  };

  /* ═══════════ 3. 每日结转 ═══════════ */

  P.corpAdvance = function () {
    var c = this.corpInit();
    if (!c) return null;
    var o = this.ops;
    if (!o) return null;

    // 交付
    var d = this.corpDeliver();

    // 逾期判定
    var t = c.tender;
    if (t && t.taken && this.turn > t.deadline && t.filled < t.qty) {
      var pen = (t.qty - t.filled) * t.price * 0.18;
      this.cash -= pen;
      c.cost += pen;
      c.fail += 1;
      c.tenders.push({ id: t.id, code: t.code, qty: t.qty - t.filled, price: t.price, ok: false });
      c.log.push({ turn: this.turn, txt: '订单 ' + t.id + ' 逾期，违约金 ' + money(pen) });
      this.pushLog('订单逾期，赔付违约金 ' + money(pen), 'bad');
      c.tender = null;
    }

    // 新招标
    if (!c.tender && this.turn % TENDER_EVERY === 0) this.corpNewTender();

    // 把经营收支记进公司账
    if (o.lastReport) {
      c.revenue += o.lastReport.revenue || 0;
      c.cost += o.lastReport.cost || 0;
    }
    return d;
  };

  /* 账本：利润表 + 简版资产负债 */
  P.corpBook = function () {
    var c = this.corpInit();
    if (!c) return null;
    var o = this.ops || {};
    var invVal = 0, invQty = 0;
    Object.keys(o.inv || {}).forEach(function (k) {
      var cm = this.cm && this.cm[k];
      invQty += o.inv[k];
      invVal += o.inv[k] * (cm ? cm.spot : 0);
    }, this);
    var sites = (o.sites || []).length;
    var fixed = sites * 30000;                        // 粗估固定资产
    var rev = c.revenue, cost = c.cost + c.rdSpend;
    var net = rev - cost;
    return {
      name: c.name, sector: (SECTORS[c.sector] || SECTORS.mine).name,
      route: (ROUTES[c.route] || ROUTES.std).name, rd: c.rdLv,
      revenue: rev, cost: cost, rd: c.rdSpend, net: net,
      margin: rev > 0 ? net / rev : 0,
      invVal: invVal, invQty: invQty, fixed: fixed,
      assets: invVal + fixed, equity: invVal + fixed + c.cash,
      done: c.done, fail: c.fail, tender: c.tender, log: c.log.slice(-6)
    };
  };

  /* ═══════════ 4. 门槛：没有公司就不许动经营 ═══════════ */

  function gate(fn, label) {
    return function () {
      this.corpInit();
      if (!this.corp) return { ok: false, msg: '先注册一家公司，才能' + (label || '经营') };
      return fn.apply(this, arguments);
    };
  }
  ['opsBuild', 'opsUpgrade'].forEach(function (k) {
    var base = P[k];
    if (typeof base !== 'function') return;
    P[k] = gate(base, k === 'opsBuild' ? '建产线' : '升级产线');
  });
  ['ops11Repair', 'ops11Auto', 'ops11Qual', 'ops11Storage', 'ops11Hire', 'ops11Contract'].forEach(function (k) {
    var base = P[k];
    if (typeof base !== 'function') return;
    P[k] = gate(base, '经营产线');
  });

  /* 经营加成挂到出货价上 */
  var _real = P.opsRealPrice;
  if (typeof _real === 'function') {
    P.opsRealPrice = function (code, qty) {
      var v = _real.call(this, code, qty);
      var m = this.corpPxMul();
      return v * m;
    };
  }

  /* ═══════════ 5. 包装 advance ═══════════ */

  var _adv = P.advance;
  P.advance = function () {
    var lock = this.v14 && this.v14.busy;
    var r = _adv.apply(this, arguments);
    if (lock) return r;
    try { this.corpInit(); this.corpAdvance(); } catch (e) { console.warn('[v16ops]', e); }
    return r;
  };

  /* ═══════════ 6. UI ═══════════ */

  if (typeof document === 'undefined') return;
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function createCard() {
    var secs = Object.keys(SECTORS).map(function (k) {
      var s = SECTORS[k];
      return '<button class="v16-sec" data-v16ops="new" data-sec="' + k + '">' + s.name + '<small>' + s.desc + '</small></button>';
    }).join('');
    return '<div class="card" id="v16ops-create">'
      + '<div class="cardhead">还没有公司 <span class="dim">普通模式：先开一家</span></div>'
      + '<div class="v15-tip">经营线不是免费的：注册费 ¥' + REG_FEE + '，实缴资本至少 ¥' + MIN_CAPITAL + '。选一个行业，它会决定你的售价系数与专属订单。</div>'
      + '<div class="kv"><span>可用现金</span><b>' + money((root.__baker && root.__baker.cash) || 0) + '</b></div>'
      + '<div class="v16-btns">' + secs + '</div>'
      + '<div class="v16-row"><input id="v16ops-name" maxlength="18" placeholder="公司名（可留空自动取名）">'
      + '<button data-v16ops="create">注册公司</button></div>'
      + '<div class="v15-tip">想以终末地管理者身份开局？回大厅点「沉浸 · 管理员」，会直接接手「终末地工业 · 塔卫二分部」。</div>'
      + '</div>';
  }

  function corpCard(E) {
    var b = E.corpBook(); if (!b) return '';
    var t = b.tender;
    var tHtml = '';
    if (t) {
      tHtml = '<div class="v16-tender">'
        + '<div><span class="mono">' + t.id + '</span> ' + t.code + ' · ' + t.qty + ' 单位 @ ¥' + t.price + '</div>'
        + '<div class="dim">交付窗口：D' + t.deadline + ' 前' + (t.taken ? '，已交付 ' + t.filled + ' / ' + t.qty : '') + '</div>'
        + (t.taken ? '' : '<button data-v16ops="take">接单</button>')
        + '</div>';
    } else {
      tHtml = '<div class="dim" style="font-size:11px">当前没有招标，每 ' + TENDER_EVERY + ' 回合来一次</div>';
    }

    var routes = Object.keys(ROUTES).map(function (k) {
      var r = ROUTES[k];
      return '<button class="v16-rt' + (b.route === r.name ? ' on' : '') + '" data-v16ops="route" data-r="' + k + '">' + r.name + '</button>';
    }).join('');

    var log = (b.log || []).map(function (l) {
      return '<div class="v16-log"><span class="dim mono">D' + String(l.turn).padStart(2, '0') + '</span> ' + esc(l.txt) + '</div>';
    }).join('');

    return '<div class="card" id="v16ops-corp">'
      + '<div class="cardhead">' + esc(b.name) + ' <span class="dim">' + esc(b.sector) + (E.corp && E.corp.branch ? ' · 分部' : '') + '</span></div>'
      + '<div class="kv"><span>累计收入</span><b>' + money(b.revenue) + '</b></div>'
      + '<div class="kv"><span>累计成本</span><b>' + money(b.cost) + '</b></div>'
      + '<div class="kv"><span>净利润</span><b class="' + (b.net >= 0 ? 'up' : 'down') + '">' + money(b.net) + '</b></div>'
      + '<div class="kv"><span>净利率</span><b>' + (b.margin * 100).toFixed(1) + '%</b></div>'
      + '<div class="kv"><span>存货 / 固定资产</span><b>' + money(b.invVal) + ' / ' + money(b.fixed) + '</b></div>'
      + '<div class="kv"><span>订单 完成 / 违约</span><b>' + b.done + ' / ' + (b.fail || 0) + '</b></div>'
      + '<div class="kv"><span>工艺等级</span><b>Lv' + b.rd + ' <button class="v16-mini" data-v16ops="rd">研发 ¥' + RD_COST + '</button></b></div>'
      + '<div class="sechead">物流路线</div><div class="v16-btns">' + routes + '</div>'
      + '<div class="sechead">招标</div>' + tHtml
      + '<div class="sechead">账本</div><div class="v16-loglist">' + log + '</div>'
      + '</div>';
  }

  function inject() {
    var E = root.__baker; if (!E) return;
    var pane = $('#pane-factory'); if (!pane) return;
    var has = pane.querySelector('#v16ops-create, #v16ops-corp');
    var want = E.corp ? 'corp' : 'create';
    if (has && ((has.id === 'v16ops-corp' && want === 'corp') || (has.id === 'v16ops-create' && want === 'create'))) return;
    var el = pane.querySelector('#v16ops-corp, #v16ops-create');
    if (el) el.remove();
    pane.insertAdjacentHTML('afterbegin', want === 'corp' ? corpCard(E) : createCard());
  }

  function bind() {
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var b = t.closest('[data-v16ops]');
      if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      var E = root.__baker, act = b.dataset.v16ops, r;
      try {
        if (act === 'create') {
          var nm = ($('#v16ops-name') || {}).value || '';
          var sec = $('#v16ops-create .v16-sec.on');
          r = E.corpCreate(nm, sec ? sec.dataset.sec : 'mine');
        } else if (act === 'new') {
          var all = document.querySelectorAll('#v16ops-create .v16-sec');
          for (var i = 0; i < all.length; i++) all[i].classList.remove('on');
          b.classList.add('on');
          return;
        } else if (act === 'take') r = E.corpTakeTender();
        else if (act === 'rd') r = E.corpRd();
        else if (act === 'route') r = E.corpRoute(b.dataset.r);
      } catch (e) { r = { ok: false, msg: String(e && e.message || e) }; }
      if (r && r.msg && root.BAKER_TOAST) root.BAKER_TOAST(r.msg, r.ok ? '' : 'bad');
      if (root.__bakerRender) root.__bakerRender();
      setTimeout(inject, 0);
      setTimeout(inject, 120);
    }, true);
    setInterval(inject, 450);
  }

  function boot() {
    var E = root.__baker; if (!E) return;
    try { E.corpInit(); } catch (e) { console.warn('[v16ops init]', e); }
    bind();
  }
  if (document.readyState !== 'loading') setTimeout(boot, 90);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 90); });
})();
