// 深炼盆 · 五行分身系统（v1.24，第二条挂机线，策划案 P1）
// 筑基 1 层解锁（UI 层门槛 consts.unlock.wuxing，系统层不锁，同 field/flow 惯例）：
//   木火水金土 5 只分身各 0-6 级；lv≥1 每 intervalMs（2h）被动产 lv 份本系下品草料
//   （确定性无随机；分身不炼化→不加暴露值；火/金/土草料灵田不种→分身补独有缺口）。
// 升阶=灵石 costBase×costMult^n + 本系草料 herbPerLv×(n+1)（自产自喂养成环：产料→喂阶→产更快）。
// 结算=懒时间戳（flags.wuxing.t0）：UI tick 调 settle()→cycles=floor((now-t0)/intervalMs)
//   →各系 inv 加 lv×cycles → t0 前移 cycles×intervalMs（离线自然补算、不设上限：
//   草料单价低，满配 3 天离线 ≈ 540 份 ≈ 坊市买价折算 ~3000 下品，经济风险可忽略）。
// sim 零漂移：settle/upgrade 仅 UI 调用（sim 不跑 boot tick）+ 首行 G.__sim 显式门控
//   → flags.wuxing 惰性槽 sim 永不建、auto 不引用 → 基线逐格不变。
// flags.wuxing {lv:{mu,huo,shui,jin,tu}, t0} 惰性槽（SAVE_VERSION 恒 4 零 migrator；
//   首阶才建槽；rebirth 整 flags 重置=新世清零，非跨世系统；saveFingerprint 走 flags 分支已覆盖）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameWuxing = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }
  function cfg() { return ((T() && T().consts) || {}).wuxing || {}; }

  function elements() { return (cfg().elements) || []; }
  function elementOf(el) {
    var out = null;
    elements().forEach(function (e) { if (e.el === el) out = e; });
    return out;
  }
  function maxLv() { return cfg().maxLv || 6; }

  // lv n→n+1 升阶成本（只读；满级/非法系/无档= null）
  function nextCost(el) {
    var s = G.save;
    var c = cfg();
    var e = elementOf(el);
    if (!e) return null;
    var lv = 0;
    if (s && s.flags && s.flags.wuxing && typeof s.flags.wuxing.lv[el] === "number") lv = s.flags.wuxing.lv[el];
    if (lv >= maxLv()) return null;
    return {
      lv: lv,
      money: Math.round((c.costBase || 5000) * Math.pow(c.costMult || 4, lv)),
      item: e.item,
      qty: (c.herbPerLv || 3) * (lv + 1)
    };
  }

  // 面板只读状态（不建槽）：UI 渲染用
  function state() {
    var s = G.save;
    if (!s) return null;
    var c = cfg();
    var now = G.now();
    var f = s.flags && s.flags.wuxing;
    var interval = c.intervalMs || 2 * 3600e3;
    var t0 = (f && typeof f.t0 === "number") ? f.t0 : now;
    var cycleLeft = interval - (((now - t0) % interval + interval) % interval);
    var els = elements().map(function (e) {
      var lv = (f && typeof f.lv[e.el] === "number") ? f.lv[e.el] : 0;
      var it = T().items[e.item];
      var cost = nextCost(e.el);
      return {
        el: e.el, cn: e.cn, name: e.name,
        item: e.item, itemName: it ? it.name : e.item,
        lv: lv, maxLv: maxLv(),
        perCycle: lv,
        cycleLeftMs: lv > 0 ? cycleLeft : 0,
        inv: s.inv[e.item] || 0,
        cost: cost,
        canPay: cost ? ((s.money || 0) >= cost.money && (s.inv[e.item] || 0) >= cost.qty) : false
      };
    });
    return { intervalMs: interval, elements: els, anyLv: els.some(function (x) { return x.lv > 0; }) };
  }

  // 升阶（玩家动作；G.__sim 门控 → sim 零漂移；首阶建惰性槽）
  function upgrade(el) {
    if (G.__sim) return { ok: false, reason: "sim 不升分身" };
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var e = elementOf(el);
    if (!e) return { ok: false, reason: "分身无效" };
    var cost = nextCost(el);
    if (!cost) return { ok: false, reason: "分身已圆满" };
    if ((s.money || 0) < cost.money) return { ok: false, reason: "灵石不足（需 " + G.money.fmt(cost.money) + "）" }; // v1.52：四档格式
    if ((s.inv[e.item] || 0) < cost.qty) return { ok: false, reason: "本系草料不足（需 " + (T().items[e.item] ? T().items[e.item].name : e.item) + " ×" + cost.qty + "）" };
    s.money -= cost.money;
    G.flow("wuxing.up", { money: -cost.money });
    s.inv[e.item] -= cost.qty;
    if (s.inv[e.item] <= 0) delete s.inv[e.item];
    G.flowItem("wuxing.up", e.item, -cost.qty);
    if (!s.flags) s.flags = {};
    if (!s.flags.wuxing || typeof s.flags.wuxing !== "object") s.flags.wuxing = { lv: {}, t0: G.now() };
    var f = s.flags.wuxing;
    if (typeof f.t0 !== "number") f.t0 = G.now();
    elements().forEach(function (x) { if (typeof f.lv[x.el] !== "number") f.lv[x.el] = 0; });
    f.lv[el] += 1;
    G.saveNow();
    G.emit("wuxing:up", { el: el, lv: f.lv[el] });
    return { ok: true, lv: f.lv[el] };
  }

  // 周期结算（UI tick 惰性调用；首行 G.__sim 门控 → sim 零漂移；无槽=未成化早退不建槽）
  // 幂等安全：cycles 整除推进 t0，重复调用 cycles=0 早退
  function settle(now) {
    if (G.__sim) return null;
    if (now == null) now = G.now();
    var s = G.save;
    if (!s || !s.flags || !s.flags.wuxing) return null;
    var c = cfg();
    var f = s.flags.wuxing;
    var interval = c.intervalMs || 2 * 3600e3;
    var cycles = Math.floor((now - (typeof f.t0 === "number" ? f.t0 : now)) / interval);
    if (cycles <= 0) return null;
    f.t0 += cycles * interval;
    var out = {};
    elements().forEach(function (e) {
      var lv = f.lv[e.el] || 0;
      if (lv <= 0) return;
      var n = lv * cycles;
      s.inv[e.item] = (s.inv[e.item] || 0) + n;
      G.flowItem("wuxing." + e.el, e.item, n);
      out[e.el] = n;
    });
    var any = false;
    for (var k in out) { any = true; break; }
    if (any) {
      G.saveNow();
      G.emit("wuxing:settled", out);
    }
    return out;
  }

  var api = {
    state: state,
    nextCost: nextCost,
    upgrade: upgrade,
    settle: settle
  };
  G.reg("wuxing", api);
  return api;
});
