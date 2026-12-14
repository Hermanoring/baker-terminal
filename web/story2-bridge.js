/* Baker Terminal · 剧情模式 2.0 → 自由模式 桥
 * 单向带出：只把剧情的「信誉 / 把柄」写进自由模式引擎，绝不反向回写剧情。
 * 双向会让自由模式的存档（现金、仓位、把柄）污染剧情判定，剧情结局可以被自由模式刷出来。
 * 纯 ES5 IIFE，不依赖任何模块。
 */
(function (root) {
  'use strict';

  var Bridge = { version: 'story2-bridge/1' };

  function num(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* 引擎里的把柄容器：v19.7 是 E.i197.items；老引擎可能是 E.dirtList / E.dirt 数组 */
  function dirtSlot(E) {
    if (!E) return null;
    try {
      if (E.i197 && Array.isArray(E.i197.items)) return E.i197.items;
      if (Array.isArray(E.dirtList)) return E.dirtList;
      if (Array.isArray(E.dirt)) return E.dirt;
    } catch (e) { }
    return null;
  }

  /* 结局名：优先 s.endName，其次按 s.ended 去 BAKER_STORY2.endings 里找 */
  function endingName(s) {
    if (s && s.endName) return s.endName;
    var id = (s && s.ended) || '';
    if (id) {
      try {
        var list = (root.BAKER_STORY2 && root.BAKER_STORY2.endings) || [];
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].id === id) return list[i].name || id;
        }
      } catch (e) { }
    }
    return id || '未完结';
  }

  /* 一条自由模式引擎认识的把柄：ui197 会读 label/heat/turn/purge/id，
   * engine197.i197Purge 还会用 purge 扣现金，所以 purge 必须是数字。 */
  function dirtItem(s, turn) {
    var clue = Math.max(0, num(s && s.clue));
    return {
      id: 's2-' + num(turn),
      kind: 'story',
      label: '剧情：' + endingName(s),
      heat: 20 + clue,
      turn: num(turn),
      purge: 6000 + clue * 400,
      frozen: false,
      src: 'story2'
    };
  }

  /* 幂等：s.transferred 已为 true 直接返回；全程 try/catch，任何异常都不让游戏崩 */
  Bridge.apply = function (E, s) {
    var out = { ok: false, rep: 0, repNow: null, dirt: 0, skipped: null };
    try {
      if (!E || !s) { out.skipped = 'no-state'; return out; }
      if (s.transferred) { out.ok = true; out.skipped = 'transferred'; return out; }

      /* 优先用剧情引擎自己的 legacy()（同一份口径）；没装就按同样字段现算 */
      var L = null;
      try {
        if (root.BakerStory2 && typeof root.BakerStory2.legacy === 'function') L = root.BakerStory2.legacy(E, s);
      } catch (e) { L = null; }
      if (!L) {
        L = {
          rep: num(s.rep), risk: num(s.risk), trust: num(s.trust),
          clue: Math.max(0, num(s.clue)), dirt: [],
          turn: num(s.endTurn != null ? s.endTurn : E.turn)
        };
      }
      var turn = num(L.turn);

      /* 信誉：在自由模式现有信誉上叠加 rep/4（四舍五入到整数），clamp 0..100 */
      var addRep = Math.round(num(L.rep) / 4);
      if (E.i196 && typeof E.i196.rep === 'number') {
        E.i196.rep = clamp(E.i196.rep + addRep, 0, 100);
        out.rep = addRep;
        out.repNow = E.i196.rep;
      } else {
        out.skipped = 'no-rep-slot';
      }

      /* 把柄：塞一条剧情把柄进自由模式（kind='story'，heat 随线索数抬升） */
      var slot = dirtSlot(E);
      if (slot) {
        slot.push(dirtItem(s, turn));
        out.dirt = 1;
      } else {
        out.skipped = out.skipped ? out.skipped + '+no-dirt-slot' : 'no-dirt-slot';
      }

      s.transferred = true;
      s.transferAt = num(E.turn);
      out.ok = true;
    } catch (e) {
      out.ok = false;
      out.error = String((e && e.message) || e);
    }
    return out;
  };

  root.BakerStory2Bridge = Bridge;
  if (typeof module !== 'undefined' && module.exports) module.exports = Bridge;
})(typeof window !== 'undefined' ? window : this);
