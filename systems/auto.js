// 深炼盆 · auto 一键托管（放置核心）
// 状态存 flags.auto 运行时槽（契约 §3.2 flags 通用槽，不动 schema）：
//   { on, market, basin, alchemy, combat, refine, lastFightT }
// 挂在 onSettle 上（G1 时间戳差值结算钩子）→ 离线同样自动运转
// 本系统必须最后注册（index.html 里 systems 末位），每趟结算顺序：
//   autoAlchemy → autoBasin → autoMarket → autoCombat → autoRefine →（v1.32）
//   autoDaily → autoDufa → autoQuest → autoRetreat → autoInvasion → autoFortune
//   → autoBody → autoBeast → autoWuxing → autoHeritage →（v1.33）autoBreakthrough
// v1.33 自动突破+渡天劫（操作简化，越简单越好）：托管开+筑基1 起（canUse 分级门控，炼气首突破
//   保留手动教学）满层有丹自动 breakthrough(resist 安全默认)+脚本连点渡天劫。首行 G.__sim 门控
//   （sim 走自己的 tryBreakthrough）→ flags.trib 结构零漂移。
//   v1.40（E5-C）：心魔劫按「心魔印策略」第 7 拨盘自动应对（默认 resist=恒正抗现行为；
//   break/swallow 托管自择）；玩家手动抢跑三选仍优先。
// v1.35 六类策略拨盘（focus/tempo/spend/risk/stuck/swap）+ 2 新子项（puppet/buyMat）：
//   - 拨盘存 flags.auto（惰性槽），中档默认=现行为（balanced/steady/standard/standard/auto/best）
//     → 存量档/sim 零漂移（sim 存档无拨盘键 → policy() 恒落默认 = 旧常量/旧分支）；
//     非中档映射具体机制（eff* 助手 + 各 autoX 内门控），不同配置 → 收益/速度/损耗/推进路线分化
// v1.40 第 7 拨盘（E5-C）：hdMode 心魔印策略（resist 默认=现行为零漂移，break/swallow 托管自择）
//   + 巡猎子开关 hunt（默认关，E5-A——sim 玩家模型不巡猎，默认档保零漂移）
//   - puppet/buyMat 首行 G.__sim 门控（sim 走 playerAct 自己的 buyPillMats/buyRefineMats/puppetUp）
//   - 拨盘只在实机生效；改拨盘不改 demandCaps/sellSurplus 共享算法本体（focus 修正为后处理）
// 规则要点：
//   - 自动炼丹：优先下境界突破丹（满层且缺）→ 否则最高品级有材料方；job 打 auto:true 标记
//   - 自动放盆：空槽放最高品阶可炼物品全量
//   - 自动买卖：卖可卖物 + 超需求卖余量（sellSurplus 开=保护集只留需求上限 demandCaps，超出卖；
//     关=保护集永不卖的旧语义）+ 囤残丹（cap 50，留 300 底金）
//   - 自动战斗：30s/关节奏（lastFightT 计时，离线 catch-up 连清，败停，conquered 跳过防终关重发）
//   - 自动挑水（v1.2，默认关）：每日挑水日任务自动打满（教学玩法默认手动）
//   - 自动灵田（v1.3，默认关）：收成熟作物 + 空田补种（品阶高优先，同阶种子便宜优先）
//   - 自动穿装炼化：空槽或更高品阶自动穿，refine 循环至满/缺料
//   - v1.32 扩覆盖：10 新子项（daily/dufa/quest/retreat/invasion/fortune/body/beast/wuxing/heritage）
//     + 3 数值参数（reserve/wasteCap/fightEvery，默认=旧常量 → sim 恒等）。
//     ⚠️ sim.js 会 Auto.setOn(true) 并跑本 onSettle → 每个新 autoX 首行 G.__sim 显式门控早退
//     （invasion/fortune/retreat/heritage/dufa 既有惯例），结构性零漂移，sim.js 零改动。
// v1.37 托管补漏 3 新子项（rice/auction/sprint，全部默认开）：
//   - autoRice：非满层+无灵米 buff 时自动吃灵米（1h +20% 修为，防叠浪费）
//   - autoAuction：高价余量（sell≥1000 且 autoMarket 可卖口径）改挂拍卖行（挂价=基础卖价×1.3，
//     出价 sell×0.7~1.8 期望 1.25×→1.3 守高价；到期退件回包，下趟 autoMarket 照常直卖零损耗）
//   - autoSprint：risk=bold 才自动冲脉（standard 默认不冲=行为不变），付得起（留底金）才冲
//   - 三函数首行 G.__sim 门控（autoRice 改修为轨迹 / autoAuction 改收入时序数值 / autoSprint 改
//     修为消耗+建 flags.sprint 槽，任一不门控 → 30 天基线漂移；v1.32/v1.35 铁律）
//   - 档位：consts.autoUnlock 未登记的新键用 UNLOCK_FALLBACK 兜底表（不改 data/tables.js）
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameAuto = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var Basin = (typeof window !== "undefined") ? window.XGameBasin : require("./basin.js");
  var Market = (typeof window !== "undefined") ? window.XGameMarket : require("./market.js");
  var A = (typeof window !== "undefined") ? window.XGameAlchemy : require("./alchemy.js");
  var Combat = (typeof window !== "undefined") ? window.XGameCombat : require("./combat.js");
  var Equip = (typeof window !== "undefined") ? window.XGameEquipment : require("./equipment.js");
  var Sect = (typeof window !== "undefined") ? window.XGameSect : require("./sect.js");
  var Field = (typeof window !== "undefined") ? window.XGameField : require("./field.js");
  var Cult = (typeof window !== "undefined") ? window.XGameCultivate : require("./cultivate.js"); // v1.33 自动突破+渡天劫（cultivate.js 早于 auto 加载，无环依赖）
  // v1.32：新覆盖的 9 系统引用（auto 仍最后注册，window 引用安全；node 走 require）
  var Daily = (typeof window !== "undefined") ? window.XGameDaily : require("./daily.js");
  var Dufa = (typeof window !== "undefined") ? window.XGameDufa : require("./dufa.js");
  var Fortune = (typeof window !== "undefined") ? window.XGameFortune : require("./fortune.js");
  var Retreat = (typeof window !== "undefined") ? window.XGameRetreat : require("./retreat.js");
  var Invasion = (typeof window !== "undefined") ? window.XGameInvasion : require("./invasion.js");
  var Body = (typeof window !== "undefined") ? window.XGameBody : require("./body.js");
  var Beast = (typeof window !== "undefined") ? window.XGameBeast : require("./beast.js");
  var Wuxing = (typeof window !== "undefined") ? window.XGameWuxing : require("./wuxing.js");
  var Heritage = (typeof window !== "undefined") ? window.XGameHeritage : require("./heritage.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var DEF = {
    on: false, market: true, basin: true, alchemy: true, combat: true, refine: true,
    sellSurplus: true, water: false, field: false, lastFightT: 0,
    // v1.32 新子开关（默认值=策划定稿：正 EV 开 / 风险项关 / 教学玩法关）
    daily: true, dufa: true, quest: true, retreat: true, invasion: true,
    fortune: false, body: true, beast: true, wuxing: true, heritage: true,
    // v1.32 数值参数（默认=旧常量 → 存量档/sim 行为恒等；setParam 带 clamp）
    reserve: 300, wasteCap: 50, fightEvery: 30e3,
    // v1.35 六类策略拨盘（中档默认=现行为 → 零漂移；setPolicy 校验选项；stuckT=卡关计时运行时槽）
    focus: "balanced", tempo: "steady", spend: "standard", risk: "standard",
    stuck: "auto", swap: "best", stuckT: 0,
    // v1.35 新子项（正 EV 默认开；首行 G.__sim 门控 → sim 零漂移）
    puppet: true, buyMat: true,
    // v1.37 托管补漏 3 新子项（正 EV 默认开；首行 G.__sim 门控 → sim 零漂移）
    rice: true, auction: true, sprint: true,
    // v1.40 仙界巡猎（E5-A）：conquered 后自动重刷终关拿 10% 折算收入（默认关——
    //   sim 零漂移关键：默认开会把终局收入放大击穿 30 天基线；sim 玩家模型不巡猎）
    hunt: false,
    // v1.40 心魔印策略（E5-C，第 7 拨盘）：resist=现行为零漂移；break/swallow 托管自择
    hdMode: "resist"
  };
  var KEYS = ["market", "basin", "alchemy", "combat", "refine", "sellSurplus", "water", "field",
    "daily", "dufa", "quest", "retreat", "invasion", "fortune", "body", "beast", "wuxing", "heritage",
    "puppet", "buyMat", "rice", "auction", "sprint", "hunt"];
  // v1.32 参数表（key, min, max, 说明）——UI 参数面板同源
  var PARAMS = [
    ["reserve", 0, 5000, "囤货保留底金（灵石）"],
    ["wasteCap", 0, 200, "残丹囤积上限（个）"],
    ["fightEvery", 10e3, 60e3, "自动战斗间隔（毫秒）"]
  ];
  // v1.35 六类策略拨盘（UI 策略面板同源）：行 = [key, 名, 选项 [值, 中文]]
  // 机制映射（中档=现行为；非中档在实机生效，sim 恒落中档 → 零漂移）：
  //   focus  目标优先级：balanced 均衡 / progress 进度优先（满层暂停炼化省修+买料不停）/
  //          economy 经济优先（常停扩展性支出+需求上限减半多卖变现+不买料）/
  //          equipment 装备优先（常停扩展性支出+炼化料需求上限×2+补买炼化料）
  //   tempo  行动节奏：brisk 紧凑（战斗间隔×0.5）/ steady 稳健 / leisure 悠闲（间隔×2+每槽每趟炼化≤1 层）
  //   spend  资源使用：hoard 攒钱（底金×3/囤丹×3+现金低停扩展支出）/ standard / burn 烧钱（底金×0.3/囤丹×0.4）
  //   risk   风险承受：cautious 谨慎（斗法/签缘强制不碰）/ standard / bold 激进（斗法签缘强制开+夜访迎战+观潮浅观押注）
  //   stuck  战斗撤退：auto 自动暂停 / grind 硬刷（卡关时暂停扩展支出集中资源+战斗间隔减半）/
  //          hold 收手（卡关时斗法/签缘/闭关不开新局）
  //   swap   装备更换：best 就高换（高品阶自动穿=现行为）/ deep 深算换（同品阶品质更高且当前禁制≤3 层才换）/ hold 不换
  var POLICIES = [
    ["focus", "目标优先级", [["balanced", "均衡"], ["progress", "进度优先"], ["economy", "经济优先"], ["equipment", "装备优先"]],
      "均衡=默认；进度优先=满层暂停炼化省修为冲突破+补买突破丹料；经济优先=停支线支出、少留料多卖变现；装备优先=停支线支出、炼化料囤×2+补买炼化料"],
    ["tempo", "行动节奏", [["brisk", "紧凑"], ["steady", "稳健"], ["leisure", "悠闲"]],
      "紧凑=战斗间隔减半清图更快；稳健=默认；悠闲=间隔加倍+每槽每趟炼化至多 1 层（少扣修为，突破更早）"],
    ["spend", "资源使用", [["hoard", "攒钱"], ["standard", "标准"], ["burn", "烧钱"]],
      "攒钱=底金×3/囤丹×3，现金低时停支线支出；标准=默认；烧钱=底金×0.3/囤丹×0.4，优先消费换进度"],
    ["risk", "风险承受", [["cautious", "谨慎"], ["standard", "标准"], ["bold", "激进"]],
      "谨慎=斗法/签缘不碰；标准=默认（观潮不押注）；激进=斗法/签缘强制开+夜访迎战（搏 110%）+观潮浅观押注（押 2 万胜 5 万）"],
    ["stuck", "战斗撤退", [["auto", "自动暂停"], ["grind", "硬刷"], ["hold", "收手"]],
      "自动暂停=败停等成长（默认）；硬刷=卡关时停支线支出集中资源破瓶颈+战斗间隔减半；收手=卡关时斗法/签缘/闭关不开新局"],
    ["swap", "装备更换", [["best", "就高换"], ["deep", "深算换"], ["hold", "不换"]],
      "就高换=高品阶自动穿（默认）；深算换=同品阶品质严格更高且当前禁制薄（≤3 层）才换；不换=只炼化已穿件"],
    // v1.40 第 7 拨盘（E5-C）：心魔印策略——托管突破遇天劫的应对方式（resist=现行为零漂移）
    ["hdMode", "心魔印策略", [["resist", "正抗"], ["break", "以煞破魔"], ["swallow", "献祭吞魔"]],
      "正抗=免费安全无印（默认=现行为）；破魔=减 1 波+30% 反噬罚 15% 灵石+成功 +1 印（每印修为 +2%）；吞魔=付 20% 灵石跳劫（无印）"]
  ];
  function policy(key) {
    var def = DEF[key];
    if (typeof def !== "string") return "";
    var st = state();
    var v = st && st[key];
    if (typeof v !== "string") return def;
    for (var i = 0; i < POLICIES.length; i++) {
      if (POLICIES[i][0] !== key) continue;
      for (var j = 0; j < POLICIES[i][2].length; j++) { if (POLICIES[i][2][j][0] === v) return v; }
      return def; // 未知值 → 落默认（零漂移防护）
    }
    return def;
  }
  function setPolicy(key, val) {
    var st = state();
    if (!st) return { ok: false, reason: "无存档" };
    for (var i = 0; i < POLICIES.length; i++) {
      if (POLICIES[i][0] !== key) continue;
      var okv = false;
      for (var j = 0; j < POLICIES[i][2].length; j++) { if (POLICIES[i][2][j][0] === val) { okv = true; break; } }
      if (!okv) return { ok: false, reason: "未知选项" };
      st[key] = val;
      G.saveNow();
      return { ok: true, value: val };
    }
    return { ok: false, reason: "未知拨盘" };
  }
  var TIERS = ["f", "l", "m", "h", "p"];
  var FIGHT_MS = 30e3;    // 自动战斗节奏默认：30s/关（v1.32 参数化 fightEvery，缺省回退此值）
  var WASTE_CAP = 50;     // 残丹囤积上限默认（v1.32 参数化 wasteCap）
  var RESERVE = 300;      // 囤货保留底金默认（v1.32 参数化 reserve）

  // ---------- v1.32 数值参数读取（flags.auto 缺键/非法 → 回退默认常量，存量档零感知） ----------
  function reserve() { var st = state(); var v = st && st.reserve; return (typeof v === "number" && isFinite(v) && v >= 0) ? v : RESERVE; }
  function wasteCap() { var st = state(); var v = st && st.wasteCap; return (typeof v === "number" && isFinite(v) && v >= 0) ? v : WASTE_CAP; }
  function fightEvery() { var st = state(); var v = st && st.fightEvery; return (typeof v === "number" && isFinite(v) && v > 0) ? v : FIGHT_MS; }

  // ---------- v1.35 拨盘 → 机制映射（全默认 = 旧常量/旧分支 → 存量档/sim 零漂移） ----------
  function effReserve() {
    var base = reserve();
    var sp = policy("spend");
    if (sp === "hoard") return Math.round(base * 3);   // 攒钱：底金×3
    if (sp === "burn") return Math.round(base * 0.3);  // 烧钱：底金×0.3（优先消费换进度）
    return base;
  }
  function effWasteCap() {
    var base = wasteCap();
    var sp = policy("spend");
    if (sp === "hoard") return Math.round(base * 3);
    if (sp === "burn") return Math.round(base * 0.4);
    return base;
  }
  function effFightEvery() {
    var base = fightEvery();
    var tp = policy("tempo");
    if (tp === "brisk") return Math.max(1e3, Math.round(base * 0.5)); // 紧凑：间隔减半
    if (tp === "leisure") return Math.round(base * 2);                // 悠闲：间隔加倍
    return base;
  }
  // 卡关判定：autoCombat 败置 stuckT / 胜清 0；2 分钟宽限（短暂波动 ≠ 卡关）
  function isStuck() {
    var st = state();
    if (!st || !st.stuckT) return false;
    return G.now() - st.stuckT >= 2 * 60e3;
  }
  function isFullLayer() {
    var s = G.save;
    if (!s) return false;
    var r = null;
    (T().realm || []).forEach(function (x) { if (x.id === s.player.realm) r = x; });
    return !!(r && s.player.layer >= r.layers);
  }
  function isLowMoney() {
    var s = G.save;
    var r = effReserve();
    return r > 0 && !!s && s.money < r * 8;
  }
  // 扩展性支出暂停（炼体/灵兽/五行/道场——「支线」sink）：
  //   focus=economy/equipment 恒停；focus=progress 满层停（省修为冲突破）；
  //   spend=hoard 现金低停（money<底金×8）；stuck=grind 卡关停（集中资源破瓶颈）
  function skipExpansion() {
    var f = policy("focus");
    if (f === "economy" || f === "equipment") return true;
    if (f === "progress" && isFullLayer()) return true;
    if (policy("spend") === "hoard" && isLowMoney()) return true;
    if (policy("stuck") === "grind" && isStuck()) return true;
    return false;
  }
  function setParam(key, val) {
    var st = state();
    if (!st) return { ok: false, reason: "无存档" };
    var p = null;
    for (var i = 0; i < PARAMS.length; i++) { if (PARAMS[i][0] === key) { p = PARAMS[i]; break; } }
    if (!p) return { ok: false, reason: "未知参数" };
    var v = Math.round(+val);
    if (!isFinite(v)) return { ok: false, reason: "参数值非法" };
    v = Math.max(p[1], Math.min(p[2], v));
    st[key] = v;
    G.saveNow();
    return { ok: true, value: v };
  }

  // ---------- 状态（flags.auto 惰性创建 + 补默认键） ----------
  function state() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.auto || typeof s.flags.auto !== "object") s.flags.auto = {};
    var a = s.flags.auto;
    for (var k in DEF) { if (a[k] == null) a[k] = DEF[k]; }
    return a;
  }

  function setOn(on) {
    var st = state();
    if (!st) return { ok: false, reason: "无存档" };
    st.on = !!on;
    if (st.on && !st.lastFightT) st.lastFightT = G.now(); // 首次启用以当前为基准，不 catch-up
    G.saveNow();
    return { ok: true, on: st.on };
  }

  function set(key, val) {
    var st = state();
    if (!st) return { ok: false, reason: "无存档" };
    if (KEYS.indexOf(key) < 0) return { ok: false, reason: "未知开关" };
    st[key] = !!val;
    G.saveNow();
    return { ok: true };
  }

  // ---------- 分级开放（v1.9 批次L）：托管子项按玩家境界逐步解锁 ----------
  // 门槛表=consts.autoUnlock（唯一数值入口）；「先手动学会这个循环，再交给托管」。
  // 系统级门控在 onSettle：未解锁的子项即使开关为 true 也不执行（总开关状态不一致防护）。
  // UI 同步显示锁定态（ui/auto.js 读 canUse/needText）。sim 玩家 D1 末已炼气12，
  // 各门槛（qi2~qi12/筑基3）在其节奏内逐级放行，30 天基线零漂移（超差只准改表）。
  // v1.37 新子项档位兜底表（consts.autoUnlock 未登记键用此表；不改 data/tables.js，
  // 策划表迁移 autoUnlock 后本表对同键失效——consts 优先。档位 rationale：
  //   rice qi10 = 宗门 qi8 解锁才有灵米来源（挑水/月发）+ 与挑水托管档（qi10）同放行；
  //   auction qi3 = 照自动坊市档（拍卖行本体另需内门身份 Sect.rank≥2，auctionPost 自校验）；
  //   sprint qi6 = 照傀儡/战斗战力线（qi6，付费修为加速属战力成长循环）
  var UNLOCK_FALLBACK = {
    rice:    { realm: "qi", layer: 10, name: "自动灵米" },
    auction: { realm: "qi", layer: 3,  name: "自动拍卖" },
    sprint:  { realm: "qi", layer: 6,  name: "自动冲脉" }
  };
  function canUse(key) {
    var t = T();
    var g = t && t.consts && t.consts.autoUnlock && t.consts.autoUnlock[key];
    if (!g) g = UNLOCK_FALLBACK[key]; // v1.37：新子项兜底档位（老键读 consts 表，行为不变）
    if (!g) return true; // 未登记项不锁（容错）
    var s = G.save;
    if (!s) return false;
    var ri = -1, gi = -1;
    (t.realm || []).forEach(function (r, i) {
      if (r.id === s.player.realm) ri = i;
      if (r.id === g.realm) gi = i;
    });
    if (ri < 0 || gi < 0) return true; // 表损坏不锁（容错偏开放）
    if (ri !== gi) return ri > gi;
    return s.player.layer >= g.layer;
  }
  function needText(key) {
    var t = T();
    var g = t && t.consts && t.consts.autoUnlock && t.consts.autoUnlock[key];
    if (!g) g = UNLOCK_FALLBACK[key]; // v1.37：新子项兜底档位
    if (!g) return "";
    var rn = "";
    (t.realm || []).forEach(function (r) { if (r.id === g.realm) rn = r.name; });
    return rn + " " + g.layer + "层";
  }

  // ---------- 1) 自动炼丹 ----------
  function haveMats(r) {
    var s = G.save;
    for (var k in r.in) { if ((s.inv[k] || 0) < r.in[k]) return false; }
    return true;
  }

  // 选方：优先下境界突破丹（满层且缺丹）→ 否则品级最高（同品级产出卖价高者优先，再按表序）
  function pickRecipe() {
    var s = G.save;
    var rs = A.recipes();
    var idx = -1;
    T().realm.forEach(function (r, i) { if (r.id === s.player.realm) idx = i; });
    if (idx >= 0 && idx < T().realm.length - 1) {
      var cur = T().realm[idx], next = T().realm[idx + 1];
      if (next && next.enterPill && s.player.layer >= cur.layers &&
        (s.inv[next.enterPill.item] || 0) < next.enterPill.qty) {
        for (var i = 0; i < rs.length; i++) {
          if (rs[i].out.item === next.enterPill.item && haveMats(rs[i])) return rs[i];
        }
      }
    }
    var best = null;
    rs.forEach(function (r) {
      if (!haveMats(r)) return;
      if (best) {
        if (r.grade < best.grade) return;
        if (r.grade === best.grade) {
          var sBest = (T().items[best.out.item].sell || 0) * best.out.qty;
          var sNew = (T().items[r.out.item].sell || 0) * r.out.qty;
          if (sNew < sBest) return;
        }
      }
      best = r;
    });
    return best;
  }

  function autoAlchemy() {
    if (A.job()) return null; // 单炉独占
    var r = pickRecipe();
    if (!r) return null;
    var res = A.start(r);
    if (!res.ok) return null;
    G.save.flags.furnace.auto = true; // 自动开的炉打标（UI pill:done 静音用）
    G.saveNow();
    return r.id;
  }

  // ---------- 2) 自动放盆 ----------
  function autoBasin() {
    var s = G.save;
    Basin.ensureSlots();
    var placed = [];
    for (var i = 0; i < s.basin.slots.length; i++) {
      if (s.basin.slots[i]) continue;
      var best = null, bestT = -1;
      Object.keys(s.inv).forEach(function (k) {
        var it = T().items[k];
        if (!it || (s.inv[k] || 0) < 1 || !Basin.canPlace(k)) return;
        var t = TIERS.indexOf(it.tier);
        if (t > bestT || (t === bestT && best && k < best)) { bestT = t; best = k; }
      });
      if (!best) break;
      var qty = s.inv[best];
      var r = Basin.place(i, best, qty); // 全量放入
      if (r.ok) placed.push({ slot: i, item: best, qty: qty });
    }
    return placed.length ? { placed: placed } : null;
  }

  // ---------- 3) 自动买卖 ----------
  // 保护集（永不自动卖）：突破丹 + 已解锁丹方材料 + 装备炼化料 + 炉/铺升级料
  function protectedItems() {
    var p = {};
    (T().realm || []).forEach(function (r) { if (r.enterPill) p[r.enterPill.item] = true; });
    (A.recipes() || []).forEach(function (r) { for (var k in r.in) p[k] = true; });
    Object.keys(T().equip || {}).forEach(function (k) {
      var c = T().equip[k].cost;
      if (c && c.item) p[c.item] = true;
    });
    p.l_spirit = true; // 丹炉升级料
    p.l_juqi = true;   // 丹铺升级料
    return p;
  }

  // 需求上限（sellSurplus 用）：每物最多保留量 =
  //   已解锁丹方各 1 批 in 材料（叠加） + 各境界突破丹 qty（max）
  //   + 已装备炼化剩余（refineMax - refine）
  //   + 升级料：炉剩余各阶 g 的 l_spirit 2×g、铺剩余各阶 g 的 l_juqi 2×g 精确求和
  //     （旧式 2×剩余阶数 小于下阶成本 2×(当前+1)，f=2 起买不进下阶 → 炉/铺永久卡级）
  //   钱闸（v1.5 修）：求和只计当前灵石付得起钱价（炉 1500×g / 铺 5000×g）的阶，首个付不起即停。
  //     无闸时上限随 MAX 扩张（v1.5 炉 6/铺 5 → 40/30），早期炉产聚气丹全被「留作升级料」
  //     停止变现 → 灵石永久卡 ~300 → 买不起料/升不动级/无收入死循环（2026-11-26 实测
  //     v1.5 门禁回归：炼气 12 冻结 30 天）；终局全阶付得起时自动退化为原全量 Σ2g。
  // 唯一实现处（v1.39 O5-A）：core/sim.js sellSurplus 已改为直接调本函数（消灭双份手工同步）；
  //   钱闸单价公式 1500×g/5000×g 与 alchemy.costs() 同源（costs 只回下一级成本，逐阶求和须在此
  //   自算，字面量保留一处 + 本注释锚点；改公式须同步 alchemy.costs，报告口径三处→两处）
  function demandCaps() {
    var s = G.save;
    var caps = {};
    (A.recipes() || []).forEach(function (r) {
      for (var k in r.in) caps[k] = (caps[k] || 0) + r.in[k];
    });
    (T().realm || []).forEach(function (r) {
      if (r.enterPill) caps[r.enterPill.item] = Math.max(caps[r.enterPill.item] || 0, r.enterPill.qty);
    });
    (Equip.SLOTS || []).forEach(function (slot) {
      var e = s.equip[slot];
      var cfg = e && e.key ? T().equip[e.key] : null;
      if (cfg && cfg.cost && cfg.cost.item) {
        caps[cfg.cost.item] = (caps[cfg.cost.item] || 0) + (cfg.refineMax - e.refine);
      }
    });
    var g;
    for (g = s.alchemy.furnace + 1; g <= A.FURNACE_MAX && s.money >= 1500 * g; g++) caps.l_spirit = (caps.l_spirit || 0) + 2 * g;
    for (g = s.alchemy.shopLv + 1; g <= A.SHOP_MAX && s.money >= 5000 * g; g++) caps.l_juqi = (caps.l_juqi || 0) + 2 * g;
    return caps;
  }

  function autoMarket() {
    var s = G.save;
    var prot = protectedItems();
    var st = state();
    // v1.9 批次L：卖余量（超需求自动卖保护集）单独分级——炼气 12 后才放行；
    // 未放行 = 旧「保护集永不卖」语义，不影响基本买卖/囤残丹
    var surplus = !!(st && st.sellSurplus) && canUse("sellSurplus");
    var caps = surplus ? demandCaps() : null;
    // v1.35 focus 修正（对共享 demandCaps 结果后处理，不动算法本体；sim 无拨盘键 → 恒不触发 = 零漂移）
    if (caps) {
      var fc = policy("focus");
      if (fc === "economy") {
        for (var ck in caps) caps[ck] = Math.floor(caps[ck] * 0.5); // 少留料 → 多卖变现
      } else if (fc === "equipment") {
        Equip.SLOTS.forEach(function (slot) {
          var e2 = s.equip[slot];
          var c2 = e2 && e2.key ? T().equip[e2.key] : null;
          if (c2 && c2.cost && c2.cost.item) caps[c2.cost.item] = Math.round((caps[c2.cost.item] || 0) * 2); // 炼化料囤×2
        });
      }
    }
    var gain = 0, sold = 0;
    Object.keys(s.inv).slice().forEach(function (k) {
      var it = T().items[k];
      if (!it || !it.sell || it.buy === 0) return; // buy=0 装备掉落保留
      var n = -1; // 非保护：全卖（旧行为不变）
      if (prot[k]) {
        if (!surplus) return; // 开关关 = 旧语义：保护集永不卖
        n = (s.inv[k] || 0) - (caps[k] || 0);
        if (n <= 0) return;   // 未超需求上限，保留
      }
      var r = Market.sell(k, n);
      if (r.ok) { gain += r.gain; sold += r.n; }
    });
    var bought = 0;
    // v1.32：上限/底金参数化（默认=旧常量 WASTE_CAP/RESERVE → sim 恒等）；v1.35 再叠 spend 拨盘（默认 standard=旧值）
    while ((s.inv.waste_juqi || 0) < effWasteCap()) {
      var pr = Market.price("waste_juqi");
      if (s.money - effReserve() < pr.buy * 10) break;
      var b = Market.buy("waste_juqi", 10);
      if (!b.ok) break;
      bought += 10;
    }
    if (!gain && !bought) return null;
    return { gain: gain, sold: sold, bought: bought };
  }

  // ---------- 4) 自动战斗 ----------
  // v1.40 巡猎（E5-A）：conquered 且 hunt 关=旧语义跳过（sim 零漂移）；hunt 开=巡猎重刷终关
  //   （也走 25 wins 上限/败停逻辑，reward() 自动走巡猎分支）
  function autoCombat(st) {
    var s = G.save;
    if (s.flags.conquered && !st.hunt) return null; // 终关已清：跳过（防 reward 重发）；hunt 开=巡猎
    if (!st.lastFightT) st.lastFightT = G.now(); // 兜底基准
    var now = G.now();
    // v1.32 参数化（默认 30s=旧 FIGHT_MS）；v1.35 tempo 拨盘叠乘（steady=×1 零漂移）+ stuck=grind 卡关时再减半
    var iv = effFightEvery();
    if (policy("stuck") === "grind" && isStuck()) iv = Math.max(1e3, Math.round(iv * 0.5));
    var due = Math.floor((now - st.lastFightT) / iv);
    if (due < 1) return null;
    st.lastFightT = now;
    var wins = 0;
    while (due-- > 0 && wins < 25 && (!s.flags.conquered || st.hunt)) {
      var f = Combat.fight();
      if (!f || !f.win) { st.stuckT = G.now(); break; } // 败 = 卡关（等境界/装备成长），不刷；stuckT 供 stuck/hold 策略
      st.stuckT = 0; // 胜 = 脱离卡关
      var rw = Combat.reward();
      if (!rw.ok) break;
      wins++;
    }
    var rep = wins ? { wins: wins } : null;
    if (rep && s.flags.conquered && st.hunt) rep.hunt = true; // 巡猎局标记（返回形状最小改动）
    return rep;
  }

  // ---------- 5) 自动挑水（v1.2，默认关）：每日日任务打满（+修为/贡献/灵米） ----------
  function autoWater() {
    var s = G.save;
    var w = Sect.daily().water;
    if (w.done) return null;
    var r = Sect.water(w.total - w.trips);
    if (!r.ok) return null;
    return { trips: r.n, rice: r.rice };
  }

  // ---------- 5b) 自动种灵田（v1.3，默认关）：收成熟 + 空田补种 ----------
  // 选种：品阶高者优先（m>f，丹料价值高），同阶种子便宜者优先（单位灵石产出高）
  function autoField() {
    if (!Field.unlocked()) return null;
    var s = G.save;
    var acts = 0;
    var h = Field.harvestAll();
    acts += h.length;
    var order = Field.crops().slice();
    order.sort(function (a, b) {
      var d = TIERS.indexOf(T().items[b.item].tier) - TIERS.indexOf(T().items[a.item].tier);
      return d !== 0 ? d : (a.seed - b.seed);
    });
    var f = Field.state();
    for (var i = 0; i < Field.plotCount(); i++) {
      if (f.plots[i]) continue;
      // v1.5：order 起始位按田块下标轮转（稳定分配，收获重种不漂移）——终局单源作物 f_xiancao
      // （buy=0/sell=0，仙尊丹材料）必须至少分得 1 田，原贪心全田种 order[0] 会让它无田可种
      // → 仙尊永久死锁（2026-11-26 sim 实测：飞升后 30 天 f_xiancao 产量恒 0）
      var start = i % order.length;
      for (var c = 0; c < order.length; c++) {
        var crop = order[(start + c) % order.length];
        if (s.money - effReserve() < crop.seed) continue; // v1.32 参数化（默认=旧 RESERVE）；v1.35 叠 spend 拨盘
        var r = Field.plant(i, crop.item);
        if (r.ok) { acts++; break; }
      }
    }
    return acts ? { acts: acts } : null;
  }

  // ---------- 6) 自动穿装炼化 ----------
  // v1.35 swap 拨盘：best 就高换（=现行为零漂移）/ deep 深算换（同品阶品质更高且当前禁制≤3 层才换——
  //   换装禁制归零，只换「收益 > 重刻成本」的）/ hold 不换（只炼化已穿件）
  function autoRefine() {
    var s = G.save;
    var acts = 0;
    var sw = policy("swap");
    if (sw !== "hold") {
      // 空槽或更高品阶自动穿（旧件回包，可被深炼盆再炼）
      Equip.SLOTS.forEach(function (slot) {
        var cur = Equip.equipped(slot);
        var curT = cur ? TIERS.indexOf(T().items[cur.key].tier) : -1;
        var best = null;
        Equip.list().forEach(function (k) {
          if (T().equip[k].slot !== slot) return;
          var t = TIERS.indexOf(T().items[k].tier);
          if (t > curT) { best = k; return; } // best/deep 同：更高品阶无条件换
          if (sw === "deep" && t === curT && cur && k !== cur.key) {
            // deep：同品阶比品质（mult 严格更高）且当前禁制薄（≤3 层，重刻代价小）才换
            var cq = Equip.qualityOf(cur.key), nq = Equip.qualityOf(k);
            if (nq.mult > cq.mult && s.equip[slot].refine <= 3) best = k;
          }
        });
        if (best) {
          var r = Equip.equip(slot, best);
          if (r.ok) acts++;
        }
      });
    }
    // v1.35 focus=progress：满层暂停炼化省修为冲突破（refine 吃 cultivation；突破优先，炼后补）
    if (policy("focus") === "progress" && isFullLayer()) return acts ? { acts: acts } : null;
    // 炼化循环：修为由 cultivate 结算自动累积，逐层至满/缺料
    // v1.35 tempo=leisure：每槽每趟 ≤1 层（少扣修为 → 突破更快；steady=不限 = 现行为）
    var perSettle = policy("tempo") === "leisure" ? 1 : Infinity;
    var used = {};
    var guard = 0;
    while (guard++ < 200) {
      var done = true;
      for (var i = 0; i < Equip.SLOTS.length; i++) {
        if (perSettle !== Infinity && (used[i] || 0) >= perSettle) continue;
        var r = Equip.refine(Equip.SLOTS[i]);
        if (r.ok) { done = false; acts++; used[i] = (used[i] || 0) + 1; }
      }
      if (done) break;
    }
    return acts ? { acts: acts } : null;
  }

  // ---------- 7) v1.32 扩覆盖：10 新子项 ----------
  // ⚠️ sim 红线：sim.js 会 Auto.setOn(true) → 本 onSettle 在 sim 内跑，
  // 每函数首行 G.__sim 显式门控早退（不靠「sim 不点」推断）→ sim 基线逐字节零漂移。
  // 只做正 EV 脚本操作：付得起（留底金）才动，不做赌博决策（观潮押注恒手动）。

  // 每日礼：可领自动领（灵石+残丹；sim 墙钟口径本就不领 → G.__sim 双保险）
  function autoDaily() {
    if (G.__sim) return null;
    var st = Daily.state();
    if (!st || !st.claimable) return null;
    var r = Daily.claim();
    return r.ok ? { money: r.reward.money, waste: r.reward.waste } : null;
  }

  // 悬赏：材料齐自动交付（贡献+灵石，纯消耗无风险；每日 3 条按清单序）
  function autoQuest() {
    if (G.__sim) return null;
    var list = Sect.questList();
    var done = 0, money = 0, contrib = 0;
    list.forEach(function (t) {
      if (t.done || !t.enough) return;
      var r = Sect.deliverQuest(t.idx);
      if (r.ok) { done++; money += r.money; contrib += r.contrib; }
    });
    return done ? { done: done, money: money, contrib: contrib } : null;
  }

  // 斗法：付得起（留底金）即开局，脚本打完整局；每 settle 至多 1 局，仅每日首胜赐福局开打
  // （wonToday≥1 后练习局仅 XP 无灵石回收，不开）。脚本确定性出牌：先攻击后辅助，灵气尽 endTurn。
  function autoDufa() {
    if (G.__sim) return null;
    if (policy("risk") === "cautious") return null; // v1.35 谨慎：牌桌不碰（即使子开关开）
    if (policy("stuck") === "hold" && isStuck()) return null; // v1.35 收手：卡关不开新局
    var s = G.save;
    var st = Dufa.state();
    if (!st) return null;
    if (st.lastSettle) {
      if (st.lastSettle.by === "auto") Dufa.dismissSettle(); // 只清自己脚本局的结算面板
      else return null; // 手动局结算留给玩家查看（点「回道场」关闭）
    }
    if (!st.run) {
      if (st.wonToday >= 1) return null;
      if (s.money - reserve() < st.entry) return null;
      var r = Dufa.start("full", "auto");
      if (!r.ok) return null;
    } else if (st.run.by !== "auto") {
      return null; // v1.33：手动开局的局玩家自己玩，托管不接管（修「点开始 1 秒就被脚本打完」）
    }
    return playDufaRun();
  }

  // 斗法脚本出牌（62 卡通用）：优先最高伤害攻击牌，其次任意可出牌（凝神 0 费保底）
  function autoPickCard(run) {
    var best = -1, bestDmg = -1, anyIdx = -1;
    for (var i = 0; i < run.hand.length; i++) {
      var def = Dufa.cardDef(run.hand[i].id);
      if (!def) continue;
      if (run.energy < (def.cost || 0)) continue; // 简化：忽略丹心降费
      if (anyIdx < 0) anyIdx = i;
      if (def.ty === "atk") {
        var d = (def.dmg || 0) * (def.multi || 1);
        if (d > bestDmg) { bestDmg = d; best = i; }
      }
    }
    return best >= 0 ? best : anyIdx;
  }

  // 把进行中对局脚本打完：返回结算摘要（result/blessed/money/cult/xp）或 null（无局）
  // v1.34 B3：7 节点局——节点间过渡（三选一/事件）由脚本代选第 0 项，战斗照常出牌
  function playDufaRun() {
    var guard = 0;
    while (guard++ < 400) {
      var st = Dufa.state();
      if (!st || !st.run) break;
      var run = st.run; // 活引用：playCard/endTurn/chooseCard 原地改状态
      if (run.phase === "choice") {
        if (run.pending && run.pending.kind === "choice3") { if (!Dufa.chooseCard(0).ok) break; continue; }
        if (run.pending && run.pending.kind === "event") { if (!Dufa.eventChoice(0).ok) break; continue; }
        break;
      }
      var idx = autoPickCard(run);
      var played = false;
      if (idx >= 0) {
        var pr = Dufa.playCard(idx);
        played = pr.ok;
      }
      if (!played) {
        var e = Dufa.endTurn();
        if (!e.ok) break;
      }
    }
    var st2 = Dufa.state();
    if (!st2) return null;
    if (!st2.run) {
      if (st2.lastSettle) {
        var out = { result: st2.lastSettle.result, blessed: !!st2.lastSettle.blessed,
          money: st2.lastSettle.money || 0, cult: st2.lastSettle.cult || 0, xp: st2.lastSettle.xp || 0 };
        Dufa.dismissSettle();
        return out;
      }
      return null;
    }
    // 超 60 动作保险（正常局 ~40 动作内终结）：弃局=仅 XP，不再耗入场费
    var ab = Dufa.abandon();
    var out2 = { result: "abandon", xp: (ab && ab.xp) || 0 };
    var st3 = Dufa.state();
    if (st3 && st3.lastSettle) Dufa.dismissSettle();
    return out2;
  }

  // 签缘：冷却结束自动抽签（默认关——有损灵石厄运，风险项交玩家定夺）
  function autoFortune() {
    if (G.__sim) return null;
    if (policy("risk") === "cautious") return null; // v1.35 谨慎：有损厄运不碰
    if (policy("stuck") === "hold" && isStuck()) return null; // v1.35 收手：卡关不赌
    var st = Fortune.state();
    if (!st || !st.drawable) return null;
    var r = Fortune.draw();
    return r.ok ? { id: r.id, kind: r.kind, gain: r.gain || 0, loss: r.loss || 0 } : null;
  }

  // 闭关：材料+灵石齐且留底金自动开闭关
  // v1.35 risk 拨盘：bold 激进=浅观押注（stake 2 万/胜 5 万，赌下一境界突破丹卖价涨）；
  //   standard/cautious=不押（观潮赌博决策默认手动）；押注付不起自动降级不押（闭关照开）
  //   stuck=hold：卡关不开新的 1h 闭关（避免卡关期还锁 1 小时）
  function autoRetreat() {
    if (G.__sim) return null;
    if (policy("stuck") === "hold" && isStuck()) return null;
    var s = G.save;
    var st = Retreat.state();
    if (!st || !st.unlocked || st.active) return null;
    if (st.cdLeftMs > 0) return null;
    if (!st.canPay) return null;
    if (s.money - effReserve() < st.cost.money) return null;
    var bet = policy("risk") === "bold" ? { tier: "shallow", dir: "up" } : null;
    var r = Retreat.activate(bet);
    var placed = !!(r.ok && bet);
    if (!r.ok && bet) r = Retreat.activate(null); // 押注灵石不足 → 降级不押（不挡修为本身）
    return r.ok ? { until: r.until, bet: placed } : null;
  }

  // 夜访防务：心魔夜访自动镇魔（calm=拿回 95% 安全高 EV；fight 50%×110% EV 仅 55%）
  // v1.35 risk 拨盘：bold 激进=迎战（搏 110% 拿回）；cautious/standard=calm 安全拿回
  function autoInvasion() {
    if (G.__sim) return null;
    var st = Invasion.state();
    if (!st || !st.active) return null;
    var r = Invasion.resolve(policy("risk") === "bold" ? "fight" : "calm");
    return r.ok ? { gained: r.gained, cost: r.cost } : null;
  }

  // 炼体：付得起（留底金+残丹）每 settle +1 级（成本线性递增，逐级不追平）
  function autoBody() {
    if (G.__sim) return null;
    if (skipExpansion()) return null; // v1.35 拨盘：扩展性支出暂停（economy/equipment/progress 满层/hoard 缺钱/grind 卡关）
    var s = G.save;
    var c = (T().consts || {}).body || {};
    var b = Body.state();
    if (b.lv >= (c.maxLv || 12)) return null;
    var cost = Body.bodyCost(b.lv + 1);
    if (s.money - reserve() < cost.money) return null;
    if ((s.inv.waste_juqi || 0) < cost.waste_juqi) return null;
    var r = Body.bodyUp();
    return r.ok ? { lv: r.lv } : null;
  }

  // 灵兽：付得起（留底金+残丹）每 settle 喂 +1 级
  // v1.39 O5-D：灵兽已改全部 owned 同时生效（v1.38 O4，beast.mult 全量求和，active 仅 UI 展示）
  //   → 喂养同步改为遍历全部已获灵兽各喂 +1 级（原只喂 active 单只，与生效口径脱节）。
  //   复用同一喂养条件/资源守卫（skipExpansion + 留底金 + 残丹付得起），逐只（consts.beast.list
  //   表序，确定性）各至多 +1 级。首行 G.__sim 门控 + 总入口白名单双保险 → sim 零漂移。
  function autoBeast() {
    if (G.__sim) return null;
    if (skipExpansion()) return null; // v1.35 拨盘：扩展性支出暂停
    var s = G.save;
    var c = (T().consts || {}).beast || {};
    var b = Beast.state();
    if (!b || !b.got) return null;
    var fed = [];
    (c.list || []).forEach(function (def) {
      if (!b.got[def.id]) return; // 只喂已获灵兽
      var lv = b.lv[def.id] || 1;
      if (lv >= (c.maxLv || 10)) return; // 满级跳过（不挡后续灵兽）
      var cost = Beast.feedCost(def.id, lv + 1);
      if (s.money - reserve() < cost.money) return; // 留底金钱闸（逐只判定）
      if ((s.inv.waste_juqi || 0) < cost.waste_juqi) return;
      var r = Beast.feed(def.id);
      if (r.ok) fed.push({ id: r.id, lv: r.lv });
    });
    return fed.length ? { fed: fed } : null;
  }

  // 五行分身：付得起（灵石+本系草料，草料靠已升分身自产/市场）每 settle 升 1 系 1 阶
  function autoWuxing() {
    if (G.__sim) return null;
    if (skipExpansion()) return null; // v1.35 拨盘：扩展性支出暂停
    var s = G.save;
    var els = Wuxing.state().elements;
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      if (!e.cost || !e.canPay) continue;
      if (s.money - reserve() < e.cost.money) continue;
      var r = Wuxing.upgrade(e.el);
      if (r.ok) return { el: e.el, lv: r.lv };
    }
    return null;
  }

  // 道场：道韵优先升系（第 n 级耗 n 道韵），无系可升且付得起（留底金）则供道攒韵；全满级即止
  function autoHeritage() {
    if (G.__sim) return null;
    if (skipExpansion()) return null; // v1.35 拨盘：扩展性支出暂停
    var s = G.save;
    var st = Heritage.state();
    if (!st) return null;
    var acted = 0, guard = 0;
    while (guard++ < 12) {
      // 焦点策略：固定第一个未满级系，攒韵直到升得起；升满后自动切下一系
      var focus = null;
      for (var i = 0; i < st.lines.length; i++) { if (!st.lines[i].maxed) { focus = st.lines[i]; break; } }
      if (!focus) break; // 全系满级
      if (focus.afford) {
        var r = Heritage.upgrade(focus.kind);
        if (!r.ok) break;
        acted++;
        st = Heritage.state();
        continue;
      }
      var c = st.nextCost;
      if (s.money - reserve() < c.money || (s.inv.waste_juqi || 0) < c.waste) break;
      var o = Heritage.offer();
      if (!o.ok) break;
      acted++;
      st = Heritage.state();
    }
    return acted ? { acted: acted, resonance: st.resonance } : null;
  }

  // v1.33 自动突破+渡天劫（操作简化：放置越简单越好）
  // 场景 A：无天劫 + 满层 + 有丹 → 自动 breakthrough（resist 安全默认，与心魔劫超时默认一致：免费无风险不加印不减波）
  // 场景 B：已有天劫进行中（玩家手动开了 heartdemon 三选后没点完，或离线回归）→ 托管代点引雷渡完
  // 分级门控：canUse("breakthrough")=筑基1 开放 → 炼气→筑基首突破保留手动（教学③），筑基起后续突破全自动。
  //   v1.40 hdMode 第 7 拨盘（E5-C）：心魔劫按拨盘自动应对——resist=正抗（默认=现行为零漂移）；
  //   break=以煞破魔（减 1 波+反噬罚 15% 灵石+成功 +1 印）/ swallow=献祭吞魔（付 20% 灵石跳劫）。
  //   break 遇 1 波劫被拒（cultivate L123）→ 回落 resist 不阻断突破；swallow 无失败路径。
  //   玩家手动抢跑三选仍优先（已有 trib 进行中走场景 B 代点，不改玩家所选模式）。
  // sim 零漂移：首行 G.__sim 门控（sim 走自己的 tryBreakthrough，此处早退）→ flags.trib 结构零漂移。
  function autoBreakthrough() {
    if (G.__sim) return null;
    var s = G.save;
    if (!s) return null;
    var CLICKS = ((T().consts || {}).tribClicks) || 9;
    var justStarted = false;
    if (!Cult.trib.state()) {
      var cb = Cult.canBreakthrough();
      if (!cb.ok) return null;
      // v1.40 hdMode 拨盘（E5-C）：resist=null 现行为；break/swallow 传 {mode}；
      //   break 遇 1 波劫被拒 → 回落 resist 不阻断突破；swallow 无失败路径
      var hm = policy("hdMode");
      var br = Cult.breakthrough(hm === "resist" ? null : { mode: hm });
      if (!br.ok && hm !== "resist") br = Cult.breakthrough(null); // 1 波劫无可削减 → 回落正抗
      if (!br.ok) return null;
      justStarted = true;
    }
    // 连点渡天劫：每波 9 击；resist 无 heartdemon（无反噬）；break 模式玩家自择，反噬回 0 波后自然续点
    var struck = 0, guard = 0;
    while (Cult.trib.state() && guard++ < 120) {
      for (var i = 0; i < CLICKS; i++) {
        var cur = Cult.trib.state();
        if (!cur) break;
        var r = Cult.trib.resolve(cur.wave);
        if (!r.ok) return { realm: s.player.realm, struck: struck, done: false };
        struck++;
        if (r.done) break;
      }
    }
    return { realm: s.player.realm, struck: struck, done: !Cult.trib.state(), started: justStarted };
  }

  // v1.35 傀儡自动升级：付得起（留底金+残丹）→ puppetUp（战力 ×(1+0.25×(lv-1))，清图加速器）
  // 正 EV 默认开；不受 skipExpansion 门控（傀儡=主战力非支线 sink，卡关期更要升）
  // sim 走 playerAct 自己的购买（puppetCost/puppetUp）→ 首行 G.__sim 门控
  function autoPuppet() {
    if (G.__sim) return null;
    var s = G.save;
    if (!s) return null;
    var c = Combat.puppetCost();
    if (!c) return null;
    if (s.money - effReserve() < c.money) return null;
    if ((s.inv.waste_juqi || 0) < c.waste_juqi) return null;
    var r = Combat.puppetUp();
    return r.ok ? { lv: r.lv } : null;
  }

  // v1.35 材料自动购买：下境界突破丹缺料时按丹方补买市场缺额（留底金；进度第一优先，丹料 buy>0 无死路）
  //   focus=equipment 再补已穿装备炼化料缺额（对标 sim buyRefineMats，炼化不停工）；focus=economy 全跳过（留钱）
  // sim 走 playerAct 自己的 buyPillMats/buyRefineMats → 首行 G.__sim 门控
  function autoBuyMat() {
    if (G.__sim) return null;
    var s = G.save;
    if (!s) return null;
    var bought = 0;
    var tryBuy = function (k, n) {
      if (n < 1) return;
      var pr = Market.price(k);
      if (!pr || !pr.buy) return;
      var maxN = Math.floor((s.money - effReserve()) / pr.buy);
      if (maxN < 1) return;
      if (maxN > n) maxN = n;
      var br = Market.buy(k, maxN);
      if (br.ok) bought += maxN;
    };
    if (policy("focus") !== "economy") {
      var idx = -1;
      (T().realm || []).forEach(function (r, i) { if (r.id === s.player.realm) idx = i; });
      if (idx >= 0 && idx < T().realm.length - 1) {
        var next = T().realm[idx + 1];
        if (next && next.enterPill && (s.inv[next.enterPill.item] || 0) < next.enterPill.qty) {
          var rcp = null;
          (A.recipes() || []).forEach(function (x) { if (x.out.item === next.enterPill.item) rcp = x; });
          if (rcp) for (var k in rcp.in) tryBuy(k, rcp.in[k] - (s.inv[k] || 0));
        }
      }
    }
    if (policy("focus") === "equipment") {
      Equip.SLOTS.forEach(function (slot) {
        var e = s.equip[slot];
        var cfg = e && e.key ? T().equip[e.key] : null;
        if (cfg && cfg.cost && cfg.cost.item && e.refine < cfg.refineMax) {
          tryBuy(cfg.cost.item, cfg.refineMax - e.refine);
        }
      });
    }
    return bought ? { bought: bought } : null;
  }

  // ---------- v1.37 托管补漏 3 子项 ----------
  // ⚠️ sim 红线：sim.js 会 Auto.setOn(true) → 本 onSettle 在 sim 内跑，
  // 三函数首行 G.__sim 显式门控早退（不靠「sim 不点」推断）→ sim 基线逐字节零漂移。

  // 自动灵米：非满层（修为增长期）+ 无灵米 buff（eatRice 是续期不重置，带 buff 吃=纯浪费）+ 有米 → 吃 1 份
  // sect.eatRice()：扣 inv.f_rice → player.riceBuffUntil = max(现值, now) + 1h（1h +20% 修为）
  function autoRice() {
    if (G.__sim) return null;
    if (isFullLayer()) return null; // 满层攒丹等突破，修为 buff 无用武之地
    var s = G.save;
    if (!s || (s.inv.f_rice || 0) < 1) return null;
    if (Sect.buffLeft() > 0) return null; // 已有同类 buff：不叠吃（浪费）
    var r = Sect.eatRice();
    return r.ok ? { until: r.until } : null;
  }

  // 自动拍卖：高价余量改挂拍卖行（每趟至多挂 1 件，槽 cap 5 满即停）
  // 候选口径与 autoMarket 可卖判定同源（防挂了 autoMarket 永不卖的物）：
  //   it.sell>0 + it.buy!==0（buy=0 装备掉落保留）+ 基础卖价≥1000（低值照旧直卖，槽留给高 EV 物）
  //   + 非保护集，或保护集内超出需求上限的余量（sellSurplus 开才有余量语义）
  // 挂价 = 基础卖价 ×1.3（拍卖出价 sell×0.7~1.8，期望 1.25×→ 1.3 略守高价；出价≥挂价成交拿挂价）
  // 期限 6h（UI 手动挂拍默认档，与价格/出价 6h 波动周期对齐）；到期退件回包 → 下趟 autoMarket
  // 照常直卖或再挂，物品零损耗，只改变收入时序与单价。
  function autoAuction() {
    if (G.__sim) return null;
    var s = G.save;
    if (!s || !Market.auctionUnlocked()) return null; // 拍卖行内门身份门控（Sect.rank≥2）
    var auc = (s.market && s.market.auction) || [];
    if (auc.length >= Market.AUCTION_CAP) return null;
    var prot = protectedItems();
    var st = state();
    var surplus = !!(st && st.sellSurplus) && canUse("sellSurplus");
    var caps = surplus ? demandCaps() : null;
    var best = null, bestSell = 0;
    Object.keys(s.inv).forEach(function (k) {
      var it = T().items[k];
      if (!it || !it.sell || it.buy === 0) return;
      if ((it.sell || 0) < 1000) return;
      if (prot[k] && (!surplus || (s.inv[k] || 0) <= (caps[k] || 0))) return;
      if (it.sell > bestSell) { bestSell = it.sell; best = k; }
    });
    if (!best) return null;
    var r = Market.auctionPost(best, Math.round(bestSell * 1.3), G.now() + 6 * 3600e3);
    return r.ok ? { item: best, price: Math.round(bestSell * 1.3) } : null;
  }

  // 自动冲脉：risk=bold 才冲（standard/cautious 默认不冲=行为不变）+ 灵石付得起（留底金）
  // cultivate.sprintActivate() 自校验进行中/冷却/灵石不足；此处预查 sprintState 防白调。
  // 成本 perRealm 档（qi 500 → 仙天 8M），修为 ×1.4 持续 30min，冷却 2h。
  function autoSprint() {
    if (G.__sim) return null;
    if (policy("risk") !== "bold") return null;
    var s = G.save;
    if (!s) return null;
    var sp = Cult.sprintState();
    if (!sp || sp.active || sp.cdLeftMs > 0) return null;
    if (!(sp.cost > 0)) return null;
    if (s.money - effReserve() < sp.cost) return null;
    var r = Cult.sprintActivate();
    return r.ok ? { until: r.until, cost: r.cost } : null;
  }

  // ---------- 结算钩子（最后注册 → 每趟最后跑） ----------
  // v1.39 O5-B：autoX 门控收敛——原 16 处 autoX 函数首行人肉 `if (G.__sim) return null;`
  // 收敛为总入口 1 处白名单（SIM_OK：新 autoX 不再依赖「记得手写门控」这一惯例）。
  // 白名单 = sim 玩家模型（core/sim.js）实际依赖的 v1.32 之前老 7 子项（均无函数级门控惯例）：
  //   alchemy / basin / market / combat / water（默认关，sim 未开，保留白名单身份）/ field / refine；
  //   外加 onSettle 顶部的盘查罚金（非 autoX 子项，保持原位）。
  // 白名单外子项在 sim 中不再被调用（等效其原函数首行门控）。
  // 双保险：各 autoX 函数首行既有 G.__sim 门控保留不动（总入口为主拦截，函数门控兜底防回归，
  //   二者语义同向不冲突；选择保守共存而非删函数门控，报告已说明）。
  function onSettle() {
    var st = state();
    if (!st || !st.on) return {};
    var SIM_OK = { alchemy: 1, basin: 1, market: 1, combat: 1, water: 1, field: 1, refine: 1 };
    var inSim = !!G.__sim; // 白名单外子项：sim 拦截（O5-B）
    var rep = {};
    // 盘查（v1.7）：托管 = 自动缴罚金（无操作成本，藏盆停摆 2h 对全托管纯亏）
    var s = G.save;
    if (s.flags && s.flags.expose && s.flags.expose.pending) {
      var xc = Basin.resolveCheck("fine");
      if (xc.ok) rep.expose = { fine: true };
    }
    // v1.9 批次L：分级门控——未解锁子项即使开关开也不跑（canUse 查 consts.autoUnlock）
    if (st.alchemy && canUse("alchemy")) { var a = autoAlchemy(); if (a) rep.alchemy = a; }
    if (st.basin && canUse("basin")) { var b = autoBasin(); if (b) rep.basin = b; }
    if (st.market && canUse("market")) { var m = autoMarket(); if (m) rep.market = m; }
    // v1.37 自动拍卖置于坊市之前：高价件先挂拍占 1 件，其余照旧直卖（挂拍不改 autoMarket 本体）
    // 白名单外子项（O5-B）：`(!inSim || SIM_OK.x) &&` = sim 中不再调用（等效原函数首行门控）
    if ((!inSim || SIM_OK.auction) && st.auction && canUse("auction")) { var au = autoAuction(); if (au) rep.auction = au; }
    if ((!inSim || SIM_OK.buyMat) && st.buyMat && canUse("buyMat")) { var bm = autoBuyMat(); if (bm) rep.buyMat = bm; } // v1.35 材料自动购买（市场后：补料供下趟炼丹/炼化）
    if (st.combat && canUse("combat")) { var c = autoCombat(st); if (c) rep.combat = c; }
    if ((!inSim || SIM_OK.puppet) && st.puppet && canUse("puppet")) { var pu = autoPuppet(); if (pu) rep.puppet = pu; } // v1.35 傀儡自动升级（战斗后：战力即时跟上）
    if (st.water && canUse("water")) { var w = autoWater(); if (w) rep.water = w; }
    // v1.37 自动灵米（修为增长期吃米 +20%）：置于战斗前，本趟起效时间长
    if ((!inSim || SIM_OK.rice) && st.rice && canUse("rice")) { var rc = autoRice(); if (rc) rep.rice = rc; }
    if (st.field && canUse("field")) { var f = autoField(); if (f) rep.field = f; }
    if (st.refine && canUse("refine")) { var r = autoRefine(); if (r) rep.refine = r; }
    // v1.32 扩覆盖 10 子项（同 canUse 门控；sim 由总入口白名单拦截 + 函数首行门控双保险 → 零漂移）
    if ((!inSim || SIM_OK.daily) && st.daily && canUse("daily")) { var d1 = autoDaily(); if (d1) rep.daily = d1; }
    if ((!inSim || SIM_OK.dufa) && (st.dufa || policy("risk") === "bold") && canUse("dufa")) { var d2 = autoDufa(); if (d2) rep.dufa = d2; } // v1.35 bold 强制开
    if ((!inSim || SIM_OK.quest) && st.quest && canUse("quest")) { var d3 = autoQuest(); if (d3) rep.quest = d3; }
    if ((!inSim || SIM_OK.retreat) && st.retreat && canUse("retreat")) { var d4 = autoRetreat(); if (d4) rep.retreat = d4; }
    if ((!inSim || SIM_OK.invasion) && st.invasion && canUse("invasion")) { var d5 = autoInvasion(); if (d5) rep.invasion = d5; }
    // v1.37 自动冲脉（risk=bold 才冲，standard 默认行为不变）：置于闭关后同属修为加速付费项
    if ((!inSim || SIM_OK.sprint) && st.sprint && canUse("sprint")) { var spr = autoSprint(); if (spr) rep.sprint = spr; }
    if ((!inSim || SIM_OK.fortune) && (st.fortune || policy("risk") === "bold") && canUse("fortune")) { var d6 = autoFortune(); if (d6) rep.fortune = d6; } // v1.35 bold 强制开
    if ((!inSim || SIM_OK.body) && st.body && canUse("body")) { var d7 = autoBody(); if (d7) rep.body = d7; }
    if ((!inSim || SIM_OK.beast) && st.beast && canUse("beast")) { var d8 = autoBeast(); if (d8) rep.beast = d8; }
    if ((!inSim || SIM_OK.wuxing) && st.wuxing && canUse("wuxing")) { var d9 = autoWuxing(); if (d9) rep.wuxing = d9; }
    if ((!inSim || SIM_OK.heritage) && st.heritage && canUse("heritage")) { var d10 = autoHeritage(); if (d10) rep.heritage = d10; }
    // v1.33 自动突破+渡天劫：置于经济之后（本趟 autoAlchemy 产的突破丹此刻可用）；canUse=筑基1 起开放
    if ((!inSim || SIM_OK.breakthrough) && canUse("breakthrough")) { var bt = autoBreakthrough(); if (bt) rep.breakthrough = bt; }
    // sellSurplus 是 autoMarket 内部的经济决策开关，门控同理
    return rep;
  }

  var api = {
    FIGHT_MS: FIGHT_MS, WASTE_CAP: WASTE_CAP, RESERVE: RESERVE, // 默认常量（UI 显示缺省值用）
    state: state, setOn: setOn, set: set,
    canUse: canUse, needText: needText, // v1.9 批次L：分级开放查询（UI 锁定态展示）
    demandCaps: demandCaps, // v1.53 H1-N3：pickRecipe/protectedItems 无外部调用方，死导出已删（函数本体保留，内部 421/947 行在用）
    // v1.32 参数面板：表 + 读写（setParam 带 clamp）
    PARAMS: PARAMS, setParam: setParam, reserve: reserve, wasteCap: wasteCap, fightEvery: fightEvery,
    // v1.35 策略拨盘：表 + 读写（setPolicy 校验选项）+ 有效值/状态助手（UI 面板同源）
    POLICIES: POLICIES, policy: policy, setPolicy: setPolicy,
    effReserve: effReserve, effWasteCap: effWasteCap, effFightEvery: effFightEvery,
    isStuck: isStuck, skipExpansion: skipExpansion, // v1.53 H1-N3：isFullLayer 无外部调用方，死导出已删（内部 564/926 行在用）
    onSettle: onSettle
  };
  G.reg("auto", api);
  return api;
});
