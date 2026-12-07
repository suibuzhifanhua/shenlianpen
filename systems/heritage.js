// 道场·轮回遗泽 · heritage 系统（v1.17 玩法B，契约 §4.2）
// 纯玩家动作：供道（灵石+残丹 → 道韵 resonance，成本按 growth 递增 = 大额灵石 sink，打通胀）
//   + 道场永久升级三系（跨世保留）：
//   cultivator 洞府灵脉 修为 +8%/级 / basin 深炼金纹 盆速 +8%/级 / alchemy 丹心悟道 炼丹成功率 +3%/级；
//   各 maxLv(5) 级，第 n 级耗 n 道韵（1+2+…+5=15/系）。
// 跨世保留：rebirth 保留 flags.heritage（reborn.js）——道场是除道心天赋/图鉴外唯一的跨世系统。
// sim 零漂移：G.__sim 显式门控（auto 永不供道/升级）→ flags.heritage 恒缺省 →
//   cultMult/basinMult 恒 1、alchemyRateBonus 恒 0（结构不变，三挂接点数值逐字节同 v1.16）。
// flags.heritage {resonance, offers, ups:{cult,basin,alchemy}} 惰性槽（SAVE_VERSION 恒 4 零 migrator；rebirth 保留=跨世）。
// 无 onSettle：纯玩家动作、无时间戳语义，无补算。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameHeritage = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var KINDS = ["cult", "basin", "alchemy"];

  function cfg() { return ((T() && T().consts) || {}).heritage || {}; }

  // flags.heritage 惰性槽（UI/动作路径调用；mult/bonus 只读不走此处，避免 sim 每 tick 建槽）
  function slot() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.heritage || typeof s.flags.heritage !== "object") {
      s.flags.heritage = { resonance: 0, offers: 0, ups: { cult: 0, basin: 0, alchemy: 0 } };
    }
    var f = s.flags.heritage;
    if (typeof f.resonance !== "number") f.resonance = 0;
    if (typeof f.offers !== "number") f.offers = 0;
    if (!f.ups || typeof f.ups !== "object") f.ups = {};
    KINDS.forEach(function (k) { if (typeof f.ups[k] !== "number") f.ups[k] = 0; });
    return f;
  }

  // 只读等级（不建槽；sim 恒 0 → 各 mult/bonus 恒 1/0 零漂移）
  function lvOf(kind) {
    var s = G.save;
    var f = s && s.flags ? s.flags.heritage : null;
    var u = f && f.ups;
    return (u && typeof u[kind] === "number") ? u[kind] : 0;
  }

  // 乘区/加区（cultivate.ratePerSec / basin.cycleMs / alchemy.rate 直调）
  function cultMult() { return 1 + ((cfg().per || {}).cult || 0) * lvOf("cult"); }
  function basinMult() { return 1 + ((cfg().per || {}).basin || 0) * lvOf("basin"); }
  function alchemyRateBonus() { return ((cfg().per || {}).alchemy || 0) * lvOf("alchemy"); }

  // 本次供道成本（baseMoney/baseWaste 按 growth^offers 递增，大额灵石 sink）；只读不建槽（无档=0）
  function offerCost() {
    var c = (cfg().offer) || {};
    var s = G.save;
    var n = (s && s.flags && s.flags.heritage && typeof s.flags.heritage.offers === "number") ? s.flags.heritage.offers : 0;
    var g = c.growth || 1;
    return {
      money: Math.round((c.baseMoney || 0) * Math.pow(g, n)),
      waste: Math.round((c.baseWaste || 0) * Math.pow(g, n))
    };
  }

  // 面板状态（UI 渲染只读，不建槽）
  function state() {
    var c = cfg();
    var s = G.save;
    if (!s) return null;
    var f = s.flags ? s.flags.heritage : null;
    var cost = offerCost();
    var names = c.names || {};
    var per = c.per || {};
    var maxLv = c.maxLv || 0;
    var lines = KINDS.map(function (k) {
      var lv = lvOf(k);
      var nextCost = lv + 1; // 第 n 级耗 n 道韵
      return {
        kind: k,
        name: names[k] || k,
        lv: lv,
        maxLv: maxLv,
        per: per[k] || 0,
        maxed: lv >= maxLv,
        nextCost: nextCost,
        afford: (f && f.resonance || 0) >= nextCost && lv < maxLv
      };
    });
    return {
      resonance: (f && f.resonance) || 0,
      offers: (f && f.offers) || 0,
      nextCost: cost,
      canOffer: (s.money || 0) >= cost.money && (s.inv.waste_juqi || 0) >= cost.waste,
      gain: (c.offer || {}).gain || 1,
      lines: lines
    };
  }

  // 供道（玩家动作；G.__sim 门控 → sim 零漂移；付灵石+残丹 → +道韵）
  function offer() {
    if (G.__sim) return { ok: false, reason: "sim 不供道" };
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var f = slot();
    var cost = offerCost();
    if ((s.money || 0) < cost.money) return { ok: false, reason: "灵石不足（需 " + G.money.fmt(cost.money) + "）" }; // v1.52：四档格式
    if ((s.inv.waste_juqi || 0) < cost.waste) return { ok: false, reason: "残丹不足（需 " + cost.waste + "）" };
    s.money -= cost.money;
    G.flow("heritage", { money: -cost.money });
    s.inv.waste_juqi -= cost.waste;
    if (s.inv.waste_juqi <= 0) delete s.inv.waste_juqi;
    G.flowItem("heritage", "waste_juqi", -cost.waste);
    var gain = (cfg().offer || {}).gain || 1;
    f.resonance += gain;
    f.offers += 1;
    G.saveNow();
    G.emit("heritage:offered", { resonance: f.resonance, cost: cost, gain: gain });
    return { ok: true, resonance: f.resonance, cost: cost };
  }

  // 道场升级（玩家动作；G.__sim 门控；第 n 级耗 n 道韵；满级拒绝）
  function upgrade(kind) {
    if (G.__sim) return { ok: false, reason: "sim 不升级道场" };
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var c = cfg();
    var maxLv = c.maxLv || 0;
    var f = slot();
    var lv = f.ups[kind] || 0;
    if (KINDS.indexOf(kind) < 0) return { ok: false, reason: "未知道场系" };
    if (lv >= maxLv) return { ok: false, reason: "已满级" };
    var cost = lv + 1;
    if ((f.resonance || 0) < cost) return { ok: false, reason: "道韵不足（需 " + cost + "）" };
    f.resonance -= cost;
    f.ups[kind] = lv + 1;
    G.saveNow();
    G.emit("heritage:up", { kind: kind, lv: f.ups[kind], resonance: f.resonance });
    return { ok: true, kind: kind, lv: f.ups[kind] };
  }

  var api = {
    state: state, slot: slot, lvOf: lvOf, offerCost: offerCost,
    cultMult: cultMult, basinMult: basinMult, alchemyRateBonus: alchemyRateBonus,
    offer: offer, upgrade: upgrade
  };
  G.reg("heritage", api);
  return api;
});
