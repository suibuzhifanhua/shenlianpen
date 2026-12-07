// 日志 · log 系统（v1.19 玩法A，契约 §4.2；v1.21 +src 系统域分类）
// 环形缓冲 flags.log 近 CAP=300 条 {t, cat, msg, src?}（惰性槽，SAVE_VERSION 恒 4 零 migrator；rebirth 清 flags=新世无痕）。
// 四类：act 操作 / reward 奖励 / up 进阶 / warn 异常；src=系统域中文名（深炼/修炼/炼丹/战斗/装备/宗门…，老档条目无 src=系统）。
// 纯订阅既有事件（零新事件、零系统调用点侵入），逐条措辞按各事件 payload 形状；UI 日志页 1Hz tick 整页重建（ui/log.js）。
// sim 零漂移：add() 首行 G.__sim 门控 → sim 永不建 flags.log 槽（sim 玩家无日志，结构不变）。
// 玩家动作：clear() 清空（落盘）。list()/count() 只读（UI 用）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameLog = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var CAP = 300;
  var CATS = ["act", "reward", "up", "warn"];

  // ---------- 措辞辅助 ----------
  function realmName(id) {
    var r = (T().realm || []).filter(function (x) { return x.id === id; })[0];
    return r ? r.name : id;
  }
  function itemName(k) {
    var it = T().items && T().items[k];
    return it ? it.name : k;
  }
  function fm(n) { return G.money.fmt(n || 0); }
  function fmtDur(ms) {
    ms = Math.max(0, ms | 0);
    var h = Math.floor(ms / 3600e3), m = Math.floor((ms % 3600e3) / 60e3);
    if (h > 0) return h + " 小时 " + m + " 分";
    if (m > 0) return m + " 分钟";
    return "不足 1 分钟";
  }

  // ---------- 写入（环形缓冲；sim 门控首行） ----------
  // v1.21：src=系统域（第 3 参可选，缺省=老口径无 src）；UI 按 src 分组筛选
  function add(cat, msg, src) {
    if (G.__sim) return null; // sim 零漂移：不建槽不写
    if (!msg) return null;
    if (CATS.indexOf(cat) < 0) cat = "act";
    var s = G.save;
    if (!s) return null;
    s.flags = s.flags || {};
    if (!Array.isArray(s.flags.log)) s.flags.log = [];
    var b = s.flags.log;
    var e = { t: G.now(), cat: cat, msg: String(msg) };
    if (src) e.src = String(src);
    b.push(e);
    if (b.length > CAP) b.splice(0, b.length - CAP);
    return b[b.length - 1];
  }
  // 只读：新→旧副本（UI 渲染用；不暴露内部数组防外部误改）
  function list() {
    var s = G.save;
    var b = s && s.flags ? s.flags.log : null;
    if (!b || !b.length) return [];
    var out = [];
    for (var i = b.length - 1; i >= 0; i--) out.push(b[i]);
    return out;
  }
  function count() {
    var s = G.save;
    var b = s && s.flags ? s.flags.log : null;
    return b ? b.length : 0;
  }
  // 玩家动作：清空（落盘）
  function clear() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    s.flags = s.flags || {};
    s.flags.log = [];
    G.saveNow();
    return { ok: true };
  }

  // ---------- 事件订阅（全既有事件，逐条措辞见各系统 emit 形状） ----------
  // v1.21：每条 add 补第 3 参 src=系统域中文名（供 UI 分组筛选；老档无 src 条目 UI 归「系统」）
  G.on("realm:up", function (p) {
    if (!p) return;
    if (p.breakthrough) add("up", "境界突破：渡劫功成，进入 " + realmName(p.realm), "修炼");
    else if (p.ups) add("up", "修为精进：" + realmName(p.realm) + " " + p.layer + " 层", "修炼");
  });
  G.on("pill:done", function (p) {
    if (!p) return;
    if (p.ok && p.out) add("reward", "炼丹成功：" + itemName(p.out.item) + " ×" + p.out.qty, "炼丹");
    else if (!p.ok && p.waste) add("warn", "炼丹炸炉：得残丹 ×" + p.waste.qty + "（返 30% 材料）", "炼丹");
  });
  G.on("combat:stage", function (p) {
    if (!p) return;
    if (p.last) add("reward", "终关告破，试炼圆满", "战斗");
    else if (p.boss) add("reward", "破头目：" + p.ch + "-" + (p.stage + 1), "战斗");
  });
  G.on("sect:rankup", function (p) { if (p) add("up", "宗门晋升：" + p.name, "宗门"); });
  G.on("sect:quest", function (p) { if (p) add("reward", "悬赏交付：" + itemName(p.item) + " ×" + p.qty + "（贡献 +" + p.contrib + "）", "宗门"); });
  G.on("sect:treasury", function (p) { if (p) add("act", "宝库兑换：" + itemName(p.key) + " ×" + p.n + "（贡献 -" + p.contrib + "）", "宗门"); });
  G.on("codex:ach", function (p) { if (p) add("reward", "功业碑点亮：" + p.name + (p.title ? " · 称号『" + p.title + "』" : ""), "图鉴"); });
  G.on("daily:claimed", function (p) { if (p && p.reward) add("reward", "每日礼：灵石 +" + fm(p.reward.money) + " · 残丹 ×" + p.reward.waste, "每日"); });
  G.on("fortune:drawn", function (p) {
    if (!p || !p.ok) return;
    if (p.kind === "lose") add("warn", "签缘·厄运：" + (p.desc || p.name), "签缘");
    else add("reward", "签缘·" + p.name + "：" + (p.desc || ""), "签缘");
  });
  G.on("invasion:active", function (p) { if (p) add("warn", "心魔夜访：卷走离线灵石悬置 " + fm(p.money), "心魔"); });
  G.on("invasion:resolved", function (p) {
    if (!p) return;
    if (p.mode === "fight" && p.win) add("reward", "击退心魔：追回 " + fm(p.gained), "心魔");
    else if (p.mode === "fight") add("warn", "击退失败：心魔卷走灵石遁去", "心魔");
    else add("act", "镇魔：付 " + fm(p.cost) + " 灵石追回全部", "心魔");
  });
  G.on("beast:got", function (p) { if (p) add("reward", "灵兽蛋孵化：" + p.name + " 前来拜主", "灵兽"); });
  G.on("beast:fed", function (p) { if (p) add("up", "灵兽进境：Lv" + p.lv, "灵兽"); });
  G.on("body:up", function (p) { if (p) add("up", "炼体成功：" + (W_body().formName || "金身") + " " + p.lv + " 级", "炼体"); });
  G.on("body:transcended", function (p) { if (p) add("up", "超脱成功：" + p.name, "炼体"); });
  G.on("heritage:offered", function (p) { if (p) add("act", "供道：道韵 +" + (p.gain || 1) + "（累计 " + p.resonance + "）", "道场"); });
  G.on("heritage:up", function (p) {
    if (!p) return;
    var nm = (((T().consts || {}).heritage) || {}).names || {};
    add("up", "道场悟道：" + (nm[p.kind] || p.kind) + " " + p.lv + " 级", "道场");
  });
  G.on("grotto:found", function (p) { if (p) add("reward", "发现洞天：" + p.name + "（" + p.desc + "）", "洞天"); });
  G.on("retreat:started", function (p) {
    if (!p) return;
    var rc = ((T().consts || {}).retreat) || {};
    if (p.bet) add("act", "开闭关 · 观潮押" + (p.bet.dir === "up" ? "涨" : "跌") + "（" + (p.bet.tier === "deep" ? "深观" : "浅观") + "）", "闭关");
    else add("act", "开闭关冲刺：修为×" + rc.cultMult + " · 盆速×" + rc.basinMult + "（1 小时）", "闭关");
  });
  G.on("retreat:betsettled", function (p) {
    if (!p) return;
    var dir = p.dir === "up" ? "涨" : "跌";
    if (p.won) add("reward", "观潮押注胜：" + p.itemName + " 押" + dir + " 命中，+" + fm(p.win), "闭关");
    else add("warn", "观潮押注负：" + p.itemName + " 押" + dir + " 未中" + (p.penaltyMs ? "（深观负 · 冷却 +1h）" : ""), "闭关");
  });
  G.on("heartdemon:backlash", function (p) { if (p) add("warn", "心魔反噬：灵石 -" + fm(p.fine) + "，天劫重来", "天劫"); });
  G.on("heartdemon:swallowed", function (p) { if (p) add("act", "献祭吞魔：灵石 -" + fm(p.cost) + "，直入 " + realmName(p.realm), "天劫"); });
  G.on("heartdemon:mark", function (p) { if (p) add("reward", "心魔印 +1（共 " + p.marks + " 印）", "天劫"); });
  G.on("sprint:activated", function (p) { if (p) add("act", "冲脉：付 " + fm(p.cost) + "，修为加速 30 分钟", "修炼"); });
  G.on("talent:up", function (p) {
    if (!p) return;
    var list = (((T().consts || {}).talent) || {}).list || [];
    var it = list.filter(function (x) { return x.key === p.key; })[0];
    add("up", "道心天赋领悟：" + (it ? it.name : p.key), "修炼");
  });
  G.on("reborn:done", function (p) { if (p) add("act", "转世：第 " + p.n + " 世，仙途重启", "转世"); });
  G.on("expose:check", function () { add("warn", "宗门盘查：暴露值满 100", "宗门"); });
  G.on("expose:resolved", function (p) {
    if (!p) return;
    if (p.choice === "fine") add("warn", "盘查处置：缴罚金（当前灵石 10%）", "宗门");
    else add("act", "盘查处置：藏盆停摆 2 小时", "宗门");
  });
  G.on("formation:set", function (p) {
    if (!p || !p.id) return;
    var f = (T().formation || {})[p.id];
    add("act", "布阵：" + (f ? f.name : p.id), "战斗");
  });
  G.on("slot:switched", function (p) {
    if (!p) return;
    if (p.fresh) add("act", "开新角色：存档槽 " + (p.slot + 1), "系统");
    else add("act", "切换存档：槽位 " + (p.slot + 1), "系统");
  });
  // 离线结算（v1.19 T2）：仅真实离线期（report.offlineEff 存在=离线≥10min 且净收入>0）才记，避免每 tick 刷屏
  G.on("offline:settled", function (p) {
    if (!p || !p.offlineEff) return;
    var e = p.offlineEff;
    add("act", "离线结算：" + fmtDur(p.elapsed) + " · 净产 " + fm(e.income) + "（按在线 80% 折算，回扣 " + fm(e.cut) + "）", "系统");
  });

  // 炼体形态名只读（无 body 模块时容错回退）
  function W_body() {
    try {
      var B = (typeof window !== "undefined") ? window.XGameBody : null;
      if (B && B.info) return B.info();
    } catch (e) { /* 未加载 */ }
    return {};
  }

  var api = { CAP: CAP, CATS: CATS, add: add, list: list, count: count, clear: clear };
  G.reg("log", api);
  return api;
});
