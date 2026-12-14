/* Baker Terminal v18.2 — 实验版数据层：四难度 + 教学分层
 * 只在 ?v=182 时生效；其它入口完全不受影响。
 * 加载顺序：data17.js 之后、v17.js 之前（v17 的 guideSteps() 读的就是这里替换后的 GUIDE）。
 */
(function (root) {
  'use strict';
  if (!root || !root.document) return;
  var QS = new URLSearchParams(root.location.search);
  var IS182 = QS.get('v') === '182';

  var DIFFS = [
    {
      id: 'admin', name: '管理员', icon: '◈', color: '#6ee7b7',
      tag: '金融小白 · 完整教学',
      blurb: '最容易获利，也最不容易亏损。完整 13 步教学 + 词条全解 + 难度特权说明，照着做就不会爆仓。',
      cashMul: 1.5, profitMul: 1.25, lossMul: 0.6, susMul: 1.8, feeMul: 0.6, teach: 'full',
      bullets: [
        '起始资金 ×1.5（¥300,000）',
        '盈利结算 ×1.25，亏损结算 ×0.6',
        '监察阈值放宽 80%，很难被立案',
        '完整 13 步新手教学 + 词条全解 + 特权说明'
      ],
      warn: '管理员难度不是无敌：行情连着打脸时，亏损只是变慢，不是消失。'
    },
    {
      id: 'nasdaq', name: '纳斯达克', icon: '◎', color: '#93c5fd',
      tag: '正常难度 · 标准教学',
      blurb: '标准市场参数，不偏不倚。8 步核心操作教学，基础术语只做一句话介绍。',
      cashMul: 1.0, profitMul: 1.0, lossMul: 1.0, susMul: 1.0, feeMul: 1.0, teach: 'normal',
      bullets: [
        '起始资金 ¥200,000',
        '盈亏按市场原值结算',
        '监察阈值标准（100 / 200 / 300）',
        '8 步核心教学；术语速查只给一句话'
      ],
      warn: '标准难度没有补偿：赚多少、亏多少，都是你自己的判断。'
    },
    {
      id: 'daa', name: '大 A', icon: '▼', color: '#fca5a5',
      tag: '获利更难 · 监察更严',
      blurb: '只保留基础操作教学。盈利打折、亏损放大，监察阈值收紧 45%，内幕与异常交易更容易被盯上。',
      cashMul: 0.8, profitMul: 0.85, lossMul: 1.2, susMul: 0.55, feeMul: 1.4, teach: 'basic',
      bullets: [
        '起始资金 ×0.8（¥160,000）',
        '盈利结算 ×0.85，亏损结算 ×1.2',
        '监察阈值收紧 45%（立案 55 / 处罚 110 / 禁入 165）',
        '只保留 5 步基础操作教学'
      ],
      warn: '大 A 难度下，监察值涨得比价格快。先想清楚这笔交易会不会被立案。'
    },
    {
      id: 'reality', name: '面对现实', icon: '⏳', color: '#fcd34d',
      tag: '时间不会停 · 可选倍速',
      blurb: '时间流动无法暂停，只能选倍速。基础教学 + 实时风险提示。行情不会等你点完。',
      cashMul: 0.9, profitMul: 0.9, lossMul: 1.15, susMul: 0.7, feeMul: 1.15, teach: 'basic',
      realtimeLock: true,
      bullets: [
        '时间流动不可暂停，只能选 1× / 2× / 4× / 8×',
        '起始资金 ×0.9（¥180,000）',
        '盈利结算 ×0.9，亏损结算 ×1.15',
        '监察阈值收紧 30%；基础教学 + 实时风险提示'
      ],
      warn: '面对现实：你只有一次机会把仓位摆好，时间不会等你。'
    }
  ];
  var BY = {};
  DIFFS.forEach(function (d) { BY[d.id] = d; });

  /* 保留哪些教学步（data17.js GUIDE 的索引）；null = 全量 */
  var TEACH = {
    full: null,
    normal: [0, 1, 2, 3, 5, 6, 7, 12],
    basic: [0, 1, 5, 6, 12]
  };

  var EXTRA = {
    admin: [
      {
        title: '词条全解', tab: null, target: '#top a[href="codex.html"]',
        body: '顶栏「百科」里有 90 条词条：合约、保证金、基差、监察、媒体口径都在里面。\n' +
          '管理员难度下，遇到不认识的词就先点百科；看完再回来下单，不要靠猜。'
      },
      {
        title: '管理员特权清单', tab: null, target: null,
        body: '起始资金 ×1.5、盈利 ×1.25、亏损 ×0.6、监察阈值放宽 80%、手续费 ×0.6。\n' +
          '这些是「容错」，不是「必胜」：仓位开得太大，亏损依旧会把本金打穿。'
      }
    ],
    normal: [
      {
        title: '术语速查', tab: null, target: '#top a[href="codex.html"]',
        body: '保证金 = 押金；手续费 = 成本；基差 = 期货 − 现货；监察值 = 监管对你的注意程度。\n' +
          '只记一句话：保证金不是亏损，强平才是。'
      }
    ],
    daa: [
      {
        title: '大 A 生存守则', tab: null, target: null,
        body: '监察阈值被收紧到 55 / 110 / 165：一笔异常盈利就可能触发立案。\n' +
          '内幕、关联账户、离岸结算在这里代价更高；先算监察，再算收益。'
      }
    ],
    reality: [
      {
        title: '面对现实：时间不会停', tab: null, target: '#rtbar',
        body: '这个难度下「暂停」按钮被锁死，时间按你选的倍速一直走。\n' +
          '下单前先把仓位、止损、监察三件事想清楚——你没有点暂停的机会。'
      }
    ]
  };

  function byId(id) { return BY[id] || null; }
  function teachSteps(diffId) {
    var d = byId(diffId); if (!d) return null;
    return TEACH[d.teach];
  }
  function extrasFor(diffId) {
    var d = byId(diffId);
    var list = EXTRA[diffId] || (d && EXTRA[d.teach]) || [];
    return list.map(function (s) {
      return { title: s.title, tab: s.tab || null, target: s.target || null, body: s.body };
    });
  }
  /* 依据难度裁剪 + 追加教学步；不修改原数组元素 */
  function guideFor(diffId, guide) {
    var G = guide || (root.BAKER_DATA17 && root.BAKER_DATA17.GUIDE) || [];
    var d = byId(diffId); if (!d) return G;
    var keep = TEACH[d.teach];
    var steps = keep === null ? G.slice() : keep.map(function (i) { return G[i]; }).filter(Boolean);
    var extras = extrasFor(diffId);
    return diffId === 'reality' ? extras.concat(steps) : steps.concat(extras);
  }
  function labelOf(diffId) {
    var d = byId(diffId); return d ? d.name : diffId || '';
  }
  function diffFromQS() {
    return byId(QS.get('dif'));
  }

  /* v17 的 guideSteps 读 D.GUIDE；在这里替换成当前难度版本 */
  function applyGuide() {
    if (!IS182 || !root.BAKER_DATA17) return null;
    var d = diffFromQS();
    var G = root.BAKER_DATA17.GUIDE || [];
    if (!d) { root.BAKER_DATA17.GUIDE = []; return []; }   // 还没选难度：先别弹教学
    var out = guideFor(d.id, G);
    root.BAKER_DATA17.GUIDE = out;
    return out;
  }

  root.BakerData182 = {
    IS182: IS182,
    DIFFS: DIFFS,
    BY: BY,
    TEACH: TEACH,
    byId: byId,
    teachSteps: teachSteps,
    extrasFor: extrasFor,
    guideFor: guideFor,
    labelOf: labelOf,
    diffFromQS: diffFromQS,
    applyGuide: applyGuide
  };
  applyGuide();
})(typeof window !== 'undefined' ? window : null);
