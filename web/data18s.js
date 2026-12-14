/* Baker Terminal v18.5 — 现货市场数据
 * 现货 = 可交割实物：已有期货品类（8）+ 贵金属/高价值材料（4）。
 * 价格锚：link 指向的期货现价 × ratio × 自身漂移；不另造一套价格真相。
 */
(function (root) {
  'use strict';
  var GOODS = [
    /* 贵金属 / 高价值材料 */
    { code: 'SPOT.AU', name: '赤金条', unit: '根', link: 'TSE.GLD', ratio: 2.10, base: 2058, depth: 900, vol: 0.012, storage: 0.00010, cat: '贵金属' },
    { code: 'SPOT.PT', name: '铂锭', unit: '锭', link: 'TPE.PRS', ratio: 0.42, base: 655, depth: 420, vol: 0.016, storage: 0.00012, cat: '贵金属' },
    { code: 'SPOT.IR', name: '铱金', unit: '克', link: 'TPE.PRS', ratio: 0.09, base: 140, depth: 600, vol: 0.020, storage: 0.00010, cat: '贵金属' },
    { code: 'SPOT.LI', name: '高纯锂', unit: '桶', link: 'TPE.PLY', ratio: 0.55, base: 616, depth: 700, vol: 0.018, storage: 0.00015, cat: '高价值材料' },
    /* 已有期货品类的现货仓单 */
    { code: 'TSE.GLD', name: '赤金（现货）', unit: '箱', link: 'TSE.GLD', ratio: 1, depth: 1400, vol: 0, storage: 0.00010, cat: '工业金属' },
    { code: 'TSE.DEV', name: '装置（现货）', unit: '件', link: 'TSE.DEV', ratio: 1, depth: 900, vol: 0, storage: 0.00012, cat: '设备' },
    { code: 'TSE.ORG', name: '固源岩（现货）', unit: '吨', link: 'TSE.ORG', ratio: 1, depth: 2200, vol: 0, storage: 0.00008, cat: '矿产' },
    { code: 'TSE.TUR', name: '扭转醇（现货）', unit: '桶', link: 'TSE.TUR', ratio: 1, depth: 700, vol: 0, storage: 0.00014, cat: '化工' },
    { code: 'TPE.ING', name: '源石锭（现货）', unit: '锭', link: 'TPE.ING', ratio: 1, depth: 1200, vol: 0, storage: 0.00010, cat: '源石' },
    { code: 'TPE.PRS', name: '折光棱晶（现货）', unit: '枚', link: 'TPE.PRS', ratio: 1, depth: 600, vol: 0, storage: 0.00012, cat: '源石' },
    { code: 'TPE.IRN', name: '铸铁（现货）', unit: '块', link: 'TPE.IRN', ratio: 1, depth: 1800, vol: 0, storage: 0.00008, cat: '金属' },
    { code: 'TPE.PLY', name: '高能聚合物（现货）', unit: '包', link: 'TPE.PLY', ratio: 1, depth: 800, vol: 0, storage: 0.00012, cat: '化工' }
  ];
  var CONST = {
    FEE: 0.0006,          // 成交佣金 0.06%
    SLIP_BASE: 0.0008,    // 基础滑点 0.08%
    SLIP_K: 0.0016,       // 冲击滑点系数
    TURN_CAP: 4,          // 单日上限 = depth × 4
    TO_OPS_FEE: 0.0005    // 转产线手续费
  };
  root.BAKER_DATA18S = { GOODS: GOODS, CONST: CONST };
})(window);
