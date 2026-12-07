// 宗门 · sect 系统（契约 §4.2 v1.2，策划案 §3.7 P0 骨架）
// 身份四级（杂役/外门/内门/亲传）+ 挑水日任务（20 趟）+ 贡献度（挑水/清关两源）
// 灵米：挑水完成 +1/日、月度结算按 rank 发放；吃灵米 = 1h +20% 修为（player.riceBuffUntil 时间戳）
// G1：onSettle 跨日重置挑水（前 3 天自动 50%）+ 跨月待遇结算（water.lastMonth 惰性默认，不加 migrator）
// 解锁挂钩（v1.2）：外门 rank≥1 → 丹铺资格（alchemy.shopUp 校验）；内门 rank≥2 → 拍卖行（market 校验）
// 事件化（v1.7，策划案 §3.7 P1）：交丹（丹方产出 sell>0 的丹 → 贡献，rate=sell×1.2/枚，无偿）+
//   贡献兑换（tables.sect.trade 表，红线=单源瓶颈材料禁入，费率高于坊市买价封死「兑换→炼→交」循环）
//   + 亲传专属炉（rank≥3 炼丹成功率 +5%，cap 0.95 在 alchemy.rate 内）
// 任务链（v1.46 E4）：每周一条 5 步材料交付链（ISO 周锚定）+ 宗门等级（contribTotal 累计阶梯，
//   每级丹铺收入 +2%）；contribTotal 口径=宗门事务贡献（交丹/悬赏/链），排除挑水/清关/成就（零漂移裁决）
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameSect = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var RICE_BUFF_MS = 3600e3;   // 灵米 buff 时长 1h（策划案 §3.7）
  var RICE_BUFF_MULT = 1.2;    // +20% 修为
  var NEW_SAVE_MS = 3 * 86400e3; // 前 3 天可跳过（自动 50%）

  function water() {
    var s = G.save;
    if (!s || !s.sect) s.sect = { rank: 0, contrib: 0, water: { date: "", trips: 0 } };
    if (!s.sect.water) s.sect.water = { date: "", trips: 0 };
    return s.sect.water;
  }

  // 本地日期/月份串（与挑水 date 字段 "YYYY-MM-DD" 同口径）
  function dateStr(t) {
    var d = new Date(t);
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function monthStr(t) { return dateStr(t).slice(0, 7); }

  // 前 3 天（自创档 s.t 起）：日任务自动完成 50%（教学跳过，策划案 §3.7）
  function inTutorial(s) {
    return s && s.t && (G.now() - s.t) < NEW_SAVE_MS;
  }

  // 跨日重置 + 跨月待遇结算（onSettle 每趟，幂等）
  function dailyRoll() {
    var s = G.save;
    if (!s || !s.sect) return null;
    var w = water();
    var today = dateStr(G.now());
    var rep = null;
    if (w.date !== today) {
      w.date = today;
      w.trips = inTutorial(s) ? Math.floor(T().sect.water.dailyTrips / 2) : 0;
      rep = { reset: true, trips: w.trips };
    }
    // 跨月待遇：rank0-2 发灵米 ×rice；rank3（亲传）灵石直发 spiritPerMonth
    var lastMonth = w.lastMonth || monthStr(s.t || G.now());
    var curMonth = monthStr(G.now());
    if (lastMonth !== curMonth) {
      w.lastMonth = curMonth;
      var r = T().sect.ranks[s.sect.rank] || T().sect.ranks[0];
      if (r.spiritPerMonth) {
        s.money += r.spiritPerMonth;
        G.flowItem("sect.month", "money", r.spiritPerMonth);
        G.emit("money:change", null);
        rep = rep || {};
        rep.monthPay = { money: r.spiritPerMonth };
      } else {
        s.inv.f_rice = (s.inv.f_rice || 0) + r.rice;
        G.flowItem("sect.month", "f_rice", r.rice);
        rep = rep || {};
        rep.monthPay = { rice: r.rice };
      }
      G.saveNow();
    }
    return rep;
  }

  function rank() { return G.save ? G.save.sect.rank : 0; }

  function rankInfo() {
    var s = G.save;
    var ranks = T().sect.ranks;
    var cur = ranks[s.sect.rank] || ranks[0];
    var next = ranks[s.sect.rank + 1] || null;
    var need = null;
    if (next && next.need) {
      var ri = -1;
      T().realm.forEach(function (r, i) { if (r.id === next.need.realm) ri = i; });
      var ci = -1;
      T().realm.forEach(function (r, i) { if (r.id === s.player.realm) ci = i; });
      var layerOk = ci > ri || (ci === ri && s.player.layer >= next.need.layer);
      need = {
        realmName: T().realm[ri].name,
        realmOk: layerOk,
        layer: next.need.layer,
        contrib: next.need.contrib,
        contribOk: s.sect.contrib >= next.need.contrib
      };
    }
    return { rank: s.sect.rank, name: cur.name, rice: cur.rice, next: next ? next.name : null, need: need };
  }

  // 任务清单（daily → 挑水日任务进度）
  function daily() {
    var s = G.save;
    var w = water();
    return {
      water: { trips: w.trips, total: T().sect.water.dailyTrips,
        perTrip: { cult: T().sect.water.cultPerTrip, contrib: T().sect.water.contribPerTrip },
        done: w.trips >= T().sect.water.dailyTrips }
    };
  }

  // 挑水 n 趟：每趟 +cult +contrib；当日首次打满 → 灵米 ricePerDay
  function waterWalk(n) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    n = Math.floor(n);
    if (n < 1) return { ok: false, reason: "趟数需为正整数" };
    var w = water();
    var wt = T().sect.water;
    var left = wt.dailyTrips - w.trips;
    if (left <= 0) return { ok: false, reason: "今日挑水已完成" };
    n = Math.min(n, left);
    w.trips += n;
    s.sect.contrib += n * wt.contribPerTrip;
    s.player.cult += n * wt.cultPerTrip;
    var rice = 0;
    if (w.trips >= wt.dailyTrips) {
      s.inv.f_rice = (s.inv.f_rice || 0) + wt.ricePerDay;
      rice = wt.ricePerDay;
    }
    var wf = { contrib: n * wt.contribPerTrip, cult: n * wt.cultPerTrip };
    if (rice) wf.f_rice = rice;
    G.flow("sect.water", wf);
    G.saveNow();
    return { ok: true, n: n, cult: n * wt.cultPerTrip, contrib: n * wt.contribPerTrip, rice: rice };
  }

  function contribAdd(n) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    n = Math.floor(n);
    if (n < 1) return { ok: false, reason: "贡献需为正整数" };
    // 广缘（v1.8 批次G）：挑水/清关贡献 ×1.1（同构直读 save+表；交丹 deliver 不属「贡献获得」不走此口）
    var tm = (s.flags && s.flags.reborn && s.flags.reborn.talents && s.flags.reborn.talents.yuan) ? T().consts.talent.effects.yuan : 1;
    n = Math.floor(n * tm);
    s.sect.contrib += n;
    G.saveNow();
    return { ok: true, contrib: s.sect.contrib };
  }

  // 身份晋升（手动）：满足下一身份全部条件 → rank+1
  function rankUp() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var next = T().sect.ranks[s.sect.rank + 1];
    if (!next) return { ok: false, reason: "已是最尊身份" };
    var ri = -1, ci = -1;
    T().realm.forEach(function (r, i) { if (r.id === next.need.realm) ri = i; });
    T().realm.forEach(function (r, i) { if (r.id === s.player.realm) ci = i; });
    if (!(ci > ri || (ci === ri && s.player.layer >= next.need.layer))) {
      return { ok: false, need: rankInfo().need, reason: "境界未达标（需 " + T().realm[ri].name + " " + next.need.layer + " 层）" };
    }
    if (s.sect.contrib < next.need.contrib) {
      return { ok: false, need: rankInfo().need, reason: "贡献不足（" + s.sect.contrib + "/" + next.need.contrib + "）" };
    }
    s.sect.rank++;
    G.saveNow();
    G.emit("sect:rankup", { rank: s.sect.rank, name: next.name });
    return { ok: true, rank: s.sect.rank, name: next.name };
  }

  // 吃灵米：1 份 → 1h +20% 修为（未过期续期，不重置）
  function eatRice() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if ((s.inv.f_rice || 0) < 1) return { ok: false, reason: "灵米不足" };
    var now = G.now();
    s.inv.f_rice--;
    if (s.inv.f_rice <= 0) delete s.inv.f_rice;
    G.flowItem("sect.rice", "f_rice", -1);
    var until = s.player.riceBuffUntil || 0;
    s.player.riceBuffUntil = (until > now ? until : now) + RICE_BUFF_MS;
    G.saveNow();
    return { ok: true, until: s.player.riceBuffUntil };
  }

  // 当前灵米 buff 剩余 ms（cultivate.ratePerSec 直查）
  function buffLeft() {
    var s = G.save;
    if (!s) return 0;
    return Math.max(0, (s.player.riceBuffUntil || 0) - G.now());
  }

  // ---------- 交丹 / 兑换（v1.7 事件化，策划案 §3.7 P1） ----------
  // 可交丹 = 丹方产出且 sell>0（装备/灵石/草药天然排除——它们是掉落物或 sell=0）
  function deliverableItems() {
    var set = {};
    (T().recipes || []).forEach(function (r) {
      var it = T().items[r.out.item];
      if (it && it.sell > 0) set[r.out.item] = true;
    });
    return Object.keys(set);
  }

  // 交丹 qty（-1=全交）：扣丹 → 贡献 += round(sell×1.2)×qty；无偿（不进 money，不刷商誉）
  function deliver(key, qty) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (deliverableItems().indexOf(key) < 0) return { ok: false, reason: "此物不可交丹（限丹方产出的丹药）" };
    var have = s.inv[key] || 0;
    if (qty === -1) qty = have;
    qty = Math.floor(qty);
    if (qty < 1) return { ok: false, reason: "无可交丹" };
    if (qty > have) return { ok: false, reason: "丹药不足", have: have };
    var per = Math.round(T().items[key].sell * T().sect.deliver.mult);
    var gain = per * qty;
    s.inv[key] = have - qty;
    if (s.inv[key] <= 0) delete s.inv[key];
    s.sect.contrib += gain;
    contribTotalAdd(gain); // E4：交丹贡献入 contribTotal 累计口径（宗门等级阶梯）
    var ch = {};
    ch[key] = -qty;
    ch.contrib = gain;
    G.flow("sect.deliver", ch);
    G.saveNow();
    return { ok: true, n: qty, per: per, contrib: gain };
  }

  // 可兑换物品 = tables.sect.trade 的键（表即唯一事实源，红线由表设计+smoke #85/#88 双闸保障）
  function tradeItems() { return Object.keys(T().sect.trade); }

  // 兑换 qty 件：贡献 -= cost×qty → 物品 +qty（贡献是免费资源，费率高于买价防替代买料）
  function trade(key, qty) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var cost = T().sect.trade[key];
    if (cost == null) return { ok: false, reason: "此物不可兑换" };
    qty = Math.floor(qty);
    if (qty < 1) return { ok: false, reason: "数量需为正整数" };
    var total = cost * qty;
    if (s.sect.contrib < total) return { ok: false, reason: "贡献不足（" + s.sect.contrib + "/" + total + "）", cost: total };
    s.sect.contrib -= total;
    s.inv[key] = (s.inv[key] || 0) + qty;
    var ch = {};
    ch[key] = qty;
    ch.contrib = -total;
    G.flow("sect.trade", ch);
    G.saveNow();
    return { ok: true, n: qty, contrib: total };
  }

  // ---------- 宝库（v1.15 玩法A）：贡献 → 高阶物，按身份 rank 分级解锁 ----------
  // 纯玩家动作（auto 不兑换）→ sim 零漂移；成本=防循环安全价（表内 cost 已 > sell×1.2，smoke #111 闸）。
  // treasury 表 = tables.sect.treasury（{key: {cost, minRank, desc}}）；与 trade（f 档草药）分表，互不干扰。

  // 宝库物清单（UI 只读）：[{key,cost,minRank,desc,unlocked,affordable}]
  function treasuryItems() {
    var s = G.save;
    var tr = (T().sect && T().sect.treasury) || {};
    var rk = s ? s.sect.rank : 0;
    var contrib = s ? s.sect.contrib : 0;
    var out = [];
    Object.keys(tr).forEach(function (k) {
      var e = tr[k];
      out.push({
        key: k, cost: e.cost, minRank: e.minRank || 0, desc: e.desc || "",
        unlocked: rk >= (e.minRank || 0),
        affordable: contrib >= e.cost
      });
    });
    return out;
  }

  // 宝库信息（单件，UI/动作前查）：{key,cost,minRank,desc,unlocked,affordable,rankNeed}
  function treasuryInfo(key) {
    var s = G.save;
    var tr = (T().sect && T().sect.treasury) || {};
    var e = tr[key];
    if (!e) return null;
    var rk = s ? s.sect.rank : 0;
    var ranks = T().sect.ranks;
    return {
      key: key, cost: e.cost, minRank: e.minRank || 0, desc: e.desc || "",
      unlocked: rk >= (e.minRank || 0),
      affordable: (s ? s.sect.contrib : 0) >= e.cost,
      rankName: e.minRank && ranks[e.minRank] ? ranks[e.minRank].name : ""
    };
  }

  // 宝库兑换 qty 件：rank 门控 + 贡献扣减 → 物品 +qty（纯玩家动作；发 sect:treasury）
  function treasuryTrade(key, qty) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var e = (T().sect && T().sect.treasury) || {};
    var cfg = e[key];
    if (!cfg) return { ok: false, reason: "此物不在宝库" };
    var rk = s.sect.rank;
    if (rk < (cfg.minRank || 0)) {
      var ranks = T().sect.ranks;
      return { ok: false, reason: "身份未达（需 " + (ranks[cfg.minRank] ? ranks[cfg.minRank].name : "") + "）", needRank: cfg.minRank };
    }
    qty = Math.floor(qty);
    if (qty < 1) return { ok: false, reason: "数量需为正整数" };
    var total = cfg.cost * qty;
    if (s.sect.contrib < total) return { ok: false, reason: "贡献不足（" + s.sect.contrib + "/" + total + "）", cost: total };
    s.sect.contrib -= total;
    s.inv[key] = (s.inv[key] || 0) + qty;
    var ch = {};
    ch[key] = qty;
    ch.contrib = -total;
    G.flow("sect.treasury", ch);
    G.saveNow();
    G.emit("sect:treasury", { key: key, n: qty, contrib: total });
    return { ok: true, n: qty, contrib: total, key: key };
  }

  // ---------- 悬赏任务（v1.16 玩法A）：每日（墙钟跨日）按 rank 洗牌取 N 个，交付得贡献+灵石 ----------
  // 纯玩家动作（auto 不接/不交）→ sim 零漂移；flags.quest 惰性槽（rebirth 重置=新世新任务，新档无 quest）。
  // 每日刷新=确定性 Fisher-Yates 洗牌（rngStream(seed+salt+dayNo)），G3 可复算；dayNo=墙钟 24h 口径（同 daily）。

  function dayNo(t) { return Math.floor((t || G.now()) / 86400e3); }

  // 惰性建槽 + 跨日刷新（纯玩家动作触发 UI/questList 时才跑；sim 玩家 auto 不调 → 零漂移）
  function questState() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.sect) s.sect = { rank: 0, contrib: 0, water: { date: "", trips: 0 } };
    if (!s.flags.quest || typeof s.flags.quest !== "object") s.flags.quest = { day: -1, tasks: [] };
    var q = s.flags.quest;
    var dn = dayNo();
    if (q.day !== dn) {
      q.day = dn;
      q.tasks = rollDayQuests(dn, s.sect.rank);
    }
    return q;
  }

  // 确定性洗牌取前 dailyCount（Fisher-Yates，rngStream(G.save.seed + salt + dayNo)，全库惯例口径）
  function rollDayQuests(dn, rank) {
    var q = T().sect.quests;
    var tier = null;
    (q.tiers || []).forEach(function (t) { if (t.rank === rank) tier = t; });
    if (!tier) tier = (q.tiers && q.tiers[0]) || { pool: [] };
    var pool = tier.pool.slice();
    var n = Math.min(q.dailyCount || 3, pool.length);
    var rng = G.rngStream((G.save.seed || 0) + q.salt + dn);
    var idx = pool.map(function (_, i) { return i; });
    for (var i = idx.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
    }
    var out = [];
    for (var k = 0; k < n; k++) {
      var p = pool[idx[k]];
      out.push({ item: p.item, qty: p.qty, reward: { contrib: p.reward.contrib, money: p.reward.money }, done: false });
    }
    return out;
  }

  // 悬赏清单（UI 只读）：[{idx,item,name,qty,have,enough,reward,done}]
  function questList() {
    var s = G.save;
    var q = questState();
    if (!q) return [];
    return q.tasks.map(function (t, i) {
      var have = s.inv[t.item] || 0;
      return {
        idx: i, item: t.item, qty: t.qty, reward: t.reward, done: !!t.done,
        have: have, enough: have >= t.qty,
        name: T().items[t.item] ? T().items[t.item].name : t.item
      };
    });
  }

  function questInfo(i) {
    var q = questState();
    if (!q) return null;
    return q.tasks[i] || null;
  }

  // 交付悬赏 i：扣目标物 → 贡献(走广缘)+灵石（纯玩家动作；发 sect:quest）
  function deliverQuest(i) {
    var s = G.save;
    if (!s || !s.flags) return { ok: false, reason: "无存档" };
    var q = questState();
    if (!q) return { ok: false, reason: "无存档" };
    var t = q.tasks[i];
    if (!t) return { ok: false, reason: "任务不存在" };
    if (t.done) return { ok: false, reason: "该悬赏已完成" };
    var have = s.inv[t.item] || 0;
    if (have < t.qty) return { ok: false, reason: "材料不足（" + have + "/" + t.qty + "）" };
    s.inv[t.item] = have - t.qty;
    if (s.inv[t.item] <= 0) delete s.inv[t.item];
    var tm = (s.flags.reborn && s.flags.reborn.talents && s.flags.reborn.talents.yuan) ? T().consts.talent.effects.yuan : 1;
    var contrib = Math.floor(t.reward.contrib * tm);
    s.sect.contrib += contrib;
    contribTotalAdd(contrib); // E4：悬赏贡献入 contribTotal 累计口径（宗门等级阶梯）
    s.money += t.reward.money;
    t.done = true;
    var ch = {};
    ch[t.item] = -t.qty;
    ch.contrib = contrib;
    ch.money = t.reward.money;
    G.flow("sect.quest", ch);
    G.saveNow();
    G.emit("sect:quest", { idx: i, item: t.item, qty: t.qty, contrib: contrib, money: t.reward.money });
    return { ok: true, idx: i, item: t.item, qty: t.qty, contrib: contrib, money: t.reward.money };
  }

  // ---------- 任务链（v1.46 E4）：每周一条 5 步材料交付链 + 宗门等级（贡献累计阶梯） ----------
  // 纯玩家动作（auto 不接/不交，sim 不触发）→ sim 零漂移。ISO 周锚定照 dufa weeklyWeek /
  //   combat daozuWeek 惯例（周一 0:00 本地自然周键 + pad2）；flags.sect 惰性槽（rebirth 整清
  //   flags → 链进度/累计周数随世重置，同 quest 槽先例）。
  // contribTotal 口径（宗门等级阶梯的「贡献累计」）= 宗门事务三源：交丹 deliver / 悬赏 deliverQuest /
  //   任务链 chainDeliver。排除两类（零漂移裁决，optimization-analysis E4）：
  //   a) 挑水 waterWalk 与清关 contribAdd——sim 玩家模型每日触发（sim sectAct 挑水打满 + auto 战斗
  //      清关走 contribAdd），若计入则 sim 内 contribTotal>0 → 宗门等级>0 → 丹铺乘区≠1 → 漂移；
  //   b) 成就贡献——codex.checkAchievements 直加 s.sect.contrib（不经本文件任何入口），天然排除
  //      （smoke V143c 实测：checkAchievements 后 flags.sect 无 contribTotal）。

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  // 周一 0:00 自然周键（本地）+ ISO 周序 idx（1970-01-05 周一起算，模板轮换用，确定性）
  function chainWeek() {
    var d = new Date(G.now());
    var day = d.getDay(); // 0=Sun..6=Sat
    var mondayOffset = (day === 0 ? 6 : day - 1);
    var monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - mondayOffset);
    return {
      week: monday.getFullYear() + "-" + pad2(monday.getMonth() + 1) + "-" + pad2(monday.getDate()),
      idx: Math.floor(monday.getTime() / (7 * 86400e3))
    };
  }

  // flags.sect 惰性槽（contribTotal / chainWeeks / chain 三个键全惰性，老档不建键=零漂移）
  function sectFlags() {
    var s = G.save;
    if (!s || !s.flags) return null;
    if (!s.sect) s.sect = { rank: 0, contrib: 0, water: { date: "", trips: 0 } };
    if (!s.flags.sect || typeof s.flags.sect !== "object") s.flags.sect = {};
    return s.flags.sect;
  }

  // contribTotal 累加（宗门事务贡献入口专用；挑水/清关/成就不走此函数）
  function contribTotalAdd(n) {
    var f = sectFlags();
    if (!f) return;
    f.contribTotal = (f.contribTotal || 0) + n;
  }

  // 广缘天赋倍率（悬赏/链同式：贡献需走广缘，同 deliverQuest 先例）
  function yuanMult() {
    var s = G.save;
    return (s.flags && s.flags.reborn && s.flags.reborn.talents && s.flags.reborn.talents.yuan) ? T().consts.talent.effects.yuan : 1;
  }

  // 链状态：惰性建槽 + 跨周重置（换模板/step 归零/done 复位；同周幂等重读不重锚）
  function chainState() {
    var f = sectFlags();
    if (!f) return null;
    var wk = chainWeek();
    if (!f.chain || typeof f.chain !== "object" || f.chain.week !== wk.week) {
      var tpls = ((T().sect && T().sect.chain) || {}).templates || [];
      f.chain = { week: wk.week, tpl: tpls.length ? wk.idx % tpls.length : 0, step: 0, done: false };
      G.saveNow();
    }
    return f.chain;
  }

  // 任务链信息（UI 只读）：当前周/步/下一步材料需求与奖励/等级/累计周数
  function chainInfo() {
    var s = G.save;
    var f = sectFlags();
    if (!f) return null;
    var c = chainState();
    var cfg = (T().sect && T().sect.chain) || {};
    var tpl = (cfg.templates || [])[c.tpl] || [];
    var step = tpl[c.step] || null;
    var tm = yuanMult();
    return {
      week: c.week, tpl: c.tpl, step: c.step, total: tpl.length, done: !!c.done,
      item: step ? step.item : null,
      name: step && T().items[step.item] ? T().items[step.item].name : (step ? step.item : ""),
      qty: step ? step.qty : 0,
      contrib: step ? Math.floor(step.contrib * tm) : 0,
      have: step ? (s.inv[step.item] || 0) : 0,
      enough: step ? (s.inv[step.item] || 0) >= step.qty : false,
      bonus: Math.floor((cfg.bonusContrib || 0) * tm),
      chainWeeks: f.chainWeeks || 0,
      level: level(), levelCap: cfg.levelCap || 10,
      levelStep: cfg.levelStep || 100000, shopBonus: cfg.levelShopBonus || 0
    };
  }

  // 交付当前步：查背包 → 扣料 → 贡献入账（走广缘）+ contribTotal 累加 → step+1；
  //   第 5 步交付完 → 终步额外 bonusContrib + chainWeeks++（跨周保留计数）+ done=true
  function chainDeliver() {
    var s = G.save;
    if (!s || !s.flags) return { ok: false, reason: "无存档" };
    var c = chainState();
    if (!c) return { ok: false, reason: "无存档" };
    if (c.done) return { ok: false, reason: "本周任务链已完成" };
    var cfg = (T().sect && T().sect.chain) || {};
    var tpl = (cfg.templates || [])[c.tpl] || [];
    var step = tpl[c.step];
    if (!step) return { ok: false, reason: "任务链数据异常" };
    var have = s.inv[step.item] || 0;
    if (have < step.qty) return { ok: false, reason: "材料不足（" + have + "/" + step.qty + "）", have: have };
    s.inv[step.item] = have - step.qty;
    if (s.inv[step.item] <= 0) delete s.inv[step.item];
    var tm = yuanMult();
    var gain = Math.floor(step.contrib * tm);
    s.sect.contrib += gain;
    var f = sectFlags();
    contribTotalAdd(gain);
    var last = c.step >= tpl.length - 1;
    var stepIdx = c.step;
    if (last) {
      var bonus = Math.floor((cfg.bonusContrib || 0) * tm);
      if (bonus) { s.sect.contrib += bonus; contribTotalAdd(bonus); gain += bonus; }
      c.done = true;
      f.chainWeeks = (f.chainWeeks || 0) + 1;
    } else {
      stepIdx = ++c.step;
    }
    var ch = {};
    ch[step.item] = -step.qty;
    ch.contrib = gain;
    G.flow("sect.chain", ch);
    G.saveNow();
    G.emit("sect:chain", { step: stepIdx, item: step.item, qty: step.qty, contrib: gain, done: !!c.done });
    return { ok: true, step: stepIdx, item: step.item, qty: step.qty, contrib: gain, done: !!c.done };
  }

  // 累计完成周数（纯读不建键：称号派生 codex.titles 用）
  function chainWeeks() {
    var s = G.save;
    return (s && s.flags && s.flags.sect && s.flags.sect.chainWeeks) || 0;
  }

  // 宗门等级（纯派生不落档，level 0=新档/老档恒等=丹铺乘区精确 1=零漂移）：
  //   floor(contribTotal / levelStep)，cap levelCap
  function level() {
    var s = G.save;
    if (!s || !s.flags || !s.flags.sect) return 0;
    var cfg = (T().sect && T().sect.chain) || {};
    var lv = Math.floor((s.flags.sect.contribTotal || 0) / (cfg.levelStep || 100000));
    return Math.min(cfg.levelCap || 10, lv);
  }

  function onSettle() {
    return dailyRoll() || {};
  }

  var api = {
    RICE_BUFF_MS: RICE_BUFF_MS, RICE_BUFF_MULT: RICE_BUFF_MULT,
    rank: rank, rankInfo: rankInfo, daily: daily,
    water: waterWalk, contribAdd: contribAdd, rankUp: rankUp,
    eatRice: eatRice, buffLeft: buffLeft,
    deliverableItems: deliverableItems, deliver: deliver,
    tradeItems: tradeItems, trade: trade,
    treasuryItems: treasuryItems, treasuryInfo: treasuryInfo, treasuryTrade: treasuryTrade,
    questList: questList, questInfo: questInfo, deliverQuest: deliverQuest,
    chainInfo: chainInfo, chainDeliver: chainDeliver, chainWeeks: chainWeeks, level: level,
    onSettle: onSettle
  };
  G.reg("sect", api);
  return api;
});
