// 签缘 · fortune 系统（v1.14 玩法B，契约 §4.2）
// 纯玩家动作：每 cooldownMs（4h）抽一签（时间戳判定，离线自然冷却）；
//   单掷 rngStream(seed+salt+drawNo) → 累积 ch 选签（G3 可复算）：
//   小运 35%=灵石直接入账（perRealm 7 档）/ 中运 30%=修为 ×1.3 2h /
//   大运 25%=盆速 ×1.4 2h / 厄运 10%=损耗灵石 floor(5%×当前)。
// sim 零漂移：G.__sim 显式门控（auto 永不抽签）→ flags.fortune 恒缺省 → cult/basin mult 恒 1。
// flags.fortune {count,lastDraw,buff:{kind,mult,until},last} 惰性槽
//   （SAVE_VERSION 恒 4 零 migrator；rebirth 整 flags 重置=新世无痕）。
// 无 onSettle：冷却/buff 均为纯时间戳判定，离线自然过期，无补算语义。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameFortune = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function cfg() { return ((T() && T().consts) || {}).fortune || {}; }

  // flags.fortune 惰性槽（UI/动作路径调用；buffMult() 不走此处，避免 sim 每 tick 建槽）
  function slot() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.fortune || typeof s.flags.fortune !== "object") s.flags.fortune = { count: 0, lastDraw: 0 };
    var f = s.flags.fortune;
    if (typeof f.count !== "number") f.count = 0;
    if (typeof f.lastDraw !== "number") f.lastDraw = 0;
    return f;
  }

  // buff 乘区（kind=cult/basin；cultivate.ratePerSec / basin.cycleMs 直调；无进行中 buff=1 零漂移）
  // 只读不建槽：sim 每 tick 走 ratePerSec 不落写
  function buffMult(kind) {
    var s = G.save;
    var f = s && s.flags ? s.flags.fortune : null;
    var b = f && f.buff;
    if (!b || b.kind !== kind || b.until <= G.now()) return 1;
    return b.mult || 1;
  }

  function cultMult() { return buffMult("cult"); }
  function basinMult() { return buffMult("basin"); }

  // 累积 ch 选签（roll<acc 顺序命中；表内 ch 合计=1.00）
  function pickLot(roll) {
    var acc = 0;
    var list = cfg().list || [];
    for (var i = 0; i < list.length; i++) {
      acc += list[i].ch || 0;
      if (roll < acc) return list[i];
    }
    return list[list.length - 1] || null;
  }

  // 面板状态（UI 渲染只读，不建槽）：drawable=冷却完可抽 / cdLeftMs / count / buff 进行中 / last 上一签
  function state() {
    var s = G.save;
    if (!s) return null;
    var c = cfg();
    var f = s.flags ? s.flags.fortune : null;
    var now = G.now();
    var count = (f && typeof f.count === "number") ? f.count : 0;
    var lastDraw = (f && typeof f.lastDraw === "number") ? f.lastDraw : 0;
    var cdLeftMs = Math.max(0, (lastDraw || 0) + (c.cooldownMs || 0) - now);
    var b = f && f.buff;
    var buff = null;
    if (b && b.until > now) buff = { active: true, kind: b.kind, mult: b.mult || 1, leftMs: b.until - now };
    return {
      drawable: cdLeftMs <= 0,
      cdLeftMs: cdLeftMs,
      count: count,
      buff: buff,
      last: f && f.last ? f.last : null
    };
  }

  // 抽签（玩家动作；G.__sim 门控 → sim 零漂移；冷却内拒绝）
  // 返回 res（成功，含 ok:true + 签面效果字段）或 {ok:false, reason}
  function draw() {
    if (G.__sim) return { ok: false, reason: "sim 不抽签" };
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var c = cfg();
    var f = slot();
    var now = G.now();
    if ((f.lastDraw || 0) + (c.cooldownMs || 0) > now) {
      return { ok: false, reason: "签缘冷却中", cdLeftMs: f.lastDraw + (c.cooldownMs || 0) - now };
    }
    var drawNo = (f.count || 0) + 1;
    f.count = drawNo;
    f.lastDraw = now;
    // 单掷（G3 可复算；rngStream 内部再叠 S.seed，传 seed+salt+no 为全库惯例，同洞天/心魔反噬/灵象）
    var roll = G.rngStream(s.seed + (c.salt || 930000) + drawNo)();
    var lot = pickLot(roll);
    if (!lot) return { ok: false, reason: "签表未注册" };
    var res = { ok: true, id: lot.id, name: lot.name, kind: lot.kind, desc: lot.desc, no: drawNo, t: now };
    var idx = -1;
    T().realm.forEach(function (r, k) { if (r.id === s.player.realm) idx = k; });
    if (lot.kind === "money") {
      var gain = (c.moneyPer || [])[Math.max(0, idx)] || 0;
      s.money += gain;
      res.gain = gain;
      G.flow("fortune", { money: gain });
      G.emit("money:change", null);
    } else if (lot.kind === "cult" || lot.kind === "basin") {
      f.buff = { kind: lot.kind, mult: lot.mult || 1, until: now + (c.buffMs || 0) };
      res.mult = lot.mult || 1;
      res.until = f.buff.until;
    } else if (lot.kind === "lose") {
      var loss = Math.floor((s.money || 0) * (lot.rate || 0));
      s.money -= loss;
      res.loss = loss;
      if (loss > 0) {
        G.flow("fortune.lose", { money: -loss });
        G.emit("money:change", null);
      }
    }
    f.last = res;
    G.saveNow();
    G.emit("fortune:drawn", res);
    return res;
  }

  var api = {
    slot: slot, state: state,
    buffMult: buffMult, cultMult: cultMult, basinMult: basinMult,
    draw: draw
  };
  G.reg("fortune", api);
  return api;
});
