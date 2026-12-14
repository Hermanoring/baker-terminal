/* ===== BAKER TERMINAL · v19.9 研究室 =====
 * 分析师会成长：等级、专精品种、忠诚。
 * 派研：指定一个品种，回来后对该品种的预测更准。
 * 挖角：忠诚低的人会被同行挖走。
 */
(function (root) {
  'use strict';
  var BE = root.BakerEngine;
  if (!BE) return;
  var P = BE.prototype;
  if (P.i199init) return;

  var rnd = function (E) { return E.rnd ? E.rnd() : Math.random(); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  P.i199init = function () {
    if (this.i199) return this.i199;
    this.i199 = { team: {}, turn: this.turn || 1, lost: [], log: [], seq: 1 };
    return this.i199;
  };

  P.i199Rec = function (id) {
    var st = this.i199init();
    if (!st.team[id]) {
      var a = null;
      try { a = this.i195Analyst ? this.i195Analyst(id) : null; } catch (e) { }
      st.team[id] = {
        id: id, name: (a && a.name) || id, lv: 1, exp: 0, spec: '', loyal: 70,
        salary: (a && a.fee) ? Math.round(a.fee * 0.35) : 2000, busy: 0, lastBonus: 0
      };
    }
    return st.team[id];
  };

  P.i199Team = function () {
    var st = this.i199init();
    var subs = {};
    try { subs = (this.i19 && this.i19.subs) || {}; } catch (e) { }
    var out = [];
    var ids = ['a1', 'a2', 'a3'];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!subs[id]) continue;
      out.push(this.i199Rec(id));
    }
    return out;
  };

  /* 派研：一个品种，两回合后回来 */
  P.i199Send = function (id, code) {
    var st = this.i199init();
    var r = this.i199Rec(id);
    if (r.busy && r.busy > st.turn) return { ok: false, msg: r.name + '还在外面跑。' };
    if (this.cash < 1200) return { ok: false, msg: '差旅费 1,200 都拿不出来。' };
    this.cash -= 1200;
    r.busy = st.turn + 2;
    r.target = code;
    return { ok: true, msg: r.name + '去调研 ' + code + '，两回合后回来。' };
  };

  P.i199Train = function (id) {
    var st = this.i199init();
    var r = this.i199Rec(id);
    if (r.lv >= 5) return { ok: false, msg: '已经到顶了。' };
    var cost = 6000 + r.lv * 3000;
    if (this.cash < cost) return { ok: false, msg: '培训费 ' + cost + ' 不够。' };
    this.cash -= cost;
    r.lv++;
    r.loyal = clamp(r.loyal + 6, 0, 100);
    return { ok: true, msg: r.name + ' 升到 Lv' + r.lv + '（−' + cost + '，忠诚 +6）' };
  };

  P.i199Raise = function (id) {
    var r = this.i199Rec(id);
    var cost = Math.round(r.salary * 0.5);
    if (this.cash < cost) return { ok: false, msg: '这笔涨薪要 ' + cost + '。' };
    this.cash -= cost;
    r.salary += Math.round(cost / 2);
    r.loyal = clamp(r.loyal + 14, 0, 100);
    return { ok: true, msg: '给 ' + r.name + ' 涨薪（−' + cost + '，忠诚 +14）' };
  };

  /* 预测加成：等级 + 专精 */
  P.i199Bonus = function (id, code) {
    var r = this.i199Rec(id);
    var b = 0.02 * (r.lv - 1);
    if (r.spec && r.spec === code) b += 0.08;
    return b;
  };

  P.i199Tick = function () {
    var st = this.i199init();
    st.turn = this.turn;
    var out = [];
    var team = this.i199Team();
    for (var i = 0; i < team.length; i++) {
      var r = team[i];
      if (r.busy && st.turn >= r.busy) {
        r.busy = 0;
        r.spec = r.target || r.spec;
        r.target = '';
        r.exp += 10;
        r.loyal = clamp(r.loyal + 2, 0, 100);
        out.push(r.name + '回来了，专精转为 ' + (r.spec || '—'));
        if (r.exp >= 30 * r.lv && r.lv < 5) { r.lv++; r.exp = 0; out.push(r.name + ' 升到 Lv' + r.lv); }
      }
      r.loyal = clamp(r.loyal - 2, 0, 100);
      if (r.loyal < 30 && rnd(this) < 0.25) {
        st.lost.push({ id: r.id, name: r.name, turn: st.turn });
        delete st.team[r.id];
        out.push(r.name + ' 被同行挖走了');
      }
    }
    if (out.length) st.log = st.log.concat(out).slice(-20);
    return out;
  };

  /* 让 i195 出预测时吃加成 */
  var _mk = P.i195MakeCall;
  if (_mk) {
    P.i195MakeCall = function (id) {
      var r = _mk.apply(this, arguments);
      try {
        var calls = (this.i19 && this.i19.calls) || [];
        var c = calls[calls.length - 1];
        if (r && r.ok && c && c.analystId === id) {
          var b = this.i199Bonus(id, c.code);
          c.p = clamp((c.p || 0.5) + b, 0.05, 0.95);
          c.pBonus = b;
        }
      } catch (e) { }
      return r;
    };
  }

  var _adv = P.advance;
  if (_adv) {
    P.advance = function () {
      var r = _adv.apply(this, arguments);
      try {
        var notes = this.i199Tick();
        if (notes && notes.length && this.log) this.log.unshift({ turn: this.turn, text: '研究室：' + notes.join('；') });
      } catch (e) { }
      return r;
    };
  }

  var _ser = P.serialize;
  if (_ser) {
    P.serialize = function () {
      var out = _ser.call(this), o;
      try { o = JSON.parse(out); o.i199 = JSON.parse(JSON.stringify(this.i199 || {})); return JSON.stringify(o); }
      catch (e) { return out; }
    };
  }
  var _json = BE.fromJSON;
  if (_json) {
    BE.fromJSON = function (s) {
      var e = _json.apply(this, arguments);
      try {
        var d = typeof s === 'string' ? JSON.parse(s) : s;
        if (e && d && d.i199) { e.i199 = d.i199; e.i199.turn = e.turn; }
      } catch (err) { }
      return e;
    };
  }
})(window);
