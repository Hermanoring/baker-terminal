/* ══════════════════════════════════════════════════════════════
   BAKER TERMINAL · v18.3 运营板块 · 数据层
   8 步回合序 / 4 条物流路线 / 10 个研发项目 / 6 类员工技能 / 8 条罢工事件
   只读数据 + 纯函数，不碰引擎状态。
   ══════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  /* ── 8 步回合序（顺序即账序，不可乱） ─────────────────────── */
  var STEPS = [
    { n: 1, key: 'buy', name: '采购原料', short: '采购' },
    { n: 2, key: 'make', name: '排产', short: '排产' },
    { n: 3, key: 'qc', name: '质检', short: '质检' },
    { n: 4, key: 'store', name: '入库', short: '入库' },
    { n: 5, key: 'ship', name: '发运', short: '发运' },
    { n: 6, key: 'settle', name: '交付结算', short: '交付' },
    { n: 7, key: 'maintain', name: '维护与折旧', short: '维护' },
    { n: 8, key: 'people', name: '人力与合规', short: '人力' }
  ];

  /* ── 物流路线（v18.3 先 4 条，v19 扩到 8 城 24 线） ─────────── */
  var ROUTES = [
    { id: 'std', name: '常规干线', fee: 0.006, days: 1, risk: 0.002, minQty: 0, note: '基准运价，次日达；稳定是它唯一的好处。' },
    { id: 'fast', name: '加急空运', fee: 0.014, days: 0, risk: 0.004, minQty: 0, note: '当日达，运费约 2.3 倍；赶交付窗口时用。' },
    { id: 'bulk', name: '大宗班列', fee: 0.0035, days: 2, risk: 0.001, minQty: 30, note: '运费最低，但单批需满 30 单位，且慢一天。' },
    { id: 'bond', name: '保税仓交割', fee: 0.008, days: 1, risk: 0.0015, minQty: 0, note: '税费递延，合规分更稳；走量不大时最划算。' }
  ];
  function routeById(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return ROUTES[i];
    return ROUTES[0];
  }

  /* ── 研发项目（10 个，按品类挂效果：耐久维护 + 良率） ───────── */
  var RND_PROJECTS = [
    { id: 'rd-org', name: '源石锭浮选提纯', product: 'TPE.ING', cost: 26000, turns: 3, eff: '该品类产线耐久损耗 −15%' },
    { id: 'rd-prs', name: '棱晶定向结晶', product: 'TPE.PRS', cost: 42000, turns: 4, eff: '该品类产线耐久损耗 −18%' },
    { id: 'rd-irn', name: '低温铸铁工艺', product: 'TPE.IRN', cost: 38000, turns: 3, eff: '该品类产线耐久损耗 −15%' },
    { id: 'rd-ply', name: '高能聚合物稳定剂', product: 'TPE.PLY', cost: 46000, turns: 4, eff: '该品类产线耐久损耗 −18%' },
    { id: 'rd-dev', name: '装置模块化装配', product: 'TSE.DEV', cost: 58000, turns: 5, eff: '该品类产线耐久损耗 −20%' },
    { id: 'rd-qc', name: '在线质检光学台', product: '*', cost: 52000, turns: 4, eff: '全线质检成本 −10%' },
    { id: 'rd-logi', name: '港口调度算法', product: '*', cost: 34000, turns: 3, eff: '运费 −8%' },
    { id: 'rd-elec', name: '电力需量削峰', product: '*', cost: 30000, turns: 3, eff: '电力成本 −6%' },
    { id: 'rd-safe', name: '安全培训体系', product: '*', cost: 24000, turns: 2, eff: '罢工概率 −25%' },
    { id: 'rd-clean', name: '清洁生产认证', product: '*', cost: 44000, turns: 4, eff: '合规分 +6（每回合）' }
  ];
  function rndById(id) {
    for (var i = 0; i < RND_PROJECTS.length; i++) if (RND_PROJECTS[i].id === id) return RND_PROJECTS[i];
    return null;
  }

  /* ── 员工技能（6 类，纯展示 + 少量加成） ─────────────────── */
  var SKILLS = [
    { id: 'oper', name: '操作', note: '产线良率与停机概率' },
    { id: 'qc', name: '质检', note: '次品率与返工成本' },
    { id: 'maint', name: '维修', note: '耐久恢复速度' },
    { id: 'logi', name: '物流', note: '发运时效与货损' },
    { id: 'rnd', name: '研发', note: '项目推进速度' },
    { id: 'audit', name: '合规', note: '监察事件抗性' }
  ];

  /* ── 罢工/劳资事件（8 条） ───────────────────────────────── */
  var STRIKES = [
    { id: 'st1', text: '夜班工人因连续加班拒绝换班，两条线停摆半日。', eff: 'cond' },
    { id: 'st2', text: '工会要求补发上月安全津贴，谈判失败后工人离岗。', eff: 'morale' },
    { id: 'st3', text: '质检组集体请病假，次品率临时翻倍。', eff: 'qc' },
    { id: 'st4', text: '仓库装卸队罢工，发运窗口顺延一天。', eff: 'ship' },
    { id: 'st5', text: '维修班要求增加人手，设备带病运行。', eff: 'cond' },
    { id: 'st6', text: '食堂承包商撤场，工人情绪波动，士气下滑。', eff: 'morale' },
    { id: 'st7', text: '安全员举报产线隐患，监管临时进场检查。', eff: 'audit' },
    { id: 'st8', text: '核心技工被同行挖走，良率参数需要重新标定。', eff: 'qc' }
  ];

  /* ── 四层健康度的口径 ───────────────────────────────────── */
  var LAYERS = [
    { id: 'asset', name: '资产层', q: '资金库够不够撑过下一个支付日' },
    { id: 'produce', name: '生产层', q: '产线能不能按期出货' },
    { id: 'deliver', name: '交付层', q: '合同窗口有没有把握' },
    { id: 'finance', name: '财务层', q: '现金流是在变好还是变坏' }
  ];

  root.BAKER_DATA18B = {
    STEPS: STEPS,
    ROUTES: ROUTES,
    routeById: routeById,
    RND_PROJECTS: RND_PROJECTS,
    rndById: rndById,
    SKILLS: SKILLS,
    STRIKES: STRIKES,
    LAYERS: LAYERS,
    CAP: { ledger: 900, traces: 40, projects: 3 }
  };
})(typeof window !== 'undefined' ? window : globalThis);
