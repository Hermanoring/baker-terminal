/* Baker Terminal · 剧情模式 2.0 · 美术槽位数据
 * 只描述「哪一场该配哪张画」：不引入任何图片，纯 CSS 占位按此上色。
 * art 名是给外部美术（MiniMax）归档用的稳定编号，改名会破坏既有出图。
 * 兜底：未映射的场景走 fallback（幕上色 + 场景标题），balance 同事新增场景不需要改本文件。
 * 15 张 CG 的 Web 文件见 files（1600x900 WebP q80，落在 web/assets/story2/cg/）：
 * 路径相对 web/index.html；本文件只被剧情模式加载，自由/无限模式不引用。
 */
(function (root) {
  'use strict';

  var ART = {
    version: 1,

    /* 15 张 CG：art 名 → Web 资源相对路径（由 tools/cg-web.py 生成，映射见 cg/manifest.json）
     * 加载失败时应退回 slots 的 CSS 占位，不要让画面留白。 */
    files: {
      'act1-open': 'assets/story2/cg/act1-open.webp',
      'act1-turn': 'assets/story2/cg/act1-turn.webp',
      'act1-close': 'assets/story2/cg/act1-close.webp',
      'act2-open': 'assets/story2/cg/act2-open.webp',
      'act2-turn': 'assets/story2/cg/act2-turn.webp',
      'act2-close': 'assets/story2/cg/act2-close.webp',
      'act3-open': 'assets/story2/cg/act3-open.webp',
      'act3-turn': 'assets/story2/cg/act3-turn.webp',
      'act3-close': 'assets/story2/cg/act3-close.webp',
      'act4-open': 'assets/story2/cg/act4-open.webp',
      'act4-turn': 'assets/story2/cg/act4-turn.webp',
      'act4-close': 'assets/story2/cg/act4-close.webp',
      'act5-open': 'assets/story2/cg/act5-open.webp',
      'act5-turn': 'assets/story2/cg/act5-turn.webp',
      'act5-close': 'assets/story2/cg/act5-close.webp'
    },

    /* 五幕：名称取 data-story2.js 的 ACTS；palette 只是占位底色的两端 */
    acts: {
      1: { name: '五万龙门币', palette: ['#12140d', '#3a3a18'], motif: 'crane', motion: 'drift' },
      2: { name: '城门口的货', palette: ['#1a1208', '#4a3316'], motif: 'rail', motion: 'drift' },
      3: { name: '大静谧', palette: ['#0a0e10', '#1c2a30'], motif: 'static', motion: 'scan' },
      4: { name: '双城账本', palette: ['#0d1016', '#2a3446'], motif: 'twin', motion: 'drift' },
      5: { name: '无声的庄家', palette: ['#0b0b0a', '#2b2618'], motif: 'vault', motion: 'flicker' }
    },

    /* 53 个现有场景 → 15 张 CG（每幕 开场 / 转折 / 收束）
     * 47 个首版场景 + v19.14 补录的 6 个（a2-11/12、a3-13/14、a4-11/12） */
    slots: {
      /* ── 第一幕 · 五万龙门币 ── 画名 act1-open / act1-turn / act1-close */
      'a1-01': { art: 'act1-open', subject: '旧皮箱与本票压在柜台玻璃下，铜印在旁', shot: '中景', motion: '光柱里的尘埃缓慢移动' },
      'a1-02': { art: 'act1-open', subject: '点阵报价屏上被一口吃空的盘口', shot: '特写', motion: '报价数字逐行刷新' },
      'a1-03': { art: 'act1-open', subject: '会长陆行舟站在柜台前看那枚磨花的铜印', shot: '中景', motion: '手写条子被气流掀起一角' },
      'a1-06': { art: 'act1-open', subject: '牌照行两张摊开的纸与钢印', shot: '中景', motion: '窗外吊臂缓慢转动' },
      'a1-04': { art: 'act1-turn', subject: '红笔圈过的到期表压着三手多单', shot: '特写', motion: '台灯下的纸页轻颤' },
      'a1-05': { art: 'act1-turn', subject: '鞋底抽出的四十七个名字', shot: '特写', motion: '纸面折痕与手写笔压忽明忽暗' },
      'a1-07': { art: 'act1-turn', subject: '没挂牌的铺子与路过的巡警背影', shot: '远景', motion: '卷帘门在半开处卡住' },
      'a1-08': { art: 'act1-turn', subject: '封路的尘暴吞掉半条街', shot: '远景', motion: '沙尘横向掠过' },
      'a1-09': { art: 'act1-close', subject: '第一份盖了骑缝章的合同', shot: '特写', motion: '印章落下的一瞬' },
      'a1-10': { art: 'act1-close', subject: '第一张回执与柜台上的旧算盘', shot: '特写', motion: '纸角被风翻动' },

      /* ── 第二幕 · 城门口的货 ── */
      'a2-01': { art: 'act2-open', subject: '城门闸口、货列与验货灯', shot: '远景', motion: '雾灯明灭，货列缓行' },
      'a2-02': { art: 'act2-open', subject: '长协第九条的补充条款', shot: '特写', motion: '放大镜扫过小字' },
      'a2-03': { art: 'act2-open', subject: '车皮上的货与一张远期票', shot: '中景', motion: '车皮阴影里蒸汽上升' },
      'a2-04': { art: 'act2-turn', subject: '空掉的月台与改道的货', shot: '远景', motion: '空车皮被风推着走' },
      'a2-05': { art: 'act2-turn', subject: '压满货的卡车与称重台', shot: '中景', motion: '轮胎下的水汽' },
      'a2-06': { art: 'act2-turn', subject: '手写催款单与三笔并列的账', shot: '特写', motion: '笔迹边缘的墨还没干' },
      'a2-07': { art: 'act2-close', subject: '追保电话与结算单', shot: '特写', motion: '屏幕上的数字跳一次' },
      'a2-08': { art: 'act2-close', subject: '磨破的鞋底与名单折痕', shot: '特写', motion: '路灯从雨里漏下来' },
      'a2-09': { art: 'act2-close', subject: '两块报价牌，同一批货', shot: '中景', motion: '两块牌上的数字各跳一格' },
      'a2-11': { art: 'act2-turn', subject: '三张叠着的运单，纸背透出刮改的痕', shot: '特写', motion: '灯下纸背的压痕忽深忽浅' },
      'a2-12': { art: 'act2-close', subject: '巷口半车无烟煤与没松开的围裙', shot: '中景', motion: '煤灰在逆光里浮起' },

      /* ── 第三幕 · 大静谧 ── */
      'a3-01': { art: 'act3-open', subject: '同一句话的两份剪报', shot: '特写', motion: '扫描线扫过纸面' },
      'a3-02': { art: 'act3-open', subject: '柜台前堆起的撤单与承兑', shot: '中景', motion: '纸片从上方飘落' },
      'a3-03': { art: 'act3-open', subject: '医药股报价与交易所大屏', shot: '远景', motion: '点阵屏整块刷新' },
      'a3-04': { art: 'act3-turn', subject: '隔壁空铺与换了一半的锁芯', shot: '中景', motion: '尘埃在空屋里打转' },
      'a3-05': { art: 'act3-turn', subject: '名单第三行被指甲压出的印子', shot: '特写', motion: '纸面反光缓慢移动' },
      'a3-06': { art: 'act3-turn', subject: '悬在梁上的喇叭与人群背影', shot: '远景', motion: '灯影随声波晃动' },
      'a3-07': { art: 'act3-turn', subject: '封在信封里的照片与录音带', shot: '特写', motion: '信封边缘的胶未干' },
      'a3-08': { art: 'act3-close', subject: '两列反向的挂单与仓位表', shot: '中景', motion: '两列数字同时滚动' },
      'a3-09': { art: 'act3-close', subject: '雨里的信号塔与唯一亮着的窗', shot: '远景', motion: '塔顶红灯缓慢闪烁' },
      'a3-10': { art: 'act3-close', subject: '空了的持仓页与一杯凉茶', shot: '中景', motion: '茶面轻微晃动' },
      'a3-13': { art: 'act3-turn', subject: '换班的四十步空档与扫向同一侧的灯', shot: '远景', motion: '探照灯贴着仓库外墙扫过' },
      'a3-14': { art: 'act3-turn', subject: '报社门口檐角漏下的雨与关着的门', shot: '中景', motion: '雨从檐角滴在鞋面上' },

      /* ── 第四幕 · 双城账本 ── */
      'a4-01': { art: 'act4-open', subject: '穿协议区工装的外来者', shot: '中景', motion: '窗外的两座塔影重叠' },
      'a4-02': { art: 'act4-open', subject: '并排放的两本账，数字对不上', shot: '特写', motion: '账页被风翻到同一页' },
      'a4-03': { art: 'act4-open', subject: '旧账复印件与新到的催告', shot: '特写', motion: '复印件边缘的折痕' },
      'a4-04': { art: 'act4-turn', subject: '无落款请柬与雨夜的灯', shot: '中景', motion: '雨丝斜切过窗' },
      'a4-05': { art: 'act4-turn', subject: '跨城税单与两张汇率牌', shot: '特写', motion: '汇率数字翻动' },
      'a4-06': { art: 'act4-turn', subject: '签字笔、合同与三扇关着的门', shot: '中景', motion: '门缝里的灯一明一暗' },
      'a4-07': { art: 'act4-close', subject: '三方报价压在同一块屏上', shot: '中景', motion: '三列价同时跳动' },
      'a4-08': { art: 'act4-close', subject: '新分部的空柜台与招牌', shot: '远景', motion: '招牌灯管闪两下才亮' },
      'a4-09': { art: 'act4-close', subject: '风控两人与摊开的对账单', shot: '中景', motion: '百叶窗把光切成条' },
      'a4-11': { art: 'act4-turn', subject: '例会长桌上摊开的账本与放下的茶碗', shot: '中景', motion: '茶面晃了一下' },
      'a4-12': { art: 'act4-close', subject: '档案室七册底稿与一张取件单', shot: '特写', motion: '复印机的光一行行扫过' },

      /* ── 第五幕 · 无声的庄家 ── */
      'a5-01': { art: 'act5-open', subject: '盘口上压着的一笔大额挂单', shot: '特写', motion: '挂单数量缓慢跳动' },
      'a5-02': { art: 'act5-open', subject: '两拨人隔着一张长桌', shot: '远景', motion: '吊灯轻微摇晃' },
      'a5-03': { art: 'act5-open', subject: '封好的情报袋与半截车票', shot: '特写', motion: '封蜡的反光' },
      'a5-04': { art: 'act5-turn', subject: '举手的同行与投票箱', shot: '中景', motion: '纸票落进箱底' },
      'a5-05': { art: 'act5-turn', subject: '门外雨幕与柜台内的灯', shot: '中景', motion: '雨顺着门缝流进来' },
      'a5-06': { art: 'act5-turn', subject: '最后一张追保单与空账页', shot: '特写', motion: '纸页边角抖动' },
      'a5-07': { art: 'act5-close', subject: '第三页名单与被划掉的名字', shot: '特写', motion: '指尖划过名字' },
      'a5-08': { art: 'act5-close', subject: '交割库门与原封未动的货', shot: '远景', motion: '库门缓缓升起' },
      'a5-09': { art: 'act5-close', subject: '收网那天的收盘价与空椅子', shot: '远景', motion: '收盘钟影晃动' }
    },

    /* 未映射场景：用幕上色 + 场景标题，不报错、不留白 */
    fallback: { art: 'generic', palette: ['#0e0f0a', '#33351f'], motif: 'grid', motion: 'drift' }
  };

  root.BakerStory2Art = ART;
})(typeof window !== 'undefined' ? window : this);
