/* =========================================================
   终末地 · 协议交易终端 —— 界面层
   ========================================================= */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const money = n => '¥' + Math.round(n).toLocaleString('en-US');
  const num = (n, d) => Number(n).toFixed(d === undefined ? 1 : d);
  const pct = (x, d) => (x >= 0 ? '+' : '') + (x * 100).toFixed(d === undefined ? 2 : d) + '%';
  const cls = x => (x > 0 ? 'up' : x < 0 ? 'down' : 'flat');
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  const UI = {
    sim: null,
    sel: 'ORI',
    dir: 1,
    lots: 5,
    expiry: 10,
    filter: 'ALL',

    init() {
      this.sim = new Sim((Date.now() ^ 0x5f3759df) >>> 0);
      this.bind();
      this.render();
      window.addEventListener('resize', () => { clearTimeout(this._rz); this._rz = setTimeout(() => this.renderCharts(), 120); });
    },

    /* ---------------- 事件 ---------------- */
    bind() {
      document.addEventListener('click', e => {
        const el = e.target.closest('[data-act]');
        if (!el) return;
        const act = el.dataset.act;
        const sim = this.sim;
        try {
          switch (act) {
            case 'sel': this.sel = el.dataset.id; this.expiry = 10; this.render(); break;
            case 'dir': this.dir = Number(el.dataset.v); this.render(); break;
            case 'exp': this.expiry = Number(el.dataset.v); this.render(); break;
            case 'lots': this.lots = Math.min(40, Math.max(1, this.lots + Number(el.dataset.v))); this.render(); break;
            case 'open': {
              const r = sim.open(this.sel, this.expiry, this.dir, this.lots);
              this.toast(r.msg, r.ok ? 'ok' : 'err');
              this.render();
              break;
            }
            case 'close': {
              const r = sim.close(el.dataset.id);
              this.toast(r.msg, r.ok ? 'ok' : 'err');
              this.render();
              break;
            }
            case 'verify': {
              const r = sim.verify(el.dataset.id);
              this.toast(r.msg, r.ok ? 'ok' : 'err');
              this.render();
              break;
            }
            case 'build': {
              const r = sim.buildFacility(el.dataset.id);
              this.toast(r.msg, r.ok ? 'ok' : 'err');
              this.render();
              break;
            }
            case 'sell': {
              const com = sim.commodities[el.dataset.id];
              const r = sim.sellInv(el.dataset.id, com.inv);
              this.toast(r.msg, r.ok ? 'ok' : 'err');
              this.render();
              break;
            }
            case 'filter': this.filter = el.dataset.v; this.render(); break;
            case 'next': this.next(); break;
            case 'restart': this.restart(); break;
            case 'closemodal': $('#modal').classList.add('hidden'); break;
          }
        } catch (err) {
          console.error(err);
          this.toast('操作失败：' + err.message, 'err');
        }
      });

      document.addEventListener('keydown', e => {
        if (e.target.tagName === 'INPUT') return;
        if (e.code === 'Space') { e.preventDefault(); if ($('#modal').classList.contains('hidden')) this.next(); }
      });
    },

    next() {
      if (this.sim.ended) { this.showEnd(); return; }
      this.sim.nextTurn();
      this.render();
      if (this.sim.ended) this.showEnd();
    },

    restart() {
      this.sim = new Sim((Date.now() ^ 0x9e3779b9) >>> 0);
      this.sel = 'ORI'; this.dir = 1; this.lots = 5; this.expiry = 10; this.filter = 'ALL';
      $('#modal').classList.add('hidden');
      this.render();
    },

    toast(msg, kind) {
      const t = $('#toast');
      t.textContent = msg;
      t.className = 'toast show ' + (kind || '');
      clearTimeout(this._tt);
      this._tt = setTimeout(() => { t.className = 'toast'; }, 2200);
    },

    /* ---------------- 渲染 ---------------- */
    render() {
      const sim = this.sim;
      this.renderHeader();
      this.renderIntel();
      this.renderMarket();
      this.renderTicket();
      this.renderPositions();
      this.renderFacilities();
      this.renderDash();
      this.renderCharts();
      $('#btn-next').disabled = sim.ended;
      $('#btn-next').textContent = sim.ended ? '交易结束' : '推进回合 ▶';
    },

    renderHeader() {
      const s = this.sim;
      const eq = s.equity();
      $('#h-turn').textContent = 'D' + String(s.turn).padStart(2, '0') + ' / ' + s.maxTurn;
      $('#h-cash').textContent = money(s.cash);
      $('#h-equity').textContent = money(eq);
      $('#h-equity').className = 'v ' + (eq >= s.startCash ? 'up' : 'down');
      const m = s.marginUsed();
      $('#h-margin').textContent = Math.round(m / Math.max(eq, 1) * 100) + '%';
      $('#h-margin').className = 'v ' + (m > eq * 0.75 ? 'down' : '');
    },

    renderIntel() {
      const s = this.sim;
      const list = $('#intel-list');
      const prev = list.scrollTop;
      const map = { ALL: null, AA: ['AA'], EI: ['EI'], RI: ['RI', 'T2'], T2: ['RI', 'T2'], BM: ['BM'] };
      const allow = map[this.filter];
      const items = s.news.filter(n => !allow || allow.includes(n.outlet));

      $('#intel-count').textContent = s.news.length;

      list.innerHTML = items.map(n => {
        const o = DATA.OUTLETS[n.outlet];
        const dirTxt = n.dir > 0 ? '利多' : '利空';
        const comName = n.coms.map(c => s.commodities[c].name).join(' / ');
        let verifyHtml = '';
        if (n.verified === 'ok') verifyHtml = '<span class="vbadge ok">核实 · 一致</span>';
        else if (n.verified === 'bad') verifyHtml = '<span class="vbadge bad">核实 · 存疑</span>';
        else if (n.verified === 'none') verifyHtml = '<span class="vbadge none">核实 · 无法确认</span>';
        const canVerify = !n.verified && !n.resolved;
        const resultHtml = n.resolved
          ? `<div class="n-result ${n.truthy ? 'ok' : 'bad'}">${esc(n.result)}</div>`
          : '';
        return `
        <article class="news ${n.resolved ? 'done' : ''}" data-act="sel" data-id="${n.coms[0]}">
          <div class="n-top">
            <span class="n-out" style="color:${o.color}">${o.name}</span>
            <span class="n-tag">${o.tag}</span>
            <span class="n-turn">D${String(n.turn).padStart(2, '0')}</span>
          </div>
          <h3 class="n-head">${esc(n.headline)}</h3>
          <p class="n-body">${esc(n.body)}</p>
          <p class="n-close">${esc(n.close)}</p>
          <div class="n-foot">
            <span class="n-com">标的 · ${esc(comName)}</span>
            <span class="n-dir ${n.dir > 0 ? 'up' : 'down'}">${n.dir > 0 ? '▲' : '▼'} ${dirTxt}</span>
            <span class="cred" title="可信度 ${(n.cred * 100).toFixed(0)}%">
              <i style="width:${(n.cred * 100).toFixed(0)}%"></i>
            </span>
            ${verifyHtml}
            ${canVerify ? `<button class="vbtn" data-act="verify" data-id="${n.id}">核实 ¥1,500</button>` : ''}
          </div>
          ${n.verified && n.verifyText ? `<div class="n-vtext">${esc(n.verifyText)}</div>` : ''}
          ${resultHtml}
        </article>`;
      }).join('');

      list.scrollTop = prev;
    },

    renderMarket() {
      const s = this.sim;
      const rows = s.order.map(id => {
        const c = s.commodities[id];
        const h = c.hist;
        const prev = h.length > 1 ? h[h.length - 2].spot : c.spot;
        const d = c.spot - prev;
        const dPct = d / prev;
        const p10 = s.priceOf(id, 10), p20 = s.priceOf(id, 20), p30 = s.priceOf(id, 30);
        return `<tr data-act="sel" data-id="${id}" class="${this.sel === id ? 'active' : ''}">
          <td class="c-name"><b>${c.name}</b><em>${id}</em></td>
          <td class="num">${num(c.spot)}</td>
          <td class="num ${cls(d)}">${pct(dPct)}</td>
          <td class="num dim">${num(p10)}</td>
          <td class="num dim">${num(p20)}</td>
          <td class="num dim">${num(p30)}</td>
        </tr>`;
      }).join('');
      $('#market-body').innerHTML = rows;
      const c = s.commodities[this.sel];
      $('#mkt-title').textContent = c.name + ' · ' + c.en;
      $('#mkt-desc').textContent = c.sector + ' — ' + c.desc;
    },

    renderTicket() {
      const s = this.sim;
      const c = s.commodities[this.sel];
      const px = s.futures(this.sel, this.expiry);
      const notional = px * SIM_CONST.UNIT * this.lots;
      const margin = notional * SIM_CONST.MARGIN;
      $('#ticket').innerHTML = `
        <div class="tk-head">交易台 <span class="tk-sub">${c.name} / D${this.expiry}</span></div>
        <div class="tk-grid">
          <div class="seg-group">
            <button class="seg ${this.dir > 0 ? 'on long' : ''}" data-act="dir" data-v="1">做多</button>
            <button class="seg ${this.dir < 0 ? 'on short' : ''}" data-act="dir" data-v="-1">做空</button>
          </div>
          <div class="seg-group">
            ${[10, 20, 30].map(e => `<button class="seg ${this.expiry === e ? 'on' : ''}" ${e <= s.turn ? 'disabled' : ''} data-act="exp" data-v="${e}">D${e}</button>`).join('')}
          </div>
          <div class="lots">
            <button class="sq" data-act="lots" data-v="-1">−</button>
            <span class="lots-v">${this.lots}</span>
            <button class="sq" data-act="lots" data-v="1">+</button>
          </div>
        </div>
        <div class="tk-info">
          <span>报价 <b>${num(px)}</b></span>
          <span>名义 <b>${money(notional)}</b></span>
          <span>保证金 <b>${money(margin)}</b></span>
        </div>
        <button class="btn-open ${this.dir > 0 ? 'long' : 'short'}" data-act="open">
          ${this.dir > 0 ? '买入开仓（多）' : '卖出开仓（空）'} · ${this.lots} 手
        </button>`;
    },

    renderPositions() {
      const s = this.sim;
      const body = $('#pos-body');
      if (!s.positions.length) {
        body.innerHTML = `<tr><td colspan="8" class="empty">暂无持仓。读情报，等定价。</td></tr>`;
        return;
      }
      body.innerHTML = s.positions.map(p => {
        const px = s.priceOf(p.com, p.expiry);
        const pnl = s.unrealized(p);
        return `<tr>
          <td class="c-name">${s.commodities[p.com].name}</td>
          <td>D${p.expiry}</td>
          <td class="${p.lots > 0 ? 'up' : 'down'}">${p.lots > 0 ? '多' : '空'}</td>
          <td class="num">${Math.abs(p.lots)}</td>
          <td class="num dim">${num(p.entry)}</td>
          <td class="num">${num(px)}</td>
          <td class="num ${cls(pnl)}">${pnl >= 0 ? '+' : '−'}${money(Math.abs(pnl)).slice(1)}</td>
          <td><button class="mini" data-act="close" data-id="${p.id}">平仓</button></td>
        </tr>`;
      }).join('');
    },

    renderFacilities() {
      const s = this.sim;
      const built = {};
      s.facilities.forEach((f, i) => { built[f.def.id] = built[f.def.id] || []; built[f.def.id].push(i); });
      $('#fac-list').innerHTML = DATA.FACILITIES.map(def => {
        const list = built[def.id] || [];
        const owned = list.map(i => s.facilities[i]);
        const active = owned.filter(f => f.active).length;
        const building = owned.filter(f => f.buildLeft > 0);
        const status = building.length
          ? `<span class="fst build">建设中 · 剩 ${Math.max(...building.map(f => f.buildLeft))} 回合</span>`
          : active ? `<span class="fst on">产出中 ×${active}</span>` : '<span class="fst">未建设</span>';
        const disabled = s.cash < def.cost || s.ended;
        return `<div class="fac">
          <div class="fac-top"><b>${def.name}</b>${status}</div>
          <div class="fac-desc">${def.desc}</div>
          <div class="fac-bot">
            <span class="cost">${money(def.cost)}</span>
            <button class="mini" data-act="build" data-id="${def.id}" ${disabled ? 'disabled' : ''}>建设</button>
          </div>
        </div>`;
      }).join('');

      const invs = s.order.filter(id => s.commodities[id].inv > 0);
      $('#inv-list').innerHTML = invs.length
        ? invs.map(id => {
            const c = s.commodities[id];
            return `<div class="inv">
              <span><b>${c.name}</b> × ${c.inv}</span>
              <span class="dim">${money(c.inv * c.spot * 0.98)}</span>
              <button class="mini" data-act="sell" data-id="${id}">出售</button>
            </div>`;
          }).join('')
        : '<div class="empty" style="padding:10px 12px">库存为空。建造设施可稳定产出。</div>';
    },

    renderDash() {
      const s = this.sim;
      const eq = s.equity();
      const m = s.marginUsed();
      const upnl = s.positions.reduce((a, p) => a + s.unrealized(p), 0);
      const risk = m / Math.max(eq, 1);
      $('#metrics').innerHTML = [
        ['净值', money(eq), eq >= s.startCash ? 'up' : 'down'],
        ['可用资金', money(s.available()), s.available() < 0 ? 'down' : ''],
        ['保证金占用', money(m), risk > 0.75 ? 'down' : ''],
        ['风险度', Math.round(risk * 100) + '%', risk > 0.75 ? 'down' : risk > 0.45 ? 'warn' : ''],
        ['持仓浮盈', (upnl >= 0 ? '+' : '−') + money(Math.abs(upnl)).slice(1), cls(upnl)],
        ['已实现盈亏', (s.stats.realized >= 0 ? '+' : '−') + money(Math.abs(s.stats.realized)).slice(1), cls(s.stats.realized)],
        ['累计手续费', money(s.stats.fees), 'dim'],
        ['情报核实', s.stats.verified + ' 次', 'dim']
      ].map(([k, v, c]) => `<div class="metric"><span class="mk">${k}</span><span class="mv ${c || ''}">${v}</span></div>`).join('');

      $('#log-list').innerHTML = s.logs.slice(0, 40).map(l =>
        `<div class="log-i ${l.type}"><span class="lt">D${String(l.turn).padStart(2, '0')}</span>${esc(l.text)}</div>`
      ).join('');
    },

    renderCharts() {
      this.drawPriceChart();
      this.drawEquityChart();
    },

    /* ---------------- 曲线 ---------------- */
    base(cv) {
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth || 300, h = cv.clientHeight || 150;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      return { ctx, w, h };
    },

    axes(ctx, w, h, xMin, xMax, yMin, yMax, fmtY) {
      const L = 52, R = 14, T = 12, B = 20;
      ctx.strokeStyle = '#1d2127'; ctx.lineWidth = 1;
      ctx.font = '10px ui-monospace, Consolas, monospace';
      ctx.fillStyle = '#5f6672';
      for (let i = 0; i <= 4; i++) {
        const y = T + (h - T - B) * i / 4;
        ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(w - R, y); ctx.stroke();
        const val = yMax - (yMax - yMin) * i / 4;
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(fmtY(val), L - 6, y);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let t = xMin; t <= xMax; t += 5) {
        const x = L + (w - L - R) * (t - xMin) / (xMax - xMin);
        ctx.fillText('D' + t, x, h - B + 5);
      }
      return { L, R, T, B, x: t => L + (w - L - R) * (t - xMin) / (xMax - xMin), y: v => T + (h - T - B) * (1 - (v - yMin) / (yMax - yMin)) };
    },

    drawPriceChart() {
      const cv = $('#price-chart'); if (!cv) return;
      const s = this.sim, c = s.commodities[this.sel];
      const { ctx, w, h } = this.base(cv);
      const pts = c.hist;
      if (!pts.length) return;
      const all = [];
      pts.forEach(p => { all.push(p.spot); });
      const nearExp = [10, 20, 30].find(e => e >= s.turn) || 30;
      pts.forEach(p => all.push(p['f' + nearExp]));
      let lo = Math.min(...all), hi = Math.max(...all);
      const pad = Math.max((hi - lo) * 0.15, hi * 0.004);
      lo -= pad; hi += pad;
      const ax = this.axes(ctx, w, h, 1, s.maxTurn, lo, hi, v => v.toFixed(0));

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#8fb0ff';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      pts.forEach((p, i) => { const X = ax.x(p.turn), Y = ax.y(p['f' + nearExp]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      pts.forEach((p, i) => { const X = ax.x(p.turn), Y = ax.y(p.spot); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.stroke();

      const last = pts[pts.length - 1];
      const lx = ax.x(last.turn), ly = ax.y(last.spot);
      ctx.fillStyle = '#e8b64c'; ctx.beginPath(); ctx.arc(lx, ly, 2.6, 0, 7); ctx.fill();

      // 当前回合竖线
      ctx.strokeStyle = 'rgba(232,182,76,.18)';
      ctx.beginPath(); ctx.moveTo(lx, ax.T); ctx.lineTo(lx, h - ax.B); ctx.stroke();

      $('#price-legend').innerHTML =
        `<span><i style="background:#e8b64c"></i>现货 ${num(last.spot)}</span>
         <span><i style="background:#8fb0ff"></i>D${nearExp} 期货 ${num(last['f' + nearExp])}</span>`;
    },

    drawEquityChart() {
      const cv = $('#eq-chart'); if (!cv) return;
      const s = this.sim;
      const { ctx, w, h } = this.base(cv);
      const pts = s.eqHistory;
      if (!pts.length) return;
      const vals = pts.map(p => p.equity).concat([s.startCash]);
      let lo = Math.min(...vals), hi = Math.max(...vals);
      const pad = Math.max((hi - lo) * 0.18, 2000);
      lo -= pad; hi += pad;
      const ax = this.axes(ctx, w, h, 1, s.maxTurn, lo, hi, v => (v / 1000).toFixed(0) + 'k');

      // 本金基线
      ctx.strokeStyle = '#3a3f47'; ctx.setLineDash([3, 3]);
      const by = ax.y(s.startCash);
      ctx.beginPath(); ctx.moveTo(ax.L, by); ctx.lineTo(w - ax.R, by); ctx.stroke();
      ctx.setLineDash([]);

      // 面积
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(232,182,76,.20)');
      grad.addColorStop(1, 'rgba(232,182,76,0)');
      ctx.beginPath();
      pts.forEach((p, i) => { const X = ax.x(p.turn), Y = ax.y(p.equity); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.lineTo(ax.x(pts[pts.length - 1].turn), h - ax.B);
      ctx.lineTo(ax.x(pts[0].turn), h - ax.B);
      ctx.closePath(); ctx.fillStyle = grad; ctx.fill();

      ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      pts.forEach((p, i) => { const X = ax.x(p.turn), Y = ax.y(p.equity); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.stroke();

      const last = pts[pts.length - 1];
      ctx.fillStyle = '#e8b64c'; ctx.beginPath(); ctx.arc(ax.x(last.turn), ax.y(last.equity), 2.6, 0, 7); ctx.fill();
    },

    /* ---------------- 结算 ---------------- */
    showEnd() {
      const s = this.sim;
      const info = s.endInfo || {};
      const eq = info.finalEq != null ? info.finalEq : s.equity();
      const ratio = eq / s.startCash;
      const grade = info.grade || '—';
      $('#modal-body').innerHTML = `
        <div class="end-grade">${grade}</div>
        <div class="end-line">结算原因：${esc(info.reason || '手动结束')}</div>
        <div class="end-grid">
          <div><span>最终净值</span><b>${money(eq)}</b></div>
          <div><span>收益率</span><b class="${cls(ratio - 1)}">${pct(ratio - 1, 1)}</b></div>
          <div><span>交易次数</span><b>${s.stats.trades}</b></div>
          <div><span>已实现盈亏</span><b class="${cls(s.stats.realized)}">${money(s.stats.realized)}</b></div>
          <div><span>累计手续费</span><b>${money(s.stats.fees)}</b></div>
          <div><span>情报核实</span><b>${s.stats.verified} 次</b></div>
        </div>
        <p class="end-note">期货交易的是预期，不是事实。你赚的每一分钱，都来自别人对同一份情报的错误定价。</p>
        <div class="end-btns">
          <button class="btn-primary" data-act="restart">再来一局</button>
          <button class="btn-ghost" data-act="closemodal">留在此局</button>
        </div>`;
      $('#modal').classList.remove('hidden');
    }
  };

  window.addEventListener('DOMContentLoaded', () => UI.init());
  window.UI = UI;
})();
