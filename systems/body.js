// 炼体 · body 系统（v1.14 玩法A，契约 §4.2）
// 纯玩家动作：付灵石+残丹炼金身等级（1-12，满级=炼体圆满），永久双区小加成：
//   dmg=每级 +2.5% 战斗总伤（combat.fight 内钩，仿 beast.dmg / formMult，不进 powerOf 口径）；
//   taken=每级 −3% 受击（下限 takenFloor=0.40；满级 12 级 = 受击 0.64×）。
// sim 零漂移：auto 永不炼体 → flags.body 恒缺省 → dmgMult/takenMult 恒 1（fight 数值不变）。
// flags.body {lv} 惰性槽（SAVE_VERSION 恒 4 零 migrator；rebirth 整 flags 重置=新世无痕）。
// 无 onSettle：纯时间戳外动作，无离线补算语义（加成是常值，不需推进）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameBody = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function cfg() { return ((T() && T().consts) || {}).body || {}; }

  // flags.body 惰性槽（UI/动作路径调用；mult() 不走此处，避免 sim 每 tick 建槽）
  function state() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.body || typeof s.flags.body !== "object") s.flags.body = { lv: 0 };
    var b = s.flags.body;
    if (typeof b.lv !== "number") b.lv = 0;
    return b;
  }

  // 炼体等级（只读不建槽；mult() 走此处，sim 每 tick 读不落写）
  function lv() {
    var s = G.save;
    var b = s && s.flags ? s.flags.body : null;
    return (b && typeof b.lv === "number") ? b.lv : 0;
  }

  // 当前形态下标（只读不建槽；缺省 0=金身 → sim 恒 0，零漂移）
  function formIdx() {
    var s = G.save;
    var b = s && s.flags ? s.flags.body : null;
    return (b && typeof b.form === "number") ? b.form : 0;
  }

  // 形态加成（只读不建槽；form 0 金身 = 无加成 → 与 v1.14 逐字节同）
  function formBonus() {
    var forms = (cfg().forms || []);
    return forms[formIdx()] || { dmgAdd: 0, takenAdd: 0 };
  }

  // dmg 乘区（combat.fight 直调；未炼体/金身 =1 零漂移）
  function dmgMult() {
    return 1 + (cfg().dmgPerLv || 0) * lv() + (formBonus().dmgAdd || 0);
  }

  // taken 乘区（combat.fight 直调；lv+形态叠加，不破 takenFloor）
  function takenMult() {
    var c = cfg();
    return Math.max(c.takenFloor || 0.4, 1 - (c.takenPerLv || 0) * lv() - (formBonus().takenAdd || 0));
  }

  // 到目标级成本（n 级 = 灵石 moneyPerLv×n + 残丹 wastePerLv×n；下一级成本=bodyCost(lv+1)）
  function bodyCost(targetLv) {
    var c = cfg().cost || {};
    return { money: (c.moneyPerLv || 0) * targetLv, waste_juqi: (c.wastePerLv || 0) * targetLv };
  }

  // 炼体 +1 级（玩家动作；满级/灵石不足/残丹不足拒绝）
  function bodyUp() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var c = cfg();
    var b = state();
    if (b.lv >= (c.maxLv || 12)) return { ok: false, reason: "炼体圆满（已满级）" };
    var cost = bodyCost(b.lv + 1);
    if ((s.money || 0) < cost.money) return { ok: false, reason: "灵石不足（需 " + G.money.fmt(cost.money) + "）", cost: cost }; // v1.52：四档格式
    if ((s.inv.waste_juqi || 0) < cost.waste_juqi) return { ok: false, reason: "残丹不足（需 " + cost.waste_juqi + "）", cost: cost };
    s.money -= cost.money;
    s.inv.waste_juqi -= cost.waste_juqi;
    if (s.inv.waste_juqi <= 0) delete s.inv.waste_juqi;
    b.lv++;
    G.flow("body.up", { money: -cost.money, waste_juqi: -cost.waste_juqi });
    G.saveNow();
    G.emit("body:up", { lv: b.lv, dmgMult: dmgMult(), takenMult: takenMult() });
    return { ok: true, lv: b.lv, cost: cost };
  }

  // 超脱下一形态（玩家动作；须 lv 满 + 下一形成本；纯玩家动作 auto 不超脱 → sim 零漂移）
  // 返回 {ok,form?,name?,cost?} 或 {ok:false,reason}
  function transcend() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var c = cfg();
    var b = state();
    var forms = c.forms || [];
    var idx = formIdx();
    if (b.lv < (c.maxLv || 12)) return { ok: false, reason: "炼体未圆满（需满级 " + (c.maxLv || 12) + "）" };
    if (idx >= forms.length - 1) return { ok: false, reason: "已超脱至极（仙身圆满）" };
    var next = forms[idx + 1];
    var cost = next.cost || {};
    if ((s.money || 0) < (cost.money || 0)) return { ok: false, reason: "灵石不足（需 " + G.money.fmt(cost.money || 0) + "）", cost: cost }; // v1.52：四档格式
    var itemKeys = Object.keys(cost).filter(function (k) { return k !== "money"; });
    for (var i = 0; i < itemKeys.length; i++) {
      var k = itemKeys[i];
      if ((s.inv[k] || 0) < cost[k]) {
        var it = T().items && T().items[k];
        return { ok: false, reason: (it ? it.name : k) + " 不足（需 " + cost[k] + "）", cost: cost };
      }
    }
    s.money -= (cost.money || 0);
    var ch = {};
    ch.money = -(cost.money || 0);
    itemKeys.forEach(function (kk) {
      s.inv[kk] -= cost[kk];
      if (s.inv[kk] <= 0) delete s.inv[kk];
      ch[kk] = -cost[kk];
    });
    b.form = idx + 1;
    G.flow("body.transcend", ch);
    G.saveNow();
    G.emit("body:transcended", { form: b.form, name: next.name, dmgMult: dmgMult(), takenMult: takenMult() });
    return { ok: true, form: b.form, name: next.name, cost: cost };
  }

  // UI 面板信息（只读）：dmgPct/takenPct=含形态的累计百分比；nextCost=下一级成本（满级 null）；
  //   form/formName=当前形态；formUnlocked=lv 满可超脱；nextForm=下一形（名+成本+描述，顶配 null）
  function info() {
    var c = cfg();
    var b = G.save ? state() : { lv: 0 };
    var maxLv = c.maxLv || 12;
    var forms = c.forms || [];
    var idx = formIdx();
    var cur = forms[idx] || forms[0] || { name: "金身" };
    var next = (idx < forms.length - 1) ? forms[idx + 1] : null;
    return {
      lv: b.lv,
      maxLv: maxLv,
      dmgPct: +((dmgMult() - 1) * 100).toFixed(1),
      takenPct: +((1 - takenMult()) * 100).toFixed(1),
      nextCost: b.lv < maxLv ? bodyCost(b.lv + 1) : null,
      form: idx,
      formName: cur.name,
      formUnlocked: b.lv >= maxLv,
      nextForm: next ? { name: next.name, cost: next.cost, desc: next.desc } : null
    };
  }

  var api = {
    state: state, lv: lv,
    formIdx: formIdx, formBonus: formBonus,
    dmgMult: dmgMult, takenMult: takenMult,
    bodyUp: bodyUp, bodyCost: bodyCost, transcend: transcend, info: info
  };
  G.reg("body", api);
  return api;
});
