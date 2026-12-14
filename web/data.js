/* Baker Terminal v2 — 数据层：双 IP 商品、信源、事件模板、AI 分析师、对手盘 */
(function (root) {
  'use strict';

  /* ── 交易所与商品 ─────────────────────────────── */
  var EXCHANGES = {
    TSE: { code: 'TSE', name: '泰拉证券交易所', ip: '明日方舟', region: '泰拉' },
    TPE: { code: 'TPE', name: '塔卫二协议交易所', ip: '终末地', region: '塔卫二' }
  };

  var COMMODITIES = [
    { code: 'TSE.GLD', ex: 'TSE', name: '赤金',       base: 980,  vol: 0.020, depth: 1400, unit: '箱' },
    { code: 'TSE.DEV', ex: 'TSE', name: '装置',       base: 1240, vol: 0.028, depth: 900,  unit: '件' },
    { code: 'TSE.ORG', ex: 'TSE', name: '固源岩',     base: 260,  vol: 0.036, depth: 2200, unit: '吨' },
    { code: 'TSE.TUR', ex: 'TSE', name: '扭转醇',     base: 720,  vol: 0.042, depth: 700,  unit: '桶' },
    { code: 'TPE.ING', ex: 'TPE', name: '源石锭',     base: 820,  vol: 0.034, depth: 1200, unit: '锭' },
    { code: 'TPE.PRS', ex: 'TPE', name: '折光棱晶',   base: 1560, vol: 0.026, depth: 600,  unit: '枚' },
    { code: 'TPE.IRN', ex: 'TPE', name: '铸铁',       base: 420,  vol: 0.030, depth: 1800, unit: '块' },
    { code: 'TPE.PLY', ex: 'TPE', name: '高能聚合物', base: 1120, vol: 0.032, depth: 800,  unit: '包' }
  ];

  /* ── 信源 ─────────────────────────────────────
     w    = 市场对它的采信权重
     truth= 该信源消息为真的历史概率
     tier = 档案标签用的层级 */
  var SOURCES = {
    AA: { code: 'AA', name: '协议通讯社',       w: 1.00, truth: 0.86, tier: '官方', ex: 'TPE' },
    EI: { code: 'EI', name: '终末地内刊',       w: 0.90, truth: 0.82, tier: '官方', ex: 'TPE' },
    LN: { code: 'LN', name: '龙门商业联合会',   w: 0.88, truth: 0.78, tier: '官方', ex: 'TSE' },
    RI: { code: 'RI', name: '罗德岛简报',       w: 0.85, truth: 0.76, tier: '机构', ex: 'TSE' },
    '2P': { code: '2P', name: '企鹅物流快报',   w: 0.72, truth: 0.70, tier: '媒体', ex: 'TSE' },
    T2: { code: 'T2', name: '塔卫二观察者',     w: 0.68, truth: 0.62, tier: '媒体', ex: 'TPE' },
    BM: { code: 'BM', name: '黑市暗语',         w: 0.38, truth: 0.36, tier: '地下', ex: '*' }
  };

  /* ── 事件模板 ─────────────────────────────────
     cat=类型标签  dir=对价格的方向  lo/hi=幅度区间(小数)
     {c} 会被替换成商品名 */
  var EVENT_TPL = [
    /* ============ 泰拉 · TSE ============ */
    { ex: 'TSE', cat: '供给冲击', dir: 'up',   lo: 0.06, hi: 0.14, txt: '{c}产区断电事故，本周产量下降四成' },
    { ex: 'TSE', cat: '供给冲击', dir: 'up',   lo: 0.05, hi: 0.11, txt: '龙门近卫局查封三处违规{c}仓储，现货流通量骤减' },
    { ex: 'TSE', cat: '物流',     dir: 'up',   lo: 0.04, hi: 0.09, txt: '整合运动残部袭扰运输线，{c}到货延迟两周' },
    { ex: 'TSE', cat: '政策',     dir: 'up',   lo: 0.05, hi: 0.10, txt: '乌萨斯方面宣布对{c}加征出口关税' },
    { ex: 'TSE', cat: '供给冲击', dir: 'down', lo: 0.05, hi: 0.12, txt: '维多利亚矿区复产，{c}供应恢复至灾前水平' },
    { ex: 'TSE', cat: '政策',     dir: 'up',   lo: 0.04, hi: 0.08, txt: '源石技艺协会下调{c}安全等级，多家厂商停产检修' },
    { ex: 'TSE', cat: '谣言',     dir: 'down', lo: 0.04, hi: 0.09, txt: '龙门商会辟谣：所谓{c}短缺只是渠道囤货' },
    { ex: 'TSE', cat: '需求变化', dir: 'down', lo: 0.04, hi: 0.08, txt: '{c}替换材料通过认证，需求预期下修' },
    { ex: 'TSE', cat: '灾害',     dir: 'up',   lo: 0.05, hi: 0.13, txt: '天灾云团逼近矿区，多座{c}矿场紧急疏散' },
    { ex: 'TSE', cat: '需求变化', dir: 'up',   lo: 0.05, hi: 0.11, txt: '罗德岛医疗部公布{c}新用途，订单激增' },
    { ex: 'TSE', cat: '丑闻',     dir: 'down', lo: 0.04, hi: 0.10, txt: '莱茵生命被曝数据造假，{c}合约信用受质疑' },
    { ex: 'TSE', cat: '需求变化', dir: 'up',   lo: 0.03, hi: 0.07, txt: '卡西米尔骑士锦标赛指定{c}为官方耗材' },
    { ex: 'TSE', cat: '阵营动向', dir: 'up',   lo: 0.05, hi: 0.12, txt: '深池方面大举采购{c}，去向不明' },
    { ex: 'TSE', cat: '谣言',     dir: 'up',   lo: 0.03, hi: 0.07, txt: '坊间传闻{c}将被列入管制清单' },

    /* ============ 塔卫二 · TPE ============ */
    { ex: 'TPE', cat: '供给冲击', dir: 'up',   lo: 0.05, hi: 0.12, txt: '协议核心区{c}精炼线停机检修' },
    { ex: 'TPE', cat: '物流',     dir: 'down', lo: 0.04, hi: 0.09, txt: '塔卫二港口罢工结束，{c}装船量回升' },
    { ex: 'TPE', cat: '供给冲击', dir: 'down', lo: 0.05, hi: 0.11, txt: '终末地工业宣布{c}扩产计划提前投产' },
    { ex: 'TPE', cat: '侵蚀事件', dir: 'up',   lo: 0.06, hi: 0.14, txt: '侵蚀潮越过三号防线，{c}采集队撤离' },
    { ex: 'TPE', cat: '地下',     dir: 'up',   lo: 0.05, hi: 0.13, txt: '{c}走私链被切断，黑市报价翻倍' },
    { ex: 'TPE', cat: '政策',     dir: 'up',   lo: 0.04, hi: 0.09, txt: '协议委员会调整{c}补贴额度，采购端提前锁定订单' },
    { ex: 'TPE', cat: '需求变化', dir: 'down', lo: 0.05, hi: 0.10, txt: '新型{c}合成工艺完成中试，成本或降三成' },
    { ex: 'TPE', cat: '灾害',     dir: 'up',   lo: 0.05, hi: 0.11, txt: '{c}仓储起火，损失尚在评估' },
    { ex: 'TPE', cat: '谣言',     dir: 'up',   lo: 0.03, hi: 0.08, txt: '线报：有人在大举囤积{c}' },
    { ex: 'TPE', cat: '供给冲击', dir: 'down', lo: 0.04, hi: 0.08, txt: '终末地工程师匿名爆料：{c}规格即将换代' },
    { ex: 'TPE', cat: '阵营动向', dir: 'up',   lo: 0.05, hi: 0.11, txt: '多个开拓队同时申请{c}配额' },
    { ex: 'TPE', cat: '谣言',     dir: 'up',   lo: 0.03, hi: 0.07, txt: '匿名邮件称{c}矿脉已近枯竭' },
    { ex: 'TPE', cat: '丑闻',     dir: 'down', lo: 0.04, hi: 0.09, txt: '协议审计曝光{c}交割单据重复登记' },
    { ex: 'TPE', cat: '需求变化', dir: 'up',   lo: 0.04, hi: 0.09, txt: '新一代协议装置定型，{c}被列为标准耗材' }
  ];

  /* ── AI 分析师（预测主体） ─────────────────── */
  var AI_ANALYSTS = [
    { id: 'RIECO', name: '罗德岛经济观察',   fame: 62, acc: 0.68 },
    { id: 'PENG',  name: '企鹅物流情报部',   fame: 74, acc: 0.61 },
    { id: 'RHINE', name: '莱茵生命研究院',   fame: 55, acc: 0.58 },
    { id: 'T2O',   name: '塔卫二观察者编辑部', fame: 48, acc: 0.55 },
    { id: 'ASH',   name: '灰烬测度所',       fame: 33, acc: 0.49 }
  ];

  /* ── 多人模式对手盘 ───────────────────────────
     style: trend / news / mm / hoard / rumor / contrarian */
  var DESKS = [
    { id: 'D1', name: '龙门商行自营盘', style: 'trend',  cash: 900000, aggr: 1.0 },
    { id: 'D2', name: '企鹅物流套利组', style: 'mm',     cash: 700000, aggr: 0.7 },
    { id: 'D3', name: '终末地工业对冲部', style: 'hoard', cash: 1200000, aggr: 1.2 },
    { id: 'D4', name: '塔卫二游资',    style: 'news',   cash: 500000, aggr: 1.4 },
    { id: 'D5', name: '黑市掮客联盟',  style: 'rumor',  cash: 380000, aggr: 1.3 },
    { id: 'D6', name: '莱茵量化',      style: 'contrarian', cash: 800000, aggr: 0.8 }
  ];

  /* ── 文本池 ─────────────────────────────────── */
  var CLOSERS = [
    '一位不愿具名的从业人员表示“不便置评”。',
    '相关方尚未回应本报询问。',
    '业内人士认为，短期波动难以避免。',
    '本报将持续跟进。',
    '多位交易员表示已调整头寸。'
  ];
  var VERIFY_TEXT = {
    ok:     '核实结论：消息与多方信源一致，可信度较高。',
    doubt:  '核实结论：多处细节对不上，消息存疑。',
    unknown:'核实结论：信源拒绝确认，也无法证伪。'
  };

  /* ── 上市公司 ─────────────────────────────────
     price 参考价 / shares 流通股本(亿股) / eps 每股收益 / bvps 每股净资产
     debt 资产负债率 / div 股息率(%) / beta 对商品大盘敏感度
     link 关联商品（公司主营与哪些品种联动） */
  var COMPANIES = [
    { code: 'RHODES',  name: '罗德岛制药', ex: 'TSE', sector: '医药',   price: 428,  shares: 1.20, eps: 21.4, bvps: 126, debt: 0.31, div: 0.6, beta: 0.80, link: ['TSE.TUR', 'TSE.ORG'], profile: '源石病治疗与应急医疗体系，产品线横跨扭转醇与固源岩。', holders: '凯尔希 31% · 阿米娅 8% · 公众 61%' },
    { code: 'LONGMEN', name: '龙门银行',   ex: 'TSE', sector: '金融',   price: 156,  shares: 8.00, eps: 12.8, bvps: 88,  debt: 0.72, div: 3.4, beta: 1.10, link: ['TSE.GLD'], profile: '龙门官方结算行，赤金储备是资产负债表的主要压舱石。', holders: '龙门市政府 46% · 九 12% · 公众 42%' },
    { code: 'RHINE',   name: '莱茵生命',   ex: 'TSE', sector: '源石科技', price: 612, shares: 0.40, eps: 40.2, bvps: 210, debt: 0.28, div: 0.4, beta: 1.30, link: ['TSE.DEV', 'TPE.ING'], profile: '源石技艺工业化先驱，装置产能与源石锭价格直接决定毛利。', holders: '创始团队 38% · 机构 27% · 公众 35%' },
    { code: 'PENG',    name: '企鹅物流',   ex: 'TSE', sector: '物流',   price: 88,   shares: 3.00, eps: 4.1,  bvps: 22,  debt: 0.55, div: 1.2, beta: 1.50, link: ['TSE.GLD', 'TSE.ORG'], profile: '跨城货运与仓储网络，运价指数与赤金结算量高度相关。', holders: '企鹅物流董事会 52% · 公众 48%' },
    { code: 'ENDF',    name: '终末地工业', ex: 'TPE', sector: '工业',   price: 1240, shares: 0.60, eps: 88.6, bvps: 420, debt: 0.41, div: 0.8, beta: 1.20, link: ['TPE.ING', 'TPE.IRN'], profile: '协议区重型装备与源石锭精炼，扩产节奏受侵蚀潮影响。', holders: '终末地协议委员会 34% · 公众 66%' },
    { code: 'HONGSHAN',name: '宏山重工',   ex: 'TPE', sector: '制造',   price: 340,  shares: 1.50, eps: 22.5, bvps: 110, debt: 0.48, div: 1.6, beta: 1.40, link: ['TPE.IRN', 'TPE.PLY'], profile: '铸铁与高能聚合物结构件主力供应商，订单看协议区基建。', holders: '宏山集团 61% · 公众 39%' },
    { code: 'URSUS',   name: '乌萨斯能源', ex: 'TSE', sector: '能源',   price: 210,  shares: 5.00, eps: 15.2, bvps: 96,  debt: 0.63, div: 2.1, beta: 1.00, link: ['TPE.ING'], profile: '源石锭开采与出口，政策与关税风险最高的权重股。', holders: '乌萨斯国有资产局 72% · 公众 28%' },
    { code: 'KAZI',    name: '卡西米尔装备', ex: 'TSE', sector: '军工', price: 96,   shares: 2.20, eps: 6.3,  bvps: 34,  debt: 0.44, div: 0.9, beta: 1.60, link: ['TSE.DEV', 'TSE.TUR'], profile: '骑士竞技器材与军用装备，赛季周期性强。', holders: '卡西米尔骑士团 29% · 公众 71%' }
  ];

  /* ── 公司事件模板（{c} 替换为公司名） ───────── */
  var STOCK_TPL = [
    { cat: '财报',   dir: 'up',   lo: 0.04, hi: 0.09, txt: '{c}季报大幅超预期，毛利率创三年新高' },
    { cat: '财报',   dir: 'down', lo: 0.04, hi: 0.10, txt: '{c}季报不及预期，管理层下调全年指引' },
    { cat: '订单',   dir: 'up',   lo: 0.03, hi: 0.08, txt: '{c}与协议委员会签订长期供货协议' },
    { cat: '诉讼',   dir: 'down', lo: 0.03, hi: 0.07, txt: '{c}遭集体诉讼，指控其隐瞒安全数据' },
    { cat: '并购',   dir: 'up',   lo: 0.05, hi: 0.12, txt: '{c}宣布收购上游精炼资产，垂直整合提速' },
    { cat: '派息',   dir: 'up',   lo: 0.02, hi: 0.05, txt: '{c}意外宣布特别分红' },
    { cat: '人事',   dir: 'down', lo: 0.02, hi: 0.06, txt: '{c}首席技术官突然离职' },
    { cat: '产能',   dir: 'up',   lo: 0.03, hi: 0.07, txt: '{c}新产线提前投产，产能扩张 30%' },
    { cat: '监管',   dir: 'down', lo: 0.05, hi: 0.11, txt: '{c}遭监管立案调查，涉嫌交割单据违规' },
    { cat: '回购',   dir: 'up',   lo: 0.03, hi: 0.06, txt: '{c}启动股份回购计划' },
    { cat: '供应链', dir: 'down', lo: 0.03, hi: 0.08, txt: '{c}关键原料供应中断，产线被迫降负荷' },
    { cat: '做空',   dir: 'down', lo: 0.06, hi: 0.13, txt: '做空机构发布报告，质疑{c}的收入确认方式' },
    { cat: '技术',   dir: 'up',   lo: 0.04, hi: 0.10, txt: '{c}公布新一代工艺验证结果，良率超预期' },
    { cat: '分拆',   dir: 'up',   lo: 0.04, hi: 0.09, txt: '传{c}计划分拆子公司独立上市' }
  ];

  /* ── 核实档位（越贵越准，但都只给概率） ─────── */
  var VERIFY_TIERS = [
    { k: 'quick', name: '快速核实', cost: 800,  acc: 0.62, minLv: 1, desc: '打两通电话，问三个人。便宜，但经常问不出什么。' },
    { k: 'std',   name: '标准核实', cost: 1800, acc: 0.78, minLv: 1, desc: '调取注册信息与物流记录，行业标配。' },
    { k: 'deep',  name: '深度核实', cost: 4500, acc: 0.90, minLv: 2, desc: '交叉比对三家机构数据，能定位到具体仓库。' },
    { k: 'pi',    name: '私家侦探', cost: 9000, acc: 0.97, minLv: 4, desc: '跟人到现场。几乎不会错，也不会便宜。' }
  ];

  /* ── 信息渠道档位 ─────────────────────────────── */
  var CHANNELS = [
    { lv: 1, name: '公开信息', cost: 0,     minTurn: 1,  desc: '只读交易所公告与公开报道，消息最晚、最杂。' },
    { lv: 2, name: '机构渠道', cost: 8000,  minTurn: 3,  desc: '订阅三家机构内刊，每回合多看一条提前量情报。' },
    { lv: 3, name: '内部消息', cost: 20000, minTurn: 8,  desc: '打通经纪人关系，可以买到尚未公开的黑市情报。' },
    { lv: 4, name: '私家侦探', cost: 45000, minTurn: 14, desc: '养一个自己的调查员：最高档核实，兼查公司账外事项。' }
  ];

  /* ═══════════ v5：宏观 · 传导链 · 大宗 · 事件链（仅复杂模式） ═══════════ */
  var MACRO = {
    rate: 0.0425,        // 政策利率
    credit: 0.011,       // 信用利差
    cpi: 0.031,          // 通胀
    pmi: 50.6,           // 采购经理人指数
    demand: 52,          // 需求指数 0-100
    liquidity: 100,      // 流动性投放指数
    meetings: [4, 8, 12, 16, 20, 24, 28],   // 议息回合
    dataTurns: [3, 7, 11, 15, 19, 23, 27]   // 宏观数据发布回合
  };

  // 商品元数据：仓储费率 / 初始库销比 / 消耗系数
  var COMMODITY_META = {
    'TSE.GLD': { stor: 0.006, inv: 1.15, burn: 1.00 },
    'TSE.DEV': { stor: 0.009, inv: 0.95, burn: 0.85 },
    'TSE.ORG': { stor: 0.014, inv: 1.40, burn: 1.20 },
    'TSE.TUR': { stor: 0.011, inv: 1.05, burn: 1.10 },
    'TPE.ING': { stor: 0.008, inv: 1.25, burn: 1.15 },
    'TPE.PRS': { stor: 0.007, inv: 0.88, burn: 0.90 },
    'TPE.IRN': { stor: 0.010, inv: 1.32, burn: 1.05 },
    'TPE.PLY': { stor: 0.012, inv: 1.08, burn: 1.00 }
  };

  // 价值传导链节点（UI 直接按此绘制）
  var CHAIN_NODES = [
    { id: 'rate', name: '政策利率', fmt: 'pct' },
    { id: 'funding', name: '资金成本', fmt: 'pct' },
    { id: 'discount', name: '贴现率', fmt: 'pct' },
    { id: 'valuation', name: '市场估值', fmt: 'pe' },
    { id: 'carry', name: '持有成本', fmt: 'pct' },
    { id: 'demand', name: '需求指数', fmt: 'num' },
    { id: 'stock', name: '库销比', fmt: 'ratio' },
    { id: 'spot', name: '现货中枢', fmt: 'money' },
    { id: 'basis', name: '近月基差', fmt: 'num' }
  ];

  var CHAIN_EDGES = [
    { from: 'rate', to: 'funding', label: '＋信用利差' },
    { from: 'funding', to: 'discount', label: '＋风险溢价' },
    { from: 'discount', to: 'valuation', label: '贴现率↑ 估值↓' },
    { from: 'valuation', to: 'stock_price', label: '× EPS' },
    { from: 'funding', to: 'carry', label: '资金占用' },
    { from: 'carry', to: 'basis', label: '成本进基差' },
    { from: 'demand', to: 'spot', label: '需求拉动' },
    { from: 'stock', to: 'spot', label: '库存压制' },
    { from: 'spot', to: 'basis', label: '现货强 基差弱' }
  ];

  var SECTORS = [
    { id: 'pharma', name: '医药', idx: 52 },
    { id: 'finance', name: '金融', idx: 48 },
    { id: 'tech', name: '源石科技', idx: 58 },
    { id: 'logi', name: '物流', idx: 50 },
    { id: 'industry', name: '工业', idx: 46 },
    { id: 'mfg', name: '制造', idx: 44 },
    { id: 'energy', name: '能源', idx: 55 },
    { id: 'def', name: '军工', idx: 42 }
  ];

  // 大宗交易对手类型（side: 1 买家找货 / -1 卖家出货；disc 相对市价的折让）
  var BLOCK_TPL = [
    { t: '产业资本增持', side: 1, disc: 0.030, w: 3, note: '长线资金，成交后价格有支撑' },
    { t: '大股东减持', side: -1, disc: 0.055, w: 3, note: '抛压一次性出清，短期压制' },
    { t: '基金调仓换股', side: -1, disc: 0.040, w: 2, note: '组合再平衡，与基本面无关' },
    { t: '做市商补库存', side: 1, disc: 0.015, w: 2, note: '补流动性，价格影响小' },
    { t: '清算盘抛售', side: -1, disc: 0.075, w: 1, note: '强平连锁，折价最深' },
    { t: '战投战略入股', side: 1, disc: 0.045, w: 1, note: '锁定筹码，流通盘收缩' },
    { t: '库存融资抛压', side: -1, disc: 0.035, w: 2, note: '资金链紧张，现货变现' }
  ];

  // 宏观事件模板（议息 / 数据 / 政策）
  var MACRO_TPL = [
    { id: 'mc1', t: '{bank}宣布加息 {bp}bp，通胀读数高于预期', dir: -1, mag: 0.052, w: 3, tag: '政策' },
    { id: 'mc2', t: '{bank}意外降息 {bp}bp，稳增长优先级上升', dir: 1, mag: 0.058, w: 2, tag: '政策' },
    { id: 'mc3', t: '{bank}维持利率不变，声明删去“继续紧缩”措辞', dir: 1, mag: 0.034, w: 3, tag: '政策' },
    { id: 'mc4', t: '{bank}释放降准信号，流动性投放将增加', dir: 1, mag: 0.041, w: 2, tag: '政策' },
    { id: 'mc5', t: 'CPI 同比 {cpi}%，核心通胀黏性仍强', dir: -1, mag: 0.030, w: 3, tag: '数据' },
    { id: 'mc6', t: 'PMI 回升至 {pmi}，制造业订单连续两月扩张', dir: 1, mag: 0.036, w: 3, tag: '数据' },
    { id: 'mc7', t: '信用利差走阔至 {cs}bp，中小企业融资收紧', dir: -1, mag: 0.028, w: 2, tag: '信用' },
    { id: 'mc8', t: '监管窗口指导要求压降大宗商品投机持仓', dir: -1, mag: 0.033, w: 2, tag: '监管' }
  ];

  // 事件链：真消息落地后的后续报道
  var FOLLOW_TPL = [
    { t: '{c}供应缺口扩大，第二家工厂宣布检修', dir: 1, mag: 0.045, w: 3, tag: '供给冲击' },
    { t: '{c}抢购潮临近尾声，下游备货意愿回落', dir: -1, mag: 0.036, w: 3, tag: '需求变化' },
    { t: '{c}相关罢工结束，产能恢复至常态上方', dir: -1, mag: 0.048, w: 2, tag: '供给修复' },
    { t: '{c}替代路线宣布试产成功，远期供给宽松', dir: -1, mag: 0.040, w: 2, tag: '技术替代' },
    { t: '监管对{c}传闻溯源，相关账户被要求说明', dir: -1, mag: 0.026, w: 2, tag: '监管' }
  ];

  root.BAKER_DATA = {
    EXCHANGES: EXCHANGES,
    COMMODITIES: COMMODITIES,
    SOURCES: SOURCES,
    EVENT_TPL: EVENT_TPL,
    AI_ANALYSTS: AI_ANALYSTS,
    DESKS: DESKS,
    CLOSERS: CLOSERS,
    VERIFY_TEXT: VERIFY_TEXT,
    COMPANIES: COMPANIES,
    STOCK_TPL: STOCK_TPL,
    VERIFY_TIERS: VERIFY_TIERS,
    CHANNELS: CHANNELS,
    MACRO: MACRO,
    COMMODITY_META: COMMODITY_META,
    CHAIN_NODES: CHAIN_NODES,
    CHAIN_EDGES: CHAIN_EDGES,
    SECTORS: SECTORS,
    BLOCK_TPL: BLOCK_TPL,
    MACRO_TPL: MACRO_TPL,
    FOLLOW_TPL: FOLLOW_TPL
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
