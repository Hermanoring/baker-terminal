/* Baker Terminal v18.5 — 剧情模式数据
 * 独立性：只被 ?story=1 加载；与自由/无限模式共用引擎底层，但走独立存档与叙事驱动。
 * 一致性原则：文本里的金额/价格/数量全部用占位符 {cash} {eq} {spot:CODE} {prev:CODE} {qty:CODE} {goldqty}，
 * 运行时从真实引擎状态取值，禁止写死与数据不符的数字。
 */
(function (root) {
  'use strict';

  var SCENES = [
    /* ── 第一章 · 五万龙门币 ── */
    {
      id: 's1', ch: 1, when: { turn: 1 },
      title: '账上的五万',
      text: [
        '龙门，外环。你从信使手里接过一只旧皮箱，里头是转让契约和一张龙门银行的本票。',
        '账上只有 {cash}。按今天的行情，这只够买 {goldqty} 箱赤金——连一条产线的押金都不够。',
        '但你有一间临街的铺面，和一份没人愿意接的贸易牌照申请。'
      ],
      choices: [
        { t: '把铺面押了，先办贸易牌照（-¥8,000）', fx: { cash: -8000, flag: 'lic', reply: '牌照行的人说，三天后取证。' } },
        { t: '先不花这笔钱，去看一天行情', fx: { flag: 'watch', reply: '你在交易所的长椅上坐了一整天。' } }
      ]
    },
    {
      id: 's2', ch: 1, when: { turn: 2 },
      title: '源石锭被扫了',
      text: [
        '开盘不到半小时，源石锭的买盘把卖一吃到没影：{prev:TPE.ING} 的货，转眼报在 {spot:TPE.ING}。',
        '消息说是协议区一家精炼厂停了线。赤金跟着走强，龙门银行的股价也在动。',
        '柜台后的交易员看了你一眼：「新手？这种时候最容易被抬轿子。」'
      ],
      shock: [
        { code: 'TPE.ING', dir: 1, mag: 0.16, note: '源石锭现货被大单扫货' },
        { code: 'TSE.GLD', dir: 1, mag: 0.07, note: '避险资金流入赤金' },
        { stk: 'LONGMEN', dir: 1, mag: 0.12, note: '龙门银行结算量放大' }
      ],
      choices: [
        { t: '跟一手，买 3 手源石锭期货', fx: { flag: 'follow', reply: '你在 {spot:TPE.ING} 附近挂了三手多单。' } },
        { t: '不动，把今天的报价抄进本子', fx: { flag: 'calm', reply: '你把每一个价位都记了下来。' } }
      ]
    },
    {
      id: 's3', ch: 1, when: { turn: 4, flag: 'lic' },
      title: '第一张牌照',
      text: [
        '牌照下来了。你把它压在柜台玻璃下面，账上还剩 {cash}。',
        '隔壁铺子的老板探头进来：「有牌照就好办。城东的源石锭，你有多少收多少，我都要。」',
        '这是他给你的第一份口头长协——没有合同，只有一句话。'
      ],
      choices: [
        { t: '接下这句话，去城东收货', fx: { flag: 'east', reply: '你雇了一辆板车。' } },
        { t: '婉拒，先做成一笔自己的单子', fx: { flag: 'solo', reply: '老板耸耸肩，没再说什么。' } }
      ]
    },
    /* ── 第二章 · 城门口的货 ── */
    {
      id: 's4', ch: 2, when: { turn: 6 },
      title: '尘暴封路',
      text: [
        '凌晨，外环的尘暴把铁路埋了半截。固源岩的到货全部延误，铸铁和聚合物跟着紧。',
        '固源岩报 {spot:TSE.ORG}，昨夜还是 {prev:TSE.ORG}。企鹅物流的车队堵在城门口，股价应声下挫。',
        '你的仓库里没有货——这或许是好事，也或许不是。'
      ],
      shock: [
        { code: 'TSE.ORG', dir: -1, mag: 0.20, note: '尘暴封锁铁路，固源岩到货中断' },
        { code: 'TPE.IRN', dir: 1, mag: 0.10, note: '替代材料需求上升' },
        { stk: 'PENG', dir: -1, mag: 0.16, note: '企鹅物流运力受阻' }
      ],
      choices: [
        { t: '趁乱吃进固源岩', fx: { flag: 'buyorg', reply: '你在 {spot:TSE.ORG} 附近收了货。' } },
        { t: '等路通，先不动', fx: { flag: 'waitroad', reply: '你决定等尘埃落定。' } }
      ]
    },
    {
      id: 's5', ch: 2, when: { turn: 9, flag: 'lic' },
      title: '第一份真合同',
      text: [
        '龙门商业联合会递来一份短约：30 天内交 40 箱赤金，单价按签约日 {spot:TSE.GLD} 的九二折。',
        '违约金是货值的 12%。你账上 {cash}，吃下这份合同，就没有退路了。',
        '签，还是不签？'
      ],
      choices: [
        { t: '签（押上全部周转）', fx: { cash: -12000, flag: 'contract1', reply: '定金付出去了。从今天起，你欠市场四十箱赤金。' } },
        { t: '不签，继续做小单', fx: { flag: 'small', reply: '你把合同推了回去。' } }
      ]
    },
    {
      id: 's6', ch: 2, when: { turn: 12 },
      title: '黑市盘口',
      text: [
        '夜里有人敲铺子的后门，兜售一份「下周的排产表」：源石锭、折光棱晶各两条线要停。',
        '开价六千。消息可能是真的，也可能是钓你入局的饵。',
        '你账上 {cash}。'
      ],
      choices: [
        { t: '买下这份情报（-¥6,000）', fx: { cash: -6000, flag: 'intel', reply: '来人收了钱，从门缝里塞进一张折起来的纸。' } },
        { t: '不买，记下他的脸', fx: { flag: 'refuse_intel', reply: '你把那张脸记在了本子背面。' } }
      ]
    },
    /* ── 第三章 · 大静谧 ── */
    {
      id: 's7', ch: 3, when: { turn: 15 },
      title: '大静谧的传闻',
      text: [
        '傍晚，消息像潮水一样涌进来：北境出现了「大静谧」的迹象，官方没有否认。',
        '扭转醇被恐慌性扫货，报 {spot:TSE.TUR}（昨夜 {prev:TSE.TUR}）；赤金被抛售，罗德岛的股票却在涨。',
        '所有人都在猜同一件事：这次是真的，还是又一次狼来了？'
      ],
      shock: [
        { code: 'TSE.TUR', dir: 1, mag: 0.26, note: '大静谧传闻引发药品抢购' },
        { code: 'TSE.GLD', dir: -1, mag: 0.12, note: '避险资产被抛售换取现金' },
        { stk: 'RHODES', dir: 1, mag: 0.18, note: '罗德岛应急订单激增' }
      ],
      choices: [
        { t: '押注药品，买扭转醇', fx: { flag: 'long_med', reply: '你在 {spot:TSE.TUR} 附近建了多单。' } },
        { t: '押注恐慌退潮，空赤金', fx: { flag: 'short_gold', reply: '你挂出了赤金的空单。' } }
      ]
    },
    {
      id: 's8', ch: 3, when: { turn: 18, flag: 'intel' },
      title: '排产表是真的',
      text: [
        '折光棱晶的产线真的停了。那份六千块买来的纸，替你省下了至少两千的损失。',
        '现在你账上是 {eq}。有人开始叫你「那个从五万起步的人」。',
        '但你知道，这只是龙门的第一年。'
      ],
      choices: [
        { t: '继续', fx: { reply: '你把新的排产表收进抽屉。' } }
      ]
    },
    {
      id: 's9', ch: 3, when: { turn: 22 },
      title: '第一章 · 幕间',
      text: [
        '龙门的第一章到此为止。你的总资产是 {eq}，起点是 {start}。',
        '后面的故事，会在别的城市、别的账本里继续。',
        '（剧情模式独立存档；自由模式与无限模式的进度不受影响。）'
      ],
      choices: [
        { t: '合上账本', fx: { flag: 'ch1_end', reply: '第一章完。' } }
      ]
    }
  ];

  var STORY = {
    id: 'ch1', title: '龙门残卷', sub: '第一章 · 五万龙门币',
    start: { cash: 50000, flags: {} },
    scenes: SCENES,
    /* 场景里的 shock 也能被其他系统调用 */
    shockOf: function (id) {
      for (var i = 0; i < SCENES.length; i++) if (SCENES[i].id === id) return SCENES[i].shock || [];
      return [];
    }
  };

  root.BAKER_STORY = STORY;
})(window);
