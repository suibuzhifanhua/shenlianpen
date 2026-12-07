// 深炼盆 · basin 系统（契约 §4.2）
// 金手指核心：确定性结算（无随机）——非极品炼化=品阶+1，极品=就地 ×2（封顶 4×首放）。
// 一次性槽位：结算后槽位清空，玩家手动再放（核心交互点，保留决策感）。
// G1：结算走时间戳差值，离线/前台共用同一 settleDue；UI 只订阅 basin:settled。
// 双模式导出（G2）：浏览器 window.XGameBasin / node module.exports（smoke 复用）。
// 暴露值（v1.7，策划案 §3.4 P1）：结算按输入品阶累加（f0/l1/m3/h6/p10）、衰减 2/h，
//   满 100 触发盘查（pending → auto 默认罚金 / 手动选罚金或藏盆 2h；藏盆=槽位 t0 后推停摆）。
// 秘密经营张力（v1.23，策划案 §1 双钩子）：
//   wash()=主动洗白（花灵石降暴露，手动模式 G.__sim 门控）；destroyGoods()=盘查第三选销毁最高卖价货。
//   零漂移：auto/sim 盘查处置恒走 "fine"（auto.js 口径不变）→ sim 基线逐格不动。
// 深炼相性（v1.7）：同槽叠放每 2 件产出 +1（≥4 封顶 +2），先加相性再乘灵根系数。
// 转世盆速（v1.7 批次F）：cycleMs ÷ Reborn.basinSpeedMult()（时间缩短=速度加快，n=0 时 =1）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameBasin = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var Reborn = (typeof window !== "undefined") ? window.XGameReborn : require("./reborn.js");
  var Grotto = (typeof window !== "undefined") ? window.XGameGrotto : require("./grotto.js"); // v1.8 洞天（grotto.js 先加载）
  var Beast = (typeof window !== "undefined") ? window.XGameBeast : require("./beast.js"); // v1.13 灵兽（beast.js 先加载）
  var Fortune = (typeof window !== "undefined") ? window.XGameFortune : require("./fortune.js"); // v1.14 签缘（fortune.js 先加载）
  var Retreat = (typeof window !== "undefined") ? window.XGameRetreat : require("./retreat.js"); // v1.17 闭关冲刺（retreat.js 先加载）
  var Heritage = (typeof window !== "undefined") ? window.XGameHeritage : require("./heritage.js"); // v1.17 道场（heritage.js 先加载）
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var TIERS = ["f", "l", "m", "h", "p"];

  // {tier}_{kind}（waste_ = f 档前缀）→ 下一品阶键；p 档或产出未注册返回 null（=不可炼）
  function nextTierKey(key) {
    var it = T().items[key];
    if (!it || it.tier === "p") return null;
    var i = TIERS.indexOf(it.tier);
    var next = TIERS[i + 1];
    var rest = (key.indexOf("waste_") === 0) ? key.slice("waste_".length) : key.slice(it.tier.length + 1);
    var nk = next + "_" + rest;
    return T().items[nk] ? nk : null;
  }

  // slots 数组对齐当前 lv 槽位数（升级补 null，旧槽内容保留）
  function ensureSlots() {
    var s = G.save;
    if (!s) return;
    var cfg = T().basin.lv[s.basin.lv - 1];
    while (s.basin.slots.length < cfg.slots) s.basin.slots.push(null);
  }

  // 当前盆级下的炼化耗时（按输入品阶 × 速度系数 ÷ 转世盆速倍率）
  function cycleMs(itemKey) {
    var it = T().items[itemKey];
    if (!it) return 0;
    var lv = (G.save && G.save.basin.lv) || 1;
    var dur = T().basin.cycleMs[it.tier] * T().basin.lv[lv - 1].speed;
    // 洞天灵脉（v1.8）÷1.2 叠在转世盆速之上：无洞天时 Grotto.mult=1（零漂移）
    // 灵兽·灵龟（v1.13）÷(1+aura) 再叠：无同行灵兽 =1（零漂移）
    // 签缘·大运（v1.14）÷1.4 再叠：无进行中 buff =1（零漂移）
    // 闭关冲刺（v1.17）÷10 再叠：未闭关 =1（零漂移）；道场·深炼金纹（v1.17）÷(1+0.08×lv)：无道场 =1
    return Math.round(dur / (Reborn.basinSpeedMult() * Grotto.mult("basin") * Beast.basinMult() * Fortune.basinMult() * Retreat.basinMult() * Heritage.basinMult()));
  }

  // 品阶≤当前解锁档 且 产出有注册处（f 货无 l 产出者如灵米/灵草不可炼）
  // 突破丹（realm.enterPill）为任务物品禁入盆：入盆即被炼化吞掉，
  // 极品档（p_feisheng 不可购）会永久软锁突破 → 手动/自动/UI 三处统一拦截
  function canPlace(itemKey) {
    var s = G.save;
    if (!s) return false;
    var it = T().items[itemKey];
    if (!it) return false;
    var i;
    for (i = 0; i < T().realm.length; i++) {
      if (T().realm[i].enterPill && T().realm[i].enterPill.item === itemKey) return false;
    }
    var cfg = T().basin.lv[s.basin.lv - 1];
    if (TIERS.indexOf(it.tier) > TIERS.indexOf(cfg.tier)) return false;
    if (it.tier !== "p" && !nextTierKey(itemKey)) return false;
    return true;
  }

  // 放料：五项校验 → 扣库存 → 写槽 {item,qty,base,t0,dur}
  function place(slotIdx, itemKey, qty) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    ensureSlots();
    var cfg = T().basin.lv[s.basin.lv - 1];
    if (typeof slotIdx !== "number" || slotIdx < 0 || slotIdx >= cfg.slots) return { ok: false, reason: "没有空槽" };
    if (s.basin.slots[slotIdx]) return { ok: false, reason: "该槽正在炼化" };
    qty = Math.floor(qty) || 0;
    if (qty < 1) return { ok: false, reason: "数量需为正整数" };
    if (!canPlace(itemKey)) return { ok: false, reason: "不可炼（品阶未解锁或无产出）" };
    if ((s.inv[itemKey] || 0) < qty) return { ok: false, reason: "物品不足" };
    s.inv[itemKey] -= qty;
    if (s.inv[itemKey] <= 0) delete s.inv[itemKey];
    G.flowItem("basin.place", itemKey, -qty);
    var dur = cycleMs(itemKey);
    s.basin.slots[slotIdx] = { item: itemKey, qty: qty, base: qty, t0: G.now(), dur: dur };
    G.saveNow();
    return { ok: true, dur: dur };
  }

  // 单槽结算结果（preview 与 settle 共用，保证显示=实得）
  // 五行灵根（root=5）：产出 +25%（consts.rootFive.basinBonus，补偿最低灵根）
  // 深炼相性（v1.7）：同槽叠放每 2 件 +1（≥4 封顶 +2）；先加相性再乘灵根系数
  function settleItem(slot) {
    var s = G.save;
    var it = T().items[slot.item];
    var key, qty;
    if (it.tier === "p") {
      key = slot.item; // 极品再炼：就地翻倍，封顶 4× 首放量
      qty = Math.min(slot.qty * 2, slot.base * 4);
    } else {
      key = nextTierKey(slot.item);
      qty = slot.qty;
    }
    var af = T().consts.affinity;
    qty += Math.min(af.maxBonus, Math.floor(slot.qty / af.step)); // 相性（产出基数）
    var bonus = (T().consts.rootFive && s.player.root === 5) ? T().consts.rootFive.basinBonus : 1;
    return { key: key, qty: Math.floor(qty * bonus) };
  }

  // ---------- 暴露值（v1.7，策划案 §3.4 P1） ----------
  // flags.expose 运行时槽（不动 schema、不加 migrator）：
  //   { val, pending, hide: {from, until} }
  function exposeState() {
    var s = G.save;
    if (!s) return null;
    if (!s.flags) s.flags = {};
    if (!s.flags.expose || typeof s.flags.expose !== "object") s.flags.expose = {};
    var e = s.flags.expose;
    if (typeof e.val !== "number") e.val = 0;
    return e;
  }

  function exposeInfo() {
    var s = G.save;
    if (!s) return null;
    var e = exposeState();
    var now = G.now();
    var hideLeft = e.hide ? Math.max(0, e.hide.until - now) : 0;
    return {
      val: Math.min(T().consts.expose.max, Math.floor(e.val)),
      max: T().consts.expose.max,
      pending: !!e.pending,
      hidden: hideLeft > 0,
      hideLeft: hideLeft
    };
  }

  // 盘查处置：fine=缴当前灵石 fineRate 罚金（auto 默认）/ hide=藏盆停摆 hideMs（槽位 t0 后推）
  //   / destroy（v1.23 玩家专属）=销毁 count 件最高卖价货撇清（G.__sim 门控，sim 永不触发）
  function resolveCheck(choice) {
    var s = G.save;
    var e = exposeState();
    if (!e.pending) return { ok: false, reason: "无待处置盘查" };
    var ex = T().consts.expose;
    if (choice === "fine") {
      var fine = Math.floor(s.money * ex.fineRate);
      s.money -= fine;
      if (fine > 0) {
        G.flowItem("expose.fine", "money", -fine);
        G.emit("money:change", null);
      }
    } else if (choice === "hide") {
      var now = G.now();
      e.hide = { from: now, until: now + ex.hideMs };
    } else if (choice === "destroy") {
      if (G.__sim) return { ok: false, reason: "sim 不销毁" };
      var lost = destroyGoods((ex.destroy || {}).count || 2);
      if (!lost.length) return { ok: false, reason: "没有可销毁的货物（背包无卖价物品）" };
    } else {
      return { ok: false, reason: "未知处置" };
    }
    e.val = 0;
    e.pending = false;
    G.saveNow();
    G.emit("expose:resolved", { choice: choice });
    return { ok: true, choice: choice };
  }

  // ---------- 秘密经营张力（v1.23，策划案 §1 双钩子） ----------
  // 销毁 count 件最高卖价货（按 sell 降序取；同价按 key 稳定序）：盘查第三选 / 手动弃货。
  // 返回销毁明细 [{key,qty,name,sell}]；无可销毁物（背包无 sell>0 物品）返回 []。
  function destroyGoods(count) {
    var s = G.save;
    var inv = s.inv || {};
    var cand = [];
    for (var k in inv) {
      var it = T().items[k];
      if (it && it.sell > 0 && inv[k] > 0) cand.push({ key: k, sell: it.sell, name: it.name, qty: inv[k] });
    }
    cand.sort(function (a, b) { return b.sell - a.sell || (a.key < b.key ? -1 : 1); });
    var left = count, out = [];
    for (var i = 0; i < cand.length && left > 0; i++) {
      var take = Math.min(left, cand[i].qty);
      inv[cand[i].key] -= take;
      if (inv[cand[i].key] <= 0) delete inv[cand[i].key];
      G.flowItem("expose.destroy", cand[i].key, -take);
      out.push({ key: cand[i].key, qty: take, name: cand[i].name, sell: cand[i].sell });
      left -= take;
    }
    return out;
  }

  // 销毁预演（v1.23 数值复核增补，只读不改档）：返回将被销毁的明细 [{key,qty,name,sell}]。
  // 口径与 destroyGoods 完全一致（sell 降序、同价 key 稳定序取 count 件）——UI 盘查按钮显示
  // 「将毁：X×n + Y×n」让玩家知情抉择（实测盘查时最高卖价货常是玩家自存的突破丹，须明示）。
  function destroyPreview(count) {
    var s = G.save;
    if (!s) return [];
    var inv = s.inv || {};
    var cand = [];
    for (var k in inv) {
      var it = T().items[k];
      if (it && it.sell > 0 && inv[k] > 0) cand.push({ key: k, sell: it.sell, name: it.name, qty: inv[k] });
    }
    cand.sort(function (a, b) { return b.sell - a.sell || (a.key < b.key ? -1 : 1); });
    var left = count, out = [];
    for (var i = 0; i < cand.length && left > 0; i++) {
      var take = Math.min(left, cand[i].qty);
      out.push({ key: cand[i].key, qty: take, name: cand[i].name, sell: cand[i].sell });
      left -= take;
    }
    return out;
  }

  // 洗白价（按玩家境界索引 8 档；越界取首档）
  function washCost() {
    var s = G.save;
    if (!s) return 0;
    var c = ((T().consts.expose || {}).wash) || {};
    var idx = -1;
    for (var i = 0; i < T().realm.length; i++) {
      if (T().realm[i].id === s.player.realm) { idx = i; break; }
    }
    return ((c.costPerRealm || [])[Math.max(0, idx)]) || 0;
  }

  // 洗白只读状态（UI 按钮显隐/禁用）：val=当前暴露 / cost=境界洗白价 / can=可点
  // 可点条件：val≥1 且 未 pending（已触发盘查须先处置）且 灵石够
  function washInfo() {
    var s = G.save;
    if (!s) return null;
    var e = exposeState();
    var ex = T().consts.expose;
    var c = ex.wash || {};
    var cost = washCost();
    var val = Math.min(ex.max, Math.floor(e.val));
    return {
      cost: cost,
      reduce: c.reduce || 50,
      val: val,
      pending: !!e.pending,
      can: val >= 1 && !e.pending && cost > 0 && (s.money || 0) >= cost
    };
  }

  // 主动洗白（手动模式玩家动作，G.__sim 门控 → sim 零漂移）：花境界洗白价降 reduce 暴露
  function wash() {
    if (G.__sim) return { ok: false, reason: "sim 不洗白" };
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var e = exposeState();
    var ex = T().consts.expose;
    var c = ex.wash || {};
    var cost = washCost();
    var val = Math.floor(e.val);
    if (e.pending) return { ok: false, reason: "已触发盘查，请先处置" };
    if (val < 1) return { ok: false, reason: "暴露值已清零，无需洗白" };
    if (cost <= 0) return { ok: false, reason: "洗白未配置" };
    if ((s.money || 0) < cost) return { ok: false, reason: "灵石不足（洗白需 " + G.money.fmt(cost) + "）" }; // v1.52：走四档格式（按钮与 toast 口径一致）
    s.money -= cost;
    e.val = Math.max(0, e.val - (c.reduce || 50));
    G.flow("expose.wash", { money: -cost });
    G.saveNow();
    G.emit("expose:wash", { cost: cost, val: Math.floor(e.val) });
    G.emit("money:change", null);
    return { ok: true, cost: cost, val: Math.floor(e.val) };
  }

  // 到期槽位结算（离线/前台共用）；一次性：结算后槽位清空
  function settleDue() {
    var s = G.save;
    if (!s) return [];
    ensureSlots();
    var now = G.now();
    var out = [];
    for (var i = 0; i < s.basin.slots.length; i++) {
      var sl = s.basin.slots[i];
      if (!sl || now - sl.t0 < sl.dur) continue;
      var r = settleItem(sl);
      s.inv[r.key] = (s.inv[r.key] || 0) + r.qty;
      G.flowItem("basin", r.key, r.qty);
      s.basin.slots[i] = null;
      out.push({ slot: i, from: sl.item, item: r.key, qty: r.qty });
    }
    if (out.length) {
      G.saveNow();
      G.emit("basin:settled", out);
    }
    return out;
  }

  // 结算钩子三步（G1）：1) 藏盆停摆（本段 ∩ 停摆区 → 槽位 t0 整体后推）
  //   2) 暴露值衰减（2/h）3) 结算 + 按输入品阶累加暴露（满 max 置 pending 触发盘查）
  // 注：钩子执行时 s.t 仍为上趟结算时刻（core 在钩子后回写），停摆重叠用 [s.t, now] 计算
  function onSettle(el) {
    var s = G.save;
    if (!s) return {};
    var ex = T().consts.expose;
    var e = exposeState();
    var now = G.now();
    if (e.hide) {
      var o1 = Math.max(s.t, e.hide.from);
      var o2 = Math.min(now, e.hide.until);
      if (o2 > o1) {
        ensureSlots();
        for (var i = 0; i < s.basin.slots.length; i++) {
          var sl = s.basin.slots[i];
          if (sl) sl.t0 += (o2 - o1);
        }
        G.saveNow();
      }
      if (now >= e.hide.until) e.hide = null;
    }
    if (e.val > 0) e.val = Math.max(0, e.val - ex.decayPerHour * (el / 3600e3));
    var out = settleDue();
    if (out.length) {
      for (var j = 0; j < out.length; j++) {
        var it = T().items[out[j].from];
        var add = ex.perTier[TIERS.indexOf(it.tier)];
        if (add > 0) e.val += add;
      }
      if (e.val >= ex.max && !e.pending) {
        e.val = ex.max;
        e.pending = true;
        G.saveNow();
        G.emit("expose:check", { val: e.val });
      }
    }
    return { basin: out };
  }

  // 炼化升级：扣料（残丹闭环）→ lv+1 → 补槽
  function upgrade() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var tbl = T().basin.lv;
    if (s.basin.lv >= tbl.length) return { ok: false, reason: "已满级" };
    var next = tbl[s.basin.lv];
    var cost = next.cost || {};
    for (var k in cost) {
      if (k === "money") { if (s.money < cost[k]) return { ok: false, reason: "灵石不足" }; }
      else if ((s.inv[k] || 0) < cost[k]) return { ok: false, reason: "缺 " + T().items[k].name };
    }
    s.money -= cost.money || 0;
    var uc = {};
    if (cost.money) uc.money = -cost.money;
    for (var k2 in cost) {
      if (k2 !== "money") { s.inv[k2] -= cost[k2]; uc[k2] = -cost[k2]; }
    }
    G.flow("upgrade.basin", uc);
    s.basin.lv++;
    ensureSlots();
    G.saveNow();
    return { ok: true, cost: cost, lv: s.basin.lv };
  }

  function preview(slot) { return slot ? settleItem(slot) : null; }

  var api = {
    cycleMs: cycleMs, canPlace: canPlace, place: place,
    settleDue: settleDue, onSettle: onSettle,
    upgrade: upgrade, ensureSlots: ensureSlots, preview: preview,
    exposeInfo: exposeInfo, resolveCheck: resolveCheck,
    washInfo: washInfo, wash: wash, destroyGoods: destroyGoods, destroyPreview: destroyPreview
  };
  G.reg("basin", api);
  return api;
});
