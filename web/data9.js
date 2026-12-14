/* ═══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v9 数据层
   货币 / 市场容量 / 设施时间成本 / 运营参数
   资料口径：终末地 BWIKI「谷地调度券」（2026-01-22 实装，四号谷地定向，
   《环带公约》要求缔约方保证折金票在民生经济中正常流通并对调度券做物资储备）
   ═══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  /* 四个货币。rate = 1 单位本国货币值多少龙门币（LMD） */
  var CURRENCIES = [
    {
      code: 'LMD', name: '龙门币', rate: 1.0000, base: 1.0000, vol: 0.0042, st: 95, itr: 0.0320,
      tag: '泰拉通用结算', note: '炎国龙门发行，跨境结算与储备货币，波动最小'
    },
    {
      code: 'FGB', name: '折金票', rate: 0.9210, base: 0.9210, vol: 0.0090, st: 82, itr: 0.0410,
      tag: '协议区民生货币', note: '《环带公约》背书，以物资储备锚定，流动性次之'
    },
    {
      code: 'GVD', name: '谷地调度券', rate: 0.7180, base: 0.7180, vol: 0.0210, st: 48, itr: 0.0180,
      tag: '四号谷地定向凭证', note: '仅限四号谷地流通，价值随当地工业产能与库存走'
    },
    {
      code: 'WUL', name: '武陵调度券', rate: 0.5860, base: 0.5860, vol: 0.0140, st: 61, itr: 0.0260,
      tag: '武陵地区定向凭证', note: '与农产品与物流景气管辖，带季节性'
    }
  ];

  /* 每个品种的市场容量：一天能吸收多少单位而不明显砸价 */
  var MARKET_CAP = {
    'TSE.GLD': 9000, 'TSE.DEV': 4200, 'TSE.ORG': 26000, 'TSE.TUR': 3200,
    'TPE.ING': 8000, 'TPE.PRS': 2400, 'TPE.IRN': 12000, 'TPE.PLY': 3600
  };

  /* 设施建造周期（回合）与电费、维护系数 */
  var BUILD_TURNS = {
    mine: 1, refine: 2, plant: 2, power: 2, rnd: 2, logistics: 1, datacenter: 2
  };
  var POWER_PRICE = 1.9;      // 每单位电力每天的电费
  var MAINT_RATE = 0.0045;    // 每日维护费率（按造价）
  var OVERWORK = 2.2;         // 超过 100% 利用率的加班成本斜率
  var IDLE_SAVE = 0.22;       // 降负荷能省下的可变成本比例
  var CAP_EXPAND = 52000;     // 开拓一个品种的市场容量
  var CAP_GAIN = 0.22;        // 每次 +22%
  var LEV_MAX = 2.2;          // 最大资金杠杆
  var LEV_RATE = 0.0009;      // 杠杆资金每日利息
  var DIV_SHARE = 0.08;       // 流通在外股份比例（分红税率口径）

  // v10：按生产力重排比价 —— 龙门币 ≫ 折金票；折金票 略低于 武陵调度券；折金票 ≫ 谷地调度券
  (function () {
    var P = {
      LMD: { rate: 1.0000, vol: 0.0038, st: 96, itr: 0.0320, metal: 0.00 },
      WUL: { rate: 0.9120, vol: 0.0125, st: 66, itr: 0.0260, metal: 0.22 },
      FGB: { rate: 0.8800, vol: 0.0105, st: 84, itr: 0.0410, metal: 0.58 },
      GVD: { rate: 0.2150, vol: 0.0250, st: 42, itr: 0.0180, metal: 0.10 }
    };
    CURRENCIES.forEach(function (c) {
      var p = P[c.code]; if (!p) return;
      Object.keys(p).forEach(function (k) { c[k] = p[k]; });
      c.base = c.rate; c.prev = c.rate;
    });
  })();

  root.BAKER_DATA9 = {
    CURRENCIES: CURRENCIES,
    MARKET_CAP: MARKET_CAP,
    BUILD_TURNS: BUILD_TURNS,
    POWER_PRICE: POWER_PRICE,
    MAINT_RATE: MAINT_RATE,
    OVERWORK: OVERWORK,
    IDLE_SAVE: IDLE_SAVE,
    CAP_EXPAND: CAP_EXPAND,
    CAP_GAIN: CAP_GAIN,
    LEV_MAX: LEV_MAX,
    LEV_RATE: LEV_RATE,
    DIV_SHARE: DIV_SHARE
  };
})(typeof window !== 'undefined' ? window : this);
