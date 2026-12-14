/* Baker Terminal v17 · 世界与叙事层
 * 1) 信源家族树（转载链，源头可信度决定全链）
 * 2) 媒体可被收买（改偏向、留把柄、涨监察）
 * 3) 记者 / 编辑人设（同一信源不同人口径不同）
 * 4) 剧情章节（5 章，随回合推进并给世界施加轻微宏观扰动）
 * 5) 无限回合 + 每 50 回合季度结算与自动存档
 * 6) 首启新手引导（无存档时启动）
 * 原则：只做增量，不改主引擎交易逻辑；所有外部调用都带 try 兜底。
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  var root = window;
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.v17init) return;
  var D = root.BAKER_DATA17 || { JOURNALISTS: {}, GENERIC_J: null, CHAPTERS: [], BRIBE: {}, GUIDE: [] };
  var B = D.BRIBE || {};

  /* 开机一刻的存档快照：必须在任何自动存档写入之前采样 */
  var HAD_SAVE = (function () {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (/^baker\.(?:.+\.)?(auto|slot\d+)$/.test(k)) {
          var v = localStorage.getItem(k);
          if (v && v.length > 20) return true;
        }
      }
    } catch (e) { }
    return false;
  })();
  var GUIDE_DONE = (function () { try { return localStorage.getItem('baker.guide17') === 'done'; } catch (e) { return false; } })();

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function r1(v) { return (Math.round((v || 0) * 10) / 10).toFixed(1); }
  function pct(v, d) { return ((v || 0) * 100).toFixed(d == null ? 1 : d) + '%'; }
  function money(n) {
    var v = Math.round(n || 0), s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-¥' : '¥') + s;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function pick(a, rnd) { return a[Math.floor((rnd || Math.random)() * a.length)]; }

  /* ==================== 引擎层 ==================== */

  P.v17init = function () {
    if (this._v17) return this.v17;
    this._v17 = 1;
    this.v17 = {
      v: 17,
      chapter: 0,          // 已触发的章数（下标）
      chapterLog: [],
      pendingChapter: null,
      media: {},           // src -> { dir, until, amt }
      scandals: 0,
      reposts: 0,
      quarters: [],
      unlock: {}
    };
    if (!(this.maxTurn >= 1e6)) this.maxTurn = 1e6;
    this.endless = true;
    return this.v17;
  };

  /* ---- 记者分配 ---- */
  P.v17Journalist = function (src, code) {
    var R = (this.rand && typeof this.rand === 'function') ? this.rand() : Math.random();
    var list = D.JOURNALISTS && D.JOURNALISTS[src];
    if (!list || !list.length) return { name: (D.GENERIC_J && D.GENERIC_J.name) || '值班记者', trait: '', acc: 0, bias: 0, beat: [] };
    var beat = [], rest = [], i;
    for (i = 0; i < list.length; i++) {
      if (!code || !list[i].beat || !list[i].beat.length || list[i].beat.indexOf(code) >= 0) beat.push(list[i]);
      else rest.push(list[i]);
    }
    var pool = beat.length ? beat : (rest.length ? rest : list);
    var j = pool[Math.floor(R * pool.length)] || list[0];
    return { name: j.name, trait: j.trait, acc: j.acc || 0, bias: j.bias || 0, beat: j.beat || [] };
  };

  /* ---- 收买 ---- */
  P.v17BribeCost = function (src) {
    var t = 60;
    try { if (this.mediaTrustOf) t = this.mediaTrustOf(src).trust; } catch (e) { }
    var f = (B.src && B.src[src]) || 1;
    return Math.round(((B.base || 9000) + t * (B.perTrust || 220)) * f);
  };
  P.v17Bribe = function (src, dir) {
    var E = this, v = this.v17init();
    if (!src || (dir !== 'long' && dir !== 'short')) return { ok: false, msg: '参数错误' };
    if (this.turn < 30) return { ok: false, msg: '第一章还没打通这条路（第 30 回合后解锁）' };
    var cost = this.v17BribeCost(src);
    if ((this.cash || 0) < cost) return { ok: false, msg: '现金不足，需要 ' + money(cost) };
    this.cash -= cost;
    v.media[src] = { dir: dir, until: this.turn + (B.turns || 12), amt: cost };
    try { this.sus.insider += (B.sus || 5); } catch (e) { }
    var tag = dir === 'long' ? '偏多' : '偏空';
    try { this.pushLog('媒体合作：' + src + ' ' + tag + '，持续 ' + (B.turns || 12) + ' 回合，支出 ' + money(cost)); } catch (e) { }
    return { ok: true, msg: src + ' 已转向' + tag, cost: cost };
  };

  /* ---- 每回合：给新情报挂记者、转载链、收买加权、把柄风险 ---- */
  P.v17Decorate = function () {
    var E = this, v = this.v17init();
    var news = this.news || [];
    var i, n, j;
    for (i = 0; i < news.length; i++) {
      n = news[i];
      if (!n || n.j17) continue;
      var born = (typeof n.turn === 'number') ? n.turn : this.turn;
      if (this.turn - born > 14) { n.j17 = { name: '旧稿', trait: '', acc: 0, bias: 0 }; continue; }

      /* 记者 */
      j = this.v17Journalist(n.src, n.code);
      n.j17 = j;
      /* 口径微调：老记者的稿子更稳，新人更飘 */
      if (typeof n.cred === 'number') n.cred = clamp(n.cred + j.acc, 0.05, 0.98);
      n.v17bias = j.bias;

      /* 转载链：可能援引近期别家稿件 */
      if (!n.fromNews && this.rand() < 0.34) {
        var parent = null, best = -1;
        for (var k = 0; k < news.length; k++) {
          var q = news[k];
          if (!q || q === n || q.src === n.src) continue;
          if (!q.j17) continue;
          if (typeof q.code === 'string' && q.code !== n.code) continue;
          var age = this.turn - ((typeof q.turn === 'number') ? q.turn : this.turn);
          if (age < 1 || age > 6) continue;
          if (age < best || best < 0) { best = age; parent = q; }
        }
        if (parent) {
          n.fromNews = parent.id || parent.headline;
          n.origin = parent.origin || parent.src;
          n.chain = (parent.chain && parent.chain.length ? parent.chain.slice() : [parent.src]).concat([n.src]);
          n.repostOf = parent.code;
          if (typeof n.cred === 'number') n.cred = clamp(n.cred * 0.9, 0.05, 0.95);
          v.reposts++;
        }
      }

      /* 收买加权 */
      var m = v.media[n.src];
      if (m && m.until > this.turn && m.dir) {
        var same = (m.dir === 'long' && n.delta > 0) || (m.dir === 'short' && n.delta < 0);
        if (typeof n.cred === 'number') n.cred = clamp(n.cred * (same ? (B.boost || 1.2) : (B.damp || 0.8)), 0.05, 0.98);
        n.bribed = m.dir;
      }
    }

    /* 把柄：收买会被写成新闻 */
    var bribed = 0;
    for (var s in v.media) if (v.media[s] && v.media[s].until > this.turn) bribed++;
    if (bribed > 0 && this.rand() < (B.scandal || 0.12) * bribed) {
      v.scandals++;
      try { this.sus.abnormal += 8; } catch (e) { }
      try { this.pushLog('监察处立案：媒体合作记录外泄（第 ' + v.scandals + ' 次）'); } catch (e) { }
      v.lastScandal = this.turn;
    }
  };

  /* ---- 章节推进 ---- */
  P.v17ChapterTick = function () {
    var v = this.v17init(), CH = D.CHAPTERS || [], i;
    while (v.chapter < CH.length && this.turn >= CH[v.chapter].at) {
      var ch = CH[v.chapter];
      /* 宏观轻推：只碰确定存在的字段 */
      if (ch.mods) {
        for (var key in ch.mods) {
          var add = ch.mods[key];
          try { if (this.macro && typeof this.macro[key] === 'number') this.macro[key] += add; } catch (e) { }
        }
      }
      if (ch.unlock) for (i = 0; i < ch.unlock.length; i++) v.unlock[ch.unlock[i]] = true;
      v.chapter++;
      v.chapterLog.push({ id: ch.id, name: ch.name, at: this.turn });
      v.pendingChapter = ch.id;
      try { this.pushLog('【章节】' + ch.name + ' 开启'); } catch (e) { }
    }
  };

  /* ---- 季度结算（每 50 回合） ---- */
  P.v17Quarter = function () {
    var E = this, q = { turn: this.turn, equity: 0, saved: false, reports: false };
    try { if (typeof E.publishReports === 'function') { E.publishReports(); q.reports = true; } } catch (e) { }
    try { q.equity = (typeof E.equity === 'function') ? E.equity() : (E.cash || 0); } catch (e) { q.equity = E.cash || 0; }
    try {
      if (window.BakerSave) { var wr = BakerSave.write('auto', E.serialize()); q.saved = !!wr.ok; }
      else { localStorage.setItem('baker.auto', E.serialize()); q.saved = true; }
    } catch (e) { q.saved = false; }
    q.cash = this.cash || 0;
    try { q.sus = (this.sus && (this.sus.insider || 0) + (this.sus.abnormal || 0) + (this.sus.timing || 0) + (this.sus.verify || 0) + (this.sus.tax || 0)) || 0; } catch (e) { q.sus = 0; }
    try { this.pushLog('第 ' + this.turn + ' 回合季度结算' + (q.saved ? '，已自动存档' : '（自动存档失败）')); } catch (e) { }
    this.v17init().quarters.push(q);
    return q;
  };

  /* ---- 串到主循环上 ---- */
  var _adv = P.advance;
  if (typeof _adv === 'function') {
    P.advance = function () {
      var r = _adv.apply(this, arguments) || {};
      try {
        if (!r || !r.done) {
          this.v17init();
          this.v17ChapterTick();
          this.v17Decorate();
          if (this.turn > 0 && this.turn % 50 === 0) r.quarter = this.v17Quarter();
        }
      } catch (e) { /* 叙事层不许影响主流程 */ }
      return r;
    };
  }

  /* ---- 存档 ---- */
  var _ser = P.serialize;
  if (typeof _ser === 'function') {
    P.serialize = function () {
      var txt = _ser.call(this);
      try {
        var o = JSON.parse(txt);
        o.v17 = this.v17 || null;
        txt = JSON.stringify(o);
      } catch (e) { }
      return txt;
    };
  }
  var _from = BE.fromJSON;
  if (typeof _from === 'function') {
    BE.fromJSON = function (txt) {
      var E = _from.call(this, txt);
      try {
        if (E && E.v17init && typeof txt === 'string') {
          var o = JSON.parse(txt);
          if (o && o.v17) { E.v17init(); E.v17 = o.v17; }
        }
      } catch (e) { }
      return E;
    };
  }

  /* ==================== 界面层 ==================== */

  var SOURCES = ['AA', 'EI', 'RI', 'T2', 'BM', 'LN'];
  var SRC_NAME = { AA: '协议通讯社', EI: '终末地内刊', RI: '罗德岛简报', T2: '塔卫二观察者', BM: '黑市暗语', LN: '龙门商业联合会' };

  function E() { return root.__baker; }

  function v17Modal(title, html, wide) {
    var old = $('#v17m'); if (old) old.remove();
    var m = document.createElement('div');
    m.id = 'v17m'; m.className = 'v17m' + (wide ? ' wide' : '');
    m.innerHTML = '<div class="v17m-box"><div class="v17m-hd"><b>' + esc(title) + '</b>' +
      '<span class="v17m-x" data-v17="close">关闭</span></div>' +
      '<div class="v17m-bd">' + html + '</div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (ev) {
      if (ev.target === m || (ev.target.dataset && ev.target.dataset.v17 === 'close')) m.remove();
    });
  }

  /* ---- 世界线 ---- */
  function renderWorld() {
    var pane = $('#pane-world'); if (!pane) return;
    var e = E(); if (!e) return;
    var v = e.v17 || e.v17init();
    var CH = D.CHAPTERS || [];
    var cur = v.chapter > 0 ? CH[v.chapter - 1] : null;
    var nxt = v.chapter < CH.length ? CH[v.chapter] : null;
    var h = '';
    h += '<div class="v17card">';
    h += '<div class="v17hd">剧情章节</div>';
    if (cur) {
      h += '<div class="v17ch"><div class="v17ch-n">' + esc(cur.name) + ' <span class="v17ch-t">D' + (v.chapterLog[v.chapterLog.length - 1] ? v.chapterLog[v.chapterLog.length - 1].at : 1) + ' 开启</span></div>' +
        '<div class="v17ch-l">' + esc(cur.lead) + '</div>' +
        '<div class="v17ch-b">' + esc(cur.body) + '</div></div>';
    } else {
      h += '<div class="v17ch"><div class="v17ch-l">尚无章节。</div></div>';
    }
    if (nxt) h += '<div class="v17next">下一章：<b>' + esc(nxt.name) + '</b> · 第 ' + nxt.at + ' 回合（还差 ' + Math.max(0, nxt.at - e.turn) + ' 回合）</div>';
    else h += '<div class="v17next">所有章节已经解锁。世界线走到这里，剩下的由你自己写。</div>';
    h += '<div class="v17row">';
    h += '<span class="v17tag' + (v.unlock.bribe ? ' on' : '') + '">媒体收买 ' + (v.unlock.bribe ? '已解锁' : '未解锁') + '</span>';
    h += '<span class="v17tag' + (e.endless ? ' on' : '') + '">无限回合 ' + (e.endless ? '已开启' : '关闭') + '</span>';
    h += '<span class="v17tag">转载 ' + (v.reposts || 0) + ' 次</span>';
    h += '<span class="v17tag' + (v.scandals ? ' bad' : '') + '">把柄 ' + (v.scandals || 0) + ' 次</span>';
    h += '</div></div>';

    h += '<div class="v17card"><div class="v17hd">季度结算</div>';
    if (!v.quarters || !v.quarters.length) h += '<div class="v17empty">还没有到第 50 回合。每 50 回合会做一次季度结算，并自动写一份存档。</div>';
    else {
      h += '<table class="v17tab"><thead><tr><th>回合</th><th>净值</th><th>现金</th><th>监察</th><th>存档</th></tr></thead><tbody>';
      for (var i = v.quarters.length - 1; i >= 0 && i > v.quarters.length - 9; i--) {
        var q = v.quarters[i];
        h += '<tr><td>D' + q.turn + '</td><td>' + money(q.equity) + '</td><td>' + money(q.cash) + '</td><td>' + (q.sus || 0) + '</td><td>' + (q.saved ? '✓' : '✗') + '</td></tr>';
      }
      h += '</tbody></table>';
    }
    h += '</div>';

    h += '<div class="v17card"><div class="v17hd">章节年表</div><div class="v17list">';
    for (var k = 0; k < CH.length; k++) {
      var on = k < v.chapter;
      h += '<div class="v17li' + (on ? ' on' : '') + '"><b>' + esc(CH[k].name) + '</b><span>第 ' + CH[k].at + ' 回合' + (on ? ' · 已开启' : '') + '</span></div>';
    }
    h += '</div></div>';
    pane.innerHTML = h;
    pane.dataset.v17 = '1';
  }

  /* ---- 渠道页附加：媒体收买 + 记者名单 ---- */
  function renderChanExtra() {
    var pane = $('#pane-chan'); if (!pane) return;
    var e = E(); if (!e) return;
    var v = e.v17 || e.v17init();
    var old = $('#v17chan'); if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'v17chan';
    var h = '';
    /* 媒体 */
    h += '<div class="v17card"><div class="v17hd">媒体收买 <span class="v17sub">改偏向 · 会留下把柄</span></div>';
    if (!v.unlock.bribe) h += '<div class="v17tip">第 30 回合（第二章）之后才会有人愿意接这笔钱。</div>';
    else {
      h += '<div class="v17tip">指向哪边，这家媒体下一批稿件就更像哪边。持续 ' + (B.turns || 12) + ' 回合，监察值 +' + (B.sus || 5) + '，每回合有 ' + Math.round((B.scandal || 0.12) * 100) + '% 概率被写成把柄。</div>';
      h += '<table class="v17tab"><thead><tr><th>信源</th><th>可信</th><th>倾向</th><th>价码</th><th>操作</th></tr></thead><tbody>';
      for (var i = 0; i < SOURCES.length; i++) {
        var s = SOURCES[i], tr = 60;
        try { if (e.mediaTrustOf) tr = e.mediaTrustOf(s).trust; } catch (x) { }
        var m = v.media[s];
        var live = m && m.until > e.turn;
        h += '<tr><td>' + esc(SRC_NAME[s] || s) + '</td><td>' + Math.round(tr) + '</td><td>' +
          (live ? (m.dir === 'long' ? '偏多' : '偏空') + '（剩 ' + (m.until - e.turn) + '）' : '中立') + '</td><td>' + money(e.v17BribeCost(s)) + '</td><td>' +
          '<button class="v17btn" data-v17="bribe" data-src="' + s + '" data-dir="long">买多</button>' +
          '<button class="v17btn alt" data-v17="bribe" data-src="' + s + '" data-dir="short">买空</button></td></tr>';
      }
      h += '</tbody></table>';
    }
    h += '</div>';
    /* 记者 */
    h += '<div class="v17card"><div class="v17hd">记者名单 <span class="v17sub">同一家，不同人</span></div><div class="v17js">';
    for (var k = 0; k < SOURCES.length; k++) {
      var src = SOURCES[k], list = (D.JOURNALISTS || {})[src] || [];
      h += '<div class="v17j"><div class="v17j-s">' + esc(SRC_NAME[src] || src) + '</div>';
      for (var n = 0; n < list.length; n++) {
        var j = list[n];
        var dirTxt = j.bias > 0.08 ? '偏多' : (j.bias < -0.08 ? '偏空' : '中性');
        h += '<div class="v17j-r"><b>' + esc(j.name) + '</b><span class="v17j-t">' + esc(j.trait) + '</span>' +
          '<span class="v17j-m ' + (dirTxt === '偏多' ? 'up' : dirTxt === '偏空' ? 'dn' : '') + '">' + dirTxt + '</span></div>';
      }
      h += '</div>';
    }
    h += '</div></div>';
    box.innerHTML = h;
    var anchor = pane.querySelector('.v16card:last-child') || pane.lastElementChild;
    if (anchor && anchor.parentNode === pane) pane.insertBefore(box, anchor.nextSibling);
    else pane.appendChild(box);
  }

  /* ---- 新闻卡装饰：记者 / 源头链 ---- */
  function decorateNewsCards() {
    var e = E(); if (!e || !e.news) return;
    var map = {};
    for (var i = 0; i < e.news.length; i++) if (e.news[i] && e.news[i].id) map[e.news[i].id] = e.news[i];
    $$('#pane-news .newscard').forEach(function (card) {
      var b = card.querySelector('[data-act="verify"]');
      var id = b && b.getAttribute('data-id');
      var n = id ? map[id] : null;
      if (!n) return;
      if (card.dataset.v17 === '1') return;
      card.dataset.v17 = '1';
      var line = document.createElement('div');
      line.className = 'v17meta';
      var s = '';
      if (n.j17 && n.j17.name) s += '<span class="v17j-tag">' + esc(n.j17.name) + '</span>';
      if (n.chain && n.chain.length) s += '<span class="v17chain">源头 ' + n.chain.map(function (x) { return esc(x); }).join(' → ') + '</span>';
      if (n.bribed) s += '<span class="v17br">受指使</span>';
      if (!s) return;
      line.innerHTML = s;
      card.appendChild(line);
    });
  }

  /* ---- 章节事件 ---- */
  var shownChapter = null;
  function chapterWatcher() {
    var e = E(); if (!e || !e.v17) return;
    var id = e.v17.pendingChapter;
    if (!id || id === shownChapter) return;
    shownChapter = id;
    e.v17.pendingChapter = null;
    var ch = null, CH = D.CHAPTERS || [];
    for (var i = 0; i < CH.length; i++) if (CH[i].id === id) ch = CH[i];
    if (!ch) return;
    v17Modal(ch.name, '<div class="v17ch-l">' + esc(ch.lead) + '</div><div class="v17ch-b">' + esc(ch.body) + '</div>' +
      (ch.unlock && ch.unlock.length ? '<div class="v17tip">解锁：' + ch.unlock.map(function (x) { return x === 'bribe' ? '媒体收买' : x; }).join('、') + '</div>' : ''));
  }

  /* ---- 季度摘要 ---- */
  function quarterWatcher() {
    var e = E(); if (!e || !e.v17 || !e.v17.lastQuarter) return;
    var q = e.v17.lastQuarter;
    e.v17.lastQuarter = null;
    v17Modal('第 ' + q.turn + ' 回合 · 季度结算',
      '<div class="v17q"><div><span>净值</span><b>' + money(q.equity) + '</b></div>' +
      '<div><span>现金</span><b>' + money(q.cash) + '</b></div>' +
      '<div><span>监察</span><b>' + (q.sus || 0) + '</b></div>' +
      '<div><span>自动存档</span><b>' + (q.saved ? '已写入' : '失败') + '</b></div></div>' +
      '<div class="v17tip">季度不结束游戏：结算完继续推进，下一季度在第 ' + (q.turn + 50) + ' 回合。</div>');
  }

  /* ==================== 新手引导 ==================== */

  var g = { on: false, i: 0, el: null, hole: null };

  function guideSteps() { return D.GUIDE || []; }

  function guideShow(i) {
    var steps = guideSteps();
    if (!steps.length) return;
    g.i = clamp(i, 0, steps.length - 1);
    var st = steps[g.i];
    if (!g.el) {
      g.el = document.createElement('div');
      g.el.className = 'g17';
      document.body.appendChild(g.el);
      g.hole = document.createElement('div');
      g.hole.className = 'g17-hole';
      document.body.appendChild(g.hole);
    }
    if (st.tab) {
      var btn = $('[data-tab="' + st.tab + '"]');
      if (btn && !btn.classList.contains('on')) btn.click();
    }
    g.el.innerHTML =
      '<div class="g17-h"><span>新手引导 ' + (g.i + 1) + '/' + steps.length + '</span>' +
      '<span class="g17-x" data-g="skip">跳过</span></div>' +
      '<div class="g17-t">' + esc(st.title) + '</div>' +
      '<div class="g17-b">' + esc(st.body).replace(/\n/g, '<br>') + '</div>' +
      '<div class="g17-f">' +
      '<button class="v17btn" data-g="prev"' + (g.i === 0 ? ' disabled' : '') + '>上一步</button>' +
      '<button class="v17btn on" data-g="next">' + (g.i >= steps.length - 1 ? '完成' : '下一步') + '</button>' +
      '</div>';
    setTimeout(function () { guideHole(st.target); }, 120);
  }

  function guideHole(sel) {
    if (!g.hole) return;
    if (!sel) { g.hole.style.display = 'none'; return; }
    var t = null;
    try { t = $(sel); } catch (e) { }
    if (!t || !t.getBoundingClientRect) { g.hole.style.display = 'none'; return; }
    var r = t.getBoundingClientRect();
    if (!r.width && !r.height) { g.hole.style.display = 'none'; return; }
    g.hole.style.display = 'block';
    g.hole.style.left = Math.max(0, r.left - 6) + 'px';
    g.hole.style.top = Math.max(0, r.top - 6) + 'px';
    g.hole.style.width = Math.min(window.innerWidth - 12, r.width + 12) + 'px';
    g.hole.style.height = Math.min(window.innerHeight - 12, r.height + 12) + 'px';
  }

  function guideStart() {
    if (g.on) return;
    g.on = true;
    guideShow(0);
  }
  function guideEnd() {
    g.on = false;
    if (g.el) g.el.remove();
    if (g.hole) g.hole.remove();
    g.el = g.hole = null;
    try { localStorage.setItem('baker.guide17', 'done'); } catch (e) { }
  }

  function bindGuide() {
    document.addEventListener('click', function (ev) {
      var d = ev.target && ev.target.dataset;
      if (!d || !d.g) return;
      if (d.g === 'next') {
        if (g.i >= guideSteps().length - 1) guideEnd();
        else guideShow(g.i + 1);
      } else if (d.g === 'prev') guideShow(g.i - 1);
      else if (d.g === 'skip') guideEnd();
    }, true);
    window.addEventListener('resize', function () {
      if (!g.on) return;
      var st = guideSteps()[g.i];
      if (st) guideHole(st.target);
    });
  }

  /* ==================== 启动 ==================== */

  function bindEvents() {
    document.addEventListener('click', function (ev) {
      var d = ev.target && ev.target.dataset;
      if (!d || !d.v17) return;
      var e = E(); if (!e) return;
      if (d.v17 === 'bribe') {
        var r = e.v17Bribe(d.src, d.dir);
        if (r.ok) { v17Toast(r.msg); renderChanExtra(); }
        else v17Toast(r.msg, true);
      }
    }, true);
    /* 顶栏加一个引导入口 */
    var top = $('#top') || $('.top') || $('header');
    if (top && !$('#g17btn')) {
      var b = document.createElement('span');
      b.id = 'g17btn'; b.className = 'g17btn'; b.textContent = '?';
      b.title = '新手引导';
      b.addEventListener('click', function () { if (g.on) guideEnd(); else { g.on = true; guideShow(0); } });
      top.appendChild(b);
    }
  }

  function v17Toast(msg, bad) {
    var t = document.createElement('div');
    t.className = 'v17toast' + (bad ? ' bad' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 1600);
    setTimeout(function () { t.remove(); }, 2200);
  }

  var injected = false;
  function inject() {
    var e = E(); if (!e) return;
    try { e.v17init(); } catch (x) { return; }
    injected = true;
    var pw = $('#pane-world');
    if (pw && !pw.classList.contains('hide') && !pw.querySelector('.v17card')) renderWorld();
    var pc = $('#pane-chan');
    if (pc && !pc.classList.contains('hide') && !$('#v17chan')) renderChanExtra();
    decorateNewsCards();
    chapterWatcher();
    quarterWatcher();
  }

  function boot() {
    bindGuide();
    bindEvents();
    /* 季度结算结果转成 UI 事件 */
    var e = E();
    if (e) {
      var _q = e.v17Quarter;
      if (_q) {
        e.v17Quarter = function () {
          var r = _q.apply(this, arguments);
          try { this.v17init().lastQuarter = r; } catch (x) { }
          return r;
        };
      }
      try { e.v17init(); if (e.v17ChapterTick) e.v17ChapterTick(); } catch (x) { }
    }
    /* 设备里没有存档 -> 首启自带引导 */
    if (!HAD_SAVE && !GUIDE_DONE && guideSteps().length) {
      setTimeout(function () { if (!g.on) { g.on = true; guideShow(0); } }, 800);
    }
    setInterval(inject, 400);
    setTimeout(inject, 300);
  }

  root.BAKER_V17 = { init: boot, renderWorld: renderWorld, renderChanExtra: renderChanExtra, guide: function () { guideStart(); } };

  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(boot, 60);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
})();
