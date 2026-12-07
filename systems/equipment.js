// 装备/禁制 · equipment 系统（契约 §4.2 B4 + v1.35 品质词条随机化）
// 三槽 weapon/armor/shield；refine=刻禁制（扣 cultivation + 材料，refine+1，上限 refineMax）
// bonus(slot) → {atk,armor,shield} 小数值，供 combat 直调（契约：业务直调，不走事件）
// cultMult() → 修为倍率（副词条 cult% 汇总），供 cultivate.ratePerSec 直调
// 规则：禁制随槽位存于 equip[slot].refine，卸下/换装即重刻（refine 归零，旧件回包）
// v1.35 品质/副词条：
//   - flags.equipQ[key] = { q: 0|1|2, affixes: [{stat,pct}] } 惰性槽（onDrop 掉落时种子 rng 掷定）
//   - 品质=主词条倍率（normal1.0/fine1.5/rare2.0），副词条=0~2 条（稀有度决定条数，槽位池随机，区间表定）
//   - onDrop(key,stageIdx) 由 combat.reward() 授予装备掉落时调（同关同掷，sim 与实机同结果 → G3 可复算零漂移）
//   - 老档/未掷骰无 equipQ[key] → qualityOf 按 normal（mult 1.0 / 0 副词条）= 现行为，逐字节零漂移
//   - refine 10%「共鸣」事件（种子 rng，计数=该件已炼化次数）：本次免费且 +1 额外层（纯 buff）
// v1.40 重铸（E5-B）：显式玩家动作重掷已穿件品质（recastSalt 独立盐 + 已重铸次数计数盐，可复算；
//   与掉落掷骰正交——onDrop 已掷守卫不动，原掉落只掷一次语义不变）；扣费 p_juqi+灵石按档位。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameEquipment = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var SLOTS = ["weapon", "armor", "shield"];

  // 已拥有装备（在包内、未穿）
  function list() {
    var s = G.save;
    if (!s) return [];
    var out = [];
    Object.keys(s.inv).forEach(function (k) {
      if (T().equip[k] && s.inv[k] > 0) out.push(k);
    });
    out.sort();
    return out;
  }

  function equipped(slot) {
    var s = G.save;
    var e = s && s.equip ? s.equip[slot] : null;
    return e && e.key ? e : null;
  }

  // 穿装（key=null 卸装）；件位不符拒绝；旧件回包且禁制重刻
  function equip(slot, key) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (SLOTS.indexOf(slot) < 0) return { ok: false, reason: "未知槽位" };
    if (key) {
      var cfg = T().equip[key];
      if (!cfg) return { ok: false, reason: "非装备物品" };
      if (cfg.slot !== slot) return { ok: false, reason: "件位不符（此为" + cfg.slot + "装备）" };
      if ((s.inv[key] || 0) < 1) return { ok: false, reason: "包内无此装备" };
    }
    var cur = s.equip[slot] || { key: null, refine: 0 };
    if (key) {
      s.inv[key] -= 1;
      if (s.inv[key] <= 0) delete s.inv[key];
      if (cur.key && cur.key !== key) {
        s.inv[cur.key] = (s.inv[cur.key] || 0) + 1;
      }
      s.equip[slot] = { key: key, refine: cur.key === key ? cur.refine : 0 };
    } else {
      if (cur.key) {
        s.inv[cur.key] = (s.inv[cur.key] || 0) + 1;
        s.equip[slot] = { key: null, refine: 0 };
      }
    }
    G.saveNow();
    return { ok: true, slot: slot, key: s.equip[slot].key, refine: s.equip[slot].refine };
  }

  // 禁制炼化：cost = 表 cost {cult, item, qty}；refine+1 ≤ refineMax
  // v1.35「共鸣」事件（种子 rng，概率 consts.equipRand.refineEvent.rate）：本次炼化免费且 +1 额外层（纯 buff 只省料不翻车）
  //   计数=该件已炼化次数（flags.equipRefine[key]，成功才 +1）→ 同件同序同掷（G3 可复算，sim 与实机同结果）
  function refine(slot) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (SLOTS.indexOf(slot) < 0) return { ok: false, reason: "未知槽位" };
    var e = s.equip[slot];
    if (!e || !e.key) return { ok: false, reason: "槽位未穿装备" };
    var cfg = T().equip[e.key];
    if (e.refine >= cfg.refineMax) return { ok: false, reason: "禁制已满（" + cfg.refineMax + " 层）" };
    var c = T().consts && T().consts.equipRand;
    var rcnt = s.flags.equipRefine || (s.flags.equipRefine = {});
    var cnt = rcnt[e.key] || 0;
    var resonance = !!(c && c.refineEvent && G.rngStream((s.seed || 0) + c.refineSalt + cnt)() < c.refineEvent.rate);
    var cost = cfg.cost || {};
    if (!resonance) {
      if ((s.player.cult || 0) < (cost.cult || 0)) {
        return { ok: false, reason: "修为不足（需 " + cost.cult + "，当前 " + Math.floor(s.player.cult || 0) + "）", cost: cost };
      }
      if (cost.item && (s.inv[cost.item] || 0) < (cost.qty || 1)) {
        return { ok: false, reason: "缺 " + T().items[cost.item].name, cost: cost };
      }
      s.player.cult -= cost.cult || 0;
      var rc = {};
      if (cost.cult) rc.cult = -cost.cult;
      if (cost.item) {
        s.inv[cost.item] -= cost.qty || 1;
        if (s.inv[cost.item] <= 0) delete s.inv[cost.item];
        rc[cost.item] = -(cost.qty || 1);
      }
      G.flow("equipment.refine", rc);
    }
    e.refine = Math.min(cfg.refineMax, e.refine + (resonance ? 2 : 1));
    rcnt[e.key] = cnt + 1;
    G.saveNow();
    return { ok: true, refine: e.refine, cost: resonance ? null : cost, resonance: resonance };
  }

  // ---------- v1.35 品质/副词条 ----------
  // 品质读取（只读不建槽）：flags.equipQ[key] 缺省/未掷骰 → normal（mult 1.0 / 0 副词条）= 现行为
  // 返回 { id, cn, mult, affixes:[{stat,pct}] }；affixes 恒为数组（调用方免判空）
  function qualityOf(key) {
    var c = T().consts && T().consts.equipRand;
    var q0 = (c && c.quality && c.quality[0]) || { id: "normal", cn: "普通", mult: 1 };
    var s = G.save;
    var stored = s && s.flags && s.flags.equipQ && s.flags.equipQ[key];
    if (!stored || typeof stored.q !== "number") {
      return { id: q0.id, cn: q0.cn, mult: q0.mult || 1, affixes: [] };
    }
    var q = (c.quality[stored.q]) || q0;
    return { id: q.id, cn: q.cn, mult: q.mult || 1, affixes: (stored.affixes || []) };
  }

  // 词条加成：主词条（per 文本 "每层+8% 攻击" × refine × 品质倍率）+ 副词条（战斗属性，内在不随 refine）
  // combat 直调（powerOf 取 weapon.atk，fight 取 armor.armor / shield.shield）
  function bonus(slot) {
    var b = { atk: 0, armor: 0, shield: 0 };
    var s = G.save;
    if (!s) return b;
    var e = s.equip[slot];
    if (!e || !e.key) return b;
    var cfg = T().equip[e.key];
    if (!cfg) return b;
    var q = qualityOf(e.key);
    // 主词条：随 refine 与品质倍率缩放（refine=0 → 0）
    if (e.refine && cfg.per) {
      var m = String(cfg.per).match(/([\d.]+)\s*%/);
      if (m) {
        var pct = (parseFloat(m[1]) / 100) * e.refine * q.mult;
        if (slot === "weapon") b.atk += pct;
        else if (slot === "armor") b.armor += pct;
        else b.shield += pct;
      }
    }
    // 副词条（战斗属性部分；cult 走 cultMult 不进 bonus）
    (q.affixes || []).forEach(function (a) {
      var p = (a.pct || 0) / 100;
      if (a.stat === "atk") b.atk += p;
      else if (a.stat === "armor") b.armor += p;
      else if (a.stat === "shield") b.shield += p;
    });
    return b;
  }

  // 修为倍率：1 + Σ(已穿装备副词条 cult%)；cultivate.ratePerSec 直调；无 cult 副词条 = 1（零漂移）
  function cultMult() {
    var s = G.save;
    if (!s) return 1;
    var m = 1;
    SLOTS.forEach(function (slot) {
      var e = s.equip[slot];
      if (!e || !e.key) return;
      var q = qualityOf(e.key);
      (q.affixes || []).forEach(function (a) {
        if (a.stat === "cult") m += (a.pct || 0) / 100;
      });
    });
    return m;
  }

  // 掷骰主体（v1.40 E5-B 自 onDrop 抽出，onDrop 与 recast 共用）：种子 rng 定品质 + 副词条
  //   （+withBonus=true 时掷额外炼化料——掉落场景独有；重铸传 false 防额外料双吃）。
  //   写回 flags.equipQ[key]，返回 { id, cn, q, affixes, bonus }。
  //   掷骰序列与 v1.35 onDrop 逐字节同序：品质 rng → 副词条 rng×N → 额外料 rng（仅 withBonus）。
  function rollQuality(key, salt, withBonus) {
    var s = G.save;
    var c = T().consts && T().consts.equipRand;
    var cfg = T().equip[key];
    var eq = s.flags.equipQ || (s.flags.equipQ = {});
    var rng = G.rngStream(salt);
    // 1) 品质（累积阈值）
    var r = rng() * 100, acc = 0, qi = c.quality.length - 1;
    for (var i = 0; i < c.quality.length; i++) {
      acc += c.quality[i].pct;
      if (r < acc) { qi = i; break; }
    }
    var q = c.quality[qi];
    // 2) 副词条（槽位池抽 affixes 条不重复，数值落表定区间整数）
    var affixes = [];
    var pool = (c.affixPool[cfg.slot] || []).slice();
    for (var a = 0; a < (q.affixes || 0) && pool.length; a++) {
      var pick = Math.floor(rng() * pool.length);
      var def = pool.splice(pick, 1)[0];
      var val = def.min + Math.floor(rng() * (def.max - def.min + 1));
      affixes.push({ stat: def.stat, pct: val });
    }
    eq[key] = { q: qi, affixes: affixes };
    // 3) 额外炼化料（纯 buff；仅掉落掷骰 withBonus=true 时掷）
    var bonusDrop = null;
    if (withBonus && cfg.cost && cfg.cost.item && rng() * 100 < (c.dropBonus ? c.dropBonus.pct : 0)) {
      var nq = (c.dropBonus && c.dropBonus.qty) || 1;
      s.inv[cfg.cost.item] = (s.inv[cfg.cost.item] || 0) + nq;
      bonusDrop = { item: cfg.cost.item, qty: nq };
    }
    return { id: q.id, cn: q.cn, q: qi, affixes: affixes, bonus: bonusDrop };
  }

  // 掉落掷骰（combat.reward 授予装备时调）：种子 rng 定品质 + 副词条 + 额外炼化料，写入 flags.equipQ[key]
  // stageIdx=(ch-1)*5+(n-1) 唯一；同关同掷 → sim 与实机同结果（G3 可复算）。已掷过不重掷（单向推进不重刷）。
  // v1.40（E5-B）：掷骰主体抽出为 rollQuality（onDrop 传掉落盐，行为逐字节不变）；重铸走独立盐正交复用。
  function onDrop(key, stageIdx) {
    var s = G.save;
    if (!s) return null;
    var c = T().consts && T().consts.equipRand;
    var cfg = T().equip[key];
    if (!c || !cfg) return null;
    var eq = s.flags.equipQ || (s.flags.equipQ = {});
    if (eq[key]) { // 已定品质不重掷（返回同形展示对象，bonus=null 因额外料只发一次）
      var qs0 = c.quality[eq[key].q] || c.quality[0];
      return { key: key, quality: qs0.id, cn: qs0.cn, affixes: eq[key].affixes || [], bonus: null };
    }
    var r = rollQuality(key, (s.seed || 0) + c.salt + (stageIdx || 0), true);
    G.saveNow();
    return { key: key, quality: r.id, cn: r.cn, affixes: r.affixes, bonus: r.bonus };
  }

  // ---------- v1.40 装备重铸（E5-B） ----------
  // 显式玩家动作重掷已穿件品质（v1.35 品质一次性掷骰，normal 后永不可改善 → 重铸补改善通路）。
  //   与掉落掷骰正交：onDrop 已掷守卫不动（原掉落盐流只掷一次的语义保持）；重铸用独立盐
  //   recastSalt + 该件已重铸次数 cnt（照 refine 共鸣计数盐先例）→ 同件第 n 次结果确定可复算，
  //   3 次上限内各不相同。flags.equipRecast[key] 新开槽（不混共鸣 equipRefine/品质 equipQ 计数）。
  //   扣费：p_juqi×qtyByTier[tier] + 灵石×moneyByTier[tier]（tier 读 equip 表档位字段）。
  //   withBonus=false：额外炼化料只在掉落时发一次，重铸不双吃。
  function recast(slot) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (SLOTS.indexOf(slot) < 0) return { ok: false, reason: "未知槽位" };
    var e = s.equip[slot];
    if (!e || !e.key) return { ok: false, reason: "槽位未穿装备" };
    var c = T().consts && T().consts.equipRand;
    var cfg = T().equip[e.key];
    if (!c || !c.recast || !cfg) return { ok: false, reason: "重铸未配置" };
    var rcnt = s.flags.equipRecast || (s.flags.equipRecast = {});
    var cnt = rcnt[e.key] || 0;
    if (cnt >= c.recast.maxPerItem) return { ok: false, reason: "重铸次数已满（" + c.recast.maxPerItem + " 次）" };
    var tier = cfg.tier || "l";
    var qty = (c.recast.qtyByTier && c.recast.qtyByTier[tier]) || 0;
    var money = (c.recast.moneyByTier && c.recast.moneyByTier[tier]) || 0;
    var cost = { money: money, item: c.recast.item, qty: qty };
    if (c.recast.item && qty && (s.inv[c.recast.item] || 0) < qty) {
      return { ok: false, reason: T().items[c.recast.item].name + "不足（需 ×" + qty + "）", cost: cost };
    }
    if (s.money < money) return { ok: false, reason: "灵石不足", cost: cost };
    var oldQ = qualityOf(e.key); // 重掷前快照（rollQuality 会覆盖 equipQ[key]）
    s.money -= money;
    var rc = { money: -money };
    if (c.recast.item && qty) {
      s.inv[c.recast.item] -= qty;
      if (s.inv[c.recast.item] <= 0) delete s.inv[c.recast.item];
      rc[c.recast.item] = -qty;
    }
    G.flow("equipment.recast", rc);
    // 重掷（盐 = seed + recastSalt + cnt → 同件 3 次各不同且可复算）
    var r = rollQuality(e.key, (s.seed || 0) + c.recastSalt + cnt, false);
    rcnt[e.key] = cnt + 1;
    G.saveNow();
    return { ok: true, oldQ: oldQ.cn, newQ: r.cn, left: c.recast.maxPerItem - cnt - 1 };
  }

  var api = {
    SLOTS: SLOTS, list: list, equipped: equipped, equip: equip, refine: refine, bonus: bonus,
    // v1.35 品质词条
    qualityOf: qualityOf, cultMult: cultMult, onDrop: onDrop,
    // v1.40 重铸（E5-B）
    recast: recast
  };
  G.reg("equipment", api);
  return api;
});
