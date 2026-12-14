/* BAKER TERMINAL · v19.12 · 视图角标与右栏联动的纯逻辑 */
(function (root) {
  'use strict';

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }

  /* 每个视图一个「现在该关心什么」的数字；没有对应系统就返回 0 */
  function counts(E) {
    var out = { open: 0, biz: 0, mkt: 0, info: 0, arch: 0 };
    if (!E) return out;

    // 开市：未读情报（没有 unread 字段时用「本回合新增」近似）
    try {
      var news = E.news || [];
      var since = num(E.newsSeenTurn);
      out.open = since > 0 ? news.filter(function (n) { return num(n.onset) >= since; }).length : 0;
      if (!out.open) {
        var t = num(E.turn);
        out.open = news.filter(function (n) { return num(n.onset) === t; }).length;
      }
    } catch (e) { }

    // 经营：待交付合同 + 到期订单
    try {
      var mch = E.i196 || {};
      var fw = (mch.forwards || []).length;
      var ct = 0;
      (E.positions || []).forEach(function (p) { if (p && p.kind === 'contract') ct++; });
      out.biz = num(fw) + num(ct);
    } catch (e) { }

    // 市场：持仓 + 挂单
    try {
      out.mkt = (E.positions || []).length + (E.orders || []).length;
    } catch (e) { }

    // 情报：把柄 + 卷宗里未处理的货架
    try {
      var dirt = E.i197 || {};
      var sh = (dirt.items || []).length;
      var shelf = 0;
      if (E.i195 && E.i195.shelf) shelf = E.i195.shelf.length;
      out.info = num(sh) + num(shelf);
    } catch (e) { }

    // 档案：不在角标里堆数字（记录只会越攒越多，显示出来是噪声）
    out.arch = 0;

    return out;
  }

  /* 右栏默认联动：视图 → 右栏页签 */
  var RIGHT = { open: 'pos', biz: 'factory', mkt: 'pos', info: 'books', arch: 'log' };

  root.BakerBadge1912 = {
    counts: counts,
    rightFor: function (view) { return RIGHT[view] || null; },
    RIGHT: RIGHT
  };
})(typeof window !== 'undefined' ? window : this);
