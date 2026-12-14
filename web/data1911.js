/* BAKER TERMINAL · v19.11 · 多视图（把 18 个页签收成 5 个视角） */
(function (root) {
  'use strict';

  var VIEWS = [
    {
      id: 'open', name: '开市', hit: '先看消息，再看价格',
      tip: '情报流是「别人怎么说」，预测是「我认为会怎样」。判方向之前，先问自己：这条消息能不能被证伪。',
      tabs: ['news', 'fc', 'chan']
    },
    {
      id: 'biz', name: '经营', hit: '产能、库存、舆论',
      tip: '宏观定水位，世界线定阶段，舆论定情绪。扩产之前先算库存与现金流，别让产线把你拖死。',
      tabs: ['macro', 'world', 'media', 'ops', 'city']
    },
    {
      id: 'mkt', name: '市场', hit: '现货、K 线、盘口',
      tip: 'K 线看结构，交易所看流动性与价差。同一件事在现货与期货上的定价速度不一样，差价就是机会。',
      tabs: ['spot', 'kline', 'fx']
    },
    {
      id: 'info', name: '情报', hit: '买、卖、用人、记账',
      tip: '情报货架买的是概率，不是真相；卷宗是资产，能转手也能变成把柄。分析师决定你比市场早知道多久。',
      tabs: ['intel', 'mch', 'dirt', 'resale', 'lab', 'annals']
    },
    {
      id: 'arch', name: '档案', hit: '回看与复盘',
      tip: '档案库按标签检索过往的新闻、交易与预测。复盘比预测便宜。',
      tabs: ['ar']
    }
  ];

  var BY_TAB = {};
  VIEWS.forEach(function (v) {
    v.tabs.forEach(function (t) { BY_TAB[t] = v.id; });
  });

  var KEY = 'baker.view1911';
  var ALL_ON = { id: 'all', name: '全部', hit: '不分组', tip: '显示全部页签。适合已经熟悉布局之后自己扫。', tabs: null };

  function load() {
    try { return localStorage.getItem(KEY) || 'open'; } catch (e) { return 'open'; }
  }
  function save(id) {
    try { localStorage.setItem(KEY, id); } catch (e) { }
  }

  root.BakerViewData1911 = {
    VIEWS: VIEWS,
    ALL: ALL_ON,
    BY_TAB: BY_TAB,
    viewOf: function (tab) { return BY_TAB[tab] || null; },
    tabsOf: function (id) {
      if (id === 'all') return null;
      for (var i = 0; i < VIEWS.length; i++) if (VIEWS[i].id === id) return VIEWS[i].tabs;
      return null;
    },
    load: load,
    save: save
  };
})(typeof window !== 'undefined' ? window : this);
