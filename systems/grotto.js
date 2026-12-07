// 洞天福地 · grotto 系统（契约 v1.8 批次H，策划案 §3.4 P1）
// 触发：破关（combat.reward 每次胜利调 onWin）→ chance(8%) 概率发现随机洞天，4 选 1 生效 6h：
//   玉洞 cult ×1.2 / 灵脉 basin ×1.2 / 露泉 alc +3% / 宝地 sell ×1.1（tables.grotto.kinds 单一事实源）。
// G3 可复算：rngStream(seed + salt + 累计破关数 count) 固定序掷 2 次（命中 → 种类）；
//   只存发生结果 flags.grotto（运行时惰性槽，不动 schema/不加 migrator），
//   到期 = untilMs 时间戳判定（G.now() 与 sim 同时钟，离线自然过期）。
// 同时只生效一个：新发现覆盖 kind 并重置计时（刷新语义）。
// 各系统乘区（mult("cult"|"basin"|"sell") 乘法 / alchemyAdd() 加法）由 basin/cultivate/alchemy/market 直调；
//   sim 玩家（auto 战斗）同口径受益 → 里程碑按 v1.8 sim 基线重锚（契约 §7）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameGrotto = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function state() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.grotto || typeof s.flags.grotto !== "object") s.flags.grotto = { count: 0, kind: null, untilMs: 0 };
    if (typeof s.flags.grotto.count !== "number") s.flags.grotto.count = 0;
    if (typeof s.flags.grotto.untilMs !== "number") s.flags.grotto.untilMs = 0;
    return s.flags.grotto;
  }

  function kindOf(id) {
    var k = null;
    T().grotto.kinds.forEach(function (x) { if (x.id === id) k = x; });
    return k;
  }

  // 当前生效洞天（null=无/已过期）；过期纯时间戳判定，无需清理动作
  function active() {
    var s = G.save;
    if (!s || !s.flags) return null;
    var g = s.flags.grotto;
    if (!g || !g.kind || g.untilMs <= G.now()) return null;
    var k = kindOf(g.kind);
    if (!k) return null;
    return { id: k.id, name: k.name, kind: k.kind, mult: k.mult, add: k.add, desc: k.desc, leftMs: g.untilMs - G.now() };
  }

  // 乘法乘区（kind=cult/basin/sell；各系统直调，缺省 1 = 无洞天）
  function mult(kind) {
    var a = active();
    if (!a || a.kind !== kind) return 1;
    return a.mult || 1;
  }
  // 加法乘区（露泉：炼丹成功率 +3%，cap 前累加）
  function alchemyAdd() {
    var a = active();
    if (!a || a.kind !== "alc") return 0;
    return a.add || 0;
  }

  // 破关结算（combat.reward 调）：count+1 → 掷 2 次（命中/种类）→ 命中则置 kind + 计时并广播
  function onWin() {
    var g = state();
    if (!g) return null;
    var cfg = T().grotto;
    g.count++;
    var rs = G.rngStream(G.save.seed + cfg.salt + g.count);
    if (rs() >= cfg.chance) return null;
    var k = cfg.kinds[Math.floor(rs() * cfg.kinds.length)];
    g.kind = k.id;
    g.untilMs = G.now() + cfg.durMs;
    G.saveNow();
    G.emit("grotto:found", { id: k.id, name: k.name, kind: k.kind, desc: k.desc, untilMs: g.untilMs });
    return k;
  }

  var api = { state: state, active: active, mult: mult, alchemyAdd: alchemyAdd, onWin: onWin };
  G.reg("grotto", api);
  return api;
});
