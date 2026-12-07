// 每日礼 · daily 系统（v1.11 玩法B，契约 §4.2）
// 墙钟每 24h 可领一次：day = floor(G.now() / 86400e3)（实时口径，非 sim 时钟；sim 玩家不领 → 结构零漂移）。
// 奖励随当前大境界：consts.daily.perRealm 与 realm 表下标对齐（灵石 + 残丹，残丹=核心循环燃料始终有用）。
// flags.daily {lastClaimDay} 惰性槽（SAVE_VERSION 保持 4 零 migrator；转世清 flags = 新世重新可领，与新角色可领同构）。
// 领取记流水（src="daily"），发事件 daily:claimed（UI toast）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameDaily = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }
  var DAY_MS = 86400e3;

  function today() { return Math.floor(G.now() / DAY_MS); }

  function realmIdx() {
    var s = G.save;
    if (!s) return 0;
    var i = 0;
    (T().realm || []).forEach(function (r, k) { if (r.id === s.player.realm) i = k; });
    return i;
  }

  function reward() {
    var pr = ((T().consts || {}).daily || {}).perRealm || [];
    var r = pr[realmIdx()] || pr[0] || { money: 0, waste: 0 };
    return { money: r.money | 0, waste: r.waste | 0 };
  }

  // 只读状态（UI chip 1Hz tick 调用）
  function state() {
    var s = G.save;
    var d = s && s.flags ? s.flags.daily : null;
    var t = today();
    var last = d ? d.lastClaimDay : null;
    return { claimable: last === null || last < t, today: t, lastClaimDay: last, reward: reward() };
  }

  function claim() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var st = state();
    if (!st.claimable) return { ok: false, reason: "今日已领，明日再来" };
    s.money += st.reward.money;
    s.inv.waste_juqi = (s.inv.waste_juqi || 0) + st.reward.waste;
    s.flags = s.flags || {};
    s.flags.daily = { lastClaimDay: st.today };
    G.flow("daily", { money: st.reward.money, waste_juqi: st.reward.waste });
    G.saveNow();
    G.emit("daily:claimed", { reward: st.reward });
    return { ok: true, reward: st.reward };
  }

  var api = { today: today, state: state, reward: reward, claim: claim };
  G.reg("daily", api);
  return api;
});
