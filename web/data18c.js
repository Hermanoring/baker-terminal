/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v18.4 运营补全 · 数据层
   8 城 × 3 条城际专线 = 24 条路线 / 4 条销售渠道 / 合同报价参数
   只读数据 + 纯函数；24 条路线会并入 BAKER_DATA18B.ROUTES，
   让 v18.3 的发运结算直接认新路线，不复制公式。
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  /* ── 8 城：需求系数 / 运费加点 / 风险加点 / 在途天数 ────────── */
  var CITIES = [
    { id: 'lm', name: '龙门', region: '中枢', demandMul: 1.00, feeAdd: 0.0000, riskAdd: 0.0005, daysAdd: 0, note: '总部所在，进出最顺，运价基准。' },
    { id: 'vct', name: '维多利亚', region: '西境', demandMul: 0.95, feeAdd: 0.0010, riskAdd: 0.0008, daysAdd: 0, note: '老牌工业区，订单稳定但议价硬。' },
    { id: 'urs', name: '乌萨斯', region: '北境', demandMul: 0.88, feeAdd: 0.0025, riskAdd: 0.0025, daysAdd: 1, note: '冬季封路，运价高，回款慢。' },
    { id: 'lta', name: '莱塔尼亚', region: '中部', demandMul: 0.92, feeAdd: 0.0020, riskAdd: 0.0012, daysAdd: 1, note: '精密制造多，对品质挑剔。' },
    { id: 'srg', name: '叙拉古', region: '南境', demandMul: 0.85, feeAdd: 0.0030, riskAdd: 0.0020, daysAdd: 1, note: '渠道乱、抽成高，但零售溢价好谈。' },
    { id: 'yan', name: '炎', region: '东陆', demandMul: 1.08, feeAdd: 0.0015, riskAdd: 0.0010, daysAdd: 1, note: '需求最旺，账期最长。' },
    { id: 'hig', name: '东', region: '东境', demandMul: 0.82, feeAdd: 0.0035, riskAdd: 0.0018, daysAdd: 1, note: '岛链转运，加急才有意义。' },
    { id: 'kje', name: '谢拉格', region: '雪境', demandMul: 0.75, feeAdd: 0.0040, riskAdd: 0.0030, daysAdd: 2, note: '运力稀缺，溢价高、事故多。' }
  ];
  function cityById(id) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].id === id) return CITIES[i];
    return CITIES[0];
  }

  /* ── 渠道：单价 / 需求量 / 运费 系数，品牌门槛 ─────────────── */
  var CHANNELS = [
    { id: 'direct', name: '直销', pxMul: 1.00, demandMul: 1.00, feeMul: 1.00, brandReq: 0, note: '自己谈客户：价稳、量平、不用让利。' },
    { id: 'wholesale', name: '批发', pxMul: 0.93, demandMul: 1.25, feeMul: 0.95, brandReq: 0, note: '一次走量：单价让 7%，但需求多 25%。' },
    { id: 'export', name: '出口', pxMul: 1.06, demandMul: 0.80, feeMul: 1.10, brandReq: 15, note: '跨城交割：溢价 6%，但量少、运费贵。' },
    { id: 'retail', name: '零售', pxMul: 1.12, demandMul: 0.55, feeMul: 1.05, brandReq: 30, note: '直面终端：溢价最高，量最小，吃品牌。' }
  ];
  function channelById(id) {
    for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].id === id) return CHANNELS[i];
    return CHANNELS[0];
  }

  /* ── 城际专线：每城 3 条，并入 v18.3 的路线表 ─────────────── */
  var TPL = [
    { key: 'std', name: '常规干线', fee: 0.0060, risk: 0.0020, minQty: 0, days: 1 },
    { key: 'fast', name: '加急空运', fee: 0.0140, risk: 0.0040, minQty: 0, days: 0 },
    { key: 'bulk', name: '大宗班列', fee: 0.0035, risk: 0.0010, minQty: 30, days: 2 }
  ];
  var CITY_ROUTES = [];
  CITIES.forEach(function (c) {
    TPL.forEach(function (t) {
      CITY_ROUTES.push({
        id: c.id + '-' + t.key,
        city: c.id,
        name: c.name + '·' + t.name,
        fee: t.fee + c.feeAdd,
        risk: t.risk + c.riskAdd,
        minQty: t.minQty,
        days: t.days + c.daysAdd,
        note: c.name + '出港：' + t.name + '。' + c.note
      });
    });
  });
  function routesFor(cityId) {
    return CITY_ROUTES.filter(function (r) { return r.city === cityId; });
  }

  /* 并入 v18.3 路线表（同一数组引用，engine18b 的 routeOf 直接认） */
  var B18 = root.BAKER_DATA18B;
  if (B18 && B18.ROUTES && Array.isArray(B18.ROUTES)) {
    CITY_ROUTES.forEach(function (r) {
      if (!B18.ROUTES.some(function (x) { return x.id === r.id; })) B18.ROUTES.push(r);
    });
  }

  /* ── 合同板参数 ───────────────────────────────────────────── */
  var CONTRACT = {
    maxOffers: 3,           // 每回合挂出的报价数
    expireTurns: 3,         // 报价过期回合
    qtyBase: 24,            // 基础每回合交付量
    premiumBase: 0.020,     // 基础溢价
    premiumBrand: 0.050,    // 品牌满值再加 5%
    premiumRand: 0.020,     // 随机浮动
    turnsMin: 4, turnsMax: 10,
    brandMin: 10, brandMax: 100,
    brandStart: 50,
    marketCost: 20000,      // 一次营销
    marketGain: 6           // 一次营销品牌 +6
  };

  root.BAKER_DATA18C = {
    CITIES: CITIES, cityById: cityById,
    CHANNELS: CHANNELS, channelById: channelById,
    CITY_ROUTES: CITY_ROUTES, routesFor: routesFor,
    TPL: TPL, CONTRACT: CONTRACT
  };
})(typeof window !== 'undefined' ? window : globalThis);
