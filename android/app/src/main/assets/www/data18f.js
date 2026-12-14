/* Baker Terminal v18.5 — 金融生态（订单簿）数据层
 * 市场由 期货 8 + 股票 8 + 现货 12 = 28 个品种组成，品种从既有引擎动态生成，
 * 保证与 v11/v16/v18s 的官方价格、名称永远一致。
 */
(function (root) {
  'use strict';
  var D = root.BAKER_DATA18F = root.BAKER_DATA18F || {};

  D.CONST = {
    LEVELS: 10,          // 每边档位
    FEE: 0.0005,         // 成交费
    SPREAD_CM: 0.0006,   // 期货最小价差（相对）
    SPREAD_STK: 0.0008,
    SPREAD_SPOT: 0.0012,
    STEP: 0.0005,        // 档位步长（相对）
    REFRESH: 0.35,       // 每 tick 挂单簿向中价回归比例
    IMPACT_DECAY: 0.82,  // 每日冲击衰减
    IMPACT_CAP: 0.02,    // 冲击对官方价的单日最大影响
    HOT_NOTIONAL: 150000,// 触发「盘面异动」的玩家成交额
    NEWS_MAX: 2,         // 每日最多盘面新闻
    FLOW_SENTI: 0.55,    // 媒体情绪→流量的权重
    FLOW_NOISE: 0.9,     // 噪声流量
    LIMIT_MAX: 12        // 玩家挂单上限
  };

  D.COHORTS = [
    { id: 'mm', name: '做市商', w: 0.30 },
    { id: 'retail', name: '散户', w: 0.34 },
    { id: 'fund', name: '基金', w: 0.22 },
    { id: 'alpha', name: '量化', w: 0.14 }
  ];

  D.clsLabel = function (cls) { return cls === 'cm' ? '期货' : cls === 'stk' ? '股票' : '现货'; };
})(typeof window !== 'undefined' ? window : globalThis);
