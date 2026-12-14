/* BAKER TERMINAL · v19.5 情报资产（数据层）
   信息第一次可以买、可以存、可以追责：情报货架 / 卷宗 / 分析师订阅。
   不改定价链：所有产出只影响"你知不知道"，不直接改 spot / premium。 */
(function (root) {
  'use strict';
  if (root.BakerData195) return;

  /* 四类情报：越准越贵 */
  var KINDS = [
    { k: 'rumor', name: '传闻', q: 0.42, price: 1.00, note: '来源不明，可能被人放出来钓你' },
    { k: 'data', name: '数据', q: 0.66, price: 1.70, note: '库存 / 到港 / 产能的原始数字' },
    { k: 'ledger', name: '账目', q: 0.80, price: 2.60, note: '公司或商会的账，难拿到也最难造假' },
    { k: 'relation', name: '关系', q: 0.60, price: 1.90, note: '谁在跟谁谈，谈成了没有' }
  ];

  /* 货架条目模板：tag 只作归类，不影响数值 */
  var TPL = [
    { t: '{X}的到港排期被挪后两班，港务局没有发公告', tag: '物流', dir: 1, mag: 0.045 },
    { t: '{X}主产区有一条产线停了，检修单写得比平时长', tag: '产能', dir: 1, mag: 0.055 },
    { t: '{C}这一季的账面库存比报出来的少一截', tag: '公司', dir: 1, mag: 0.05 },
    { t: '有人在囤{X}，仓库租金这个月涨得反常', tag: '库存', dir: 1, mag: 0.04 },
    { t: '{X}的新供货渠道已经谈成，第一批下周到', tag: '供给', dir: -1, mag: 0.05 },
    { t: '监管口径要收紧{X}，文件已经到最后一道签字', tag: '监管', dir: 1, mag: 0.06 },
    { t: '{C}在准备一次增发，承销已经找好了', tag: '公司', dir: -1, mag: 0.055 },
    { t: '{X}的下游订单被砍了三成，采购在压价', tag: '需求', dir: -1, mag: 0.045 },
    { t: '两家商会在谈合并，谈成之后{X}的定价权会集中', tag: '关系', dir: 1, mag: 0.05 },
    { t: '工会的谈判崩了，{X}这条线两周内可能停摆', tag: '产能', dir: 1, mag: 0.065 },
    { t: '{C}的审计被换掉了，新所进场只做了一周', tag: '公司', dir: -1, mag: 0.06 },
    { t: '有人在黑市上大量收{X}的远期合约，不留名', tag: '资金', dir: 1, mag: 0.04 },
    { t: '{X}的质检标准要改，旧货可能一次性贬值', tag: '监管', dir: -1, mag: 0.05 },
    { t: '跨墙航线的通行费要降，{X}的运输成本跟着降', tag: '物流', dir: -1, mag: 0.04 }
  ];

  /* 三位分析师：学派决定他们在什么行情下准 */
  var ANALYSTS = [
    { id: 'a1', name: '陆白', school: 'tech', fee: 6000, accBase: 0.54, note: '只认图，不看基本面。趋势行情里准得可怕，震荡里全是噪音。' },
    { id: 'a2', name: '程知远', school: 'fund', fee: 9000, accBase: 0.56, note: '看库存、到港、产能利用率。对事件冲击反应慢，但大方向很少错。' },
    { id: 'a3', name: '无名', school: 'inside', fee: 14000, accBase: 0.58, note: '卖的是消息不是模型。命中率高，但你不知道他哪天会被人找上门。' }
  ];

  var SCHOOLS = {
    tech: { name: '技术派', better: '趋势', tip: '当近 6 回合价格单调性高时 +0.10 命中' },
    fund: { name: '基本面派', better: '供需', tip: '当库存/产能出现极端值时 +0.10 命中' },
    inside: { name: '内部派', better: '事件', tip: '当本回合有落地事件时 +0.12 命中' }
  };

  var TOPICS = ['产能', '物流', '库存', '需求', '监管', '公司', '关系', '资金'];

  root.BakerData195 = { KINDS: KINDS, TPL: TPL, ANALYSTS: ANALYSTS, SCHOOLS: SCHOOLS, TOPICS: TOPICS };
})(typeof window !== 'undefined' ? window : this);
