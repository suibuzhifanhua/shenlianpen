// 图鉴 + 称号 · codex 系统（契约 v1.7 批次C，策划案 §3.4 P1）
// 纯记录零经济：不改钱/包/境界，只写 flags.codex 运行时槽（不动 schema、不加 migrator，同 furnace/expose 先例）。
//   flags.codex = { recipes:{id:1}, items:{key:1}, realms:{id:1}, crops:{key:1}, best:<关卡idx> }
// 收集走事件驱动（不侵入业务系统）：
//   pill:done(成功) → 丹方 + 丹药产出 / combat:stage(含 drops) → 装备 + 最高关
//   realm:up(breakthrough) → 大境界 / field:harvested → 作物
// 称号：纯派生不落档（转世后由保留的图鉴/flags 自动延续，契约 v1.7 批次F 预留）；
//   优先级：天下第一 > 丹道至尊 > 宗门亲传 > 灵石巨富 > 境界称号 > 云游散修
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameCodex = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var Sect = (typeof window !== "undefined") ? window.XGameSect : require("./sect.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  // 惰性建槽；新档默认 炼气 已入册（首境界，静默置位不触发事件/落盘）
  function state() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.codex || typeof s.flags.codex !== "object") s.flags.codex = {};
    var c = s.flags.codex;
    if (!c.recipes) c.recipes = {};
    if (!c.items) c.items = {};
    if (!c.realms) c.realms = {};
    if (!c.crops) c.crops = {};
    if (typeof c.best !== "number") c.best = -1;
    if (!c.ach || typeof c.ach !== "object") c.ach = {}; // v1.16 功业碑成就标记（rebirth 保留 codex → 跨世不重发）
    c.realms.qi = c.realms.qi || 1; // 静默（不 emit / 不落盘）
    return c;
  }

  // 通用入册：首次才落盘 + 发 codex:new（UI 即时刷新 + 可发 toast）
  function mark(cat, key) {
    var c = state();
    if (!c || !key || c[cat][key]) return false;
    c[cat][key] = 1;
    G.saveNow();
    G.emit("codex:new", { cat: cat, key: key });
    return true;
  }

  function seenRecipe(id) { return mark("recipes", id); }
  function seenItem(key) { return mark("items", key); }
  function seenRealm(id) { return mark("realms", id); }
  function seenCrop(key) { return mark("crops", key); }

  // 最高关（只进不退）：ch/n 1-based → 表内 idx
  function winStage(ch, n) {
    var c = state();
    if (!c || !(ch >= 1) || !(n >= 1)) return false;
    var idx = (ch - 1) * 5 + (n - 1);
    if (idx >= T().stages.length || idx <= c.best) return false;
    c.best = idx;
    G.saveNow();
    G.emit("codex:new", { cat: "best", key: idx });
    return true;
  }

  // ---------- 查询（UI 用） ----------
  function recipes() {
    var c = state(), out = [];
    T().recipes.forEach(function (r) {
      out.push({ id: r.id, name: r.name, tier: T().items[r.out.item].tier, seen: !!(c && c.recipes[r.id]) });
    });
    return out;
  }

  function items() {
    var c = state(), out = [];
    Object.keys(T().equip).forEach(function (k) {
      out.push({ key: k, name: T().items[k].name, slot: T().equip[k].slot, tier: T().equip[k].tier, seen: !!(c && c.items[k]) });
    });
    return out;
  }

  function realms() {
    var c = state(), out = [];
    T().realm.forEach(function (r) {
      out.push({ id: r.id, name: r.name, seen: !!(c && c.realms[r.id]) });
    });
    return out;
  }

  function crops() {
    var c = state(), out = [];
    Object.keys(T().field.crops).forEach(function (k) {
      out.push({ key: k, name: T().items[k].name, seen: !!(c && c.crops[k]) });
    });
    return out;
  }

  function best() {
    var c = state();
    if (!c || c.best < 0) return null;
    var st = T().stages[c.best];
    return { idx: c.best, ch: st.ch, n: st.n, name: st.name, boss: !!st.boss };
  }

  function stats() {
    var rs = recipes(), it = items(), rm = realms(), cr = crops();
    function cnt(a) { var n = 0; a.forEach(function (x) { if (x.seen) n++; }); return n; }
    var got = cnt(rs) + cnt(it) + cnt(rm) + cnt(cr);
    var total = rs.length + it.length + rm.length + cr.length;
    return {
      recipes: { seen: cnt(rs), total: rs.length },
      items: { seen: cnt(it), total: it.length },
      realms: { seen: cnt(rm), total: rm.length },
      crops: { seen: cnt(cr), total: cr.length },
      got: got, total: total,
      pct: total ? Math.round(got * 100 / total) : 0,
      best: best()
    };
  }

  // ---------- 称号（纯派生，优先级 first-match 为当前称号） ----------
  var REALM_TITLE = {
    xiantian: "玄天仙师", xianzun: "混元仙尊", feisheng: "飞升仙者", huashen: "化神尊者", yuanying: "元婴真君",
    jindan: "金丹道君", zhuji: "筑基修士", qi: "炼气散人"
  };
  function titles() {
    var s = G.save;
    if (!s) return { current: "云游散修", all: [] };
    var all = [];
    if (s.flags && s.flags.conquered) all.push("天下第一");
    var c = state();
    if (c && Object.keys(c.recipes).length >= T().recipes.length) all.push("丹道至尊");
    try { if (Sect.rank() >= 4) all.push("宗门亲传"); } catch (e) { /* sect 未加载忽略 */ }
    if (s.money >= 100000) all.push("灵石巨富");
    if (s.flags && (s.flags.hdMarks || 0) >= 3) all.push("煞心修士"); // v1.12：心魔印≥3（以煞破魔路线走出来了）
    // E2 轮回印称号（v1.43）：sealRewards 表驱动条件式（seals 跨世累计达档解锁，纯派生不落档）
    var sls143 = ((s.flags && s.flags.reborn) || {}).seals || 0;
    (((T().consts.reborn || {}).sealRewards) || []).forEach(function (r) {
      if (r.kind === "title" && sls143 >= r.seals) all.push(r.title);
    });
    // E4 任务链称号（v1.46）：chainTitles 表驱动（tables.sect.chain.chainTitles，累计完成周数达档；
    //   纯派生不落档，照 E2 sealRewards 模式。flags.sect 随转世清零 → 称号按当世周数派生）
    var cw146 = 0;
    try { cw146 = Sect.chainWeeks() || 0; } catch (e146) { /* sect 未加载忽略 */ }
    (((T().sect || {}).chain || {}).chainTitles || []).forEach(function (r) {
      if (cw146 >= r.weeks) all.push(r.title);
    });
    var rt = REALM_TITLE[s.player.realm];
    if (rt) all.push(rt);
    return { current: all[0] || "云游散修", all: all };
  }

  // ---------- 功业碑 · 成就（v1.16 玩法B）：一次性里程碑，达成发贡献+称号 ----------
  // 零漂移：奖励只给贡献（contrib 不进 sim 锚点）；事件驱动(realm:up)+UI 惰性兜底（开功业碑检测）；
  //   标记 flags.codex.ach（rebirth 保留 codex → 跨世不重发）；auto 达成亦只加 contrib（无害）。

  // cond 求值：realm=大境界下标 / recipes=收录数 / recipesAll=全丹方 / stage=已破关数 / reborn=转世次数 / rank=身份
  function condMet(cond, s, c) {
    if (!cond) return false;
    if (cond.realm != null) {
      var ri = -1;
      T().realm.forEach(function (r, i) { if (r.id === s.player.realm) ri = i; });
      return ri >= cond.realm;
    }
    if (cond.recipesAll) return Object.keys(c.recipes).length >= T().recipes.length;
    if (cond.recipes != null) return Object.keys(c.recipes).length >= cond.recipes;
    if (cond.stage != null) return (c.best >= 0 ? c.best + 1 : 0) >= cond.stage;
    if (cond.reborn != null) return ((s.flags.reborn && s.flags.reborn.n) || 0) >= cond.reborn;
    if (cond.rank != null) { try { return Sect.rank() >= cond.rank; } catch (e) { return false; } }
    return false;
  }

  // 全表检测：未达成且 cond met → 标记 + 发贡献(走广缘) + 发 codex:ach；返回新达成 id 列表
  function checkAchievements() {
    var s = G.save;
    if (!s || !s.flags) return [];
    var c = state();
    var got = [];
    (T().consts.achievements || []).forEach(function (a) {
      if (c.ach[a.id]) return;
      if (!condMet(a.cond, s, c)) return;
      c.ach[a.id] = 1;
      var tm = (s.flags.reborn && s.flags.reborn.talents && s.flags.reborn.talents.yuan) ? T().consts.talent.effects.yuan : 1;
      var gain = Math.floor((a.reward.contrib || 0) * tm);
      if (gain) {
        if (!s.sect) s.sect = { rank: 0, contrib: 0, water: { date: "", trips: 0 } };
        s.sect.contrib += gain;
        G.flow("codex.ach", { contrib: gain });
      }
      G.emit("codex:ach", { id: a.id, name: a.name, contrib: gain, title: a.title || null });
      got.push(a.id);
    });
    if (got.length) G.saveNow();
    return got;
  }

  // 成就清单（UI 只读）：[{id,name,desc,done,title,contrib}]
  function achievements() {
    var s = G.save;
    if (!s) return [];
    var c = state();
    return (T().consts.achievements || []).map(function (a) {
      return {
        id: a.id, name: a.name, desc: a.desc, title: a.title || null,
        contrib: a.reward.contrib, done: !!c.ach[a.id]
      };
    });
  }

  // ---------- 事件订阅（收集口，系统内完成，业务系统零侵入） ----------
  G.on("pill:done", function (p) {
    if (!p || !p.ok) return;
    seenRecipe(p.recipe); // 丹药产出即入册丹方（产出本身不属装备类，不记 items）
  });
  G.on("realm:up", function (p) {
    if (p && p.breakthrough && p.realm) seenRealm(p.realm);
    checkAchievements(); // v1.16 功业碑：大境界达成即时点亮（贡献激励，零漂移）
  });
  G.on("field:harvested", function (p) {
    if (p && p.item) seenCrop(p.item);
  });
  G.on("combat:stage", function (p) {
    if (!p) return;
    // 事件 payload 是「下一关」0-based 坐标：回退一格 = 刚破之关（跨章 ch+1/0 → 上章 5）；
    // 终关 last=true 不推进（stage 停在 4），直接按 (ch,5) 记
    var ch = p.ch, n;
    if (p.last) { n = 5; }
    else if (p.stage === 0) { ch = ch - 1; n = 5; }
    else { n = p.stage; }
    if (ch >= 1) winStage(ch, n);
    if (p.drops) Object.keys(p.drops).forEach(function (k) { if (T().equip[k]) seenItem(k); });
  });

  var api = {
    state: state,
    seenRecipe: seenRecipe, seenItem: seenItem, seenRealm: seenRealm, seenCrop: seenCrop,
    winStage: winStage,
    recipes: recipes, items: items, realms: realms, crops: crops, best: best,
    stats: stats, titles: titles,
    realmTitle: function (id) { return REALM_TITLE[id] || null; }, // v1.51 节奏批：只读 helper（丹成弹窗称号，纯派生不落档）
    achievements: achievements, checkAchievements: checkAchievements
  };
  G.reg("codex", api);
  return api;
});
