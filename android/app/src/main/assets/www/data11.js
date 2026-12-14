/* ══ BAKER v11 · 双轨数据层 ═══════════════════════════════════
   事件轨（隐形）：真实供需冲击，只改库存/需求/产能/真值，从不碰情绪
   新闻轨（显性）：滞后的多视角报道，只改情绪与预期，从不改真值
   ═══════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  /* ── 1. 隐形事件原型 ────────────────────────────────────────
     fx.inv   每回合库存变化（-0.05 = 库存去化 5%）
     fx.demand 每回合需求指数变化（点）
     fx.cap   产能系数（对生产设施产量，-0.12 = 减产 12%）
     dir +1 = 利涨（供给收缩 / 需求扩张），-1 = 利跌
     dur      持续回合数
     ─────────────────────────────────────────────────────── */
  var EV_KINDS = [
    { k: 'ore', name: '矿脉衰竭', cat: '供给', dir: 1, mag: 0.055, dur: 4, w: 8,
      fx: { inv: -0.055, demand: 0, cap: -0.10, truth: 0.020 },
      t: { up: '矿区主矿脉品位下滑，{name}出货量连续三班低于计划', down: '' },
      b: { up: '现场调度记录显示，富矿层厚度较上季度减薄约三成，短期内只能以低品位矿料补足产量。',
           down: '' } },
    { k: 'vein', name: '新矿脉发现', cat: '供给', dir: -1, mag: 0.050, dur: 5, w: 6,
      fx: { inv: 0.060, demand: 0, cap: 0.08, truth: -0.018 },
      t: { up: '', down: '新矿脉贯通，{name}预期供给宽松' },
      b: { up: '', down: '勘探队在断层带外侧探明一条连续矿体，已具备试采条件，远期供给预期上调。' } },
    { k: 'blockade', name: '航道封锁', cat: '物流', dir: 1, mag: 0.060, dur: 3, w: 7,
      fx: { inv: -0.030, demand: 0, cap: -0.14, truth: 0.024 },
      t: { up: '天灾云封锁航道，{name}运输中断', down: '' },
      b: { up: '跨区航线临时关闭，到港船只改道，三日内无法恢复常态运力，现货补库被迫延后。', down: '' } },
    { k: 'reopen', name: '航线复通', cat: '物流', dir: -1, mag: 0.045, dur: 3, w: 5,
      fx: { inv: 0.035, demand: 0, cap: 0.12, truth: -0.016 },
      t: { up: '', down: '航道恢复通行，{name}到货节奏回归正常' },
      b: { up: '', down: '积压船队开始分批离港，港口吞吐恢复至封锁前的八成以上。' } },
    { k: 'order', name: '军方大单', cat: '需求', dir: 1, mag: 0.055, dur: 3, w: 7,
      fx: { inv: -0.040, demand: 2.2, cap: 0, truth: 0.022 },
      t: { up: '防务采购追加订单，{name}需求端被拉紧', down: '' },
      b: { up: '联合防务署确认追加一批长期采购，交付期排至下季度，贸易商开始提前锁定货源。', down: '' } },
    { k: 'slump', name: '基建退潮', cat: '需求', dir: -1, mag: 0.042, dur: 3, w: 5,
      fx: { inv: 0.030, demand: -1.8, cap: 0, truth: -0.018 },
      t: { up: '', down: '基建项目集中结算，{name}采购节奏放缓' },
      b: { up: '', down: '多家承建方进入结算期，新开工项目减少，短期采购以消化库存为主。' } },
    { k: 'accident', name: '产线事故', cat: '供给', dir: 1, mag: 0.058, dur: 2, w: 5,
      fx: { inv: -0.045, demand: 0, cap: -0.18, truth: 0.026 },
      t: { up: '产线爆炸事故，{name}短期停产', down: '' },
      b: { up: '一座主反应塔发生泄漏，安全组已封闭现场，复产时间待评估。', down: '' } },
    { k: 'tech', name: '良率突破', cat: '技术', dir: -1, mag: 0.048, dur: 4, w: 5,
      fx: { inv: 0.045, demand: 0, cap: 0.15, truth: -0.020 },
      t: { up: '', down: '新工艺试产成功，{name}成本曲线下移' },
      b: { up: '', down: '连续三批试产良率稳定在目标区间，单位成本下降，产能释放在即。' } },
    { k: 'strike', name: '工人罢工', cat: '供给', dir: 1, mag: 0.045, dur: 2, w: 4,
      fx: { inv: -0.035, demand: 0, cap: -0.12, truth: 0.020 },
      t: { up: '{name}产区罢工持续，出货受阻', down: '' },
      b: { up: '工团与资方谈判破裂，装卸与运输环节停摆，短期供给受限。', down: '' } },
    { k: 'calamity', name: '天灾侵袭', cat: '灾害', dir: 1, mag: 0.070, dur: 2, w: 4,
      fx: { inv: -0.075, demand: 0, cap: -0.16, truth: 0.034 },
      t: { up: '天灾过境，{name}产区受损', down: '' },
      b: { up: '风暴与源石尘暴叠加，多个露天作业面停摆，抢修与清障至少需要两个交易日。', down: '' } },
    { k: 'tariff', name: '关税调整', cat: '政策', dir: -1, mag: 0.038, dur: 3, w: 4,
      fx: { inv: 0.025, demand: -1.0, cap: 0, truth: -0.014 },
      t: { up: '', down: '委员会下调进口关税，{name}面临外部货源冲击' },
      b: { up: '', down: '税则修订自下月起生效，跨境货源成本下降，本地厂商报价承压。' } },
    { k: 'subsidy', name: '补贴投放', cat: '政策', dir: 1, mag: 0.036, dur: 3, w: 4,
      fx: { inv: -0.020, demand: 1.4, cap: 0, truth: 0.014 },
      t: { up: '采购补贴落地，{name}订单回暖', down: '' },
      b: { up: '补贴目录公布，下游厂商开始补库，短期询价明显增加。', down: '' } }
  ];

  /* ── 2. 视角（多视角新闻的观感外壳） ─────────────────────── */
  var PERSPECTIVES = [
    { k: 'industry', name: '产业视角', w: 10, srcs: ['EI', 'AA', 'RI'],
      lead: '产业人士向本社表示，', tail: '多家厂商已据此调整排产。' },
    { k: 'desk', name: '机构视角', w: 9, srcs: ['AA', 'LN', 'RI'],
      lead: '机构快评认为，', tail: '研报已同步上调相关品种的波动区间。' },
    { k: 'bull', name: '多头叙事', w: 7, srcs: ['PENG', 'RI', 'AA'],
      lead: '多头资金押注这一变化，', tail: '盘面已出现提前建仓的迹象。' },
    { k: 'bear', name: '空头叙事', w: 7, srcs: ['2P', 'LN', 'AA'],
      lead: '卖方则给出相反解读，', tail: '部分席位开始试探性做空。' },
    { k: 'regulator', name: '监管口径', w: 6, srcs: ['AA', 'EI'],
      lead: '协议委员会通报称，', tail: '相关处置程序仍在推进。' },
    { k: 'street', name: '民间传闻', w: 6, srcs: ['2P', 'BM'],
      lead: '坊间流传的说法是，', tail: '消息源头无法查证。' },
    { k: 'black', name: '黑市口吻', w: 4, srcs: ['BM'],
      lead: '黑市线报称，', tail: '信不信由你。' }
  ];

  /* ── 3. 准确性分布（按信源质量分档） ─────────────────────── */
  var MIX = {
    AA: { acc: 0.62, partial: 0.22, reverse: 0.08, fake: 0.08 },
    EI: { acc: 0.58, partial: 0.24, reverse: 0.10, fake: 0.08 },
    LN: { acc: 0.54, partial: 0.24, reverse: 0.12, fake: 0.10 },
    RI: { acc: 0.50, partial: 0.26, reverse: 0.12, fake: 0.12 },
    '2P': { acc: 0.40, partial: 0.26, reverse: 0.16, fake: 0.18 },
    BM: { acc: 0.26, partial: 0.24, reverse: 0.20, fake: 0.30 },
    DEFAULT: { acc: 0.48, partial: 0.26, reverse: 0.12, fake: 0.14 }
  };

  /* 准确性档位的措辞：幅度与语气 */
  var CLS = {
    acc: { name: '准确', magK: 1.00, tone: 'direct', cTail: '' },
    partial: { name: '失真', magK: 1.9, tone: 'over', cTail: '，但幅度被明显高估' },
    reverse: { name: '反向', magK: 0.9, tone: 'flip', cTail: '，方向与实情相反' },
    fake: { name: '无中生有', magK: 1.1, tone: 'fake', cTail: '，消息本身查无实据' }
  };

  /* ── 4. 经营扩展：新产线与升级项 ─────────────────────────── */
  var OPS11_NEW = [
    { type: 'chem', name: '化工合成厂', cost: 112000, cap: 64, power: 60, labor: 26, upkeep: 1900,
      out: { code: 'TPE.PLY', qty: 1 }, inp: { 'TSE.ORG': 2, 'TPE.ING': 1 },
      desc: '固源岩 + 源石锭 合成高能聚合物，吃掉上游过剩产能。' },
    { type: 'machine', name: '机械加工厂', cost: 98000, cap: 70, power: 55, labor: 30, upkeep: 1700,
      out: { code: 'TPE.IRN', qty: 1 }, inp: { 'TSE.ORG': 2 },
      desc: '固源岩加工成铸铁，是装配厂的上游。' }
  ];

  /* 设施升级项：耐久维护 / 自动化 / 品质 */
  var OPS11_UP = {
    repair: { name: '检修', costOf: function (miss) { return Math.round(miss * 260) + 1500; } },
    auto: { name: '自动化', cost: [0, 42000, 78000, 132000] },
    qual: { name: '品质工艺', cost: [0, 55000, 96000, 158000] },
    storage: { name: '仓储扩容', cost: [0, 36000, 74000, 128000] },
    staff: { name: '招募工人', cost: 800 }
  };

  var OPS11_CONST = {
    COND_DECAY: 1.7,        // 每回合耐久损耗（×设施等级系数）
    COND_HALT: 38,          // 低于此值可能停机
    HALT_CHANCE: 0.16,
    AUTO_LABOR: 0.74,       // 每级自动化减少人力需求
    AUTO_EFF: 0.045,        // 每级自动化提升效率
    QUAL_PRICE: 0.055,      // 每级品质提升售价
    STORAGE_BASE: 240,      // 基础仓容（单位）
    STORAGE_STEP: 180,      // 每级扩容增量
    OVERFLOW_DISCOUNT: 0.22,// 超仓抛售折价
    CONTRACT_PREMIUM: 0.045,// 长协价上浮
    CONTRACT_PENALTY: 0.12, // 违约罚金（按未交付货值）
    MORALE_BASE: 72,
    OUT_SCALE: 0.15,       // 产出总量缩放（让厂区不至于碾压交易）
    WAGE_MORALE: 0.004      // 每点士气对效率的影响
  };

  /* ── 5. 玩家可见的「信号」话术（线索，不给方向） ─────────── */
  var SIGNAL_TEXT = {
    tight: ['港口到货排期明显拉长', '贸易商开始拒接新单', '现货升水走阔'],
    loose: ['仓库周转天数上升', '卖方主动让价', '到港船队密集'],
    demandUp: ['询价电话变多', '下游提前锁货', '长单比例上升'],
    demandDown: ['下游开始消化库存', '新单报价被压', '采购周期拉长']
  };

  root.BAKER_DATA11 = {
    EV_KINDS: EV_KINDS,
    PERSPECTIVES: PERSPECTIVES,
    MIX: MIX,
    CLS: CLS,
    OPS11_NEW: OPS11_NEW,
    OPS11_UP: OPS11_UP,
    OPS11_CONST: OPS11_CONST,
    SIGNAL_TEXT: SIGNAL_TEXT
  };
})(typeof window !== 'undefined' ? window : globalThis);
