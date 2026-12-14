/* BAKER TERMINAL · v19.0 城市经济数据（纯数据，零依赖）
 * 8 座城市：人口/吸收能力/价格指数/港口/基础风险
 * 与 v18.4 的 BAKER_DATA18C.CITIES(城市系数) 互补：c19 是运营层的“城市经济体”
 */
(function (root) {
  'use strict';
  root.BAKER_DATA19 = root.BAKER_DATA19 || {};
  if (root.BAKER_DATA19.ready) return;

  var CITIES = [
    { id: 'lm',    name: '龙门',     pop: 1.00, cap: 120, pxIdx: 1.06, port: 1, risk: 0.010, tag: '自由港' },
    { id: 'vict',  name: '维多利亚', pop: 0.92, cap: 105, pxIdx: 1.10, port: 1, risk: 0.008, tag: '金融城' },
    { id: 'ursus', name: '乌萨斯',   pop: 0.84, cap: 88,  pxIdx: 0.94, port: 0, risk: 0.014, tag: '重工业' },
    { id: 'leith', name: '莱塔尼亚', pop: 0.70, cap: 72,  pxIdx: 1.02, port: 0, risk: 0.011, tag: '学术城' },
    { id: 'sira',  name: '叙拉古',   pop: 0.62, cap: 60,  pxIdx: 1.12, port: 1, risk: 0.020, tag: '灰港' },
    { id: 'yan',   name: '炎',       pop: 0.90, cap: 112, pxIdx: 0.98, port: 1, risk: 0.007, tag: '大陆商路' },
    { id: 'hig',   name: '东',       pop: 0.78, cap: 92,  pxIdx: 1.04, port: 1, risk: 0.009, tag: '离岛' },
    { id: 'kj',    name: '谢拉格',   pop: 0.48, cap: 44,  pxIdx: 1.15, port: 0, risk: 0.006, tag: '雪境' }
  ];

  var CONST = {
    storeFree: 0.55,      // 免费仓容 = cap × 0.55
    storeFee: 5,          // 超容仓储费（龙门币/单位/回合）
    congestFee: 3.2,      // 拥堵费（龙门币/单位，按拥堵度线性）
    demandDrift: 0.012,   // 每回合需求指数自然波动幅度
    demandClampMin: 0.45, // 需求指数下限
    demandClampMax: 1.85, // 需求指数上限（承接压力）
    brandPull: 0.0035,    // 品牌对需求指数的拉动（每点）
    stockDrag: 0.05,      // 库存积压对需求指数的压制
    insRate: 0.008,       // 保险：货值 × 0.8%/回合
    insCover: 0.72,       // 保险赔付比例（货损自担 28%）
    portChance: 0.045,    // 港口城市停港概率/回合
    portTurnsMin: 2, portTurnsMax: 4,
    portHit: 0.42,        // 停港时需求指数乘数
    seaRisk: 0.012,       // 停港/拥堵时的货损概率基数
    congRisk: 0.006
  };

  var PORT_EVENTS = [
    '龙门港·风潮封航', '维多利亚港·码头检修', '灰港·私货查缉',
    '东港·暴风滞留', '炎港·航道淤塞', '多港·联合罢工'
  ];

  root.BAKER_DATA19.CITIES = CITIES;
  root.BAKER_DATA19.CONST = CONST;
  root.BAKER_DATA19.PORT_EVENTS = PORT_EVENTS;
  root.BAKER_DATA19.ready = true;
})(typeof window !== 'undefined' ? window : globalThis);
