// 修炼 · cultivate 系统（契约 §4.2）
// ratePerSec = 境界层速率 × 功法 × 灵根系数（五行灵根 0.5，consts.rootFive.cultMult）
//   × 转世修为倍率（v1.7 批次F：Reborn.cultMult() = 1+0.1×转世次数）
// gain(ms)：分块累修——每块按当前层速率推进，升层后重查速率（离线大步也数值精确）
// 同大境界：修为满自动升层；大境界突破 = 最大层 + 突破丹 + 天劫（每波 9 点击 / 10s 窗口）
// G1：onSettle 离线补算（cult 增长 + 天劫窗口过期重置）
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameCultivate = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var Sect = (typeof window !== "undefined") ? window.XGameSect : require("./sect.js");
  var Reborn = (typeof window !== "undefined") ? window.XGameReborn : require("./reborn.js");
  var Grotto = (typeof window !== "undefined") ? window.XGameGrotto : require("./grotto.js"); // v1.8 洞天（grotto.js 先加载）
  var Beast = (typeof window !== "undefined") ? window.XGameBeast : require("./beast.js"); // v1.13 灵兽（beast.js 先加载）
  var Fortune = (typeof window !== "undefined") ? window.XGameFortune : require("./fortune.js"); // v1.14 签缘（fortune.js 先加载）
  var Retreat = (typeof window !== "undefined") ? window.XGameRetreat : require("./retreat.js"); // v1.17 闭关冲刺（retreat.js 先加载）
  var Heritage = (typeof window !== "undefined") ? window.XGameHeritage : require("./heritage.js"); // v1.17 道场（heritage.js 先加载）
  var Equip = (typeof window !== "undefined") ? window.XGameEquipment : require("./equipment.js"); // v1.35 装备副词条·修为（equipment.js 须先加载，见 index.html）
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var TRIB_WINDOW_MS = 10e3; // 每波天劫 10 秒点击窗口

  // E2 轮回难度（v1.43）：本世天劫波数 +d / 每波窗口 ÷(1+0.5d)（劫威乘区——trib 无独立敌 hp/atk
  //   结构，每波点击数照旧 9，劫敌强度以窗口收紧为唯一载体）；d=flags.reborn.tribDiff（缺省 0=原路径零漂移）。
  function tribDiffOf() {
    var s = G.save;
    var d = s && s.flags && s.flags.reborn && s.flags.reborn.tribDiff;
    return (typeof d === "number" && d >= 0 && d <= 3 && d % 1 === 0) ? d : 0;
  }
  function tribWindow() {
    var press = (((T().consts.reborn || {}).tribDiff || {}).pressPer != null) ? T().consts.reborn.tribDiff.pressPer : 0.5;
    return Math.round(TRIB_WINDOW_MS / (1 + press * tribDiffOf()));
  }

  function realmIdx(s) {
    var i = -1;
    T().realm.forEach(function (r, k) { if (r.id === s.player.realm) i = k; });
    return i;
  }
  function realmOf(s) { return T().realm[realmIdx(s)]; }

  function ratePerSec() {
    var s = G.save;
    if (!s) return 0;
    var r = realmOf(s);
    var base = r.ratePer[Math.min(s.player.layer, r.layers) - 1];
    var tech = null;
    (T().tech || []).forEach(function (t) { if (t.id === s.player.tech) tech = t; });
    var techMult = tech ? tech.mult : 1;
    var rootMult = (s.player.root === 5 && T().consts.rootFive) ? T().consts.rootFive.cultMult : 1;
    // 灵米 buff（sect.eatRice：1h +20% 修为，时间戳判定离线自然过期）
    var riceMult = Sect.buffLeft() > 0 ? Sect.RICE_BUFF_MULT : 1;
    // 转世修为倍率（v1.7 批次F）：n=0 时 =1（零漂移）；洞天玉洞（v1.8）×1.2：无洞天时 =1
    // 心魔印（v1.12）：break 模式渡劫 +1 印/印 +2%（flags.hdMarks 转世清零=单世线；无印=1 零漂移）
    var markRate = ((T().consts || {}).heartdemon || {}).markRate || 0;
    var markMult = 1 + markRate * ((s.flags && s.flags.hdMarks) || 0);
    // 灵兽·灵狐（v1.13）×(1+aura)：无同行灵兽 =1；冲脉（v1.13）×1.5：未冲脉 =1（sim 恒 1 零漂移）
    // 签缘·中运（v1.14）×1.3：无进行中 buff =1（sim 恒 1 零漂移，G.__sim 门控）
    // 闭关冲刺（v1.17）×10：未闭关 =1（sim 恒 1 零漂移，G.__sim 门控）；道场·洞府灵脉（v1.17）×(1+0.08×lv)：无道场 =1
    // 装备副词条·修为（v1.35）×(1+Σcult%)：无 cult 副词条 =1（老档/sim 无词条恒 1，零漂移；种子 rng 同关同掷）
    // 道纹修为乘区（v1.44 E6 道祖试炼）×(1+0.01×min(n,cap))：n=flags.daowen（首杀道祖每周 +1，
    //   rebirth 整清=每世重新收集）；sim/老档无此键恒 1（零漂移）；cap=consts.daozu.daowenCap=10
    var dzc = (T().consts || {}).daozu || {};
    var daowenMult = 1 + ((dzc.daowenPct != null) ? dzc.daowenPct : 0.01)
      * Math.min((s.flags && s.flags.daowen) || 0, (dzc.daowenCap != null) ? dzc.daowenCap : 10);
    return base * techMult * rootMult * riceMult * Reborn.cultMult() * Grotto.mult("cult") * markMult * Beast.cultMult() * Fortune.cultMult() * sprintMult() * Retreat.cultMult() * Heritage.cultMult() * Equip.cultMult() * daowenMult;
  }

  // 分块累修：返回 {cult, ups, gained}
  function gain(ms) {
    var s = G.save;
    if (!s) return null;
    var r = realmOf(s);
    var remain = Math.max(0, ms);
    var ups = 0;
    var gained = 0;
    while (remain > 1 && s.player.layer < r.layers) {
      var rate = ratePerSec();
      var need = r.cultPer[s.player.layer - 1] - s.player.cult;
      var tNeedMs = (need / rate) * 1000;
      if (remain < tNeedMs) {
        var add = rate * (remain / 1000);
        s.player.cult += add;
        gained += add;
        remain = 0;
      } else {
        gained += need;
        remain -= tNeedMs;
        s.player.cult = 0;
        s.player.layer++;
        ups++;
      }
    }
    if (remain > 0) {
      // 最大层：继续积累（等突破丹），不封顶
      var add2 = ratePerSec() * (remain / 1000);
      s.player.cult += add2;
      gained += add2;
    }
    if (ups > 0) {
      G.emit("realm:up", { realm: r.id, layer: s.player.layer, ups: ups });
    }
    return { cult: s.player.cult, ups: ups, gained: gained };
  }

  // 大境界突破前置：最大层 + 下一境界 enterPill
  function canBreakthrough() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var r = realmOf(s);
    if (s.player.layer < r.layers) {
      return { ok: false, reason: "需 " + r.name + " " + r.layers + " 层（当前 " + s.player.layer + " 层）", need: { layer: r.layers } };
    }
    var idx = realmIdx(s);
    if (idx >= T().realm.length - 1) return { ok: false, reason: "已至最高境界" };
    var next = T().realm[idx + 1];
    if (!next.enterPill) return { ok: false, reason: "无需突破丹" };
    if ((s.inv[next.enterPill.item] || 0) < next.enterPill.qty) {
      return { ok: false, reason: "缺 " + T().items[next.enterPill.item].name + " ×" + next.enterPill.qty, need: next.enterPill };
    }
    return { ok: true, next: next };
  }

  // 突破：耗丹 → 进入天劫（flags.trib 持久化，中途关窗可续）
  // v1.11 心魔劫：option=null（resist，默认/sim 无参路径与 v1.10 逐字节一致）
  //   | {mode:"break"}  减 1 波，末波反噬掷骰（rngStream(seed+910000+salt)，G3 可复算）
  //   | {mode:"swallow"} 付 swallowCostRate×灵石跳劫瞬破
  function breakthrough(option) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (s.flags.trib) return { ok: false, reason: "天劫进行中" };
    var c = canBreakthrough();
    if (!c.ok) return c;
    var next = c.next;
    var hd = (T().consts && T().consts.heartdemon) || {};
    var mode = (option && (option.mode === "break" || option.mode === "swallow")) ? option.mode : "resist";
    if (mode === "break" && next.trib < 2) return { ok: false, reason: "天劫仅 1 波，无可削减" };

    // 献祭吞魔：付灵石跳天劫，直接突破（不耗突破丹外的判定，丹仍须持有——canBreakthrough 已过）
    if (mode === "swallow") {
      var cost = Math.floor((s.money || 0) * (hd.swallowCostRate || 0.2));
      s.flags.hdCount = (s.flags.hdCount || 0) + 1;
      s.inv[next.enterPill.item] -= next.enterPill.qty;
      if (s.inv[next.enterPill.item] <= 0) delete s.inv[next.enterPill.item];
      if (cost > 0) {
        s.money -= cost;
        G.flow("heartdemon", { money: -cost });
      }
      G.flowItem("breakthrough", next.enterPill.item, -next.enterPill.qty);
      s.player.realm = next.id;
      s.player.layer = 1;
      s.player.cult = 0;
      s.flags.trib = null;
      G.saveNow();
      G.emit("realm:up", { realm: s.player.realm, layer: 1, breakthrough: true });
      G.emit("heartdemon:swallowed", { realm: next.id, cost: cost });
      return { ok: true, swallowed: true, cost: cost, realm: next.id };
    }

    s.inv[next.enterPill.item] -= next.enterPill.qty;
    if (s.inv[next.enterPill.item] <= 0) delete s.inv[next.enterPill.item];
    G.flowItem("breakthrough", next.enterPill.item, -next.enterPill.qty);
    var now = G.now();
    var total = next.trib + tribDiffOf() * (((T().consts.reborn || {}).tribDiff || {}).wavePer != null ? T().consts.reborn.tribDiff.wavePer : 1); // E2：难度波数 +d
    var win = tribWindow(); // E2：难度劫威（窗口收紧；d=0=10e3 原值）
    var salt = (s.flags.hdCount || 0); // 本次突破的心魔盐（取递增前值）
    s.flags.hdCount = salt + 1;
    var trib = { realm: next.id, wave: 0, total: total, clicks: 0, t0: now, deadline: now + win };
    if (mode === "break") {
      trib.total = Math.max(1, total - (hd.breakWavesCut || 1));
      trib.hd = { mode: "break", failed: false, salt: salt };
    }
    s.flags.trib = trib;
    G.saveNow();
    G.emit("evt:tribulation", { total: trib.total, realm: next.id });
    return { ok: true, trib: s.flags.trib };
  }

  // 天劫点击：wave 不匹配拒绝；窗口过期 = miss（本波点击清零、窗口重置）
  var trib = {
    state: function () { var s = G.save; return s && s.flags ? s.flags.trib : null; },
    resolve: function (wave) {
      var s = G.save;
      if (!s) return { ok: false, hit: false, miss: false, reason: "无存档" };
      var tr = s.flags.trib;
      if (!tr) return { ok: false, hit: false, miss: false, reason: "无天劫进行中" };
      if (wave !== tr.wave) return { ok: false, hit: false, miss: false, reason: "波次不符" };
      var now = G.now();
      if (now > tr.deadline) {
        tr.clicks = 0;
        tr.t0 = now;
        tr.deadline = now + tribWindow();
        return { ok: true, hit: false, miss: true, wave: tr.wave, clicks: 0 };
      }
      tr.clicks++;
      if (tr.clicks < T().consts.tribClicks) {
        return { ok: true, hit: true, miss: false, wave: tr.wave, clicks: tr.clicks };
      }
      // 本波完成
      tr.wave++;
      tr.clicks = 0;
      tr.t0 = now;
      tr.deadline = now + tribWindow();
      if (tr.wave >= tr.total) {
        // v1.11 以煞破魔·反噬：末波完成掷骰（G3 可复算）；命中=扣罚金、天劫回 0 波重试（丹不二次消耗，failed 后恒安全）
        if (tr.hd && tr.hd.mode === "break" && !tr.hd.failed) {
          var hd = (T().consts && T().consts.heartdemon) || {};
          if (G.rngStream(s.seed + 910000 + tr.hd.salt)() < (hd.breakFailRate || 0.3)) {
            var fine = Math.floor((s.money || 0) * (hd.breakFineRate || 0.15));
            if (fine > 0) {
              s.money -= fine;
              G.flow("heartdemon", { money: -fine });
            }
            tr.hd.failed = true;
            tr.wave = 0;
            tr.clicks = 0;
            tr.t0 = now;
            tr.deadline = now + tribWindow();
            G.saveNow();
            G.emit("heartdemon:backlash", { fine: fine, realm: tr.realm });
            return { ok: true, hit: true, miss: false, backlash: true, wave: 0, fine: fine };
          }
        }
        s.player.realm = tr.realm;
        s.player.layer = 1;
        s.player.cult = 0;
        s.flags.trib = null;
        G.saveNow();
        G.emit("realm:up", { realm: s.player.realm, layer: 1, breakthrough: true });
        if (tr.hd) G.emit("heartdemon:cleared", { mode: tr.hd.mode, realm: tr.realm });
        // v1.12 心魔印：break 模式渡劫成功（含反噬后二试渡完）=本世 +1 印（心魔越击道心越坚）；resist/swallow 不得印
        if (tr.hd && tr.hd.mode === "break") {
          s.flags.hdMarks = (s.flags.hdMarks || 0) + 1;
          G.saveNow();
          G.emit("heartdemon:mark", { marks: s.flags.hdMarks, realm: tr.realm });
        }
        return { ok: true, hit: true, miss: false, done: true, realm: s.player.realm };
      }
      return { ok: true, hit: true, miss: false, wave: tr.wave, clicks: 0, waveDone: true };
    }
  };

  // ---------- v1.13 冲脉（玩法B）：opt-in 付灵石（perRealm 7 档）→ 修为 ×mult 持续 durMs + 结束后 cooldownMs ----------
  // flags.sprint {until, cd} 惰性槽（cd=下次可冲时刻=buff 结束+冷却，纯时间戳判定，离线自然过期）；
  //   sim 零漂移：auto 永不冲脉 → flags.sprint 恒缺省 → sprintMult 恒 1（ratePerSec 数值不变）。
  function sprintState() {
    var s = G.save;
    if (!s) return null;
    var c = ((T().consts || {}).sprint) || {};
    var sp = s.flags && s.flags.sprint;
    var now = G.now();
    var idx = -1;
    T().realm.forEach(function (r, k) { if (r.id === s.player.realm) idx = k; });
    var cost = idx >= 0 ? ((c.perRealm || [])[idx] || 0) : 0;
    if (!sp || typeof sp !== "object") return { active: false, leftMs: 0, cdLeftMs: 0, cost: cost };
    return {
      active: sp.until > now,
      leftMs: Math.max(0, sp.until - now),
      cdLeftMs: Math.max(0, (sp.cd || 0) - now),
      cost: cost
    };
  }

  // 速率乘区（ratePerSec 直调；缺省/过期 =1 零漂移）
  function sprintMult() {
    var s = G.save;
    if (!s || !s.flags || !s.flags.sprint) return 1;
    if (s.flags.sprint.until > G.now()) return (((T().consts || {}).sprint) || {}).mult || 1.4;
    return 1;
  }

  function sprintActivate() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var c = ((T().consts || {}).sprint) || {};
    var now = G.now();
    var sp = s.flags && s.flags.sprint;
    if (sp && sp.until > now) return { ok: false, reason: "冲脉进行中" };
    if (sp && (sp.cd || 0) > now) return { ok: false, reason: "冲脉冷却中", cdLeftMs: sp.cd - now };
    var idx = -1;
    T().realm.forEach(function (r, k) { if (r.id === s.player.realm) idx = k; });
    var cost = idx >= 0 ? ((c.perRealm || [])[idx] || 0) : 0;
    if ((s.money || 0) < cost) return { ok: false, reason: "灵石不足（需 " + G.money.fmt(cost) + "）", cost: cost }; // v1.52：四档格式
    s.money -= cost;
    s.flags = s.flags || {};
    var until = now + (c.durMs || 30 * 60e3);
    s.flags.sprint = { until: until, cd: until + (c.cooldownMs || 2 * 3600e3) };
    G.flow("sprint", { money: -cost });
    G.saveNow();
    G.emit("sprint:activated", { until: until, cost: cost });
    return { ok: true, until: until, cost: cost };
  }

  function onSettle(el) {
    var s = G.save;
    if (!s) return {};
    // 离线期间天劫窗口必过期：点击清零、窗口重置（丹已耗，重试本波）
    if (s.flags.trib && G.now() > s.flags.trib.deadline) {
      s.flags.trib.clicks = 0;
      s.flags.trib.t0 = G.now();
      s.flags.trib.deadline = G.now() + tribWindow();
    }
    var r = gain(el);
    return { cult: r ? r.gained : 0 };
  }

  var api = {
    ratePerSec: ratePerSec, gain: gain,
    canBreakthrough: canBreakthrough, breakthrough: breakthrough,
    trib: trib, onSettle: onSettle,
    // v1.43 E2：轮回难度天劫窗口导出（ui/cultivate.js 天劫进度条分母动态化；d=0 时恒 10e3 原值）
    tribWindow: tribWindow,
    // v1.13 冲脉（无 onSettle 语义：纯玩家动作 + 时间戳惰性判定）
    sprintState: sprintState, sprintActivate: sprintActivate, sprintMult: sprintMult
  };
  G.reg("cultivate", api);
  return api;
});
