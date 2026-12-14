/* BAKER TERMINAL · v18 数据：媒体生态 2.0 + 信息分层（data18.js）
 * 供 engine18.js / ui18.js 使用；不依赖任何构建工具。
 * 约定：code 与 v17 的 SOURCES 保持一一对应，新增 5 家媒体使用新 code。
 */
(function (root) {
  'use strict';

  /* ── 12 家媒体机构 ─────────────────────────────
     type  : wire 通讯社 | institution 机构 | finance 财经 | general 综合 | underground 地下
     line  : -1 极空 … +1 极多（对自家覆盖标的的口径倾向）
     reach : 0..1 传播半径（影响转载概率与被传播后的衰减）
     acc   : 0..1 事实命中率基线
     sensational : 0..1 抢稿率（越高越爱抢未证实消息）
     drift : 每回合立场漂移步长
     beats : 关注领域 industry 产业 / finance 金融 / society 社会 / shipping 航运
     editor: { name, ego(爱下判断), caution(爱写"尚无定论") }
  */
  var OUTLETS = [
    { code: 'AA', name: '协议通讯社', short: '协议社', type: 'wire', line: 0.00, reach: 0.95, acc: 0.86, sensational: 0.20, drift: 0.020,
      beats: ['industry', 'finance', 'shipping'], editor: { name: '值班主编', ego: 0.10, caution: 0.80 }, quote: '据协议区通报' },
    { code: 'EI', name: '终末地内刊', short: '内刊', type: 'institution', line: 0.10, reach: 0.55, acc: 0.82, sensational: 0.10, drift: 0.015,
      beats: ['industry', 'finance'], editor: { name: '研究员 陆白', ego: 0.45, caution: 0.55 }, quote: '本院研判' },
    { code: 'LN', name: '龙门商业联合会', short: '联合会', type: 'institution', line: 0.15, reach: 0.70, acc: 0.78, sensational: 0.15, drift: 0.025,
      beats: ['finance', 'industry'], editor: { name: '秘书长 陈默', ego: 0.55, caution: 0.45 }, quote: '联合会认为' },
    { code: 'RI', name: '罗德岛简报', short: '简报', type: 'institution', line: -0.05, reach: 0.60, acc: 0.76, sensational: 0.12, drift: 0.020,
      beats: ['finance', 'society'], editor: { name: '分析员 白面鸮', ego: 0.40, caution: 0.60 }, quote: '据本报分析组' },
    { code: '2P', name: '企鹅物流快报', short: '快报', type: 'finance', line: 0.05, reach: 0.65, acc: 0.70, sensational: 0.55, drift: 0.035,
      beats: ['shipping', 'industry'], editor: { name: '值班编辑 阿米', ego: 0.30, caution: 0.30 }, quote: '快报消息' },
    { code: 'T2', name: '塔卫二观察者', short: '观察者', type: 'general', line: -0.20, reach: 0.75, acc: 0.62, sensational: 0.50, drift: 0.040,
      beats: ['industry', 'society'], editor: { name: '主编 老柯', ego: 0.25, caution: 0.35 }, quote: '观察者现场' },
    { code: 'BM', name: '黑市暗语', short: '暗语', type: 'underground', line: 0.00, reach: 0.35, acc: 0.36, sensational: 0.85, drift: 0.060,
      beats: ['industry', 'finance'], editor: { name: '不署名', ego: 0.05, caution: 0.05 }, quote: '圈里传' },
    { code: 'JH', name: '龙门晚报', short: '晚报', type: 'general', line: 0.00, reach: 0.70, acc: 0.72, sensational: 0.45, drift: 0.030,
      beats: ['society', 'industry'], editor: { name: '采编 老周', ego: 0.15, caution: 0.50 }, quote: '本报记者' },
    { code: 'TD', name: '塔卫二地方台', short: '地方台', type: 'general', line: 0.05, reach: 0.50, acc: 0.68, sensational: 0.40, drift: 0.030,
      beats: ['society', 'shipping'], editor: { name: '制片 小满', ego: 0.10, caution: 0.55 }, quote: '地方台报道' },
    { code: 'HX', name: '星火财经周刊', short: '星火', type: 'finance', line: 0.25, reach: 0.62, acc: 0.66, sensational: 0.60, drift: 0.045,
      beats: ['finance', 'industry'], editor: { name: '主笔 许安', ego: 0.70, caution: 0.25 }, quote: '本刊观点' },
    { code: 'VK', name: '维多利亚工业观察', short: '工业观察', type: 'finance', line: -0.25, reach: 0.58, acc: 0.64, sensational: 0.50, drift: 0.045,
      beats: ['industry'], editor: { name: '观察员 卡文', ego: 0.65, caution: 0.30 }, quote: '据观察' },
    { code: 'SD', name: '晒网自媒体', short: '晒网', type: 'general', line: 0.00, reach: 0.45, acc: 0.48, sensational: 0.90, drift: 0.070,
      beats: ['society', 'industry'], editor: { name: '号主 三石', ego: 0.35, caution: 0.10 }, quote: '网友爆料' }
  ];

  /* ── 28 位记者（每家 2-3 人） ───────────────── */
  var JOURNALISTS = [
    { id: 'j-aa-1', outlet: 'AA', name: '通讯员 沈', trait: '照本宣科', acc: 0.88, bias: 0.00, beat: 'industry', famous: false },
    { id: 'j-aa-2', outlet: 'AA', name: '驻塔卫二记者 何', trait: '爱跑现场', acc: 0.84, bias: 0.00, beat: 'shipping', famous: false },
    { id: 'j-aa-3', outlet: 'AA', name: '金融口 李', trait: '极简', acc: 0.90, bias: 0.02, beat: 'finance', famous: true },
    { id: 'j-ei-1', outlet: 'EI', name: '研究员 陆白', trait: '爱下结论', acc: 0.80, bias: 0.10, beat: 'industry', famous: true },
    { id: 'j-ei-2', outlet: 'EI', name: '助理 顾', trait: '谨慎', acc: 0.85, bias: 0.05, beat: 'finance', famous: false },
    { id: 'j-ln-1', outlet: 'LN', name: '秘书长 陈默', trait: '官腔', acc: 0.78, bias: 0.15, beat: 'finance', famous: true },
    { id: 'j-ln-2', outlet: 'LN', name: '产业组 郑', trait: '爱算账', acc: 0.76, bias: 0.12, beat: 'industry', famous: false },
    { id: 'j-ln-3', outlet: 'LN', name: '见习 林', trait: '手忙脚乱', acc: 0.62, bias: 0.18, beat: 'society', famous: false },
    { id: 'j-ri-1', outlet: 'RI', name: '分析员 白面鸮', trait: '冷幽默', acc: 0.79, bias: -0.05, beat: 'finance', famous: true },
    { id: 'j-ri-2', outlet: 'RI', name: '医疗组 卡', trait: '只讲事实', acc: 0.82, bias: 0.00, beat: 'society', famous: false },
    { id: 'j-ri-3', outlet: 'RI', name: '外派 铃', trait: '爱写人', acc: 0.70, bias: -0.02, beat: 'society', famous: false },
    { id: 'j-2p-1', outlet: '2P', name: '调度员 阿米', trait: '快', acc: 0.66, bias: 0.06, beat: 'shipping', famous: false },
    { id: 'j-2p-2', outlet: '2P', name: '司机 老陈', trait: '口述实录', acc: 0.60, bias: 0.04, beat: 'shipping', famous: false },
    { id: 'j-2p-3', outlet: '2P', name: '编辑 桃', trait: '爱标题党', acc: 0.58, bias: 0.10, beat: 'industry', famous: false },
    { id: 'j-t2-1', outlet: 'T2', name: '主编 老柯', trait: '永远唱空', acc: 0.60, bias: -0.22, beat: 'industry', famous: true },
    { id: 'j-t2-2', outlet: 'T2', name: '记者 灰', trait: '爱蹲点', acc: 0.68, bias: -0.10, beat: 'society', famous: false },
    { id: 'j-bm-1', outlet: 'BM', name: '不署名', trait: '只说一半', acc: 0.34, bias: 0.00, beat: 'industry', famous: false },
    { id: 'j-bm-2', outlet: 'BM', name: '掮客 钟', trait: '要价高', acc: 0.40, bias: 0.00, beat: 'finance', famous: false },
    { id: 'j-jh-1', outlet: 'JH', name: '记者 老周', trait: '跑民生', acc: 0.74, bias: 0.00, beat: 'society', famous: false },
    { id: 'j-jh-2', outlet: 'JH', name: '实习生 小苗', trait: '热心', acc: 0.65, bias: 0.02, beat: 'society', famous: false },
    { id: 'j-td-1', outlet: 'TD', name: '摄像 阿豪', trait: '镜头优先', acc: 0.66, bias: 0.05, beat: 'shipping', famous: false },
    { id: 'j-td-2', outlet: 'TD', name: '主播 温', trait: '念稿', acc: 0.70, bias: 0.03, beat: 'society', famous: false },
    { id: 'j-hx-1', outlet: 'HX', name: '主笔 许安', trait: '看多', acc: 0.62, bias: 0.28, beat: 'finance', famous: true },
    { id: 'j-hx-2', outlet: 'HX', name: '助理 顾北', trait: '补数据', acc: 0.68, bias: 0.20, beat: 'industry', famous: false },
    { id: 'j-vk-1', outlet: 'VK', name: '观察员 卡文', trait: '看空', acc: 0.60, bias: -0.26, beat: 'industry', famous: true },
    { id: 'j-vk-2', outlet: 'VK', name: '巡线员 老吴', trait: '脚力好', acc: 0.70, bias: -0.12, beat: 'shipping', famous: false },
    { id: 'j-sd-1', outlet: 'SD', name: '号主 三石', trait: '什么都发', acc: 0.46, bias: 0.00, beat: 'society', famous: false },
    { id: 'j-sd-2', outlet: 'SD', name: '投稿人 匿名', trait: '不可核实', acc: 0.38, bias: 0.00, beat: 'industry', famous: false }
  ];

  /* ── 事实型模板（只陈述，禁止判断词） ─────────
     槽位：{p} 品种 {loc} 地点 {d} 日 {q} 数量 {u} 单位 {c} 公司
  */
  var FACT_TPL = [
    { id: 'f1', beat: 'industry', txt: '{loc}一处{p}产线于{d}停机检修，当班装运计划取消{q}批次。' },
    { id: 'f2', beat: 'shipping', txt: '{d}，{q}批{p}在{loc}港口完成装船，航道临时调度单已签发。' },
    { id: 'f3', beat: 'industry', txt: '{loc}登记处记录：{d}新增{p}仓储面积一栏，出租方为本地物流仓。' },
    { id: 'f4', beat: 'society', txt: '{d}上午，{loc}两处出入闸口封闭，现场可见检修车辆进场。' },
    { id: 'f5', beat: 'industry', txt: '{c}于{d}发布设备检修通知，涉及{p}相关工段，恢复时间另行公告。' },
    { id: 'f6', beat: 'shipping', txt: '{loc}航道{d}起实施临时限行，预计影响{q}条航线的靠泊顺序。' },
    { id: 'f7', beat: 'industry', txt: '{d}，{loc}产线登记显示{p}当月产量较上月减少{q}{u}。' },
    { id: 'f8', beat: 'finance', txt: '{c}{d}披露季度结算单：{p}相关业务收入占比{q}%。' },
    { id: 'f9', beat: 'society', txt: '{loc}地方台{d}报道，当地一处仓库发生消防检查，未通报人员伤亡。' },
    { id: 'f10', beat: 'industry', txt: '{d}，{q}车{p}原料抵达{loc}，装载单据编号已录入调度系统。' },
    { id: 'f11', beat: 'shipping', txt: '{loc}港务{d}通报：本周{p}出港量{q}{u}，较上周持平。' },
    { id: 'f12', beat: 'society', txt: '{d}下午，{loc}工业区举行例行安全演练，部分道路短时封闭。' }
  ];

  /* ── 判断型模板（机构/财经媒体，允许判断） ───── */
  var VERDICT_TPL = [
    { id: 'v1', beat: 'industry', txt: '{c}本轮{p}产线调整的影响被市场低估，我们下调近月合约的合理区间。' },
    { id: 'v2', beat: 'finance', txt: '从库存与到港节奏看，{p}的短期缺口更可能出现在远月，近月反而偏宽松。' },
    { id: 'v3', beat: 'industry', txt: '我们认为{loc}的通行限制只是执行层面的摩擦，不构成趋势性供给收缩。' },
    { id: 'v4', beat: 'finance', txt: '{c}的资产负债结构对{p}价格更敏感，任何扩产都会先反映在现金流上。' },
    { id: 'v5', beat: 'shipping', txt: '运价上行对{loc}的到货成本传导大约滞后两到三周，采购方应提前锁量。' },
    { id: 'v6', beat: 'industry', txt: '单看产量数据容易误判，{p}的实际有效供给还要扣掉检修与转运损耗。' },
    { id: 'v7', beat: 'finance', txt: '本轮情绪修复缺乏成交量支撑，我们对{p}的反弹持续性保持谨慎。' },
    { id: 'v8', beat: 'industry', txt: '{c}的扩产节奏与协议区基建排期一致，短期看不到提前释放的可能。' },
    { id: 'v9', beat: 'finance', txt: '在利率不变的假设下，{p}的持有成本抬升会压缩套利空间。' },
    { id: 'v10', beat: 'shipping', txt: '航道排期表比任何风吹草动都可靠：{loc}接下来两周的窗口是紧的。' }
  ];

  /* ── 预测型模板（必须给出依据与反向风险） ───── */
  var FORECAST_TPL = [
    { id: 'p1', beat: 'industry', txt: '{p}近月下方支撑在成本线附近，若复产公告出现，反弹会很快；反之跌破则打开下行空间。' },
    { id: 'p2', beat: 'finance', txt: '我们给{p}未来两周的目标区间一个偏多判断，前提是库存不再累积、且政策利率不动。' },
    { id: 'p3', beat: 'industry', txt: '若{loc}检修延长超过一周，{p}的远月将被动抬升——这是目前最容易被忽视的变量。' },
    { id: 'p4', beat: 'finance', txt: '我们对{c}维持中性偏多，但要把{p}价格回落 5% 视为观点失效线。' },
    { id: 'p5', beat: 'shipping', txt: '运力紧张会推高{loc}到货成本，进而支撑{p}现货；若航道提前复通，判断需要下调。' },
    { id: 'p6', beat: 'industry', txt: '{p}短期偏空，理由不是需求崩，而是供给恢复的速度快于市场预期。' },
    { id: 'p7', beat: 'finance', txt: '资金面偏紧的环境下，{p}的反弹高度受限，我们倾向于在冲高时减仓。' },
    { id: 'p8', beat: 'industry', txt: '如果{c}的检修按期结束，{p}的价格中枢会在两周内回到均值，做多需谨慎。' }
  ];

  /* ── 传闻型模板（不精确、不负责） ───────────── */
  var RUMOR_TPL = [
    { id: 'r1', beat: 'industry', txt: '听说{loc}那边的{p}产线出了点事，具体没人说得清。' },
    { id: 'r2', beat: 'finance', txt: '圈里传{c}最近在悄悄收货，量不小，但没见到单据。' },
    { id: 'r3', beat: 'shipping', txt: '{loc}的航道可能会关一阵子，说不准，反正有人在提前订舱。' },
    { id: 'r4', beat: 'industry', txt: '有人放出风声说{p}要涨价，也有人说要跌，反正两边都在放。' },
    { id: 'r5', beat: 'finance', txt: '听说有大户在{loc}扫货，真假不知道，反正报价是动了。' },
    { id: 'r6', beat: 'society', txt: '网上传{loc}夜里封了路，第二天又通了，没见通报。' },
    { id: 'r7', beat: 'industry', txt: '{c}要被查了？消息从哪来的谁也说不上来。' },
    { id: 'r8', beat: 'shipping', txt: '有船东在说下个月运价要翻，信不信随你。' }
  ];

  /* ── 词表：事实型黑名单 / 白名单 ─────────────── */
  var LEXICON = {
    factBlack: ['预计', '有望', '将带动', '或将', '可能', '恐怕', '利好', '利空', '看多', '看空',
      '目标价', '建议', '关注', '布局', '抄底', '逃顶', '支撑位', '阻力位', '突破', '反转',
      '趋势', '机构认为', '分析师认为', '业内人士认为', '值得', '反弹', '回落', '估值'],
    factWhite: ['抵达', '装载', '发运', '停工', '复产', '签发', '登记', '交付', '检修', '拍卖',
      '查封', '裁撤', '开工', '到场', '通报', '限行', '靠泊', '出港', '入库', '封闭'],
    kinds: {
      fact: '事实', verdict: '判断', forecast: '预测', rumor: '传闻'
    },
    kindDesc: {
      fact: '只陈述发生了什么：时间、地点、主体、数量、来源。方向要自己推。',
      verdict: '机构或财经媒体给出的判断，带依据，但不保证对。',
      forecast: '含方向与区间，可能错；错了会被同行打脸。',
      rumor: '没有来源、没有责任人，可信度最低。'
    }
  };

  /* ── 节奏档 ─────────────────────────────────── */
  var PACE = [
    { k: 'dense', name: '紧凑', per: 6, desc: '每回合最多 6 篇稿件上版面，信息密度最高' },
    { k: 'normal', name: '标准', per: 3, desc: '每回合 3 篇，默认节奏' },
    { k: 'calm', name: '从容', per: 1, desc: '每回合 1 篇，只看最重要的' }
  ];

  root.BakerData18 = {
    OUTLETS: OUTLETS,
    JOURNALISTS: JOURNALISTS,
    FACT_TPL: FACT_TPL,
    VERDICT_TPL: VERDICT_TPL,
    FORECAST_TPL: FORECAST_TPL,
    RUMOR_TPL: RUMOR_TPL,
    LEXICON: LEXICON,
    PACE: PACE
  };
})(typeof window !== 'undefined' ? window : this);
