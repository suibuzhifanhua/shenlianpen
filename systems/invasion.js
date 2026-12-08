// 心魔夜访 · invasion 系统（v1.12 玩法B，契约 §4.2）
// 触发：core.offlineSettle 离线 el≥minOfflineMs（6h）门控后调 maybeTrigger(moneyDelta)；
//   chance 15%，盐 920000+count 固定序 2 掷（掷1=命中 / 掷2=击退胜负，G3 可复算，口径同洞天 grotto）。
//   命中=离线灵石净收入（core 实测 moneyDelta）被心魔「叼走」成 held（不入钱袋，待 resolve 二选一裁定）。
// 裁定：calm 镇魔=付 floor(calmCostRate×当前灵石) 全额追回 / fight 击退=winRate 50%（全额+winBonusRate 加成 / 失败全丢）。
//   决策翻转点：镇魔 EV=H−5%M vs 击退 EV=0.55H → 总财富 M≈9×离线收入 H 处翻转（穷修士赌，大富买确定）。
// sim 零漂移：sim.js 显式 G.__sim=true → maybeTrigger 直接 0（sim 12h 段 ≥6h，必须显式门控而非靠段长）。
// flags.invasion {count,lastT,active:{money,win,salt}|null} 惰性槽（SAVE_VERSION 保持 4 零 migrator；rebirth 整 flags 重置=新世无痕）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameInvasion = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function cfg() { return ((T() && T().consts) || {}).invasion || {}; }

  function minOfflineMs() { return (cfg().minOfflineMs || 0) | 0; }

  function stateRaw() {
    var s = G.save;
    if (!s || !s.flags) return null;
    return s.flags.invasion || null;
  }

  // 只读状态（UI 1Hz tick 调用；win 不外泄——决策前不可窥探）
  function state() {
    var s = G.save;
    var st = stateRaw();
    var act = (st && st.active) || null;
    var c = cfg();
    return {
      active: !!act,
      money: act ? act.money : 0,
      calmCost: act ? Math.floor((s.money || 0) * (c.calmCostRate || 0.05)) : 0,
      lastT: st ? (st.lastT || 0) : 0,
      nextReadyMs: st ? Math.max(0, (c.cooldownMs || 0) - (G.now() - (st.lastT || 0))) : 0
    };
  }

  // 离线回归结算调用（core 已按 el≥minOfflineMs 门控）：返回 held 额（0=未触发/不触发）
  function maybeTrigger(moneyDelta) {
    var s = G.save;
    if (G.__sim) return 0; // sim 显式门控（结构零漂移）
    if (!s) return 0;
    if (!moneyDelta || moneyDelta <= 0) return 0; // 心魔找不到灵石，悻悻而去
    var c = cfg();
    var st = stateRaw() || { count: 0, lastT: 0 };
    if (st.active) return 0; // 已有未裁定夜访，不叠加
    if (G.now() - (st.lastT || 0) < (c.cooldownMs || 0)) return 0;
    var salt = st.count || 0;
    var rs = G.rngStream(s.seed + (c.salt || 920000) + salt);
    var hit = rs();
    var win = rs(); // 固定序 2 掷（grotto 惯例）：掷1 命中 / 掷2 击退胜负
    if (hit >= (c.chance || 0.15)) return 0;
    s.flags = s.flags || {};
    s.flags.invasion = { count: salt + 1, lastT: G.now(), active: { money: moneyDelta, win: win, salt: salt } };
    G.saveNow();
    // 延迟到宏任务再 emit：core.offlineSettle 在本函数返回后会同步执行 S.money -= invHeld，
    //   同步 emit 会让 UI 读到扣前的瞬时灵石（镇魔成本按未扣数显示，偏高）。
    //   setTimeout(0) 保证在离线结算整体（含扣 held）完成后触发，UI 读到的是决策时点真实灵石。
    //   node（smoke）下该回调无 UI 订阅=空操作，不影响同步断言；sim 走 G.__sim 早退不触达此处。
    setTimeout(function () { G.emit("invasion:active", { money: moneyDelta }); }, 0);
    return moneyDelta;
  }

  // 二选一裁定："calm"（镇魔）/ "fight"（击退）
  function resolve(mode) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var st = stateRaw();
    var act = st && st.active;
    if (!act) return { ok: false, reason: "无夜访进行中" };
    var c = cfg();
    var winRate = (c.winRate || 0.5);
    var winResult = act.win < winRate; // 击退胜负（同 hit 口径：roll<rate=成；calm 模式不使用但保持确定）
    var gained = 0, cost = 0;
    if (mode === "calm") {
      cost = Math.floor((s.money || 0) * (c.calmCostRate || 0.05));
      gained = act.money; // held 全额入袋，扣镇魔费
      s.money += gained - cost;
      G.flow("invasion", { money: gained - cost });
    } else if (mode === "fight") {
      if (winResult) {
        gained = Math.round(act.money * (1 + (c.winBonusRate || 0.1))); // 击退成功：全额+加成
        s.money += gained;
        G.flow("invasion", { money: gained });
      }
      // 击退失败：held 未入账，心魔卷走遁去（无操作=全丢）
    } else {
      return { ok: false, reason: "未知裁定" };
    }
    st.active = null;
    G.saveNow();
    G.emit("invasion:resolved", { mode: mode, win: winResult, gained: gained, cost: cost });
    return { ok: true, mode: mode, win: winResult, gained: gained, cost: cost };
  }

  var api = { state: state, minOfflineMs: minOfflineMs, maybeTrigger: maybeTrigger, resolve: resolve };
  G.reg("invasion", api);
  // v1.53 H1-N3：core 不再反向 require 本模块（消隐性环）；改在模块加载时向 core 注册离线结算钩子。
  // 钩子语义与原 core 调用点逐字等价：el≥minOfflineMs 才触发，返回 held 额（maybeTrigger 内含 G.__sim 门控 → sim 零漂移）。
  G.registerOfflineHook(function (el, netIncome) {
    if (el < minOfflineMs()) return 0;
    return maybeTrigger(netIncome) || 0;
  });
  return api;
});
