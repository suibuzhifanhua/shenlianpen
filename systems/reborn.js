// 转世 · reborn 系统（契约 v1.7 批次F，策划案 §3.5 终局循环；v1.8 批次G +道心天赋）
// 资格：终关通关（flags.conquered）→ 飞升转世。
// 保留：转世次数 flags.reborn.n / 道心天赋 flags.reborn.talents（v1.8，跨转世）/ 图鉴 flags.codex（称号由其派生自动延续）/
//   道场 flags.heritage（v1.17，跨转世=轮回遗泽，除天赋/图鉴外唯一跨世系统）/ 斗法道行 meta flags.dufa.meta（B4，跨转世）/ 随机种子（市场回放一致）。
// 重置：境界修为 / 背包 / 灵石 / 深炼盆 / 炼丹（炉铺丹师）/ 坊市（商誉+拍卖）/ 关卡+傀儡+阵法 / 装备 / 灵田 / 宗门 / 托管状态。
// 永久加成（n=转世次数，tables.consts.reborn）：修为 ×(1+0.1n) / 盆速 ×(1+0.05n) / 炼丹成功率 +0.02n。
// E2 轮回印（v1.43）：转世难度 d∈0-3（rebirth(difficulty)，缺省 0=凡尘原路径）——d>0 发印 d 枚
//   （flags.reborn.seals 跨世累计不消耗，sealRewards 按累计查最高档：startMoney 开局灵石 ×mult /
//   dufaIncense 斗法起手香火 / title 称号）+ tribDiff=d 写入本世槽（cultivate 天劫波数/窗口乘区读）。
// 道心天赋（v1.8 批次G，tables.consts.talent）：每次转世 +1 点，天赋各耗 1 点（3 系×2），
//   效果直接叠在本文件的 cultMult/basinSpeedMult/alchemyRateBonus 上（零外部改动）；
//   聚金（sell）/广缘（contrib）由 market/sect 按阵法同构直读 save+表；初醒=rebirth 开局赠礼。
// 实现：原地重置 S 字段（保持对象引用，UI 订阅/闭包不动）；flags 仅保留 reborn+codex+heritage（v1.17）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameReborn = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function state() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.reborn || typeof s.flags.reborn !== "object") s.flags.reborn = {};
    if (typeof s.flags.reborn.n !== "number") s.flags.reborn.n = 0;
    if (!s.flags.reborn.talents || typeof s.flags.reborn.talents !== "object") s.flags.reborn.talents = {}; // v1.8 道心（惰性槽）
    return s.flags.reborn;
  }

  function n() { var r = state(); return r ? r.n : 0; }

  // ---------- E2 轮回印（v1.43：跨世累计货币 + 转世难度） ----------
  // seals：跨世累计不消耗（rebirth 保留段携带，按难度 d 发印）；缺省 0（老档零漂移）。
  // tribDiff：本世天劫难度（转世时写入新世 reborn 槽，每世重选；缺省 0=凡尘=原路径）。
  function seals() {
    var s = G.save;
    return (s && s.flags && s.flags.reborn && typeof s.flags.reborn.seals === "number") ? s.flags.reborn.seals : 0;
  }
  function tribDiff() {
    var s = G.save;
    if (!s || !s.flags || !s.flags.reborn) return 0;
    var d = s.flags.reborn.tribDiff;
    return (typeof d === "number" && d >= 0 && d <= 3 && d % 1 === 0) ? d : 0;
  }
  // sealOf(kind)：sealRewards 查当前生效的最高档（seals>=档位中 seals 最大者）；无生效档=null。
  //   dufa.js 起手香火（kind="dufaIncense" 取 .v）/ rebirth 开局灵石（kind="startMoney" 取 .mult）共用。
  function sealOf(kind) {
    var cur = seals(), best = null;
    ((T().consts.reborn || {}).sealRewards || []).forEach(function (r) {
      if (r.kind === kind && cur >= r.seals && (best === null || r.seals > best.seals)) best = r;
    });
    return best;
  }
  // sealDiff 描述（UI 用）：难度 d 的效果文案参数
  function diffDesc(d) {
    var c = (T().consts.reborn || {}).tribDiff || { wavePer: 1, pressPer: 0.5 };
    return { d: d, waveAdd: c.wavePer * d, press: 1 + c.pressPer * d, sealsGain: d };
  }

  // ---------- 道心天赋（v1.8 批次G） ----------
  function talents() { return state().talents; }
  function has(key) { return !!talents()[key]; }
  // 可用点 = 转世次数 - 已耗（每点一天赋）
  function ptsAvail() { return n() - Object.keys(talents()).length; }
  // UI 用清单（owned/avail 派生，不落档）
  function talentList() {
    var av = ptsAvail(), own = talents();
    return T().consts.talent.list.map(function (t) {
      return { key: t.key, branch: t.branch, name: t.name, desc: t.desc, owned: !!own[t.key], avail: !own[t.key] && av > 0 };
    });
  }
  function unlockTalent(key) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var cfg = null;
    T().consts.talent.list.forEach(function (t) { if (t.key === key) cfg = t; });
    if (!cfg) return { ok: false, reason: "未知天赋" };
    if (has(key)) return { ok: false, reason: "已解锁" };
    if (ptsAvail() < 1) return { ok: false, reason: "道心点不足（转世获得）" };
    talents()[key] = 1;
    G.saveNow();
    G.emit("talent:up", { key: key, pts: ptsAvail() });
    return { ok: true, key: key, pts: ptsAvail() };
  }

  // ---------- 永久加成（各系统直调；天赋叠乘在 n 加成之上） ----------
  function cultMult() { return (1 + T().consts.reborn.cultMultPer * n()) * (has("shen") ? T().consts.talent.effects.shen : 1) * (has("xuanjing") ? T().consts.talent.effects.xuanjing : 1); }
  function basinSpeedMult() { return (1 + T().consts.reborn.basinSpeedPer * n()) * (has("hai") ? T().consts.talent.effects.hai : 1) * (has("juxi") ? T().consts.talent.effects.juxi : 1); }
  function alchemyRateBonus() { return T().consts.reborn.alchemyRatePer * n() + (has("dan") ? T().consts.talent.effects.dan : 0) + (has("qingxin") ? T().consts.talent.effects.qingxin : 0); }

  function eligible() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (!s.flags || !s.flags.conquered) return { ok: false, reason: "需通关终关后方可转世" };
    return { ok: true, n: n() };
  }

  // 转世：原地重置（保留 S 引用 / seed / reborn.n+1 / 道心天赋 / codex）
  // E2 v1.43：rebirth(difficulty)——difficulty 缺省/非法=0（凡尘，与 v1.42 逐字节等价）；
  //   d>0 时发印 seals+=d（跨世累计）、tribDiff=d 写入新世槽、开局灵石按 startMoney 生效档 ×mult；
  //   seals 恒保留（d=0 也带过），tribDiff 每世重选（缺省不写键=0）。
  function rebirth(difficulty) {
    var s = G.save;
    var e = eligible();
    if (!e.ok) return e;
    var d = (typeof difficulty === "number" && difficulty >= 0 && difficulty <= 3 && difficulty % 1 === 0) ? difficulty : 0;
    var cur = n();
    var prevSeals = seals(); // 发印前累计（老档缺省 0）
    var newSeals = prevSeals + d;
    var tl = (s.flags && s.flags.reborn && s.flags.reborn.talents) || {}; // 道心天赋跨转世保留
    var fresh = G._defaultSave();
    s.player = fresh.player;
    s.basin = fresh.basin;
    // v1.10：转世也回灌 starter 启动料（1 放盆 + 2 开炉，与 newSave 同表 consts.starter，唯一数值入口）
    s.inv = (function () { var st = (T().consts && T().consts.starter) || {}; var o = {}; for (var k in st) o[k] = st[k]; return o; })();
    // E2：开局灵石=50×startMoney 生效档 mult（查发印后累计 seals；无档 mult 缺省 1=原值 50 零漂移）
    var sm = sealOfStart(newSeals);
    s.money = 50 * (sm ? sm.mult : 1);
    s.alchemy = fresh.alchemy;
    s.market = fresh.market;
    s.combat = { ch: 1, stage: 0, puppetLv: 1 }; // 阵法（combat.formation）一并清
    s.equip = fresh.equip;
    s.sect = fresh.sect;
    s.t = G.now();
    var her = (s.flags && s.flags.heritage) || {}; // v1.17 道场·轮回遗泽跨转世保留
    // B4：斗法道行 meta 跨转世保留（lvl/xp/wins/losses/decks/cardsSeen/relicsSeen/monstersSeen/deckRole/deck 整体）；
    //   run/daily/weekly/rseq/lastSettle 随整 flags 重置消失；无 dufa 槽的老档不建槽（零漂移，SAVE_VERSION 恒 4）。
    var dufaMeta = (s.flags && s.flags.dufa && s.flags.dufa.meta) || null;
    s.flags = { reborn: { n: cur + 1, talents: tl }, codex: (s.flags && s.flags.codex) || {}, heritage: her };
    if (newSeals > 0) s.flags.reborn.seals = newSeals; // 跨世累计不消耗（d=0 且无累计=不建键，逐字节等价）
    if (d > 0) s.flags.reborn.tribDiff = d;            // 本世难度（每世重选；0=凡尘不写键）
    if (dufaMeta) s.flags.dufa = { ver: 1, meta: dufaMeta };
    // 初醒（v1.8 批次G）：每世开局赠礼（表驱动）
    if (tl.chu) {
      var ce = T().consts.talent.effects.chu;
      s.money += ce.money;
      s.inv.l_juqi = (s.inv.l_juqi || 0) + ce.l_juqi;
      G.flowItem("reborn.gift", "l_juqi", ce.l_juqi);
    }
    G.saveNow();
    G.emit("reborn:done", { n: cur + 1, d: d, seals: newSeals });
    return { ok: true, n: cur + 1, d: d, sealsGain: d, seals: newSeals };
  }

  // sealRewards startMoney 生效档（rebirth 内部用：按指定累计值查，避免与 seals() 时序耦合）
  function sealOfStart(total) {
    var best = null;
    ((T().consts.reborn || {}).sealRewards || []).forEach(function (r) {
      if (r.kind === "startMoney" && total >= r.seals && (best === null || r.seals > best.seals)) best = r;
    });
    return best;
  }

  var api = {
    state: state, n: n,
    cultMult: cultMult, basinSpeedMult: basinSpeedMult, alchemyRateBonus: alchemyRateBonus,
    talents: talents, has: has, ptsAvail: ptsAvail, talentList: talentList, unlockTalent: unlockTalent,
    seals: seals, tribDiff: tribDiff, sealOf: sealOf, diffDesc: diffDesc,
    eligible: eligible, rebirth: rebirth
  };
  G.reg("reborn", api);
  return api;
});
