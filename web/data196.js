/* ===== BAKER TERMINAL · v19.6 商会（场外远期 / 交付合同 / 声誉） =====
 * 只碰现金：远期到期按现货价与约定价的差额结算；合同按现货交付结算。
 * 不写 spot / premium，不碰撮合与定价链。
 */
(function (root) {
  'use strict';

  var TRADERS = [
    { code: 'TONG', name: '通源物资', tag: '综合', tight: 1.012, patience: 3, rep: 52 },
    { code: 'KUANG', name: '矿冶联合体', tag: '原料', tight: 1.020, patience: 2, rep: 58 },
    { code: 'HEI', name: '黑潮贸易', tag: '跨国', tight: 0.985, patience: 4, rep: 44 },
    { code: 'JIN', name: '金穗商会', tag: '金融', tight: 1.006, patience: 3, rep: 61 },
    { code: 'XING', name: '星港物流', tag: '物流', tight: 1.015, patience: 2, rep: 50 },
    { code: 'YAN', name: '焰心工业', tag: '工业', tight: 1.009, patience: 3, rep: 47 }
  ];

  /* 合同模板：让玩家提前锁一批货的销路 */
  var CON_TRADES = [
    { label: '军需订购', mult: 1.06, qty: [30, 90] },
    { label: '灾后重建', mult: 1.09, qty: [40, 120] },
    { label: '基建备料', mult: 1.04, qty: [50, 140] },
    { label: '紧急调拨', mult: 1.12, qty: [20, 60] }
  ];

  /* 议价台词 */
  var LINES = {
    accept: ['行，就这个价。', '成交，别让我后悔。', '可以，账期照旧。'],
    counter: ['这个价我做不到，最多让到这里。', '再往上一点，你我都体面。', '我退一半，你也退一半？'],
    walk: ['算了，这单不做。', '没诚意，下次别找我。', '行情不好，我另找买家。'],
    settle: ['到期了，按现货结吧。', '该结的都结了。']
  };

  root.BakerData196 = {
    TRADERS: TRADERS,
    CON_TRADES: CON_TRADES,
    LINES: LINES,
    MAX_ROUNDS: 3,
    CONTRACT_PREMIUM: 0.035,
    DEPOSIT_RATE: 0.10,
    REP_MIN: 0,
    REP_MAX: 100,
    CONCESSION_STEP: 0.02,
    CONCESSION_TRIGGER: 3,
    FORWARD_DAYS: 8
  };
})(window);
