/* =========================================================
   终末地 · 协议交易终端 —— 模拟内核
   世界真值(truth) → 现货(spot) → 预期溢价(pending) → 期货(futures)
   ========================================================= */
(function (global) {
  'use strict';

  const UNIT = 10;          // 1 手 = 10 单位
  const MARGIN = 0.12;      // 保证金比例
  const FEE = 0.0012;       // 手续费率
  const INV_FEE = 0.02;     // 库存出售折价

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  class Sim {
    constructor(seed) {
      this.seed = (seed >>> 0) || 1;
      this.rng = mulberry32(this.seed);
      this.turn = 1;
      this.maxTurn = 30;
      this.cash = 200000;
      this.startCash = 200000;
      this.order = DATA.COMMODITIES.map(c => c.id);
      this.commodities = {};
      this.order.forEach((id, i) => {
        const def = DATA.COMMODITIES[i];
        const s = this.r(-0.012, 0.012);
        this.commodities[id] = {
          id, name: def.name, en: def.en, base: def.base, unit: def.unit, sector: def.sector,
          desc: def.desc, truth: def.base, s, futNoise: this.r(-0.004, 0.004),
          spot: def.base * (1 + s), pending: [], inv: 0,
          hist: []
        };
      });
      this.positions = [];
      this.news = [];
      this.newsById = {};
      this.logs = [];
      this.facilities = [];
      this.eqHistory = [];
      this.seq = 0;
      this.newsSeq = 0;
      this.posSeq = 0;
      this.ended = false;
      this.endInfo = null;
      this.stats = { trades: 0, realized: 0, fees: 0, verified: 0, opened: 0 };
      this.order.forEach(id => {
        const c = this.commodities[id];
        c.hist.push({ turn: 1, spot: c.spot, f10: this.futures(id, 10), f20: this.futures(id, 20), f30: this.futures(id, 30) });
      });

      this.log('▸ 终端接入成功。塔卫二标准时 D01，账户初始资金 ¥200,000。', 'sys');
      this.log('▸ 可用合约：D10 / D20 / D30 三档交割。请通过信息板块与现货走势建立判断。', 'sys');
      this.genNews();
      this.snapshot();
    }

    /* ---------- 随机工具 ---------- */
    r(a, b) { return a + (b - a) * this.rng(); }
    pick(arr) { return arr[Math.floor(this.rng() * arr.length)]; }
    chance(p) { return this.rng() < p; }

    log(text, type) {
      this.logs.unshift({ turn: this.turn, text, type: type || 'info' });
      if (this.logs.length > 120) this.logs.pop();
    }

    /* ---------- 定价 ---------- */
    ramp(age) {
      if (age <= 0) return 0.30;
      if (age === 1) return 0.55;
      if (age === 2) return 0.80;
      return 1.0;
    }
    futures(comId, expiry) {
      const com = this.commodities[comId];
      const months = Math.max(0, expiry - this.turn) / 10;
      let m = 1;
      for (const p of com.pending) {
        m *= (1 + p.delta * p.belief * this.ramp(this.turn - p.turn));
      }
      const carry = 1 + 0.0035 * months;
      return com.spot * m * carry * (1 + com.futNoise);
    }
    priceOf(comId, expiry) {
      if (expiry <= this.turn) return this.commodities[comId].spot;
      return this.futures(comId, expiry);
    }

    /* ---------- 账户 ---------- */
    unrealized(pos) {
      const px = this.priceOf(pos.com, pos.expiry);
      return (px - pos.entry) * pos.lots * UNIT;
    }
    marginUsed() {
      let m = 0;
      for (const p of this.positions) {
        const px = this.priceOf(p.com, p.expiry);
        m += Math.abs(p.lots) * UNIT * px * MARGIN;
      }
      return m;
    }
    inventoryValue() {
      let v = 0;
      for (const id of this.order) v += this.commodities[id].inv * this.commodities[id].spot * (1 - INV_FEE);
      return v;
    }
    equity() {
      let e = this.cash + this.inventoryValue();
      for (const p of this.positions) e += this.unrealized(p);
      return e;
    }
    available() { return this.equity() - this.marginUsed(); }

    snapshot() {
      this.eqHistory.push({ turn: this.turn, equity: this.equity() });
    }

    /* ---------- 交易 ---------- */
    open(comId, expiry, dir, lots) {
      if (this.ended) return { ok: false, msg: '交易已结束' };
      lots = Math.floor(lots);
      if (!(lots > 0)) return { ok: false, msg: '手数无效' };
      if (expiry <= this.turn) return { ok: false, msg: '该合约已到期' };
      if (lots > 40) return { ok: false, msg: '单笔上限 40 手' };
      const totalLots = this.positions.filter(p => p.com === comId && p.expiry === expiry)
        .reduce((a, p) => a + Math.abs(p.lots), 0);
      if (totalLots + lots > 60) return { ok: false, msg: '该合约持仓上限 60 手' };

      const px = this.futures(comId, expiry);
      const notional = px * UNIT * lots;
      const margin = notional * MARGIN;
      const fee = notional * FEE;
      if (this.available() < margin + fee) {
        return { ok: false, msg: `可用资金不足（需 ¥${Math.round(margin + fee).toLocaleString()}）` };
      }
      this.cash -= fee;
      this.stats.fees += fee;
      this.stats.opened++;
      this.stats.trades++;
      const id = 'P' + (++this.posSeq);
      this.positions.push({
        id, com: comId, expiry, lots: dir * lots, entry: px, openedAt: this.turn,
        margin: margin
      });
      this.log(`开仓 ${dir > 0 ? '多' : '空'} ${this.commodities[comId].name} D${expiry} × ${lots} 手 @ ¥${px.toFixed(1)}`, 'trade');
      return { ok: true, msg: `成交：${dir > 0 ? '多' : '空'} ${this.commodities[comId].name} D${expiry} @ ¥${px.toFixed(1)}` };
    }

    close(posId) {
      const idx = this.positions.findIndex(p => p.id === posId);
      if (idx < 0) return { ok: false, msg: '持仓不存在' };
      const p = this.positions[idx];
      const px = this.priceOf(p.com, p.expiry);
      const pnl = (px - p.entry) * p.lots * UNIT;
      const notional = Math.abs(p.lots) * UNIT * px;
      const fee = notional * FEE;
      this.cash += pnl - fee;
      this.stats.fees += fee;
      this.stats.realized += pnl;
      this.positions.splice(idx, 1);
      this.stats.trades++;
      this.log(`平仓 ${this.commodities[p.com].name} D${p.expiry} × ${Math.abs(p.lots)} 手 @ ¥${px.toFixed(1)}，盈亏 ${pnl >= 0 ? '+' : ''}¥${Math.round(pnl).toLocaleString()}`, pnl >= 0 ? 'win' : 'loss');
      return { ok: true, msg: `平仓盈亏 ${pnl >= 0 ? '+' : ''}¥${Math.round(pnl).toLocaleString()}` };
    }

    /* ---------- 情报核实 ---------- */
    verify(newsId) {
      const n = this.newsById[newsId];
      if (!n) return { ok: false, msg: '情报不存在' };
      if (n.verified) return { ok: false, msg: '已核实过' };
      const COST = 1500;
      if (this.cash < COST) return { ok: false, msg: '现金不足，无法启动核实' };
      this.cash -= COST;
      this.stats.verified++;
      const roll = this.rng();
      if (roll < 0.90) {
        n.verified = n.truthy ? 'ok' : 'bad';
      } else {
        n.verified = 'none';
      }
      n.verifiedTurn = this.turn;
      const txt = DATA.VERIFY_TEXT[n.verified];
      n.verifyText = this.pick(txt);
      this.log(`核实情报 ${n.id}：${n.verified === 'ok' ? '一致' : n.verified === 'bad' ? '存在出入' : '无法核实'}（-¥1,500）`, 'intel');
      return { ok: true, msg: n.verifyText };
    }

    /* ---------- 经营 ---------- */
    buildFacility(defId) {
      const def = DATA.FACILITIES.find(f => f.id === defId);
      if (!def) return { ok: false, msg: '设施不存在' };
      if (this.cash < def.cost) return { ok: false, msg: '现金不足' };
      this.cash -= def.cost;
      this.facilities.push({ def, buildLeft: def.build, active: false, built: 0 });
      this.log(`启动建设：${def.name}（¥${def.cost.toLocaleString()}，工期 ${def.build} 回合）`, 'build');
      return { ok: true, msg: `${def.name} 已开工` };
    }

    sellInv(comId, units) {
      const com = this.commodities[comId];
      units = Math.min(Math.floor(units), com.inv);
      if (units <= 0) return { ok: false, msg: '库存不足' };
      const px = com.spot * (1 - INV_FEE);
      const revenue = units * px;
      this.cash += revenue;
      com.inv -= units;
      com.spot *= (1 - Math.min(units * 0.00025, 0.012));
      com.s = com.spot / com.truth - 1;
      this.log(`出售库存 ${com.name} × ${units} @ ¥${px.toFixed(1)}，回款 ¥${Math.round(revenue).toLocaleString()}`, 'trade');
      return { ok: true, msg: `回款 ¥${Math.round(revenue).toLocaleString()}` };
    }

    /* ---------- 新闻生成 ---------- */
    outletRoll() {
      const w = [['AA', 3.0], ['EI', 2.0], ['RI', 2.0], ['T2', 2.0], ['BM', 2.2]];
      const total = w.reduce((a, x) => a + x[1], 0);
      let t = this.rng() * total;
      for (const [id, ww] of w) { t -= ww; if (t <= 0) return id; }
      return 'AA';
    }
    credOf(outlet) {
      const m = { AA: [0.86, 0.96], EI: [0.76, 0.92], RI: [0.70, 0.88], T2: [0.55, 0.80], BM: [0.30, 0.75] };
      const [a, b] = m[outlet]; return this.r(a, b);
    }
    truthProb(outlet) {
      return { AA: 0.86, EI: 0.82, RI: 0.76, T2: 0.62, BM: 0.36 }[outlet];
    }

    genNews() {
      const count = this.chance(0.55) ? 3 : 2;
      const used = new Set();
      for (let i = 0; i < count; i++) {
        let tries = 0;
        while (tries++ < 6) {
          const outlet = this.outletRoll();
          if (outlet === 'BM') { this.makeRumor(); break; }
          const tpl = this.pick(DATA.TEMPLATES);
          if (used.has(tpl.id)) continue;
          used.add(tpl.id);
          this.makeNews(tpl, outlet);
          break;
        }
      }
    }

    makeNews(tpl, outlet) {
      const magScale = { AA: 0.85, EI: 0.9, RI: 0.95, T2: 1.0, BM: 1.25 }[outlet] || 1;
      const mag = clamp(this.r(tpl.mag[0], tpl.mag[1]) * magScale, 0.02, 0.30);
      const cred = this.credOf(outlet);
      const truthy = this.chance(this.truthProb(outlet));
      const onset = this.turn + 1 + Math.floor(this.rng() * 3);
      const belief = clamp(cred * DATA.OUTLETS[outlet].w, 0.05, 1);

      const id = 'N' + (++this.newsSeq).toString().padStart(3, '0');
      const n = {
        id, turn: this.turn, outlet, coms: tpl.coms.slice(), dir: tpl.dir,
        mag, cred, belief, onset, truthy,
        headline: this.pick(tpl.heads),
        body: this.pick(tpl.lines) + ' ' + this.pick(tpl.detail),
        close: this.pick(DATA.CLOSERS[outlet][tpl.dir > 0 ? 'up' : 'down']),
        resolved: false, pend: 0, verified: null, result: null
      };
      n.pend = tpl.coms.length;
      this.news.unshift(n);
      this.newsById[id] = n;

      for (const comId of tpl.coms) {
        const com = this.commodities[comId];
        com.pending.push({
          newsId: id, com: comId, delta: tpl.dir * mag, onset,
          belief, turn: this.turn, truthy
        });
      }
      return n;
    }

    makeRumor() {
      const rp = this.pick(DATA.RUMORS);
      const mag = clamp(this.r(rp.mag[0], rp.mag[1]), 0.08, 0.30);
      const cred = this.credOf('BM');
      const truthy = this.chance(this.truthProb('BM'));
      const onset = this.turn + 1 + Math.floor(this.rng() * 3);
      const belief = clamp(cred * DATA.OUTLETS.BM.w, 0.05, 1);
      const id = 'N' + (++this.newsSeq).toString().padStart(3, '0');
      const n = {
        id, turn: this.turn, outlet: 'BM', coms: [rp.com], dir: rp.dir,
        mag, cred, belief, onset, truthy,
        headline: '【渠道消息】' + this.pick(['有人在做一票大的', '这条你最好看一眼', '别问来源，先看清楚标的']),
        body: rp.text + ' ' + this.pick(['对方没有给出任何凭据。', '消息只说了这一句就断了。', '传话的人自己也说不清细节。']),
        close: this.pick(DATA.CLOSERS.BM[rp.dir > 0 ? 'up' : 'down']),
        resolved: false, pend: 1, verified: null, result: null
      };
      this.news.unshift(n);
      this.newsById[id] = n;
      this.commodities[rp.com].pending.push({
        newsId: id, com: rp.com, delta: rp.dir * mag, onset, belief, turn: this.turn, truthy
      });
      return n;
    }

    /* ---------- 回合推进 ---------- */
    nextTurn() {
      if (this.ended) return;
      this.turn++;

      this.resolvePending();

      // 设施
      for (const f of this.facilities) {
        if (f.buildLeft > 0) {
          f.buildLeft--;
          if (f.buildLeft === 0) {
            f.active = true;
            this.log(`设施建成：${f.def.name}`, 'build');
          }
          continue;
        }
        if (!f.active) continue;
        if (f.def.com) {
          const com = this.commodities[f.def.com];
          com.inv += f.def.output;
          com.truth *= (1 - f.def.pressure);
        } else if (f.def.demand) {
          for (const id of this.order) this.commodities[id].truth *= (1 + f.def.demand);
        }
      }

      // 真值微扰 + 现货收敛
      for (const id of this.order) {
        const com = this.commodities[id];
        com.truth *= (1 + this.r(-0.0025, 0.0025));
        com.s = clamp(com.s * 0.90 + this.r(-0.005, 0.005), -0.035, 0.035);
        com.spot = com.truth * (1 + com.s);
        com.futNoise = clamp(com.futNoise * 0.72 + this.r(-0.0035, 0.0035), -0.012, 0.012);
        com.hist.push({ turn: this.turn, spot: com.spot, f10: this.priceOf(id, 10), f20: this.priceOf(id, 20), f30: this.priceOf(id, 30) });
      }

      this.genNews();

      // 到期交割
      const keep = [];
      for (const p of this.positions) {
        if (p.expiry <= this.turn) {
          const px = this.commodities[p.com].spot;
          const pnl = (px - p.entry) * p.lots * UNIT;
          this.cash += pnl;
          this.stats.realized += pnl;
          this.log(`交割 ${this.commodities[p.com].name} D${p.expiry} @ ¥${px.toFixed(1)}，盈亏 ${pnl >= 0 ? '+' : ''}¥${Math.round(pnl).toLocaleString()}`, pnl >= 0 ? 'win' : 'loss');
        } else keep.push(p);
      }
      this.positions = keep;

      this.marginCheck();
      this.snapshot();
      this.log(`—— D${String(this.turn).padStart(2, '0')} 开盘 ——`, 'sys');

      if (this.turn >= this.maxTurn) this.end('合约周期结束');
    }

    resolvePending() {
      for (const id of this.order) {
        const com = this.commodities[id];
        const still = [];
        for (const p of com.pending) {
          if (p.onset <= this.turn) {
            const n = this.newsById[p.newsId];
            if (p.truthy) {
              com.truth *= (1 + p.delta);
              com.spot += (com.truth - com.spot) * 0.65;
              com.s = com.spot / com.truth - 1;
            } else {
              com.spot += (com.truth - com.spot) * 0.25;
              com.s = com.spot / com.truth - 1;
            }
            if (n) {
              n.pend = Math.max(0, n.pend - 1);
              if (n.pend === 0) {
                n.resolved = true;
                n.resolvedTurn = this.turn;
                n.result = p.truthy
                  ? `已落地：${com.name} 实际变动约 ${(p.delta * 100).toFixed(1)}%`
                  : `已证伪：${com.name} 未出现预期变动`;
              }
            }
            this.log(
              p.truthy
                ? `【落定】${com.name} ${p.delta > 0 ? '上行' : '下行'} ${(Math.abs(p.delta) * 100).toFixed(1)}%（情报 ${p.newsId}）`
                : `【证伪】${com.name} 未出现预期变动（情报 ${p.newsId}）`,
              p.truthy ? 'win' : 'loss');
          } else still.push(p);
        }
        com.pending = still;
      }
    }

    marginCheck() {
      const eq = this.equity();
      const m = this.marginUsed();
      if (eq <= 0) { this.end('保证金穿仓'); return; }
      if (m > 0 && eq < m * 0.30) {
        // 强平浮亏最大的持仓
        const worst = this.positions.slice().sort((a, b) => this.unrealized(a) - this.unrealized(b))[0];
        if (worst) {
          const px = this.priceOf(worst.com, worst.expiry);
          const pnl = (px - worst.entry) * worst.lots * UNIT;
          this.cash += pnl;
          this.positions = this.positions.filter(p => p !== worst);
          this.log(`⚠ 保证金不足，强制平仓 ${this.commodities[worst.com].name} D${worst.expiry}，盈亏 ¥${Math.round(pnl).toLocaleString()}`, 'warn');
        }
      }
    }

    end(reason) {
      if (this.ended) return;
      // 全部结算
      for (const p of this.positions) {
        const px = this.commodities[p.com].spot;
        this.cash += (px - p.entry) * p.lots * UNIT;
      }
      this.positions = [];
      this.ended = true;
      const finalEq = this.equity();
      this.snapshot();
      let grade = 'C';
      const ratio = finalEq / this.startCash;
      if (ratio < 0.3) grade = '爆仓';
      else if (ratio < 0.9) grade = 'D';
      else if (ratio < 1.4) grade = 'C';
      else if (ratio < 2.0) grade = 'B';
      else if (ratio < 3.0) grade = 'A';
      else grade = 'S';
      this.endInfo = { reason, finalEq, ratio, grade };
      this.log(`▸ 交易周期结束（${reason}），最终净值 ¥${Math.round(finalEq).toLocaleString()}，评级 ${grade}`, 'sys');
    }
  }

  global.Sim = Sim;
  global.SIM_CONST = { UNIT, MARGIN, FEE, INV_FEE };
})(window);
