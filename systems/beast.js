// 灵兽 · beast 系统（v1.13 玩法A，契约 §4.2）
// 获取：破关确定掉落（tables.beast.list 各头目首破各给 1，combat.reward 调 onStageClear）；
//   G.__sim 门控：sim 玩家（auto 战斗）永不获取 → 三个 aura 乘区恒 1（结构零漂移）。
// 加成：O4 数值修正（optimization-analysis-v1.md P1-5，2026-12-02）——已获灵兽全部同时生效
//   （旧版仅 flags.beast.active 单只生效，三只属性不同 cult/basin/dmg 互不重叠→全生效无同类叠加歧义）；
//   每 aura = 1 + Σ(base + step×(lv-1))（对同 kind 的已获灵兽求和，当前每 kind 仅 1 只，lv1=5% … lv10=23%）；
//   三个钩子单点叠加（各系统顶部 require 直调，仿 Grotto.mult / formMult 模式，无 onSettle）：
//   cult=修为速率 / basin=深炼速度（除区）/ dmg=战斗总伤（fight 内，不进 powerOf 口径）。
// 喂养：feed 到 n 级 = 残丹 wastePerLv×n + 灵石 moneyPerLv×n（残丹=深炼闭环第三消耗口）。
// flags.beast {got:{id:bool}, active:id|null, lv:{id:n}} 惰性槽（SAVE_VERSION 恒 4 零 migrator；
//   rebirth 整 flags 重置=新世无痕；mult() 直读不建槽，sim 每 tick 走 ratePerSec 不落写）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameBeast = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function cfg() { return ((T() && T().consts) || {}).beast || {}; }

  // flags.beast 惰性槽（UI/动作路径调用；mult() 不走此处，避免 sim 每 tick 建槽）
  function state() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.flags.beast || typeof s.flags.beast !== "object") s.flags.beast = { got: {}, active: null, lv: {} };
    var b = s.flags.beast;
    if (!b.got || typeof b.got !== "object") b.got = {};
    if (!b.lv || typeof b.lv !== "object") b.lv = {};
    return b;
  }

  // aura 乘区（kind=cult/basin/dmg；各系统直调，无灵兽=1 零漂移；只读不建槽）
  // O4 数值修正：遍历全部已获灵兽，同 kind 加成累加（active 字段仅保留作 UI 展示/存档兼容，不再参与生效判定）
  function mult(kind) {
    var s = G.save;
    var b = s && s.flags ? s.flags.beast : null;
    if (!b || !b.got) return 1;
    var c = cfg();
    var add = 0;
    (c.list || []).forEach(function (def) {
      if (def.kind !== kind || !b.got[def.id]) return;
      var lv = Math.min((b.lv && b.lv[def.id]) || 1, c.maxLv || 10);
      add += (c.base || 0) + (c.step || 0) * (lv - 1);
    });
    return 1 + add;
  }

  function cultMult() { return mult("cult"); }
  function basinMult() { return mult("basin"); }
  function dmgMult() { return mult("dmg"); }

  // ---------- E3 灵兽参战化（v1.44）：两路独立效果（不在 mult() aura 体系，各系统单点读取） ----------
  // 灵鹤参战追伤：combat.fight 第 1 回合追加 round(pct×P×(1+perLv×craneLv))（P=powerOf 由调用方入参，
  //   避免循环依赖）；对所有战斗生效（关卡/巡猎/道祖）。未收服灵鹤=0（sim 永无 flags.beast → 零漂移）。
  function chaseDmg(P) {
    var s = G.save;
    var b = s && s.flags ? s.flags.beast : null;
    if (!b || !b.got || !b.got.crane) return 0;
    var c = cfg();
    var ch = c.chase || {};
    var lv = Math.min((b.lv && b.lv.crane) || 1, c.maxLv || 10);
    return Math.round(((ch.pct != null) ? ch.pct : 0.05) * (P || 0)
      * (1 + ((ch.perLv != null) ? ch.perLv : 0.02) * lv));
  }

  // 梦貘斗法联动：dufa.hpMaxOf 心火上限 +dufaHpPerLv×lv（kind="dufahp" 独立效果，不入 aura 累加）；
  //   pvp 起手 _pvpStartLocal 固定 120 不走 hpMaxOf=公平不加。未收服=0（零漂移）。
  function dufaHpBonus() {
    var s = G.save;
    var b = s && s.flags ? s.flags.beast : null;
    if (!b || !b.got || !b.got.mengmo) return 0;
    var c = cfg();
    var lv = Math.min((b.lv && b.lv.mengmo) || 1, c.maxLv || 10);
    return ((c.dufaHpPerLv != null) ? c.dufaHpPerLv : 3) * lv;
  }

  // 喂到目标级的成本（n 级 = wastePerLv×n 残丹 + moneyPerLv×n 灵石）
  function feedCost(id, targetLv) {
    var c = (cfg().feed || {});
    void id; // 成本与物种无关（当前 3 只同价；表留 id 参数供将来分物种调价）
    return { waste_juqi: (c.wastePerLv || 0) * targetLv, money: (c.moneyPerLv || 0) * targetLv };
  }

  // 切换同行灵兽（只可切已获取的）
  function setActive(id) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var b = state();
    if (!b.got[id]) return { ok: false, reason: "尚未收服此灵兽" };
    b.active = id;
    G.saveNow();
    G.emit("beast:active", { id: id });
    return { ok: true, id: id };
  }

  // 喂养升级（当前 +1 级；上限 maxLv）
  function feed(id) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var b = state();
    if (!b.got[id]) return { ok: false, reason: "尚未收服此灵兽" };
    var c = cfg();
    var lv = b.lv[id] || 1;
    if (lv >= (c.maxLv || 10)) return { ok: false, reason: "灵兽已满级" };
    var target = lv + 1;
    var cost = feedCost(id, target);
    if ((s.money || 0) < cost.money) return { ok: false, reason: "灵石不足（需 " + G.money.fmt(cost.money) + "）", cost: cost }; // v1.52：四档格式
    if ((s.inv.waste_juqi || 0) < cost.waste_juqi) return { ok: false, reason: "残丹不足（需 " + cost.waste_juqi + "）", cost: cost };
    s.money -= cost.money;
    s.inv.waste_juqi -= cost.waste_juqi;
    if (s.inv.waste_juqi <= 0) delete s.inv.waste_juqi;
    b.lv[id] = target;
    G.flow("beast.feed", { money: -cost.money, waste_juqi: -cost.waste_juqi });
    G.saveNow();
    G.emit("beast:fed", { id: id, lv: target });
    return { ok: true, id: id, lv: target, cost: cost };
  }

  // 破关确定掉落（combat.reward 调，st=刚破之关）：命中头目且未获取 → got+lv1，首只自动同行
  function onStageClear(st) {
    if (G.__sim || !st) return null; // sim 显式门控（结构零漂移）
    var s = G.save;
    if (!s) return null;
    var b = state();
    var got = null;
    (cfg().list || []).forEach(function (def) {
      if (st.ch === def.boss.ch && st.n === def.boss.n && !b.got[def.id]) {
        b.got[def.id] = true;
        b.lv[def.id] = 1;
        if (!b.active) b.active = def.id;
        got = def;
      }
    });
    if (got) {
      G.saveNow();
      G.emit("beast:got", { id: got.id, name: got.name, active: b.active === got.id });
    }
    return got;
  }

  // E3 梦貘蛋掉落：仙魔塔第 boss.tower 层（10）Boss 首杀掉蛋——got 判定防重发（dufa.towerAdvance
  //   Boss 分支调用）；直授模式与 onStageClear 一致（灵兽无蛋物品机制，蛋=toast 语义，beast:got→UI toast）；
  //   G.__sim 门控与转世语义同 onStageClear（flags 整清=新世可再得）。
  function onTowerBoss(floor) {
    if (G.__sim) return null;
    var s = G.save;
    if (!s) return null;
    var got = null;
    (cfg().list || []).forEach(function (def) {
      if (def.kind === "dufahp" && def.boss && def.boss.tower === floor) got = def;
    });
    if (!got) return null;
    var b = state();
    if (b.got[got.id]) return null; // 首杀判定：已收服不再掉
    b.got[got.id] = true;
    b.lv[got.id] = 1;
    if (!b.active) b.active = got.id;
    G.saveNow();
    G.emit("beast:got", { id: got.id, name: got.name, active: b.active === got.id });
    return got;
  }

  // UI 列表（面板渲染只读；bonusPct=当前等级加成百分比）
  function list() {
    var s = G.save;
    var b = s ? state() : null;
    var c = cfg();
    var maxLv = c.maxLv || 10;
    return (c.list || []).map(function (def) {
      var lv = b && b.got[def.id] ? (b.lv[def.id] || 1) : 0;
      // E3：dufahp（梦貘）加成为平加（dufaHpPerLv×lv 非百分比），flat 标记供 UI 区分文案
      var flat = def.kind === "dufahp";
      var bonus = lv > 0 ? (flat ? (c.dufaHpPerLv || 3) * lv : (c.base + c.step * (lv - 1))) : 0;
      return {
        id: def.id, name: def.name, kind: def.kind, desc: def.desc,
        boss: def.boss,
        got: !!(b && b.got[def.id]),
        lv: lv,
        maxLv: maxLv,
        active: !!(b && b.active === def.id),
        bonusPct: Math.round(bonus * (flat ? 1 : 100)),
        flat: flat,
        nextCost: lv > 0 && lv < maxLv ? feedCost(def.id, lv + 1) : null
      };
    });
  }

  var api = {
    state: state, list: list,
    cultMult: cultMult, basinMult: basinMult, dmgMult: dmgMult,
    setActive: setActive, feed: feed, feedCost: feedCost,
    onStageClear: onStageClear,
    // v1.44 E3：灵兽参战化（追伤不入 powerOf；梦貘心火独立读取；塔 Boss 掉蛋 G.__sim 门控）
    chaseDmg: chaseDmg, dufaHpBonus: dufaHpBonus, onTowerBoss: onTowerBoss
  };
  G.reg("beast", api);
  return api;
});
