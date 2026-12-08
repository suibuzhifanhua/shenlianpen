// 炼丹 · alchemy 系统（契约 §4.2 B3）
// 单炉模型：一次只炼一丹；运行时状态存 flags.furnace（不改 schema，契约 §3.2 flags 通用槽）
// rate = 表基率 + 丹师 3%/级 + 炉 5%/阶 + 转世 +0.02×次数（v1.7 批次F），封顶 0.95（契约 §4.2）
// 结算掷骰 roll = rngStream(job.t0 + 7)()：t0 为存档内时间戳，离线/前台同式可复算（G3）
// 炸炉：产残丹 + 返还 30% 材料（各料 ceil，闭环回流深炼盆）
// 丹铺：被动收入 = 100 × shopLv × realm.shop 灵石/小时，时间戳差值结算（离线重放，G1）
// 上限（契约 §3.2 注释）：丹师 1-10 / 丹炉 1-4 / 丹铺 0-3
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameAlchemy = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var Sect = (typeof window !== "undefined") ? window.XGameSect : require("./sect.js");
  var Reborn = (typeof window !== "undefined") ? window.XGameReborn : require("./reborn.js");
  var Grotto = (typeof window !== "undefined") ? window.XGameGrotto : require("./grotto.js"); // v1.8 洞天（grotto.js 先加载）
  var Heritage = (typeof window !== "undefined") ? window.XGameHeritage : require("./heritage.js"); // v1.17 道场（heritage.js 先加载）
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var LV_MAX = 18, FURNACE_MAX = 7, SHOP_MAX = 6; // v1.19 T3 扩上限：丹师 18 / 丹炉 7 阶 / 丹铺 6 级（避免很快开满，拉后期层次）

  function recipeOf(id) {
    var r = null;
    (T().recipes || []).forEach(function (x) { if (x.id === id) r = x; });
    return r;
  }

  // 已解锁丹方：当前 境界序+层 ≥ need
  function recipes() {
    var s = G.save;
    if (!s) return [];
    var idx = -1;
    T().realm.forEach(function (r, i) { if (r.id === s.player.realm) idx = i; });
    return T().recipes.filter(function (r) {
      var ni = -1;
      T().realm.forEach(function (x, i) { if (x.id === r.need.realm) ni = i; });
      return ni < 0 || ni < idx || (ni === idx && s.player.layer >= r.need.layer);
    });
  }

  // 成功率：base + 丹师 3%/级 + 炉 5%/阶 + 亲传专属炉 5%（rank≥3）+ 转世 0.02×次数（v1.7 批次F），cap 0.95
  function rate(r) {
    var s = G.save;
    if (!s) return 0;
    r = typeof r === "string" ? recipeOf(r) : r;
    if (!r) return 0;
    var ac = ((T() && T().consts) || {}).alchemy || { lvPer: 0.03, furnacePer: 0.05, cap: 0.95 }; // v1.53 H1-N1：三系数入表（consts.alchemy，值与旧代码常数一致 → 零漂移）
    var v = r.rate + ac.lvPer * (s.alchemy.lv - 1) + ac.furnacePer * (s.alchemy.furnace - 1) + Reborn.alchemyRateBonus() + Grotto.alchemyAdd() + Heritage.alchemyRateBonus(); // 洞天露泉 +3%（v1.8，cap 前）；道场·丹心悟道 +3%/级（v1.17，cap 前）
    if (Sect.rank() >= 3) v += T().sect.deliver.furnaceBonus; // 亲传专属炉（丹房专属炉）
    return Math.min(ac.cap, v);
  }

  function job() {
    var s = G.save;
    return s && s.flags ? s.flags.furnace : null;
  }

  // 开炉：炉独占 + 解锁校验 + 扣材料 → 写 flags.furnace {recipe,t0,dur}
  function start(r) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    r = typeof r === "string" ? recipeOf(r) : r;
    if (!r) return { ok: false, reason: "未知丹方" };
    if (job()) return { ok: false, reason: "丹炉正在炼丹" };
    var unlocked = recipes().some(function (x) { return x.id === r.id; });
    if (!unlocked) return { ok: false, reason: "境界未解锁此丹方" };
    var k;
    for (k in r.in) {
      if ((s.inv[k] || 0) < r.in[k]) {
        return { ok: false, reason: "材料不足：" + T().items[k].name + "（需 " + r.in[k] + "，有 " + (s.inv[k] || 0) + "）" };
      }
    }
    var used = {};
    for (k in r.in) {
      s.inv[k] -= r.in[k];
      if (s.inv[k] <= 0) delete s.inv[k];
      used[k] = -r.in[k];
    }
    G.flow("alchemy", used);
    var now = G.now();
    s.flags.furnace = { recipe: r.id, t0: now, dur: r.timeMs };
    G.saveNow();
    return { ok: true, recipe: r.id, t0: now, dur: r.timeMs };
  }

  // 到期结算（离线/前台共用）：成功产丹 / 炸炉产残丹 + 返 30% 材料（ceil）
  function settleFurnace() {
    var s = G.save;
    if (!s) return null;
    var j = job();
    if (!j || G.now() - j.t0 < j.dur) return null;
    var r = recipeOf(j.recipe);
    if (!r) { s.flags.furnace = null; G.saveNow(); return null; } // 表缺失防御
    var roll = G.rngStream(j.t0 + 7)();
    // 连败保底（v1.20，idle 规格 CR-02/INV-05）：连炸 threshold 炉 → 下一炉必成，成功清零。
    // G.__sim 门控：sim 不累计不触发（零漂移，基线保持纯随机；同 offlineDeduction/invasion 口径）。
    // 惰性槽 flags.alchPity={n}（SAVE_VERSION 恒 4，零 migrator）。
    var th = (T() && T().consts && T().consts.alchPity) ? T().consts.alchPity.threshold : 5;
    var pity = 0;
    var guaranteed = false;
    if (!G.__sim) {
      pity = (s.flags.alchPity && s.flags.alchPity.n) || 0;
      guaranteed = pity >= th;
    }
    var win = guaranteed || roll < rate(r);
    var out = null, waste = null;
    if (win) {
      s.inv[r.out.item] = (s.inv[r.out.item] || 0) + r.out.qty;
      G.flowItem("alchemy", r.out.item, r.out.qty);
      out = { item: r.out.item, qty: r.out.qty };
    } else {
      s.inv[r.waste.item] = (s.inv[r.waste.item] || 0) + r.waste.qty;
      G.flowItem("alchemy.waste", r.waste.item, r.waste.qty);
      waste = { item: r.waste.item, qty: r.waste.qty };
      var backAll = {};
      var k;
      for (k in r.in) {
        var back = Math.ceil(r.in[k] * 0.3);
        if (back > 0) { s.inv[k] = (s.inv[k] || 0) + back; backAll[k] = back; }
      }
      if (Object.keys(backAll).length) G.flow("alchemy.waste", backAll);
    }
    s.flags.furnace = null;
    if (!G.__sim) { // 连败保底累计：失败 +1 / 成功清零（惰性槽，首次炸炉才建键）
      if (win) { if (s.flags.alchPity) s.flags.alchPity = null; }
      else { s.flags.alchPity = { n: pity + 1 }; }
    }
    G.saveNow();
    // auto：托管自动开的炉（UI 据此静音 pill:done toast，事件清单不变，契约 §4）
    // guaranteed：本次是否触发保底（payload 扩展，UI toast 提示用；sim 恒 false）
    G.emit("pill:done", { recipe: r.id, ok: win, out: out, waste: waste, roll: roll, auto: !!j.auto, guaranteed: guaranteed });
    return { ok: win, recipe: r.id, out: out, waste: waste, roll: roll, auto: !!j.auto, guaranteed: guaranteed };
  }

  // 丹铺被动：100 × shopLv × realm.shop × 时长/小时（floor）；qi 期 shop=0 无收入
  function shopIncome(el) {
    var s = G.save;
    if (!s) return 0;
    if (!s.alchemy.shopLv) return 0;
    var shop = 0;
    T().realm.forEach(function (r) { if (r.id === s.player.realm) shop = r.shop; });
    if (!shop) return 0;
    var add = Math.floor(100 * s.alchemy.shopLv * shop * (el / 3600e3));
    // 宗门等级丹铺乘区（v1.46 E4）：每级 +2%（Sect.level 纯派生自 flags.sect.contribTotal，
    //   sim 内 contribTotal 恒 0 → level 0 → 乘区不触发，floor 原值零漂移）
    var sLv = Sect.level();
    var sBonus = (T().sect.chain && T().sect.chain.levelShopBonus) || 0;
    if (sLv > 0 && sBonus) add = Math.floor(add * (1 + sBonus * sLv));
    if (add > 0) {
      s.money += add;
      G.flowItem("shop", "money", add);
      G.emit("money:change", null);
    }
    return add;
  }

  function onSettle(el) {
    var s = G.save;
    if (!s) return {};
    var fr = settleFurnace();
    var shop = shopIncome(el);
    return { shop: shop, furnace: fr || null };
  }

  // ---------- 三升级（丹师/丹炉/丹铺）----------
  // 丹师：残丹 5×lv + 灵石 500×lv；丹炉：灵石 1500×(f+1) + 下品灵石 2×(f+1)；丹铺：灵石 5000×(sl+1) + 聚气丹 2×(sl+1)
  function costs() {
    var s = G.save;
    if (!s) return null;
    var a = s.alchemy;
    return {
      lv: a.lv >= LV_MAX ? null : { money: 500 * a.lv, waste_juqi: 5 * a.lv },
      furnace: a.furnace >= FURNACE_MAX ? null : { money: 1500 * (a.furnace + 1), l_spirit: 2 * (a.furnace + 1) },
      shop: a.shopLv >= SHOP_MAX ? null : { money: 5000 * (a.shopLv + 1), l_juqi: 2 * (a.shopLv + 1) }
    };
  }

  function pay(cost, src) {
    var s = G.save;
    for (var k in cost) {
      var have = k === "money" ? s.money : (s.inv[k] || 0);
      if (have < cost[k]) {
        return { ok: false, reason: (k === "money" ? "灵石不足" : "缺 " + T().items[k].name), cost: cost };
      }
    }
    var spent = {};
    s.money -= cost.money || 0;
    if (cost.money) spent.money = -cost.money;
    for (var k2 in cost) {
      if (k2 === "money") continue;
      s.inv[k2] -= cost[k2];
      if (s.inv[k2] <= 0) delete s.inv[k2];
      spent[k2] = -cost[k2];
    }
    if (src) G.flow(src, spent);
    return null; // 无错
  }

  function lvUp() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (s.alchemy.lv >= LV_MAX) return { ok: false, reason: "丹师已满级" };
    var cost = costs().lv, err = pay(cost, "upgrade.alchemy.lv");
    if (err) return err;
    s.alchemy.lv++;
    G.saveNow();
    G.emit("money:change", null);
    return { ok: true, lv: s.alchemy.lv, cost: cost };
  }

  function furnaceUp() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (s.alchemy.furnace >= FURNACE_MAX) return { ok: false, reason: "丹炉已至顶阶" };
    var cost = costs().furnace, err = pay(cost, "upgrade.alchemy.furnace");
    if (err) return err;
    s.alchemy.furnace++;
    G.saveNow();
    G.emit("money:change", null);
    return { ok: true, furnace: s.alchemy.furnace, cost: cost };
  }

  function shopUp() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    // 丹铺资格：外门弟子（sect rank≥1，契约 v1.2；原「炼气 6 开」）
    if (Sect.rank() < 1) return { ok: false, reason: "需外门弟子身份（炼气 6 + 贡献 200）" };
    if (s.alchemy.shopLv >= SHOP_MAX) return { ok: false, reason: "丹铺已至顶级" };
    var cost = costs().shop, err = pay(cost, "upgrade.alchemy.shop");
    if (err) return err;
    s.alchemy.shopLv++;
    G.saveNow();
    G.emit("money:change", null);
    return { ok: true, shopLv: s.alchemy.shopLv, cost: cost };
  }

  var api = {
    LV_MAX: LV_MAX, FURNACE_MAX: FURNACE_MAX, SHOP_MAX: SHOP_MAX,
    recipes: recipes, recipeOf: recipeOf, rate: rate,
    job: job, start: start, settleFurnace: settleFurnace,
    shopIncome: shopIncome, onSettle: onSettle,
    costs: costs, lvUp: lvUp, furnaceUp: furnaceUp, shopUp: shopUp
  };
  G.reg("alchemy", api);
  return api;
});
