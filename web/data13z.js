/* BAKER TERMINAL · v13.1 百科增补 C：出处补链
 * 只追加 links，不改正文。TIMO = Timo's Arknights Story Reader（剧情原文阅读站）
 * END  = 灰机 wiki · 明日方舟：终末地资料库
 */
(function (root) {
  var PRTS = 'https://prts.wiki/w/';
  var MOE = 'https://zh.moegirl.org.cn/zh-hans/';
  var END = 'https://endfield.huijiwiki.com/wiki/';
  var TIMO = 'https://arknights.timo.beer/';

  var LINKS = {
    /* 剧情原文站：给世界观与组织条目一个「可读原文」的出口 */
    'w-terra': [['Timo 剧情站 · 原文', TIMO]],
    'w-catastrophe': [['Timo 剧情站 · 原文', TIMO], ['萌娘百科 · 天灾', MOE + '天灾']],
    'w-infected': [['Timo 剧情站 · 原文', TIMO], ['萌娘百科 · 矿石病', MOE + '矿石病']],
    'w-arts': [['Timo 剧情站 · 原文', TIMO]],
    'w-city': [['Timo 剧情站 · 原文', TIMO]],
    'w-lungmen': [['Timo 剧情站 · 原文', TIMO], ['萌娘百科 · 龙门', MOE + '龙门']],
    'w-ursus-emp': [['萌娘百科 · 乌萨斯', MOE + '乌萨斯']],
    'w-kazimierz-n': [['萌娘百科 · 卡西米尔', MOE + '卡西米尔']],
    'w-columbia': [['萌娘百科 · 哥伦比亚', MOE + '哥伦比亚_(明日方舟)']],
    'w-knight-game': [['萌娘百科 · 骑士竞技', MOE + '骑士竞技']],
    'w-terra-history': [['萌娘百科 · 大静谧', MOE + '大静谧']],

    'o-rhodes': [['Timo 剧情站 · 原文', TIMO]],
    'o-longmen': [['Timo 剧情站 · 原文', TIMO]],
    'o-rhine': [['Timo 剧情站 · 原文', TIMO]],
    'o-penguin': [['Timo 剧情站 · 原文', TIMO]],
    'o-ursus': [['Timo 剧情站 · 原文', TIMO]],
    'o-kazimierz': [['Timo 剧情站 · 原文', TIMO]],
    'o-babel': [['Timo 剧情站 · 原文', TIMO]],
    'o-rhine-board': [['Timo 剧情站 · 原文', TIMO]],

    /* 商品：补 PRTS 物品页 */
    'g-gld': [['PRTS · 赤金', PRTS + '赤金']],
    'g-org': [['PRTS · 固源岩', PRTS + '固源岩']],
    'g-tur': [['PRTS · 扭转醇', PRTS + '扭转醇']],

    /* 终末地资料库：给塔卫二侧词条补站内页 */
    'w-talos': [['灰机 wiki · 塔卫二', END + '塔卫二']],
    'w-originium': [['PRTS · 源石', PRTS + '源石']],
    'w-proto': [['灰机 wiki · 协议源石', END + '协议源石']],
    'w-aether': [['灰机 wiki · 超域', END + '超域']],
    'w-blight': [['灰机 wiki · 侵蚀', END + '侵蚀']],
    'w-ankhor': [['灰机 wiki · 锚点', END + '锚点']],
    'w-angel': [['灰机 wiki · 天使', END + '天使']],
    'w-landbreaker': [['灰机 wiki · 裂地者', END + '裂地者']],
    'w-aic': [['灰机 wiki · 集成工业系统', END + '集成工业系统']],
    'w-dijiang': [['灰机 wiki · 帝江号', END + '帝江号']],
    'w-admin': [['灰机 wiki · 管理员', END + '管理员']],
    'o-endfield': [['灰机 wiki · 终末地工业', END + '终末地工业']]
  };

  root.BAKER_CODEX_Z = { LINKS: LINKS };
})(typeof window !== 'undefined' ? window : this);
