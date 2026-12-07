// 深炼盆 · tutorial 新手引导（v1.9 批次M）
// 5 步浮条引导（表=consts.tutorial.steps，唯一数值入口）：
//   状态机在本系统（node 可测）；ui/tutorial.js 只负责浮条展示与「知道了/跳过」。
// 状态存 flags.tutorial 运行时惰性槽 {done:{}}（不动 schema、不加 migrator，SAVE_VERSION 保持 4）：
//   done[stepId]=1 永久完成（跨重开保留，转世 rebirth 清 flags 会重置引导=新世重新引导，符合预期）。
// 完成条件（done 检测，事件 + onSettle 轮询双通道）：
//   basin  = basin:settled 事件（首次结算）
//   sell   = flags.flowstats["market.sell"] 出现（流水口径，零新事件）
//   break  = realm:up 事件（首次升层）
//   zhuji  = player.realm 非 qi（筑基及以上，含转世后更高境界——转世后引导已重置）
//   auto   = flags.auto.on（托管总开关开启）
// 步骤 show 条件（某玩法解锁后才显示该步）由 UI 用 G.unlocked 判定，本系统只报「当前未完成步」。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameTutorial = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function state() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.tutorial || typeof s.flags.tutorial !== "object") s.flags.tutorial = {};
    if (!s.flags.tutorial.done || typeof s.flags.tutorial.done !== "object") s.flags.tutorial.done = {};
    return s.flags.tutorial;
  }

  function steps() {
    var t = T();
    return (t && t.consts && t.consts.tutorial && t.consts.tutorial.steps) || [];
  }

  function done(id) {
    var st = state();
    return !!(st && st.done[id]);
  }

  function markDone(id) {
    var st = state();
    if (!st) return { ok: false, reason: "无存档" };
    var exists = false;
    steps().forEach(function (p) { if (p.id === id) exists = true; });
    if (!exists) return { ok: false, reason: "未知步骤" };
    if (st.done[id]) return { ok: false, reason: "已完成" };
    st.done[id] = 1;
    G.saveNow();
    // 不新增事件（契约事件清单冻结）：UI 浮条 1Hz tick 轮询 current() 自然收起
    return { ok: true, id: id };
  }

  // 当前应显示的步骤 = 第一个未完成的步（顺序推进）；全完成 → null
  function current() {
    var list = steps();
    for (var i = 0; i < list.length; i++) {
      if (!list[i].id) continue;
      if (!done(list[i].id)) return list[i];
    }
    return null;
  }

  // 完成条件轮询（onSettle 每趟：卖/境界/托管三类无事件信号源）
  function checkTick() {
    var s = G.save;
    if (!s || !s.flags) return;
    var cur = current();
    if (!cur) return;
    if (cur.id === "sell") {
      var fs = s.flags.flowstats;
      if (fs && fs["market.sell"]) markDone("sell");
    } else if (cur.id === "zhuji") {
      if (s.player && s.player.realm !== "qi") markDone("zhuji");
    } else if (cur.id === "auto") {
      var a = s.flags.auto;
      if (a && a.on) markDone("auto");
    }
  }

  function onSettle() {
    try { checkTick(); } catch (e) { /* 引导失败不阻塞结算 */ }
    return {};
  }

  // 事件通道（有即时事件源的步）
  G.on("basin:settled", function () { markDone("basin"); });
  G.on("realm:up", function () {
    if (!done("break")) markDone("break");
  });

  var api = { state: state, steps: steps, done: done, markDone: markDone, current: current, onSettle: onSettle };
  G.reg("tutorial", api);
  return api;
});
