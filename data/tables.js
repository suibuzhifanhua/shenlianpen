// 深炼盆 · 静态数值总表（契约 §5）
// 策划改数只动这一个文件。双模式导出：浏览器 window.TABLES / node module.exports（G2）。
// 定价规则（v1.6 买价翻转）：可购物 buy = round(sell × 1.1)，买价高于卖价，
// 坊市买入→直接转卖恒定 ~9% 亏损，封死套利通道（旧方案 H 买低卖高残留 +11% 套利，已废除）；
// sell=0（不可售，多为草药/残丹/掉落装备）buy 保持独立设计值不受此约束。
(function (root, factory) {
  var T = factory();
  if (typeof window !== "undefined") { root.TABLES = T; }
  else { module.exports = T; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var MIN = 60e3, HOUR = 3600e3;

  return {
    SAVE_VERSION: 4, // v1.6：定价翻转（buy=round(sell×1.1)）；v1.7 批次F：+转世（flags.reborn/codex 惰性槽，MIGRATORS[3] 空迁移）；v1.17：+闭关/道场（flags.retreat/heritage 惰性槽，零 migrator）

    consts: {
      offlineCapMs: 12 * HOUR,          // 离线补算上限 12h（策划案 §8）
      // 离线 80% 效率（v1.19 T2）：离线结算按「相同时长在线奖励的 80%」发放（core.offlineDeduction 回扣 20%）。
      // minMs=10min 阈值：短于 10min 的离线（短暂切后台）不折算，避免碎扣；rate=0.8=在线效率的 80%。
      offlineEff: { minMs: 600000, rate: 0.8 },
      // 炼丹连败保底（v1.20，idle 规格 CR-02/INV-05）：连炸 threshold 炉 → 下一炉必成，成功即清零。
      // G.__sim 门控：sim 不累计不触发（零漂移，基线保持纯随机）；flags.alchPity={n} 惰性槽（SAVE_VERSION 恒 4，零 migrator）。
      alchPity: { threshold: 5 },
      tribClicks: 9,                     // 每波天劫 9 次点击窗口
      alchemy: { lvPer: 0.03, furnacePer: 0.05, cap: 0.95 }, // 炼丹成功率：丹师 +3%/级、炉 +5%/阶、cap 95%（v1.53 H1-N1：自 alchemy.js 硬编码入表，值不变）
      rootFive: { cultMult: 0.5, basinBonus: 1.25 }, // 五行灵根：修为×0.5 / 深炼产出+25%
      spiritUnit: { l: 1, m: 100, h: 10000, p: 1000000 }, // 灵石档位换算（存下品整数）
      shopUnlock: { realm: "qi", layer: 6 },          // 丹铺解锁：炼气 6
      // 开局赠送（v1.10 开局体验修）：残丹 3 枚=深炼 1（引导①首循环 1min「哇时刻」）+ 开炉 2（聚气丹 1 批）；
      // rationale：残丹唯一获取渠道=坊市购买（buy 10），开局若不放行坊市+不送料则核心循环结构性卡死（2026-11-27 用户实测报障）
      starter: { waste_juqi: 3 },
      // 暴露值（v1.7，策划案 §3.4 P1）：盆结算按输入品阶累加（f0/l1/m3/h6/p10），衰减 2/h；
      //   满 100 触发宗门盘查：A 罚金=当前灵石×10%（auto 默认选 A）/ B 藏盆停摆 2h（槽位 t0 后推）
      //   / C 销毁货（v1.23 玩家专属，盘查第三选）。
      // v1.23 秘密经营张力（策划案 §1 双钩子）：
      //   wash=主动洗白：花灵石降 reduce 暴露（costPerRealm 按玩家境界 8 档，手动模式 G.__sim 门控，sim 永不触发）
      //   destroy=盘查第三选：销毁 count 件最高卖价货撇清（同样 G.__sim 门控）
      //   零漂移铁律：auto/sim 盘查处置恒走 "fine"（auto.js 口径不变）→ sim 基线逐格不动。
      expose: { perTier: [0, 1, 3, 6, 10], decayPerHour: 2, max: 100, fineRate: 0.10, hideMs: 2 * HOUR,
        // v1.23 数值复核（40 天 sim 实测锚定）：洗白价按「每满条 2 次洗白(2W) ≈ 1 次罚金(F=10%当时灵石) 在中位财富处持平」校准，
        // 使中后期两策略各有胜负（实测 2W/F：罚金胜4/洗白胜3/持平3），最优动作取决于玩家实时财务状态 → 真张力；
        // 旧值（2000…3000万）中后期 2W/F<1 恒洗白无脑赢（6/10 周期），风险轴退化为免费计时器，已重校。
        wash: { costPerRealm: [1000, 6000, 40000, 200000, 750000, 1200000, 10000000, 45000000], reduce: 50 },
        destroy: { count: 2 } },
      // v1.24 五行分身（第二条挂机线，策划案 P1）：木火水金土 5 只分身各 0-6 级，
      //   lv≥1 每 intervalMs 被动产 lv 份本系下品草料（确定性无随机；分身不炼化→不加暴露值）。
      //   升阶=灵石 costBase×costMult^n + 本系草料 herbPerLv×(n+1)（自产自喂养成环：产料→喂阶→产更快）。
      //   定位=早中期补料线：草料买价 5-8/份，满配 5 分身 lv6 ≈ 180 份/日（坊市买价折算 ~1000-1400 下品/日），
      //   筑基期（日均财富数千）有意义、后期占比可忽略 → 经济风险天然封顶（且不进 sim，零漂移）。
      //   产出物=既有 f_herb_*（丹方/悬赏/灵田共用料，零新物品键）；火/金/土草料灵田不种→分身补独有缺口。
      // sim 零漂移：settle/upgrade 仅 UI 调用（sim 不跑 boot tick）+ 首行 G.__sim 门控
      //   → flags.wuxing 惰性槽 sim 永不建 → 基线逐格不变（SAVE_VERSION 恒 4 零 migrator；rebirth 整 flags 重置=新世清零，非跨世系统）。
      wuxing: {
        intervalMs: 2 * HOUR,
        maxLv: 6,
        costBase: 5000,
        // O4 数值修正（optimization-analysis-v1.md P1-5，2026-12-02）：costMult 4→2.2 修成本倒挂——
        //   旧 4^n：lv1→2 即 2 万（筑基买不起），lv6 单系累计 6.8M、满配 5 系 34M，仅无用区间可购；
        //   新 2.2^n：lv1→2=1.1 万，lv6 单系累计约 46.3 万、满配 5 系约 232 万，早中期可介入。
        costMult: 2.2,
        herbPerLv: 3,
        elements: [
          { el: "mu",   cn: "木", name: "木分身", item: "f_herb_mu" },
          { el: "huo",  cn: "火", name: "火分身", item: "f_herb_huo" },
          { el: "shui", cn: "水", name: "水分身", item: "f_herb_shui" },
          { el: "jin",  cn: "金", name: "金分身", item: "f_herb_jin" },
          { el: "tu",   cn: "土", name: "土分身", item: "f_herb_tu" }
        ]
      },
      // 深炼相性（v1.7）：同槽同物叠放每 2 件产出 +1（qty≥2 +1，≥4 封顶 +2）；
      //   先加相性再乘五行灵根系数（相性属产出基数）
      affinity: { step: 2, maxBonus: 2 },
      // 转世永久加成（v1.7 批次F）：n=转世次数；修为×(1+0.1n) / 盆速×(1+0.05n) / 炼丹成功率+0.02n
      // E2 轮回印（v1.43）：sealRewards=跨世累计解锁表（永久被动，按累计 seals 查最高档生效）：
      //   startMoney=rebirth 开局灵石 50×mult / dufaIncense=斗法 full/quick/tower 起手香火 +v（pvp 不加=公平）
      //   / title=codex 条件式称号。难度 d=转世发印 d 枚（seals 跨世累计不消耗）， tribDiff=天劫乘区参数
      //   （波数 +wavePer×d / 每波窗口 ÷(1+pressPer×d)；d=0 全走原路径零漂移）。
      reborn: {
        cultMultPer: 0.1, basinSpeedPer: 0.05, alchemyRatePer: 0.02,
        tribDiff: { wavePer: 1, pressPer: 0.4 }, // B1 平衡校准（2026-12-03）：0.5→0.4，d3 窗口 4s→4.55s（9 击≈2 击/s 手动可行），d1 7.14s/d2 5.56s
        sealRewards: [
          { seals: 1, kind: "startMoney", mult: 2, label: "二世启程·开局灵石 ×2" },
          { seals: 2, kind: "dufaIncense", v: 1, label: "斗法开局香火 +1" },
          { seals: 3, kind: "title", title: "轮回行者" },
          { seals: 5, kind: "startMoney", mult: 5, label: "轮回老手·开局灵石 ×5" },
          { seals: 8, kind: "dufaIncense", v: 2, label: "斗法开局香火 +2" },
          { seals: 12, kind: "title", title: "轮回宗师" }
        ]
      },
      // 道心天赋（v1.8 批次G）：每次转世 +1 道心点（perReborn），天赋各耗 1 点，3 系×2。
      // effects=效果单一事实源：reborn.js 的 cultiv/basin/alchemy 乘法器读此处；
      //   market 卖出（jin）/sect 贡献（yuan）按阵法同构直读 save+本表（避模块序依赖）。
      // 跨转世保留（rebirth 不清 talents）；n=0（未转世）时可用点恒 0 → sim 零漂移。
      talent: {
        perReborn: 1,
        effects: { shen: 1.05, dan: 0.02, jin: 1.05, yuan: 1.1, hai: 1.05, chu: { money: 50, l_juqi: 5 }, xuanjing: 1.08, qingxin: 0.03, juxi: 1.08 },
        list: [
          { key: "shen", branch: "cult", name: "凝神", desc: "修为速度 +5%" },
          { key: "dan", branch: "cult", name: "丹心", desc: "炼丹成功率 +2%" },
          { key: "jin", branch: "gain", name: "聚金", desc: "坊市卖出价 +5%" },
          { key: "yuan", branch: "gain", name: "广缘", desc: "挑水/清关贡献 +10%" },
          { key: "chu", branch: "dao", name: "初醒", desc: "每世开局 +50 灵石 + 下品聚气丹×5" },
          { key: "hai", branch: "dao", name: "沧海", desc: "深炼盆速度 +5%" },
          { key: "xuanjing", branch: "cult", name: "玄境", desc: "修为速度 +8%（凝神进阶）" },
          { key: "qingxin", branch: "cult", name: "清心", desc: "炼丹成功率 +3%（丹心进阶）" },
          { key: "juxi", branch: "dao", name: "聚息", desc: "深炼盆速度 +8%（沧海进阶）" }
        ]
      },
      // 玩法阶梯解锁（v1.9 批次M，UI 层门槛——系统层不锁，sim/老档行为零漂移）：
      // 每个门槛的 rationale = 「前置循环至少完整跑过一次」：
      //   market qi2 = 首次免费突破后（会练功）→ 盆里有货可卖；
      //   alchemy qi4 = 三次突破+数次交易后（懂卖价）→ 开炉划算；
      //   combat qi6 = 外门身份同档（中期里程碑）→ 战力 10×层 已能过 ch1；
      //   sect qi8 = 战斗已开（清关贡献两源之一）→ 贡献体系有意义；
      //   field 筑基1 = 沿用系统内既有门槛（不变）；
      //   flow 筑基3 = 盆/市/炉三系统已产生流水，页面有内容可看；
      //   codex 金丹 = 收集向玩法放后期（前期条目少）。
      unlock: {
        basin:     { realm: "qi",      layer: 1, name: "深炼", tip: "残丹入盆炼化，1 分钟出成品，去坊市卖成灵石" },
        cultivate: { realm: "qi",      layer: 1, name: "修炼", tip: "修为自动累积，满了点突破逐层升；大境界突破要渡天劫" },
        market:    { realm: "qi",      layer: 1, name: "坊市", tip: "残丹可 10 灵石/枚直接买；卖出物品换灵石，后期买突破丹" },
        alchemy:   { realm: "qi",      layer: 4, name: "炼丹", tip: "开炉把残丹炼成聚气丹，比直接卖料划算数倍" },
        combat:    { realm: "qi",      layer: 6, name: "战斗", tip: "破关得灵石与装备，升级傀儡涨战力" },
        equipment: { realm: "qi",      layer: 6, name: "装备", tip: "飞剑/道袍/护盾三槽，破头目掉落；换装调属性，刻禁制花修为+丹升层（卸下重刻归零）" },
        body:      { realm: "qi",      layer: 6, name: "炼体", tip: "炼体强自身，每级提升战斗总伤/减伤，圆满可超脱为玉身/仙身" },
        reborn:    { realm: "qi",      layer: 6, name: "轮回", tip: "通关飞升转世得永久加成，悟道心天赋，道场攒道韵升跨世遗泽" },
        beast:     { realm: "qi",      layer: 6, name: "灵兽", tip: "破 1-5/2-5/3-5 头目得灵兽蛋，收服随行永久小加成，喂残丹升级" },
        sect:      { realm: "qi",      layer: 8, name: "宗门", tip: "挑水日任务得贡献+灵米；贡献解锁丹铺与拍卖行" },
        field:     { realm: "zhuji",   layer: 1, name: "灵田", tip: "种草药成本约坊市 5 折，专为炼丹供料（不可出售）" },
        flow:      { realm: "zhuji",   layer: 3, name: "流水", tip: "回顾灵石收支流水，按类别看各类获取" },
        codex:     { realm: "jindan",  layer: 1, name: "图鉴", tip: "自动收录炼过的丹/境界/装备/作物，解锁称号" },
        wuxing:    { realm: "zhuji",   layer: 1, name: "分身", tip: "五行分身自动产本系草料供炼丹，升阶投喂本系草料（自产自喂）" }
      },
      // 托管子项分级开放（v1.9 批次L，系统级 canUse 门控 onSettle）：
      // rationale = 「先手动学会这个循环，再交给托管」+ 对应玩法解锁后再进 1~2 层：
      //   basin qi2（首循环跑通）/ market qi3（懂卖价）/ alchemy qi4（能手动开炉）/
      //   combat qi6（战斗已开）/ refine qi8（打过几关有装备可炼）/ water qi10（宗门已开两档）/
      //   sellSurplus qi12（首个完整日跑完再放经济自动决策）/ field 筑基3（灵田已开两日）
      autoUnlock: {
        basin:       { realm: "qi",    layer: 2,  name: "自动深炼" },
        market:      { realm: "qi",    layer: 3,  name: "自动坊市" },
        alchemy:     { realm: "qi",    layer: 4,  name: "自动炼丹" },
        combat:      { realm: "qi",    layer: 6,  name: "自动战斗" },
        refine:      { realm: "qi",    layer: 8,  name: "自动装备" },
        water:       { realm: "qi",    layer: 10, name: "自动挑水" },
        sellSurplus: { realm: "qi",    layer: 12, name: "超需求卖余量" },
        field:       { realm: "zhuji", layer: 3,  name: "自动灵田" },
        // v1.32 托管扩覆盖：10 新子项档位（先手动学会循环再交托管；新 autoX 全部 G.__sim 门控，档位不影响 sim 基线）
        daily:       { realm: "qi",    layer: 1,  name: "每日礼" },
        dufa:        { realm: "qi",    layer: 1,  name: "斗法" },
        fortune:     { realm: "qi",    layer: 6,  name: "签缘" },
        invasion:    { realm: "qi",    layer: 6,  name: "夜访防务" },
        body:        { realm: "qi",    layer: 8,  name: "炼体" },
        quest:       { realm: "qi",    layer: 10, name: "悬赏" },
        beast:       { realm: "qi",    layer: 10, name: "灵兽" },
        wuxing:      { realm: "zhuji", layer: 2,  name: "五行分身" },
        heritage:    { realm: "zhuji", layer: 3,  name: "道场" },
        retreat:     { realm: "jindan",layer: 2,  name: "闭关" },
        // v1.33 自动突破+渡天劫（操作简化）：筑基1 开放 = 炼气→筑基首突破保留手动（教学③），筑基起后续突破全自动渡天劫
        breakthrough: { realm: "zhuji", layer: 1, name: "自动突破" },
        // v1.35 新子项档位：傀儡随自动战斗（qi6，战力加速教学同步）、材料购买随自动装备（qi8，市场决策同步）
        puppet:       { realm: "qi", layer: 6, name: "傀儡自动" },
        buyMat:       { realm: "qi", layer: 8, name: "材料自动购买" }
      },
      // 仙界巡猎（v1.40 E5-A）：通关 7-5（flags.conquered）后可重刷终关——
      //   灵石按 moneyRate 折算（34 亿 ch7 一次性奖励对终局 sink 的经济断崖补口）、
      //   掉落按 moneyRate floor（x_armor 1×0.1=0 自然归零防装备复制）+ 额外炼化料 dropItem×dropQty。
      //   单点可调；默认玩法关闭（auto.hunt 默认 false），零漂移由开关默认档保证。
      hunt: { moneyRate: 0.1, dropItem: "x_juqi", dropQty: 2 },
      // 道祖试炼（v1.44 E6）：仙天+通关 7-5 后的每周 Boss——hp 周首惰性锚定=round(2×powerOf()×hpMult)
      //   （永远略超玩家当前战力 → 追着成长打：胜需战力周内成长/乘区补足 hpMult 差口），周内固定、周一刷新。
      //   首杀发灵石 money + 道纹 1 枚（flags.daowen 惰性键，rebirth 整清=每世重新收集）；
      //   道纹修为乘区 ×(1+daowenPct×min(n,daowenCap))（cultivate.ratePerSec 与 cultMult 乘区并列），
      //   cap 10 → 最高修为 +10%；败北无损不消耗可再战。
      //   atkRatio=atk/hp 同源比例：取中段头目带下沿（ch2~ch5 boss 0.04~0.092；终局 ch6/7 纸老虎
      //   0.0045/0.0006）→ 0.04 下 taken=max(0,atk×0.5−P×0.1×(1+甲)) 恒 0（0.048P<0.1P），强度载体纯 hp，
      //   符合终局「可败但打得动、败不罚」语义（战斗公式见 combat.js 头注）。
      daozu: { hpMult: 1.2, atkRatio: 0.04, money: 50000, daowenCap: 10, daowenPct: 0.01 },
      // 装备随机化（v1.35）：品质/副词条/掉落加成/炼化事件——承载「掉落概率+词条范围+稀有度+随机事件」四轴。      //   掉落掷骰在 combat.reward() 授予装备时调 Equip.onDrop(key,stageIdx)；
      //   零漂移铁律：全部掷骰走种子 rng（G.rngStream(seed+盐+盐序)，sim 与实机同关同掷同结果，G3 可复算）；
      //   品质只做「≥现状」buff（mult 全 ≥1.0、副词条全为正）→ 进度只快不慢，门禁只可能提前不可能超差；
      //   老档/未掷骰无 flags.equipQ[key] → 读取按 normal（mult 1.0 / 0 副词条）= 现行为，逐字节零漂移。
      //   salt 970000（掉落）/ 971000（炼化事件）与签缘930000/悬赏940000/观潮950000/斗法960000 错开。
      equipRand: {
        salt: 970000,
        refineSalt: 971000,
        // 重铸（v1.40 E5-B）：显式玩家动作重掷已穿件品质（与掉落掷骰正交，掉落只掷一次语义不变）。
        //   recastSalt 972000 与掉落 970000/炼化事件 971000 错开；计数盐=该件已重铸次数（照 refine 共鸣先例，
        //   同件第 n 次结果确定可复算）。maxPerItem=每件重铸上限；item+qtyByTier/moneyByTier=按装备档位扣费。
        recastSalt: 972000,
        recast: {
          maxPerItem: 3,
          item: "p_juqi",
          qtyByTier: { l: 1, m: 2, h: 4, p: 8 },
          moneyByTier: { l: 5000, m: 20000, h: 100000, p: 500000 }
        },
        // 品质三档：pct=掉落概率（累积阈值），mult=主词条倍率，affixes=副词条条数
        quality: [
          { id: "normal", cn: "普通", pct: 60, mult: 1.0, affixes: 0 },
          { id: "fine",   cn: "精良", pct: 30, mult: 1.5, affixes: 1 },
          { id: "rare",   cn: "稀有", pct: 10, mult: 2.0, affixes: 2 }
        ],
        // 掉落加成：头目掉装备时额外掉该装备炼化料（纯 buff，可预测）
        dropBonus: { pct: 30, qty: 1 },
        // 炼化事件「共鸣」：概率触发=本次炼化免费且 +1 额外层（种子 rng，纯 buff 只省料不翻车）
        refineEvent: { rate: 0.10 },
        // 副词条池（按槽位）：stat=atk/armor/shield/cult（cult=修为乘区）；min/max=数值区间 %（含端点，整数）
        affixPool: {
          weapon: [
            { stat: "atk",    cn: "攻击", min: 3, max: 8 },
            { stat: "cult",   cn: "修为", min: 2, max: 6 },
            { stat: "armor",  cn: "防御", min: 2, max: 5 }
          ],
          armor: [
            { stat: "armor",  cn: "防御", min: 3, max: 8 },
            { stat: "cult",   cn: "修为", min: 2, max: 6 },
            { stat: "shield", cn: "减伤", min: 2, max: 5 }
          ],
          shield: [
            { stat: "shield", cn: "减伤", min: 3, max: 8 },
            { stat: "cult",   cn: "修为", min: 2, max: 6 },
            { stat: "atk",    cn: "攻击", min: 2, max: 5 }
          ]
        }
      },
      // 新手引导（v1.9 批次M）：5 步浮条引导，状态机在 systems/tutorial.js（flags.tutorial 惰性槽）；
      // show=该步仅当某玩法已解锁才显示（null=常显）；done=完成条件（见 tutorial.js）；
      // hideMs=点「知道了」后暂隐时长（完成后不再显示）
      tutorial: {
        hideMs: 600000,
        steps: [
          { id: "basin", show: null,     text: "新手引导 ①：把残丹放入深炼盆（深炼页）——新角色自带 3 枚残丹，不够可去坊市 10 灵石/枚购买，1 分钟自动炼化" },
          { id: "sell",  show: "market", text: "新手引导 ②：到坊市把炼化产物卖成灵石" },
          { id: "break", show: null,     text: "新手引导 ③：修炼页进度条满了点「突破」，逐层升级" },
          { id: "zhuji", show: "alchemy", text: "新手引导 ④：炼出或买下 1 枚筑基丹进入筑基（坊市可直接买筑基丹）" },
          { id: "auto",  show: null,     text: "新手引导 ⑤：顶栏开启「托管」全自动推进；各玩法随境界阶梯解锁" }
        ]
      },
      // 心魔劫（v1.11 玩法A）：大境界突破前的决策时刻——UI 弹三选（倒计时 windowMs 超时默认持心），
      //   core breakthrough(option) 可选参数：
      //   resist（null/不传=默认，sim 无参路径与 v1.10 逐字节一致 → sim 零漂移）；
      //   break  以煞破魔：天劫总波数减 breakWavesCut；末波完成时掷 rngStream(seed+910000+salt)()
      //          < breakFailRate → 反噬：扣 breakFineRate×当前灵石、天劫回 0 波重试（突破丹不二次消耗，
      //          failed 标记使二次尝试恒安全）；
      //   swallow 献祭吞魔：付 swallowCostRate×当前灵石（floor），跳过天劫直接突破。
      //   salt=flags.hdCount（每次突破 +1；转世清 flags 重新计数，同洞天 count 重置语义）；
      //   盐 910000 与炼丹+7 / 洞天 900000 / 灵象 1000003 / 音频 777777 错开（G3 可复算）。
      heartdemon: {
        windowMs: 15000,
        breakWavesCut: 1,
        breakFailRate: 0.30,
        breakFineRate: 0.15,
        swallowCostRate: 0.20,
        markRate: 0.02,      // v1.12 心魔印：break 模式渡劫成功（含反噬后渡完）+1 印，每印修为 +2%（flags 转世清零=单世线；上限 6 印=+12%，结构性封顶于大境界数）
        lines: {
          zhuji: "筑基乃道之始。心魔低语：何必筑基？躺于尘世，不是也很好么。",
          jindan: "金丹初成于腹。心魔嗤笑：丹就是丹，成与不成，有何分别？",
          yuanying: "元婴既显。心魔诱之：天地大，何必困于一身？",
          huashen: "化神之际。心魔咆哮：化神不过名相，你我本是一体！",
          feisheng: "飞升劫至。心魔拦路：斩断这根线，才是彼岸。",
          xianzun: "仙尊坐忘。心魔是最后一缕影子：你之上，当真还有人？",
          xiantian: "仙天已至。心魔归于寂灭前的低语：所谓终点，不过是又一场开始。"
        }
      },
      // 每日礼（v1.11 玩法B）：墙钟每 24h 可领一次（G.now() 实时口径，非 sim 时钟；sim 玩家不领 → 结构零漂移）。
      // 奖励随当前大境界（perRealm 与 realm 表下标对齐）。
      // rationale：≈ 当日该境界核心循环 10-20 分钟活跃产出（qi 锚 D1 基线数小时收入；上境界按灵石档位 4×~5× 递增
      //   对齐 realm 表 power/shop 增长斜率）——每日登录钩子，不改变放置循环本身；残丹=核心循环燃料，始终有用。
      daily: {
        perRealm: [
          { money: 500, waste: 2 },       // 炼气
          { money: 2000, waste: 4 },      // 筑基
          { money: 8000, waste: 6 },      // 金丹
          { money: 30000, waste: 8 },     // 元婴
          { money: 120000, waste: 10 },   // 化神
          { money: 500000, waste: 12 },   // 飞升
          { money: 2000000, waste: 15 },  // 仙尊
          { money: 8000000, waste: 18 }   // 仙天（v1.19 新第 8 界）
        ]
      },
      // v1.12 心魔夜访（玩法B）：仅离线 el≥minOfflineMs 的回归结算触发（core.offlineSettle 门控），
      //   盐 920000+count 固定序 2 掷（掷1=命中 / 掷2=击退胜负，G3 可复算；口径同洞天 grotto）
      //   被叼走的离线灵石收入=held（不入钱袋，待 UI 二选一裁定）
      // 决策翻转点：镇魔 EV=H−5%M（确定）vs 击退 EV=0.55H（50%×1.1H）→ 总财富 M≈9×离线收入 H 处翻转
      //   （早期 H 相对 M 大→击退 EV 高，穷修士赌一把；大富后买确定）——同一机制不同财富给出不同最优解
      invasion: {
        minOfflineMs: 6 * 3600e3,   // 离线 6h+ 才可能触发（短时离开不打断回归流程）
        cooldownMs: 6 * 3600e3,     // 每次触发后 6h 冷却（不连环弹）
        chance: 0.15,               // 15%：稀有到是「事件」而非「税」
        salt: 920000,               // 与心魔反噬 910000/洞天 900000/灵象 1000003/音频 777777 错开
        calmCostRate: 0.05,         // 镇魔=付 floor(5%×当前灵石)（确定的价格随财富缩放）
        winRate: 0.50,              // 击退成功率
        winBonusRate: 0.10,         // 击退成功额外 +10% 悬置额
        windowMs: 90e3,             // UI 倒计时（超时默认镇魔=安全项，同心魔劫超时默认持心语义）
        lines: {
          visit: "你沉眠入定之际，心魔趁夜潜入。它只贪图你闭关挣的灵石。",
          subdue: "以灵石镇魔，全额追回悬置之数",
          fight: "挥剑击退：50% 成功（全额追回 + 10% 加成）/ 50% 失败（心魔卷走遁去）"
        }
      },
      // 灵兽（v1.13 玩法A）：破关确定掉落（各章头目首破各给 1，G.__sim 门控→sim 永不获取），
      //   已获全部同时生效（v1.38 数值修正）；lv=喂养等级（1-10），加成 = base + step×(lv-1)（lv1=5% … lv10=23%）。
      // 三个钩子单点叠加（无 onSettle，纯玩家动作+惰性槽）：
      //   cult=修为速率（cultivate.ratePerSec）/ basin=深炼速度（basin.cycleMs 除区）/
      //   dmg=战斗总伤（combat.fight 内，仿 formMult 不进 powerOf 口径）；无灵兽恒 1（结构零漂移）。
      // E3 灵兽参战化（v1.44）新增两路独立效果（均不在 mult() aura 体系，各系统单点读取）：
      //   chase=灵鹤参战追伤（combat.fight 第 1 回合追加 round(pct×P×(1+perLv×craneLv))，P=powerOf 入参；
      //     对所有战斗生效：关卡/巡猎/道祖）；dufaHpPerLv=梦貘斗法联动（dufa.hpMaxOf 心火上限 +3×lv；
      //     pvp 起手 _pvpStartLocal 固定 120 不走 hpMaxOf=公平不加）。
      //   第 4 只梦貘（kind="dufahp"）：掉落源=仙魔塔第 10 层 Boss 首杀（beast.onTowerBoss，got 判定防重发；
      //     直授模式与 onStageClear 一致——灵兽无蛋物品机制，蛋=toast 语义）；转世整 flags 重置=新世可再得。
      // flags.beast {got,active,lv} 惰性槽（SAVE_VERSION 恒 4 零 migrator；rebirth 整 flags 重置=新世无痕）。
      beast: {
        base: 0.05, step: 0.02, maxLv: 10,
        feed: { wastePerLv: 10, moneyPerLv: 500 }, // 喂到 n 级 = 残丹 10×n + 灵石 500×n（残丹=深炼闭环第三消耗口）
        chase: { pct: 0.05, perLv: 0.02 },         // E3：灵鹤追伤 = round(5%×P×(1+0.02×craneLv))（fight 第 1 回合）
        dufaHpPerLv: 3,                            // E3：梦貘斗法局心火上限 +3×lv（dufa.hpMaxOf 读取）
        list: [
          { id: "fox", name: "灵狐·焰尾", kind: "cult", boss: { ch: 1, n: 5 }, desc: "修为速度 +5%（1 级）" },
          { id: "turtle", name: "灵龟·玄甲", kind: "basin", boss: { ch: 2, n: 5 }, desc: "深炼盆速 +5%（1 级）" },
          { id: "crane", name: "灵鹤·凌云", kind: "dmg", boss: { ch: 3, n: 5 }, desc: "战斗总伤 +5%（1 级）" },
          { id: "mengmo", name: "梦貘·织梦", kind: "dufahp", boss: { tower: 10 }, desc: "斗法局心火上限 +3×lv（1 级）" }
        ]
      },
      // 冲脉（v1.13 玩法B）：opt-in 付灵石（perRealm 7 档，与 realm 表下标对齐）→ 修为 ×mult 持续 durMs，
      //   结束后 cooldownMs 冷却；flags.sprint {until, cd} 惰性槽（cd=下次可冲时刻= buff 结束 + 冷却）。
      // sim 零漂移：auto 永不冲脉 → flags.sprint 恒缺省 → sprintMult 恒 1（ratePerSec 数值不变）。
      sprint: {
        mult: 1.4, // v1.19 T3 降叠加：×1.5→×1.4
        durMs: 30 * 60e3,
        cooldownMs: 2 * 3600e3,
        perRealm: [500, 2000, 8000, 30000, 120000, 500000, 2000000, 8000000] // qi→xiantian 灵石成本（v1.19 +仙天档）
      },
      // 炼体（v1.14 玩法A）：纯玩家动作——付灵石+残丹炼金身等级（1-12），永久双区小加成：
      //   dmgPerLv=每级 +2.5% 战斗总伤（钩在 combat.fight 内，仿 beast.dmg / formMult，不进 powerOf 口径）/
      //   takenPerLv=每级 −3% 受击（下限 takenFloor=0.40；满级 12=0.64×，floor 为防改表越界的上限保护）。
      // sim 零漂移：auto 永不炼体 → flags.body 恒缺省 → 双 mult 恒 1（结构不变）。
      // flags.body {lv} 惰性槽（SAVE_VERSION 恒 4 零 migrator；rebirth 整 flags 重置=新世无痕）。
      body: {
        maxLv: 12,
        cost: { moneyPerLv: 800, wastePerLv: 6 }, // 到 n 级 = 灵石 800×n + 残丹 6×n（残丹第四消耗口）
        dmgPerLv: 0.025,
        takenPerLv: 0.03,
        takenFloor: 0.40,
        // 超脱三形（v1.15 玩法B）：lv12 满后开，逐形耗高阶料；dmgAdd/takenAdd=在 lv 基础上叠加的「累计」形态加成
        //   （非逐形递增）：金身 dmg 1.30/taken 0.64 → 玉身 1.50/0.50 → 仙身 1.80/0.40（taken 恰抵 takenFloor）。
        //   纯玩家动作（auto 永不超脱）→ form 恒 0 → dmg/takenMult 与 v1.14 逐字节同，sim 零漂移。
        forms: [
          { id: "jins", name: "金身", dmgAdd: 0, takenAdd: 0, cost: null, desc: "炼体圆满，金身初成" },
          { id: "yuans", name: "玉身", dmgAdd: 0.20, takenAdd: 0.14, cost: { money: 500000, h_juqi: 5 }, desc: "总伤 +20% · 受击 −14%" },
          { id: "xians", name: "仙身", dmgAdd: 0.50, takenAdd: 0.24, cost: { money: 20000000, x_juqi: 5 }, desc: "总伤 +50% · 受击 −24%" }
        ]
      },
      // 签缘（v1.14 玩法B）：纯玩家动作——每 cooldownMs 抽一签（时间戳判定，离线自然冷却）；
      //   单掷 rngStream(seed+salt+drawNo) → 累积 ch 选签（小运 .35 / 中运 .30 / 大运 .25 / 厄运 .10 合计 1.00，G3 可复算）；
      //   小运=灵石直接入账 perRealm 7 档 / 中运=修为 ×1.3 2h / 大运=盆速 ×1.4 2h / 厄运=损耗灵石 floor(5%×当前)。
      // sim 零漂移：G.__sim 门控（auto 永不抽签）→ flags.fortune 恒缺省 → 双 buff mult 恒 1（结构不变）。
      // flags.fortune {count,lastDraw,buff:{kind,mult,until},last} 惰性槽（SAVE_VERSION 恒 4；rebirth=新世无痕）。
      fortune: {
        cooldownMs: 4 * 3600e3,
        salt: 930000, // 与洞天 900000 / 心魔反噬 910000 / 灵象 920000 / 灵象盘 1000003 / 音频 777777 错开
        buffMs: 2 * 3600e3,
        moneyPer: [300, 1200, 4800, 18000, 72000, 300000, 1200000, 4800000], // qi→xiantian 小运入账（v1.19 +仙天档）
        list: [
          { id: "xiaoyun", name: "小运", kind: "money", ch: 0.35, desc: "财运小至，灵石入袋" },
          { id: "zhongyun", name: "中运", kind: "cult", mult: 1.3, ch: 0.30, desc: "修为 ×1.3（2 小时）" },
          { id: "dayun", name: "大运", kind: "basin", mult: 1.4, ch: 0.25, desc: "深炼盆速 ×1.4（2 小时）" },
          { id: "jiyun", name: "厄运", kind: "lose", rate: 0.05, ch: 0.10, desc: "厄运临门，损耗灵石" }
        ]
      },
      // 闭关冲刺（v1.17 玩法A）：金丹解锁，主动择时开 1h 闭关——修为 ×10 / 盆速 ×10，期间市场波动/拍卖照走（时机博弈）。
      //   纯玩家动作（auto.js 无此行为）+ G.__sim 门控 → sim 永不闭关 → flags.retreat 恒缺省 → 双 mult 恒 1（零漂移）。
      // flags.retreat {until, cd, rounds, bet?} 惰性槽（SAVE_VERSION 恒 4 零 migrator；cd=下次可闭时刻= 闭关结束 + 冷却）。
      retreat: {
        minRealm: "jindan",
        durMs: 3600e3,
        cultMult: 6, // v1.19 T3 降叠加：×10→×6（闭关冲刺幅度下调，数值叠加放缓）
        basinMult: 6,
        cooldownMs: 6 * 3600e3,
        cost: { money: 200000, waste_juqi: 20 },
        // 观潮押注（v1.18）：开闭关三选一（不押=无参 / 浅观 / 深观×涨|跌），标的=下一境界突破丹**卖价**
        //   （理论价=sell 基础×sin 因子纯时间函数；灵象事件只叠买价 → 零干扰；最高境界无标的不可押）。
        //   胜=拿 win（净 +3 万/+9 万）/ 负=押注没了 / 深观负=闭关冷却 +1h（贪的代价）。
        //   结算价抖动 ±5% 确定性（rngStream(seed+950000+rounds)，盐与悬赏 940000/灵象 1000003 错开）：
        //   纯 sin 下 1h 方向 100% 可算会退化成白送 → 抖动使峰谷 ±30min 灰区成真实风险（技能梯度）。
        //   经济红线：押注只动灵石，不碰残丹/道韵（保护道场 sink）。
        bet: {
          salt: 950000,
          jitter: 0.05,
          tiers: {
            shallow: { name: "浅观", stake: 20000, win: 50000 },
            deep: { name: "深观", stake: 60000, win: 150000, penaltyMs: 3600e3 }
          }
        }
      },
      // 道场·轮回遗泽（v1.17 玩法B）：纯玩家动作——供道（灵石+残丹→道韵 resonance，成本按 growth 递增=大额灵石 sink）
      //   + 道场永久升级（跨世保留：rebirth 保留 flags.heritage）三系——cult 洞府灵脉 修为 +8%/级 /
      //   basin 深炼金纹 盆速 +8%/级 / alchemy 丹心悟道 炼丹成功率 +3%/级；各 maxLv 级，第 n 级耗 n 道韵。
      // sim 零漂移：G.__sim 门控（auto 永不供道/升级）→ flags.heritage 恒缺省 → 各 mult/bonus 恒 1/0（结构不变）。
      // flags.heritage {resonance, ups:{cult, basin, alchemy}} 惰性槽（SAVE_VERSION 恒 4；rebirth 保留 flags.heritage=跨世）。
      heritage: {
        // O4 数值修正（optimization-analysis-v1.md P1-5，2026-12-02）：offer growth 1.25→1.12 修成本失控——
        //   旧 1.25^n：满一系 36 韵约 6.2 亿、三系满 5800 亿，实际 10-14 韵即永久停摆，跨世养成线触顶无望；
        //   新 1.12^n：满一系约 2400 万，三系满约 7200 万，长线可达成仍保留 sink 强度。
        offer: { baseMoney: 50000, baseWaste: 10, growth: 1.12, gain: 1 },
        maxLv: 8, // v1.19 T3 扩上限：道场各系 5→8 级（跨世累积，避免很快开满）
        per: { cult: 0.06, basin: 0.06, alchemy: 0.03 }, // v1.19 T3 降叠加：cult/basin 每级 +8%→+6%
        names: { cult: "洞府灵脉", basin: "深炼金纹", alchemy: "丹心悟道" }
      },
      // 功业碑 · 成就（v1.16 玩法B）：一次性里程碑。cond 结构化：realm=大境界下标 / recipes=收录丹方数 /
      //   recipesAll=全丹方 / stage=已破关数 / reborn=转世次数 / rank=身份。达成发贡献（走广缘）+ 部分专属称号；
      //   标记存 flags.codex.ach（rebirth 保留 codex → 跨世不重发）。零漂移：奖励只给贡献（contrib 不进 sim 锚点），
      //   事件驱动(realm:up)+UI 惰性兜底（打开功业碑检测）；auto 达成亦只加 contrib（无害）。
      achievements: [
        { id: "a_qi",       name: "初窥门径", desc: "踏入炼气",       cond: { realm: 0 },      reward: { contrib: 200 } },
        { id: "a_zhuji",    name: "筑基有成", desc: "筑就道基",       cond: { realm: 1 },      reward: { contrib: 1000 } },
        { id: "a_jindan",   name: "结丹道君", desc: "腹中结丹",       cond: { realm: 2 },      reward: { contrib: 5000 }, title: "丹成道生" },
        { id: "a_feisheng", name: "白日飞升", desc: "飞升天界",       cond: { realm: 5 },      reward: { contrib: 50000 }, title: "飞升仙者" },
        { id: "a_xianzun",  name: "混元仙尊", desc: "登临仙尊",       cond: { realm: 6 },      reward: { contrib: 200000 } },
        { id: "a_xiantian", name: "玄天仙师", desc: "证得仙天",       cond: { realm: 7 },      reward: { contrib: 800000 }, title: "玄天仙师" },
        { id: "a_dan10",    name: "百炼成丹", desc: "炼成 10 种丹药", cond: { recipes: 10 },   reward: { contrib: 3000 } },
        { id: "a_danall",   name: "丹道至尊", desc: "炼全所有丹方",   cond: { recipesAll: 1 }, reward: { contrib: 50000 }, title: "丹道至尊" },
        { id: "a_stage15",  name: "斩妖除魔", desc: "突破第 3 章",    cond: { stage: 15 },     reward: { contrib: 2000 } },
        { id: "a_stage35",  name: "天下第一", desc: "通关全部关卡",   cond: { stage: 35 },     reward: { contrib: 100000 }, title: "天下第一" },
        { id: "a_reborn1",  name: "轮回再起", desc: "完成 1 次转世",  cond: { reborn: 1 },     reward: { contrib: 20000 } },
        { id: "a_sect3",    name: "宗门栋梁", desc: "晋升亲传弟子",   cond: { rank: 3 },       reward: { contrib: 10000 } }
      ]
    },

    // 境界表：ratePer=每层修为基础速率/秒；cultPer[i]=层 i→i+1 所需修为（末层无下一层则为空/单值=进入下一大境界所需）
    // enterPill=进入该境界所需突破丹；trib=进入该境界的天劫波数
    realm: [
      { id: "qi", name: "炼气", layers: 12,
        ratePer: [1.0, 1.2, 1.5, 1.8, 2.2, 2.5, 3.0, 3.5, 4.1, 4.7, 5.4, 6.0],
        cultPer: [100, 180, 280, 400, 540, 700, 900, 1150, 1450, 1800, 2200],
        enterPill: null, trib: 0, power: 10, shop: 0, tier: "l" },
      { id: "zhuji", name: "筑基", layers: 10,
        ratePer: [15, 16.5, 18, 20, 22, 24, 26, 29, 32, 35],
        // B5 sim 门禁调数（契约 §7：超差回 tables 调）：离线 24h 累积口径下 ×120 →
        // 筑基 10 层≈75h，金丹落于 Day3.5-10.5 门禁窗口（原值 4 万总修为≈1h，金丹 Day2 过快）
        cultPer: [216000, 264000, 324000, 396000, 480000, 576000, 696000, 840000, 1008000],
        enterPill: { item: "l_zhuxi", qty: 1 }, trib: 3, power: 600, shop: 1.5, tier: "m" },
      // power=战斗基础战力（combat 用）；B3/B4 数值重锚：各境界满层总伤≈2×power×层成长，可清本关 boss
      // v1.51 节奏批（P0-2）：金丹/元婴 cultPer ×4（填中期 32min/37min 真空，金丹→化神 ≈68min→≈4.6h）；ratePer/power/trib/enterPill 全不动（35 关锚点恒定）。
      { id: "jindan", name: "金丹", layers: 1,
        ratePer: [40], cultPer: [760000],
        enterPill: { item: "l_jindan", qty: 1 }, trib: 5, power: 4000, shop: 2.0, tier: "p" },
      { id: "yuanying", name: "元婴", layers: 1,
        ratePer: [100], cultPer: [2200000],
        enterPill: { item: "m_yingbian", qty: 1 }, trib: 7, power: 15000, shop: 3.0, tier: "p" },
      { id: "huashen", name: "化神", layers: 1,
        ratePer: [250], cultPer: null,
        enterPill: { item: "h_huashen", qty: 1 }, trib: 9, power: 60000, shop: 4.0, tier: "p" },
      // 飞升（v1.4 终局线 → v1.19 扩 5 层）：渡劫飞升丹×1 + 天劫 11 波；power 200000 为 ch6 五关锚点（红线不动）。
      // v1.19：1→5 层把飞升→仙尊由「丹驱动即走」变「5 层修为实门槛」，抹平飞升尖峰、拉后期跨度。
      //   进飞升（layer1）战力仍=power 200000（ch6 锚点不动）；4 段阈值=飞升段真实练级（sum≈3 亿）。
      // v1.33 数值降速（用户：成长过快）：cultPer ×1.5（拉终局跨度）；power/trib/shop/enterPill/layers 全不动（35 关锚点恒定）。
      { id: "feisheng", name: "飞升", layers: 5,
        ratePer: [1000, 1500, 2200, 3000, 4000],
        cultPer: [30000000, 60000000, 120000000, 240000000],
        enterPill: { item: "p_feisheng", qty: 1 }, trib: 11, power: 200000, shop: 5.0, tier: "p" },
      // 仙尊（v1.5 仙界篇 → v1.19 降速拉跨度）：仙尊丹×1 + 天劫 12 波；power 800000 为 ch7 五关锚点（红线不动）。
      // v1.19：ratePer/cultPer 降速（拉跨度、降练级速度）；power/trib/shop/enterPill/layers 全不动（35 关锚点恒定）。
      // v1.33 数值降速：cultPer ×1.5（拉终局跨度、放缓后期成长）；其余锚点不动。
      // v1.54 耐玩性批（90d 实测梯度）：cultPer ×0.55——仙尊 10 层 18d→~11d（后期 64d 平段压缩一半）；
      //   ×0.55 非 ×0.6：×0.6 时末层 1.35e9 与仙天首层 ×0.45 后 1.35e9 平值（smoke V154a 跨界递增断言拦截）。
      //   power/trib/shop/enterPill/ratePer 全不动（35 关锚点恒定，仅主境界练级节奏）。
      { id: "xianzun", name: "仙尊", layers: 10,
        ratePer: [1800, 1950, 2100, 2250, 2450, 2650, 2850, 3000, 3150, 3300],
        cultPer: [214500000, 280500000, 363000000, 462000000, 577500000, 709500000, 866250000, 1031250000, 1237500000],
        enterPill: { item: "p_xianzun", qty: 1 }, trib: 12, power: 800000, shop: 6.0, tier: "p" },
      // 仙天（v1.19 新第 8 界·终局延线）：仙天丹×1 + 天劫 14 波；power 3000000（35 关红线外，终局延线锚点）。
      // ratePer/cultPer 拉满跨度（cultPer 2B~11.2B），shop 7.5；enterPill p_xiantian 须炼丹（揽星草单源闭环，防循环）。
      // v1.33 数值降速：cultPer ×1.5（拉终局跨度、放缓后期成长）；其余锚点不动。
      // v1.54 耐玩性批（90d 实测梯度）：cultPer ×0.45——仙天 10 层 46d→~21d（全游戏最大平段）；
      //   power/trib/shop/enterPill/ratePer 全不动（35 关锚点恒定，仅主境界练级节奏）。
      { id: "xiantian", name: "仙天", layers: 10,
        ratePer: [4000, 4400, 4800, 5200, 5700, 6200, 6800, 7200, 7500, 7600],
        cultPer: [1350000000, 1890000000, 2565000000, 3375000000, 4320000000, 5265000000, 6075000000, 6750000000, 7560000000],
        enterPill: { item: "p_xiantian", qty: 1 }, trib: 14, power: 3000000, shop: 7.5, tier: "p" }
    ],

    tech: [
      { id: "tutan", name: "吐纳诀", mult: 1.0 },
      { id: "lihuo", name: "离火真法", mult: 1.5, need: { realm: "zhuji", layer: 1 } },
      { id: "tianjie", name: "天阶功法", mult: 2.5, need: { realm: "jindan", layer: 1 } },
      { id: "xianjue", name: "仙诀", mult: 4.0, need: { realm: "feisheng", layer: 1 } },
      { id: "xiantong", name: "混元仙统", mult: 5.0, need: { realm: "xianzun", layer: 1 } },
      { id: "xuantian", name: "玄天经", mult: 7.0, need: { realm: "xiantian", layer: 1 } } // v1.19 仙天功法（第 8 界）
    ],

    basin: {
      // 深炼耗时：按输入品阶（契约 §3.1 时间表）
      cycleMs: { f: 60e3, l: 5 * MIN, m: 30 * MIN, h: 2 * HOUR, p: 12 * HOUR },
      capCyclesMs: 12 * HOUR,
      // 每级：槽位 / 速度(-10%/级) / 解锁输入档 / 升级料（残丹=闭环）
      lv: [
        { lv: 1, slots: 1, speed: 1.00, tier: "f", cost: null },
        { lv: 2, slots: 1, speed: 0.90, tier: "l", cost: { waste_juqi: 10, money: 500 } },
        { lv: 3, slots: 2, speed: 0.81, tier: "l", cost: { waste_juqi: 30, money: 2000 } },
        { lv: 4, slots: 2, speed: 0.73, tier: "m", cost: { waste_juqi: 80, money: 6000 } },
        { lv: 5, slots: 3, speed: 0.66, tier: "m", cost: { waste_juqi: 200, money: 15000, h_juqi: 1 } },
        { lv: 6, slots: 3, speed: 0.59, tier: "h", cost: { waste_juqi: 500, money: 40000, h_juqi: 3 } },
        { lv: 7, slots: 3, speed: 0.53, tier: "h", cost: { waste_juqi: 1200, money: 100000, p_juqi: 1 } },
        { lv: 8, slots: 4, speed: 0.48, tier: "p", cost: { waste_juqi: 3000, money: 250000, p_juqi: 2 } },
        { lv: 9, slots: 4, speed: 0.43, tier: "p", cost: { waste_juqi: 8000, money: 600000, p_juqi: 5 } },
        { lv: 10, slots: 4, speed: 0.39, tier: "p", cost: { waste_juqi: 20000, money: 1500000, p_juqi: 10 } },
        // 仙界篇（v1.5）：终局吞吐线，残丹=深炼闭环主消耗口（lv15 需 100 万残丹）
        { lv: 11, slots: 4, speed: 0.35, tier: "p", cost: { waste_juqi: 20000, money: 4000000, p_juqi: 15 } },
        { lv: 12, slots: 4, speed: 0.31, tier: "p", cost: { waste_juqi: 60000, money: 10000000, p_juqi: 30 } },
        { lv: 13, slots: 4, speed: 0.28, tier: "p", cost: { waste_juqi: 150000, money: 25000000, p_juqi: 60 } },
        { lv: 14, slots: 4, speed: 0.25, tier: "p", cost: { waste_juqi: 400000, money: 60000000, p_juqi: 120 } },
        { lv: 15, slots: 4, speed: 0.22, tier: "p", cost: { waste_juqi: 1000000, money: 150000000, p_juqi: 240 } },
        // v1.19 T3 扩上限：lv16-18 终局吞吐线（速度 -0.03/级，残丹/灵石/聚气丹 递增，避免盆很快开满）
        // v1.55 耐玩性批②压平（四档 sim 实测收敛）：原 cost（3.75亿/9亿/22亿）静态估算误判「940d+ 不可达」，
        // 实测基线 90d 里终局收入正反馈（售卖锯齿 D23 点火：224M→748M→3.4B）使盆 D31 升满 → 悬崖系误判；
        // 但压平有「点火线」：成本须在 D23 点火前付不起（贪心模型 D21 钱 ~276M）——
        //   200M 档实测 D21 即升级吞金 → 坠入 3-5M 平台死锁带（D90 仍卡 Lv16，日净 ~30 万，Lv17/18 永不可达）；
        //   20/50/90M + 残丹 300/500/700 万档实测 D23 残丹扫货吞金 107M → 同样死锁（日净 ~9 万）。
        //   300M 档升级推迟到点火后（D24/D27/D31 与基线同日），总开销 25 亿（-28%）且钱轨迹全期高于基线 ✓
        { lv: 16, slots: 4, speed: 0.19, tier: "p", cost: { waste_juqi: 2500000, money: 300000000, p_juqi: 480 } },
        { lv: 17, slots: 4, speed: 0.16, tier: "p", cost: { waste_juqi: 6000000, money: 700000000, p_juqi: 960 } },
        { lv: 18, slots: 4, speed: 0.13, tier: "p", cost: { waste_juqi: 15000000, money: 1500000000, p_juqi: 1920 } }
      ]
    },

    // 物品总表（唯一注册处）：buy=坊市买价，sell=卖价（0=不可售），spirit=折算下品灵石数
    // 可购物 buy 统一 = round(sell×1.1)（v1.6 买价翻转）：买价高于卖价，坊市买入→转卖恒定 ~9% 亏损，
    // 封死零成本印钞通道；sell 列全部不动（拍卖 keyBid / auto 卖余量 / 商誉 / 丹铺收入主轴零影响）。
    items: {
      // 凡货（多为掉落/月发，sell=0 不可售，buy 独立）
      waste_juqi: { name: "残丹", tier: "f", buy: 10, sell: 0, desc: "炸炉产物，可入盆深炼" },
      f_rice: { name: "灵米", tier: "f", buy: 1, sell: 0, desc: "宗门月发，吃+20%修为1h" },
      f_herb_huo: { name: "烈阳花粉", tier: "f", buy: 8, sell: 0 },
      f_herb_mu: { name: "青木籽", tier: "f", buy: 6, sell: 0 },
      f_herb_shui: { name: "幽水露", tier: "f", buy: 6, sell: 0 },
      f_herb_jin: { name: "精金粉", tier: "f", buy: 7, sell: 0 },
      f_herb_tu: { name: "黄壤精", tier: "f", buy: 5, sell: 0 },
      // 下品
      l_spirit: { name: "下品灵石", tier: "l", buy: 4, sell: 4, spirit: 1 },
      l_juqi: { name: "下品聚气丹", tier: "l", buy: 31, sell: 28 },
      l_qingling: { name: "下品清灵丹", tier: "l", buy: 39, sell: 35 },
      l_jingu: { name: "下品金骨丹", tier: "l", buy: 55, sell: 50 },
      l_yunwu: { name: "下品云雾丹", tier: "l", buy: 26, sell: 24 },
      l_zhuxi: { name: "下品筑基丹", tier: "l", buy: 2200, sell: 2000 },
      l_jindan: { name: "金丹丹", tier: "l", buy: 4400, sell: 4000 },
      l_sword: { name: "下品飞剑", tier: "l", buy: 0, sell: 300 },
      l_armor: { name: "下品道袍", tier: "l", buy: 0, sell: 250 },
      l_shield: { name: "下品护盾", tier: "l", buy: 0, sell: 280 },
      // 中品
      m_spirit: { name: "中品灵石", tier: "m", buy: 440, sell: 400, spirit: 100 },
      m_juqi: { name: "中品聚气丹", tier: "m", buy: 165, sell: 150 },
      m_juling: { name: "中品聚灵丹", tier: "m", buy: 198, sell: 180 },
      m_tongming: { name: "中品通明丹", tier: "m", buy: 154, sell: 140 },
      m_yingbian: { name: "中品婴变丹", tier: "m", buy: 12100, sell: 11000 },
      m_herb_huo: { name: "赤焰花", tier: "m", buy: 40, sell: 0 },
      m_herb_shui: { name: "寒潭珠", tier: "m", buy: 35, sell: 0 },
      m_herb_mu: { name: "万年藤", tier: "m", buy: 38, sell: 0 },
      m_sword: { name: "中品飞剑", tier: "m", buy: 0, sell: 5000 },
      m_armor: { name: "中品道袍", tier: "m", buy: 0, sell: 4200 },
      m_shield: { name: "中品玄冰盾", tier: "m", buy: 0, sell: 4600 },
      // 上品
      h_spirit: { name: "上品灵石", tier: "h", buy: 44000, sell: 40000, spirit: 10000 },
      h_juqi: { name: "上品聚气丹", tier: "h", buy: 1100, sell: 1000 },
      h_tianxiang: { name: "上品天香丹", tier: "h", buy: 1320, sell: 1200 },
      h_liuyin: { name: "上品六阴丹", tier: "h", buy: 1430, sell: 1300 },
      h_tuizing: { name: "上品蜕婴丹", tier: "h", buy: 8250, sell: 7500 },
      h_huashen: { name: "上品化神丹", tier: "h", buy: 143000, sell: 130000 },
      h_shield: { name: "极品玄冰盾", tier: "h", buy: 0, sell: 80000 },
      // 极品
      p_spirit: { name: "极品灵石", tier: "p", buy: 4400000, sell: 4000000, spirit: 1000000 },
      p_juqi: { name: "极品聚气丹", tier: "p", buy: 8800, sell: 8000 },
      p_yeguang: { name: "极品夜光白", tier: "p", buy: 13200, sell: 12000 },
      p_xianling: { name: "极品仙灵丹", tier: "p", buy: 16500, sell: 15000 },
      p_feisheng: { name: "极品飞升丹", tier: "p", buy: 0, sell: 90000, desc: "渡劫飞升丹，飞升境界突破丹（不可购，须炼丹）" },
      // 极品装备（v1.4）：h 档补齐剑/衣（盾 h_shield 既有）；剑由 6-2 掉，衣由 6-4 掉
      h_sword: { name: "极品破霄剑", tier: "h", buy: 0, sell: 80000 },
      h_armor: { name: "极品金缕衣", tier: "h", buy: 0, sell: 80000 },
      // 仙阶（v1.5 仙界篇，品阶沿用 p 极品层）：x_juqi=40 层禁制主料（深炼 p_juqi 亦可得）
      x_juqi: { name: "仙阶聚气丹", tier: "p", buy: 44000, sell: 40000, desc: "仙界禁制主料，坊市有售/可炼/7 章掉落" },
      p_xianzun: { name: "极品仙尊丹", tier: "p", buy: 0, sell: 450000, desc: "仙尊境界突破丹（不可购，须炼丹；灵田揽星草闭环）" },
      p_xiantian: { name: "极品仙天丹", tier: "p", buy: 0, sell: 900000, desc: "仙天境界突破丹（v1.19 新第 8 界，不可购，须炼丹）" },
      f_xiancao: { name: "揽星草", tier: "f", buy: 0, sell: 0, desc: "仙界灵植，灵田 6 级解锁，仙尊丹/仙天丹材料（不可售）" },
      // x 档装备（v1.5）：剑 7-2 / 盾 7-4 / 衣 7-5 掉，40 层禁制
      x_sword: { name: "仙阶斩星剑", tier: "p", buy: 0, sell: 900000 },
      x_armor: { name: "仙阶星辰衣", tier: "p", buy: 0, sell: 850000 },
      x_shield: { name: "仙阶周天星盾", tier: "p", buy: 0, sell: 880000 }
    },

    // 丹方表（P0 20 张 + v1.4 五品 1 张 = 21）：rate=基础成功率；waste=炸炉残丹；need=解锁境界
    recipes: [
      // 一品 ×4
      { id: "juqi", name: "聚气丹", grade: 1, in: { waste_juqi: 2 }, out: { item: "l_juqi", qty: 2 }, rate: 0.80, waste: { item: "waste_juqi", qty: 2 }, timeMs: 60e3, need: { realm: "qi", layer: 1 } },
      { id: "qingling", name: "清灵丹", grade: 1, in: { f_herb_shui: 2, f_herb_mu: 1 }, out: { item: "l_qingling", qty: 1 }, rate: 0.80, waste: { item: "waste_juqi", qty: 2 }, timeMs: 60e3, need: { realm: "qi", layer: 1 } },
      { id: "jingu", name: "金骨丹", grade: 1, in: { f_herb_huo: 2, f_herb_tu: 1 }, out: { item: "l_jingu", qty: 1 }, rate: 0.80, waste: { item: "waste_juqi", qty: 2 }, timeMs: 90e3, need: { realm: "qi", layer: 1 } },
      { id: "yunwu", name: "云雾丹", grade: 1, in: { f_herb_jin: 1, f_herb_shui: 1 }, out: { item: "l_yunwu", qty: 1 }, rate: 0.80, waste: { item: "waste_juqi", qty: 2 }, timeMs: 90e3, need: { realm: "qi", layer: 1 } },
      // 二品 ×8
      { id: "juling", name: "聚灵丹", grade: 2, in: { f_herb_mu: 3, f_herb_shui: 2, l_qingling: 1 }, out: { item: "m_juling", qty: 1 }, rate: 0.65, waste: { item: "waste_juqi", qty: 3 }, timeMs: 5 * MIN, need: { realm: "qi", layer: 6 } },
      { id: "tongming", name: "通明丹", grade: 2, in: { f_herb_jin: 3, m_herb_shui: 1 }, out: { item: "m_tongming", qty: 1 }, rate: 0.65, waste: { item: "waste_juqi", qty: 3 }, timeMs: 5 * MIN, need: { realm: "qi", layer: 6 } },
      { id: "guqiang", name: "强骨丹", grade: 2, in: { f_herb_tu: 4, f_herb_huo: 2 }, out: { item: "l_jingu", qty: 2 }, rate: 0.65, waste: { item: "waste_juqi", qty: 3 }, timeMs: 8 * MIN, need: { realm: "qi", layer: 6 } },
      { id: "jingling", name: "净灵丹", grade: 2, in: { f_herb_mu: 3, f_herb_jin: 1 }, out: { item: "l_qingling", qty: 2 }, rate: 0.65, waste: { item: "waste_juqi", qty: 3 }, timeMs: 8 * MIN, need: { realm: "qi", layer: 6 } },
      { id: "jiuwei", name: "解毒丹", grade: 2, in: { f_herb_shui: 3, f_herb_mu: 2 }, out: { item: "l_yunwu", qty: 2 }, rate: 0.65, waste: { item: "waste_juqi", qty: 3 }, timeMs: 8 * MIN, need: { realm: "qi", layer: 6 } },
      { id: "yangsheng", name: "养生丹", grade: 2, in: { m_herb_mu: 1, f_herb_huo: 2 }, out: { item: "l_spirit", qty: 2 }, rate: 0.65, waste: { item: "waste_juqi", qty: 3 }, timeMs: 15 * MIN, need: { realm: "qi", layer: 6 } },
      { id: "zhuxi", name: "筑基丹", grade: 2, in: { m_herb_huo: 1, m_herb_shui: 1, l_juqi: 3 }, out: { item: "l_zhuxi", qty: 1 }, rate: 0.65, waste: { item: "waste_juqi", qty: 3 }, timeMs: 10 * MIN, need: { realm: "qi", layer: 9 } },
      { id: "jindan", name: "金丹丹", grade: 2, in: { m_juqi: 5, m_herb_huo: 2, m_herb_shui: 2 }, out: { item: "l_jindan", qty: 1 }, rate: 0.65, waste: { item: "waste_juqi", qty: 3 }, timeMs: 20 * MIN, need: { realm: "zhuji", layer: 1 } },
      // 三品 ×5
      { id: "tianxiang", name: "天香丹", grade: 3, in: { m_juling: 3, m_herb_mu: 2 }, out: { item: "h_tianxiang", qty: 1 }, rate: 0.50, waste: { item: "waste_juqi", qty: 4 }, timeMs: 30 * MIN, need: { realm: "zhuji", layer: 1 } },
      { id: "liuyin", name: "六阴丹", grade: 3, in: { m_juling: 3, m_herb_shui: 2 }, out: { item: "h_liuyin", qty: 1 }, rate: 0.50, waste: { item: "waste_juqi", qty: 4 }, timeMs: 30 * MIN, need: { realm: "zhuji", layer: 1 } },
      { id: "tuizing", name: "蜕婴丹", grade: 3, in: { h_juqi: 4, h_spirit: 1 }, out: { item: "h_tuizing", qty: 1 }, rate: 0.50, waste: { item: "waste_juqi", qty: 4 }, timeMs: HOUR, need: { realm: "jindan", layer: 1 } },
      { id: "yingbian", name: "婴变丹", grade: 3, in: { h_juqi: 3, m_herb_huo: 2, m_herb_shui: 2 }, out: { item: "m_yingbian", qty: 1 }, rate: 0.50, waste: { item: "waste_juqi", qty: 4 }, timeMs: HOUR, need: { realm: "jindan", layer: 1 } },
      { id: "huashen", name: "化神丹", grade: 3, in: { p_yeguang: 1, h_tuizing: 2 }, out: { item: "h_huashen", qty: 1 }, rate: 0.50, waste: { item: "waste_juqi", qty: 4 }, timeMs: 2 * HOUR, need: { realm: "yuanying", layer: 1 } },
      // 四品 ×3
      { id: "yeguang", name: "夜光白", grade: 4, in: { h_tianxiang: 2, h_tuizing: 1, p_spirit: 1 }, out: { item: "p_yeguang", qty: 1 }, rate: 0.35, waste: { item: "waste_juqi", qty: 5 }, timeMs: 2 * HOUR, need: { realm: "yuanying", layer: 1 } },
      { id: "xianling", name: "仙灵丹", grade: 4, in: { h_tuizing: 2, h_spirit: 3 }, out: { item: "p_xianling", qty: 1 }, rate: 0.35, waste: { item: "waste_juqi", qty: 5 }, timeMs: 2 * HOUR, need: { realm: "yuanying", layer: 1 } },
      { id: "fengsheng", name: "飞升丹", grade: 4, in: { h_huashen: 2, p_spirit: 5 }, out: { item: "p_xianling", qty: 3 }, rate: 0.35, waste: { item: "waste_juqi", qty: 5 }, timeMs: 4 * HOUR, need: { realm: "huashen", layer: 1 } },
      // 五品（v1.4 终局）：飞升突破丹；材料链全可购（p_xianling/h_huashen/p_yeguang），
      // 炉独占 + rate 0.30 + 6h → 飞升≈化神后 2~4 天（单炉期望 4 次×6h≈24h + 上游丹）
      { id: "dujie", name: "渡劫飞升丹", grade: 5, in: { p_xianling: 2, h_huashen: 2, p_yeguang: 1 }, out: { item: "p_feisheng", qty: 1 }, rate: 0.30, waste: { item: "waste_juqi", qty: 6 }, timeMs: 6 * HOUR, need: { realm: "huashen", layer: 1 } },
      // 六品（v1.5 仙界篇）：仙尊突破丹——揽星草（灵田 6 级）进丹方，终局闭环
      //   灵田 lv6+ → 揽星草 → 仙尊丹 → 仙尊 → ch7 → x 档 40 层禁制 → 盆/傀/铺继续升
      { id: "xianzun", name: "仙尊丹", grade: 6, in: { p_xianling: 3, p_yeguang: 2, f_xiancao: 2 }, out: { item: "p_xianzun", qty: 1 }, rate: 0.25, waste: { item: "waste_juqi", qty: 8 }, timeMs: 12 * HOUR, need: { realm: "feisheng", layer: 1 } },
      // 仙阶聚气丹：x 档 40 层禁制主料（材料全可购；亦由 7 章掉落/坊市扫货补充）
      { id: "xianjuqi", name: "仙阶聚气丹", grade: 6, in: { h_huashen: 1, p_spirit: 2, p_juqi: 1 }, out: { item: "x_juqi", qty: 2 }, rate: 0.40, waste: { item: "waste_juqi", qty: 6 }, timeMs: 4 * HOUR, need: { realm: "feisheng", layer: 1 } },
      // 七品（v1.19 终局延线）：仙天突破丹——揽星草（灵田 6 级）单源闭环（防循环红线同仙尊丹），
      //   rate 0.20 + 12h + 需仙尊 → 仙天≈仙尊后 4~8 天，终局延线锚点（拉跨度、拉长尾节奏）
      { id: "xiantian", name: "仙天丹", grade: 7, in: { p_xianling: 4, p_yeguang: 3, f_xiancao: 5 }, out: { item: "p_xiantian", qty: 1 }, rate: 0.20, waste: { item: "waste_juqi", qty: 8 }, timeMs: 12 * HOUR, need: { realm: "xianzun", layer: 1 } }
    ],

    // 关卡表：6 章 × 5 关（纸老虎原则：hp 高 atk 低）；reward.drop=头目掉装备
    // hp/atk 已按 combat 公式重锚（总伤=2×P_eff，P_eff=power×层成长×傀儡×武器%）：
    // 各境界满层可清本关 boss；越级 1-2 关伤害不足必败（进度由修为+突破驱动）
    // ch6（v1.4）：6-5 为飞升门槛 2M——sim 实测化神通关态（傀3~4+h_sword r24+，2P≈1.2~1.4M）
    //   打不动，飞升后（傀3+h_sword r25，2P≈4.2M）当日即破（卡关≈1 天）；
    //   化神满配上限（傀10+h_sword r28，2P≈2.57M）理论可破但玩家先飞升（Day12 傀4），不可达；
    //   smoke #42：飞升段穿 h_sword r28+傀10（2P≈8.58M）✓，化神段裸基线 390k 必败 ✓
    stages: [
      { ch: 1, n: 1, name: "山脚野兔", hp: 15, atk: 5, reward: { money: 30 } },
      { ch: 1, n: 2, name: "青竹灵鼠", hp: 24, atk: 7, reward: { money: 40, drop: { f_herb_mu: 2 } } },
      { ch: 1, n: 3, name: "乱石灵猿", hp: 30, atk: 10, reward: { money: 60, drop: { f_herb_huo: 2 } } },
      { ch: 1, n: 4, name: "双尾灵狐", hp: 42, atk: 13, reward: { money: 80, drop: { waste_juqi: 3 } } },
      { ch: 1, n: 5, name: "头目·火鸦", hp: 65, atk: 20, boss: true, reward: { money: 240, drop: { l_sword: 1 } } },
      { ch: 2, n: 1, name: "石壁蟾蜍", hp: 700, atk: 35, reward: { money: 400, drop: { f_herb_shui: 3 } } },
      { ch: 2, n: 2, name: "铁背灵龟", hp: 1400, atk: 50, reward: { money: 600, drop: { waste_juqi: 4 } } },
      { ch: 2, n: 3, name: "林间灵豹", hp: 2100, atk: 70, reward: { money: 850, drop: { m_herb_huo: 1 } } },
      { ch: 2, n: 4, name: "岩洞灵狼", hp: 2900, atk: 95, reward: { money: 1200, drop: { waste_juqi: 5 } } },
      { ch: 2, n: 5, name: "头目·碧眼白蟾", hp: 3500, atk: 140, boss: true, reward: { money: 3000, drop: { l_armor: 1 } } },
      { ch: 3, n: 1, name: "雾隐灵蛟", hp: 2000, atk: 120, reward: { money: 1800, drop: { m_herb_shui: 2 } } },
      { ch: 3, n: 2, name: "火鳞灵蛇", hp: 3200, atk: 180, reward: { money: 2600, drop: { waste_juqi: 8 } } },
      { ch: 3, n: 3, name: "雷纹灵犀", hp: 4600, atk: 260, reward: { money: 3800, drop: { m_herb_mu: 2 } } },
      { ch: 3, n: 4, name: "深渊魔鸦群", hp: 6200, atk: 360, reward: { money: 5500, drop: { waste_juqi: 10 } } },
      { ch: 3, n: 5, name: "头目·炼虚尸魈", hp: 7600, atk: 550, boss: true, reward: { money: 15000, drop: { l_shield: 1 } } },
      { ch: 4, n: 1, name: "星骸巨蝎", hp: 6000, atk: 500, reward: { money: 22000, drop: { h_juqi: 1 } } },
      { ch: 4, n: 2, name: "虚空游丝", hp: 10000, atk: 750, reward: { money: 32000, drop: { waste_juqi: 15 } } },
      { ch: 4, n: 3, name: "魔纹巨蛛", hp: 15000, atk: 1100, reward: { money: 46000, drop: { m_herb_huo: 3 } } },
      { ch: 4, n: 4, name: "噬魂魔影", hp: 21000, atk: 1600, reward: { money: 65000, drop: { waste_juqi: 20 } } },
      { ch: 4, n: 5, name: "头目·上古魔君残影", hp: 26000, atk: 2400, boss: true, reward: { money: 200000, drop: { m_sword: 1, m_armor: 1 } } }, // v1.35 补 m_armor（原全游戏不可得）
      { ch: 5, n: 1, name: "混沌海蛟", hp: 24000, atk: 2000, reward: { money: 350000, drop: { p_juqi: 1 } } },
      { ch: 5, n: 2, name: "天罡雷兽", hp: 40000, atk: 3000, reward: { money: 520000, drop: { waste_juqi: 40 } } },
      { ch: 5, n: 3, name: "幽冥血蝠王", hp: 60000, atk: 4500, reward: { money: 780000, drop: { h_tianxiang: 1 } } },
      { ch: 5, n: 4, name: "秩序守门兽", hp: 84000, atk: 6500, reward: { money: 1100000, drop: { p_yeguang: 1, m_shield: 1 } } }, // v1.35 补 m_shield（原全游戏不可得）
      { ch: 5, n: 5, name: "头目·天道傀儡", hp: 104000, atk: 9500, boss: true, reward: { money: 3000000, drop: { h_shield: 1 } } },
      // 第 6 章：剑 6-2 / 衣 6-4 补齐 h 档装备线；聚气丹供 28 层禁制
      { ch: 6, n: 1, name: "混沌雷鹏", hp: 130000, atk: 2000, reward: { money: 5000000, drop: { h_juqi: 2 } } },
      { ch: 6, n: 2, name: "玄冥冰凰", hp: 220000, atk: 3000, reward: { money: 7000000, drop: { h_sword: 1 } } },
      { ch: 6, n: 3, name: "焚天朱雀", hp: 360000, atk: 4500, reward: { money: 9000000, drop: { h_juqi: 5 } } },
      { ch: 6, n: 4, name: "噬界白泽", hp: 560000, atk: 6500, reward: { money: 12000000, drop: { h_armor: 1 } } },
      { ch: 6, n: 5, name: "头目·天罚剑灵", hp: 2000000, atk: 9000, boss: true, reward: { money: 30000000, drop: { h_juqi: 10 } } },
      // 第 7 章·仙界（v1.5 终局线）：飞升+傀10+h_sword r28（2P≈8.5M）破 7-1 入门；
      //   7-2=10M 由飞升+傀15+h_sword r28 满配（2P≈11.9M）破并掉 x_sword——若 7-2 高于 11.9M
      //   则「x_sword 需破 7-2 才得，破 7-2 又缺 x_sword」循环死锁（2026-11-26 sim 实测 D22 冻结）；
      //   7-3 起（25M+）需 x_sword r40（x_juqi 坊市可购）+仙尊层数，7-5=68M 需仙尊 4~5 层
      { ch: 7, n: 1, name: "仙渊雾蛟", hp: 8000000, atk: 12000, reward: { money: 20000000, drop: { x_juqi: 2 } } },
      { ch: 7, n: 2, name: "星骸剑冢灵", hp: 10000000, atk: 16000, reward: { money: 35000000, drop: { x_sword: 1 } } },
      { ch: 7, n: 3, name: "九幽仙蚕", hp: 25000000, atk: 22000, reward: { money: 55000000, drop: { x_juqi: 5 } } },
      { ch: 7, n: 4, name: "劫云天蚕母", hp: 40000000, atk: 30000, reward: { money: 80000000, drop: { x_shield: 1 } } },
      { ch: 7, n: 5, name: "头目·仙界守门剑尊", hp: 68000000, atk: 42000, boss: true, reward: { money: 150000000, drop: { x_armor: 1, x_juqi: 10 } } }
    ],

    // 装备表：refineMax 下品4/中品12/极品28/仙阶40（禁制层数=品质深度）
    // v1.35：per=主词条（掉落掷骰后 ×品质倍率，见 consts.equipRand.quality）+ 副词条（随机 0~2 条，见 affixPool）；
    //   掉落品质/副词条存 flags.equipQ[key]（惰性槽，老档无=normal 零漂移）
    equip: {
      l_sword: { name: "下品飞剑", slot: "weapon", tier: "l", refineMax: 4, per: "每层+8% 攻击", cost: { cult: 200, item: "l_juqi", qty: 1 } },
      l_armor: { name: "下品道袍", slot: "armor", tier: "l", refineMax: 4, per: "每层+5% 防御", cost: { cult: 200, item: "l_juqi", qty: 1 } },
      l_shield: { name: "下品护盾", slot: "shield", tier: "l", refineMax: 4, per: "每层+6% 减伤", cost: { cult: 200, item: "l_juqi", qty: 1 } },
      m_sword: { name: "中品飞剑", slot: "weapon", tier: "m", refineMax: 12, per: "每层+15% 攻击", cost: { cult: 2000, item: "m_juqi", qty: 1 } },
      m_armor: { name: "中品道袍", slot: "armor", tier: "m", refineMax: 12, per: "每层+10% 防御", cost: { cult: 2000, item: "m_juqi", qty: 1 } },
      m_shield: { name: "中品玄冰盾", slot: "shield", tier: "m", refineMax: 12, per: "每层+12% 减伤", cost: { cult: 2000, item: "m_juqi", qty: 1 } },
      h_shield: { name: "极品玄冰盾", slot: "shield", tier: "h", refineMax: 28, per: "每层+25% 减伤", cost: { cult: 50000, item: "h_juqi", qty: 1 } },
      // v1.4 补齐 h 档：剑（6-2 掉）/ 衣（6-4 掉）；禁制深度与盾同 28 层
      h_sword: { name: "极品破霄剑", slot: "weapon", tier: "h", refineMax: 28, per: "每层+20% 攻击", cost: { cult: 50000, item: "h_juqi", qty: 1 } },
      h_armor: { name: "极品金缕衣", slot: "armor", tier: "h", refineMax: 28, per: "每层+15% 防御", cost: { cult: 50000, item: "h_juqi", qty: 1 } },
      // 仙阶（v1.5）：40 层禁制终局装备线；剑（7-2）/盾（7-4）/衣（7-5）
      x_sword: { name: "仙阶斩星剑", slot: "weapon", tier: "p", refineMax: 40, per: "每层+10% 攻击", cost: { cult: 100000, item: "x_juqi", qty: 1 } },
      x_shield: { name: "仙阶周天星盾", slot: "shield", tier: "p", refineMax: 40, per: "每层+8% 减伤", cost: { cult: 100000, item: "x_juqi", qty: 1 } },
      x_armor: { name: "仙阶星辰衣", slot: "armor", tier: "p", refineMax: 40, per: "每层+7% 防御", cost: { cult: 100000, item: "x_juqi", qty: 1 } }
    },

    // 宗门身份表（策划案 §3.7，v1.2）：待遇=月发灵米份数（亲传=灵石直发 spiritPerMonth）
    // need=晋升条件（realm+layer+contrib）；解锁挂钩：外门→丹铺资格、内门→拍卖行
    sect: {
      ranks: [
        { rank: 0, name: "杂役", rice: 2, need: null },
        { rank: 1, name: "外门", rice: 10, need: { realm: "qi", layer: 6, contrib: 200 } },
        { rank: 2, name: "内门", rice: 50, need: { realm: "zhuji", layer: 1, contrib: 2000 } },
        { rank: 3, name: "亲传", rice: 200, spiritPerMonth: 20000, need: { realm: "jindan", layer: 1, contrib: 20000 } }
      ],
      water: { dailyTrips: 20, cultPerTrip: 3, ricePerDay: 1, contribPerTrip: 30 }, // 挑水日任务（30/趟=600/日）
      combat: 100, // 清关贡献（P0 两源：挑水+清关）
      // 交丹（v1.7 事件化，策划案 §3.7 P1）：丹方产出中 sell>0 的丹 → 贡献（无偿，不进灵石），
      //   rate = sell × 1.2/枚；furnaceBonus = 亲传专属炉炼丹成功率加成（cap 仍 0.95，策划案 §3.7 原文）
      deliver: { mult: 1.2, furnaceBonus: 0.05 },
      // 贡献兑换（v1.7）：贡献 → 消耗品，cost = 贡献/件。红线（三死锁教训）：
      //   单源瓶颈材料禁入（f_xiancao 无市场流通，可换 = 绕过灵田闭环，永久死锁风险）；
      //   费率高于坊市买价（贡献是免费资源，溢价防替代买料），且「兑换→炼丹→交丹」
      //   循环全部负收益（smoke #88 全表校验为防回归闸）。
      trade: {
        f_rice: 80,       // 灵米（月发物，吃 +20% 修为 1h）
        f_herb_mu: 20,    // 青木籽（买 6，溢价 3.3x）
        f_herb_shui: 22,  // 幽水露（买 6，溢价 3.7x）
        f_herb_huo: 35,   // 烈阳花粉（买 8，溢价 4.4x）
        f_herb_jin: 20,   // 精金粉（买 7，溢价 2.9x）
        f_herb_tu: 15     // 黄壤精（买 5，溢价 3x）
      },
      // 宝库（v1.15 玩法A）：贡献 → 高阶物（灵石档+突破丹），按身份 rank 分级解锁（minRank）。
      //   成本=防循环安全价：可交丹项（丹方产出 sell>0）cost 必须 > sell×1.2（交丹返还），封死「兑换→交丹」直环；
      //   非交丹项（灵石档）cost 高于坊市买价（贡献是免费资源，溢价防替代买料）。
      //   红线（沿用 trade 三死锁教训）：单源瓶颈料禁入（f_xiancao 无市场流通，可换=绕过灵田闭环）；
      //   纯玩家动作（auto 不兑换）→ sim 零漂移。smoke #111 全表校验 cost>sell×1.2 为防回归闸。
      //   minRank：0 杂役 / 1 外门 / 2 内门 / 3 亲传。
      treasury: {
        m_spirit:  { cost: 600,    minRank: 1, desc: "中品灵石（买 440）" },
        h_spirit:  { cost: 60000,  minRank: 2, desc: "上品灵石（买 44000）" },
        l_zhuxi:   { cost: 3000,   minRank: 1, desc: "筑基丹（可交丹，交返 2400，成本 3000>2400 封环）" },
        l_jindan:  { cost: 6000,   minRank: 2, desc: "金丹丹（可交丹，交返 4800，成本 6000>4800 封环）" },
        m_yingbian:{ cost: 16000,  minRank: 2, desc: "婴变丹（可交丹，交返 13200，成本 16000>13200 封环）" },
        p_feisheng:{ cost: 150000, minRank: 3, desc: "渡劫飞升丹（可交丹，交返 108000，成本 150000>108000 封环）" },
        p_xianzun: { cost: 700000, minRank: 3, desc: "仙尊丹（可交丹，交返 540000，成本 700000>540000 封环）" }
      },
      // 悬赏任务（v1.16 玩法A）：每日（墙钟跨日）按当前 rank 洗牌取 dailyCount 个，交付 N 件目标物 → 贡献+灵石。
      //   纯玩家动作（auto 不接/不交）→ sim 零漂移；salt 940000 与签缘930000/夜访920000/灵象1000003 错开（G3 可复算）。
      //   红线（沿用宝库死锁教训）：目标物=多源易得（残丹/月发灵米/f·l·m 档丹料），单源瓶颈 f_xiancao 禁入（可交=绕过灵田闭环）。
      quests: {
        dailyCount: 3,
        salt: 940000,
        tiers: [
          { rank: 0, pool: [
            { item: "waste_juqi", qty: 5,   reward: { contrib: 120,  money: 150 } },
            { item: "f_rice",     qty: 3,   reward: { contrib: 80,   money: 80 } },
            { item: "f_herb_mu",  qty: 4,   reward: { contrib: 100,  money: 120 } },
            { item: "f_herb_shui", qty: 4,  reward: { contrib: 100,  money: 120 } }
          ]},
          { rank: 1, pool: [
            { item: "waste_juqi", qty: 15,  reward: { contrib: 320,  money: 400 } },
            { item: "l_juqi",     qty: 3,   reward: { contrib: 400,  money: 300 } },
            { item: "f_herb_huo", qty: 6,   reward: { contrib: 340,  money: 360 } },
            { item: "l_qingling", qty: 2,   reward: { contrib: 420,  money: 320 } }
          ]},
          { rank: 2, pool: [
            { item: "m_juqi",      qty: 3,  reward: { contrib: 1500, money: 3000 } },
            { item: "waste_juqi",  qty: 60, reward: { contrib: 1200, money: 2600 } },
            { item: "m_herb_mu",   qty: 5,  reward: { contrib: 1300, money: 2200 } },
            { item: "m_tongming",  qty: 2,  reward: { contrib: 1600, money: 2800 } }
          ]},
          // O4 数值修正（optimization-analysis-v1.md P1-5，2026-12-02）：rank3 档贡献奖励 ×5 修贡献断流——
          //   旧 6000-15000/日 vs 宝库高阶物 15-70 万贡献，日常买不起任何高阶物；
          //   新 3-7.5 万/单（×3 单/日），对齐宝库中高档（m_yingbian 1.6 万 / h_spirit 6 万 / p_feisheng 15 万）。
          { rank: 3, pool: [
            { item: "h_juqi",      qty: 3,   reward: { contrib: 40000,  money: 30000 } },
            { item: "p_juqi",      qty: 2,   reward: { contrib: 75000, money: 80000 } },
            { item: "waste_juqi",  qty: 250, reward: { contrib: 30000,  money: 20000 } },
            { item: "h_tianxiang", qty: 2,   reward: { contrib: 45000,  money: 36000 } }
          ]}
        ]
      },
      // 任务链（v1.46 E4）：每周一条 5 步材料交付链（ISO 周锚定照 dufa weeklyWeek / combat daozuWeek 惯例，
      //   周一 0:00 本地自然周键）。纯玩家动作（auto 不接/不交，sim 不触发）→ sim 零漂移。
      //   红线（沿用悬赏/宝库）：目标物=多源易得（残丹/l·m·h·p 档丹料/坊市可购），单源瓶颈 f_xiancao 禁入；
      //   价位对标 O4 后悬赏 rank3 基线（材料换贡献远超卖价=官方定位「周期性大额贡献来源」）。
      //   templates=2 条模板按 ISO 周序确定性轮换（weekIdx % templates.length）；bonusContrib=第 5 步交付完的终步加发。
      //   宗门等级：levelStep=每级所需累计贡献（contribTotal 口径，见 systems/sect.js 头注），levelCap 封顶；
      //   levelShopBonus=每级丹铺收入加成（alchemy.shopIncome 乘区，level 0 恒等=零漂移）。
      //   chainTitles=累计完成周数称号阈值（codex.titles 表驱动派生，照 E2 sealRewards 模式）。
      chain: {
        bonusContrib: 50000,
        levelStep: 100000,
        levelCap: 10,
        levelShopBonus: 0.02,
        chainTitles: [
          { weeks: 3, title: "宗门臂膀" },
          { weeks: 10, title: "宗门元老" }
        ],
        templates: [
          [
            { item: "h_juqi",      qty: 5,   contrib: 8000 },
            { item: "waste_juqi",  qty: 50,  contrib: 6000 },
            { item: "m_juqi",      qty: 10,  contrib: 10000 },
            { item: "h_tianxiang", qty: 3,   contrib: 20000 },
            { item: "p_juqi",      qty: 4,   contrib: 50000 }
          ],
          [
            { item: "waste_juqi",  qty: 80,  contrib: 8000 },
            { item: "l_juqi",      qty: 12,  contrib: 6000 },
            { item: "m_spirit",    qty: 8,   contrib: 10000 },
            { item: "h_liuyin",    qty: 3,   contrib: 20000 },
            { item: "p_yeguang",   qty: 3,   contrib: 50000 }
          ]
        ]
      }
    },

    // 灵象 · 坊市情绪事件（v1.7，策划案 §3.3 P1）：每 6h 块 50% 概率出现 2h 买价事件——
    //   A 残丹买价 ×0.7/×1.3（±30% 策划案原数）；B 某档（l/m/h/p）买价 ×0.7/×1.5。
    // 纯时间函数（G3 可复算，相对日程）：blockNo = floor((t-s.t)/periodMs)，
    //   rngStream(seed+1000003+blockNo) 按固定序掷 5 次（有无/类型/档或参/倍率/起点），
    //   无结算状态、无持久化；相对创档 → sim 与离线重放完全确定。
    // 只动买价：sell 价/拍卖出价/auto 卖余量/商誉零影响；sim 走 live price 自动同步。
    mood: {
      periodMs: 6 * HOUR, durMs: 2 * HOUR, chance: 0.5,
      waste: { mults: [0.7, 1.3] },
      tier: { mults: [0.7, 1.5], tiers: ["l", "m", "h", "p"] }
    },

    // 傀儡阵法 · formation（契约 v1.7 批次E，策划案 §3.4 P1）：单选（s.combat.formation，缺省 null=无）。
    // kind=dmg 战斗总伤 / taken 战斗受击 / sell 坊市卖出收入；puppetMin=傀儡等级解锁门槛。
    // 幅度 ±10% 内：不影响 35 关数值锚定（满层仍可清 boss，越级仍必败）；sim 玩家不主动摆阵 → 零漂移。
    formation: {
      atk: { id: "atk", name: "破军攻阵", kind: "dmg", mult: 1.1, puppetMin: 1, desc: "战斗总伤害 +10%" },
      def: { id: "def", name: "镇岳守阵", kind: "taken", mult: 0.9, puppetMin: 5, desc: "战斗受击 -10%" },
      trade: { id: "trade", name: "聚宝商阵", kind: "sell", mult: 1.08, puppetMin: 10, desc: "坊市卖出收入 +8%" }
    },

    // 洞天福地 · grotto（契约 v1.8 批次H，策划案 §3.4 P1）：破关（combat.reward 每次胜利）
    //   chance 概率发现随机洞天，4 选 1 生效 durMs（6h），同时只生效一个，新发现覆盖刷新计时。
    // G3 可复算：rngStream(seed + salt + 累计破关数 count) 固定序掷 2 次（命中/种类）；
    //   只存发生结果（flags.grotto 运行时槽），到期=untilMs 时间戳判定（G.now() 与 sim 同时钟）。
    // sim 玩家（auto 战斗）同口径受益 → 里程碑按 v1.8 sim 基线重锚（契约 §7）。
    grotto: {
      chance: 0.08, durMs: 6 * HOUR, salt: 900000,
      kinds: [
        { id: "yudong", name: "玉洞", kind: "cult", mult: 1.2, desc: "修为速度 ×1.2" },
        { id: "lingmai", name: "灵脉", kind: "basin", mult: 1.2, desc: "深炼盆速 ×1.2" },
        { id: "luquan", name: "露泉", kind: "alc", add: 0.03, desc: "炼丹成功率 +3%" },
        { id: "baodi", name: "宝地", kind: "sell", mult: 1.1, desc: "坊市卖出价 +10%" }
      ]
    },

    // 灵田 · field（契约 v1.3 §4.2）：筑基 1 层解锁；田块 2→6（lv1-5）；
    // 种子=灵石消耗，growMs 时间戳生长（G1 离线共用），收获进包供炼丹。
    // 数值锚点（保守，不破金丹门禁）：青木籽种子 4 → 有效成本 2/株（买价 6 的 3 折，
    //   最高频 f 档料的灵田主源）；幽水露种子 6 → 3/株（5 折）；m 档 ~20/株 vs 买 35-40；
    //   吞吐受限（f 30min/2 株、m 2h/2 株），是丹料的廉价补充口而非主收入——
    //   草药 sell=0 不可变现，价值只在炼丹闭环内。
    field: {
      unlock: { realm: "zhuji", layer: 1 },
      lv: [
        { lv: 1, plots: 2, crops: ["f_herb_mu", "f_herb_shui"], cost: null },
        { lv: 2, plots: 3, crops: ["f_herb_mu", "f_herb_shui"], cost: { money: 3000 } },
        { lv: 3, plots: 4, crops: ["f_herb_mu", "f_herb_shui", "m_herb_huo", "m_herb_shui"], cost: { money: 12000 } },
        { lv: 4, plots: 5, crops: ["f_herb_mu", "f_herb_shui", "m_herb_huo", "m_herb_shui"], cost: { money: 40000 } },
        { lv: 5, plots: 6, crops: ["f_herb_mu", "f_herb_shui", "m_herb_huo", "m_herb_shui"], cost: { money: 120000 } },
        // 仙界篇（v1.5）：lv6 开揽星草（仙尊丹材料，12h/2 株——终局灵田主产出）
        { lv: 6, plots: 7, crops: ["f_herb_mu", "f_herb_shui", "m_herb_huo", "m_herb_shui", "f_xiancao"], cost: { money: 360000 } },
        { lv: 7, plots: 9, crops: ["f_herb_mu", "f_herb_shui", "m_herb_huo", "m_herb_shui", "f_xiancao"], cost: { money: 1080000 } },
        { lv: 8, plots: 10, crops: ["f_herb_mu", "f_herb_shui", "m_herb_huo", "m_herb_shui", "f_xiancao"], cost: { money: 3240000 } },
        // v1.19 T3 扩上限：lv9-10 田块 11/12（MAX_PLOTS 10→12，避免灵田很快开满）
        { lv: 9, plots: 11, crops: ["f_herb_mu", "f_herb_shui", "m_herb_huo", "m_herb_shui", "f_xiancao"], cost: { money: 9720000 } },
        { lv: 10, plots: 12, crops: ["f_herb_mu", "f_herb_shui", "m_herb_huo", "m_herb_shui", "f_xiancao"], cost: { money: 29160000 } }
      ],
      crops: {
        f_herb_mu: { name: "青木籽", seed: 4, growMs: 30 * MIN, yield: 2 },
        f_herb_shui: { name: "幽水露", seed: 6, growMs: 30 * MIN, yield: 2 },
        m_herb_huo: { name: "赤焰花", seed: 40, growMs: 2 * HOUR, yield: 2 },
        m_herb_shui: { name: "寒潭珠", seed: 35, growMs: 2 * HOUR, yield: 2 },
        f_xiancao: { name: "揽星草", seed: 8000, growMs: 12 * HOUR, yield: 2 }
      }
    },

    // 斗法牌局 · dufa（v1.31 B1 战斗核心 → v1.34 B2 全卡表+卡组 / B3 七节点+法宝+事件+速斗+周奖励；设计 v0.2 §4/§5/§6/§9/§11/§16）
    // 牌类 Roguelike（Slay-the-Spire 式精简）。全 62 卡（§5.3 明细全表：基础3 + 攻27 + 防11 + 通11 + 丹10；标题「45」为早期遗留，按明细落地）。
    // 零漂移：全部入口=玩家动作 API（无 onSettle/无 tick 依赖）→ sim 永不触发 → flags.dufa 恒缺省（SAVE_VERSION 恒 4 零 migrator）。
    // rng 惯例：G.rngStream(G.save.seed + salt + seq)，seq 每次取数 +1（与签缘 930000/悬赏 940000 同：seed 双重叠加全库一致）。
    // 卡牌效果=声明式字段（dufa.js applyCard 统一引擎）：
    //   通用 dmg/upDmg/multi/upMulti/block/upBlock/draw/cost ；攻击附带 burn/lowHpBonus/lowHpFrac/enemyAtkDown/selfDmg/stackPerUse/pierce/
    //   ifEnemyBlockBonus/killRefundEnergy/enemyCostUp/stripBlock/stripAllBlock ；防御附带 heal/blockNext/reflect/reflectChance/overflowHeal/
    //   enemyDmgReduce ；神通=buff 字段 energyAdd/drawAdd/atkAdd/blockAdd/immBurn/firstTurnEnergy/atkDrawChance/atkDraw/danCostReduce/
    //   returnEnergyEvery/returnEnergy/intentPeek ；丹符附加 immuneBigHit/skipEnemyTurn/reviveOnce/upgradeRandomHand/atkMult/blockMult/selfDmgTurn。
    //   人机无「敌护体/敌出牌」，故 pierce/stripBlock/stripAllBlock/ifEnemyBlockBonus/enemyCostUp/intentPeek 为语义占位（PVP B5 生效）。
    //   PVP(B5) 实际语义：pierce/stripBlock/stripAllBlock/ifEnemyBlockBonus 在对局中已生效（拆入 turn 帧 pendingPierce/
    //   pendingStrip/pendingStripAll/读 peer.block 加伤，由对端本地权威结算）；enemyCostUp/intentPeek 及其余敌意图类
    //   字段（enemyAtkDown/enemyDmgReduce/skipEnemyTurn）PVP 对局内全部无效跳过（人机局照旧）。
    // 稀有度 5 档 rt：base/fan(凡)/ling(灵)/zhen(真)/xian(仙)/shen(神)；流派亲和 aff：jian(剑修)/dan(丹修)/fu(符修)/base(通用)。
    // 升级=局内临时（香火 凡→灵15/灵→真30/真→仙60，基础15；无显式 upDmg/upBlock 时按基础×0.3/档线性，最高升至仙）。卡组=meta 持久构筑（三选一/卡包跨局保留）。
    dufa: {
      salt: 960000,
      // 玩家：心火(HP) 108 + 道行 8/级（B4 道行 0-20）；灵气 3/回合；回合开始补抽至 5 张；手牌上限 7
      hpBase: 108, hpPerMeta: 8, energy: 3, handSize: 5, handMax: 7,
      deckMax: 30,
      // 稀有度表（卡包权重 §5.2 / 名称 / 卡面色 §15）
      rarityOrder: ["base", "fan", "ling", "zhen", "xian", "shen"],
      rarityName: { base: "基础", fan: "凡符", ling: "灵符", zhen: "真符", xian: "仙符", shen: "神符" },
      rarityColor: { base: "#8a8f7a", fan: "#7d9b6a", ling: "#4a69bd", zhen: "#c9a227", xian: "#7d3c98", shen: "#c0392b" },
      packRarity: [["fan", 0.6], ["ling", 0.28], ["zhen", 0.1], ["xian", 0.015], ["shen", 0.005]],
      // 升级（局内香火，§5.4）：从当前档升一档成本（仙/神=max 不可升）；无显式 up 值按基础×0.3/档
      upCost: { base: 15, fan: 15, ling: 30, zhen: 60 },
      upDmgScale: 0.3, upBlockScale: 0.3, maxTier: "xian",
      // 卡池（62 张，单点可调）。desc=玩家可见文案（无 emoji）。
      cards: {
        // —— 基础 3（起手各 3 张，不可移除；可局内升 1 档） ——
        lingji:     { id: "lingji", name: "灵击", ty: "atk", rt: "base", aff: "base", cost: 1, dmg: 6, upDmg: 8, desc: "造成 6 点伤害（升级 8）" },
        hutu:       { id: "hutu", name: "护体", ty: "def", rt: "base", aff: "base", cost: 1, block: 6, upBlock: 9, desc: "获得 6 点护体（升级 9）" },
        ningshen:   { id: "ningshen", name: "凝神", ty: "util", rt: "base", aff: "base", cost: 0, draw: 1, desc: "抽 1 张牌" },
        // —— 攻击符·凡（12） ——
        leiji:      { id: "leiji", name: "雷击", ty: "atk", rt: "fan", aff: "jian", cost: 1, dmg: 9, desc: "造成 9 点伤害" },
        jianqi:     { id: "jianqi", name: "剑气", ty: "atk", rt: "fan", aff: "jian", cost: 2, dmg: 14, desc: "造成 14 点伤害" },
        lianhuanlei:{ id: "lianhuanlei", name: "连环雷", ty: "atk", rt: "fan", aff: "jian", cost: 1, dmg: 3, multi: 3, desc: "造成 3 点伤害 ×3" },
        hufu:       { id: "hufu", name: "火符", ty: "atk", rt: "fan", aff: "fu", cost: 2, dmg: 10, burn: 2, desc: "造成 10 点伤害并施加 2 灼烧" },
        biling:     { id: "biling", name: "冰绫", ty: "atk", rt: "fan", aff: "fu", cost: 1, dmg: 5, enemyAtkDown: 2, desc: "造成 5 点伤害，本敌攻击 -2" },
        jianfulian: { id: "jianfulian", name: "剑符连", ty: "atk", rt: "fan", aff: "jian", cost: 1, dmg: 4, multi: 2, upMulti: 3, desc: "造成 4 点伤害 ×2（升级 ×3）" },
        shanyue:    { id: "shanyue", name: "山岳压顶", ty: "atk", rt: "fan", aff: "jian", cost: 3, dmg: 22, desc: "造成 22 点伤害" },
        fengren:    { id: "fengren", name: "风刃", ty: "atk", rt: "fan", aff: "jian", cost: 1, dmg: 6, drawChance: 0.3, draw: 1, desc: "造成 6 点伤害，30% 抽 1 张牌" },
        yanfu:      { id: "yanfu", name: "焰符", ty: "atk", rt: "fan", aff: "fu", cost: 2, dmg: 8, burn: 3, desc: "造成 8 点伤害并施加 3 灼烧" },
        zhuixingjian:{ id: "zhuixingjian", name: "坠星剑", ty: "atk", rt: "fan", aff: "jian", cost: 4, dmg: 30, desc: "造成 30 点伤害" },
        jianyi:     { id: "jianyi", name: "剑意", ty: "atk", rt: "fan", aff: "jian", cost: 1, dmg: 7, lowHpBonus: 7, lowHpFrac: 0.3, desc: "造成 7 点伤害，心火低于 30% 时追加 7 点" },
        pojiashi:   { id: "pojiashi", name: "破甲矢", ty: "atk", rt: "fan", aff: "jian", cost: 2, dmg: 11, pierce: 11, desc: "11 点穿透伤害（无视护体）" },
        // —— 攻击符·灵（6） ——
        reliehuo:   { id: "reliehuo", name: "烈日火", ty: "atk", rt: "ling", aff: "fu", cost: 3, dmg: 18, burn: 4, desc: "造成 18 点伤害并施加 4 灼烧" },
        dahuangjiandao:{ id: "dahuangjiandao", name: "大荒剑道", ty: "atk", rt: "ling", aff: "jian", cost: 4, dmg: 40, pierce: 12, desc: "28 点伤害 + 12 点穿透（无视护体）" },
        wuxinglunzhuan:{ id: "wuxinglunzhuan", name: "五行轮转", ty: "atk", rt: "ling", aff: "jian", cost: 2, dmg: 8, block: 8, desc: "造成 8 点伤害并获得 8 点护体" },
        youmingsuo: { id: "youmingsuo", name: "幽冥索", ty: "atk", rt: "ling", aff: "jian", cost: 2, dmg: 14, enemyCostUp: 1, desc: "造成 14 点伤害，敌下回合首张牌费用 +1" },
        leichi:     { id: "leichi", name: "雷池", ty: "atk", rt: "ling", aff: "fu", cost: 3, dmg: 12, multi: 2, desc: "造成 12 点伤害 ×2" },
        zhanxianjian:{ id: "zhanxianjian", name: "斩仙剑", ty: "atk", rt: "ling", aff: "jian", cost: 3, dmg: 24, ifEnemyBlockBonus: 10, desc: "造成 24 点伤害，敌有护体时追加 10 点" },
        // —— 攻击符·真（4） ——
        tiangangjianqi:{ id: "tiangangjianqi", name: "天罡剑气", ty: "atk", rt: "zhen", aff: "jian", cost: 3, dmg: 30, desc: "造成 30 点伤害" },
        fentian:    { id: "fentian", name: "焚天", ty: "atk", rt: "zhen", aff: "fu", cost: 4, dmg: 45, desc: "造成 45 点伤害" },
        jianyu:     { id: "jianyu", name: "剑雨", ty: "atk", rt: "zhen", aff: "jian", cost: 2, dmg: 10, multi: 3, desc: "造成 10 点伤害 ×3" },
        pawang:     { id: "pawang", name: "破妄", ty: "atk", rt: "zhen", aff: "jian", cost: 1, dmg: 8, stripBlock: 2, desc: "造成 8 点伤害，移除敌 2 点护体" },
        // —— 攻击符·仙（3） ——
        hundunjian: { id: "hundunjian", name: "混沌剑", ty: "atk", rt: "xian", aff: "jian", cost: 4, dmg: 60, desc: "造成 60 点伤害" },
        jianlai:    { id: "jianlai", name: "剑来", ty: "atk", rt: "xian", aff: "jian", cost: 2, dmg: 20, stackPerUse: 5, desc: "造成 20 点伤害，本敌每用 1 次追加 5 点" },
        mieshi:     { id: "mieshi", name: "灭世", ty: "atk", rt: "xian", aff: "jian", cost: 5, dmg: 100, desc: "造成 100 点伤害" },
        // —— 攻击符·神（2，仅道行20/Boss 掉） ——
        zhigaojiandao:{ id: "zhigaojiandao", name: "至高剑道", ty: "atk", rt: "shen", aff: "jian", cost: 5, dmg: 99, stripAllBlock: true, desc: "造成 99 点伤害并清除敌全部护体" },
        yijianpowanfa:{ id: "yijianpowanfa", name: "一剑破万法", ty: "atk", rt: "shen", aff: "jian", cost: 3, dmg: 30, multi: 2, killRefundEnergy: true, desc: "造成 30 点伤害 ×2，击杀则本回合灵气全返" },
        // —— 防御符·凡（5） ——
        jinzong:    { id: "jinzong", name: "金钟", ty: "def", rt: "fan", aff: "fu", cost: 1, block: 8, desc: "获得 8 点护体" },
        diqiang:    { id: "diqiang", name: "地墙", ty: "def", rt: "fan", aff: "fu", cost: 2, block: 15, desc: "获得 15 点护体" },
        wudun:      { id: "wudun", name: "雾遁", ty: "def", rt: "fan", aff: "fu", cost: 1, block: 5, draw: 1, desc: "获得 5 点护体并抽 1 张牌" },
        jingying:   { id: "jingying", name: "镜影", ty: "def", rt: "fan", aff: "fu", cost: 2, block: 10, reflectChance: 0.3, reflect: 10, desc: "获得 10 点护体，30% 反弹 10 点" },
        guike:      { id: "guike", name: "龟壳", ty: "def", rt: "fan", aff: "fu", cost: 1, block: 7, blockNext: 4, desc: "获得 7 点护体，下回合开始再 +4" },
        // —— 防御符·灵（3） ——
        jingangzhao:{ id: "jingangzhao", name: "金刚罩", ty: "def", rt: "ling", aff: "fu", cost: 1, block: 12, desc: "获得 12 点护体" },
        xuanwudun:  { id: "xuanwudun", name: "玄武盾", ty: "def", rt: "ling", aff: "fu", cost: 2, block: 18, reflect: 5, desc: "获得 18 点护体并反弹 5 点" },
        huichunzhen:{ id: "huichunzhen", name: "回春阵", ty: "def", rt: "ling", aff: "fu", cost: 2, block: 10, heal: 6, desc: "获得 10 点护体并回复 6 心火" },
        // —— 防御符·真（2） ——
        bumiejinsen:{ id: "bumiejinsen", name: "不灭金身", ty: "def", rt: "zhen", aff: "fu", cost: 3, block: 25, overflowHeal: true, desc: "获得 25 点护体，未消耗护体转回心火" },
        shanbeng:   { id: "shanbeng", name: "山崩地陷", ty: "def", rt: "zhen", aff: "fu", cost: 3, block: 20, enemyAtkDown: 4, desc: "获得 20 点护体，本敌下回合攻 -4" },
        // —— 防御符·仙（1） ——
        taixujing:  { id: "taixujing", name: "太虚镜", ty: "def", rt: "xian", aff: "fu", cost: 2, block: 20, enemyDmgReduce: 0.15, desc: "获得 20 点护体，本敌意图伤害 -15%" },
        // —— 神通·凡（3） ——
        linghai:    { id: "linghai", name: "灵海", ty: "util", rt: "fan", aff: "dan", cost: 1, energyAdd: 1, desc: "本局灵气上限 +1" },
        huiyan:     { id: "huiyan", name: "慧眼", ty: "util", rt: "fan", aff: "fu", cost: 1, drawAdd: 1, desc: "本局每回合补抽 +1" },
        jianxin:    { id: "jianxin", name: "剑心", ty: "util", rt: "fan", aff: "jian", cost: 1, atkAdd: 2, desc: "本局所有攻击 +2" },
        // —— 神通·灵（3） ——
        yugu:       { id: "yugu", name: "玉骨", ty: "util", rt: "ling", aff: "fu", cost: 1, blockAdd: 2, desc: "本局所有护体 +2" },
        jingxin:    { id: "jingxin", name: "静心", ty: "util", rt: "ling", aff: "fu", cost: 1, immBurn: true, desc: "本局免疫灼烧" },
        guanlan:    { id: "guanlan", name: "观澜", ty: "util", rt: "ling", aff: "fu", cost: 1, intentPeek: 2, desc: "本局预知敌后续意图" },
        // —— 神通·真（3） ——
        zhoutian:   { id: "zhoutian", name: "周天", ty: "util", rt: "zhen", aff: "jian", cost: 1, firstTurnEnergy: 1, desc: "每场战斗首回合灵气 +1" },
        jianzha:    { id: "jianzha", name: "剑冢", ty: "util", rt: "zhen", aff: "jian", cost: 1, atkDrawChance: 0.1, atkDraw: 1, desc: "出攻击牌 10% 再抽 1" },
        danxin:     { id: "danxin", name: "丹心", ty: "util", rt: "zhen", aff: "dan", cost: 1, danCostReduce: 1, desc: "丹符费用 -1（最低 0）" },
        // —— 神通·仙（2） ——
        dadouxingchu:{ id: "dadouxingchu", name: "大道雏形", ty: "util", rt: "xian", aff: "base", cost: 1, energyAdd: 1, drawAdd: 1, desc: "本局灵气上限 +1 且补抽 +1" },
        wanfaguiyi: { id: "wanfaguiyi", name: "万法归一", ty: "util", rt: "xian", aff: "base", cost: 1, returnEnergyEvery: 4, returnEnergy: 1, desc: "每打出 4 张牌回 1 灵气" },
        // —— 丹符·灵（3） ——
        damieshengdan:{ id: "damieshengdan", name: "大灭生丹", ty: "dan", rt: "ling", aff: "dan", cost: 3, dmg: 25, block: 12, desc: "造成 25 点伤害并获得 12 点护体" },
        jiuzhuanhuandongan:{ id: "jiuzhuanhuandongan", name: "九转还魂丹", ty: "dan", rt: "ling", aff: "dan", cost: 2, heal: 15, desc: "回复 15 心火" },
        jinsenden:  { id: "jinsenden", name: "金身丹", ty: "dan", rt: "ling", aff: "dan", cost: 3, immuneBigHit: 15, desc: "本场免疫一次 ≥15 的伤害" },
        // —— 丹符·真（3） ——
        yunxingdan: { id: "yunxingdan", name: "陨星丹", ty: "dan", rt: "zhen", aff: "dan", cost: 3, dmg: 40, desc: "造成 40 点伤害" },
        yinyangdan: { id: "yinyangdan", name: "阴阳丹", ty: "dan", rt: "zhen", aff: "dan", cost: 2, dmg: 20, selfDmg: 5, desc: "造成 20 点伤害，自损 5 心火" },
        dinghaidan: { id: "dinghaidan", name: "定海丹", ty: "dan", rt: "zhen", aff: "dan", cost: 2, skipEnemyTurn: true, block: 20, desc: "敌本回合意图作废并获得 20 点护体" },
        // —— 丹符·仙（3） ——
        qiankundan: { id: "qiankundan", name: "乾坤丹", ty: "dan", rt: "xian", aff: "dan", cost: 4, dmg: 50, block: 30, desc: "造成 50 点伤害并获得 30 点护体" },
        lunhuidan:  { id: "lunhuidan", name: "轮回丹", ty: "dan", rt: "xian", aff: "dan", cost: 2, reviveOnce: true, desc: "心火归零时免死一次（每局 1 次）" },
        xisuidan:   { id: "xisuidan", name: "洗髓丹", ty: "dan", rt: "xian", aff: "dan", cost: 3, upgradeRandomHand: 1, desc: "随机 1 张手牌升 1 档" },
        // —— 丹符·神（1） ——
        zuohaodan:  { id: "zuohaodan", name: "造化丹", ty: "dan", rt: "shen", aff: "dan", cost: 2, atkMult: 2, blockMult: 2, selfDmgTurn: 4, desc: "本敌攻击与护体 ×2，每回合自损 4" }
      },
      // 3 流派起始卡组（§5.4，道行解锁：剑修0/符修4/丹修8；MVP 道行冻结 0 仅剑修可用）。卡组=基础9+流派卡。
      starterDecks: {
        jian: { id: "jian", name: "剑修", lvl: 0, cards: [
          { id: "lingji", n: 3 }, { id: "hutu", n: 3 }, { id: "ningshen", n: 3 },
          { id: "jianqi", n: 1 }, { id: "fengren", n: 1 }, { id: "jianyi", n: 1 }, { id: "jinzong", n: 1 }, { id: "jianxin", n: 1 }
        ]},
        fu: { id: "fu", name: "符修", lvl: 4, cards: [
          { id: "lingji", n: 3 }, { id: "hutu", n: 3 }, { id: "ningshen", n: 3 },
          { id: "hufu", n: 1 }, { id: "biling", n: 1 }, { id: "jinzong", n: 1 }, { id: "wudun", n: 1 }, { id: "jingxin", n: 1 }
        ]},
        dan: { id: "dan", name: "丹修", lvl: 8, cards: [
          { id: "lingji", n: 3 }, { id: "hutu", n: 3 }, { id: "ningshen", n: 3 },
          { id: "huichunzhen", n: 1 }, { id: "jiuzhuanhuandongan", n: 1 }, { id: "damieshengdan", n: 1 }, { id: "linghai", n: 1 }
        ]}
      },
      // 剑修卡组平铺（B1 兼容别名=starterDecks.jian.cards）
      starterDeck: [
        { id: "lingji", n: 3 }, { id: "hutu", n: 3 }, { id: "ningshen", n: 3 },
        { id: "jianqi", n: 1 }, { id: "fengren", n: 1 }, { id: "jianyi", n: 1 }, { id: "jinzong", n: 1 }, { id: "jianxin", n: 1 }
      ],
      // 5 怪（设计 §16.6 锚点）：intents 循环（数字=伤害 / "buff"=后续攻击+2 / "charge"=下次攻击×1.6）；
      //   burn=每回合开始对玩家造成 N 点灼伤（火妖特质）；境界缩放 hp×(1+0.35R+0.04L) / 攻击×(1+0.25R+0.02L)（R=境界序号 炼气0，L=层 1 起）。
      monsters: {
        yeyao:  { id: "yeyao", name: "野妖", hp: 36, atk: 5, intents: [5, 8] },
        guyao:  { id: "guyao", name: "骨妖", hp: 48, atk: 7, intents: [7, 11] },
        huoyao: { id: "huoyao", name: "火妖", hp: 42, atk: 6, burn: 1, intents: [6, 9, "buff"] },
        xinmo:  { id: "xinmo", name: "心魔", hp: 64, atk: 8, intents: [8, 12, "charge"] },
        zhenmo: { id: "zhenmo", name: "镇魔主将", hp: 120, atk: 12, intents: [12, 18, "charge"] }
      },
      // 妖祟池（弱→强序）：教学节点 1-2 取前 2（野妖/骨妖），节点 5 取骨妖/火妖
      demonPool: ["yeyao", "guyao", "huoyao"],
      scale: { hpR: 0.35, hpL: 0.04, atkR: 0.25, atkL: 0.02 },
      // 入场费 ×2^R（炼气 300 / 筑基 600 / 金丹 1200…），失败不退
      entry: { full: 300, quick: 100 },
      // 节点结构（§4.2）：full 7 节点 / quick 速斗 3 节点。demon 由 rng 定妖祟变体，event 由 rng 定事件
      nodes: { full: ["demon", "demon", "demon", "xinmo", "demon", "event", "boss"], quick: ["demon", "demon", "xinmo"] },
      // 每节点香火产出（§6.1）：妖祟8 / 心魔15 / 主将25
      incense: { demon: 8, xinmo: 15, boss: 25 },
      // 事件（§9，节点6 三选一，各 2 选项；fx=引擎执行键）
      events: {
        gumiao: { id: "gumiao", name: "古庙", opts: [
          { id: "a", label: "上香祈福：心火 +20", fx: "heal", v: 20 },
          { id: "b", label: "抄经悟道：香火 +15", fx: "incense", v: 15 }
        ]},
        xinmojing: { id: "xinmojing", name: "心魔镜", opts: [
          { id: "a", label: "直面心魔：预知 Boss 完整意图", fx: "peekBoss", v: 1 },
          { id: "b", label: "以血为祭：自损 10 心火，重 roll 1 件法宝", fx: "rerollRelic", v: 10 }
        ]},
        feidong: { id: "feidong", name: "废洞", opts: [
          { id: "a", label: "付 10 香火搏机缘：50% 得真符 / 50% 心火 -5", fx: "gamble", v: 10 },
          { id: "b", label: "见好就收：得 5 灵石", fx: "money", v: 5 }
        ]}
      },
      // 法宝（§11，v1 核心 12 件；fx=引擎执行键，其余 18 件 B3 补）
      relics: {
        jianggu:   { id: "jianggu", name: "剑骨", fx: "atkCardDmg", v: 2, desc: "攻击牌伤害 +2" },
        yawan:     { id: "yawan", name: "玉碗", fx: "turnStartBlock", v: 5, desc: "每回合开始 +5 护体" },
        lingling:  { id: "lingling", name: "灵铃", fx: "hpMaxAdd", v: 10, desc: "心火上限 +10" },
        daoju:     { id: "daoju", name: "道珠", fx: "firstTurnEnergy", v: 1, desc: "每场战斗首回合 +1 灵气" },
        xianglu:   { id: "xianglu", name: "香炉", fx: "incenseMult", v: 0.2, desc: "香火获取 +20%" },
        fuxia:     { id: "fuxia", name: "符匣", fx: "handMaxAdd", v: 1, desc: "手牌上限 +1" },
        jingxinger:{ id: "jingxinger", name: "镜心", fx: "burnImmune", v: 1, desc: "灼烧免疫" },
        xueyu:     { id: "xueyu", name: "血玉", fx: "lowHpAtkPct", v: 0.2, desc: "心火低于 30% 时攻击 +20%" },
        zhenpan:   { id: "zhenpan", name: "阵盘", fx: "turn5Energy", v: 1, desc: "每场战斗第 5 回合起 +1 灵气" },
        liantai:   { id: "liantai", name: "莲台", fx: "winHeal", v: 5, desc: "每击败 1 敌回复 5 心火" },
        leishu:    { id: "leishu", name: "雷枢", fx: "burnAdd", v: 2, desc: "施加灼烧时灼烧 +2" },
        canjuan:   { id: "canjuan", name: "残卷", fx: "choiceUtil", v: 1, desc: "三选一必出 1 张神通" }
      },
      // 周奖励（§6.4，ISO 周≥3 局立即领，随境界序号 R 成长）：灵石=入场费full×3 / 卡包=1+floor(R/2) / 残丹=min(R,3) / XP（R≥5 时 60）/ R≥5 赠 1 法宝
      weekly: { target: 3, moneyMult: 3, xpBase: 30, xpHigh: 60, xpHighR: 5, relicR: 5 },
      // 结算锚点：赐福局胜（每日首胜）修为=当前层需求×8%×倍率 +灵石=入场费×1.2；
      //   练习局/败/放弃=仅道行 XP（胜 30/败 10/弃 10，败与弃不占赐福额度）
      cultRate: 0.08, moneyBack: 1.2,
      xp: { win: 30, loss: 10, quit: 10 },
      // PVP 联机（B5）：双方本地权威 WS 直连；hp/energy/hand 单点可调；xp=每局固定道行（不核销 daily/不计 weekly）。
      //   端口常量 PVP_PORT=18925 在 launch.py（pywebview http 端口 18923 相邻不冲突）。
      //   comp=后手补偿灵气（P2）：client 收 start 帧起手 +comp（先手 host 恒先出有先手优势，单点可调）。
      pvp: { hp: 120, energy: 3, hand: 5, xp: 10, comp: 1 },
      // 仙魔塔（E1 斗法爬塔，通关 7-5 后后期内容）：无限层。层 L 敌人=妖祟池随机（确定性
      //   rngStream(seed+salt+floor)，独立盐 975000 与局内 rngOf(seq) 分域）；每 bossEvery 层 Boss 变体
      //   （镇魔主将，hp/atk ×bossMult）；层 L 缩放=基础妖模板×(1+growth×(L-1))，塔因子不随境界缩放
      //   （塔自成一界）。结算：死亡/退出同待遇 xp=xpPerFloor×到达层数；meta.towerBest 惰性纪录零迁移；
      //   不扣入场费/不核销 daily/不计 weekly/不进 wins/losses；Boss 层掉法宝（复用 grantRelic，cap 3）。
      //   数值手算依据（目标熟练成型卡组 8-15 层）：道行 L20 玩家 HP 268、真/仙卡组每回合有效输出
      //   45-70；L8 骨妖 hp166 意图 18/28、L10 Boss 镇魔主将 hp747 意图 54/80（蓄力 86）——
      //   持续护体 25/回合 + 治疗有限下约 10-15 层力竭；xpPerFloor=3 → 打 10 层 = 1 局人机胜的 XP。
      tower: { hpGrowth: 0.35, atkGrowth: 0.22, xpPerFloor: 3, bossEvery: 5, bossMult: 1.5, salt: 975000 },
      // B4 道行 meta（设计 v0.2 §8.2/§16.5）：0-20 级，升级消耗 xpBase×N（线性）；每级心火上限+8（hpPerMeta）/
      //   灵石产出+2%（moneyPerMeta，settle 赐福灵石与 claimWeekly 灵石乘区）；解锁符修4/丹修8（starterDecks lvl）。
      //   xpBase=40 为校准值（优化报告 O0）：原设计 100×N 使 L8 丹修=120 胜不可达；40×N → L4≈13 胜 / L8≈48 胜 / L20 累计 8400XP。
      //   转世保留 meta 整槽（reborn.js）。
      meta: { maxLvl: 20, xpBase: 40, moneyPerMeta: 0.02 }
    }
  };
});
