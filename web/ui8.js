/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v8 界面层
   经营视图 / 基金·代币视图 / 沉浸模式（终末地工业管理员）
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var D = root.BAKER_DATA, C = root.BakerConst, U8 = root.BAKER_V8;
  if (!D || !U8) return;

  function $(s) { return document.querySelector(s); }
  function money(n) { return U8.money(n); }
  function pct(n, d) { if (n === null || n === undefined || isNaN(n)) return '—'; var s = (n > 0 ? '+' : '') + n.toFixed(d === undefined ? 2 : d) + '%'; return s; }
  function cls(n) { return n > 0 ? 'up' : (n < 0 ? 'down' : 'dim'); }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }

  function E() { return root.__baker; }

  /* ── 经营视图 ─────────────────────────────────────────── */
  function opsView() {
    var e = E(); e.v8init();
    var sm = e.opsSummary();
    var pw = sm.power;
    var ratio = pw.need ? Math.min(1, pw.supply / pw.need) : 1;

    var head = '<div class="opsh">'
      + '<div class="ostock"><label>资金库</label><b>' + money(e.cash) + '</b></div>'
      + '<div class="ostock"><label>设施</label><b>' + sm.sites + '<i>/' + (3 + sm.permits) + '</i></b></div>'
      + '<div class="ostock"><label>电力</label><b class="' + (ratio < 1 ? 'down' : 'up') + '">' + Math.round(pw.supply) + '<i>/' + Math.round(pw.need) + '</i></b></div>'
      + '<div class="ostock"><label>累计净利</label><b class="' + cls(sm.profit) + '">' + money(sm.profit) + '</b></div>'
      + '<div class="ostock"><label>管理局声望</label><b>' + sm.rep.toFixed(0) + '</b></div>'
      + '</div>';

    var powerBar = '<div class="pwbar"><span style="width:' + Math.min(100, ratio * 100) + '%" class="' + (ratio < 1 ? 'bad' : '') + '"></span></div>'
      + (ratio < 1 ? '<div class="warnline">电力不足：全线效率降至 ' + Math.round((0.55 + 0.45 * ratio) * 100) + '%，再建一座发电站或扩产前停一条线。</div>' : '');

    var sites = sm.sites ? e.ops.sites.map(function (s) {
      var t = U8.typeOf(s.type);
      var out = t.out ? (t.out.code.split('.')[1] + ' ×' + t.out.qty) : (t.coin ? 'SRC ×' + t.coin : '—');
      var inp = Object.keys(t.inp || {}).map(function (k) { return k.split('.')[1] + '×' + t.inp[k]; }).join(' + ') || '无';
      var upCost = Math.round(t.cost * (0.55 + 0.35 * s.lv) / 1000) * 1000;
      var sq = Math.round(t.cost * (0.4 + 0.12 * s.lv) / 1000) * 1000;
      return '<div class="sitecard">'
        + '<div class="sc-h"><b>' + t.name + '</b><span class="lv">Lv.' + s.lv + '</span>'
        + '<span class="sp"></span>'
        + (s.lv < 3 ? '<button class="mini" data-act="ops-up" data-id="' + s.id + '">扩建 ' + money(upCost) + '</button>' : '')
        + '<button class="mini ghost" data-act="ops-sell" data-id="' + s.id + '">出售 ' + money(sq) + '</button></div>'
        + '<div class="sc-b">产出 <b>' + out + '</b> · 投入 ' + inp
        + ' · 电力 ' + Math.abs(t.power) + ' · 人力 ' + (t.labor * s.lv)
        + ' · 日维持 ' + money(t.upkeep * (1 + 0.4 * (s.lv - 1)) + t.labor * s.lv * 26) + '</div>'
        + '<div class="sc-d dim">' + t.desc + '</div>'
        + '</div>';
    }).join('') : '<div class="empty">还没有产线。终末地工业管理员的第一件事：先建一座采矿站。</div>';

    var build = '<div class="buildrow"><span class="ovl">新建产线</span>'
      + U8.OPS_TYPES.map(function (t) {
        var dis = e.cash < t.cost ? ' ghost' : '';
        return '<button class="chip' + dis + '" data-act="ops-build" data-t="' + t.type + '">'
          + t.name + ' ' + money(t.cost) + '</button>';
      }).join('') + '</div>';

    var permit = '<div class="permrow"><span>产能许可 ' + sm.permits + ' 级（上限 ' + (3 + sm.permits) + ' 座）</span>'
      + (sm.permits < 3 ? '<button class="mini" data-act="ops-permit">申请扩容 ' + money(120000 * sm.permits) + '</button>' : '<span class="dim">已达最高等级</span>')
      + '</div>';

    var rep = sm.report ? ('<div class="repcard"><div class="secttl">上一交易日结 · D' + pad(e.turn) + '</div>'
      + '<div class="kv"><span>收入</span><b class="up">' + money(sm.report.revenue) + '</b></div>'
      + '<div class="kv"><span>成本</span><b class="down">' + money(sm.report.cost) + '</b></div>'
      + '<div class="kv"><span>净</span><b class="' + cls(sm.report.net) + '">' + money(sm.report.net) + '</b></div>'
      + (sm.report.lines || []).map(function (l) { return '<div class="repline dim">' + esc(l) + '</div>'; }).join('')
      + '</div>') : '';

    return '<div class="opsview">'
      + '<div class="opshead"><b>经营 · 终末地工业</b><span class="dim">产线 → 现货 → 资金库，与信息/交易共用同一套世界</span></div>'
      + head + powerBar
      + (e.immersive ? officeCard() : '')
      + '<div class="secttl">产线</div>' + sites
      + build + permit + rep
      + '</div>';
  }

  /* 沉浸模式：管理员办公室 */
  function officeCard() {
    var e = E();
    var d = new Date();
    var hh = d.getHours();
    var slot = hh < 6 ? '凌晨' : hh < 11 ? '上午' : hh < 14 ? '午后' : hh < 19 ? '傍晚' : '深夜';
    var lines = [];
    if (!e.ops.sites.length) {
      lines.push('「管理员，塔卫二的前线补给还指着我们，第一批产线什么时候动工？」—— 生产部 · 副部长');
    } else {
      lines.push('「今日产线综合效率 ' + Math.round((0.55 + 0.45 * (e.opsPower().ratio || 1)) * (1 + 0.06 * e.opsRnd()) * 100) + '%，' + slot + '巡检无异常。」—— 值班工程师');
    }
    if (e.ops.rep > 50) lines.push('「管理局那边对您这一季的表现……算是满意。」—— 联络官');
    if (e.cash < 30000) lines.push('「资金库只剩 ' + money(e.cash) + '，下周的工资和电费还没着落。」—— 财务');
    if (!lines.length) lines.push('「一切照常，管理员。」');
    return '<div class="office">'
      + '<div class="of-h">◈ 管理员办公室 · ' + slot + '</div>'
      + '<div class="of-id">终末地工业 · 塔卫二区 · 工业管理员</div>'
      + lines.map(function (l) { return '<div class="of-line">' + esc(l) + '</div>'; }).join('')
      + '<div class="of-meta dim">声望 ' + e.ops.rep.toFixed(0) + ' · 资金库 ' + money(e.cash)
      + ' · 持仓市值 ' + money(e.positions.reduce(function (a, p) { return a + Math.abs(p.lots * (p.kind === 'stock' ? 100 : 10) * p.price); }, 0)) + '</div>'
      + '</div>';
  }

  /* ── 基金 · 代币视图 ──────────────────────────────────── */
  function fundView() {
    var e = E(); e.v8init();
    var rows = e.funds.map(function (f) {
      var q = e.fundQuote(f.code);
      return '<tr data-act="fsel" data-code="' + f.code + '" class="' + (state.fundSel === f.code ? 'sel' : '') + '">'
        + '<td class="mono">' + f.code + '</td><td>' + f.name + '</td>'
        + '<td class="num">' + q.nav.toFixed(2) + '</td>'
        + '<td class="num ' + cls(q.chg) + '">' + pct(q.chg) + '</td>'
        + '<td class="num dim">' + (q.units ? q.units.toFixed(2) + ' 份' : '—') + '</td>'
        + '<td class="num">' + (q.units ? money(q.value) : '—') + '</td></tr>';
    }).join('');

    var coins = e.coinQuotes().map(function (c) {
      return '<tr data-act="csel" data-code="' + c.code + '" class="' + (state.coinSel === c.code ? 'sel' : '') + '">'
        + '<td class="mono">' + c.code + '</td><td>' + c.name + '</td>'
        + '<td class="num">' + c.price.toFixed(2) + '</td>'
        + '<td class="num ' + cls(c.chg) + '">' + pct(c.chg) + '</td>'
        + '<td class="num dim">' + c.vol.toFixed(0) + '%</td>'
        + '<td class="num dim">' + (c.held ? c.held + ' 手' : '—') + '</td></tr>';
    }).join('');

    var fs = e.fundQuote(state.fundSel || 'FD-TCI');
    var cs = e.coinQuotes().filter(function (x) { return x.code === (state.coinSel || 'SRC'); })[0] || e.coinQuotes()[0];

    return '<div class="fundview">'
      + '<div class="opshead"><b>基金 · 代币</b><span class="dim">基金按净值申购赎回（费 0.6%，管理费按日扣）；代币 24/7、无涨跌停</span></div>'
      + '<div class="secttl">基金（净值型）</div>'
      + '<table class="qtable"><thead><tr><th>代码</th><th>名称</th><th>净值</th><th>日涨跌</th><th>持有</th><th>市值</th></tr></thead><tbody>' + rows + '</tbody></table>'
      + '<div class="ticket">'
      + '<div class="trow"><label>申购/赎回</label><select id="sel-fund">'
      + e.funds.map(function (f) { return '<option value="' + f.code + '"' + (f.code === fs.code ? ' selected' : '') + '>' + f.name + ' @' + e.fundQuote(f.code).nav.toFixed(2) + '</option>'; }).join('')
      + '</select><input id="inp-fund" type="number" min="1000" step="1000" value="20000" class="numeric">'
      + '<span class="dim">金额 ¥</span></div>'
      + '<div class="trow btns"><button class="buy" data-act="fund-buy">申购</button>'
      + '<button class="sell" data-act="fund-sell">赎回</button></div></div>'
      + '<div class="secttl">虚拟货币（源石链）</div>'
      + '<table class="qtable"><thead><tr><th>代码</th><th>名称</th><th>价格</th><th>日涨跌</th><th>波动</th><th>持仓</th></tr></thead><tbody>' + coins + '</tbody></table>'
      + '<div class="ticket">'
      + '<div class="trow"><label>代币交易</label><select id="sel-coin">'
      + e.coins.map(function (c) { return '<option value="' + c.code + '"' + (c.code === cs.code ? ' selected' : '') + '>' + c.name + ' @' + c.price.toFixed(2) + '</option>'; }).join('')
      + '</select><input id="inp-coin" type="number" min="1" max="500" value="5">'
      + '<span class="dim">手 · 保证金 50% · 费 0.2%</span></div>'
      + '<div class="trow btns"><button class="buy" data-act="coin-trade" data-dir="1">买入</button>'
      + '<button class="sell" data-act="coin-trade" data-dir="-1">卖出</button></div></div>'
      + '</div>';
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ── 事件 ─────────────────────────────────────────────── */
  var state = { fundSel: 'FD-TCI', coinSel: 'SRC' };

  function refresh() {
    var btn = document.querySelector('.mktabs button.on') || document.querySelector('.mktabs button');
    if (btn) btn.click();
  }

  function toast(msg, kind) {
    if (typeof root.toast === 'function') return root.toast(msg, kind);
    var t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el) return;
    var act = el.dataset.act, e = E();
    if (!e) return;

    if (act === 'fsel') { state.fundSel = el.dataset.code; refresh(); return; }
    if (act === 'csel') { state.coinSel = el.dataset.code; refresh(); return; }

    if (act === 'ops-build') {
      var r0 = e.opsBuild(el.dataset.t);
      toast(r0.msg, r0.ok ? 'ok' : 'warn'); refresh(); return;
    }
    if (act === 'ops-up') {
      var r1 = e.opsUpgrade(el.dataset.id);
      toast(r1.msg, r1.ok ? 'ok' : 'warn'); refresh(); return;
    }
    if (act === 'ops-sell') {
      var r2 = e.opsSell(el.dataset.id);
      toast(r2.msg, r2.ok ? 'ok' : 'warn'); refresh(); return;
    }
    if (act === 'ops-permit') {
      var r3 = e.opsPermit();
      toast(r3.msg, r3.ok ? 'ok' : 'warn'); refresh(); return;
    }
    if (act === 'fund-buy' || act === 'fund-sell') {
      var sel = $('#sel-fund'); var amt = parseFloat(($('#inp-fund') || {}).value) || 0;
      var r4 = e.fundTrade(sel ? sel.value : 'FD-TCI', act === 'fund-buy' ? 1 : -1, amt);
      toast(r4.msg, r4.ok ? 'ok' : 'warn'); refresh(); return;
    }
    if (act === 'coin-trade') {
      var sc = $('#sel-coin'); var L = parseInt(($('#inp-coin') || {}).value, 10) || 1;
      var r5 = e.tradeCoin(sc ? sc.value : 'SRC', parseInt(el.dataset.dir, 10), L);
      toast(r5.msg, r5.ok ? 'ok' : 'warn'); refresh(); return;
    }
    if (act === 'imm') {
      e.v8init();
      e.immersive = !e.immersive;
      document.body.classList.toggle('imm', e.immersive);
      var b = document.getElementById('imm-badge');
      if (b) b.textContent = e.immersive ? '终末地工业 · 管理员' : '';
      toast(e.immersive ? '沉浸模式：你现在是终末地工业的塔卫二区管理员' : '已退出沉浸模式', 'ok');
      refresh(); return;
    }
  });

  /* URL 直开沉浸：?imm=1 */
  (function () {
    if (!/[?&]imm=1/.test(location.search)) return;
    var t = 0, iv = setInterval(function () {
      var e = E(); t++;
      if (e && e.v8init) {
        e.v8init(); e.immersive = true;
        document.body.classList.add('imm');
        var b = document.getElementById('imm-badge');
        if (b) b.textContent = '终末地工业 · 管理员';
        if (root.__bakerRender) root.__bakerRender();
        var ob = document.querySelector('[data-act="mkt"][data-m="ops"]');
        if (ob) ob.click();
        clearInterval(iv);
      }
      if (t > 60) clearInterval(iv);
    }, 50);
  })();

  root.BAKER_UI8 = { opsView: opsView, fundView: fundView, officeCard: officeCard, state: state };
})(typeof window !== 'undefined' ? window : this);
