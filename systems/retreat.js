// 闭关冲刺 · retreat 系统（v1.17 玩法A + v1.18 观潮押注，契约 §4.2）
// 纯玩家动作：金丹起可主动开 1h 闭关——修为 ×10 / 盆速 ×10，期间市场波动/拍卖照走（时机博弈：
//   低谷期开炼、高峰期结算，玩家择时）。付 cost（灵石+残丹），结束进 cooldownMs 冷却
//   （cd=until+cooldown，纯时间戳判定，离线自然过期，无补算语义 → 无 onSettle）。
// 观潮押注（v1.18）：activate(bet) 三选一（不押=无参 / 浅观 / 深观 × 涨|跌），标的=下一境界突破丹卖价
//   （理论价纯时间函数，灵象只叠买价零干扰）；结算=UI tick 惰性 settleDue(now)（幂等 settled 卫兵，
//   无 onSettle）：pEnd=round(pSell(until)×(1+jitter))，jitter=(rngStream(seed+950000+rounds)-0.5)×0.1
//   → ±5% 确定性（纯 sin 方向 100% 可算会白送 → 抖动使峰谷灰区成真实风险）；胜+win / 负没押注 /
//   深观负 cd+1h。经济红线：押注只动灵石（不碰残丹/道韵，保护道场 sink）。
// sim 零漂移：G.__sim 显式门控（auto 永不闭关/押注）→ flags.retreat 恒缺省 → cultMult/basinMult 恒 1（结构不变）。
// flags.retreat {until, cd, rounds, bet?{tier,dir,item,stake,win,placedAt,settleAt,settled,won,pStart,pEnd,jitter,penaltyMs}}
//   惰性槽（SAVE_VERSION 恒 4 零 migrator；rebirth 整 flags 重置=新世无痕；market 后加载 → 函数内惰性解析）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameRetreat = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function cfg() { return ((T() && T().consts) || {}).retreat || {}; }

  function realmName(id) {
    var nm = "";
    T().realm.forEach(function (r) { if (r.id === id) nm = r.name; });
    return nm;
  }

  // 境界门槛：当前境界序 ≥ minRealm 序（未解锁=UI 显示锁定态）
  function unlocked() {
    var s = G.save;
    if (!s) return false;
    var mi = -1, ci = -1;
    T().realm.forEach(function (r, k) {
      if (r.id === cfg().minRealm) mi = k;
      if (r.id === s.player.realm) ci = k;
    });
    return mi >= 0 && ci >= mi;
  }

  // buff 乘区（kind=cult/basin；cultivate.ratePerSec / basin.cycleMs 直调；只读不建槽）
  // 缺省/过期 = 1 零漂移（sim flags.retreat 恒缺省）
  function buffMult(kind) {
    var s = G.save;
    var f = s && s.flags ? s.flags.retreat : null;
    if (!f || typeof f !== "object" || f.until <= G.now()) return 1;
    var c = cfg();
    return kind === "cult" ? (c.cultMult || 1) : (c.basinMult || 1);
  }

  function cultMult() { return buffMult("cult"); }
  function basinMult() { return buffMult("basin"); }

  // ---------- v1.18 观潮押注 ----------
  // market.js 在 index.html 中后于本模块加载 → 函数内惰性解析（顶部 require 会拿到 undefined）
  function MK() { return (typeof window !== "undefined") ? window.XGameMarket : require("./market.js"); }
  // 标的价=卖价理论价（纯时间函数；灵象只叠买价、商阵/聚金/洞天走 sell() 不走 price() → 零干扰）
  function betPrice(key, t) {
    var p = MK().price(key, t);
    return p ? (p.sell || 0) : 0;
  }
  // 标的=下一境界突破丹（realm[ci+1].enterPill.item；最高境界无下一界 → null 不可押）
  function betTarget() {
    var s = G.save;
    if (!s) return null;
    var ci = -1;
    T().realm.forEach(function (r, k) { if (r.id === s.player.realm) ci = k; });
    var nx = T().realm[ci + 1];
    return (nx && nx.enterPill && nx.enterPill.item) ? nx.enterPill.item : null;
  }

  // 面板状态（UI 渲染只读，不建槽）
  function state() {
    var s = G.save;
    if (!s) return null;
    var c = cfg();
    var f = s.flags ? s.flags.retreat : null;
    var now = G.now();
    var cost = c.cost || {};
    var wasteKey = "", wasteQty = 0;
    for (var k in cost) if (k !== "money") { wasteKey = k; wasteQty = cost[k] || 0; }
    var active = !!(f && f.until > now);
    var cdLeft = (f && f.cd) ? Math.max(0, f.cd - now) : 0;
    var canPay = (s.money || 0) >= (cost.money || 0) && (s.inv[wasteKey] || 0) >= wasteQty;
    // v1.18 观潮押注只读区（不建槽）：bt=null=最高境界不可押；bet=本次闭关押注状态（含已结算）
    var bt = betTarget();
    var bcfg = c.bet || null;
    var betInfo = null;
    if (f && f.bet) {
      var bit = T().items[f.bet.item];
      betInfo = {
        tier: f.bet.tier, dir: f.bet.dir,
        item: f.bet.item, itemName: (bit && bit.name) || f.bet.item,
        stake: f.bet.stake, win: f.bet.win,
        settled: !!f.bet.settled, won: f.bet.won === true,
        pStart: (typeof f.bet.pStart === "number") ? f.bet.pStart : null,
        pEnd: (typeof f.bet.pEnd === "number") ? f.bet.pEnd : null,
        penaltyMs: (typeof f.bet.penaltyMs === "number") ? f.bet.penaltyMs : 0,
        currentPrice: betPrice(f.bet.item, now)
      };
    }
    return {
      unlocked: unlocked(),
      minRealm: realmName(c.minRealm),
      active: active,
      leftMs: active ? f.until - now : 0,
      cdLeftMs: active ? 0 : cdLeft,
      canPay: canPay,
      cost: { money: cost.money || 0, wasteKey: wasteKey, wasteQty: wasteQty },
      durMs: c.durMs || 0,
      cooldownMs: c.cooldownMs || 0,
      cultMult: c.cultMult || 1,
      basinMult: c.basinMult || 1,
      betItem: bt,
      betNowPrice: bt ? betPrice(bt, now) : null,
      betTiers: bcfg ? bcfg.tiers : null,
      betJitterPct: bcfg ? Math.round((bcfg.jitter || 0.05) * 100) : 0,
      bet: betInfo
    };
  }

  // 扣费（灵石+物品逐项；不足 false）
  function payCost(cost) {
    var s = G.save;
    var k;
    if ((cost.money || 0) > (s.money || 0)) return false;
    for (k in cost) {
      if (k === "money") continue;
      if ((s.inv[k] || 0) < cost[k]) return false;
    }
    if ((cost.money || 0) > 0) {
      s.money -= cost.money;
      G.flow("retreat", { money: -cost.money });
    }
    for (k in cost) {
      if (k === "money") continue;
      s.inv[k] -= cost[k];
      if (s.inv[k] <= 0) delete s.inv[k];
      G.flowItem("retreat", k, -cost[k]);
    }
    return true;
  }

  // 开闭（玩家动作；G.__sim 门控 → sim 零漂移；进行中/冷却内拒绝；材料/灵石不足拒绝）
  // v1.18：bet={tier:"shallow"|"deep", dir:"up"|"down"} 可选（缺省=不押）；押注先于扣费全量校验，
  //   扣费=cost（灵石+残丹）+ stake（灵石）；flags.retreat 加 rounds 计数（押注抖动盐序）与 bet 子对象。
  function activate(bet) {
    if (G.__sim) return { ok: false, reason: "sim 不闭关" };
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (!unlocked()) return { ok: false, reason: "需 " + realmName(cfg().minRealm) + " 方可闭关" };
    var c = cfg();
    var now = G.now();
    var f = s.flags && s.flags.retreat;
    if (f && f.until > now) return { ok: false, reason: "闭关进行中", leftMs: f.until - now };
    if (f && (f.cd || 0) > now) return { ok: false, reason: "闭关冷却中", cdLeftMs: f.cd - now };
    var cost = c.cost || {};
    // 押注预校验（tier/dir 合法 + 标的存在 + 灵石付得起 cost+stake）——失败一律不扣费不建槽
    var tierCfg = null, stake = 0, target = null;
    if (bet) {
      tierCfg = (((c.bet || {}).tiers || {})[bet.tier]) || null;
      if (!tierCfg || (bet.dir !== "up" && bet.dir !== "down")) return { ok: false, reason: "押注参数无效" };
      target = betTarget();
      if (!target) return { ok: false, reason: "已至最高境界，无押注标的" };
      stake = tierCfg.stake || 0;
    }
    if ((s.money || 0) < ((cost.money || 0) + stake)) {
      return { ok: false, reason: "灵石不足（闭关 " + G.money.fmt(cost.money || 0) + (bet ? " + 押注 " + G.money.fmt(stake) : "") + "）" }; // v1.52：四档格式
    }
    if (!payCost(cost)) {
      var wk = "";
      for (var k in cost) if (k !== "money") wk = k;
      var wname = (T().items[wk] && T().items[wk].name) || wk;
      return { ok: false, reason: "材料不足（" + wname + " ×" + (cost[wk] || 0) + " + 灵石 " + (cost.money || 0) + "）", cost: cost };
    }
    s.flags = s.flags || {};
    var until = now + (c.durMs || 3600e3);
    var rf = { until: until, cd: until + (c.cooldownMs || 6 * 3600e3), rounds: ((f && f.rounds) || 0) + 1 };
    if (tierCfg) {
      s.money -= stake;
      G.flow("retreat.bet", { money: -stake });
      rf.bet = { tier: bet.tier, dir: bet.dir, item: target, stake: stake, win: tierCfg.win || 0,
        placedAt: now, settleAt: until, settled: false };
    }
    s.flags.retreat = rf;
    G.saveNow();
    G.emit("retreat:started", { until: until, cost: cost, bet: rf.bet || null });
    return { ok: true, until: until, bet: rf.bet || null };
  }

  // 观潮结算（v1.18）：UI tick 惰性调用（修炼页 render 首行），幂等（settled 卫兵）；无 onSettle → sim 零漂移。
  // pStart=下注时刻理论卖价 / pEnd=round(结束时刻理论卖价 × (1+jitter))；jitter=(r-0.5)×2×jitter 均匀 ±5%
  //   （r=rngStream(seed+950000+rounds)() 单掷，G3 可复算）；涨=pEnd>pStart / 跌=pEnd<pStart（持平=负，确定性）。
  // 胜：money+=win（flow retreat.bet）；负：押注已扣无返还；深观负：cd=max(cd, settleAt+cooldown+1h)。
  function settleDue(now) {
    if (G.__sim) return null;
    if (now == null) now = G.now();
    var s = G.save;
    if (!s) return null;
    var f = s.flags && s.flags.retreat;
    var b = f && f.bet;
    if (!b || b.settled) return null;
    if (now < (b.settleAt || f.until)) return null;
    var c = (cfg().bet) || {};
    var rounds = f.rounds || 1;
    var r = G.rngStream(s.seed + (c.salt || 950000) + rounds)();
    var jitter = (r - 0.5) * 2 * (c.jitter || 0.05);
    var pStart = betPrice(b.item, b.placedAt);
    var pRaw = betPrice(b.item, b.settleAt);
    var pEnd = Math.round(pRaw * (1 + jitter));
    var won = (b.dir === "up") ? (pEnd > pStart) : (pEnd < pStart);
    b.pStart = pStart; b.pEnd = pEnd; b.jitter = jitter; b.won = won; b.settled = true;
    var penaltyMs = 0;
    if (won) {
      s.money += b.win;
      G.flow("retreat.bet", { money: b.win });
    } else if (b.tier === "deep") {
      penaltyMs = ((((c.tiers || {}).deep) || {}).penaltyMs) || 3600e3;
      b.penaltyMs = penaltyMs;
      f.cd = Math.max(f.cd || 0, b.settleAt + (cfg().cooldownMs || 6 * 3600e3) + penaltyMs);
    }
    var it = T().items[b.item];
    var res = { won: won, tier: b.tier, dir: b.dir, item: b.item, itemName: (it && it.name) || b.item,
      pStart: pStart, pEnd: pEnd, win: b.win, stake: b.stake, penaltyMs: penaltyMs };
    G.saveNow();
    G.emit("retreat:betsettled", res);
    return res;
  }

  var api = {
    state: state, unlocked: unlocked,
    buffMult: buffMult, cultMult: cultMult, basinMult: basinMult,
    activate: activate,
    betTarget: betTarget, settleDue: settleDue // v1.18 观潮押注
  };
  G.reg("retreat", api);
  return api;
});
