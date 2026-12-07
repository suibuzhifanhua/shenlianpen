// 灵田 · field 系统（契约 v1.3 §4.2）
// 田块 2→6（field.lv 1-5，tables.field）；种=扣灵石种子 → 时间戳生长（G1 离线/前台共用 settle）→ 收获进包。
// 作物价值锚点：青木籽 2/株（坊市 3 折，最高频 f 料主源）/ 幽水露 3/株（5 折）/ m 档 ~20/株；
// 草药 sell=0 不可变现，是炼丹闭环内的廉价丹料口（保守数值）。
// 状态存 flags.field 运行时槽 {lv, plots:[null|{crop,t0,dur} ×6]}（不动 schema、不加 migrator，同 furnace 先例）。
// 解锁：筑基 1 层（tables.field.unlock）——避开早期门禁，金丹/元婴丹方草药从此走田。
// 结算语义：onSettle 自动收成熟作物（收获非决策点，种植才是——同 basin「自动结算+手动放料」模式）；
//   补种由玩家手动或 auto.field 子开关（默认关，同 water 口径）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameField = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var MAX_PLOTS = 12; // v1.19 T3 扩上限：田块上限 12（lv10；flags.field.plots 惰性补齐，旧档兼容）

  function state() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.field || typeof s.flags.field !== "object") s.flags.field = {};
    var f = s.flags.field;
    if (typeof f.lv !== "number") f.lv = 1;
    if (!Array.isArray(f.plots)) f.plots = [];
    while (f.plots.length < MAX_PLOTS) f.plots.push(null);
    return f;
  }

  function lv() { var f = state(); return f ? f.lv : 1; }
  function lvCfg() { return T().field.lv[lv() - 1]; }
  function plotCount() { return lvCfg().plots; }

  // 筑基 1 层解锁（境界序比较，与 sect.rankUp 同式）
  function unlocked() {
    var s = G.save;
    if (!s) return false;
    var u = T().field.unlock;
    var ri = -1, ci = -1;
    T().realm.forEach(function (r, i) { if (r.id === u.realm) ri = i; });
    T().realm.forEach(function (r, i) { if (r.id === s.player.realm) ci = i; });
    return ci > ri || (ci === ri && s.player.layer >= u.layer);
  }

  // 当前田级可种作物（含表数据）
  function crops() {
    return lvCfg().crops.map(function (k) {
      var c = T().field.crops[k];
      return { item: k, name: c.name, seed: c.seed, growMs: c.growMs, yield: c.yield };
    });
  }

  function upCost() {
    var next = T().field.lv[lv()];
    return next ? (next.cost || null) : null;
  }

  function upgrade() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (!unlocked()) return { ok: false, reason: "灵田未开（需筑基 1 层）" };
    var next = T().field.lv[lv()];
    if (!next) return { ok: false, reason: "田已至最高" };
    var cost = next.cost || {};
    if (s.money < (cost.money || 0)) return { ok: false, reason: "灵石不足（需 " + G.money.fmt(cost.money || 0) + "）" }; // v1.52：四档格式
    s.money -= cost.money || 0;
    if (cost.money) G.flowItem("upgrade.field", "money", -cost.money);
    state().lv++;
    G.saveNow();
    G.emit("money:change", null);
    return { ok: true, lv: lv(), cost: cost };
  }

  // 种植：田级/田块/空位/种子金 校验 → 扣灵石 → 写 {crop,t0,dur}
  function plant(plotIdx, cropKey) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (!unlocked()) return { ok: false, reason: "灵田未开（需筑基 1 层）" };
    var f = state();
    if (typeof plotIdx !== "number" || plotIdx < 0 || plotIdx >= MAX_PLOTS) return { ok: false, reason: "田块越界" };
    if (plotIdx >= plotCount()) return { ok: false, reason: "田块未开辟" };
    if (f.plots[plotIdx]) return { ok: false, reason: "此田正在生长" };
    var c = T().field.crops[cropKey];
    if (!c) return { ok: false, reason: "未知作物" };
    if (lvCfg().crops.indexOf(cropKey) < 0) return { ok: false, reason: "田级不足，未解锁此作物" };
    if (s.money < c.seed) return { ok: false, reason: "灵石不足（种子 " + G.money.fmt(c.seed) + "）" }; // v1.52：四档格式
    s.money -= c.seed;
    G.flowItem("field.plant", "money", -c.seed);
    f.plots[plotIdx] = { crop: cropKey, t0: G.now(), dur: c.growMs };
    G.saveNow();
    G.emit("money:change", null);
    return { ok: true, t0: f.plots[plotIdx].t0, dur: c.growMs };
  }

  function mature(i) {
    var f = state();
    var p = f.plots[i];
    return !!p && G.now() - p.t0 >= p.dur;
  }

  // 收获（单田）：成熟 → 产物进包、清槽
  function harvest(i) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var f = state();
    var p = f.plots[i];
    if (!p) return { ok: false, reason: "此田空置" };
    if (!mature(i)) return { ok: false, reason: "尚未成熟" };
    var c = T().field.crops[p.crop];
    s.inv[p.crop] = (s.inv[p.crop] || 0) + c.yield;
    G.flowItem("field", p.crop, c.yield);
    f.plots[i] = null;
    G.saveNow();
    G.emit("field:harvested", { item: p.crop, qty: c.yield, plot: i });
    return { ok: true, item: p.crop, qty: c.yield };
  }

  // 批量收成熟（UI 一键 / auto / onSettle 共用）
  function harvestAll() {
    var out = [];
    var f = state();
    for (var i = 0; i < MAX_PLOTS; i++) {
      if (f.plots[i] && mature(i)) {
        var r = harvest(i);
        if (r.ok) out.push(r);
      }
    }
    return out;
  }

  function onSettle() {
    var s = G.save;
    if (!s || !unlocked()) return {};
    var h = harvestAll();
    return h.length ? { field: { harvested: h.length } } : {};
  }

  var api = {
    MAX_PLOTS: MAX_PLOTS,
    state: state, lv: lv, lvCfg: lvCfg, plotCount: plotCount,
    unlocked: unlocked, crops: crops, upCost: upCost, upgrade: upgrade,
    plant: plant, harvest: harvest, harvestAll: harvestAll, mature: mature,
    onSettle: onSettle
  };
  G.reg("field", api);
  return api;
});
