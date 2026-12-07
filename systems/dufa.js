// 斗法牌局 · dufa 系统（v1.31 B1 战斗核心 → v1.34 B2 全卡引擎+卡组 / B3 七节点+法宝+事件+速斗+周奖励；设计 v0.2）
// 牌类 Roguelike（Slay-the-Spire 式精简）：62 卡通用效果引擎 + 7 节点状态机（妖祟/心魔/事件/Boss）+ 卡组 meta 持久构筑。
// 局结构：full=[妖祟×3,心魔,妖祟,事件,Boss]（7 节点）；quick 速斗=[妖祟×2,心魔]（3 节点，奖励×0.5，无法宝）。
// E1 仙魔塔（v1.42）：mode="tower" 无限层爬塔——复用 full 引擎（卡组/applyCard/三选一/卡包/香火升级照常），
//   层间三选一照常触发；层 L 敌人=妖祟池确定性 rngStream(seed+tower.salt+floor)（独立盐 975000）；
//   每 5 层 Boss 变体（镇魔主将 ×bossMult）掉法宝 1 件（cap 3）；不扣入场费/不核销 daily/不计 weekly/
//   不进 wins/losses；死亡与退出同待遇 xp=xpPerFloor×到达层数；meta.towerBest 惰性纪录；强制手动
//   （autoDufa 只开 full 且不接管 by!=="auto" 的局，天然不碰 tower）。
// 卡组：meta.deck 持久（三选一/卡包跨局保留，上限 30，基础 9 不可移除）；升级=局内临时（香火 凡→灵15/灵→真30/真→仙60，每局重置）。
// 零漂移铁律：无 onSettle / 无 tick 依赖，全部入口=玩家动作 API（start/playCard/endTurn/chooseCard/eventChoice/upgradeCard/
//   removeCard/switchDeck/claimWeekly/abandon）→ sim 永不触发 → flags.dufa 恒缺省（SAVE_VERSION 恒 4 零 migrator；rebirth 整 flags 重置，B4 加 meta 跨世例外）。
// rng 惯例：G.rngStream(G.save.seed + 960000 + seq)，seq 每次取数 +1（同签缘 930000/悬赏 940000：seed 双重叠加全库一致）。
//   同 seed + 同操作序列 = 同结果（smoke V128/V133 确定性门禁）。每次取数独立生成器、固定掷骰序，结果落 run → 断线重开可复算。
//   局外 roll（周奖励卡包）用 metaRng（seed+960000+500000+rseq，与局内 seq 分域，存档内稳定）。
// flags.dufa {ver:1, meta:{lvl,xp,wins,losses,deckRole,deck[],decks{},cardsSeen,relicsSeen,monstersSeen}, daily:{date,won}, weekly:{week,played,claimed},
//   rseq, lastSettle, run} 惰性槽（meta=道行 meta 成长+持久卡组；daily=每日赐福额度；weekly=周奖励 ISO 周；lastSettle=结算幂等缓存）。
// 卡牌效果=声明式字段（tables.dufa.cards）；applyCard 统一引擎。人机无「敌护体/敌出牌」，pierce/stripBlock/ifEnemyBlockBonus/enemyCostUp/intentPeek 为 PVP(B5) 语义占位。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameDufa = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var Cult = (typeof window !== "undefined") ? (window.XGameCultivate || null) : require("../systems/cultivate.js");
  var Beast = (typeof window !== "undefined") ? (window.XGameBeast || null) : require("./beast.js"); // E3 v1.44：梦貘心火加成+塔 Boss 掉蛋（beast.js 先于 dufa 加载，见 index.html）
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }
  var DAY_MS = 86400e3;

  function cfg() { return (T() && T().dufa) || {}; }
  function dayNo() { return Math.floor(G.now() / DAY_MS); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function realmIdx() {
    var s = G.save; if (!s) return 0;
    var i = 0;
    (T().realm || []).forEach(function (r, k) { if (r.id === s.player.realm) i = k; });
    return i;
  }
  function expandDeck(arr) {
    var out = [];
    (arr || []).forEach(function (e) { for (var i = 0; i < e.n; i++) out.push({ id: e.id, lvl: 0 }); });
    return out;
  }
  // 起始卡组默认张数（只读）：槽未初始化时道场主视图按当前流派起始卡组显示真实张数，
  // 避免新档首开显示「卡组 0/30」与卡组页 14 张不一致。不建槽、零漂移（UI 只读路径）。
  function defaultDeckLen(role) {
    var sd = (cfg().starterDecks || {})[role || "jian"] || {};
    return expandDeck(sd.cards || []).length;
  }
  function slot() {
    var s = G.save;
    if (!s) return null;
    s.flags = s.flags || {};
    if (!s.flags.dufa) s.flags.dufa = { ver: 1 };
    var d = s.flags.dufa;
    if (!d.meta) d.meta = { lvl: 0, xp: 0, wins: 0, losses: 0, decks: {}, cardsSeen: [], relicsSeen: [], monstersSeen: [] };
    if (!d.meta.decks) d.meta.decks = {};
    if (!Array.isArray(d.meta.cardsSeen)) d.meta.cardsSeen = [];
    if (!Array.isArray(d.meta.relicsSeen)) d.meta.relicsSeen = [];
    if (!Array.isArray(d.meta.monstersSeen)) d.meta.monstersSeen = [];
    if (!d.meta.deckRole) d.meta.deckRole = "jian";
    if (!Array.isArray(d.meta.deck)) d.meta.deck = expandDeck(cfg().starterDecks.jian.cards);
    if (d.rseq == null) d.rseq = 0;
    return d;
  }
  function runOf() {
    var s = G.save;
    if (!s || !s.flags || !s.flags.dufa) return null;
    return s.flags.dufa.run || null;
  }
  function entryCost(mode) {
    var c = cfg();
    var base = mode === "quick" ? (c.entry && c.entry.quick || 100) : (c.entry && c.entry.full || 300);
    return base * Math.pow(2, realmIdx());
  }
  // E2 轮回印（v1.43）：sealRewards dufaIncense 当前生效档 → full/quick/tower 起手香火 +v
  //   （pvp 不加=公平起手 _pvpStartLocal 不走此 helper）；无累计 seals=0 无档=0（零漂移）。
  function sealIncense() {
    var R = (typeof window !== "undefined") ? window.XGameReborn : require("./reborn.js");
    var r = (R && R.sealOf) ? R.sealOf("dufaIncense") : null;
    return (r && r.v) || 0;
  }
  function hpMaxOf() {
    var c = cfg();
    var d = G.save && G.save.flags && G.save.flags.dufa;
    var lvl = (d && d.meta && d.meta.lvl) || 0;
    // E3 v1.44：梦貘斗法联动心火上限 +dufaHpPerLv×lv（未收服=0；pvp 起手 _pvpStartLocal 固定 120 不走此函数=公平不加）
    return (c.hpBase || 108) + (c.hpPerMeta || 8) * lvl + (Beast ? Beast.dufaHpBonus() : 0);
  }

  // ---------- B4 道行 meta（§8.2/§16.5；tables.dufa.meta 单点可调，||默认值防御） ----------
  function metaCfg() {
    return cfg().meta || { maxLvl: 20, xpBase: 40, moneyPerMeta: 0.02 };
  }
  // 升级（内部）：xp >= xpBase×(lvl+1) 即升（可连跳），L20 封顶（富余 XP 不再扣）；返回本次升至的等级数组
  function levelUp(d) {
    var mc = metaCfg();
    var maxLvl = mc.maxLvl || 20;
    var base = mc.xpBase || 40;
    var reached = [];
    while ((d.meta.lvl || 0) < maxLvl && (d.meta.xp || 0) >= base * ((d.meta.lvl || 0) + 1)) {
      d.meta.xp -= base * ((d.meta.lvl || 0) + 1);
      d.meta.lvl = (d.meta.lvl || 0) + 1;
      reached.push(d.meta.lvl);
    }
    return reached;
  }
  // 只读：灵石产出乘区（1 + moneyPerMeta×道行）
  function moneyMult(d) {
    return 1 + (metaCfg().moneyPerMeta || 0.02) * ((d && d.meta && d.meta.lvl) || 0);
  }
  // 只读：道行信息（UI 道行 chip；meta 槽不存在时不建槽，返 Lv0 默认值）
  function metaInfo() {
    var mc = metaCfg();
    var maxLvl = mc.maxLvl || 20;
    var base = mc.xpBase || 40;
    var s = G.save;
    var m = s && s.flags && s.flags.dufa && s.flags.dufa.meta;
    var lvl = (m && m.lvl) || 0;
    var xp = (m && m.xp) || 0;
    return {
      lvl: lvl, xp: xp,
      xpNeed: lvl >= maxLvl ? null : base * (lvl + 1),
      maxLvl: maxLvl,
      hpMax: hpMaxOf(),
      moneyMult: 1 + (mc.moneyPerMeta || 0.02) * lvl
    };
  }

  // ---------- 只读状态（UI 事件驱动调用；不 mutate） ----------
  function weeklyWeek() {
    // 周一 0:00 自然周键（本地）：取本周一日期 YYYY-MM-DD
    var now = G.now();
    var d = new Date(now);
    var day = d.getDay(); // 0=Sun..6=Sat
    var mondayOffset = (day === 0 ? 6 : day - 1);
    var monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - mondayOffset);
    return monday.getFullYear() + "-" + pad2(monday.getMonth() + 1) + "-" + pad2(monday.getDate());
  }
  function state() {
    var s = G.save;
    if (!s) return null;
    var d = s.flags && s.flags.dufa;
    var m = (d && d.meta) || { lvl: 0, xp: 0, wins: 0, losses: 0 };
    var day = dayNo();
    var daily = (d && d.daily) || { date: day, won: 0 };
    if (daily.date !== day) daily = { date: day, won: 0 };
    var run = (d && d.run) || null;
    var wkNow = weeklyWeek();
    var storedWk = (d && d.weekly) || null;
    var wk = (storedWk && storedWk.week === wkNow) ? storedWk : { week: wkNow, played: 0, claimed: false };
    return {
      meta: m, daily: daily, wonToday: daily.won, blessedLeft: daily.won < 1,
      run: run, lastSettle: (d && d.lastSettle) || null,
      entry: entryCost("full"), entryQuick: entryCost("quick"),
      hpMax: hpMaxOf(), day: day,
      weekly: wk, weeklyTarget: (cfg().weekly || {}).target || 3,
      deckRole: (d && d.meta && d.meta.deckRole) || "jian",
      deckCount: (d && d.meta && Array.isArray(d.meta.deck)) ? d.meta.deck.length : defaultDeckLen((d && d.meta && d.meta.deckRole) || "jian"),
      deckMax: cfg().deckMax || 30,
      towerBest: (m.towerBest || 0), // E1：仙魔塔历史最高层（惰性键，未打过=0）
      lastAddr: (d && d.lastAddr) || "" // P2 连接地址记忆（惰性键，未联过机=""）
    };
  }

  // ---------- rng 取数 ----------
  // 局内（run.seq）：同 seed+同操作序列=同结果
  function rngOf(run, draws) {
    var c = cfg();
    var rng = G.rngStream(run.seed + (c.salt || 960000) + run.seq++);
    var out = [];
    for (var i = 0; i < draws; i++) out.push(rng());
    return out;
  }
  // 局外（周奖励卡包等，rseq 分域）
  function metaRng(draws) {
    var d = slot();
    var c = cfg();
    var rng = G.rngStream(G.save.seed + (c.salt || 960000) + 500000 + (d.rseq || 0));
    d.rseq = (d.rseq || 0) + 1;
    var out = [];
    for (var i = 0; i < draws; i++) out.push(rng());
    return out;
  }
  // 洗牌（Fisher-Yates，n 张需 n-1 掷）
  function shuffleInto(run, list) {
    var draws = rngOf(run, Math.max(0, list.length - 1));
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(draws[list.length - 1 - i] * (i + 1));
      var t = list[i]; list[i] = list[j]; list[j] = t;
    }
    return list;
  }
  function handCap(run) {
    var c = cfg();
    return (c.handMax || 7) + (hasRelic(run, "fuxia") ? 1 : 0);
  }
  function drawCards(run, n, cap) {
    var c = cfg();
    var capEff = (cap != null) ? cap : handCap(run);
    var out = [];
    for (var i = 0; i < n; i++) {
      if (!run.drawPile.length) {
        if (!run.discPile.length) break;
        run.drawPile = shuffleInto(run, run.discPile.slice());
        run.discPile = [];
      }
      if (run.hand.length >= capEff) break;
      var card = run.drawPile.pop();
      if (card) { run.hand.push(card); out.push(card); }
    }
    return out;
  }

  // ---------- 稀有度 / 卡池 / 升级 ----------
  function packPool() {
    var c = cfg();
    var lvl = (G.save && G.save.flags && G.save.flags.dufa && G.save.flags.dufa.meta && G.save.flags.dufa.meta.lvl) || 0;
    return (c.packRarity || []).filter(function (p) {
      var rt = p[0];
      if (rt === "shen") return lvl >= 20;   // §8.2 L20 神符入池
      if (rt === "xian") return lvl >= 12;   // §8.2 L12 仙符全入卡包池
      return true;
    });
  }
  function rollRarityFrom(rngFn, pool) {
    var roll = rngFn(1)[0];
    var acc = 0;
    for (var i = 0; i < pool.length; i++) { acc += pool[i][1]; if (roll < acc) return pool[i][0]; }
    return pool[pool.length - 1][0];
  }
  function pickCardOf(rngFn, rt, aff, forceType) {
    var c = cfg();
    var all = Object.keys(c.cards).filter(function (id) { return c.cards[id].rt === rt; });
    if (aff) all = all.filter(function (id) { var d = c.cards[id]; return d.aff === aff || d.aff === "base"; });
    if (!all.length) all = Object.keys(c.cards).filter(function (id) { return c.cards[id].rt === rt; });
    if (forceType) {
      var ft = all.filter(function (id) { return c.cards[id].ty === forceType; });
      if (ft.length) all = ft;
    }
    if (!all.length) all = Object.keys(c.cards); // 兜底（理论不达）
    return all[Math.floor(rngFn(1)[0] * all.length) % all.length];
  }
  function maxLvlOf(rt) {
    var order = cfg().rarityOrder || ["base", "fan", "ling", "zhen", "xian", "shen"];
    var i = order.indexOf(rt);
    var cap = (rt === "base") ? 1 : order.indexOf(cfg().maxTier || "xian");
    return Math.max(0, cap - i);
  }
  function effRarity(rt, lvl) {
    var order = cfg().rarityOrder || ["base", "fan", "ling", "zhen", "xian", "shen"];
    var i = order.indexOf(rt) + (lvl || 0);
    var cap = (rt === "base") ? 1 : order.indexOf(cfg().maxTier || "xian");
    return order[Math.min(i, cap)];
  }
  function upCostOf(rt) {
    var m = cfg().upCost || {};
    return (m && m[rt] != null) ? m[rt] : null;
  }
  // 只读：升级信息（UI 卡组/手牌升级按钮用；不 mutate，零漂移）
  function upgradeInfo(id, lvl) {
    var c = cfg();
    var def = c.cards && c.cards[id];
    if (!def) return { canUp: false, cost: null, rt: null };
    var eff = effRarity(def.rt, lvl || 0);
    var cost = upCostOf(eff);
    var canUp = cost != null && (lvl || 0) < maxLvlOf(def.rt);
    return { canUp: canUp, cost: canUp ? cost : null, rt: eff, maxLvl: maxLvlOf(def.rt) };
  }
  function effDmg(def, lvl) {
    if (lvl > 0 && def.upDmg != null) return def.upDmg; // 基础显式（仅 1 档）
    var base = def.dmg || 0;
    return base + (lvl > 0 ? Math.ceil(base * (cfg().upDmgScale || 0.3)) * lvl : 0);
  }
  function effBlock(def, lvl) {
    if (lvl > 0 && def.upBlock != null) return def.upBlock;
    var base = def.block || 0;
    return base + (lvl > 0 ? Math.ceil(base * (cfg().upBlockScale || 0.3)) * lvl : 0);
  }
  function effMulti(def, lvl) {
    if (lvl > 0 && def.upMulti != null) return def.upMulti;
    return def.multi || 1;
  }
  function effCost(run, def) {
    var cost = (def.cost != null) ? def.cost : 0;
    if (def.ty === "dan") cost = Math.max(0, cost - (run.buffs.danCostReduce || 0));
    return cost;
  }

  // ---------- 敌人生成（境界缩放：hp×(1+0.35R+0.04L) / 攻击×(1+0.25R+0.02L)） ----------
  function atkMult() {
    var c = cfg(); var sc = c.scale || {};
    var s = G.save; var L = (s && s.player && s.player.layer) || 1;
    return 1 + (sc.atkR || 0.25) * realmIdx() + (sc.atkL || 0.02) * L;
  }
  function spawnEnemyData(id) {
    var c = cfg();
    var m = c.monsters && c.monsters[id];
    if (!m) return null;
    var sc = c.scale || {};
    var s = G.save; var L = (s && s.player && s.player.layer) || 1;
    var hp = Math.round(m.hp * (1 + (sc.hpR || 0.35) * realmIdx() + (sc.hpL || 0.04) * L));
    return {
      id: m.id, name: m.name, hp: hp, hpMax: hp,
      atk: Math.round(m.atk * (1 + (sc.atkR || 0.25) * realmIdx() + (sc.atkL || 0.02) * L)),
      burn: m.burn || 0,
      intents: (m.intents || [1]).slice(), intent: (m.intents || [1])[0],
      t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0
    };
  }

  // ---------- E1 仙魔塔（层因子/层敌生成/层节点；全部 mode==="tower" 分支，人机/PVP 路径不动） ----------
  // 层因子：hp/atk = (1+growth×(L-1))，Boss 层（L%bossEvery===0）再 ×bossMult（单点可调 tables.dufa.tower）
  function towerFactor(floor) {
    var tw = cfg().tower || {};
    var L = floor || 1;
    var boss = (L % (tw.bossEvery || 5) === 0);
    var bm = boss ? (tw.bossMult || 1.5) : 1;
    return { hp: (1 + (tw.hpGrowth || 0.35) * (L - 1)) * bm,
      atk: (1 + (tw.atkGrowth || 0.22) * (L - 1)) * bm,
      boss: boss };
  }
  // 层敌生成：基础妖模板×塔因子（不随境界缩放——塔自成一界）；数值纯函数无 rng（确定性）
  function spawnTowerEnemy(id, floor) {
    var c = cfg();
    var m = c.monsters && c.monsters[id];
    if (!m) return null;
    var f = towerFactor(floor);
    var hp = Math.round(m.hp * f.hp);
    return {
      id: m.id, name: m.name, hp: hp, hpMax: hp,
      atk: Math.round(m.atk * f.atk),
      burn: m.burn || 0,
      intents: (m.intents || [1]).slice(), intent: (m.intents || [1])[0],
      t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0
    };
  }
  // 层节点：妖祟池（普通层）/Boss 池（镇魔主将）确定性取妖——独立 rngStream(seed+tower.salt+floor)，
  //   不动 run.seq（与 rngOf 分域，同 seed 同层恒同妖同数值）
  function towerNode(floor) {
    var c = cfg();
    var tw = c.tower || {};
    var f = towerFactor(floor);
    var pool = f.boss ? ["zhenmo"] : (c.demonPool || ["yeyao"]);
    var rng = G.rngStream((G.save && G.save.seed) + (tw.salt || 975000) + floor);
    var id = pool[Math.floor(rng() * pool.length) % pool.length];
    return { type: f.boss ? "boss" : "demon", id: id, floor: floor };
  }
  // 层推进（击杀后）：香火照常 → Boss 层掉法宝 → floor+1 预生成下层节点 → 层间三选一（复用 pending 机制）
  function towerAdvance(run) {
    var c = cfg();
    var tw = c.tower || {};
    var fl = run.floor || 1;
    var boss = (fl % (tw.bossEvery || 5) === 0);
    run.incense += incenseFor(boss ? "boss" : "demon", run);
    if (boss) {
      grantRelic(run); // Boss 层掉法宝（cap 3 沿用 grantRelic）
      // E3 v1.44：第 10 层 Boss 首杀掉梦貘蛋（Beast.onTowerBoss got 判定防重发；beast:got 事件→UI toast）
      Beast.onTowerBoss(fl);
    }
    var nxt = fl + 1;
    run.floor = nxt;
    run.nodes.push(towerNode(nxt)); // chooseCard→advanceNode 泛化路径读取 nodes[step]
    run.phase = "choice";
    run.pending = makeChoice3(run);
    G.saveNow();
    G.emit("dufa:state", { why: "defeated", node: "tower", step: fl });
    return { ok: true, defeated: "tower", last: false, step: fl, floor: nxt };
  }
  // 意图文案（人机全透明；PVP B5 隐藏；E1 tower 第二参 run 传入时按塔因子缩放）
  function intentText(enemy, run) {
    if (enemy.charging) return "蓄力中（下回合攻击×1.6）";
    var it = enemy.intent;
    if (it === "buff") return "蓄威（后续攻击 +2）";
    if (it === "charge") return "蓄力（下次攻击 ×1.6）";
    var mult;
    if (run && run.mode === "tower") mult = towerFactor(run.floor || 1).atk;
    else {
      var sc = cfg().scale || {};
      var s = G.save; var L = (s && s.player && s.player.layer) || 1;
      mult = 1 + (sc.atkR || 0.25) * realmIdx() + (sc.atkL || 0.02) * L;
    }
    var base = Math.round(it * mult) + (enemy.buff || 0) * 2 - (enemy.atkDebuff || 0);
    if (base < 0) base = 0;
    return "攻击 " + base + (enemy.burnStack > 0 ? "（灼 " + enemy.burnStack + "）" : "") + (enemy.buff ? "（蓄威 +" + enemy.buff * 2 + "）" : "");
  }

  // ---------- 节点构建（§4.2：rng 定妖祟变体/事件；顺序固定） ----------
  function buildNodes(run, mode) {
    var c = cfg();
    var tpl = (c.nodes && (c.nodes[mode])) || c.nodes.full;
    var pool = c.demonPool || ["yeyao"];
    var weak2 = [pool[0], pool[1] || pool[0]]; // 野妖/骨妖（教学）
    var late2 = [pool[1] || pool[0], pool[2] || pool[1] || pool[0]]; // 骨妖/火妖
    var events = Object.keys(c.events || {});
    var out = [];
    var pos = 0;
    tpl.forEach(function (type) {
      if (type === "demon") {
        var p = (mode === "full" && pos < 2) ? weak2 : ((mode === "full" && pos === 4) ? late2 : pool);
        var id = p[Math.floor(rngOf(run, 1)[0] * p.length) % p.length];
        out.push({ type: "demon", id: id });
      } else if (type === "xinmo") {
        out.push({ type: "xinmo", id: "xinmo" });
      } else if (type === "event") {
        var eid = events[Math.floor(rngOf(run, 1)[0] * events.length) % events.length];
        out.push({ type: "event", id: eid });
      } else if (type === "boss") {
        out.push({ type: "boss", id: "zhenmo" });
      }
      pos++;
    });
    return out;
  }
  function hasRelic(run, id) { return !!(run && run.relicIds && run.relicIds.indexOf(id) >= 0); }
  function baseEnergy(run) { var c = cfg(); return (c.energy || 3) + (run.buffs.energyAdd || 0); }
  function firstTurnBonus(run) {
    var b = (run.buffs.firstTurnEnergy || 0);
    if (hasRelic(run, "daoju")) b += 1;
    return b;
  }
  function resetBattle(run) {
    run.energy = baseEnergy(run) + firstTurnBonus(run);
    run.block = 0; run.blockNext = 0;
    run.reflect = 0; run.reflectChance = 0;
    run.overflowHeal = 0;
    run.skipEnemy = false;
    run.immuneBigHit = 0;
    run.zuohao = false;
    run.cardsPlayed = 0;
    run.perUse = {};
    run.turn = 1;
    run.energySpent = 0;
  }
  function spawnEnemy(run, nodeId) {
    var e = (run.mode === "tower") ? spawnTowerEnemy(nodeId, (run.nodes[run.step] || {}).floor || run.floor || 1) : spawnEnemyData(nodeId); // E1 tower 塔因子缩放
    if (!e) return;
    // B4 妖祟图鉴首见（只读守卫：spawnEnemy 仅经 start/advanceNode 玩家局内路径被调，此时 meta 槽已存在；
    //   不调 slot() 主动建槽——无槽（理论不达）则跳过，零漂移）
    var dSv = G.save && G.save.flags && G.save.flags.dufa;
    if (dSv && dSv.meta) {
      var ms = dSv.meta.monstersSeen = dSv.meta.monstersSeen || [];
      if (ms.indexOf(e.id) < 0) ms.push(e.id);
    }
    run.enemy = e;
    resetBattle(run);
  }

  // ---------- 法宝（局内遗物，1-3 件） ----------
  function grantRelic(run) {
    var c = cfg();
    if (run.relicIds.length >= 3) return null; // §8.1 上限 3 件
    var all = Object.keys(c.relics || {});
    if (!all.length) return null;
    var avail = all.filter(function (id) { return run.relicIds.indexOf(id) < 0; });
    if (!avail.length) avail = all;
    var id = avail[Math.floor(rngOf(run, 1)[0] * avail.length) % avail.length];
    run.relicIds.push(id);
    if (c.relics[id] && c.relics[id].fx === "hpMaxAdd") run.hpMax += (c.relics[id].v || 0); // 灵铃立即生效
    if (c.relics[id] && c.relics[id].fx === "handMaxAdd") { /* 符匣经 handCap 动态生效 */ }
    var d = slot();
    if (d && d.meta && d.meta.relicsSeen.indexOf(id) < 0) d.meta.relicsSeen.push(id); // 图鉴
    return id;
  }
  function incenseFor(nodeType, run) {
    var c = cfg();
    var inc = (c.incense && c.incense[nodeType]) || 0;
    if (hasRelic(run, "xianglu")) inc = Math.round(inc * (1 + ((c.relics.xianglu && c.relics.xianglu.v) || 0.2))); // 香炉
    return inc;
  }

  // ---------- 卡组（meta 持久） ----------
  function addCardToDeck(cardId) {
    var s = G.save; var c = cfg(); var d = slot();
    if (!d || !s) return false;
    s.inv = s.inv || {};
    if (d.meta.deck.length >= (c.deckMax || 30)) return false; // 满，需先移除
    d.meta.deck.push({ id: cardId, lvl: 0 });
    if (d.meta.cardsSeen.indexOf(cardId) < 0) d.meta.cardsSeen.push(cardId); // 图鉴
    return true;
  }
  function makeChoice3(run) {
    var c = cfg();
    var aff = run.deckRole || "jian";
    var pool = packPool();
    var opts = [];
    // 槽 0：亲和保底（必出当前流派相关卡）；残卷=强制神通
    var rt0 = rollRarityFrom(function (n) { return rngOf(run, n); }, pool);
    opts.push(pickCardOf(function (n) { return rngOf(run, n); }, rt0, aff, hasRelic(run, "canjuan") ? "util" : null));
    // 槽 1/2：任意
    for (var i = 1; i < 3; i++) {
      var rt = rollRarityFrom(function (n) { return rngOf(run, n); }, pool);
      opts.push(pickCardOf(function (n) { return rngOf(run, n); }, rt, null, null));
    }
    return { kind: "choice3", options: opts, aff: aff };
  }

  // ---------- 通用卡牌效果引擎（B2 核心：62 卡数据驱动） ----------
  function applyCard(run, card, def, idx) {
    var c = cfg();
    var r = { ok: true, card: card.id, dmg: 0, drew: 0, blockGained: 0, healed: 0, burn: 0 };
    var lvl = card.lvl || 0;
    // 攻击
    if (def.dmg) {
      var d = effDmg(def, lvl) + (run.buffs.atkAdd || 0);
      if (def.ty === "atk" && hasRelic(run, "jianggu")) d += 2; // 剑骨
      if (hasRelic(run, "xueyu") && run.hp < run.hpMax * 0.3) d = Math.round(d * 1.2); // 血玉
      if (def.lowHpBonus && run.hp < run.hpMax * (def.lowHpFrac || 0.3)) d += def.lowHpBonus; // 剑意
      if (def.stackPerUse) { var cu = (run.perUse[card.id] || 0); d += cu * def.stackPerUse; run.perUse[card.id] = cu + 1; } // 剑来
      if (run.zuohao) d = d * (def.atkMult || 2); // 造化丹
      if (run.mode === "pvp" && def.ifEnemyBlockBonus && run.peer && run.peer.block > 0) d += def.ifEnemyBlockBonus; // 斩仙剑（PVP：读对端留场护体镜像加伤）
      var mult = def.multi ? effMulti(def, lvl) : 1;
      var total = d * mult;
      if (run.mode === "pvp") {
        // B5 PVP：伤害落点=累计待发帧（对端本地权威结算）；pierce 拆分（无视护体部分直扣，不进普通伤）
        var pc = Math.min(def.pierce || 0, total);
        run.pendingDmg += total - pc;
        if (pc > 0) run.pendingPierce += pc;
        if (def.stripBlock) run.pendingStrip += def.stripBlock; // 破妄（作用对象=对端护体，由对端结算）
        if (def.stripAllBlock) run.pendingStripAll += 1;        // 至高剑道（清对端全部护体）
        r.dmg = total;
      } else {
        run.enemy.hp -= total; r.dmg = total;
        if (def.burn) { var b = def.burn + (hasRelic(run, "leishu") ? 2 : 0); run.enemy.burnStack = (run.enemy.burnStack || 0) + b; r.burn = b; } // 灼烧+雷枢
        if (def.enemyAtkDown) { run.enemy.atkDebuff = (run.enemy.atkDebuff || 0) + def.enemyAtkDown; } // 冰绫/山崩
      }
      // 剑冢：出攻击牌 10% 再抽
      if (def.ty === "atk" && (run.buffs.atkDrawChance || 0) > 0 && rngOf(run, 1)[0] < run.buffs.atkDrawChance) {
        r.drew += drawCards(run, run.buffs.atkDraw || 1, handCap(run)).length;
      }
      if (def.drawChance && rngOf(run, 1)[0] < def.drawChance) { // 风刃
        r.drew += drawCards(run, def.draw || 1, handCap(run)).length;
      }
      if (def.selfDmg) { run.hp -= def.selfDmg; r.selfDmg = def.selfDmg; } // 阴阳丹
    }
    // 防御
    if (def.block) {
      var bl = effBlock(def, lvl) + (run.buffs.blockAdd || 0);
      if (run.zuohao) bl = bl * (def.blockMult || 2); // 造化丹
      run.block += bl; r.blockGained = bl;
      if (def.overflowHeal) run.overflowHeal = (run.overflowHeal || 0) + bl; // 不灭金身
      if (def.blockNext) run.blockNext = (run.blockNext || 0) + def.blockNext; // 龟壳
      if (def.reflect) { run.reflect = (run.reflect || 0) + def.reflect; run.reflectChance = Math.max(run.reflectChance || 0, def.reflectChance || 0); } // 镜影/玄武盾
    }
    // 治疗
    if (def.heal) { var h = Math.min(def.heal, run.hpMax - run.hp); run.hp += h; r.healed = h; }
    // 抽牌
    if (def.draw && !def.drawChance) r.drew += drawCards(run, def.draw, handCap(run)).length;
    // 神通 buff（局内持久，跨节点）
    if (def.energyAdd) run.buffs.energyAdd += def.energyAdd;
    if (def.drawAdd) run.buffs.drawAdd += def.drawAdd;
    if (def.atkAdd) run.buffs.atkAdd += def.atkAdd;
    if (def.blockAdd) run.buffs.blockAdd += def.blockAdd;
    if (def.immBurn) run.buffs.immBurn = true;
    if (def.firstTurnEnergy) run.buffs.firstTurnEnergy += def.firstTurnEnergy;
    if (def.atkDrawChance) run.buffs.atkDrawChance += def.atkDrawChance;
    if (def.atkDraw) run.buffs.atkDraw = def.atkDraw;
    if (def.danCostReduce) run.buffs.danCostReduce += def.danCostReduce;
    if (def.returnEnergyEvery) { run.buffs.returnEnergyEvery = def.returnEnergyEvery; run.buffs.returnEnergy = def.returnEnergy || 1; }
    if (def.intentPeek && run.mode !== "pvp") run.buffs.intentPeek = def.intentPeek;
    if (def.enemyDmgReduce && run.mode !== "pvp") run.buffs.enemyDmgReduce = Math.max(run.buffs.enemyDmgReduce || 0, def.enemyDmgReduce); // 太虚镜
    // 丹符特殊（敌意图类字段 PVP 全部无效跳过——B5 裁决）
    if (def.immuneBigHit && run.mode !== "pvp") run.immuneBigHit = Math.max(run.immuneBigHit || 0, def.immuneBigHit); // 金身丹
    if (def.skipEnemyTurn && run.mode !== "pvp") run.skipEnemy = true; // 定海丹
    if (def.reviveOnce && !run.reviveUsed) run.reviveArmed = true; // 轮回丹（每局 1 次）
    if (def.upgradeRandomHand) { // 洗髓丹
      var pool = run.hand.filter(function (x, i2) { return i2 !== idx; });
      if (pool.length) {
        var t = pool[Math.floor(rngOf(run, 1)[0] * pool.length) % pool.length];
        var td = c.cards[t.id];
        if (td && (t.lvl || 0) < maxLvlOf(td.rt)) { t.lvl = (t.lvl || 0) + 1; r.upgraded = t.id; }
      }
    }
    if (def.atkMult) run.zuohao = true; // 造化丹（atkMult 标记激活）
    return r;
  }

  // ---------- 开局（玩家动作：扣入场费 → 构建节点 → 洗牌 → 起手） ----------
  // by：开局来源 "manual"（玩家点按钮，默认）| "auto"（托管脚本局）；托管只打/只清自己的局（auto.js 按 run.by 分流）
  function start(mode, by) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (G.__sim) return { ok: false, reason: "sim 不参斗法" }; // 零漂移双保险（auto 不引用本 API）
    if (mode !== "full" && mode !== "quick" && mode !== "pvp" && mode !== "tower") mode = "full"; // B5：白名单加 pvp；E1：加 tower
    var d = slot();
    if (d.run) return { ok: false, reason: "已有进行中的对局" };
    if (mode === "pvp") return { ok: false, reason: "联机对局请用「联机·托管 / 联机·连接」入口" }; // B5：PVP 走专用入口（role 由 pvpHost/pvpJoin 传入，防误触走人机逻辑）
    var cost = (mode === "tower") ? 0 : entryCost(mode); // E1：仙魔塔不扣入场费（后期内容，塔本身即挑战）
    if (s.money < cost) return { ok: false, reason: "灵石不足（需 " + G.money.fmt(cost) + "）" }; // v1.52：四档格式
    if (cost > 0) {
      s.money -= cost;
      G.flowItem("dufa", "money", -cost);
    }
    var c = cfg();
    var run = {
      mode: mode, by: by === "auto" ? "auto" : "manual",
      seed: s.seed, seq: 0,
      hp: hpMaxOf(), hpMax: hpMaxOf(), incense: sealIncense(), // E2：轮回印 dufaIncense 生效档起手（无档=0 原值）
      relicIds: [], nodes: [], step: 0, phase: "battle", pending: null,
      deckRole: d.meta.deckRole || "jian",
      drawPile: [], hand: [], discPile: [],
      enemy: null, energy: c.energy || 3, block: 0,
      buffs: { atkAdd: 0, blockAdd: 0, energyAdd: 0, drawAdd: 0, immBurn: false, atkDrawChance: 0, atkDraw: 0, danCostReduce: 0, returnEnergyEvery: 0, returnEnergy: 0, firstTurnEnergy: 0, intentPeek: 0, enemyDmgReduce: 0 },
      reviveArmed: false, reviveUsed: false,
      perUse: {}, turn: 1, t0: G.now(), cost: cost
    };
    if (mode === "tower") {
      run.floor = 1; // E1：塔局=无限层（nodes 动态追加，advanceNode 泛化路径不变）
      run.nodes = [towerNode(1)];
    } else {
      run.nodes = buildNodes(run, mode);
    }
    var deck = d.meta.deck.map(function (x) { return { id: x.id, lvl: 0 }; });
    run.drawPile = shuffleInto(run, deck.slice());
    spawnEnemy(run, run.nodes[0].id);
    run.hand = drawCards(run, (c.handSize || 5), (c.handMax || 7));
    d.run = run;
    d.lastSettle = null;
    G.saveNow();
    G.emit("dufa:state", { why: "start" });
    return { ok: true, enemy: run.enemy.name, hand: run.hand.map(function (x) { return x.id; }), nodes: run.nodes.map(function (n) { return n.type; }) };
  }

  // ---------- 出牌（灵气校验 → applyCard → 敌/玩家判定） ----------
  function playCard(idx) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var run = runOf();
    if (!run) return { ok: false, reason: "无进行中的对局" };
    if (run.mode === "pvp") return pvpPlayCard(idx); // B5：联机分流（人机路径不动）
    if (run.phase !== "battle" || !run.enemy) return { ok: false, reason: "非战斗中" };
    var card = run.hand[idx];
    if (!card) return { ok: false, reason: "无此手牌" };
    var c = cfg();
    var def = c.cards && c.cards[card.id];
    if (!def) return { ok: false, reason: "未知卡" };
    var cost = effCost(run, def);
    if (run.energy < cost) return { ok: false, reason: "灵气不足" };
    run.energy -= cost;
    run.energySpent = (run.energySpent || 0) + cost;
    // 万法归一：每打出 N 张牌回灵气
    run.cardsPlayed = (run.cardsPlayed || 0) + 1;
    if ((run.buffs.returnEnergyEvery || 0) > 0 && (run.cardsPlayed % run.buffs.returnEnergyEvery === 0)) {
      run.energy += (run.buffs.returnEnergy || 1);
    }
    var r = applyCard(run, card, def, idx);
    run.hand.splice(idx, 1);
    run.discPile.push(card);
    // 敌死
    if (run.enemy.hp <= 0) {
      run.enemy.hp = 0;
      G.saveNow();
      return onEnemyDefeated(run);
    }
    // 玩家死（自损/阴阳丹等）
    if (run.hp <= 0) {
      if (run.reviveArmed && !run.reviveUsed) { run.hp = 25; run.reviveArmed = false; run.reviveUsed = true; }
      else { run.hp = 0; G.saveNow(); return settle("loss"); }
    }
    G.saveNow();
    G.emit("dufa:state", { why: "play" });
    return r;
  }

  // ---------- 结束回合（敌灼烧 → 敌行动 → 死亡判定 → 不灭金身 → 新玩家回合） ----------
  function endTurn() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var run = runOf();
    if (!run) return { ok: false, reason: "无进行中的对局" };
    if (run.mode === "pvp") return pvpEndTurn(); // B5：联机分流（人机路径不动）
    if (run.phase !== "battle" || !run.enemy) return { ok: false, reason: "非战斗中" };
    var e = run.enemy;
    var mult = (run.mode === "tower") ? towerFactor(run.floor || 1).atk : atkMult(); // E1：塔局意图伤害按塔因子（人机不变）
    var c = cfg();
    var acted = "";
    // A) 敌方回合开始：敌身上的灼烧 DoT（玩家攻击牌施加）
    if (e.burnStack > 0) {
      e.hp -= e.burnStack; e.burnStack -= 1;
      if (e.hp <= 0) { e.hp = 0; G.saveNow(); return onEnemyDefeated(run); }
    }
    // B) 敌行动（按已显示意图）
    if (run.skipEnemy) {
      run.skipEnemy = false; acted = "skip"; // 定海丹：敌本回合意图作废
    } else {
      var it = e.intent;
      if (typeof it === "number") {
        var dmg = Math.round(it * mult) + (e.buff || 0) * 2 - (e.atkDebuff || 0);
        if (dmg < 0) dmg = 0;
        if (e.charging) { dmg = Math.round(dmg * 1.6); e.charging = false; }
        if (run.buffs.enemyDmgReduce) dmg = Math.round(dmg * (1 - run.buffs.enemyDmgReduce)); // 太虚镜
        if (run.immuneBigHit > 0 && dmg >= run.immuneBigHit) { dmg = 0; run.immuneBigHit = 0; } // 金身丹
        var hit = Math.min(dmg, run.block);
        run.block -= hit;
        run.hp -= (dmg - hit);
        acted = "attack";
        if ((run.reflect || 0) > 0) { // 镜影(30%)/玄武盾(必反)
          var ref = run.reflect; run.reflect = 0;
          var rc = run.reflectChance; run.reflectChance = 0;
          if (rc > 0 && rngOf(run, 1)[0] >= rc) ref = 0;
          if (ref > 0) e.hp -= ref;
        }
        if (e.hp <= 0) { e.hp = 0; G.saveNow(); return onEnemyDefeated(run); }
      } else if (it === "buff") { e.buff = (e.buff || 0) + 1; acted = "buff"; }
      else if (it === "charge") { e.charging = true; acted = "charge"; }
    }
    e.t += 1;
    e.intent = e.intents[e.t % e.intents.length];
    // C) 玩家死亡判定（含轮回丹免死）
    if (run.hp <= 0) {
      if (run.reviveArmed && !run.reviveUsed) { run.hp = 25; run.reviveArmed = false; run.reviveUsed = true; }
      else { run.hp = 0; G.saveNow(); return settle("loss"); }
    }
    // D) 不灭金身：未消耗护体转回火（block 清零前）
    if (run.overflowHeal > 0) {
      var oh = Math.min(run.block, run.overflowHeal, run.hpMax - run.hp);
      if (oh > 0) run.hp += oh;
      run.overflowHeal = 0;
    }
    // E) 新玩家回合：火妖灼烧（敌特质，扣玩家）→ 造化丹自损 → block 清零+龟壳 → 玉碗 → 灵气(阵盘) → 补抽
    if (e.burn && !run.buffs.immBurn && !hasRelic(run, "jingxinger")) { // 静心/镜心 免疫
      run.hp -= e.burn;
      if (run.hp <= 0) {
        if (run.reviveArmed && !run.reviveUsed) { run.hp = 25; run.reviveArmed = false; run.reviveUsed = true; }
        else { run.hp = 0; G.saveNow(); return settle("loss"); }
      }
    }
    if (run.zuohao) { // 造化丹每回合自损
      run.hp -= 4;
      if (run.hp <= 0) {
        if (run.reviveArmed && !run.reviveUsed) { run.hp = 25; run.reviveArmed = false; run.reviveUsed = true; }
        else { run.hp = 0; G.saveNow(); return settle("loss"); }
      }
    }
    run.block = 0;
    if (run.blockNext) { run.block += run.blockNext; run.blockNext = 0; } // 龟壳
    if (hasRelic(run, "yawan")) run.block += 5; // 玉碗
    run.turn += 1;
    run.energy = baseEnergy(run);
    if (hasRelic(run, "zhenpan") && run.turn >= 5) run.energy += 1; // 阵盘
    drawCards(run, ((c.handSize || 5) + (run.buffs.drawAdd || 0)) - run.hand.length, handCap(run));
    G.saveNow();
    G.emit("dufa:state", { why: "endTurn", acted: acted });
    return { ok: true, acted: acted };
  }

  // ---------- 节点过渡（击杀 → 奖励 → 下一节点） ----------
  function advanceNode(run) {
    run.step += 1;
    run.pending = null;
    var node = run.nodes[run.step];
    if (node.type === "event") {
      run.enemy = null;
      run.phase = "choice";
      run.pending = { kind: "event", id: node.id };
    } else {
      run.phase = "battle";
      spawnEnemy(run, node.id);
    }
  }
  function onEnemyDefeated(run) {
    if (hasRelic(run, "liantai")) run.hp = Math.min(run.hpMax, run.hp + 5); // 莲台每胜+5
    if (run.mode === "tower") return towerAdvance(run); // E1：塔局层推进（分流，人机节点逻辑不动）
    var node = run.nodes[run.step];
    var isLast = run.step >= run.nodes.length - 1;
    if (isLast) {
      if (node.type === "boss") {
        run.incense += incenseFor("boss", run);
        grantRelic(run); // Boss 掉法宝
      }
      G.saveNow();
      return settle("win");
    }
    if (node.type === "demon") {
      run.incense += incenseFor("demon", run);
      run.phase = "choice";
      run.pending = makeChoice3(run);
    } else if (node.type === "xinmo") {
      run.incense += incenseFor("xinmo", run);
      if (run.mode === "full") grantRelic(run); // 心魔 elite 法宝（full only）
      run.phase = "choice";
      run.pending = makeChoice3(run);
    } else {
      advanceNode(run); // 兜底
    }
    G.saveNow();
    G.emit("dufa:state", { why: "defeated", node: node.type, step: run.step });
    return { ok: true, defeated: node.type, last: false, step: run.step };
  }

  // ---------- 三选一（节点奖励：加入卡组+本局牌堆） ----------
  function chooseCard(idx) {
    var run = runOf();
    if (!run) return { ok: false, reason: "无进行中的对局" };
    if (run.phase !== "choice" || !run.pending || run.pending.kind !== "choice3") return { ok: false, reason: "当前非选卡" };
    if (idx < 0 || idx >= run.pending.options.length) return { ok: false, reason: "无效选项" };
    var cardId = run.pending.options[idx];
    var added = addCardToDeck(cardId);
    run.discPile.push({ id: cardId, lvl: 0 }); // 本局牌堆（弃牌堆重洗后可用）
    run.pending = null;
    advanceNode(run);
    G.saveNow();
    G.emit("dufa:state", { why: "choice", card: cardId, added: added, step: run.step });
    return { ok: true, card: cardId, added: added };
  }

  // ---------- 事件（节点 6，各 2 选项） ----------
  function applyEventFx(run, fx, v, evId) {
    var c = cfg();
    switch (fx) {
      case "heal": run.hp = Math.min(run.hpMax, run.hp + v); return "心火 +" + v;
      case "incense":
        var inc = Math.round(v * (hasRelic(run, "xianglu") ? 1.2 : 1));
        run.incense += inc; return "香火 +" + inc;
      case "money": G.save.money += v; G.flow("dufa", { money: v }); return "灵石 +" + v;
      case "peekBoss": run.peekBoss = true; return "已预知 Boss 完整意图";
      case "rerollRelic":
        run.hp = Math.max(1, run.hp - v);
        if (run.relicIds.length) run.relicIds.pop();
        grantRelic(run);
        return "自损 " + v + " 心火，重 roll 法宝";
      case "gamble":
        if (run.incense >= v) {
          run.incense -= v;
          if (rngOf(run, 1)[0] < 0.5) {
            var zhen = Object.keys(c.cards).filter(function (id) { return c.cards[id].rt === "zhen" && c.cards[id].ty !== "base"; });
            if (!zhen.length) zhen = Object.keys(c.cards);
            var id = zhen[Math.floor(rngOf(run, 1)[0] * zhen.length) % zhen.length];
            var added = addCardToDeck(id);
            run.discPile.push({ id: id, lvl: 0 });
            return "搏得「" + c.cards[id].name + "」" + (added ? "" : "（卡组已满）");
          } else {
            run.hp = Math.max(1, run.hp - 5);
            return "搏空，心火 -5";
          }
        }
        return "香火不足，未赌";
    }
    return "";
  }
  function eventChoice(optIdx) {
    var run = runOf();
    if (!run) return { ok: false, reason: "无进行中的对局" };
    if (run.phase !== "choice" || !run.pending || run.pending.kind !== "event") return { ok: false, reason: "当前非事件" };
    var ev = cfg().events[run.pending.id];
    if (!ev || !ev.opts || !ev.opts[optIdx]) return { ok: false, reason: "无效选项" };
    var o = ev.opts[optIdx];
    var msg = applyEventFx(run, o.fx, o.v, ev.id);
    run.pending = null;
    advanceNode(run);
    G.saveNow();
    G.emit("dufa:state", { why: "event", id: ev.id, opt: o.id, step: run.step });
    return { ok: true, id: ev.id, fx: o.fx, msg: msg };
  }

  // ---------- 局内升级（香火，临时） ----------
  function upgradeCard(pile, idx) {
    var run = runOf();
    if (!run) return { ok: false, reason: "无进行中的对局" };
    var c = cfg();
    var arr = pile === "hand" ? run.hand : (pile === "draw" ? run.drawPile : run.discPile);
    if (!arr || !arr[idx]) return { ok: false, reason: "无此牌" };
    var card = arr[idx];
    var def = c.cards && c.cards[card.id];
    if (!def) return { ok: false, reason: "未知卡" };
    var eff = effRarity(def.rt, card.lvl || 0);
    var cost = upCostOf(eff);
    if (cost == null || (card.lvl || 0) >= maxLvlOf(def.rt)) return { ok: false, reason: "已达最高档" };
    if (run.incense < cost) return { ok: false, reason: "香火不足（需 " + cost + "）" };
    run.incense -= cost;
    card.lvl = (card.lvl || 0) + 1;
    G.saveNow();
    G.emit("dufa:state", { why: "upgrade", card: card.id, lvl: card.lvl });
    return { ok: true, card: card.id, lvl: card.lvl, cost: cost, incense: run.incense };
  }

  // ---------- 卡组视图 / 移除 / 切换流派 ----------
  function decks() {
    var d = slot(); var c = cfg();
    var role = d.meta.deckRole || "jian";
    var lvl = d.meta.lvl || 0;
    var sd = c.starterDecks || {};
    var roles = Object.keys(sd).map(function (k) {
      return { id: k, name: sd[k].name, lvl: sd[k].lvl, active: k === role, canUse: lvl >= sd[k].lvl };
    });
    return {
      role: role, metaLvl: lvl, deckMax: c.deckMax || 30,
      cards: (d.meta.deck || []).map(function (x) {
        var def = (c.cards && c.cards[x.id]) || {};
        return { id: x.id, lvl: x.lvl, name: def.name || x.id, rt: def.rt, ty: def.ty, base: def.rt === "base" };
      }),
      roles: roles
    };
  }
  function removeCard(metaIdx) {
    var s = G.save; var d = slot(); var c = cfg();
    if (!d.meta || !Array.isArray(d.meta.deck)) return { ok: false, reason: "无卡组" };
    if (metaIdx < 0 || metaIdx >= d.meta.deck.length) return { ok: false, reason: "无效索引" };
    if (d.run) return { ok: false, reason: "对局中不可移除" };
    var card = d.meta.deck[metaIdx];
    var def = c.cards && c.cards[card.id];
    if (def && def.rt === "base") return { ok: false, reason: "基础牌不可移除" };
    d.meta.deck.splice(metaIdx, 1);
    G.saveNow();
    G.emit("dufa:state", { why: "remove", card: card.id });
    return { ok: true, card: card.id };
  }
  function switchDeck(role) {
    var d = slot(); var c = cfg(); var sd = c.starterDecks || {};
    if (!sd[role]) return { ok: false, reason: "未知流派" };
    if ((d.meta.lvl || 0) < sd[role].lvl) return { ok: false, reason: "道行不足（需 " + sd[role].lvl + "）" };
    if (d.run) return { ok: false, reason: "对局中不可换卡组" };
    if (d.meta.deckRole !== role) {
      d.meta.deckRole = role;
      d.meta.deck = expandDeck(sd[role].cards); // MVP：换流派=用该流派起始卡组
    }
    G.saveNow();
    G.emit("dufa:state", { why: "switchDeck", role: role });
    return { ok: true, role: role };
  }

  // ---------- 结算（胜利核销每日额度+周计数；幂等：lastSettle 缓存） ----------
  function curLayerNeed() {
    var s = G.save;
    var r = null;
    (T().realm || []).forEach(function (x) { if (x.id === s.player.realm) r = x; });
    if (!r) return 1000;
    var cp = r.cultPer || [];
    if (!cp.length) return 1000;
    return cp[Math.min(s.player.layer, cp.length) - 1];
  }
  function grantPackCard(rngFn) {
    var pool = packPool();
    var rt = rollRarityFrom(rngFn, pool);
    var id = pickCardOf(rngFn, rt, null, null);
    var added = addCardToDeck(id);
    return { id: id, added: added };
  }
  function settle(result) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var d = s.flags && s.flags.dufa;
    if (!d) return { ok: false, reason: "无进行中的对局" };
    if (!d.run) {
      return d.lastSettle || { ok: false, reason: "无进行中的对局" };
    }
    if (d.run.mode === "pvp") return pvpSettle(result); // B5：联机分流（不核销 daily/不计 weekly/无产出，人机分支逐字节不动）
    if (d.run.mode === "tower") return towerSettle(result); // E1：塔局分流（死亡/退出同待遇，人机分支不动）
    if (result !== "win" && result !== "loss" && result !== "quit") result = "quit";
    var c = cfg();
    var m = d.meta;
    var xp = (c.xp && c.xp[result]) || (c.xp && c.xp.quit) || 10;
    m.xp = (m.xp || 0) + xp;
    var reached = levelUp(d); // B4 道行升级（连跳/封顶）
    if (reached.length) G.emit("dufa:levelup", { lvl: reached[reached.length - 1], levels: reached });
    if (result === "win") m.wins = (m.wins || 0) + 1; else m.losses = (m.losses || 0) + 1;
    var isQuick = d.run.mode === "quick";
    var out = { ok: true, result: result, blessed: false, cult: 0, money: 0, waste: 0, packs: 0, relics: (d.run.relicIds || []).length, xp: xp, leveledTo: reached.length ? reached[reached.length - 1] : null, entry: d.run.cost, by: d.run.by || "manual" };
    if (result === "win") {
      // 每日限额核销（§6.3）：date=今日 && won<1 → 赐福局全额，否则历练局
      var day = dayNo();
      var daily = d.daily || { date: day, won: 0 };
      if (daily.date !== day) daily = { date: day, won: 0 };
      if (daily.won < 1) {
        daily.won = 1;
        var mult = 1;
        try { if (Cult && Cult.canBreakthrough && Cult.canBreakthrough().ok) mult += 0.5; } catch (e) { /* 容错：倍率 1 */ }
        mult += (d.run.relicIds.length) * 0.15; // §6.2 法宝数×0.15
        var half = isQuick ? 0.5 : 1; // §4.1 速斗奖励×0.5
        out.cult = Math.floor(curLayerNeed() * (c.cultRate || 0.08) * mult * half);
        out.money = Math.floor(d.run.cost * (c.moneyBack || 1.2) * half * moneyMult(d)); // B4：灵石产出×道行乘区
        out.blessed = true;
        // 残丹（full 1，+30% 再+1；quick 无 Boss=0）
        if (!isQuick) {
          out.waste = 1;
          if (rngOf(d.run, 1)[0] < 0.3) out.waste += 1;
        }
        out.packs = 1; // 卡包 1 张
        s.inv = s.inv || {};
        s.player.cult = (s.player.cult || 0) + out.cult;
        s.money += out.money;
        s.inv.waste_juqi = (s.inv.waste_juqi || 0) + out.waste;
        G.flow("dufa", { money: out.money, waste_juqi: out.waste }); // 修为走 s.player.cult 直灌（下 tick 既有 settle 自然升层）
        // 卡包发牌（in-run rng，确定性）
        var got = [];
        for (var i = 0; i < out.packs; i++) got.push(grantPackCard(function (n) { return rngOf(d.run, n); }));
        out.cards = got;
      }
      d.daily = daily;
    }
    // 周奖励计数（完局：win/loss/quit 均计，人机；联机 B5 不计）
    var wkNow = weeklyWeek();
    if (!d.weekly || d.weekly.week !== wkNow) d.weekly = { week: wkNow, played: 0, claimed: false };
    d.weekly.played = (d.weekly.played || 0) + 1;
    d.run = null;
    d.lastSettle = out;
    G.saveNow();
    G.emit("dufa:state", { why: "settle", result: result });
    return out;
  }
  // ---------- E1 仙魔塔结算（死亡/退出同待遇）：xp=xpPerFloor×到达层数；meta.towerBest 惰性纪录。
  // 不核销 daily、不计 weekly、不进 wins/losses、无灵石/修为/卡包产出；本局已获得的法宝/三选一卡不回收。
  function towerSettle(result) {
    var s = G.save;
    var d = s.flags && s.flags.dufa;
    if (!d || !d.run) return d && d.lastSettle || { ok: false, reason: "无进行中的对局" };
    var c = cfg();
    var tw = c.tower || {};
    var fl = d.run.floor || 1;
    var xp = (tw.xpPerFloor || 3) * fl;
    var m = d.meta;
    m.xp = (m.xp || 0) + xp;
    var reached = levelUp(d);
    if (reached.length) G.emit("dufa:levelup", { lvl: reached[reached.length - 1], levels: reached });
    var newBest = fl > (m.towerBest || 0);
    if (newBest) m.towerBest = fl;
    var out = { ok: true, mode: "tower", result: result, floor: fl, best: m.towerBest, newBest: newBest,
      blessed: false, cult: 0, money: 0, waste: 0, packs: 0, relics: (d.run.relicIds || []).length,
      xp: xp, leveledTo: reached.length ? reached[reached.length - 1] : null, entry: 0, by: "manual" };
    d.run = null;
    d.lastSettle = out;
    G.saveNow();
    G.emit("dufa:state", { why: "settle", result: result });
    return out;
  }
  function dismissSettle() {
    var s = G.save;
    if (!s || !s.flags || !s.flags.dufa) return { ok: false };
    if (s.flags.dufa.lastSettle) {
      s.flags.dufa.lastSettle = null;
      G.saveNow();
      G.emit("dufa:state", { why: "dismiss" });
    }
    return { ok: true };
  }

  // ---------- 退出本局（按败北 50% 安慰口径：仅 XP+周计数） ----------
  function abandon() {
    var run = runOf();
    if (!run) return { ok: false, reason: "无进行中的对局" };
    if (run.mode === "pvp") return pvpQuit(); // B5：联机退出=发 quit 帧+作废（不进任何计数）
    return settle("quit"); // E1：tower 局经 settle 内分流走 towerSettle（quit 与死亡同待遇，无入场费可退）
  }

  // ================= B5 联机（斗法 PVP）：WS 18925 IP:port 直连、无中心服务器、双方本地权威 =================
  // 协议（文本 JSON）：hello（B→A）/ start（A→B）/ turn（当前行动方→对方）/ end（败方→胜方）/ quit（任一方）。
  // 先手恒 host；seed 仅作对局号（各端用自身存档 seed 洗各自牌堆）；敌意图类字段 PVP 全部无效跳过；
  // 胜负计入 meta.wins/losses（xp=tables.dufa.pvp.xp，不核销 daily/不计 weekly）；断线走 pvpVoid 作废不计数。
  // 发帧统一走 netOut：host→pywebview net_send（launch.py PvpNetServer 回推）；client→浏览器 WebSocket；
  // node/降级环境推入 _pvpTest.sentFrames 供 smoke 断言（环境探测照 sound.js 惯例）。
  var pvpWs = null;        // client 方 WebSocket 引用（host 方走 Python server）
  var pvpWsClosed = false; // 主动关闭标记（防 onclose 误触发 pvpVoid）
  function jsApi() {
    // pywebview 桥（桌面通道）；浏览器双通道/node 下为 null
    try {
      if (typeof window !== "undefined" && window.pywebview && window.pywebview.api) return window.pywebview.api;
    } catch (e) { /* 降级 */ }
    return null;
  }
  function otherRole(run) { return run.role === "host" ? "client" : "host"; }
  function deckNameOf(run) {
    var sd = (cfg().starterDecks || {})[run.deckRole || "jian"];
    return (sd && sd.name) || run.deckRole || "jian";
  }
  function playerName() {
    var s = G.save;
    return (s && s.player && s.player.name) || "无名修士";
  }
  function netOut(obj) {
    var run = runOf();
    if (!run || run.mode !== "pvp") return false;
    if (run.role === "host") {
      var ap = jsApi();
      if (ap && typeof ap.net_send === "function") {
        try { ap.net_send(JSON.stringify(obj)); return true; } catch (e) { /* 落捕获 */ }
      }
      _pvpTest.sentFrames.push(obj); // node/浏览器降级：捕获供 smoke/E2E 断言
      return false;
    }
    if (pvpWs) {
      try { pvpWs.send(JSON.stringify(obj)); return true; } catch (e) { /* 落捕获 */ }
    }
    _pvpTest.sentFrames.push(obj);
    return false;
  }
  // PVP 局构造（pvpHost/pvpJoin/smoke 共用内部路径）：不扣入场费、不建节点、不 spawnEnemy。
  // seed=存档 seed 仅作对局号；phase="waitPeer"（host 收 hello / client 收 start 转 battle）。
  function _pvpStartLocal(role) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var d = slot();
    if (d.run) return { ok: false, reason: "已有进行中的对局" };
    var c = cfg();
    var pv = c.pvp || { hp: 120, energy: 3, hand: 5 };
    var run = {
      mode: "pvp", role: role === "client" ? "client" : "host", by: "manual",
      seed: s.seed, seq: 0,
      hp: pv.hp || 120, hpMax: pv.hp || 120, incense: 0,
      relicIds: [], nodes: [], step: 0, pending: null,
      phase: "waitPeer",
      pendingDmg: 0, pendingPierce: 0, pendingStrip: 0, pendingStripAll: 0,
      deckRole: d.meta.deckRole || "jian",
      drawPile: [], hand: [], discPile: [],
      enemy: null, energy: pv.energy || 3, block: 0,
      peer: { name: "", hp: pv.hp || 120, hpMax: pv.hp || 120, block: 0, deckName: "" },
      buffs: { atkAdd: 0, blockAdd: 0, energyAdd: 0, drawAdd: 0, immBurn: false, atkDrawChance: 0, atkDraw: 0, danCostReduce: 0, returnEnergyEvery: 0, returnEnergy: 0, firstTurnEnergy: 0, intentPeek: 0, enemyDmgReduce: 0 },
      reviveArmed: false, reviveUsed: false,
      perUse: {}, turn: 1, t0: G.now(), cost: 0
    };
    var deck = d.meta.deck.map(function (x) { return { id: x.id, lvl: 0 }; });
    run.drawPile = shuffleInto(run, deck.slice());
    run.hand = drawCards(run, pv.hand || 5, c.handMax || 7);
    d.run = run;
    d.lastSettle = null;
    G.saveNow();
    G.emit("dufa:state", { why: "pvpstart" });
    return { ok: true, role: run.role };
  }
  // 托管（host 方）：懒启动 PvpNetServer（launch.py），构造 run 等 hello。浏览器通道无桥→拒绝。
  function pvpHost() {
    if (G.__sim) return { ok: false, reason: "sim 不参斗法" };
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var ap = jsApi();
    if (!ap || typeof ap.net_host !== "function") return { ok: false, reason: "仅桌面版支持托管联机（浏览器通道无 WS 服务）" };
    try {
      var pr = ap.net_host();
      if (pr && typeof pr.then === "function") {
        // pywebview 6.x js_api 返回 Promise：受理后异步完成（结果经 toast+dufa:state 驱动 UI）
        pr.then(function (res) {
          res = res || {};
          if (!res.ok) { G.emit("toast", { msg: "托管服务未就绪（端口可能被占用）" }); return; }
          var built = _pvpStartLocal("host");
          if (!built.ok) { G.emit("toast", { msg: built.reason || "开托管失败" }); return; }
          G.emit("toast", { msg: "托管已就绪（端口 " + (res.port || 18925) + "），等待对手连接" });
          G.emit("dufa:state", { why: "pvp" });
        }).catch(function () { G.emit("toast", { msg: "托管服务调用失败" }); });
        return { accepted: true };
      }
      if (!pr || !pr.ok) return { ok: false, reason: "托管服务未就绪" };
      var built = _pvpStartLocal("host");
      if (!built.ok) return built;
      return { ok: true, role: "host", port: pr.port || 18925 };
    } catch (e) { return { ok: false, reason: "托管调用异常" }; }
  }
  // 连接（client 方）：浏览器/桌面都走 JS new WebSocket；onopen 发 hello；onclose 对局中→作废。
  function pvpJoin(addr) {
    if (G.__sim) return { ok: false, reason: "sim 不参斗法" };
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (typeof WebSocket === "undefined") return { ok: false, reason: "当前环境不支持 WebSocket" };
    addr = String(addr || "").trim();
    if (!addr) return { ok: false, reason: "请填写对手 IP:port" };
    var remember = addr; // P2 连接地址记忆（原样输入，不含协议前缀；转世整清可接受）
    if (!/^wss?:\/\//.test(addr)) addr = "ws://" + addr;
    var built = _pvpStartLocal("client");
    if (!built.ok) return built;
    var fd = s.flags && s.flags.dufa;
    if (fd) fd.lastAddr = remember; // 成功发起后才记（失败地址不污染记忆）
    pvpWsClosed = false;
    try {
      pvpWs = new WebSocket(addr);
    } catch (e) {
      pvpWs = null;
      pvpVoid();
      return { ok: false, reason: "连接失败（地址非法或不可达）" };
    }
    pvpWs.onopen = function () { try { netOut({ t: "hello", ver: 1, name: playerName() }); } catch (e2) { /* 忽略 */ } };
    pvpWs.onmessage = function (ev) { try { onPeer(JSON.parse(ev.data)); } catch (e2) { /* 非法帧忽略 */ } };
    pvpWs.onclose = function () {
      var alive = pvpWs;
      pvpWs = null;
      if (pvpWsClosed) return;
      var r = runOf();
      if (alive && r && r.mode === "pvp") pvpVoid(); // 断线→本局作废（不进任何计数）
    };
    pvpWs.onerror = function () { /* onclose 会跟随触发，统一在 onclose 处理 */ };
    return { ok: true, role: "client" };
  }
  function pvpWsClose() {
    pvpWsClosed = true;
    if (pvpWs) {
      try { pvpWs.close(); } catch (e) { /* 忽略 */ }
    }
    pvpWs = null;
  }
  // 收帧分派（内部，供 ui net 桥/测试钩子调）
  function onPeer(msg) {
    if (!msg || typeof msg !== "object") return { ok: false, reason: "非法帧" };
    var run = runOf();
    if (!run || run.mode !== "pvp") return { ok: false, reason: "无联机对局" };
    if (msg.t === "hello") {
      // host：回发 start 帧（seed=对局号/pvp 配置/流派名）并转入 battle（先手恒 host）
      if (run.role !== "host" || run.phase !== "waitPeer") return { ok: false, reason: "状态不符" };
      run.peer.name = String(msg.name || "对手").slice(0, 12);
      var c = cfg();
      var pv = c.pvp || { hp: 120, energy: 3, hand: 5 };
      netOut({ t: "start", seed: run.seed, pvp: { hp: pv.hp || 120, energy: pv.energy || 3, hand: pv.hand || 5, comp: pv.comp || 0 }, deckName: deckNameOf(run) });
      run.phase = "battle";
      G.saveNow();
      G.emit("dufa:state", { why: "pvppeer" });
      return { ok: true };
    }
    if (msg.t === "start") {
      // client：填 peer 镜像/对局号，转入 battle（host 先手，客户端等 host turn 帧后再行动）
      if (run.role !== "client" || run.phase !== "waitPeer") return { ok: false, reason: "状态不符" };
      var pvc = (msg.pvp || {});
      run.peer.hp = Math.max(0, Math.round(+pvc.hp || 120));
      run.peer.hpMax = run.peer.hp;
      run.peer.deckName = String(msg.deckName || "");
      if (msg.seed != null) run.seed = msg.seed; // 对局号镜像（不用于本地洗牌）
      // P2 后手补偿：client 起手灵气 += comp（先手 host 恒先出，帧不带 comp 视为 0=旧端兼容回归）
      run.energy += Math.max(0, Math.round(+pvc.comp || 0));
      run.phase = "battle";
      G.saveNow();
      G.emit("dufa:state", { why: "pvpstart" });
      return { ok: true };
    }
    if (msg.t === "turn") return pvpApplyTurn(run, msg);
    if (msg.t === "end") {
      // 收到 end=我方胜（败方发的 winner 应为我 role；不符防御按 loss）
      var res = (msg.winner && msg.winner !== run.role) ? "loss" : "win";
      return settle(res);
    }
    if (msg.t === "quit") return pvpVoid();
    return { ok: false, reason: "未知帧" };
  }
  // 出牌（PVP）：灵气校验 → applyCard（pvp 分支累计 pendingDmg/pendingPierce/pendingStrip）→ 弃牌。
  // 无敌方判定（伤害由对端收帧结算）；自损致死（阴阳丹等）→ 发 end + loss。
  function pvpPlayCard(idx) {
    var run = runOf();
    if (!run) return { ok: false, reason: "无进行中的对局" };
    if (run.phase !== "battle") return { ok: false, reason: "等待对方行动中" };
    var card = run.hand[idx];
    if (!card) return { ok: false, reason: "无此手牌" };
    var c = cfg();
    var def = c.cards && c.cards[card.id];
    if (!def) return { ok: false, reason: "未知卡" };
    var cost = effCost(run, def);
    if (run.energy < cost) return { ok: false, reason: "灵气不足" };
    run.energy -= cost;
    run.energySpent = (run.energySpent || 0) + cost;
    // 万法归一：每打出 N 张牌回灵气（与人机同语义）
    run.cardsPlayed = (run.cardsPlayed || 0) + 1;
    if ((run.buffs.returnEnergyEvery || 0) > 0 && (run.cardsPlayed % run.buffs.returnEnergyEvery === 0)) {
      run.energy += (run.buffs.returnEnergy || 1);
    }
    var r = applyCard(run, card, def, idx);
    run.hand.splice(idx, 1);
    run.discPile.push(card);
    if (run.hp <= 0) { run.hp = 0; G.saveNow(); return pvpLose(run); } // 自损致死
    G.saveNow();
    G.emit("dufa:state", { why: "play" });
    return r;
  }
  // 收到对方 turn 帧：本地结算自身（权威）——block 先减 strip（stripAll→0）、吸收 dmg（block 优先溢出扣 HP）、
  // pierce 直扣 HP；peer 字段为镜像（仅显示/斩仙剑判据，非权威）。自身 HP≤0 → 发 end + settle("loss")。
  function pvpApplyTurn(run, msg) {
    var dmg = Math.max(0, Math.round(+msg.dmg || 0));
    var pierce = Math.max(0, Math.round(+msg.pierce || 0));
    var strip = Math.max(0, Math.round(+msg.strip || 0));
    run.peer.block = Math.max(0, Math.round(+msg.block || 0));
    run.peer.hp = Math.max(0, Math.round(+msg.hpNow || run.peer.hp));
    if (msg.stripAll) run.block = 0;
    else run.block = Math.max(0, (run.block || 0) - strip);
    var hit = Math.min(dmg, run.block);
    run.block -= hit;
    run.hp -= (dmg - hit) + pierce;
    if (run.hp <= 0) { run.hp = 0; G.saveNow(); return pvpLose(run); }
    run.phase = "battle";
    G.saveNow();
    G.emit("dufa:state", { why: "pvpturn", dmg: dmg, pierce: pierce });
    return { ok: true, dmg: dmg, pierce: pierce };
  }
  // 结束回合（PVP）：发 turn 帧 → 清 pending → phase=waitPeer → 重置回合（灵气/抽牌照 resetBattle 语义；
  // block 留场=攻方留场护体，吸收对方下回合攻击；龟壳/玉碗/阵盘照常；造化丹自损含死亡判定）
  function pvpEndTurn() {
    var run = runOf();
    if (!run) return { ok: false, reason: "无进行中的对局" };
    if (run.phase !== "battle") return { ok: false, reason: "等待对方行动中" };
    var c = cfg();
    netOut({ t: "turn", dmg: run.pendingDmg || 0, pierce: run.pendingPierce || 0,
      strip: run.pendingStrip || 0, stripAll: run.pendingStripAll || 0,
      block: run.block || 0, hpNow: run.hp });
    run.pendingDmg = 0; run.pendingPierce = 0; run.pendingStrip = 0; run.pendingStripAll = 0;
    run.phase = "waitPeer";
    run.turn += 1;
    run.energy = baseEnergy(run);
    if (hasRelic(run, "zhenpan") && run.turn >= 5) run.energy += 1; // 阵盘
    if (run.blockNext) { run.block += run.blockNext; run.blockNext = 0; } // 龟壳
    if (hasRelic(run, "yawan")) run.block += 5; // 玉碗
    run.cardsPlayed = 0;
    run.perUse = {};
    drawCards(run, ((c.handSize || 5) + (run.buffs.drawAdd || 0)) - run.hand.length, handCap(run));
    if (run.zuohao) { // 造化丹每回合自损
      run.hp -= 4;
      if (run.hp <= 0) { run.hp = 0; G.saveNow(); return pvpLose(run); }
    }
    G.saveNow();
    G.emit("dufa:state", { why: "endTurn", acted: "pvp" });
    return { ok: true, acted: "pvp" };
  }
  // 我方 HP 归零：发 end（winner=对方）+ 按 loss 结算
  function pvpLose(run) {
    netOut({ t: "end", winner: otherRole(run) });
    return settle("loss");
  }
  // PVP 结算：不核销 daily、不计 weekly.played、无 money/waste/packs/cult；xp=tables.dufa.pvp.xp；
  // 胜负计入 meta.wins/losses（道行 levelUp 照常）。
  function pvpSettle(result) {
    var s = G.save;
    var d = s.flags && s.flags.dufa;
    if (!d || !d.run) return d && d.lastSettle || { ok: false, reason: "无进行中的对局" };
    if (result !== "win" && result !== "loss") result = "loss";
    var c = cfg();
    var xp = (c.pvp && c.pvp.xp) || 10;
    var m = d.meta;
    m.xp = (m.xp || 0) + xp;
    var reached = levelUp(d);
    if (reached.length) G.emit("dufa:levelup", { lvl: reached[reached.length - 1], levels: reached });
    if (result === "win") m.wins = (m.wins || 0) + 1; else m.losses = (m.losses || 0) + 1;
    // P2 结算战况快照（run 清空前取值；void 分支走 pvpVoid 不带这些键）
    var runP2 = d.run;
    var out = { ok: true, mode: "pvp", result: result, blessed: false, cult: 0, money: 0, waste: 0, packs: 0, relics: 0, xp: xp, leveledTo: reached.length ? reached[reached.length - 1] : null, entry: 0, by: "manual",
      turns: (runP2 && runP2.turn) || 1, selfHp: (runP2 && runP2.hp) || 0, peerHp: (runP2 && runP2.peer && runP2.peer.hp) || 0 };
    d.run = null;
    d.lastSettle = out;
    G.saveNow();
    G.emit("dufa:state", { why: "settle", result: result });
    return out;
  }
  // 作废（断线/对端 quit/本方 quit 共用）：run 清空、不进任何计数（wins/losses/xp/daily/weekly 全不动），
  // lastSettle=void 标记供结算视图文案「对手已离开，本局作废」。
  function pvpVoid() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var d = s.flags && s.flags.dufa;
    if (!d) return { ok: false, reason: "无联机对局" };
    if (d.run && d.run.mode !== "pvp") return { ok: false, reason: "非联机对局" };
    d.run = null;
    d.lastSettle = { ok: true, mode: "pvp", result: "void", blessed: false, cult: 0, money: 0, waste: 0, packs: 0, relics: 0, xp: 0, leveledTo: null, entry: 0, by: "manual" };
    G.saveNow();
    G.emit("dufa:state", { why: "void" });
    return { ok: true };
  }
  // 主动退出联机：发 quit 帧 + 关 WS + 本地作废（对方收 quit 帧同样走 pvpVoid）
  function pvpQuit() {
    var run = runOf();
    if (!run || run.mode !== "pvp") return { ok: false, reason: "无联机对局" };
    netOut({ t: "quit" });
    pvpWsClose();
    return pvpVoid();
  }
  // smoke/E2E 测试钩子：sentFrames 捕获 netOut 降级帧；onPeer 直调收帧分派
  var _pvpTest = {
    sentFrames: [],
    onPeer: function (msg) { return onPeer(typeof msg === "string" ? JSON.parse(msg) : msg); }
  };

  // ---------- 周奖励（ISO 周≥3 局立即领，随境界 R 成长） ----------
  function claimWeekly() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var c = cfg(); var d = slot();
    var wkNow = weeklyWeek();
    if (!d.weekly || d.weekly.week !== wkNow) d.weekly = { week: wkNow, played: 0, claimed: false };
    var wk = d.weekly;
    if (wk.claimed) return { ok: false, reason: "本周已领，周一重置" };
    var target = (c.weekly || {}).target || 3;
    if (wk.played < target) return { ok: false, reason: "本周完局 " + wk.played + "/" + target + "，不足" };
    var R = realmIdx();
    var w = c.weekly || {};
    var money = entryCost("full") * (w.moneyMult || 3) * moneyMult(d); // B4：灵石产出×道行乘区
    var packs = 1 + Math.floor(R / 2);
    var waste = Math.min(R, 3);
    var xp = R >= (w.xpHighR || 5) ? (w.xpHigh || 60) : (w.xpBase || 30);
    var relic = R >= (w.relicR || 5) ? 1 : 0;
    s.inv = s.inv || {};
    s.money += money;
    s.inv.waste_juqi = (s.inv.waste_juqi || 0) + waste;
    d.meta.xp = (d.meta.xp || 0) + xp;
    var wkReached = levelUp(d); // B4 道行升级（连跳/封顶）
    if (wkReached.length) G.emit("dufa:levelup", { lvl: wkReached[wkReached.length - 1], levels: wkReached });
    G.flow("dufa", { money: money, waste_juqi: waste });
    // 卡包（局外 rng，rseq 分域）
    var got = [];
    for (var i = 0; i < packs; i++) got.push(grantPackCard(function (n) { return metaRng(n); }));
    if (relic) { /* R≥5 赠法宝 → 记图鉴（局内遗物不入 meta 永久，MVP 不触发） */ }
    wk.claimed = true;
    G.saveNow();
    G.emit("dufa:state", { why: "weekly" });
    return { ok: true, money: money, packs: packs, waste: waste, xp: xp, relic: relic, cards: got, week: wk.week };
  }

  var api = {
    state: state, start: start, playCard: playCard, endTurn: endTurn,
    settle: settle, abandon: abandon, dismissSettle: dismissSettle,
    entryCost: entryCost, intentText: intentText,
    // B2 卡组
    decks: decks, removeCard: removeCard, switchDeck: switchDeck, upgradeCard: upgradeCard,
    // B3 节点/奖励
    chooseCard: chooseCard, eventChoice: eventChoice, claimWeekly: claimWeekly,
    // 只读辅助
    cardDef: function (id) { var c = cfg(); return (c.cards && c.cards[id]) || null; },
    relicList: function () { var r = runOf(); return r ? r.relicIds.slice() : []; },
    upgradeInfo: upgradeInfo,
    // B4 道行
    metaInfo: metaInfo,
    // B5 联机（PVP）
    pvpHost: pvpHost, pvpJoin: pvpJoin, pvpVoid: pvpVoid, pvpQuit: pvpQuit,
    onPeer: onPeer, _pvpStartLocal: _pvpStartLocal, _pvpTest: _pvpTest
  };
  G.reg("dufa", api);
  return api;
});
