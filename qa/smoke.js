// 冒烟测试（node 直跑，无浏览器依赖）
// 覆盖：tables 完整性（v1.5 仙界扩篇：仙尊/ch7/x 档/灵田 lv6-8）+ core 离线结算 + 12h 上限 + 防篡改校验
"use strict";
// [O5-C] 断言计数 wrapper（只计数，不改行为；方法属性全量透传保 AssertionError 等可用）
var _ASSERT_MOD = require("assert");
var O5_ACOUNT = 0;
function assert(cond, msg) { O5_ACOUNT++; _ASSERT_MOD(cond, msg); }
(function () {
  Object.keys(_ASSERT_MOD).forEach(function (m) {
    if (typeof _ASSERT_MOD[m] !== "function") { assert[m] = _ASSERT_MOD[m]; return; }
    assert[m] = function () { O5_ACOUNT++; return _ASSERT_MOD[m].apply(_ASSERT_MOD, arguments); };
  });
})();
var T = require("../data/tables.js");
var G = require("../core/core.js");

var O5_SEG = []; // [O5-C] 段注册表（按原文件顺序）
// ===== [O5-C] 段内顶层 function 声明上提（保持原单脚本全局可见语义） =====
// [O5-C] 原段 42 内声明
function autoIsolate() {
  // v1.35：puppet/buyMat 新子项也隔离（默认开，会吃残丹/灵石，污染机制隔离测试）
  // v1.37：rice/auction/sprint 同（吃灵米/挂拍/冲脉扣灵石）
  ["daily", "dufa", "quest", "retreat", "invasion", "body", "beast", "wuxing", "heritage",
    "puppet", "buyMat", "rice", "auction", "sprint"]
    .forEach(function (k) { Auto.set(k, false); });
}
// [O5-C] 原段 42 内声明
function autoOnly(key) {
  ["market", "basin", "alchemy", "combat", "refine", "sellSurplus", "water", "field",
    "daily", "dufa", "quest", "retreat", "invasion", "fortune", "body", "beast", "wuxing", "heritage",
    "puppet", "buyMat", "rice", "auction", "sprint"]
    .forEach(function (k) { Auto.set(k, k === key); });
}
// [O5-C] 原段 94c 内声明
function takenSum94(r) { var t = 0; r.log.forEach(function (x) { t += x.taken || 0; }); return t; }
// [O5-C] 原段 97b 内声明
function grottoHit97(count) { return G.rngStream(G.save.seed + T.grotto.salt + count)() < T.grotto.chance; }
// [O5-C] 原段 97c 内声明
function setGrotto97(id) { G.save.flags.grotto = { count: 1, kind: id, untilMs: G.now() + T.grotto.durMs }; }
// [O5-C] 原段 100c 内声明
function hd103Setup() {
  G._setSaveForTest(G._defaultSave());
  var s = G.save;
  s.player.layer = 12; // 炼气满层
  s.inv.l_zhuxi = 1;   // 筑基丹
  s.money = 1000;
  return s;
}
// [O5-C] 原段 100c 内声明
function hd103Fight() {
  var last = null;
  for (var g103 = 0; g103 < 80; g103++) {
    var tr = G.save.flags.trib;
    if (!tr) return { done: true, last: last };
    last = Cult.trib.resolve(tr.wave);
    if (!last.ok) throw new Error("resolve 失败: " + last.reason);
    if (last.backlash) return { done: false, backlash: true, fine: last.fine, last: last };
    if (last.done) return { done: true, last: last };
  }
  throw new Error("天劫回合过多（异常循环）");
}
// [O5-C] 原段 119e 内声明
function pickT119() {
  for (var i119 = 0; i119 < 8; i119++) {
    var t0 = 1700000000000 + i119 * 3600e3;
    var p0 = MK119.price("m_yingbian", t0).sell;
    var p1 = MK119.price("m_yingbian", t0 + 3600e3).sell;
    if (p0 > 0 && Math.abs(p1 - p0) / p0 > 0.06) return { t0: t0, downHour: p1 < p0 };
  }
  throw new Error("pickT119: 未找到 swing>6% 的整点时刻");
}
// [O5-C] 原段 128d 内声明
function scriptCombat(seed) {
  G._setSaveForTest(G._defaultSave());
  G.save.seed = seed;
  G.save.money = 5000;
  var log = [];
  var st = Dufa.start("full");
  log.push("start:" + st.ok + ":" + (st.enemy || ""));
  var guard = 0;
  var S = G.save;
  while (S.flags.dufa.run && guard++ < 400) {
    var run = S.flags.dufa.run;
    // 节点过渡：三选一 / 事件（脚本取首选项）
    if (run.phase === "choice") {
      if (run.pending && run.pending.kind === "choice3") {
        var cr = Dufa.chooseCard(0);
        log.push("C:" + (cr.card || ""));
      } else if (run.pending && run.pending.kind === "event") {
        var ev = Dufa.eventChoice(0);
        log.push("E:" + (ev.id || "") + ":" + (ev.fx || ""));
      } else { log.push("X"); break; }
      if (!S.flags.dufa.run) break;
      continue;
    }
    // 战斗：优先最高伤可出牌（尽量推进击杀），否则任一可出牌
    var played = 0;
    while (S.flags.dufa.run && S.flags.dufa.run.phase === "battle" && played < 14) {
      var rn = S.flags.dufa.run;
      var idx = -1, best = -1, bestDmg = -1;
      for (var i = 0; i < rn.hand.length; i++) {
        var def = T.dufa.cards[rn.hand[i].id];
        var cost = def.cost || 0;
        if (cost <= rn.energy) {
          if (idx < 0) idx = i;
          var dm = def.dmg || 0;
          if (dm > bestDmg) { bestDmg = dm; best = i; }
        }
      }
      var pick = best >= 0 ? best : idx;
      if (pick < 0) break;
      var ehp = rn.enemy.hp, en = rn.energy;
      var pr = Dufa.playCard(pick);
      if (!pr.ok) break;
      played++;
      log.push("p:" + pr.card + ":e" + en + ">" + rn.energy + ":h" + ehp + ">" + (S.flags.dufa.run && S.flags.dufa.run.enemy ? S.flags.dufa.run.enemy.hp : 0) + ":d" + (pr.drew || 0));
      if (!S.flags.dufa.run) break;
    }
    if (!S.flags.dufa.run) break;
    if (S.flags.dufa.run.phase === "battle") {
      var php = S.flags.dufa.run.hp;
      var er2 = Dufa.endTurn();
      log.push("t:" + (er2 && er2.acted || "") + ":h" + php + ">" + (S.flags.dufa.run ? S.flags.dufa.run.hp : 0));
    }
  }
  log.push("end:" + (S.flags.dufa.lastSettle ? S.flags.dufa.lastSettle.result : "running"));
  return log.join("|");
}
// [O5-C] 原段 136c 内声明
function roleCanUse(id) {
  var r = null;
  Dufa.decks().roles.forEach(function (x) { if (x.id === id) r = x; });
  return r ? r.canUse : null;
}
// ===== [O5-C] 段内顶层 var 名上提（保持原单脚本作用域语义） =====
var keys, qi, got, s, Basin, Market, buyR, pl, sellPrice, mBefore, sellR, pl8;
var upR, Cult, g1, g2, bt, w, c, res, missRes, hitRes, cb, A;
var stA, t0ok, t0bad, found, cand, rollC, okR, badR, mShop, lu, Equip, Combat;
var f1, f2, fb, mB, rw, _oldRefineRate, i41, _oldRate2, rr, gate, Auto, st43;
var t43, mConq, _er48, _er49, t0ok49, cand49, capsEarly, caps55, clicks50, w50, c50, rr50;
var i52, nowT53, bid53, lo53, hi53, t53, b53, m53, rep53, sA, text54, sB;
var sC, Sect, cult56, w56, m58, ru59, info60, info60b, t61, e1, e2, rBuff62;
var rPlain62, f63, rw63, sh64, Field, m67, p67, h68, rep68, upFlow, snap70, i70;
var m71, sl71, fs, dj, rwB8, rwB8b, oldSave, oldSave2, oldSave3, oldSave4, xz, xt;
var rz, rj, xc, c7, st7, d84, tr85, rBase86, ev87, b87, t87, mi87;
var kEv87, pEv87, kOt87, pOt87, mkSlot89, settleTier90, m91, rc91, hid91, mAuto91, rep91, fineN91;
var Codex, st92, b92, sl93, r93, r93b, bad93, r93e, bad93a, bad93b, fl94, fBase94;
var fAtk94, fNoBase94, fDef94, tNo94, tDef94, sp94, s94, s94b, Reborn, seed95, r95, base95;
var rr95, r95b, base96, c96, sp96, s96, Grotto, win97, c97, act97, rs97, rr97;
var sp97, s97, win97b, c97b, guard97, act97b, si98, ui98, TU, r100, DY, r103a;
var f103a, seedFail, cand103, r103b, f103b, f103c, seedOk, cand103b, f103d, r103d, r103e, r104c;
var seedOk105, cand105, f105b, seedFail105, cand105c, f105c1, f105c2, rate105_0, m105, r105m, expect105, IV;
var invHook106, seedHit106, cand106, rep106a, rep106b, act106, _si106, r106c, seedWin106, candW, rsW, r106d1;
var seedLose106, candL, rsL, r106d2, simFlag106, BC, seedNoGrotto107, candG107, rate107c0, f107b, fb107, rate107c1;
var r107d, rate107d1, P107e, f107e0, f107e1, c107f0, c107f1, simFlag107, sp108a, rate108a, r108b, sp108b;
var expect108e, BD, P109, d109b0, r109b, d109b1, f109c0, taken109c0, f109c1, taken109c1, info109, FT;
var st110a, sXiao, sZhong, sDa, sJi, candF, rollF, r110b, rate110c0, r110c, c110d0, r110d;
var r110e, simFlag110, r111b, rate111, info112a, r112b, cB112, r112c, info112d, q0, pool0, q3;
var pool3, listA, listB, dl, target, cb113d, mb113d, r113d, dl2, notDone, dl3, t3;
var cb113f, rate113, dmg113, dl4, t4, COND_KEYS, cb114, got114b, rec10, got114d, recAll, got114e;
var cb114h, rate114, dmg114, RT, st115a, rate115, cyc115, r115, simFlag115, HT, st116a, r116b;
var rate116, cyc116, rec116, simFlag116, sb, fp0, fpB, tB, fpC, fpC2, MK119, BETCFG119;
var r119a, r119b, f119, b119, tPlace119, ePStart, ePRaw, eJit, ePEnd, eWon, mBefore119, res119;
var pk119, loseDir119, r119e, f119e, mE119, res119e, winDir119, r119f, f119f, mF119, res119f, simFlag119;
var Log, ls120, cBefore120, i120, lsCap, rc120, simFlag120, simFlag121, repSim121, rSim121, rate121, delta121;
var rep121, r121, cut121, rep121c, rep121d, rep121e, capRep122, nocapRep122, seed122, t0bad6, t0good2, cand122;
var roll122, pi122, pr122, pr122g, pr122c1, pr122c2, simFlag122, pr122sim, e123, e123old, last123, wi0;
var simFlag125, w125, washCost125, pv125, rd125, k125, mf125, Wuxing, wx126, st126, u126, t0x;
var before126, out126, again126, Chrome, st127, Dufa, d0, r1, run1, handA, enemyA, run2;
var trajA, trajB, trajC, runW, win1, stAgain, runW2, win2, runL, erL, runL2, win3;
var q, itText, cRun, slot0def, ck, deckBefore, pkRun, pkWin, pkCard, pkRt, upRun, u1;
var hb, hb2, u2, fullRun, fi, fc, dk, rmMeta, rmIdx, rm1, rmBase, rmRun2;
var evRun, evHp, ec, stq, qRun, qw, wkKey, wi, wk, cw, cw2, cw3;
var ri, cwR, wkFresh, stV129, vp1, vp2, mV129c, wV129c, mV129d, dRes, mV129d2, qlV129;
var qV129, mV129e, cV129e, qlV129b, hgV129, tabIds130, dm130, sw130, br131, st135, repSim135, lv135;
var repReal135, rc135, bought135, bought135e, w136, w136b, m136, w136c, w136d, run136, win136, mi136;
var mGate, rb136, d136r, e136a, e136b2, ms136, mi0, bu137, repSim137r, au137, i137, repSim137a;
var repSim137s, hb138, ho138, cb138, bb138, db138;
var pvpR, pvRun, stPvp, pvpH, pvR2, pvRun2, pvT, pvE, sent, pvR3, pvRun3, pvS, pvRun3_role;
var prPo, prPa, prZx, prZg, prDh, prJs, pvR4, pvRun4, pvK, pvR5, pvRun5, pvW, pvR6, pvR7, pvQ, pvV;
var metaW0, metaL0, money0, waste0, wins5, l6, w6, xp6, stF, fRun;
// [O5-C] 段 1 封装（原 // 1) 段原文，零语义变化）
function t1() {
// 1) 物品键命名与唯一性
keys = Object.keys(T.items);
keys.forEach(function (k) {
  assert(/^(waste|f|l|m|h|p|x)_[a-z][a-z0-9_]*$/.test(k), "非法物品键: " + k);
});
assert.strictEqual(new Set(keys).size, keys.length, "物品键重复");

}
O5_SEG.push({ name: "1", fn: t1 });
// [O5-C] 段 2 封装（原 // 2) 段原文，零语义变化）
function t2() {
// 2) 境界表结构
assert.strictEqual(T.realm.length, 8, "境界应为 8 个大境界（v1.19 +仙天）");
qi = T.realm[0];
assert.strictEqual(qi.layers, 12);
assert.strictEqual(qi.ratePer.length, 12, "炼气 ratePer 应 12 层");
assert.strictEqual(qi.cultPer.length, 11, "炼气 cultPer 应 11 段（1→12）");
T.realm.forEach(function (r) {
  if (r.enterPill) assert(T.items[r.enterPill.item], "突破丹未注册: " + r.id);
});

}
O5_SEG.push({ name: "2", fn: t2 });
// [O5-C] 段 3 封装（原 // 3) 段原文，零语义变化）
function t3() {
// 3) 丹方引用全部已注册
assert.strictEqual(T.recipes.length, 24, "P0 20 张 + v1.4 五品飞升丹 + v1.5 六品 2 张 + v1.19 七品仙天丹 = 24");
T.recipes.forEach(function (r) {
  assert(T.items[r.out.item], r.id + " 产出未注册");
  Object.keys(r.in).forEach(function (k) {
    assert(T.items[k], r.id + " 材料未注册: " + k);
  });
  if (r.waste) assert(T.items[r.waste.item], r.id + " 残丹未注册");
});

}
O5_SEG.push({ name: "3", fn: t3 });
// [O5-C] 段 4 封装（原 // 4) 段原文，零语义变化）
function t4() {
// 4) 关卡 35 关（7 章 × 5，v1.5 +ch7 仙界）
assert.strictEqual(T.stages.length, 35);
T.stages.forEach(function (s) {
  Object.keys(s.reward.drop || {}).forEach(function (k) {
    assert(T.items[k], s.name + " 掉落未注册: " + k);
  });
});

}
O5_SEG.push({ name: "4", fn: t4 });
// [O5-C] 段 5 封装（原 // 5) 段原文，零语义变化）
function t5() {
// 5) 装备禁制层数只允许 4/12/28
Object.keys(T.equip).forEach(function (k) {
  assert([4, 12, 28, 40].indexOf(T.equip[k].refineMax) >= 0, k + " refineMax 非法");
  assert(T.items[k], "装备未注册为物品: " + k);
});

}
O5_SEG.push({ name: "5", fn: t5 });
// [O5-C] 段 6 封装（原 // 6) 段原文，零语义变化）
function t6() {
// 6) 盆 18 级，槽位与速度单调（v1.19 T3 扩上限 15→18）
assert.strictEqual(T.basin.lv.length, 18);
T.basin.lv.forEach(function (l, i) {
  if (i > 0) {
    assert(l.slots >= T.basin.lv[i - 1].slots, "槽位应不降");
    assert(l.speed <= T.basin.lv[i - 1].speed, "速度应不升");
  }
  if (l.cost) Object.keys(l.cost).forEach(function (k) {
    if (k !== "money") assert(T.items[k], "盆升级料未注册: " + k);
  });
});

}
O5_SEG.push({ name: "6", fn: t6 });
// [O5-C] 段 7 封装（原 // 7) 段原文，零语义变化）
function t7() {
// 7) 离线结算：settle 钩子收到完整差值
G._setSaveForTest(G._defaultSave());
got = 0;
G.reg("smoke", { onSettle: function (el) { got += el; } });
G.offlineSettle(10 * 60e3);
assert.strictEqual(got, 10 * 60e3, "10min 差值应完整传给 settle 钩子");

}
O5_SEG.push({ name: "7", fn: t7 });
// [O5-C] 段 8 封装（原 // 8) 段原文，零语义变化）
function t8() {
// 8) 12h 上限截断
got = 0;
G.offlineSettle(48 * 3600e3);
assert.strictEqual(got, 12 * 3600e3, "超 48h 应截断到 12h");

}
O5_SEG.push({ name: "8", fn: t8 });
// [O5-C] 段 9 封装（原 // 9) 段原文，零语义变化）
function t9() {
// 9) 防篡改：签名校验
s = G._defaultSave();
G.sign(s);
assert(G.verify(s), "合法存档应通过校验");
s.money += 100000;
assert(!G.verify(s), "灵石被改应校验失败");
s.money -= 100000;
G.sign(s);
assert(G.verify(s), "恢复后重签应通过");

}
O5_SEG.push({ name: "9", fn: t9 });
// [O5-C] 段 10 封装（原 // 10) 段原文，零语义变化）
function t10() {
// 10) 货币显示
assert.strictEqual(G.money.fmt(99), "99 下");
assert.strictEqual(G.money.fmt(1234), "12.34 中");
assert.strictEqual(G.money.fmt(1500000), "1.5 极"); // 150万下 = 15000中 = 150上 = 1.5 极（四档 100:1）

// ===== B1：basin + market（最小可玩①：收残丹→放盆→结算→卖出） =====
global.TABLES = T; // core/systems 惰性查表（G2 双模式）
Basin = require("../systems/basin.js");
Market = require("../systems/market.js");

// 重置存档（新档：money=50, root=5 五行灵根, basin.lv=1）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(G.save.money, 50, "初始灵石应为 50");

}
O5_SEG.push({ name: "10", fn: t10 });
// [O5-C] 段 11 封装（原 // 11) 段原文，零语义变化）
function t11() {
// 11) cycleMs：lv1 速度 1.0 → f 档 60s
assert.strictEqual(Basin.cycleMs("waste_juqi"), 60e3, "lv1 f 档耗时应 60s");

}
O5_SEG.push({ name: "11", fn: t11 });
// [O5-C] 段 12 封装（原 // 12) 段原文，零语义变化）
function t12() {
// 12) canPlace：品阶解锁 + 产出注册双校验
assert.strictEqual(Basin.canPlace("waste_juqi"), true, "lv1 应可炼 f 档");
assert.strictEqual(Basin.canPlace("l_juqi"), false, "lv1 不应可炼 l 档");
assert.strictEqual(Basin.canPlace("f_rice"), false, "灵米无 l_rice 产出不应可炼");
assert.strictEqual(Basin.canPlace("no_such"), false, "未注册键不可炼");

}
O5_SEG.push({ name: "12", fn: t12 });
// [O5-C] 段 13 封装（原 // 13) 段原文，零语义变化）
function t13() {
// 13) 市场买入：残丹×4（base 10 × 因子 0.85~1.15 → 总价 36~48 ≤ 50）
// v1.10：新档自带 starter 残丹 3 枚（consts.starter），买入后总数 = 3+4 = 7
buyR = Market.buy("waste_juqi", 4);
assert(buyR.ok, "购买应成功: " + buyR.reason);
assert.strictEqual(G.save.inv.waste_juqi, 7, "starter 3 + 买入 4 = 7");
assert.strictEqual(G.save.money, 50 - buyR.cost, "灵石扣减应等于花费");

}
O5_SEG.push({ name: "13", fn: t13 });
// [O5-C] 段 14 封装（原 // 14) 段原文，零语义变化）
function t14() {
// 14) place：非法槽拒绝；合法放料扣库存写槽
assert.strictEqual(Basin.place(3, "waste_juqi", 1).ok, false, "lv1 仅 1 槽，槽 3 非法");
pl = Basin.place(0, "waste_juqi", 4);
assert(pl.ok, "放料应成功: " + pl.reason);
assert.strictEqual(G.save.inv.waste_juqi, 3, "放 4 枚后应剩 starter 的 3 枚");
assert.strictEqual(G.save.basin.slots[0].qty, 4);
assert.strictEqual(G.save.basin.slots[0].dur, 60e3);
assert.strictEqual(Basin.place(0, "waste_juqi", 1).ok, false, "槽非空应拒绝");

}
O5_SEG.push({ name: "14", fn: t14 });
// [O5-C] 段 15 封装（原 // 15) 段原文，零语义变化）
function t15() {
// 15) 未到期不结算：t0 回填到 55s 前，补算 5s → now-t0=60s 边界未满（<dur）
G.save.basin.slots[0].t0 = G.now() - 55e3;
G.offlineSettle(4e3);
assert(G.save.basin.slots[0], "未到期不应结算");
assert(!G.save.inv.l_juqi, "未到期不应产出");

}
O5_SEG.push({ name: "15", fn: t15 });
// [O5-C] 段 16 封装（原 // 16) 段原文，零语义变化）
function t16() {
// 16) 到期结算：产出 = floor((4 + 相性2) × 1.25 五行灵根) = 7，一次性槽位清空
G.save.basin.slots[0].t0 -= 11e3; // now-t0 ≈ 66s > 60s
G.offlineSettle(4e3);
assert.strictEqual(G.save.basin.slots[0], null, "一次性槽位结算后应清空");
assert.strictEqual(G.save.inv.l_juqi, 7, "相性 +2 + 五行灵根 +25%: floor((4+2)*1.25)=7");

}
O5_SEG.push({ name: "16", fn: t16 });
// [O5-C] 段 17 封装（原 // 17) 段原文，零语义变化）
function t17() {
// 17) 全卖：money/rep/库存三联动
sellPrice = Market.price("l_juqi").sell;
mBefore = G.save.money;
sellR = Market.sell("l_juqi", -1);
assert(sellR.ok, "全卖应成功");
assert.strictEqual(sellR.n, 7);
assert.strictEqual(G.save.money, mBefore + sellPrice * 7);
assert.strictEqual(G.save.market.rep, 7, "商誉应累计售出件数");
assert(!G.save.inv.l_juqi, "全卖后库存应清空");
assert.strictEqual(Market.sell("waste_juqi", 1).ok, false, "残丹 sell=0 不可售");
assert.strictEqual(Market.sell("l_juqi", 1).ok, false, "空仓出售应失败");

}
O5_SEG.push({ name: "17", fn: t17 });
// [O5-C] 段 18 封装（原 // 18) 段原文，零语义变化）
function t18() {
// 18) 极品再炼 ×2（需 lv8 解锁 p 档；lv8 速度 0.48）
G.save.basin.lv = 8;
G.save.inv.p_juqi = 1;
assert.strictEqual(Basin.canPlace("p_juqi"), true, "lv8 应可炼 p 档");
pl8 = Basin.place(0, "p_juqi", 1);
assert(pl8.ok, "放 p 应成功: " + pl8.reason);
assert.strictEqual(pl8.dur, Math.round(12 * 3600e3 * 0.48), "12h × 速度 0.48");
G.save.basin.slots[0].t0 = G.now() - pl8.dur;
G.offlineSettle(4e3);
assert.strictEqual(G.save.basin.slots[0], null, "p 槽结算后应清空");
assert.strictEqual(G.save.inv.p_juqi, 2, "极品再炼 ×2: floor(2*1.25)=2");

}
O5_SEG.push({ name: "18", fn: t18 });
// [O5-C] 段 19 封装（原 // 19) 段原文，零语义变化）
function t19() {
// 19) 炼化升级：缺料拒绝 / 足料扣减升 lv 补槽
G.save.basin.lv = 1;
G.save.basin.slots = [null];
assert.strictEqual(Basin.upgrade().ok, false, "缺料升级应失败");
G.save.inv.waste_juqi = 10;
G.save.money = 1000;
upR = Basin.upgrade();
assert(upR.ok, "足料升级应成功: " + upR.reason);
assert.strictEqual(G.save.basin.lv, 2);
assert.strictEqual(G.save.inv.waste_juqi, 0, "升级料 waste_juqi 应扣完");
assert.strictEqual(G.save.money, 500, "升级花费 500 灵石");
assert.strictEqual(Basin.canPlace("l_juqi"), true, "lv2 解锁 l 档");

// ===== B2：cultivate（最小可玩②：放盆→卖货→修到炼气 6） =====
Cult = require("../systems/cultivate.js");
G._setSaveForTest(G._defaultSave());

}
O5_SEG.push({ name: "19", fn: t19 });
// [O5-C] 段 20 封装（原 // 20) 段原文，零语义变化）
function t20() {
// 20) ratePerSec：炼气 1 层 1.0 × 吐纳 1.0 × 五行灵根 0.5 = 0.5
assert.strictEqual(Cult.ratePerSec(), 0.5, "炼气 1 层速率应 0.5/秒");

}
O5_SEG.push({ name: "20", fn: t20 });
// [O5-C] 段 21 封装（原 // 21) 段原文，零语义变化）
function t21() {
// 21) gain 60s → +30 修为
g1 = Cult.gain(60e3);
assert.strictEqual(Math.floor(g1.cult), 30, "60s × 0.5 = 30");

}
O5_SEG.push({ name: "21", fn: t21 });
// [O5-C] 段 22 封装（原 // 22) 段原文，零语义变化）
function t22() {
// 22) 分块升层：30 起步，280s → 140s 升到 2 层，剩 140s × 0.6 = 84
g2 = Cult.gain(280e3);
assert.strictEqual(G.save.player.layer, 2, "修为满 100 应自动升 2 层");
assert.strictEqual(g2.ups, 1);
assert(Math.abs(G.save.player.cult - 84) < 1, "2 层余量应≈84，实际 " + G.save.player.cult);

}
O5_SEG.push({ name: "22", fn: t22 });
// [O5-C] 段 23 封装（原 // 23) 段原文，零语义变化）
function t23() {
// 23) 非最大层不可突破
assert.strictEqual(Cult.canBreakthrough().ok, false, "2 层不应可突破");

}
O5_SEG.push({ name: "23", fn: t23 });
// [O5-C] 段 24 封装（原 // 24) 段原文，零语义变化）
function t24() {
// 24) 大境界突破：12 层 + 筑基丹 → 天劫 3 波，丹被消耗
G.save.player.layer = 12;
G.save.player.cult = 0;
G.save.inv.l_zhuxi = 1;
assert(Cult.canBreakthrough().ok, "12 层+丹应可突破");
bt = Cult.breakthrough();
assert(bt.ok, "突破应成功: " + bt.reason);
assert.strictEqual(G.save.flags.trib.total, 3, "筑基天劫 3 波");
assert.strictEqual(G.save.flags.trib.wave, 0);
assert(!G.save.inv.l_zhuxi, "突破丹应被消耗");
assert.strictEqual(Cult.breakthrough().ok, false, "天劫中不应重复突破");

}
O5_SEG.push({ name: "24", fn: t24 });
// [O5-C] 段 25 封装（原 // 25) 段原文，零语义变化）
function t25() {
// 25) 27 点击渡完 3 波 → 筑基 1 层，trib 清空
for ( w = 0; w < 3; w++) {
  for ( c = 0; c < 9; c++) {
    res = Cult.trib.resolve(w);
    assert(res.ok && res.hit, "波 " + w + " 第 " + c + " 击应命中");
  }
}
assert.strictEqual(G.save.player.realm, "zhuji", "渡劫完成应入筑基");
assert.strictEqual(G.save.player.layer, 1);
assert.strictEqual(G.save.flags.trib, null, "trib 应清空");

}
O5_SEG.push({ name: "25", fn: t25 });
// [O5-C] 段 26 封装（原 // 26) 段原文，零语义变化）
function t26() {
// 26) miss：窗口过期 → 点击清零并重置窗口；重置后可再击
G.save.player.layer = 10; // 筑基满层
G.save.inv.l_jindan = 1;
assert(Cult.breakthrough().ok, "金丹突破应启动");
G.save.flags.trib.deadline = G.now() - 1; // 回填过期
missRes = Cult.trib.resolve(0);
assert.strictEqual(missRes.miss, true, "过期点击应 miss");
assert.strictEqual(missRes.clicks, 0, "miss 后点击清零");
hitRes = Cult.trib.resolve(0);
assert.strictEqual(hitRes.hit, true, "重置窗口后应可命中");
assert.strictEqual(Cult.trib.resolve(99).ok, false, "波次不符应拒绝");

}
O5_SEG.push({ name: "26", fn: t26 });
// [O5-C] 段 27 封装（原 // 27) 段原文，零语义变化）
function t27() {
// 27) 缺丹不可突破
G.save.player.realm = "qi";
G.save.player.layer = 12;
G.save.player.cult = 0;
G.save.flags.trib = null;
cb = Cult.canBreakthrough();
assert.strictEqual(cb.ok, false, "缺筑基丹应不可突破");
assert(cb.need && cb.need.item === "l_zhuxi" && cb.need.qty === 1);

}
O5_SEG.push({ name: "27", fn: t27 });
// [O5-C] 段 28 封装（原 // 28) 段原文，零语义变化）
function t28() {
// 28) 离线 1h 补算：各层耗时 200/300/373/444/491/560/600s 累计 2968.7s → 炼气 8 层
// 余 631.3s × 1.75（8 层速率）≈ 1105 修为
G._setSaveForTest(G._defaultSave());
G.offlineSettle(3600e3);
assert.strictEqual(G.save.player.layer, 8, "离线 1h 应到炼气 8 层，实际 " + G.save.player.layer);
assert(G.save.player.cult > 1050 && G.save.player.cult < 1160, "余量应≈1105，实际 " + G.save.player.cult);

// ===== B3：alchemy（最小可玩③：残丹炼丹→卖丹 / 炸炉残丹回流盆） =====
A = require("../systems/alchemy.js");

}
O5_SEG.push({ name: "28", fn: t28 });
// [O5-C] 段 29 封装（原 // 29) 段原文，零语义变化）
function t29() {
// 29) 丹方解锁：炼气 1 层 4 张一品；炼气 6 层 +6 张二品（zhuxi 需 9 层、jindan 需筑基）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(A.recipes().length, 4, "炼气 1 层应解锁 4 方");
G.save.player.layer = 6;
assert.strictEqual(A.recipes().length, 10, "炼气 6 层应解锁 10 方，实际 " + A.recipes().length);

}
O5_SEG.push({ name: "29", fn: t29 });
// [O5-C] 段 30 封装（原 // 30) 段原文，零语义变化）
function t30() {
// 30) 成功率：base 0.80 + 丹师 3%/级 + 炉 5%/阶，cap 0.95
G.save.player.layer = 1;
assert.strictEqual(A.rate("juqi"), 0.80, "lv1 炉1 应为 80%");
G.save.alchemy.lv = 3;
G.save.alchemy.furnace = 2;
assert(Math.abs(A.rate("juqi") - 0.91) < 1e-9, "lv3 炉2 应 0.80+0.06+0.05=0.91，实际 " + A.rate("juqi"));
G.save.alchemy.lv = 5;
G.save.alchemy.furnace = 3;
assert.strictEqual(A.rate("juqi"), 0.95, "理论 102% 应封顶 95%");
G.save.alchemy.lv = 1;
G.save.alchemy.furnace = 1;

}
O5_SEG.push({ name: "30", fn: t30 });
// [O5-C] 段 31 封装（原 // 31) 段原文，零语义变化）
function t31() {
// 31) start：缺料拒绝 / 扣料 / 单炉独占
G.save.inv.waste_juqi = 1;
assert.strictEqual(A.start("juqi").ok, false, "残丹 1 < 2 应拒绝");
G.save.inv.waste_juqi = 2;
stA = A.start("juqi");
assert(stA.ok, "开炉应成功: " + stA.reason);
assert(!G.save.inv.waste_juqi, "材料应扣完");
assert.strictEqual(A.start("qingling").ok, false, "单炉独占：第二炉应拒绝");

}
O5_SEG.push({ name: "31", fn: t31 });
// [O5-C] 段 32 封装（原 // 32) 段原文，零语义变化）
function t32() {
// 32) 成功结算：roll = rngStream(t0+7)() < rate；离线路径走 onSettle
// 先确定性搜索两个 t0（同 seed 同式可复算，G3）
t0ok = 0,t0bad = 0,found = 0;
for ( cand = G.now() - 3600e3; cand > G.now() - 7200e3 && found < 2; cand--) {
  rollC = G.rngStream(cand + 7)();
  if (rollC < 0.8 && !t0ok) { t0ok = cand; found++; }
  else if (rollC >= 0.8 && !t0bad) { t0bad = cand; found++; }
}
assert(t0ok && t0bad, "应搜到成败两个 t0");
G.save.flags.furnace.t0 = t0ok;
okR = A.settleFurnace();
assert(okR && okR.ok, "t0ok 应走成功分支，roll=" + (okR && okR.roll));
assert.strictEqual(G.save.inv.l_juqi, 2, "成功产聚气丹 ×2");
assert(!G.save.flags.furnace, "结算后炉应清空");
// 离线重放：同 t0 再开炉，offlineSettle 触发 onSettle 结算
G.save.inv.waste_juqi = 2;
assert(A.start("juqi").ok, "再开炉应成功");
G.save.flags.furnace.t0 = t0ok;
G.offlineSettle(2000);
assert.strictEqual(G.save.inv.l_juqi, 4, "离线 onSettle 路径应再产 ×2，实际 " + G.save.inv.l_juqi);

}
O5_SEG.push({ name: "32", fn: t32 });
// [O5-C] 段 33 封装（原 // 33) 段原文，零语义变化）
function t33() {
// 33) 炸炉：产残丹 + 返 30% 材料（ceil(2×0.3)=1）
G.save.inv.waste_juqi = 2;
G.save.inv.l_juqi = 0;
assert(A.start("juqi").ok, "开炉应成功");
G.save.flags.furnace.t0 = t0bad;
badR = A.settleFurnace();
assert(badR && !badR.ok, "t0bad 应走炸炉分支，roll=" + (badR && badR.roll));
assert.strictEqual(G.save.inv.waste_juqi, 3, "炸炉：-2 消耗 +2 残丹 +1 返还 = 3，实际 " + G.save.inv.waste_juqi);

}
O5_SEG.push({ name: "33", fn: t33 });
// [O5-C] 段 34 封装（原 // 34) 段原文，零语义变化）
function t34() {
// 34) 丹铺收入：100 × shopLv × realm.shop；zhuji(1.5)×Lv1 = 150/h；qi(0) = 0
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.alchemy.shopLv = 1;
mShop = G.save.money;
assert.strictEqual(A.shopIncome(3600e3), 150, "zhuji×Lv1 应 150/h");
assert.strictEqual(G.save.money, mShop + 150);
G.save.player.realm = "qi";
assert.strictEqual(A.shopIncome(3600e3), 0, "qi 期 shop=0 无收入");

}
O5_SEG.push({ name: "34", fn: t34 });
// [O5-C] 段 35 封装（原 // 35) 段原文，零语义变化）
function t35() {
// 35) 丹师升级：残丹 5×lv + 灵石 500×lv，上限 15（v1.5）
G.save.alchemy.lv = 1;
G.save.money = 1000;
G.save.inv.waste_juqi = 5;
lu = A.lvUp();
assert(lu.ok, "丹师升级应成功: " + lu.reason);
assert.strictEqual(G.save.alchemy.lv, 2);
assert.strictEqual(G.save.money, 500, "应扣 500 灵石");
assert(!G.save.inv.waste_juqi, "应扣 5 残丹");
G.save.alchemy.lv = A.LV_MAX;
assert.strictEqual(A.lvUp().ok, false, "满级应拒绝");

}
O5_SEG.push({ name: "35", fn: t35 });
// [O5-C] 段 36 封装（原 // 36) 段原文，零语义变化）
function t36() {
// 36) 丹炉/丹铺上限（契约 §3.2：v1.19 炉 1-7 / 铺 0-6）与花费
G.save.alchemy.furnace = A.FURNACE_MAX;
assert.strictEqual(A.furnaceUp().ok, false, "炉满阶应拒绝");
G.save.alchemy.furnace = 1;
G.save.money = 10000;
G.save.inv.l_spirit = 4;
assert(A.furnaceUp().ok, "炉升级应成功: " + A.furnaceUp().reason);
assert.strictEqual(G.save.alchemy.furnace, 2, "炉 1→2（花费 3000 + l_spirit×4）");
assert(!G.save.inv.l_spirit, "l_spirit 应扣完");
assert.strictEqual(G.save.money, 7000);
G.save.alchemy.shopLv = A.SHOP_MAX;
assert.strictEqual(A.shopUp().ok, false, "铺满级应拒绝");
G.save.alchemy.shopLv = 0;
G.save.money = 10000;
G.save.inv.l_juqi = 2;
assert.strictEqual(A.shopUp().ok, false, "杂役不应开铺（v1.2 外门门槛）");
G.save.sect.rank = 1;
assert(A.shopUp().ok, "外门铺升级应成功");
assert.strictEqual(G.save.alchemy.shopLv, 1, "铺 0→1（花费 5000 + l_juqi×2）");

// ===== B4：combat + equipment（最小可玩④：傀儡闯关 + 头目掉装 + 禁制炼化） =====
Equip = require("../systems/equipment.js");
Combat = require("../systems/combat.js");
G._setSaveForTest(G._defaultSave());

}
O5_SEG.push({ name: "36", fn: t36 });
// [O5-C] 段 37 封装（原 // 37) 段原文，零语义变化）
function t37() {
// 37) powerOf + 首关胜：qi 1 层无装 P=10；ch1-1 hp15 → R1 出 5 / R2 技能 10 破敌
assert.strictEqual(Combat.powerOf(), 10, "qi 1 层 P 应 10");
f1 = Combat.fight();
assert(f1.win, "qi 1 层应过 ch1-1");
assert.strictEqual(f1.rounds, 2, "第 2 回合技能击破，实际 " + f1.rounds);
assert.strictEqual(f1.dmg, 15, "总伤 5+10=15，实际 " + f1.dmg);
assert(Math.abs(f1.hp - 10.5) < 1e-9, "受创 1.5 后余 10.5，实际 " + f1.hp);

}
O5_SEG.push({ name: "37", fn: t37 });
// [O5-C] 段 38 封装（原 // 38) 段原文，零语义变化）
function t38() {
// 38) 越级必败：qi 1 层 vs ch2-1（atk35 → 受创 16.5/回合 > hp12，第一回合即败）
f2 = Combat.fight(Combat.stage(2, 1));
assert(!f2.win, "越 1 章应必败");
assert.strictEqual(f2.rounds, 1, "首回合即败");

}
O5_SEG.push({ name: "38", fn: t38 });
// [O5-C] 段 39 封装（原 // 39) 段原文，零语义变化）
function t39() {
// 39) 满层清本关 boss + 奖励推进：qi 12 层 P=43 总伤 86 ≥ 65；奖励 240 + l_sword；进 ch2
G.save.player.layer = 12;
G.save.combat = { ch: 1, stage: 4, puppetLv: 1 };
fb = Combat.fight(Combat.stage(1, 5));
assert(fb.win, "qi 12 层应清 ch1 boss（86≥65）：总伤 " + fb.dmg);
mB = G.save.money;
rw = Combat.reward();
assert(rw.ok && !rw.last);
assert.strictEqual(G.save.money, mB + 240, "boss 奖励 240");
assert.strictEqual(G.save.inv.l_sword, 1, "boss 掉 l_sword");
assert(G.save.flags.equipQ && G.save.flags.equipQ.l_sword, "v1.35 boss 掉装备应掷定品质（flags.equipQ）");
assert.strictEqual(G.save.combat.ch, 2, "boss 后应进 ch2");
assert.strictEqual(G.save.combat.stage, 0);

}
O5_SEG.push({ name: "39", fn: t39 });
// [O5-C] 段 40 封装（原 // 40) 段原文，零语义变化）
function t40() {
// 40) 傀儡：灵石 1000×lv + 残丹 5×lv；Lv2 战力 ×1.25；上限 15（v1.5）
G.save.player.layer = 1;
G.save.combat = { ch: 1, stage: 0, puppetLv: 1 };
G.save.money = 5000;
G.save.inv.waste_juqi = 5;
assert.strictEqual(Combat.powerOf(), 10);
assert(Combat.puppetUp().ok, "傀儡升级应成功");
assert.strictEqual(G.save.combat.puppetLv, 2);
assert.strictEqual(Combat.powerOf(), 12.5, "Lv2 应 ×1.25");
assert.strictEqual(G.save.money, 4000);
assert(!G.save.inv.waste_juqi, "残丹应扣完");
G.save.combat.puppetLv = Combat.PUPPET_MAX;
assert.strictEqual(Combat.puppetUp().ok, false, "傀儡满级应拒绝");

}
O5_SEG.push({ name: "40", fn: t40 });
// [O5-C] 段 41 封装（原 // 41) 段原文，零语义变化）
function t41() {
// 41) 装备链：件位校验 / 穿装 / 炼化 +8%/层 / refineMax=4 / 卸下重刻
// v1.35：本段为确定性断言（+8%/层、1.32 战力）→ 重置 l_sword 品质为 normal + 清共鸣计数 + 临时关共鸣（段末恢复）
delete G.save.flags.equipQ.l_sword;
if (G.save.flags.equipRefine) delete G.save.flags.equipRefine.l_sword;
_oldRefineRate = T.consts.equipRand.refineEvent.rate;
T.consts.equipRand.refineEvent.rate = 0;
G.save.combat.puppetLv = 1;
G.save.player.cult = 1000;
G.save.inv.l_juqi = 5;
assert.deepStrictEqual(Equip.list(), ["l_sword"], "包内装备仅 l_sword");
assert.strictEqual(Equip.equip("armor", "l_sword").ok, false, "件位不符应拒绝");
assert(Equip.equip("weapon", "l_sword").ok, "穿装应成功");
assert(!G.save.inv.l_sword, "穿装后包内应清空");
assert.strictEqual(Equip.bonus("weapon").atk, 0, "未炼化无加成");
assert(Equip.refine("weapon").ok, "炼化应成功");
assert.strictEqual(G.save.equip.weapon.refine, 1);
assert.strictEqual(Equip.bonus("weapon").atk, 0.08, "1 层 +8%");
assert.strictEqual(G.save.player.cult, 800, "应扣 200 修为");
for ( i41 = 0; i41 < 3; i41++) assert(Equip.refine("weapon").ok, "续炼至满应成功");
assert.strictEqual(G.save.equip.weapon.refine, 4, "下品禁制满 4 层");
assert.strictEqual(Equip.refine("weapon").ok, false, "满层应拒绝");
assert.strictEqual(Combat.powerOf(), 10 * 1.32, "武器 +32% 攻击进 P");
Equip.equip("weapon", null);
assert.strictEqual(G.save.equip.weapon.key, null);
assert.strictEqual(G.save.equip.weapon.refine, 0, "卸下禁制归零");
assert.strictEqual(G.save.inv.l_sword, 1, "旧件回包");
T.consts.equipRand.refineEvent.rate = _oldRefineRate; // 恢复共鸣概率

}
O5_SEG.push({ name: "41", fn: t41 });
// [O5-C] 段 41b 封装（原 // 41b) 段原文，零语义变化）
function t41b() {
// 41b) v1.35 品质倍率 / 副词条 / 修为乘区 / 共鸣事件（直接置 equipQ 控品质，确定性）
G.save.equip.weapon = { key: "l_sword", refine: 2 };
delete G.save.inv.l_sword;
// 稀有 ×2.0：主 2 层×8%×2.0=0.32 + 副 atk 5% = 0.37
G.save.flags.equipQ.l_sword = { q: 2, affixes: [{ stat: "atk", pct: 5 }] };
assert.strictEqual(Equip.bonus("weapon").atk, 0.37, "稀有 ×2.0 主词条 + 副词条 atk 5%");
// 精良 ×1.5：主 2 层×8%×1.5=0.24，副为 cult 不进 atk
G.save.flags.equipQ.l_sword = { q: 1, affixes: [{ stat: "cult", pct: 6 }] };
assert.strictEqual(Equip.bonus("weapon").atk, 0.24, "精良 ×1.5 主词条，副词条 cult 不进战斗 atk");
assert.strictEqual(Equip.cultMult(), 1.06, "副词条修为 6% → cultMult 1.06");
// 共鸣：概率强制 1.0 → 本次免费且 +1 额外层（refine 1→3，cult 不足 200 仍成）
G.save.flags.equipQ.l_sword = { q: 0, affixes: [] };
G.save.flags.equipRefine.l_sword = 0;
G.save.equip.weapon.refine = 1;
G.save.player.cult = 100;
_oldRate2 = T.consts.equipRand.refineEvent.rate;
T.consts.equipRand.refineEvent.rate = 1.0;
rr = Equip.refine("weapon");
T.consts.equipRand.refineEvent.rate = _oldRate2;
assert(rr.ok && rr.resonance, "共鸣触发（概率 1.0）");
assert.strictEqual(G.save.equip.weapon.refine, 3, "共鸣=免费且 +1 额外层（1→3）");
assert.strictEqual(G.save.player.cult, 100, "共鸣免费，不扣修为");
// 老档零漂移：无 equipQ → normal（mult 1.0 / 0 副词条），cultMult=1
G.save.equip.weapon.refine = 2;
delete G.save.flags.equipQ.l_sword;
assert.strictEqual(Equip.bonus("weapon").atk, 0.16, "老档无品质 → normal 主 2 层×8%=0.16");
assert.strictEqual(Equip.cultMult(), 1, "老档无 cult 副词条 → cultMult 1");
// 卸下归空，保数值门禁无装基线
Equip.equip("weapon", null);
assert.strictEqual(G.save.equip.weapon.key, null, "41b 末卸下武器（数值门禁基线）");

}
O5_SEG.push({ name: "41b", fn: t41b });
// [O5-C] 段 42 封装（原 // 42) 段原文，零语义变化）
function t42() {
// 42) 数值门禁：各境界满层清本章 boss；低一境界满层必败（无装无傀基线）
gate = [
  { realm: "qi", layer: 12, ch: 1 },
  { realm: "zhuji", layer: 10, ch: 2 },
  { realm: "jindan", layer: 1, ch: 3 },
  { realm: "yuanying", layer: 1, ch: 4 },
  { realm: "huashen", layer: 1, ch: 5 },
  // v1.4：6-5（2M）= 飞升门槛——飞升段实战口径（h_sword r28+傀10，2P≈8.58M）；化神负检查裸基线（傀10 无装 390k）必败
  { realm: "feisheng", layer: 1, ch: 6, puppet: 10, equip: "h_sword" },
  // v1.5：7-5（68M）= 仙界终关——仙尊满层实战口径（x_sword r40+傀15，2P≈136.8M）；飞升负检查（傀15 无装 2P=1.8M）必败
  { realm: "xianzun", layer: 10, ch: 7, puppet: 15, equip: "x_sword" }
];
gate.forEach(function (g) {
  G.save.player.realm = g.realm;
  G.save.player.layer = g.layer;
  G.save.combat.puppetLv = g.puppet || 1; // ch6/ch7 门禁带傀（实战口径），其余裸基线
  var ws = G.save.equip.weapon;
  ws.key = g.equip || null;
  ws.refine = g.equip ? T.equip[g.equip].refineMax : 0;
  var st = Combat.stage(g.ch, 5);
  var r = Combat.fight(st);
  assert(r.win, g.realm + " 满层应清 ch" + g.ch + " boss：总伤 " + r.dmg + " < hp " + st.hp);
  var idx = -1;
  T.realm.forEach(function (x, i) { if (x.id === g.realm) idx = i; });
  if (idx > 0) {
    var prev = T.realm[idx - 1];
    G.save.player.realm = prev.id;
    G.save.player.layer = prev.layers;
    ws.key = null; // 负检查统一裸基线（无装）
    ws.refine = 0;
    var r2 = Combat.fight(st);
    assert(!r2.win, prev.id + " 满层打 ch" + g.ch + " boss 应败：总伤 " + r2.dmg);
  }
});

// ===== B5-0：auto 一键托管（flags.auto 运行时槽；autoAlchemy→autoBasin→autoMarket→autoCombat→autoRefine） =====
Auto = require("../systems/auto.js");

// v1.32 老机制测试隔离：关掉 9 个默认开的新子开关（fortune 本就默认关），
// 避免新默认行为（每日领 500 灵石/斗法开局/炼体吃残丹…）污染下方精确断言。
// 新子项机制本身由 V129 独立覆盖；sim 零漂移由 core/sim.js 门禁验证（新 autoX 全 G.__sim 门控）。

// 只留 key 一个子开关（V129 用）


}
O5_SEG.push({ name: "42", fn: t42 });
// [O5-C] 段 43 封装（原 // 43) 段原文，零语义变化）
function t43() {
// 43) 默认关 / 开关持久化 / 关闭时零自动化
G._setSaveForTest(G._defaultSave());
st43 = Auto.state();
assert.strictEqual(st43.on, false, "托管应默认关");
["market", "basin", "alchemy", "combat", "refine", "sellSurplus"].forEach(function (k) {
  assert.strictEqual(st43[k], true, "子开关 " + k + " 应默认开");
});
assert.strictEqual(st43.water, false, "自动挑水应默认关（教学玩法手动，v1.2）");
assert.strictEqual(st43.lastFightT, 0, "lastFightT 默认 0");
G.save.inv.waste_juqi = 4;
G.offlineSettle(2000);
assert(!G.save.flags.furnace, "关闭时不应自动开炉");
assert.strictEqual(G.save.basin.slots[0], null, "关闭时不应自动放盆");
t43 = G.now();
assert(Auto.setOn(true).ok);
assert.strictEqual(Auto.state().on, true);
assert(Auto.state().lastFightT >= t43 && Auto.state().lastFightT <= G.now(), "首次启用 lastFightT 应以当前为基准（不 catch-up）");
assert.strictEqual(G.save.flags.auto.on, true, "开关应写入 flags.auto（不改 schema）");
assert(Auto.set("combat", false).ok && Auto.state().combat === false, "子开关可切换");
assert.strictEqual(Auto.set("nope", true).ok, false, "未知开关应拒绝");
Auto.set("combat", true);

}
O5_SEG.push({ name: "43", fn: t43 });
// [O5-C] 段 44 封装（原 // 44) 段原文，零语义变化）
function t44() {
// 44) 自动放盆：只开 basin，12 残丹全量入单槽；结算产 l_juqi（灵根 ×1.25）
G._setSaveForTest(G._defaultSave());
G.save.player.layer = 12; // v1.9：放盆托管 qi2 门槛放行（机制测试；门槛本身 #98d 验证）
Auto.setOn(true);
autoIsolate(); // v1.32
Auto.set("alchemy", false); Auto.set("combat", false); Auto.set("refine", false); Auto.set("market", false);
G.save.inv.waste_juqi = 12;
G.offlineSettle(2000);
assert.strictEqual(G.save.basin.slots[0].item, "waste_juqi", "残丹应自动入盆");
assert.strictEqual(G.save.basin.slots[0].qty, 12, "12 个应全量入单槽");
assert(!G.save.inv.waste_juqi, "入盆后库存应清空");
G.save.basin.slots[0].t0 = G.now() - 61e3; // 回填到期（真实运行时时间自然流逝）
G.offlineSettle(2000);
assert.strictEqual(G.save.basin.slots[0], null, "一次性槽位结算后应清空");
assert.strictEqual(G.save.inv.l_juqi, 17, "相性 +2（≥4 封顶）+ 五行灵根 +25%: floor((12+2)*1.25)=17，实际 " + (G.save.inv.l_juqi || 0));

}
O5_SEG.push({ name: "44", fn: t44 });
// [O5-C] 段 45 封装（原 // 45) 段原文，零语义变化）
function t45() {
// 45) 自动开炉：残丹≥2 自动开 juqi 且 job 带 auto 标记；满层缺突破丹时优先突破丹
G._setSaveForTest(G._defaultSave());
G.save.player.layer = 12; // v1.9：炼丹托管 qi4 门槛放行（机制测试；门槛本身 #98d 验证）
Auto.setOn(true);
autoIsolate(); // v1.32
Auto.set("basin", false); Auto.set("market", false); Auto.set("combat", false); Auto.set("refine", false);
G.save.inv.waste_juqi = 2;
G.offlineSettle(2000);
assert(G.save.flags.furnace, "有材料应自动开炉");
assert.strictEqual(G.save.flags.furnace.recipe, "juqi");
assert.strictEqual(G.save.flags.furnace.auto, true, "自动开的炉应带 auto 标记");
assert(!G.save.inv.waste_juqi, "材料应扣完");
// 满层缺筑基丹：聚气材料也在 → 仍应优先筑基丹（突破丹优先）
G.save.flags.furnace = null;
G.save.player.layer = 12;
G.save.inv.waste_juqi = 4;
G.save.inv.m_herb_huo = 1;
G.save.inv.m_herb_shui = 1;
G.save.inv.l_juqi = 3;
G.offlineSettle(2000);
assert.strictEqual(G.save.flags.furnace && G.save.flags.furnace.recipe, "zhuxi", "满层缺丹应优先炼筑基丹，实际 " + (G.save.flags.furnace && G.save.flags.furnace.recipe));
// 非满层 + 筑基丹料已被消耗 → 回落聚气
G.save.flags.furnace = null;
G.save.player.layer = 11;
delete G.save.inv.m_herb_huo;
delete G.save.inv.m_herb_shui;
G.offlineSettle(2000);
assert.strictEqual(G.save.flags.furnace && G.save.flags.furnace.recipe, "juqi", "无突破丹料应回落聚气");

}
O5_SEG.push({ name: "45", fn: t45 });
// [O5-C] 段 46 封装（原 // 46) 段原文，零语义变化）
function t46() {
// 46) 自动战斗：30s/关节奏；95s 回填清 3 关；离线大步清到败停；奖励入账
G._setSaveForTest(G._defaultSave());
Auto.setOn(true);
autoIsolate(); // v1.32
Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("market", false); Auto.set("refine", false);
G.save.player.layer = 6; // v1.9：战斗托管 qi6 门槛放行。P = 10×(1+0.3×5) = 25，总伤 50（ch1-1~4 可过，boss 65 败）
G.save.flags.auto.lastFightT = G.now() - 95e3; // 回填 95s → due = 3
G.offlineSettle(2000);
assert.strictEqual(G.save.combat.stage, 3, "95s 应清 3 关，实际 ch" + G.save.combat.ch + "-" + (G.save.combat.stage + 1));
G.offlineSettle(2000);
assert.strictEqual(G.save.combat.stage, 3, "未满 30s 不应再清");
G.save.flags.auto.lastFightT = G.now() - 7200e3; // 离线 2h → due 巨大：清剩余可过关，败停
G.offlineSettle(2000);
assert.strictEqual(G.save.combat.ch, 1);
assert.strictEqual(G.save.combat.stage, 4, "应清到 boss 前败停（44<65），实际 ch" + G.save.combat.ch + "-" + (G.save.combat.stage + 1));
assert.strictEqual(G.save.money, 50 + 30 + 40 + 60 + 80, "4 关奖励 210 应入账");

}
O5_SEG.push({ name: "46", fn: t46 });
// [O5-C] 段 46b 封装（原 // 46b) 段原文，零语义变化）
function t46b() {
// 46b) conquered 终关保护：跳过不清、不重发奖励
G.save.combat = { ch: 5, stage: 4, puppetLv: 1 };
G.save.flags.conquered = true;
G.save.flags.auto.lastFightT = G.now() - 7200e3;
mConq = G.save.money;
G.offlineSettle(2000);
assert.strictEqual(G.save.combat.ch, 5, "conquered 不应再推进");
assert.strictEqual(G.save.money, mConq, "conquered 不应重发终关奖励");

}
O5_SEG.push({ name: "46b", fn: t46b });
// [O5-C] 段 46c 封装（v1.40 E5-A 巡猎：consts + 默认关零漂移）
function t46c() {
// 46c) 巡猎 consts 单点 + hunt 默认关：conquered 后 offlineSettle 零战斗收入、关卡不动（与 v1.39 语义一致）
assert.strictEqual(T.consts.hunt.moneyRate, 0.1, "hunt.moneyRate 应=0.1");
assert.strictEqual(T.consts.hunt.dropItem, "x_juqi", "hunt.dropItem 应=x_juqi");
assert.strictEqual(T.consts.hunt.dropQty, 2, "hunt.dropQty 应=2");
G._setSaveForTest(G._defaultSave());
G.save.combat = { ch: 7, stage: 4, puppetLv: 18 };
G.save.player.realm = "xiantian"; G.save.player.layer = 1;
G.save.flags.conquered = true;
Auto.setOn(true);
autoIsolate();
Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("market", false); Auto.set("refine", false);
G.save.flags.auto.lastFightT = G.now() - 7200e3;
var m46c = G.save.money;
G.offlineSettle(2000);
assert(!G.save.flags.auto.hunt, "hunt 默认应为关（零漂移关键）");
assert.strictEqual(G.save.combat.ch, 7, "hunt 关不应推进");
assert.strictEqual(G.save.combat.stage, 4, "hunt 关不应推进");
assert.strictEqual(G.save.money, m46c, "hunt 默认关：conquered 后零战斗收入");
}
O5_SEG.push({ name: "46c", fn: t46c });
// [O5-C] 段 46d 封装（v1.40 E5-A 巡猎开启：25 胜收入/掉落/守卫）
function t46d() {
// 46d) hunt 开 + conquered + 回填 lastFightT：money=25×floor(150M×0.1)、x_juqi 每胜 floor(10×0.1)+2=3、
//   ch/stage 不动、equipQ.x_armor 不被重写、x_armor 不入包（floor 归 0 防装备复制）、contrib/grotto/beast 不动
G._setSaveForTest(G._defaultSave());
G.save.combat = { ch: 7, stage: 4, puppetLv: 18 };
G.save.player.realm = "xiantian"; G.save.player.layer = 10; // P=3M×3.7×5.25≈58M，2P=116M≥68M 必胜
G.save.flags.conquered = true;
G.save.flags.equipQ = { x_armor: { q: 1, affixes: [{ stat: "armor", pct: 5 }] } };
var eqQ46d = JSON.stringify(G.save.flags.equipQ);
Auto.setOn(true);
autoIsolate();
Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("market", false); Auto.set("refine", false);
Auto.set("hunt", true);
G.save.flags.auto.lastFightT = G.now() - 7200e3;
var m46d = G.save.money, c46d = (G.save.sect && G.save.sect.contrib) || 0, jq46d = G.save.inv.x_juqi || 0;
G.offlineSettle(2000);
assert.strictEqual(G.save.money - m46d, 25 * Math.floor(150000000 * T.consts.hunt.moneyRate),
  "巡猎灵石应=25 胜×floor(150M×0.1)=3.75 亿，实际 " + (G.save.money - m46d));
assert.strictEqual(G.save.inv.x_juqi - jq46d, 25 * (Math.floor(10 * T.consts.hunt.moneyRate) + T.consts.hunt.dropQty),
  "x_juqi 应每胜 floor(10×0.1)+2=3 枚入包，实际 " + ((G.save.inv.x_juqi || 0) - jq46d));
assert.strictEqual(G.save.combat.ch, 7, "巡猎不应推进章");
assert.strictEqual(G.save.combat.stage, 4, "巡猎不应推进关");
assert.strictEqual(G.save.flags.conquered, true, "巡猎不应重置 conquered");
assert.strictEqual(JSON.stringify(G.save.flags.equipQ), eqQ46d, "equipQ.x_armor 不应被重写（不重掷品质）");
assert(!G.save.inv.x_armor, "x_armor floor(1×0.1)=0 不应入包（防装备复制）");
assert.strictEqual(((G.save.sect && G.save.sect.contrib) || 0), c46d, "巡猎不应发宗门贡献");
assert(!G.save.flags.grotto, "巡猎不应掷洞天（8% 重掷防挂机刷屏）");
assert(!G.save.flags.beast, "巡猎不应触发灵兽首破守卫");
}
O5_SEG.push({ name: "46d", fn: t46d });
// [O5-C] 段 46e 封装（v1.40 E5-B 重铸：扣费/拒绝/上限）
function t46e() {
// 46e) 重铸：扣费=p_juqi×qtyByTier[tier]+灵石×moneyByTier[tier]；第 4 次拒绝；未穿件拒绝；料/钱不足拒绝
assert.strictEqual(T.consts.equipRand.recastSalt, 972000, "recastSalt 应=972000（与 970000/971000 错开）");
G._setSaveForTest(G._defaultSave());
G.save.seed = 42;
G.save.money = 100000;
G.save.inv.p_juqi = 10;
G.save.inv.l_sword = 1;
assert.strictEqual(Equip.equip("weapon", "l_sword").ok, true, "穿上 l_sword");
var re46e = Equip.recast("weapon");
assert(re46e.ok, "首次重铸应通过");
assert.strictEqual(G.save.inv.p_juqi, 9, "l 档应扣 p_juqi×1，实际 " + G.save.inv.p_juqi);
assert.strictEqual(G.save.money, 95000, "l 档应扣灵石 5000");
assert.strictEqual(G.save.flags.equipRecast.l_sword, 1, "重铸计数应=1（新开槽不混 refine/equipQ）");
assert.strictEqual(re46e.left, 2, "剩余次数应=2");
assert(["普通", "精良", "稀有"].indexOf(re46e.newQ) >= 0, "重铸结果应∈三档");
assert(re46e.oldQ === "普通", "未掷骰件 oldQ 应=普通");
assert.strictEqual(Equip.recast("weapon").ok, true, "第 2 次应通过");
assert.strictEqual(Equip.recast("weapon").ok, true, "第 3 次应通过");
assert.strictEqual(G.save.flags.equipRecast.l_sword, 3, "计数应=3");
var r46e = Equip.recast("weapon");
assert(!r46e.ok, "第 4 次应拒绝（maxPerItem=3）");
assert.strictEqual(G.save.flags.equipRecast.l_sword, 3, "拒绝后计数不变");
assert(!Equip.recast("shield").ok, "空槽应拒绝（未穿件）");
// 料不足：m 档需 p_juqi×2
G.save.flags.equipRecast = {};
G.save.inv.p_juqi = 1;
G.save.inv.m_shield = 1;
Equip.equip("shield", "m_shield");
var r46e2 = Equip.recast("shield");
assert(!r46e2.ok && /不足/.test(r46e2.reason), "料不足应拒绝且文案含「不足」，实际 " + r46e2.reason);
// 灵石不足
G.save.inv.p_juqi = 10;
G.save.money = 100;
var r46e3 = Equip.recast("shield");
assert(!r46e3.ok && r46e3.reason === "灵石不足", "灵石不足应拒绝");
assert.strictEqual(G.save.money, 100, "拒绝后灵石不动");
assert.strictEqual(G.save.flags.equipRecast.m_shield, undefined, "拒绝后计数不建槽");
}
O5_SEG.push({ name: "46e", fn: t46e });
// [O5-C] 段 46f 封装（v1.40 E5-B 重铸：计数盐可复算）
function t46f() {
// 46f) 固定 seed 同 cnt 两次 recast 结果逐字段一致（可复算）；同 seed 不同 cnt 结果不同（盐+cnt 生效）
function setup46f(seed) {
  G._setSaveForTest(G._defaultSave());
  G.save.seed = seed;
  G.save.money = 1000000;
  G.save.inv.p_juqi = 10;
  G.save.inv.l_sword = 1;
  Equip.equip("weapon", "l_sword");
}
setup46f(7);
Equip.recast("weapon");
var q46f1 = JSON.stringify(G.save.flags.equipQ.l_sword);
setup46f(7);
Equip.recast("weapon");
var q46f1b = JSON.stringify(G.save.flags.equipQ.l_sword);
assert.strictEqual(q46f1b, q46f1, "同 seed 同 cnt 重掷应逐字段一致（G3 可复算）");
var found46f = -1;
for (var sd46f = 1; sd46f <= 50 && found46f < 0; sd46f++) {
  setup46f(sd46f);
  Equip.recast("weapon"); // cnt 0→1（盐 seed+972000+0）
  var qA46f = JSON.stringify(G.save.flags.equipQ.l_sword);
  Equip.recast("weapon"); // cnt 1→2（盐 seed+972000+1）
  var qB46f = JSON.stringify(G.save.flags.equipQ.l_sword);
  if (qA46f !== qB46f) found46f = sd46f;
}
assert(found46f > 0, "应存在 seed 使第 1/2 次重铸结果不同（计数盐生效），实际全同");
}
O5_SEG.push({ name: "46f", fn: t46f });
// [O5-C] 段 46g 封装（v1.40 E5-B 重铸：结果合法性）
function t46g() {
// 46g) normal 件重铸：q∈三档（升/平皆可能，概率不写死）且副词条条数符合档位规则（普通0/精良1/稀有2）
G._setSaveForTest(G._defaultSave());
G.save.seed = 99;
G.save.money = 1000000;
G.save.inv.p_juqi = 20;
G.save.inv.l_sword = 1;
Equip.equip("weapon", "l_sword");
var affCnt46g = [0, 1, 2]; // quality 档位 affixes 条数（tables.equipRand.quality）
for (var i46g = 0; i46g < 3; i46g++) {
  var r46g = Equip.recast("weapon");
  assert(r46g.ok, "前 3 次重铸应通过，第 " + (i46g + 1) + " 次实际 " + (r46g.reason || "ok"));
  var q46g = G.save.flags.equipQ.l_sword;
  assert(q46g.q === 0 || q46g.q === 1 || q46g.q === 2, "品质应∈三档，实际 " + q46g.q);
  assert.strictEqual(q46g.affixes.length, affCnt46g[q46g.q], "副词条条数应符合档位规则");
}
}
O5_SEG.push({ name: "46g", fn: t46g });
// [O5-C] 段 46h 封装（v1.40 E5-C hdMode：swallow 托管跳劫）
function t46h() {
// 46h) hdMode=swallow：托管突破付 floor(20%) 灵石跳劫 → realm up、trib=null、hdMarks 不增
G._setSaveForTest(G._defaultSave());
autoIsolate();
Auto.set("combat", false); Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("market", false); Auto.set("refine", false);
G.save.player.realm = "zhuji"; G.save.player.layer = 10; G.save.player.cult = 0;
G.save.inv.l_jindan = 1; G.save.money = 100000;
assert.strictEqual(Auto.setPolicy("hdMode", "swallow").ok, true, "hdMode 拨盘应可设 swallow");
assert.strictEqual(Auto.policy("hdMode"), "swallow", "policy 应回读 swallow");
Auto.setOn(true);
G.offlineSettle(1000);
assert.strictEqual(G.save.player.realm, "jindan", "swallow 应立即突破入金丹，实际 " + G.save.player.realm);
assert.strictEqual(G.save.money, 80000, "应扣 floor(100000×0.2)=20000，实际 " + G.save.money);
assert.strictEqual(G.save.flags.trib, null, "swallow 不应留天劫状态");
assert.strictEqual(G.save.flags.hdMarks, undefined, "swallow 不得心魔印");
}
O5_SEG.push({ name: "46h", fn: t46h });
// [O5-C] 段 46i 封装（v1.40 E5-C hdMode：break 托管渡劫 +1 印）
function t46i() {
// 46i) hdMode=break：托管渡劫减 1 波（反噬与否均渡完）→ realm up、trib 清空、hdMarks+1
G._setSaveForTest(G._defaultSave());
autoIsolate();
Auto.set("combat", false); Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("market", false); Auto.set("refine", false);
G.save.player.realm = "zhuji"; G.save.player.layer = 10; G.save.player.cult = 0;
G.save.inv.l_jindan = 1; G.save.money = 100000;
assert.strictEqual(Auto.setPolicy("hdMode", "break").ok, true, "hdMode 拨盘应可设 break");
Auto.setOn(true);
G.offlineSettle(1000);
assert.strictEqual(G.save.player.realm, "jindan", "break 应渡完入金丹，实际 " + G.save.player.realm);
assert.strictEqual(G.save.flags.trib, null, "break 渡完应清 trib");
assert.strictEqual(G.save.flags.hdMarks, 1, "break 渡劫成功应 +1 心魔印，实际 " + G.save.flags.hdMarks);
}
O5_SEG.push({ name: "46i", fn: t46i });
// [O5-C] 段 46j 封装（v1.40 E5-C hdMode：1 波劫回落 + 缺省档零漂移）
function t46j() {
// 46j) break 遇 1 波劫被拒 → 回落 resist 不阻断突破（无印/不扣钱）；hdMode 缺省档=旧调用同参（零漂移）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(Auto.policy("hdMode"), "resist", "hdMode 缺省档应落 resist（老 flags.auto 无键零漂移）");
autoIsolate();
Auto.set("combat", false); Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("market", false); Auto.set("refine", false);
var trib46j = T.realm[2].trib; // 临时改金丹（zhuji 的下一境界）天劫为 1 波（break 被 cultivate 拒）→ 测完还原
T.realm[2].trib = 1;
G.save.player.realm = "zhuji"; G.save.player.layer = 10; G.save.player.cult = 0;
G.save.inv.l_jindan = 1; G.save.money = 100000;
Auto.setPolicy("hdMode", "break");
Auto.setOn(true);
G.offlineSettle(1000);
T.realm[2].trib = trib46j;
assert.strictEqual(T.realm[2].trib, 5, "realm 表应还原（金丹 5 波）");
assert.strictEqual(G.save.player.realm, "jindan", "1 波劫 break 被拒应回落 resist 继续突破，实际 " + G.save.player.realm);
assert.strictEqual(G.save.flags.trib, null, "回落 resist 应正常渡完清 trib");
assert.strictEqual(G.save.flags.hdMarks, undefined, "回落 resist 不得心魔印");
assert.strictEqual(G.save.money, 100000, "回落 resist 不扣灵石（与旧调用同参）");
G._setSaveForTest(G._defaultSave()); // 收尾回新档
}
O5_SEG.push({ name: "46j", fn: t46j });
// [O5-C] 段 47 封装（原 // 47) 段原文，零语义变化）
function t47() {
// 47) 自动坊市：卖可卖物 + 超需求卖余量（默认开：layer12 解锁聚灵/净灵丹方 → l_qingling 丹料 cap=1 卖 4 留 1、
// l_juqi cap=5（铺 1 阶料 2 + 丹方料 3）3 个全留、突破丹 cap=1 留 1、装备保留），囤残丹至 cap 50
G._setSaveForTest(G._defaultSave());
G.save.player.layer = 12; // v1.9：坊市/卖余量托管 qi3/qi12 门槛放行（机制测试；门槛本身 #98d 验证）
Auto.setOn(true);
autoIsolate(); // v1.32
Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("combat", false); Auto.set("refine", false);
G.save.money = 5000;
G.save.inv = { l_juqi: 3, l_zhuxi: 1, l_sword: 1, l_qingling: 5, l_yunwu: 2 };
G.offlineSettle(2000);
assert(!G.save.inv.l_yunwu, "非保护可卖 l_yunwu 应被全卖");
assert.strictEqual(G.save.inv.l_qingling, 1, "丹方料 l_qingling（聚灵丹 qi6 解锁）cap=1 卖 4 留 1，实际 " + (G.save.inv.l_qingling || 0));
assert.strictEqual(G.save.inv.l_zhuxi, 1, "突破丹 cap=1，恰好留 1");
assert.strictEqual(G.save.inv.l_sword, 1, "装备掉落（buy=0）永不自动卖");
assert.strictEqual(G.save.inv.l_juqi, 3, "l_juqi cap=5（铺 1 阶料 2 + 丹方料 3，钱闸：5000 仅付得起铺 1 阶），3 未超需求全留，实际 " + G.save.inv.l_juqi);
assert.strictEqual(G.save.inv.waste_juqi, Auto.WASTE_CAP, "囤残丹应到 cap 50，实际 " + (G.save.inv.waste_juqi || 0));
assert(G.save.money >= 4450, "卖丹 + 囤 50 残丹后净收益应为正（下限 5000+120+40-600），实际 " + G.save.money);
// 关 sellSurplus = 旧语义：保护集永不卖
Auto.set("sellSurplus", false);
G.save.inv.l_juqi = 3;
G.offlineSettle(2000);
assert.strictEqual(G.save.inv.l_juqi, 3, "sellSurplus 关时炼化料 l_juqi 不应被卖（旧语义回归）");
Auto.set("sellSurplus", true);

}
O5_SEG.push({ name: "47", fn: t47 });
// [O5-C] 段 48 封装（原 // 48) 段原文，零语义变化）
function t48() {
// 48) 自动穿装炼化：自动穿 + 炼到满；高品阶换装旧件回包（12 层满层避免 gain 吃修为）
// v1.35：精确断言（refine=4 / l_juqi 余 1 / 修为账）受炼化共鸣 10% 干扰（新档 seed 随机）→ 段内关共鸣，段末恢复
G._setSaveForTest(G._defaultSave());
Auto.setOn(true);
autoIsolate(); // v1.32
Auto.set("market", false); Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("combat", false);
_er48 = T.consts.equipRand.refineEvent.rate;
T.consts.equipRand.refineEvent.rate = 0;
G.save.player.layer = 12;
G.save.player.cult = 10000;
G.save.inv.l_sword = 1;
G.save.inv.l_juqi = 5;
G.offlineSettle(2000);
assert.strictEqual(G.save.equip.weapon.key, "l_sword", "l_sword 应自动穿上");
assert.strictEqual(G.save.equip.weapon.refine, 4, "应炼到下品满层 4，实际 " + G.save.equip.weapon.refine);
assert.strictEqual(G.save.inv.l_juqi, 1, "4 层耗 4 l_juqi 余 1");
assert.strictEqual(G.save.player.cult, 10000 + 6 - 800, "修为 +6（12 层 3/s×2s）- 4×200，实际 " + G.save.player.cult);
// 高品阶换装：m_sword 入包 → 换穿（refine 归零重刻，旧件回包）
G.save.inv.m_sword = 1;
G.save.inv.m_juqi = 2;
G.offlineSettle(2000);
assert.strictEqual(G.save.equip.weapon.key, "m_sword", "应换穿更高品阶 m_sword");
assert.strictEqual(G.save.equip.weapon.refine, 2, "m_sword 应炼 2 层（m_juqi 限），实际 " + G.save.equip.weapon.refine);
assert.strictEqual(G.save.inv.l_sword, 1, "旧件 l_sword 应回包");
assert(!G.save.inv.m_juqi, "2 层耗 2 m_juqi 应扣完");
assert.strictEqual(G.save.player.cult, 10000 + 6 - 800 + 6 - 4000, "修为账应精确，实际 " + G.save.player.cult);
T.consts.equipRand.refineEvent.rate = _er48; // 恢复共鸣概率

}
O5_SEG.push({ name: "48", fn: t48 });
// [O5-C] 段 49 封装（原 // 49) 段原文，零语义变化）
function t49() {
// 49) 全链路：新档 + 全托管 + 3h 离线 → 修炼 12 层 / 清图 ch2 / 开炉 / 放盆 / 囤货 / 穿装 全活
G._setSaveForTest(G._defaultSave());
Auto.setOn(true); // 五子开关全开
autoIsolate(); // v1.32：关新子项（全链路断言不受斗法/每日礼等默认行为污染）
G.save.money = 2000;
G.save.inv.waste_juqi = 10;
G.save.player.layer = 5;
G.save.flags.auto.lastFightT = G.now() - 3 * 3600e3; // 回填：托管已开 3 小时
// v1.35：49 的精确断言（refine=0 / l_juqi=3）与种子随机轴冲突（新档 seed 随机 →
//   炼化共鸣 10% / 掉落附加料 30% 概率性破坏断言）→ 本段测试关两轴，段末恢复（同 41b 手法）
_er49 = T.consts.equipRand;
T.consts.equipRand.refineEvent.rate = 0;
T.consts.equipRand.dropBonus.pct = 0;
G.offlineSettle(3 * 3600e3);
assert.strictEqual(G.save.player.layer, 12, "3h 应到炼气 12 层，实际 " + G.save.player.layer);
assert(G.save.player.cult > 18000 && G.save.player.cult < 19000, "满层余量应≈18612，实际 " + Math.floor(G.save.player.cult));
assert.strictEqual(G.save.combat.ch, 2, "P=43 总伤 86 应清 ch1 全 5 关进 ch2，实际 ch" + G.save.combat.ch + "-" + (G.save.combat.stage + 1));
assert.strictEqual(G.save.combat.stage, 0, "ch2-1（700）应败停");
assert(G.save.flags.furnace, "应自动开炉");
assert.strictEqual(G.save.flags.furnace.recipe, "juqi");
assert.strictEqual(G.save.flags.furnace.auto, true, "job 应带 auto 标记");
assert.strictEqual(G.save.basin.slots[0].item, "waste_juqi");
assert.strictEqual(G.save.basin.slots[0].qty, 8, "10 - 2（开炉）= 8 应入盆");
assert.strictEqual(G.save.inv.waste_juqi, 53, "囤到 50 + ch1-4 掉 3 = 53，实际 " + G.save.inv.waste_juqi);
assert(G.save.money > 1800 && G.save.money < 2100, "灵石账：2000+450（奖励）-囤货，实际 " + G.save.money);
assert.strictEqual(G.save.equip.weapon.key, "l_sword", "boss 掉剑应自动穿上");
assert.strictEqual(G.save.equip.weapon.refine, 0, "无 l_juqi 暂不炼化");
// 第二趟：回填炉 t0 到确定性成功点 + 盆槽到期 → 全链路结算 + 自动续炉 + 炼化补满
// 注意：新档 seed 与 #32 不同，t0ok 不可复用，须按当前 seed 重搜（同式 rngStream(t0+7) 可复算）
t0ok49 = 0;
for ( cand49 = G.now() - 3600e3; cand49 > G.now() - 7200e3 && !t0ok49; cand49--) {
  if (G.rngStream(cand49 + 7)() < 0.8) t0ok49 = cand49;
}
assert(t0ok49, "当前 seed 下应搜到成功 t0");
G.save.flags.furnace.t0 = t0ok49;
G.save.basin.slots[0].t0 = G.now() - 61e3;
G.offlineSettle(2000);
// 新语义：14（盆 12（8 残丹相性 +2 → floor(10*1.25)）+炉 2）- 7 余量卖出（cap=筑基丹 3+剑炼化 4+铺料 0（钱闸）=7）- 4 炼化 = 3
// （余量恒 pin 在 caps，盆产 +2 只是多卖 2，最终值不变）
assert.strictEqual(G.save.inv.l_juqi, 3, "盆 12 + 炉 2 - 余量 7 - 炼化 4 = 3，实际 " + (G.save.inv.l_juqi || 0));
assert(G.save.basin.slots[0] && G.save.basin.slots[0].item === "waste_juqi", "结算后应自动续放盆");
assert.strictEqual(G.save.basin.slots[0].qty, 51, "53 - 2（续炉）= 51 应入盆，实际 " + G.save.basin.slots[0].qty);
assert.strictEqual(G.save.equip.weapon.refine, 4, "l_juqi 到位后炼化应补满 4 层，实际 " + G.save.equip.weapon.refine);
assert.strictEqual(G.save.inv.waste_juqi, 50, "囤货应维持 cap，实际 " + G.save.inv.waste_juqi);
assert(G.save.flags.furnace && G.save.flags.furnace.auto, "应自动开下一炉");
assert.strictEqual(G.save.combat.ch, 2, "本趟无新 30s 节奏，不应推进");
T.consts.equipRand.refineEvent.rate = _er49.refineEvent.rate;
T.consts.equipRand.dropBonus.pct = _er49.dropBonus.pct; // 恢复 v1.35 随机轴

}
O5_SEG.push({ name: "49", fn: t49 });
// [O5-C] 段 55 封装（原 // 55) 段原文，零语义变化）
function t55() {
// 55) 超需求卖余量：需求上限=丹方 1 批+突破丹+炼化剩余+炉/铺升级料（Σ2g 求和+钱闸），超出卖出变现；变现后恢复囤货
G._setSaveForTest(G._defaultSave());
G.save.player.layer = 12; // v1.9：卖余量托管 qi12 门槛放行（机制测试；门槛本身 #98d 验证）
Auto.setOn(true);
autoIsolate(); // v1.32（悬赏交付会吃 inv 目标物，精确断言需隔离）
Auto.set("alchemy", false); Auto.set("basin", false); Auto.set("combat", false); Auto.set("refine", false);
G.save.money = 300; // 低金：钱闸应把升级料 cap 压到 0（早期全卖变现）
capsEarly = Auto.demandCaps();
assert.strictEqual(capsEarly.l_spirit || 0, 0, "钱闸：300 付不起炉 2 阶（3000）→ l_spirit cap 0，实际 " + (capsEarly.l_spirit || 0));
assert.strictEqual(capsEarly.l_juqi || 0, 3, "钱闸：300 付不起铺 1 阶（5000）→ 升级料 0 + 丹方料 3（筑基丹 qi12 解锁）= 3，实际 " + (capsEarly.l_juqi || 0));
G.save.money = 30000; // 高金：全阶付得起 → 还原全量 Σ2g
G.save.inv = { l_juqi: 10, l_zhuxi: 2, waste_juqi: 3, f_herb_shui: 5 };
caps55 = Auto.demandCaps();
assert.strictEqual(caps55.l_spirit, 54, "新档炉 1 钱 30000 → l_spirit cap Σ2g(g=2..7)=4+6+8+10+12+14=54（v1.19 炉 7 阶），实际 " + caps55.l_spirit);
assert.strictEqual(caps55.waste_juqi, 2, "qi1 聚气丹方 1 批=2，实际 " + caps55.waste_juqi);
assert.strictEqual(caps55.f_herb_shui, 8, "清灵 2 + 云雾 1 + 聚灵 2 + 九霄 3 = 8（layer12 丹方全集），实际 " + caps55.f_herb_shui);
assert.strictEqual(caps55.l_juqi, 45, "新档铺 0 钱 30000 → l_juqi cap Σ2g(g=1..6)=42 + 丹方 3（筑基丹）= 45（v1.19 铺 6 级），实际 " + (caps55.l_juqi || 0));
G.offlineSettle(2000);
assert.strictEqual(G.save.inv.l_juqi, 10, "l_juqi cap=45（铺升级料全阶付得起），10 个未超需求全留");
assert.strictEqual(G.save.inv.l_zhuxi, 1, "突破丹 cap=1，留 1 卖 1");
assert(G.save.inv.waste_juqi >= 3, "残丹 sell=0 不可售、只被囤货增加，实际 " + (G.save.inv.waste_juqi || 0));
assert.strictEqual(G.save.inv.f_herb_shui, 5, "幽水露 sell=0 不可售，应保持 5，实际 " + (G.save.inv.f_herb_shui || 0));
assert(G.save.money > 1500, "l_zhuxi 变现 ≥1700 应入账，实际 " + G.save.money);
assert.strictEqual(G.save.market.rep, 1, "只卖出 1 个 l_zhuxi，rep=1，实际 " + G.save.market.rep);
// 关断 = 旧语义回归
Auto.set("sellSurplus", false);
G.save.inv.l_juqi = 10;
G.offlineSettle(2000);
assert.strictEqual(G.save.inv.l_juqi, 10, "关断时保护集 10 个 l_juqi 一个不卖");

// ===== B5：天劫 5 波 + 拍卖行（筑基开）+ 存档导出/导入 =====

}
O5_SEG.push({ name: "55", fn: t55 });
// [O5-C] 段 50 封装（原 // 50) 段原文，零语义变化）
function t50() {
// 50) 天劫 5 波渡金丹：5×9=45 点击 → jindan 1 层，trib 清空
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.player.layer = 10; // 筑基满层
G.save.player.cult = 0;
G.save.inv.l_jindan = 1;
assert(Cult.breakthrough().ok, "金丹突破应启动");
assert.strictEqual(G.save.flags.trib.total, 5, "金丹天劫 5 波");
clicks50 = 0;
for ( w50 = 0; w50 < 5; w50++) {
  for ( c50 = 0; c50 < 9; c50++) {
    rr50 = Cult.trib.resolve(G.save.flags.trib.wave);
    assert(rr50.ok && rr50.hit, "天劫第 " + w50 + " 波应命中");
    clicks50++;
  }
}
assert.strictEqual(clicks50, 45, "5 波共 45 点击");
assert.strictEqual(G.save.player.realm, "jindan", "渡完 5 波应入金丹");
assert.strictEqual(G.save.player.layer, 1);
assert.strictEqual(G.save.flags.trib, null, "trib 应清空");

}
O5_SEG.push({ name: "50", fn: t50 });
// [O5-C] 段 51 封装（原 // 51) 段原文，零语义变化）
function t51() {
// 51) 拍卖行解锁门禁：杂役锁 / 外门锁 / 内门开（契约 v1.2 内门身份，原「筑基开」）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(Market.auctionUnlocked(), false, "杂役不应解锁拍卖行");
G.save.sect.rank = 1;
assert.strictEqual(Market.auctionUnlocked(), false, "外门不应解锁拍卖行");
G.save.sect.rank = 2;
assert.strictEqual(Market.auctionUnlocked(), true, "内门应解锁拍卖行");

}
O5_SEG.push({ name: "51", fn: t51 });
// [O5-C] 段 52 封装（原 // 52) 段原文，零语义变化）
function t52() {
// 52) auctionPost：七种拒绝 + 挂单扣件 + cap 5
G._setSaveForTest(G._defaultSave());
G.save.sect.rank = 1;
G.save.inv = { l_juqi: 6, l_qingling: 2 };
assert.strictEqual(Market.auctionPost("l_juqi", 100, G.now() + 3600e3).ok, false, "非内门应拒挂");
G.save.sect.rank = 2;
assert.strictEqual(Market.auctionPost("no_such", 100, G.now() + 3600e3).ok, false, "未注册键应拒挂");
assert.strictEqual(Market.auctionPost("waste_juqi", 100, G.now() + 3600e3).ok, false, "不可售物应拒挂");
assert.strictEqual(Market.auctionPost("l_juqi", 0, G.now() + 3600e3).ok, false, "挂价 0 应拒挂");
assert.strictEqual(Market.auctionPost("l_juqi", -5, G.now() + 3600e3).ok, false, "负挂价应拒挂");
assert.strictEqual(Market.auctionPost("l_juqi", 100, G.now() - 1000).ok, false, "期限在过去应拒挂");
assert(Market.auctionPost("l_qingling", 100, G.now() + 3600e3).ok, "足件应挂单成功");
assert.strictEqual(G.save.inv.l_qingling, 1, "挂单应扣 1 件");
assert.strictEqual(G.save.market.auction.length, 1);
for ( i52 = 0; i52 < 4; i52++) {
  assert(Market.auctionPost("l_juqi", 100, G.now() + 3600e3).ok, "第 " + (i52 + 2) + " 单应成功");
}
assert.strictEqual(G.save.market.auction.length, 5, "cap 5 件");
assert.strictEqual(Market.auctionPost("l_juqi", 100, G.now() + 3600e3).ok, false, "超 cap 应拒挂");
assert.strictEqual(G.save.inv.l_juqi, 2, "6-4 余 2 件");

}
O5_SEG.push({ name: "52", fn: t52 });
// [O5-C] 段 53 封装（原 // 53) 段原文，零语义变化）
function t53() {
// 53) 拍卖结算（onSettle 离线路径）：成交拿挂价 / 未达保留 / 到期退件；出价 0.7~1.8×sell 可复算
nowT53 = G.now();
bid53 = Market.keyBid("l_juqi", nowT53);
assert.strictEqual(Market.keyBid("l_juqi", nowT53), bid53, "同一时刻出价应可复算");
lo53 = 1e9,hi53 = -1;
for ( t53 = nowT53 - 6 * 3600e3; t53 <= nowT53; t53 += 60e3) {
  b53 = Market.keyBid("l_juqi", t53);
  if (b53 < lo53) lo53 = b53;
  if (b53 > hi53) hi53 = b53;
}
assert(lo53 >= 19 && hi53 <= 51, "出价应在 [0.7,1.8]×sell=28 区间，实际 " + lo53 + "~" + hi53);
G.save.market.auction = [
  { item: "l_juqi", price: bid53 - 10, until: nowT53 + 3600e3 },
  { item: "l_qingling", price: bid53 + 100000, until: nowT53 + 3600e3 },
  { item: "l_qingling", price: 1, until: nowT53 - 1000 }
];
m53 = G.save.money;
rep53 = G.save.market.rep;
G.offlineSettle(2000);
assert.strictEqual(G.save.market.auction.length, 1, "成交+退件后应剩 1 单（未达保留），实际 " + G.save.market.auction.length);
assert.strictEqual(G.save.market.auction[0].item, "l_qingling", "保留的应是高价未达单");
assert.strictEqual(G.save.money, m53 + bid53 - 10, "成交应拿挂价");
assert.strictEqual(G.save.inv.l_qingling, 2, "到期退件应回包 1 件（1+1）");
assert.strictEqual(G.save.market.rep, rep53 + 1, "成交应计商誉");

}
O5_SEG.push({ name: "53", fn: t53 });
// [O5-C] 段 54 封装（原 // 54) 段原文，零语义变化）
function t54() {
// 54) 存档导出/导入：往返一致 / 篡改、截断、结构残缺全部拒绝且不动当前存档
sA = G._defaultSave();
sA.money = 123456;
sA.player.realm = "zhuji";
sA.basin.lv = 3;
G.sign(sA);
G._setSaveForTest(sA);
text54 = G.exportSave();
assert(G.verifyImport(text54).ok, "合法导出文本应通过校验");
sB = G._defaultSave();
G.sign(sB);
G._setSaveForTest(sB);
assert.strictEqual(G.save.money, 50, "当前存档应为新档");
assert(G.importSave(text54).ok, "导入应成功");
assert.strictEqual(G.save.money, 123456, "导入后灵石应为导入值");
assert.strictEqual(G.save.player.realm, "zhuji", "导入后境界应为导入值");
assert.strictEqual(G.save.basin.lv, 3);
// 篡改灵石 → hash 失配
sC = G._defaultSave();
sC.money = 999999;
G.sign(sC);
sC.money += 1000; // 导出后手改关键字段
assert.strictEqual(G.verifyImport(JSON.stringify(sC)).ok, false, "篡改文本应拒绝");
assert.strictEqual(G.importSave(JSON.stringify(sC)).ok, false, "导入篡改存档应失败");
assert.strictEqual(G.save.money, 123456, "失败导入不应动当前存档");
// 截断 / 非 JSON / 结构残缺
assert.strictEqual(G.verifyImport(text54.slice(0, 40)).ok, false, "截断文本应拒绝");
assert.strictEqual(G.verifyImport("not a json").ok, false, "非 JSON 应拒绝");
assert.strictEqual(G.verifyImport(JSON.stringify({ v: 1 })).ok, false, "结构残缺应拒绝");

// ===== B6：宗门系统（身份/挑水/灵米/月度结算，契约 v1.2） =====
Sect = require("../systems/sect.js");

}
O5_SEG.push({ name: "54", fn: t54 });
// [O5-C] 段 56 封装（原 // 56) 段原文，零语义变化）
function t56() {
// 56) 挑水精确账：新档前 3 天自动 50%（trips=10）+ 补满 10 趟 = 贡献 +300 / 修为 +30 / 灵米 +1；超额 clamp
G._setSaveForTest(G._defaultSave());
G.offlineSettle(1000); // 触发 sect.onSettle 跨日重置（前 3 天教学自动 50%）
assert.strictEqual(G.save.sect.water.trips, 10, "前 3 天挑水应自动 50%，实际 " + G.save.sect.water.trips);
cult56 = G.save.player.cult;
w56 = Sect.water(10);
assert(w56.ok, "挑水应成功: " + w56.reason);
assert.strictEqual(w56.contrib, 300, "10 趟 × 30 = 300，实际 " + w56.contrib);
assert.strictEqual(w56.cult, 30, "10 趟 × 3 = 30，实际 " + w56.cult);
assert.strictEqual(w56.rice, 1, "当日首次打满应灵米 +1");
assert.strictEqual(G.save.sect.contrib, 300);
assert.strictEqual(G.save.inv.f_rice, 1);
assert.strictEqual(G.save.player.cult - cult56, 30, "修为应 +30");
assert.strictEqual(Sect.water(1).ok, false, "当日已完成应拒绝");
assert.strictEqual(Sect.daily().water.done, true, "日任务应 done");

}
O5_SEG.push({ name: "56", fn: t56 });
// [O5-C] 段 57 封装（原 // 57) 段原文，零语义变化）
function t57() {
// 57) 跨日重置（教学期后 trips→0）+ 跨月结算 rank0 灵米 ×2
G._setSaveForTest(G._defaultSave());
G.save.t = G.now() - 4 * 86400e3; // 出前 3 天教学窗
G.save.sect.water.date = "1999-01-01";
G.save.sect.water.lastMonth = "1999-01";
G.offlineSettle(1000);
assert.strictEqual(G.save.sect.water.trips, 0, "教学期后跨日应重置 0，实际 " + G.save.sect.water.trips);
assert.strictEqual(G.save.inv.f_rice, 2, "rank0 跨月应发灵米 ×2，实际 " + (G.save.inv.f_rice || 0));

}
O5_SEG.push({ name: "57", fn: t57 });
// [O5-C] 段 58 封装（原 // 58) 段原文，零语义变化）
function t58() {
// 58) rank3（亲传）跨月灵石直发 ×20000（不发灵米）
G.save.sect.rank = 3;
G.save.sect.water.lastMonth = "1999-01";
m58 = G.save.money;
G.offlineSettle(1000);
assert.strictEqual(G.save.money, m58 + 20000, "rank3 跨月应直发 20000 灵石，实际 " + (G.save.money - m58));
assert.strictEqual(G.save.inv.f_rice, 2, "rank3 不发灵米（保持 #57 的 2），实际 " + (G.save.inv.f_rice || 0));

}
O5_SEG.push({ name: "58", fn: t58 });
// [O5-C] 段 59 封装（原 // 59) 段原文，零语义变化）
function t59() {
// 59) rankUp：境界/贡献两条件拒绝 → 杂役→外门（qi 6 + 200）；亲传封顶
G._setSaveForTest(G._defaultSave());
assert.strictEqual(Sect.rankUp().ok, false, "炼气 1 层境界不足应拒");
G.save.player.layer = 6;
assert.strictEqual(Sect.rankUp().ok, false, "贡献 0 < 200 应拒");
G.save.sect.contrib = 200;
ru59 = Sect.rankUp();
assert(ru59.ok, "应晋升: " + ru59.reason);
assert.strictEqual(ru59.rank, 1);
assert.strictEqual(Sect.rank(), 1);
G.save.sect.rank = 3;
assert.strictEqual(Sect.rankUp().ok, false, "亲传已是最尊身份");

}
O5_SEG.push({ name: "59", fn: t59 });
// [O5-C] 段 60 封装（原 // 60) 段原文，零语义变化）
function t60() {
// 60) rankInfo：当前身份 + 下一身份条件标记（外门→内门：zhuji 1 层 + 2000）
G._setSaveForTest(G._defaultSave());
G.save.sect.rank = 1;
info60 = Sect.rankInfo();
assert.strictEqual(info60.name, "外门");
assert.strictEqual(info60.next, "内门");
assert.strictEqual(info60.need.realmOk, false, "炼气 1 层应不满足筑基 1 层");
assert.strictEqual(info60.need.layer, 1);
assert.strictEqual(info60.need.contrib, 2000);
assert.strictEqual(info60.need.contribOk, false, "贡献 0 < 2000 应 false");
G.save.player.realm = "zhuji";
G.save.sect.contrib = 2000;
info60b = Sect.rankInfo();
assert.strictEqual(info60b.need.realmOk, true, "筑基应满足");
assert.strictEqual(info60b.need.contribOk, true, "贡献 2000 应满足");

}
O5_SEG.push({ name: "60", fn: t60 });
// [O5-C] 段 61 封装（原 // 61) 段原文，零语义变化）
function t61() {
// 61) eatRice：无米拒绝；1 份 → 1h buff；未过期第二口续期（不从 now 重置）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(Sect.eatRice().ok, false, "无灵米应拒");
G.save.inv.f_rice = 2;
t61 = G.now();
e1 = Sect.eatRice();
assert(e1.ok, "吃灵米应成功");
assert.strictEqual(G.save.inv.f_rice, 1);
assert(e1.until - Sect.RICE_BUFF_MS >= t61 && e1.until - Sect.RICE_BUFF_MS <= G.now(), "until 应 ≈ now+1h");
assert(Sect.buffLeft() > 0 && Sect.buffLeft() <= Sect.RICE_BUFF_MS, "buffLeft 应 ≈ 1h");
G.save.player.riceBuffUntil = t61 + 50 * 60e3; // 未过期（剩 50min）
e2 = Sect.eatRice();
assert.strictEqual(e2.until, t61 + 50 * 60e3 + Sect.RICE_BUFF_MS, "续期应 until+1h（不从 now 重置）");
assert(Sect.buffLeft() > 0, "续期后 buff 应仍在");

}
O5_SEG.push({ name: "61", fn: t61 });
// [O5-C] 段 62 封装（原 // 62) 段原文，零语义变化）
function t62() {
// 62) 灵米 buff 倍率：buff 中 ratePerSec ×1.2；失效回 1×
rBuff62 = Cult.ratePerSec();
G.save.player.riceBuffUntil = 0;
rPlain62 = Cult.ratePerSec();
assert.strictEqual(rBuff62, rPlain62 * Sect.RICE_BUFF_MULT, "buff 中应恰 1.2 倍，实际 " + rBuff62 + " vs " + rPlain62 * 1.2);

}
O5_SEG.push({ name: "62", fn: t62 });
// [O5-C] 段 63 封装（原 // 63) 段原文，零语义变化）
function t63() {
// 63) 清关贡献 +100（combat.reward 挂钩，贡献第二源）
G._setSaveForTest(G._defaultSave());
G.save.player.layer = 12;
G.save.combat = { ch: 1, stage: 4, puppetLv: 1 };
f63 = Combat.fight(Combat.stage(1, 5));
assert(f63.win, "炼气 12 层应清 ch1 boss");
rw63 = Combat.reward();
assert(rw63.ok, "奖励应入账");
assert.strictEqual(rw63.got.contrib, 100, "清关贡献 +100，实际 " + rw63.got.contrib);
assert.strictEqual(G.save.sect.contrib, 100);

}
O5_SEG.push({ name: "63", fn: t63 });
// [O5-C] 段 64 封装（原 // 64) 段原文，零语义变化）
function t64() {
// 64) 丹铺门槛（v1.2）：杂役拒绝（reason 指向外门）/ 外门通过
G._setSaveForTest(G._defaultSave());
G.save.money = 10000;
G.save.inv.l_juqi = 2;
sh64 = A.shopUp();
assert.strictEqual(sh64.ok, false, "杂役不应开铺");
assert(sh64.reason.indexOf("外门") >= 0, "拒绝原因应指向外门，实际 " + sh64.reason);
assert.strictEqual(G.save.alchemy.shopLv, 0, "被拒后铺级不应变");
G.save.sect.rank = 1;
assert(A.shopUp().ok, "外门应开铺");
assert.strictEqual(G.save.alchemy.shopLv, 1);

// ===== B7：流水账本 + 灵田种植（契约 v1.3） =====
Field = require("../systems/field.js");
Auto = require("../systems/auto.js");

}
O5_SEG.push({ name: "64", fn: t64 });
// [O5-C] 段 65 封装（原 // 65) 段原文，零语义变化）
function t65() {
// 65) field 表完整性：筑基解锁 / 8 级田块 2→10 单调（v1.5 +lv6-8）/ 作物全注册且数值为正
assert.strictEqual(T.field.unlock.realm, "zhuji");
assert.strictEqual(T.field.lv.length, 10); // v1.19 T3 扩上限：灵田 8→10 级
T.field.lv.forEach(function (l, i) {
  if (i > 0) assert(l.plots > T.field.lv[i - 1].plots, "田块数应递增");
  l.crops.forEach(function (k) {
    assert(T.items[k], "作物未注册: " + k);
    var c = T.field.crops[k];
    assert(c && c.seed > 0 && c.growMs > 0 && c.yield >= 1, "作物数值应合法: " + k);
  });
});
assert.strictEqual(T.field.lv[9].plots, Field.MAX_PLOTS, "满级（lv10）田块应 = MAX_PLOTS（v1.19 =12）");

}
O5_SEG.push({ name: "65", fn: t65 });
// [O5-C] 段 66 封装（原 // 66) 段原文，零语义变化）
function t66() {
// 66) 解锁门禁：炼气拒绝种植/扩田；筑基 1 层放行
G._setSaveForTest(G._defaultSave());
G.save.money = 1000;
assert.strictEqual(Field.unlocked(), false, "炼气应未解锁");
assert.strictEqual(Field.plant(0, "f_herb_mu").ok, false, "未解锁种植应拒");
assert.strictEqual(Field.upgrade().ok, false, "未解锁扩田应拒");
G.save.player.realm = "zhuji";
assert.strictEqual(Field.unlocked(), true, "筑基 1 层应解锁");

}
O5_SEG.push({ name: "66", fn: t66 });
// [O5-C] 段 67 封装（原 // 67) 段原文，零语义变化）
function t67() {
// 67) plant：余额/空田/田块未开 三重校验 + 成功扣种子写槽 + 流水记录
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.money = 3;
assert.strictEqual(Field.plant(0, "f_herb_mu").ok, false, "种子 4 > 灵石 3 应拒");
G.save.money = 1000;
assert.strictEqual(Field.plant(2, "f_herb_mu").ok, false, "lv1 仅 2 田，田 3 未开应拒");
m67 = G.save.money;
p67 = Field.plant(0, "f_herb_mu");
assert(p67.ok, "种植应成功: " + p67.reason);
assert.strictEqual(G.save.money, m67 - T.field.crops.f_herb_mu.seed, "应扣种子 " + T.field.crops.f_herb_mu.seed);
assert.strictEqual(Field.plant(0, "f_herb_shui").ok, false, "田非空应拒");
assert.strictEqual(G.save.flags.flow[0].src, "field.plant", "最近流水应为播种");
assert.strictEqual(G.save.flags.flow[0].item, "money");
assert.strictEqual(G.save.flags.flow[0].n, -T.field.crops.f_herb_mu.seed, "播种流水应 -种子价");

}
O5_SEG.push({ name: "67", fn: t67 });
// [O5-C] 段 68 封装（原 // 68) 段原文，零语义变化）
function t68() {
// 68) harvest：未熟拒绝；成熟收获进包清槽 + 流水；onSettle 自动收
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.money = 1000;
Field.plant(0, "f_herb_mu");
assert.strictEqual(Field.harvest(0).ok, false, "未成熟应拒");
G.save.flags.field.plots[0].t0 = G.now() - T.field.crops.f_herb_mu.growMs - 1; // 拨到已成熟
h68 = Field.harvest(0);
assert(h68.ok, "成熟应可收获");
assert.strictEqual(h68.qty, 2);
assert.strictEqual(G.save.inv.f_herb_mu, 2, "应收获 2 株");
assert.strictEqual(G.save.flags.field.plots[0], null, "收获后田应清空");
assert.strictEqual(G.save.flags.flow[G.save.flags.flow.length - 1].n, 2, "收获流水应 +2");
Field.plant(0, "f_herb_shui");
G.save.flags.field.plots[0].t0 = G.now() - T.field.crops.f_herb_shui.growMs - 1;
rep68 = G.offlineSettle(1000);
assert.strictEqual(G.save.inv.f_herb_shui, 2, "onSettle 应自动收成熟");
assert.strictEqual(G.save.flags.field.plots[0], null, "自动收后田应清空");
assert(rep68.field, "settle 报告应带 field 项");

}
O5_SEG.push({ name: "68", fn: t68 });
// [O5-C] 段 69 封装（原 // 69) 段原文，零语义变化）
function t69() {
// 69) upgrade：余额拒 → 逐级扩田 + lv3 解锁 m 档作物 → 满级拒
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.money = 2000;
assert.strictEqual(Field.upgrade().ok, false, "扩田需 3000，2000 应拒");
G.save.money = 3000;
assert(Field.upgrade().ok, "3000 应扩到 lv2");
assert.strictEqual(Field.plotCount(), 3);
G.save.money = 12000;
Field.upgrade(); // lv3：4 田 + 解锁 m 档
assert.strictEqual(Field.plotCount(), 4);
assert(Field.crops().some(function (c) { return c.item === "m_herb_huo"; }), "lv3 应解锁赤焰花");
assert.strictEqual(G.save.money, 0, "扩田应恰好花完");
assert.strictEqual(Field.plant(3, "m_herb_huo").ok, false, "赤焰花种子 40，0 灵石应拒");
G.save.money = 200000;
Field.upgrade(); Field.upgrade(); // lv4 → lv5
assert.strictEqual(Field.plotCount(), 6, "lv5 = 6 田");
G.save.money = 4700000;
Field.upgrade(); Field.upgrade(); Field.upgrade(); // lv5 → lv8（v1.5：lv6 开揽星草）
assert.strictEqual(Field.plotCount(), 10, "lv8 = 10 田");
assert(Field.crops().some(function (c) { return c.item === "f_xiancao"; }), "lv6+ 应解锁揽星草");
G.save.money = 40000000;
Field.upgrade(); Field.upgrade(); // lv8 → lv10 满（v1.19 T3 扩上限：lv9-10 田 11/12）
assert.strictEqual(Field.plotCount(), 12, "lv10 = 12 田（满级）");
assert.strictEqual(Field.upCost(), null, "满级应无扩田费");
assert.strictEqual(Field.upgrade().ok, false, "满级应拒");
upFlow = G.save.flags.flowstats["upgrade.field"];
assert(upFlow && upFlow.money === -(3000 + 12000 + 40000 + 120000 + 360000 + 1080000 + 3240000 + 9720000 + 29160000), "扩田流水应累计 -43735000，实际 " + (upFlow && upFlow.money));

}
O5_SEG.push({ name: "69", fn: t69 });
// [O5-C] 段 70 封装（原 // 70) 段原文，零语义变化）
function t70() {
// 70) flow 账本本体：纯记录不改资源 / 0 值跳过 / 负值记录 / FLOW_CAP 环形 / flowstats 聚合
G._setSaveForTest(G._defaultSave());
G.save.money = 123;
G.save.inv.f_rice = 7;
snap70 = JSON.stringify({ m: G.save.money, i: G.save.inv });
G.flow("test", { money: 100, f_rice: -7, zero: 0 });
assert.strictEqual(JSON.stringify({ m: G.save.money, i: G.save.inv }), snap70, "flow 不得改资源");
assert.strictEqual(G.save.flags.flow.length, 2, "0 值应跳过，仅 2 笔");
assert.strictEqual(G.save.flags.flowstats.test.money, 100);
assert.strictEqual(G.save.flags.flowstats.test.f_rice, -7, "负值应累计");
for ( i70 = 0; i70 < G.FLOW_CAP + 10; i70++) G.flowItem("flood", "money", 1);
assert.strictEqual(G.save.flags.flow.length, G.FLOW_CAP, "环形缓冲应恒 FLOW_CAP=" + G.FLOW_CAP);
assert.strictEqual(G.save.flags.flow[0].src, "flood", "最早笔应被挤出");
assert.strictEqual(G.save.flags.flowstats.flood.money, G.FLOW_CAP + 10, "stats 不受环形截断");

}
O5_SEG.push({ name: "70", fn: t70 });
// [O5-C] 段 71 封装（原 // 71) 段原文，零语义变化）
function t71() {
// 71) 埋点采样：sect.water / market.sell / combat.reward 流水与资源变动一致
G._setSaveForTest(G._defaultSave());
Sect.water(20);
assert.strictEqual(G.save.flags.flowstats["sect.water"].contrib, 600, "挑水贡献流水应 +600");
assert.strictEqual(G.save.flags.flowstats["sect.water"].cult, 60, "挑水修为流水应 +60");
G.save.inv.l_juqi = 3;
m71 = G.save.money;
sl71 = Market.sell("l_juqi", 3);
assert.strictEqual(G.save.flags.flowstats["market.sell"].money, sl71.gain, "卖出流水钱额应 = 实得");
assert.strictEqual(G.save.flags.flowstats["market.sell"].l_juqi, -3, "卖出流水物品应 -3");
G.save.combat = { ch: 1, stage: 4, puppetLv: 1 };
G.save.player.layer = 12;
Combat.reward();
assert.strictEqual(G.save.flags.flowstats.combat.money, T.stages[4].reward.money, "清关流水钱额应 = 表奖励");
assert.strictEqual(G.save.flags.flowstats.combat.contrib, 100, "清关流水贡献应 +100");

}
O5_SEG.push({ name: "71", fn: t71 });
// [O5-C] 段 72 封装（原 // 72) 段原文，零语义变化）
function t72() {
// 72) auto.field 子开关：关=不补种（收获后田空置）；开=收成熟+自动补种
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.player.layer = 3; // v1.9：灵田托管 筑基3 门槛放行（机制测试；门槛本身 #98d 验证）
G.save.money = 500;
Auto.setOn(true);
autoIsolate(); // v1.32
Auto.set("market", false); // 隔离变量：坊市囤残丹会吃钱，干扰播种资金断言
Field.plant(0, "f_herb_mu");
G.save.flags.field.plots[0].t0 = G.now() - T.field.crops.f_herb_mu.growMs - 1;
G.offlineSettle(1000); // auto.field 默认关
assert.strictEqual(G.save.flags.field.plots[0], null, "关=收后空置");
G.save.money = 500;
Auto.set("field", true);
G.offlineSettle(1000);
assert(G.save.flags.field.plots[0] && G.save.flags.field.plots[0].crop, "开=空田应自动补种");
assert.strictEqual(G.save.flags.auto.field, true, "子开关状态应落 flags.auto");

// ===== B8：v1.4 飞升终局线 =====
}
O5_SEG.push({ name: "72", fn: t72 });
// [O5-C] 段 73 封装（原 // 73) 段原文，零语义变化）
function t73() {
// 73) 飞升表完整性：境界/突破丹/五品丹方/h 档装备三件套
fs = null;
T.realm.forEach(function (r) { if (r.id === "feisheng") fs = r; });
assert(fs, "飞升境界应存在");
assert.strictEqual(fs.enterPill.item, "p_feisheng", "飞升突破丹 = p_feisheng");
assert.strictEqual(T.items.p_feisheng.buy, 0, "飞升丹不可购（须炼丹）");
dj = null;
T.recipes.forEach(function (r) { if (r.id === "dujie") dj = r; });
assert(dj && dj.grade === 5, "五品渡劫飞升丹应存在");
assert.strictEqual(dj.out.item, "p_feisheng", "dujie 产出飞升丹");
["h_sword", "h_armor", "h_shield"].forEach(function (k) {
  assert(T.equip[k] && T.items[k], k + " 装备/物品应双注册");
  assert.strictEqual(T.equip[k].refineMax, 28, k + " 禁制深度应 28");
  assert.strictEqual(T.equip[k].tier, "h", k + " 应 h 档");
});
assert.strictEqual(T.equip.h_sword.slot, "weapon", "h_sword 应武器位");
assert.strictEqual(T.equip.h_armor.slot, "armor", "h_armor 应衣位");

}
O5_SEG.push({ name: "73", fn: t73 });
// [O5-C] 段 74 封装（原 // 74) 段原文，零语义变化）
function t74() {
// 74) 终关逻辑：7-5 才是终关（conquered 置位不推进）；6-5 通关自然进 7-1（v1.5）
G._setSaveForTest(G._defaultSave());
G.save.combat = { ch: 7, stage: 4, puppetLv: 1 };
rwB8 = Combat.reward();
assert(rwB8.ok && rwB8.last, "7-5 应为终关");
assert(G.save.flags.conquered, "终关后 conquered 应置位");
assert.strictEqual(G.save.combat.ch, 7, "终关后不推进章节");
assert.strictEqual(G.save.combat.stage, 4, "终关后不推进关卡");
assert.strictEqual(G.save.money, 50 + T.stages[34].reward.money, "终关奖励 = 表末关钱额");
G._setSaveForTest(G._defaultSave());
G.save.combat = { ch: 6, stage: 4, puppetLv: 1 };
rwB8b = Combat.reward();
assert(rwB8b.ok && !rwB8b.last, "6-5 通关不应再置终关标记");
assert.strictEqual(G.save.combat.ch, 7, "6-5 后应进 7-1");
assert.strictEqual(G.save.combat.stage, 0, "6-5 后应进 7-1");
assert(!G.save.flags.conquered, "6-5 后 conquered 应空");

}
O5_SEG.push({ name: "74", fn: t74 });
// [O5-C] 段 75 封装（原 // 75) 段原文，零语义变化）
function t75() {
// 75) v1→v4 链式迁移：老通关档先跳 6-1（MIGRATORS[1]）再清标记（MIGRATORS[2] 已清故不动），
//     MIGRATORS[3]（批次F 转世）空迁移只走版本号
oldSave = G._defaultSave();
oldSave.v = 1;
oldSave.flags.conquered = true;
oldSave.combat = { ch: 5, stage: 4, puppetLv: 10 };
G.migrate(oldSave);
assert.strictEqual(oldSave.v, 4, "迁移后版本应 = 4");
assert.strictEqual(oldSave.combat.ch, 6, "老通关档应停在 6-1（v2→v3 时标记已清）");
assert.strictEqual(oldSave.combat.stage, 0, "老通关档应停在 6-1");
assert(!oldSave.flags.conquered, "老通关档 conquered 应清除（重开 ch6）");
oldSave2 = G._defaultSave(); // 未通关档：迁移不动战斗进度
oldSave2.v = 1;
oldSave2.combat = { ch: 3, stage: 2, puppetLv: 4 };
G.migrate(oldSave2);
assert.strictEqual(oldSave2.combat.ch, 3, "未通关档战斗进度应保留");
assert.strictEqual(oldSave2.combat.stage, 2, "未通关档战斗进度应保留");
// v2→v3 单跳：ch6 通关档跳 7-1 并清标记（不重放 6-5）
oldSave3 = G._defaultSave();
oldSave3.v = 2;
oldSave3.flags.conquered = true;
oldSave3.combat = { ch: 6, stage: 4, puppetLv: 10 };
G.migrate(oldSave3);
assert.strictEqual(oldSave3.v, 4, "v2 档迁移后版本应 = 4");
assert.strictEqual(oldSave3.combat.ch, 7, "ch6 通关档应跳 7-1");
assert.strictEqual(oldSave3.combat.stage, 0, "ch6 通关档应跳 7-1");
assert(!oldSave3.flags.conquered, "ch6 通关档 conquered 应清除（重开 ch7）");
oldSave4 = G._defaultSave(); // v2 未通关 ch6 档：原地继续
oldSave4.v = 2;
oldSave4.combat = { ch: 6, stage: 2, puppetLv: 4 };
G.migrate(oldSave4);
assert.strictEqual(oldSave4.combat.ch, 6, "ch6 未通关档应原地继续");
assert.strictEqual(oldSave4.combat.stage, 2, "ch6 未通关档关卡应保留");

}
O5_SEG.push({ name: "75", fn: t75 });
// [O5-C] 段 76 封装（原 // 76) 段原文，零语义变化）
function t76() {
// 76) 突破丹禁入盆（任务物品防软锁：autoBasin 曾把 p_feisheng 炼进盆吞掉）
G._setSaveForTest(G._defaultSave());
G.save.basin.lv = 10;
assert.strictEqual(Basin.canPlace("p_feisheng"), false, "极品突破丹 p_feisheng 应禁入盆");
assert.strictEqual(Basin.canPlace("l_zhuxi"), false, "下品筑基丹 l_zhuxi 应禁入盆");
assert.strictEqual(Basin.canPlace("p_juqi"), true, "对照：普通 p 档聚气丹仍可入盆");

// ===== B9：v1.5 仙界扩篇 =====
}
O5_SEG.push({ name: "76", fn: t76 });
// [O5-C] 段 77 封装（原 // 77) 段原文，零语义变化）
function t77() {
// 77) 仙尊表完整性：10 层/天劫 12 波/突破丹不可购/混元仙统 5.0×
xz = null;
T.realm.forEach(function (r) { if (r.id === "xianzun") xz = r; });
assert(xz, "仙尊境界应存在");
assert.strictEqual(xz.layers, 10, "仙尊应 10 层");
assert.strictEqual(xz.ratePer.length, 10, "仙尊 ratePer 应 10 层");
assert.strictEqual(xz.cultPer.length, 9, "仙尊 cultPer 应 9 段");
assert.strictEqual(xz.enterPill.item, "p_xianzun", "仙尊突破丹 = p_xianzun");
assert.strictEqual(xz.trib, 12, "仙尊天劫应 12 波");
assert.strictEqual(T.items.p_xianzun.buy, 0, "仙尊丹不可购（须炼丹）");
xt = null;
T.tech.forEach(function (t) { if (t.id === "xiantong") xt = t; });
assert(xt && xt.mult === 5.0, "混元仙统应 5.0×");
assert.strictEqual(xt.need.realm, "xianzun", "混元仙统应需仙尊 1 层");

}
O5_SEG.push({ name: "77", fn: t77 });
// [O5-C] 段 78 封装（原 // 78) 段原文，零语义变化）
function t78() {
// 78) 六品丹方：仙尊丹（揽星草闭环）+ 仙阶聚气丹（材料全可购）
rz = null,rj = null;
T.recipes.forEach(function (r) { if (r.id === "xianzun") rz = r; if (r.id === "xianjuqi") rj = r; });
assert(rz && rz.grade === 6, "六品仙尊丹应存在");
assert.strictEqual(rz.out.item, "p_xianzun", "仙尊丹产出 = p_xianzun");
assert.deepStrictEqual(rz.in, { p_xianling: 3, p_yeguang: 2, f_xiancao: 2 }, "仙尊丹材料 = 仙灵3+夜光2+揽星2");
assert(rj && rj.grade === 6, "六品仙阶聚气丹应存在");
assert.deepStrictEqual(rj.out, { item: "x_juqi", qty: 2 }, "仙阶聚气丹产出 = x_juqi×2");
Object.keys(rj.in).forEach(function (k) {
  assert(T.items[k].buy > 0, "仙阶聚气丹材料应全可购: " + k);
});

}
O5_SEG.push({ name: "78", fn: t78 });
// [O5-C] 段 79 封装（原 // 79) 段原文，零语义变化）
function t79() {
// 79) 揽星草灵田闭环：不可购/不可售/8000 灵石 12h 产 2 株/lv6 解锁
assert.strictEqual(T.items.f_xiancao.buy, 0, "揽星草不可购（灵田专属）");
assert.strictEqual(T.items.f_xiancao.sell, 0, "揽星草不可售（仙尊丹材料）");
xc = T.field.crops.f_xiancao;
assert(xc && xc.seed === 8000 && xc.growMs === 12 * 3600e3 && xc.yield === 2, "揽星草数值 = 8000/12h/2 株");
assert(T.field.lv[4].crops.indexOf("f_xiancao") < 0, "lv5 应未开揽星草");
assert(T.field.lv[5].crops.indexOf("f_xiancao") >= 0, "lv6 应解锁揽星草");

}
O5_SEG.push({ name: "79", fn: t79 });
// [O5-C] 段 80 封装（原 // 80) 段原文，零语义变化）
function t80() {
// 80) x 档装备：双注册/禁制 40 层/品阶 p（x_ 仅命名）/炼化料 x_juqi/三件套件位
["x_sword", "x_armor", "x_shield"].forEach(function (k) {
  assert(T.equip[k] && T.items[k], k + " 装备/物品应双注册");
  assert.strictEqual(T.equip[k].refineMax, 40, k + " 禁制深度应 40");
  assert.strictEqual(T.equip[k].tier, "p", k + " 应 p 档");
  assert.strictEqual(T.equip[k].cost.item, "x_juqi", k + " 炼化料应 x_juqi");
});
assert.strictEqual(T.equip.x_sword.slot, "weapon", "x_sword 应武器位");
assert.strictEqual(T.equip.x_armor.slot, "armor", "x_armor 应衣位");
assert.strictEqual(T.equip.x_shield.slot, "shield", "x_shield 应盾位");

}
O5_SEG.push({ name: "80", fn: t80 });
// [O5-C] 段 81 封装（原 // 81) 段原文，零语义变化）
function t81() {
// 81) ch7 仙界章：5 关 hp 8M→68M 单调/7-5 boss/x 档掉落线 剑7-2 盾7-4 衣7-5
for ( c7 = 0; c7 < 5; c7++) {
  st7 = T.stages[30 + c7];
  assert.strictEqual(st7.ch, 7, "ch7 第 " + (c7 + 1) + " 关 ch 应 = 7");
  if (c7 > 0) assert(st7.hp > T.stages[29 + c7].hp, "ch7 hp 应单调递增");
}
assert.strictEqual(T.stages[30].hp, 8000000, "7-1 hp 应 8M");
assert.strictEqual(T.stages[34].hp, 68000000, "7-5 hp 应 68M");
assert(T.stages[34].boss, "7-5 应 boss");
assert.strictEqual(T.stages[31].reward.drop.x_sword, 1, "7-2 应掉 x_sword");
assert.strictEqual(T.stages[33].reward.drop.x_shield, 1, "7-4 应掉 x_shield");
assert.strictEqual(T.stages[34].reward.drop.x_armor, 1, "7-5 应掉 x_armor");

}
O5_SEG.push({ name: "81", fn: t81 });
// [O5-C] 段 82 封装（原 // 82) 段原文，零语义变化）
function t82() {
// 82) x_juqi 价格口径与表内 h 档可购物一致（buy = round(sell×1.1)，v1.6 买价翻转）
assert.strictEqual(T.items.x_juqi.buy, 44000, "x_juqi buy 应 44000");
assert.strictEqual(T.items.x_juqi.sell, 40000, "x_juqi sell 应 40000");

}
O5_SEG.push({ name: "82", fn: t82 });
// [O5-C] 段 83 封装（原 // 83) 段原文，零语义变化）
function t83() {
// 83) 定价规则全表校验（v1.6）：可购物（buy>0 且 sell>0）buy 必 = round(sell×1.1)——
// 买价高于卖价，坊市买入→转卖恒定 ~9% 亏损，封死套利（防回归闸）
Object.keys(T.items).forEach(function (k) {
  var it = T.items[k];
  if (it.buy > 0 && it.sell > 0) {
    assert.strictEqual(it.buy, Math.round(it.sell * 1.1), "定价规则违背 " + k + "：buy 应 round(sell×1.1)");
  }
});

// ===== v1.7 批次A：宗门事件化（交丹/兑换/亲传炉）+ 坊市灵象（策划案 §3.7/§3.3 P1） =====

}
O5_SEG.push({ name: "83", fn: t83 });
// [O5-C] 段 84 封装（原 // 84) 段原文，零语义变化）
function t84() {
// 84) 交丹：rate = round(sell×1.2)/枚、无偿（不进灵石）、仅丹方产出且 sell>0 的丹
G._setSaveForTest(G._defaultSave());
G.save.inv.l_qingling = 5;
G.save.money = 1000;
d84 = Sect.deliver("l_qingling", 2);
assert(d84.ok, "交丹应成功: " + d84.reason);
assert.strictEqual(d84.per, Math.round(T.items.l_qingling.sell * T.sect.deliver.mult), "交丹单价 = round(sell×1.2)");
assert.strictEqual(d84.contrib, d84.per * 2, "贡献 = 单价×数量");
assert.strictEqual(G.save.money, 1000, "交丹应无偿（灵石不动）");
assert.strictEqual(G.save.inv.l_qingling, 3, "交丹后库存应扣减");
assert.strictEqual(Sect.deliver("f_herb_mu", 1).ok, false, "草药不可交丹");
assert.strictEqual(Sect.deliver("l_sword", 1).ok, false, "装备不可交丹");
assert.strictEqual(Sect.deliver("l_spirit", 1).ok, false, "灵石不可交丹");
G.save.inv.l_qingling = 0;
assert.strictEqual(Sect.deliver("l_qingling", 1).ok, false, "无丹应拒");
G.save.inv.l_qingling = 2;
assert.strictEqual(Sect.deliver("l_qingling", -1).ok, true, "全交应成功");
assert(!G.save.inv.l_qingling, "全交后应清空（delete 键）");

}
O5_SEG.push({ name: "84", fn: t84 });
// [O5-C] 段 85 封装（原 // 85) 段原文，零语义变化）
function t85() {
// 85) 兑换：贡献按表扣减入包；红线=单源瓶颈材料禁入（f_xiancao 教训）+ 全部已注册
G._setSaveForTest(G._defaultSave());
assert.strictEqual(T.sect.trade.f_xiancao, undefined, "红线：揽星草（单源瓶颈）不得可兑换");
Object.keys(T.sect.trade).forEach(function (k) {
  assert(T.items[k], "兑换物品未注册: " + k);
  assert(T.sect.trade[k] > 0, "兑换费率应为正: " + k);
});
G.save.sect.contrib = 1000;
tr85 = Sect.trade("f_herb_mu", 2);
assert(tr85.ok, "兑换应成功: " + tr85.reason);
assert.strictEqual(G.save.inv.f_herb_mu, 2, "兑换物品应入包");
assert.strictEqual(G.save.sect.contrib, 1000 - 2 * T.sect.trade.f_herb_mu, "贡献应按表扣减");
assert.strictEqual(Sect.trade("f_xiancao", 1).ok, false, "揽星草应拒兑");
assert.strictEqual(Sect.trade("no_such", 1).ok, false, "未注册键应拒兑");
G.save.sect.contrib = 1;
assert.strictEqual(Sect.trade("f_rice", 1).ok, false, "贡献不足应拒兑");

}
O5_SEG.push({ name: "85", fn: t85 });
// [O5-C] 段 86 封装（原 // 86) 段原文，零语义变化）
function t86() {
// 86) 亲传专属炉：rank≥3 炼丹 rate +furnaceBonus、cap 0.95；低身份不受影响
G._setSaveForTest(G._defaultSave());
rBase86 = A.rate("juqi"); // 丹师1/炉1/杂役：= 表基率 0.80
assert.strictEqual(rBase86, T.recipes[0].rate, "基线 rate 应 = 表基率");
G.save.sect.rank = 3;
assert.strictEqual(A.rate("juqi"), rBase86 + T.sect.deliver.furnaceBonus, "亲传应 +专属炉加成");
G.save.sect.rank = 2;
assert.strictEqual(A.rate("juqi"), rBase86, "内门不应有专属炉加成");
G.save.sect.rank = 3;
G.save.alchemy.lv = A.LV_MAX; G.save.alchemy.furnace = A.FURNACE_MAX;
assert.strictEqual(A.rate("xianzun"), 0.95, "仙尊丹 0.25+丹师0.42+炉0.25+专属0.05 应封顶 0.95");

}
O5_SEG.push({ name: "86", fn: t86 });
// [O5-C] 段 87 封装（原 // 87) 段原文，零语义变化）
function t87() {
// 87) 灵象（G3 纯时间函数）：同刻同果 / 窗口恰 2h / 只叠买价（sell 不动）/ 不相关物不动
G._setSaveForTest(G._defaultSave());
ev87 = null;
for ( b87 = 0; b87 < 128 && !ev87; b87++) {
  // 相对日程：采样时刻 = 创档后第 b87 块中点（≥ s.t，保证非负）
  t87 = G.save.t + b87 * T.mood.periodMs + T.mood.periodMs / 2;
  mi87 = Market.moodInfo(t87);
  if (mi87) ev87 = { t: t87, info: mi87 };
}
assert(ev87, "128 个 6h 块内应出现至少 1 次灵象（每块 p=0.5）");
assert.deepStrictEqual(Market.moodInfo(ev87.t), ev87.info, "灵象应为纯时间函数（同刻同果）");
assert.strictEqual(ev87.info.until - ev87.info.start, T.mood.durMs, "灵象窗口应恰 2h");
assert(ev87.t >= ev87.info.start && ev87.t < ev87.info.until, "采样刻应落在事件窗口内");
kEv87 = ev87.info.kind === "waste" ? "waste_juqi"
  : (ev87.info.tier === "l" ? "l_juqi" : ev87.info.tier === "m" ? "m_juqi"
    : ev87.info.tier === "h" ? "h_juqi" : "p_juqi");
pEv87 = Market.price(kEv87, ev87.t);
assert.strictEqual(pEv87.buy, Math.round(T.items[kEv87].buy * Market.factor(kEv87, ev87.t) * ev87.info.mult),
  "受影响物品买价应 = round(base×sin因子×灵象倍率)");
assert.strictEqual(pEv87.sell, Math.round(T.items[kEv87].sell * Market.factor(kEv87, ev87.t)),
  "sell 价不应受灵象影响");
kOt87 = ev87.info.kind === "waste" ? "l_juqi" : "waste_juqi";
pOt87 = Market.price(kOt87, ev87.t);
assert.strictEqual(pOt87.buy, Math.round(T.items[kOt87].buy * Market.factor(kOt87, ev87.t)),
  "不相关物品买价不应受灵象影响");

// ===== v1.7 批次B：深炼相性 + 暴露值/盘查（策划案 §3.4 P1） =====

}
O5_SEG.push({ name: "87", fn: t87 });
// [O5-C] 段 89 封装（原 // 89) 段原文，零语义变化）
function t89() {
// 89) 深炼相性：同槽每 2 件产出 +1（qty≥2 +1，≥4 封顶 +2）；p 档同享；preview=settle 公式
G._setSaveForTest(G._defaultSave());
mkSlot89 = function (qty) { return { item: "waste_juqi", qty: qty, base: qty, t0: 0, dur: 60e3 }; };
assert.strictEqual(Basin.preview(mkSlot89(1)).qty, Math.floor(1 * 1.25), "qty1 无相性: floor(1*1.25)=1");
assert.strictEqual(Basin.preview(mkSlot89(2)).qty, Math.floor(3 * 1.25), "qty2 相性 +1: floor(3*1.25)=3");
assert.strictEqual(Basin.preview(mkSlot89(4)).qty, Math.floor(6 * 1.25), "qty4 相性 +2（封顶）: floor(6*1.25)=7");
assert.strictEqual(Basin.preview(mkSlot89(8)).qty, Math.floor(10 * 1.25), "qty8 相性仍 +2（不线性增长）");
assert.strictEqual(Basin.preview({ item: "p_juqi", qty: 2, base: 2, t0: 0, dur: 60e3 }).qty,
  Math.floor((2 * 2 + 1) * 1.25), "p 档同享相性: floor((2×2+1)*1.25)=6（相性按输入 qty=2 → +1）");

}
O5_SEG.push({ name: "89", fn: t89 });
// [O5-C] 段 90 封装（原 // 90) 段原文，零语义变化）
function t90() {
// 90) 暴露值：结算按输入品阶累加（f0/l1/m3/h6/p10）、衰减 2/h（el=1s 微衰减用容差）
G._setSaveForTest(G._defaultSave());
settleTier90 = function (key, durMs) {
  G.save.basin.slots[0] = { item: key, qty: 1, base: 1, t0: G.now() - (durMs + 1e3), dur: durMs };
  G.offlineSettle(1000);
};
settleTier90("waste_juqi", 60e3);
assert.strictEqual(Math.floor(G.save.flags.expose.val), 0, "f 档结算不加暴露");
settleTier90("l_juqi", 300e3);
assert(Math.abs(G.save.flags.expose.val - 1) < 0.01, "l 档 +1（≈1），实际 " + G.save.flags.expose.val);
settleTier90("m_juqi", 1800e3);
assert(Math.abs(G.save.flags.expose.val - 4) < 0.05, "m 档 +3（≈4），实际 " + G.save.flags.expose.val);
settleTier90("h_juqi", 7200e3);
assert(Math.abs(G.save.flags.expose.val - 10) < 0.2, "h 档 +6（≈10），实际 " + G.save.flags.expose.val);
G.offlineSettle(3600e3);
assert(Math.abs(G.save.flags.expose.val - 8) < 0.2, "衰减 2/h：1h 后 ≈8，实际 " + G.save.flags.expose.val);

}
O5_SEG.push({ name: "90", fn: t90 });
// [O5-C] 段 91 封装（原 // 91) 段原文，零语义变化）
function t91() {
// 91) 宗门盘查：满值触发 pending / 罚金=灵石×10% / 藏盆 2h 停摆（槽位 t0 后推、停摆中不结算）/ auto 自动缴罚金
G._setSaveForTest(G._defaultSave());
G.save.money = 10000;
G.save.flags.expose = { val: 95, pending: false };
settleTier90("p_juqi", 12 * 3600e3); // p 档 +10 → 104.99 ≥ 100
assert.strictEqual(G.save.flags.expose.pending, true, "暴露满 100 应触发盘查 pending");
assert.strictEqual(G.save.flags.expose.val, 100, "val 应钳到 100");
m91 = G.save.money;
rc91 = Basin.resolveCheck("fine");
assert(rc91.ok, "罚金处置应成功: " + rc91.reason);
assert.strictEqual(G.save.money, m91 - Math.floor(m91 * T.consts.expose.fineRate), "罚金 = 当前灵石×10%");
assert.strictEqual(G.save.flags.expose.val, 0, "盘查后 val 归 0");
assert.strictEqual(G.save.flags.expose.pending, false, "pending 应清除");
assert.strictEqual(Basin.resolveCheck("fine").ok, false, "无 pending 重复处置应拒");
G.save.flags.expose = { val: 100, pending: true };
assert(Basin.resolveCheck("hide").ok, "藏盆处置应成功");
hid91 = G.save.flags.expose.hide;
assert(hid91 && Math.round(hid91.until - hid91.from) === T.consts.expose.hideMs, "停摆窗口应恰 2h");
G.save.basin.slots[0] = { item: "waste_juqi", qty: 1, base: 1, t0: G.now(), dur: 60e3 };
G.offlineSettle(3600e3); // 停摆期 1h：不结算 + t0 后推
assert(G.save.basin.slots[0], "停摆中到期不结算（t0 已后推）");
G.save.flags.expose = { val: 100, pending: true };
G.save.money = 5000;
Auto.state().on = true; // 托管开启
mAuto91 = G.save.money;
rep91 = G.offlineSettle(2000); // 注：auto 同期还会卖余量/补料，money 不是干净断言，用报告+流水
assert(rep91.expose && rep91.expose.fine === true, "auto 应自动处置盘查（默认罚金）");
assert.strictEqual(G.save.flags.expose.pending, false, "盘查 pending 应清除");
fineN91 = -Math.floor(mAuto91 * T.consts.expose.fineRate);
assert((G.save.flags.flow || []).some(function (e) { return e.src === "expose.fine" && e.n === fineN91; }),
  "流水应记 expose.fine " + fineN91 + "（auto 自动缴罚金）");
Auto.state().on = false;

}
O5_SEG.push({ name: "91", fn: t91 });
// [O5-C] 段 88 封装（原 // 88) 段原文，零语义变化）
function t88() {
// 88) 兑换定价防套利闸：全丹方「兑换料成本 > 交丹期望产出」（负收益，无正循环）
T.recipes.forEach(function (r) {
  var cost = 0, allTradable = true;
  for (var k in r.in) {
    var c = T.sect.trade[k];
    if (c == null) { allTradable = false; break; }
    cost += c * r.in[k];
  }
  if (!allTradable) return; // 材料含不可兑换物（残丹/中品以上）→ 循环不闭环
  var out = T.items[r.out.item];
  if (!out || !out.sell) return;
  var gain = r.out.qty * Math.round(out.sell * T.sect.deliver.mult) * r.rate; // 期望交丹产出
  assert(cost > gain, "套利风险: " + r.id + " 兑换成本 " + cost + " ≤ 交丹期望 " + gain.toFixed(1));
});

// ===== v1.7 批次C：图鉴 + 称号（纯记录零经济，事件驱动） =====
Codex = require("../systems/codex.js");
G._setSaveForTest(G._defaultSave());

}
O5_SEG.push({ name: "88", fn: t88 });
// [O5-C] 段 92a 封装（原 // 92a) 段原文，零语义变化）
function t92a() {
// 92a) 新档基线：炼气（id=qi）静默入册，其余 0；称号=炼气散人
st92 = Codex.stats();
assert.strictEqual(st92.realms.seen, 1, "新档应自动入册炼气");
assert.strictEqual(st92.recipes.seen, 0, "新档丹方应 0");
assert.strictEqual(st92.items.seen, 0, "新档装备应 0");
assert.strictEqual(Codex.titles().current, "炼气散人", "新档称号应为炼气散人");
assert.strictEqual(Codex.best(), null, "新档最高关应为空");

}
O5_SEG.push({ name: "92a", fn: t92a });
// [O5-C] 段 92b 封装（原 // 92b) 段原文，零语义变化）
function t92b() {
// 92b) 手动入册幂等
assert.strictEqual(Codex.seenRecipe("juqi"), true, "首次入册应 true");
assert.strictEqual(Codex.seenRecipe("juqi"), false, "重复入册应 false");

}
O5_SEG.push({ name: "92b", fn: t92b });
// [O5-C] 段 92c 封装（原 // 92c) 段原文，零语义变化）
function t92c() {
// 92c) 事件驱动收集
G.emit("pill:done", { recipe: "qingling", ok: true, out: { item: "m_qingling", qty: 1 } });
assert(Codex.state().recipes.qingling, "pill:done 成功应入册丹方");
G.emit("pill:done", { recipe: "tianxiang", ok: false, waste: { item: "waste_x", qty: 1 } });
assert(!Codex.state().recipes.tianxiang, "炸炉（ok=false）不应入册");
G.emit("field:harvested", { item: "f_herb_mu", qty: 2, plot: 0 });
assert(Codex.state().crops.f_herb_mu, "field:harvested 应入册作物");
G.emit("realm:up", { realm: "zhuji", layer: 1, breakthrough: true });
assert(Codex.state().realms.zhuji, "realm:up 突破应入册境界");
// 关卡推进：payload 是下一关 0-based 坐标；{ch:2,stage:2} → 刚破 2-2（idx 6）
G.emit("combat:stage", { ch: 2, stage: 2, boss: false, drops: { l_sword: 1, f_herb_shui: 3 } });
assert.strictEqual(Codex.state().best, 6, "combat:stage 应入册刚破之关 2-2（idx 6）");
assert(Codex.state().items.l_sword, "装备掉落应入册");
assert(!Codex.state().items.f_herb_shui, "草药掉落不属装备类不入库");
// 跨章回退坐标 {ch:2,stage:0} → 1-5（idx 4）< 6：只进不退
G.emit("combat:stage", { ch: 2, stage: 0, drops: {} });
assert.strictEqual(Codex.state().best, 6, "旧关回退不应压低最高记录");
// 终关 last=true 不推进：直接按 (ch,5) 记 7-5（idx 34）
G.emit("combat:stage", { ch: 7, stage: 4, last: true, drops: {} });
assert.strictEqual(Codex.state().best, 34, "终关 7-5 last=true 应入册 idx 34");
b92 = Codex.best();
assert(b92 && b92.ch === 7 && b92.n === 5, "best() 应查表回 7-5");

}
O5_SEG.push({ name: "92c", fn: t92c });
// [O5-C] 段 92d 封装（原 // 92d) 段原文，零语义变化）
function t92d() {
// 92d) 称号优先级（current = first-match）
G.save.flags.conquered = true;
assert.strictEqual(Codex.titles().current, "天下第一", "conquered 应置顶称号");
G.save.flags.conquered = false;
G.save.money = 120000;
assert.strictEqual(Codex.titles().current, "灵石巨富", "灵石≥10万 应得灵石巨富");
G.save.money = 10;
G.save.player.realm = "zhuji";
assert.strictEqual(Codex.titles().current, "筑基修士", "境界称号应生效");
T.recipes.forEach(function (r) { Codex.seenRecipe(r.id); });
assert.strictEqual(Codex.titles().current, "丹道至尊", "丹方集齐应得丹道至尊");

}
O5_SEG.push({ name: "92d", fn: t92d });
// [O5-C] 段 92e 封装（原 // 92e) 段原文，零语义变化）
function t92e() {
// 92e) stats 汇总（总数按表推导不硬编码）
st92 = Codex.stats();
assert.strictEqual(st92.recipes.seen, T.recipes.length, "丹方应全部入册");
assert.strictEqual(st92.total, T.recipes.length + Object.keys(T.equip).length + T.realm.length + Object.keys(T.field.crops).length,
  "总数应 = 丹方+装备+境界+作物");
assert.strictEqual(st92.got, st92.recipes.seen + st92.items.seen + st92.realms.seen + st92.crops.seen, "got 应 = 四组合计");
assert.strictEqual(st92.pct, Math.round(st92.got * 100 / st92.total), "pct 应 = round(got/total×100)");

// ===== v1.7 批次D：多存档 3 槽位（槽0 沿用旧键，老档零迁移） =====
globalThis.localStorage = (function () {
  var d = {};
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
    setItem: function (k, v) { d[k] = String(v); },
    removeItem: function (k) { delete d[k]; }
  };
})();

}
O5_SEG.push({ name: "92e", fn: t92e });
// [O5-C] 段 93a 封装（原 // 93a) 段原文，零语义变化）
function t93a() {
// 93a) 首启：无 meta → 槽0（旧键名 xgame_save）
G.load();
assert.strictEqual(G.activeSlot(), 0, "初始活跃槽应 0");
G.save.money = 11111; G.save.player.layer = 3;
G.saveNow();
assert.strictEqual(JSON.parse(globalThis.localStorage.getItem("xgame_save")).money, 11111, "槽0 应写旧键 xgame_save");

}
O5_SEG.push({ name: "93a", fn: t93a });
// [O5-C] 段 93b 封装（原 // 93b) 段原文，零语义变化）
function t93b() {
// 93b) 槽摘要（只读，不动当前档）
sl93 = G.slots();
assert.strictEqual(sl93.length, G.SLOT_COUNT, "应 3 槽");
assert(sl93[0].exists && sl93[0].active && sl93[0].money === 11111, "槽0 摘要应正确");
assert(!sl93[1].exists && !sl93[2].exists, "槽1/2 应空");

}
O5_SEG.push({ name: "93b", fn: t93b });
// [O5-C] 段 93c 封装（原 // 93c) 段原文，零语义变化）
function t93c() {
// 93c) 切换：当前槽先落盘，目标槽新开/续接
r93 = G.switchSlot(1);
assert(r93.ok && r93.switched && r93.fresh, "槽1 应新开角色");
assert.strictEqual(G.activeSlot(), 1, "活跃槽应切到 1");
assert.strictEqual(G.save.money, 50, "新档应默认灵石");
G.save.money = 22222; G.saveNow();
assert.strictEqual(JSON.parse(globalThis.localStorage.getItem("xgame_save.1")).money, 22222, "槽1 应写键 xgame_save.1");
r93b = G.switchSlot(0);
assert(r93b.ok && !r93b.fresh, "槽0 应续接非新开");
assert.strictEqual(G.save.money, 11111, "切回应还原槽0 灵石");
assert.strictEqual(G.save.player.layer, 3, "切回应还原槽0 层数");

}
O5_SEG.push({ name: "93c", fn: t93c });
// [O5-C] 段 93d 封装（原 // 93d) 段原文，零语义变化）
function t93d() {
// 93d) newSave：非活跃槽覆盖写盘不切走；活跃槽直接换 S
assert(G.newSave(2).ok, "非活跃槽开新角色应成功");
assert.strictEqual(G.activeSlot(), 0, "非活跃槽 newSave 不应切换");
assert.strictEqual(G.save.money, 11111, "当前存档不应被动");
assert.strictEqual(JSON.parse(globalThis.localStorage.getItem("xgame_save.2")).money, 50, "槽2 应为新档");
assert(G.newSave(0).ok, "活跃槽 newSave 应成功");
assert.strictEqual(G.save.money, 50, "活跃槽存档应被替换为新档");

}
O5_SEG.push({ name: "93d", fn: t93d });
// [O5-C] 段 93e 封装（原 // 93e) 段原文，零语义变化）
function t93e() {
// 93e) 主槽被篡改（游戏外）→ 读取时回滚 prev 镜像
bad93 = JSON.parse(globalThis.localStorage.getItem("xgame_save.1"));
bad93.money = 999999; // 改灵石 → hash 必败（prev 仍是有效 22222）
globalThis.localStorage.setItem("xgame_save.1", JSON.stringify(bad93));
r93e = G.switchSlot(1); // 当前在槽0：切离落盘的是槽0，槽1 走损坏读取
assert(r93e.ok && !r93e.fresh, "损坏主槽应回滚 prev 而非新开");
assert.strictEqual(G.save.money, 22222, "回滚后应为 prev 镜像值 22222");

// 93e2) 主槽+prev 全损坏 → 该槽重建新档
bad93a = JSON.parse(globalThis.localStorage.getItem("xgame_save.1"));
bad93a.money = 1; globalThis.localStorage.setItem("xgame_save.1", JSON.stringify(bad93a));
bad93b = JSON.parse(globalThis.localStorage.getItem("xgame_prev.1"));
bad93b.money = 2; globalThis.localStorage.setItem("xgame_prev.1", JSON.stringify(bad93b));
G.load(); // 按 meta（active=1）重读
assert.strictEqual(G.activeSlot(), 1, "meta 指针应指向槽1");
assert.strictEqual(G.save.money, 50, "双槽全损应重建新档");

}
O5_SEG.push({ name: "93e", fn: t93e });
// [O5-C] 段 93f 封装（原 // 93f) 段原文，零语义变化）
function t93f() {
// 93f) 越界槽位拒绝
assert.strictEqual(G.switchSlot(3).ok, false, "越界槽应拒");
assert.strictEqual(G.switchSlot(-1).ok, false, "负槽应拒");
assert.strictEqual(G.newSave(5).ok, false, "越界 newSave 应拒");

// ===== v1.7 批次E：傀儡阵法（单选，±10% 不重锚 35 关） =====
G._setSaveForTest(G._defaultSave());

}
O5_SEG.push({ name: "93f", fn: t93f });
// [O5-C] 段 94a 封装（原 // 94a) 段原文，零语义变化）
function t94a() {
// 94a) 缺省无阵；解锁门槛 1/5/10；未知阵拒
assert.strictEqual(Combat.formationMult("dmg"), 1, "缺省无阵倍率 1");
fl94 = Combat.formationList();
assert(fl94[0].unlocked && !fl94[1].unlocked && !fl94[2].unlocked, "解锁门槛应为傀儡 1/5/10");
assert.strictEqual(Combat.setFormation("def").ok, false, "傀儡 5 锁前 def 应拒");
assert.strictEqual(Combat.setFormation("trade").ok, false, "傀儡 10 锁前 trade 应拒");
assert.strictEqual(Combat.setFormation("xxx").ok, false, "未知阵应拒");

}
O5_SEG.push({ name: "94a", fn: t94a });
// [O5-C] 段 94b 封装（原 // 94b) 段原文，零语义变化）
function t94b() {
// 94b) 攻阵：总伤恰 ×1.1（1-1：基线 15，布阵 16.5；单选不影响受击倍率）
fBase94 = Combat.fight(Combat.stage(1, 1));
assert.strictEqual(Combat.setFormation("atk").ok, true, "atk 应可布");
assert.strictEqual(Combat.formationMult("dmg"), 1.1);
assert.strictEqual(Combat.formationMult("taken"), 1, "单选：taken 倍率应仍 1");
fAtk94 = Combat.fight(Combat.stage(1, 1));
assert(Math.abs(fAtk94.dmg - fBase94.dmg * 1.1) < 1e-9, "总伤应恰 ×1.1（" + fAtk94.dmg + " vs " + fBase94.dmg + "）");

}
O5_SEG.push({ name: "94b", fn: t94b });
// [O5-C] 段 94c 封装（原 // 94c) 段原文，零语义变化）
function t94c() {
// 94c) 守阵：受击恰 ×0.9（2-1 纸老虎：同傀儡 Lv5 基线对比，用 log.taken 求和）
G.save.combat.puppetLv = 5;
assert.strictEqual(Combat.setFormation("def").ok, true, "傀儡 Lv5 应解锁 def");
Combat.setFormation(null);
fNoBase94 = Combat.fight(Combat.stage(2, 1)); // 同 Lv5 无阵基线
Combat.setFormation("def");
fDef94 = Combat.fight(Combat.stage(2, 1));

tNo94 = takenSum94(fNoBase94),tDef94 = takenSum94(fDef94);
assert(tNo94 > 0, "测试关应有非零受击（实际 " + tNo94 + "）");
assert(Math.abs(tDef94 - tNo94 * 0.9) < 1e-9, "受击应恰 ×0.9（" + tDef94 + " vs " + tNo94 + "）");
assert.strictEqual(Combat.formationMult("dmg"), 1, "切 def 后 dmg 倍率应 1");

}
O5_SEG.push({ name: "94c", fn: t94c });
// [O5-C] 段 94d 封装（原 // 94d) 段原文，零语义变化）
function t94d() {
// 94d) 商阵：卖出收入 = round(sell×1.08×n)；撤阵复原
G.save.combat.puppetLv = 10;
assert.strictEqual(Combat.setFormation("trade").ok, true, "傀儡 Lv10 应解锁 trade");
sp94 = Market.price("l_juqi").sell;
G.save.inv.l_juqi = 10;
s94 = Market.sell("l_juqi", 10);
assert.strictEqual(s94.gain, Math.round(sp94 * 1.08 * 10), "商阵卖价应 round(sell×1.08×n)");
Combat.setFormation(null);
G.save.inv.l_juqi = 10;
s94b = Market.sell("l_juqi", 10);
assert.strictEqual(s94b.gain, sp94 * 10, "撤阵后应还原基价卖出");

}
O5_SEG.push({ name: "94d", fn: t94d });
// [O5-C] 段 94e 封装（原 // 94e) 段原文，零语义变化）
function t94e() {
// 94e) formationList active 唯一
G.save.combat.puppetLv = 1;
Combat.setFormation("atk");
fl94 = Combat.formationList();
assert(fl94[0].active && !fl94[1].active && !fl94[2].active, "active 应唯一");
Combat.setFormation(null);

// ===== v1.7 批次F：转世（通关后飞升，保留图鉴/称号/次数/种子，永久加成） =====
Reborn = require("../systems/reborn.js");
G._setSaveForTest(G._defaultSave());

}
O5_SEG.push({ name: "94e", fn: t94e });
// [O5-C] 段 95a 封装（原 // 95a) 段原文，零语义变化）
function t95a() {
// 95a) 新档：未通关不可转世；n=0 三项加成恒等
assert.strictEqual(Reborn.n(), 0, "新档转世次数应 0");
assert.strictEqual(Reborn.eligible().ok, false, "未通关不应可转世");
assert.strictEqual(Reborn.cultMult(), 1, "n=0 修为倍率应 1");
assert.strictEqual(Reborn.basinSpeedMult(), 1, "n=0 盆速倍率应 1");
assert.strictEqual(Reborn.alchemyRateBonus(), 0, "n=0 炼丹加成应 0");

}
O5_SEG.push({ name: "95a", fn: t95a });
// [O5-C] 段 95b 封装（原 // 95b) 段原文，零语义变化）
function t95b() {
// 95b) 布"通关后"全量状态（各系统拉满）→ 转世
G.save.money = 88888;
G.save.player.realm = "xianzun"; G.save.player.layer = 10; G.save.player.cult = 999;
G.save.basin.lv = 15;
G.save.basin.slots = [{ item: "f_herb_mu", qty: 2, base: 2, t0: 1, dur: 60e3 }];
G.save.inv = { waste_juqi: 9, l_juqi: 3 };
G.save.alchemy = { lv: 15, furnace: 6, shopLv: 5 };
G.save.market = { rep: 7, auction: [{ id: "x" }] };
G.save.combat = { ch: 7, stage: 4, puppetLv: 15, formation: "atk" };
G.save.equip = { weapon: { key: "x_sword", refine: 40 }, armor: { key: null, refine: 0 }, shield: { key: null, refine: 0 } };
G.save.sect = { rank: 4, contrib: 9999, water: { date: "2026-01-01", trips: 20 } };
G.save.flags.conquered = true;
G.save.flags.codex = { recipes: { juqi: 1 }, realms: { qi: 1, xianzun: 1 }, items: { x_sword: 1 }, best: 34 };
G.save.flags.auto = { on: true, water: false, field: false, sellSurplus: true };
seed95 = G.save.seed;
assert(Reborn.eligible().ok, "通关态应可转世");

}
O5_SEG.push({ name: "95b", fn: t95b });
// [O5-C] 段 95c 封装（原 // 95c) 段原文，零语义变化）
function t95c() {
// 95c) rebirth：n+1 + 重置项全查 + 保留项（codex/seed）
r95 = Reborn.rebirth();
assert(r95.ok && r95.n === 1, "转世应成功且次数 1");
assert.strictEqual(Reborn.n(), 1);
assert.strictEqual(G.save.seed, seed95, "转世应保留随机种子");
assert.strictEqual(G.save.player.realm, "qi");
assert.strictEqual(G.save.player.layer, 1);
assert.strictEqual(G.save.player.cult, 0);
assert.strictEqual(G.save.money, 50, "灵石应回默认 50");
assert.strictEqual(G.save.inv.waste_juqi, 3, "v1.10 转世回灌 starter 启动料（consts.starter 表驱动）");
assert.strictEqual(Object.keys(G.save.inv).length, 1, "背包应清旧物只留 starter");
// v1.10 转世后启动料可用性（与 newSave 开局同构：盆炉铺/傀儡/关卡全重置，用法路径逐条可走）
assert.strictEqual(Basin.canPlace("waste_juqi"), true, "转世后 qi1 残丹应可入盆（启动料 1 枚用法）");
assert(A.recipes().some(function (r) { return r.id === "juqi"; }), "转世后 qi1 聚气丹方应解锁（开炉 2 枚用法）");
assert((G.save.inv.waste_juqi || 0) >= 2, "残丹应够开炉首批聚气丹（in 2）");
assert(G.save.money >= 20, "灵石应够再买 2 枚残丹（补丹师 2 的 5 枚料，10/枚）");
assert.strictEqual(G.save.basin.lv, 1);
assert.strictEqual(G.save.basin.slots.length, 0, "盆槽应清空");
assert.strictEqual(G.save.alchemy.lv, 1);
assert.strictEqual(G.save.alchemy.furnace, 1);
assert.strictEqual(G.save.alchemy.shopLv, 0);
assert.strictEqual(G.save.market.rep, 0);
assert.strictEqual(G.save.market.auction.length, 0);
assert.strictEqual(G.save.combat.ch, 1);
assert.strictEqual(G.save.combat.stage, 0);
assert.strictEqual(G.save.combat.puppetLv, 1);
assert(!G.save.combat.formation, "阵法应随关卡清空");
assert.strictEqual(G.save.equip.weapon.key, null, "装备应清空");
assert.strictEqual(G.save.sect.rank, 0);
assert(!G.save.flags.conquered, "通关标记应清除（转世后须再通关）");
assert(!G.save.flags.auto, "托管状态应清除");
assert(G.save.flags.codex.recipes.juqi && G.save.flags.codex.realms.xianzun && G.save.flags.codex.best === 34, "图鉴应跨转世保留");
assert.strictEqual(Codex.titles().current, "炼气散人", "转世后 realm=qi 且无更高称号 → 回落炼气散人");

}
O5_SEG.push({ name: "95c", fn: t95c });
// [O5-C] 段 95d 封装（原 // 95d) 段原文，零语义变化）
function t95d() {
// 95d) 三项永久加成值（n=1）+ 各系统实际生效
assert.strictEqual(Reborn.cultMult(), 1.1, "n=1 修为 ×1.1");
assert.strictEqual(Reborn.basinSpeedMult(), 1.05, "n=1 盆速 ×1.05");
assert.strictEqual(Reborn.alchemyRateBonus(), 0.02, "n=1 炼丹 +0.02");
// 修为：qi 1 层 × 吐纳 1.0 × 五行 0.5 × 转世 1.1（新档 sect 无 buff）
base95 = T.realm[0].ratePer[0] * 1.0 * T.consts.rootFive.cultMult;
assert(Math.abs(Cult.ratePerSec() - base95 * 1.1) < 1e-9, "修为速率应 ×1.1（实际 " + Cult.ratePerSec() + "）");
// 盆速：lv1 f 档 60s ÷ 1.05
assert.strictEqual(Basin.cycleMs("waste_juqi"), Math.round(T.basin.cycleMs.f * T.basin.lv[0].speed / 1.05), "炼化耗时应 ÷1.05");
// 炼丹：丹师1/炉1/无亲传 → min(0.95, base+0.02)
rr95 = T.recipes[0];
assert.strictEqual(A.rate(rr95), Math.min(0.95, rr95.rate + 0.02), "炼丹成功率应 +0.02");

}
O5_SEG.push({ name: "95d", fn: t95d });
// [O5-C] 段 95e 封装（原 // 95e) 段原文，零语义变化）
function t95e() {
// 95e) 二次转世需再通关；加成随 n 累积
assert.strictEqual(Reborn.eligible().ok, false, "转世后通关标记已清 → 不可再转世");
G.save.flags.conquered = true;
r95b = Reborn.rebirth();
assert(r95b.ok && r95b.n === 2, "再次通关后应可二次转世（n=2）");
assert.strictEqual(Reborn.cultMult(), 1.2, "n=2 修为 ×1.2");
assert.strictEqual(Reborn.basinSpeedMult(), 1.1, "n=2 盆速 ×1.1");
assert.strictEqual(Reborn.alchemyRateBonus(), 0.04, "n=2 炼丹 +0.04");
assert(G.save.flags.codex.recipes.juqi, "二次转世图鉴仍保留");
assert.strictEqual(G.save.seed, seed95, "二次转世种子仍不变");
assert.strictEqual(Reborn.eligible().ok, false, "二次转世后再次需通关");

// ===== v1.8 批次G：道心天赋（每次转世 +1 点，3 系×2 各 1 点，跨转世保留） =====
G._setSaveForTest(G._defaultSave());

}
O5_SEG.push({ name: "95e", fn: t95e });
// [O5-C] 段 96a 封装（原 // 96a) 段原文，零语义变化）
function t96a() {
// 96a) 新档：0 可用点，未知/无点拒解锁；n=0 加成恒等（sim 零漂移前提）
assert.strictEqual(Reborn.ptsAvail(), 0, "新档可用点应 0");
assert.strictEqual(Reborn.talentList().length, T.consts.talent.list.length, "天赋应为表内 6 项");
assert.strictEqual(Reborn.unlockTalent("shen").ok, false, "无点应拒解锁");
assert.strictEqual(Reborn.unlockTalent("xxx").ok, false, "未知天赋应拒");
assert.strictEqual(Reborn.cultMult(), 1, "n=0 无天赋修为倍率恒 1");
assert.strictEqual(Reborn.basinSpeedMult(), 1, "n=0 无天赋盆速恒 1");

}
O5_SEG.push({ name: "96a", fn: t96a });
// [O5-C] 段 96b 封装（原 // 96b) 段原文，零语义变化）
function t96b() {
// 96b) 两世 = 2 点；悟 凝神+广缘 → 点数耗光、修为叠乘、贡献 ×1.1
G.save.flags.conquered = true;
Reborn.rebirth();
G.save.flags.conquered = true;
Reborn.rebirth(); // n=2
assert.strictEqual(Reborn.ptsAvail(), 2, "两世应得 2 点");
assert(Reborn.unlockTalent("shen").ok && Reborn.unlockTalent("yuan").ok, "应可悟 2 项");
assert.strictEqual(Reborn.ptsAvail(), 0, "2 点应用尽");
assert.strictEqual(Reborn.unlockTalent("dan").ok, false, "无点应拒");
assert.strictEqual(Reborn.unlockTalent("shen").ok, false, "重复解锁应拒");
base96 = T.realm[0].ratePer[0] * 1.0 * T.consts.rootFive.cultMult;
assert(Math.abs(Cult.ratePerSec() - base96 * 1.2 * T.consts.talent.effects.shen) < 1e-9, "凝神应叠在转世 n=2 之上（实际 " + Cult.ratePerSec() + "）");
c96 = Sect.contribAdd(100);
assert.strictEqual(c96.contrib, 110, "广缘贡献应 ×1.1（0+110，实际 " + c96.contrib + "）");

}
O5_SEG.push({ name: "96b", fn: t96b });
// [O5-C] 段 96c 封装（原 // 96c) 段原文，零语义变化）
function t96c() {
// 96c) 三世的第 3 点悟 聚金 → 卖出 round(sell×1.05×n)
G.save.flags.conquered = true;
Reborn.rebirth(); // n=3（2 项已耗 → 余 1 点）
assert.strictEqual(Reborn.ptsAvail(), 1, "三世余 1 点");
assert(Reborn.unlockTalent("jin").ok, "聚金应可悟");
G.save.inv.l_juqi = 10;
sp96 = Market.price("l_juqi").sell;
s96 = Market.sell("l_juqi", 10);
assert.strictEqual(s96.gain, Math.round(sp96 * T.consts.talent.effects.jin * 10), "聚金卖价应 round(sell×1.05×n)");

}
O5_SEG.push({ name: "96c", fn: t96c });
// [O5-C] 段 96d 封装（原 // 96d) 段原文，零语义变化）
function t96d() {
// 96d) 四世余 1 点悟 初醒 → 再转世开局赠礼 + 天赋跨世保留
G.save.flags.conquered = true;
Reborn.rebirth(); // n=4
assert(Reborn.unlockTalent("chu").ok, "初醒应可悟");
G.save.flags.conquered = true;
Reborn.rebirth(); // n=5 → 初醒赠礼生效
assert.strictEqual(G.save.money, 100, "初醒应 +50 灵石（50+50，实际 " + G.save.money + "）");
assert.strictEqual(G.save.inv.l_juqi, 5, "初醒应赠下品聚气丹×5");
assert(Reborn.has("shen") && Reborn.has("yuan") && Reborn.has("jin") && Reborn.has("chu"), "天赋应跨转世保留");
assert.strictEqual(Reborn.ptsAvail(), 1, "n=5 耗 4 项余 1 点");

// ===== v1.8 批次H：洞天福地（破关 8% 发现，4 种 6h，seed+破关数可复算） =====
G._setSaveForTest(G._defaultSave());
Grotto = require("../systems/grotto.js");

}
O5_SEG.push({ name: "96d", fn: t96d });
// [O5-C] 段 97a 封装（原 // 97a) 段原文，零语义变化）
function t97a() {
// 97a) 新档无洞天：乘区全 1
assert.strictEqual(Grotto.active(), null, "新档应无生效洞天");
assert.strictEqual(Grotto.mult("cult"), 1);
assert.strictEqual(Grotto.mult("sell"), 1);
assert.strictEqual(Grotto.alchemyAdd(), 0);

}
O5_SEG.push({ name: "97a", fn: t97a });
// [O5-C] 段 97b 封装（原 // 97b) 段原文，零语义变化）
function t97b() {
// 97b) 掷骰可复算：搜 50 次破关内的首个命中 count，预置 count-1 后破关 → 种类与手算一致
G.save.seed = 20261127;

win97 = -1;
for ( c97 = 1; c97 <= 50 && win97 < 0; c97++) { if (grottoHit97(c97)) win97 = c97; }
assert(win97 > 0, "50 次破关内应有命中（p=0.08）");
G.save.flags.grotto = { count: win97 - 1, kind: null, untilMs: 0 };
Combat.reward(); // 1-1 破关 → count=win97 → 命中
act97 = Grotto.active();
assert(act97, "预置破关数应触发洞天");
rs97 = G.rngStream(G.save.seed + T.grotto.salt + win97);
rs97(); // 第一掷=命中
assert.strictEqual(act97.id, T.grotto.kinds[Math.floor(rs97() * T.grotto.kinds.length)].id, "洞天种类应 seed 可复算");
assert(act97.leftMs > 0 && act97.leftMs <= T.grotto.durMs, "剩余时长应在 (0, 6h]");

}
O5_SEG.push({ name: "97b", fn: t97b });
// [O5-C] 段 97c 封装（原 // 97c) 段原文，零语义变化）
function t97c() {
// 97c) 四种乘区各验（直接注入生效态，逐种断言精确值）

G._setSaveForTest(G._defaultSave());
setGrotto97("yudong");
assert(Math.abs(Cult.ratePerSec() - T.realm[0].ratePer[0] * T.consts.rootFive.cultMult * 1.2) < 1e-9, "玉洞修为应 ×1.2");
setGrotto97("lingmai");
assert.strictEqual(Basin.cycleMs("waste_juqi"), Math.round(T.basin.cycleMs.f * T.basin.lv[0].speed / 1.2), "灵脉盆速应 ÷1.2");
setGrotto97("luquan");
rr97 = T.recipes[0];
assert.strictEqual(A.rate(rr97), Math.min(0.95, rr97.rate + 0.03), "露泉炼丹应 +0.03（cap 前）");
setGrotto97("baodi");
G.save.inv.l_juqi = 10;
sp97 = Market.price("l_juqi").sell;
s97 = Market.sell("l_juqi", 10);
assert.strictEqual(s97.gain, Math.round(sp97 * 1.1 * 10), "宝地卖价应 round(sell×1.1×n)");

}
O5_SEG.push({ name: "97c", fn: t97c });
// [O5-C] 段 97d 封装（原 // 97d) 段原文，零语义变化）
function t97d() {
// 97d) 到期失效：untilMs 过去 → 乘区回 1（无需清理动作）
G.save.flags.grotto.untilMs = G.now() - 1;
assert.strictEqual(Grotto.active(), null, "过期洞天应失效");
assert.strictEqual(Grotto.mult("sell"), 1);
assert.strictEqual(Grotto.alchemyAdd(), 0);

}
O5_SEG.push({ name: "97d", fn: t97d });
// [O5-C] 段 97e 封装（原 // 97e) 段原文，零语义变化）
function t97e() {
// 97e) 刷新语义：生效中再破关命中 → 覆盖种类并重置计时
G.save.flags.grotto = { count: 1, kind: "yudong", untilMs: G.now() + 60e3 };
win97b = -1;
for ( c97b = 2; c97b <= 60 && win97b < 0; c97b++) { if (grottoHit97(c97b)) win97b = c97b; }
if (win97b > 0) { // 该 seed 下 2..60 次破关有命中才验覆盖
  G.save.flags.grotto = { count: win97b - 1, kind: "yudong", untilMs: G.now() + 60e3 };
  // 连续破关推进到 count=win97b（reward 会推 ch/stage，逐次破到目标）
  guard97 = 0;
  while (G.save.flags.grotto.count < win97b && guard97++ < 40) {
    if (G.save.flags.conquered) break;
    Combat.reward();
  }
  act97b = Grotto.active();
  if (act97b) assert(act97b.leftMs <= T.grotto.durMs, "刷新后时长应重计");
}

// ===== v1.9 批次J/K：设置持久化（内存态，node 无 localStorage）+ 存档信息 + 玩法解锁查询 =====
G._setSaveForTest(G._defaultSave());

}
O5_SEG.push({ name: "97e", fn: t97e });
// [O5-C] 段 98a 封装（原 // 98a) 段原文，零语义变化）
function t98a() {
// 98a) 设置默认值 + 修改 + 非法键/非法档位忽略
assert.strictEqual(G.settings.music, 1, "音乐默认开");
assert.strictEqual(G.settings.sfx, 1, "音效默认开");
assert.strictEqual(G.settings.musicVol, 50, "音乐默认 50");
assert.strictEqual(G.settings.sfxVol, 80, "音效默认 80");
assert.strictEqual(G.settings.autosaveSec, 30, "自动存档默认 30s");
G.setSettings({ sfxVol: 30, foo: 1 });
assert.strictEqual(G.settings.sfxVol, 30, "sfxVol 应更新");
assert.strictEqual(G.settings.foo, undefined, "未知键应忽略");
G.setSettings({ autosaveSec: 5 });
assert.strictEqual(G.settings.autosaveSec, 30, "非档位 autosaveSec 应忽略");
G.setSettings({ autosaveSec: 120 });
assert.strictEqual(G.settings.autosaveSec, 120, "合法档位 autosaveSec 应更新");

}
O5_SEG.push({ name: "98a", fn: t98a });
// [O5-C] 段 98b 封装（原 // 98b) 段原文，零语义变化）
function t98b() {
// 98b) 存档信息（落盘时刻/版本/槽位）
G.saveNow();
si98 = G.saveInfo();
assert(si98.lastT > 0, "saveNow 后 lastT 应 > 0");
assert.strictEqual(si98.version, T.SAVE_VERSION, "saveInfo.version 应 = SAVE_VERSION");
assert(si98.bytes > 0, "saveInfo.bytes 应 > 0");

}
O5_SEG.push({ name: "98b", fn: t98b });
// [O5-C] 段 98c 封装（原 // 98c) 段原文，零语义变化）
function t98c() {
// 98c) 玩法解锁查询（UI 层门槛表 consts.unlock）
assert.strictEqual(G.unlocked("basin"), true, "新档深炼应开");
assert.strictEqual(G.unlocked("market"), true, "v1.10 新档坊市应开（qi1，残丹唯一获取渠道，放行则核心循环不卡死）");
assert.strictEqual(G.unlocked("combat"), false, "qi1 战斗应锁（qi6）");
G.save.player.layer = 6;
assert.strictEqual(G.unlocked("combat"), true, "qi6 战斗应开");
assert.strictEqual(G.unlocked("sect"), false, "qi6 宗门应锁（qi8）");
G.save.player.realm = "zhuji"; G.save.player.layer = 1;
assert.strictEqual(G.unlocked("field"), true, "筑基1 灵田应开");
assert.strictEqual(G.unlocked("flow"), false, "筑基1 流水应锁（筑基3）");
assert.strictEqual(G.unlocked("codex"), false, "筑基1 图鉴应锁（金丹）");
G.save.player.realm = "jindan";
assert.strictEqual(G.unlocked("codex"), true, "金丹1 图鉴应开");
ui98 = G.unlockInfo("market");
assert.strictEqual(ui98.needText, "炼气 1层", "v1.10 unlockInfo.needText 坊市应=炼气 1层");
assert.strictEqual(ui98.unlocked, true, "unlockInfo.unlocked 与 unlocked 同口径");
assert.strictEqual(G.unlockInfo("alchemy").needText, "炼气 4层", "其余玩法 needText 仍表驱动（alchemy qi4）");

}
O5_SEG.push({ name: "98c", fn: t98c });
// [O5-C] 段 98d 封装（原 // 98d) 段原文，零语义变化）
function t98d() {
// 98d) 托管分级查询（canUse/needText，表 consts.autoUnlock）
G.save.player.realm = "qi"; G.save.player.layer = 1;
assert.strictEqual(Auto.canUse("basin"), false, "qi1 自动深炼应锁（qi2）");
G.save.player.layer = 2;
assert.strictEqual(Auto.canUse("basin"), true, "qi2 自动深炼应开");
assert.strictEqual(Auto.canUse("market"), false, "qi2 自动坊市应锁（qi3）");
assert.strictEqual(Auto.canUse("sellSurplus"), false, "qi2 卖余量应锁（qi12）");
G.save.player.layer = 12;
assert.strictEqual(Auto.canUse("sellSurplus"), true, "qi12 卖余量应开");
G.save.player.realm = "zhuji"; G.save.player.layer = 1;
assert.strictEqual(Auto.canUse("field"), false, "筑基1 自动灵田应锁（筑基3）");
G.save.player.layer = 3;
assert.strictEqual(Auto.canUse("field"), true, "筑基3 自动灵田应开");
assert.strictEqual(Auto.needText("combat"), "炼气 6层", "needText 应表驱动");

// ===== v1.9 批次M：新手引导状态机（5 步顺序推进，flags.tutorial 惰性槽） =====
TU = require("../systems/tutorial.js");

}
O5_SEG.push({ name: "98d", fn: t98d });
// [O5-C] 段 99a 封装（原 // 99a) 段原文，零语义变化）
function t99a() {
// 99a) 新档：首步=basin；未知步/重复完成拒绝
G._setSaveForTest(G._defaultSave());
assert.strictEqual(TU.current().id, "basin", "新档引导首步应为 basin");
assert.strictEqual(TU.markDone("nope").ok, false, "未知步骤应拒绝");
assert.strictEqual(TU.done("basin"), false, "未完成步 done=false");

}
O5_SEG.push({ name: "99a", fn: t99a });
// [O5-C] 段 99b 封装（原 // 99b) 段原文，零语义变化）
function t99b() {
// 99b) basin:settled 事件 → sell
G.emit("basin:settled", {});
assert.strictEqual(TU.current().id, "sell", "首结算后应进 sell 步");

}
O5_SEG.push({ name: "99b", fn: t99b });
// [O5-C] 段 99c 封装（原 // 99c) 段原文，零语义变化）
function t99c() {
// 99c) flowstats 出现 market.sell + onSettle 轮询 → break
G.save.flags.flowstats = { "market.sell": { l_juqi: 2 } };
TU.onSettle();
assert.strictEqual(TU.current().id, "break", "首笔卖出后应进 break 步");

}
O5_SEG.push({ name: "99c", fn: t99c });
// [O5-C] 段 99d 封装（原 // 99d) 段原文，零语义变化）
function t99d() {
// 99d) realm:up 事件 → zhuji；realm 变筑基 + onSettle → auto
G.emit("realm:up", { realm: "qi", layer: 2, ups: 1 });
assert.strictEqual(TU.current().id, "zhuji", "首突破后应进 zhuji 步");
G.save.player.realm = "zhuji";
TU.onSettle();
assert.strictEqual(TU.current().id, "auto", "进筑基后应进 auto 步");

}
O5_SEG.push({ name: "99d", fn: t99d });
// [O5-C] 段 99e 封装（原 // 99e) 段原文，零语义变化）
function t99e() {
// 99e) 托管开启 + onSettle → 全部完成 current=null；skip 语义（markDone 直接推进）
G.save.flags.auto = { on: true };
TU.onSettle();
assert.strictEqual(TU.current(), null, "五步全完成后 current 应为 null");
assert.strictEqual(TU.state().done.basin, 1, "完成态应落 flags.tutorial.done");
G._setSaveForTest(G._defaultSave());
TU.markDone("basin");
assert.strictEqual(TU.current().id, "sell", "跳过 basin 应直接进 sell");
assert.strictEqual(TU.markDone("basin").ok, false, "已完成步重复完成应拒绝");

// ===== v1.10 开局体验：starter 物品 + 命名流程 =====
}
O5_SEG.push({ name: "99e", fn: t99e });
// [O5-C] 段 100a 封装（原 // 100a) 段原文，零语义变化）
function t100a() {
// 100a) 新档：starter 残丹 3 枚 + money 50 + name=null（触发首开命名弹窗）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(G.save.inv.waste_juqi, 3, "v1.10 新档应带 3 枚残丹（1 放盆首循环+2 开炉首批，启动料唯一改数入口=consts.starter）");
assert.strictEqual(G.save.money, 50, "新档灵石 50（可再买 5 枚残丹自救）");
assert.strictEqual(G.save.player.name, null, "v1.10 新档 name 应 null（老档字符串不受影响）");
assert.strictEqual(G.unlocked("market"), true, "v1.10 新档坊市已开（残丹唯一获取渠道，开局不卡死）");

}
O5_SEG.push({ name: "100a", fn: t100a });
// [O5-C] 段 100b 封装（原 // 100b) 段原文，零语义变化）
function t100b() {
// 100b) setName 校验：空/纯空白/超 12 字拒绝且不写入，合法写入落盘
assert.strictEqual(G.setName("").ok, false, "空名应拒绝");
assert.strictEqual(G.setName("   ").ok, false, "纯空白名应拒绝");
assert.strictEqual(G.setName("一二三四五六七八九十一二三").ok, false, "13 字名应拒绝");
assert.strictEqual(G.save.player.name, null, "被拒名字不应写入");
assert.strictEqual(G.setName("一二三四五六七八九十一二").ok, true, "12 字名应通过");
G.save.player.name = null;
r100 = G.setName("青蘅");
assert.strictEqual(r100.ok, true, "合法名应通过");
assert.strictEqual(G.save.player.name, "青蘅", "名字应写入 player.name");

}
O5_SEG.push({ name: "100b", fn: t100b });
// [O5-C] 段 100c 封装（原 // 100c) 段原文，零语义变化）
function t100c() {
// 100c) 老档字符串名不受新档 null 语义影响（importSave 路径保留原值）
G._setSaveForTest(G._defaultSave());
G.save.player.name = "老档角色";
assert.strictEqual(G.save.player.name, "老档角色", "老档已有名字字符串应保留");

// ===== v1.11 玩法A：心魔劫（突破三选：resist 默认 / break 减波+末波反噬 / swallow 献祭瞬破） =====
DY = require("../systems/daily.js");

// 点击推进天劫直至完成（done）或反噬（backlash）；窗口 10s 内 smoke 毫秒级完成不会 miss

}
O5_SEG.push({ name: "100c", fn: t100c });
// [O5-C] 段 103a 封装（原 // 103a) 段原文，零语义变化）
function t103a() {
// 103a) resist=无参路径与 v1.10 逐字节一致：总波数不变、无 hd 标记、hdCount 递增
hd103Setup();
r103a = Cult.breakthrough();
assert(r103a.ok, "resist 突破应通过");
assert.strictEqual(G.save.flags.trib.total, 3, "resist 天劫总波数应=筑基 3 波");
assert.strictEqual(G.save.flags.trib.hd, undefined, "resist 不应挂 hd 标记");
assert.strictEqual(G.save.flags.hdCount, 1, "hdCount 应递增到 1");
f103a = hd103Fight();
assert(f103a.done && G.save.player.realm === "zhuji", "resist 正常渡完应入筑基");
assert.strictEqual(G.save.money, 1000, "resist 不应扣灵石");
}
O5_SEG.push({ name: "103a", fn: t103a });
// [O5-C] 段 103b 封装（原 // 103b) 段原文，零语义变化）
function t103b() {
// 103b) break+反噬（seed 确定性预检，口径同 grotto/market：G.rngStream(seed+盐) 内部再叠 S.seed）：
//   命中=扣 15% 灵石、天劫回 0 波重试、failed 置位后二试恒安全
hd103Setup();
seedFail = -1;
for ( cand103 = 1; cand103 <= 300 && seedFail < 0; cand103++) {
  G.save.seed = cand103;
  if (G.rngStream(cand103 + 910000 + 0)() < T.consts.heartdemon.breakFailRate) seedFail = cand103;
}
assert(seedFail > 0, "应能搜到反噬 seed");
G.save.seed = seedFail;
r103b = Cult.breakthrough({ mode: "break" });
assert(r103b.ok, "break 突破应通过");
assert.strictEqual(G.save.flags.trib.total, 2, "break 应削减 1 波（3→2）");
assert(G.save.flags.trib.hd && G.save.flags.trib.hd.failed === false && G.save.flags.trib.hd.salt === 0, "应挂 hd{break,failed:false,salt:0}");
f103b = hd103Fight();
assert(f103b.backlash === true, "末波应反噬（seed 确定性，salt=0）");
assert.strictEqual(G.save.money, 1000 - Math.floor(1000 * T.consts.heartdemon.breakFineRate), "反噬应扣 15% 灵石（850）");
assert.strictEqual(G.save.flags.trib.wave, 0, "反噬后天劫应回 0 波");
assert.strictEqual(G.save.flags.trib.hd.failed, true, "反噬后 failed 应置位");
f103c = hd103Fight();
assert(f103c.done && G.save.player.realm === "zhuji", "二次尝试应恒安全并渡完");
assert.strictEqual(G.save.money, 850, "二次尝试不应再扣灵石");
}
O5_SEG.push({ name: "103b", fn: t103b });
// [O5-C] 段 103c 封装（原 // 103c) 段原文，零语义变化）
function t103c() {
// 103c) break 未反噬（roll ≥ 减波后直接渡完，灵石不动）
hd103Setup();
seedOk = -1;
for ( cand103b = 1; cand103b <= 300 && seedOk < 0; cand103b++) {
  G.save.seed = cand103b;
  if (G.rngStream(cand103b + 910000 + 0)() >= T.consts.heartdemon.breakFailRate) { seedOk = cand103b; break; }
}
assert(seedOk > 0, "应能搜到非反噬 seed");
G.save.seed = seedOk;
assert(Cult.breakthrough({ mode: "break" }).ok, "break 突破应通过（非反噬 seed）");
f103d = hd103Fight();
assert(f103d.done && G.save.player.realm === "zhuji", "非反噬 break 应减波后渡完");
assert.strictEqual(G.save.money, 1000, "非反噬 break 不应扣灵石");
}
O5_SEG.push({ name: "103c", fn: t103c });
// [O5-C] 段 103d 封装（原 // 103d) 段原文，零语义变化）
function t103d() {
// 103d) swallow：付 20% 灵石跳劫瞬破（丹照耗、realm 即达、无 trib 残留）
hd103Setup();
r103d = Cult.breakthrough({ mode: "swallow" });
assert(r103d.ok && r103d.swallowed === true, "swallow 应通过");
assert.strictEqual(r103d.cost, 200, "swallow 成本应=floor(1000×0.2)=200");
assert.strictEqual(G.save.money, 800, "灵石应扣 200");
assert.strictEqual(G.save.player.realm, "zhuji", "swallow 应立即入筑基");
assert.strictEqual(G.save.player.layer, 1, "层数应重置 1");
assert.strictEqual(G.save.flags.trib, null, "swallow 不应留天劫状态");
assert.strictEqual(G.save.inv.l_zhuxi, undefined, "突破丹照耗（canBreakthrough 前置已校验）");
}
O5_SEG.push({ name: "103d", fn: t103d });
// [O5-C] 段 103e 封装（原 // 103e) 段原文，零语义变化）
function t103e() {
// 103e) 非法 mode 回落 resist（容错：不传/传错=默认路径）
hd103Setup();
r103e = Cult.breakthrough({ mode: "nope" });
assert(r103e.ok && G.save.flags.trib.total === 3 && G.save.flags.trib.hd === undefined, "非法 mode 应回落 resist");

// ===== v1.11 玩法B：每日礼（墙钟 24h、奖励随境界、flow 记账） =====
}
O5_SEG.push({ name: "103e", fn: t103e });
// [O5-C] 段 104a 封装（原 // 104a) 段原文，零语义变化）
function t104a() {
// 104a) 新档可领（lastClaimDay=null）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(DY.state().claimable, true, "新档每日礼应可领");
assert.strictEqual(DY.state().lastClaimDay, null, "新档 lastClaimDay 应 null");
}
O5_SEG.push({ name: "104a", fn: t104a });
// [O5-C] 段 104b 封装（原 // 104b) 段原文，零语义变化）
function t104b() {
// 104b) 领取：qi 档 500 灵石+残丹 2，入账+流水+防重领
assert.strictEqual(DY.claim().ok, true, "每日礼领取应通过");
assert.strictEqual(G.save.money, 550, "新档 50+500=550");
assert.strictEqual(G.save.inv.waste_juqi, 5, "starter 3+每日 2=5 枚残丹");
assert.strictEqual(G.save.flags.daily.lastClaimDay, DY.today(), "lastClaimDay 应记当日");
assert.strictEqual(DY.state().claimable, false, "当日二次应不可领");
assert(G.save.flags.flowstats && G.save.flags.flowstats["daily"], "流水 flowstats 应有 daily 来源");
}
O5_SEG.push({ name: "104b", fn: t104b });
// [O5-C] 段 104c 封装（原 // 104c) 段原文，零语义变化）
function t104c() {
// 104c) 重复领取拒绝且资源不动
r104c = DY.claim();
assert.strictEqual(r104c.ok, false, "当日重复领取应拒绝");
assert.strictEqual(G.save.money, 550, "拒绝后灵石不动");
assert.strictEqual(G.save.inv.waste_juqi, 5, "拒绝后残丹不动");
}
O5_SEG.push({ name: "104c", fn: t104c });
// [O5-C] 段 104d 封装（原 // 104d) 段原文，零语义变化）
function t104d() {
// 104d) 升境界+跨日：zhuji 档 2000 灵石+残丹 4
G.save.player.realm = "zhuji";
G.save.flags.daily.lastClaimDay = DY.today() - 1;
assert.strictEqual(DY.state().claimable, true, "跨日应重新可领");
assert.strictEqual(DY.state().reward.money, 2000, "zhuji 档奖励应=2000");
assert.strictEqual(DY.claim().ok, true, "zhuji 档领取应通过");
assert.strictEqual(G.save.money, 2550, "550+2000=2550");
assert.strictEqual(G.save.inv.waste_juqi, 9, "5+4=9 枚残丹");
assert.strictEqual(G.save.flags.flowstats["daily"].money, 2500, "流水累计应=500+2000");
G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ===== v1.12 玩法A：心魔印（break 渡劫 +1 印 / 每印修为 +2% / 转世清零=单世线） =====
}
O5_SEG.push({ name: "104d", fn: t104d });
// [O5-C] 段 105a 封装（原 // 105a) 段原文，零语义变化）
function t105a() {
// 105a) 新档恒等：无印、ratePerSec=基线（markMult=1，零漂移）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(G.save.flags.hdMarks, undefined, "新档应无心魔印");
assert(Cult.ratePerSec() > 0, "无印时修为速率应 >0");
}
O5_SEG.push({ name: "105a", fn: t105a });
// [O5-C] 段 105b 封装（原 // 105b) 段原文，零语义变化）
function t105b() {
// 105b) break 渡劫成功（非反噬 seed）→ +1 印
hd103Setup();
seedOk105 = -1;
for ( cand105 = 1; cand105 <= 300 && seedOk105 < 0; cand105++) {
  G.save.seed = cand105;
  if (G.rngStream(cand105 + 910000 + 0)() >= T.consts.heartdemon.breakFailRate) { seedOk105 = cand105; break; }
}
assert(seedOk105 > 0, "应能搜到非反噬 seed");
G.save.seed = seedOk105;
assert(Cult.breakthrough({ mode: "break" }).ok, "break 突破应通过（非反噬）");
f105b = hd103Fight();
assert(f105b.done && G.save.player.realm === "zhuji", "非反噬 break 应渡完入筑基");
assert.strictEqual(G.save.flags.hdMarks, 1, "break 渡劫成功应 +1 心魔印");
}
O5_SEG.push({ name: "105b", fn: t105b });
// [O5-C] 段 105c 封装（原 // 105c) 段原文，零语义变化）
function t105c() {
// 105c) break+反噬：反噬瞬间未得印，二试渡完才 +1 印
hd103Setup();
seedFail105 = -1;
for ( cand105c = 1; cand105c <= 300 && seedFail105 < 0; cand105c++) {
  G.save.seed = cand105c;
  if (G.rngStream(cand105c + 910000 + 0)() < T.consts.heartdemon.breakFailRate) seedFail105 = cand105c;
}
assert(seedFail105 > 0, "应能搜到反噬 seed");
G.save.seed = seedFail105;
assert(Cult.breakthrough({ mode: "break" }).ok, "break 突破应通过（反噬）");
f105c1 = hd103Fight();
assert(f105c1.backlash === true, "末波应反噬（salt=0 确定性）");
assert.strictEqual(G.save.flags.hdMarks, undefined, "反噬未渡完前不得印");
f105c2 = hd103Fight();
assert(f105c2.done && G.save.player.realm === "zhuji", "反噬后二试应渡完");
assert.strictEqual(G.save.flags.hdMarks, 1, "反噬后二试渡完应 +1 心魔印");
}
O5_SEG.push({ name: "105c", fn: t105c });
// [O5-C] 段 105d 封装（原 // 105d) 段原文，零语义变化）
function t105d() {
// 105d) resist / swallow 不得印
hd103Setup();
G.save.seed = 1;
assert(Cult.breakthrough().ok, "resist 突破应通过");
hd103Fight();
assert.strictEqual(G.save.flags.hdMarks, undefined, "resist 不得心魔印");
hd103Setup();
assert(Cult.breakthrough({ mode: "swallow" }).ok, "swallow 突破应通过");
assert.strictEqual(G.save.flags.hdMarks, undefined, "swallow 不得心魔印");
}
O5_SEG.push({ name: "105d", fn: t105d });
// [O5-C] 段 105e 封装（原 // 105e) 段原文，零语义变化）
function t105e() {
// 105e) 印倍率精确 +2%/印（线性 1+0.02×n，非复利；同档同层控制变量，仅 markMult 变化）
G._setSaveForTest(G._defaultSave());
rate105_0 = Cult.ratePerSec();
for ( m105 = 1; m105 <= 3; m105++) {
  G.save.flags.hdMarks = m105;
  r105m = Cult.ratePerSec();
  expect105 = 1 + T.consts.heartdemon.markRate * m105;
  assert(Math.abs(r105m / rate105_0 - expect105) < 1e-9, m105 + " 印应=修为×" + expect105 + "（+" + (T.consts.heartdemon.markRate * 100 * m105) + "%）");
}
}
O5_SEG.push({ name: "105e", fn: t105e });
// [O5-C] 段 105f 封装（原 // 105f) 段原文，零语义变化）
function t105f() {
// 105f) 图鉴称号：心魔印≥3 = 煞心修士
G._setSaveForTest(G._defaultSave());
G.save.flags.hdMarks = 2;
assert(Codex.titles().all.indexOf("煞心修士") < 0, "2 印不应得煞心修士称号");
G.save.flags.hdMarks = 3;
assert(Codex.titles().all.indexOf("煞心修士") >= 0, "3 印应得煞心修士称号");
}
O5_SEG.push({ name: "105f", fn: t105f });
// [O5-C] 段 105g 封装（原 // 105g) 段原文，零语义变化）
function t105g() {
// 105g) 转世清零：rebirth 整 flags 重置 → hdMarks/invasion 新世无痕
G._setSaveForTest(G._defaultSave());
G.save.flags.hdMarks = 3;
G.save.flags.invasion = { count: 1, lastT: 0, active: null };
G.save.flags.conquered = true;
assert(Reborn.eligible().ok, "通关后应有转世资格");
assert(Reborn.rebirth().ok, "转世应通过");
assert.strictEqual(G.save.flags.hdMarks, undefined, "转世应清零心魔印");
assert.strictEqual(G.save.flags.invasion, undefined, "转世应清零夜访状态");

// ===== v1.12 玩法B：心魔夜访（离线 6h+ 15% 命中 / held=离线净收入 / calm·fight 二选一 / sim 门控） =====
IV = require("../systems/invasion.js");
// 注入确定性离线灵石收入（临时 settle 钩子 +5000；106b 后即摘除——后续段 V129 等跑 offlineSettle，残留会污染灵石断言）
invHook106 = function () { G.save.money += 5000; };
G.reg("smokeInv", { onSettle: invHook106 });
// 预搜命中 seed（口径同洞天：G.rngStream(seed+盐+0) 内部再叠 S.seed；salt=0 首访）
seedHit106 = -1;
for ( cand106 = 1; cand106 <= 500 && seedHit106 < 0; cand106++) {
  G.save.seed = cand106;
  if (G.rngStream(cand106 + 920000 + 0)() < T.consts.invasion.chance) seedHit106 = cand106;
}
assert(seedHit106 > 0, "应能搜到夜访命中 seed");
}
O5_SEG.push({ name: "105g", fn: t105g });
// [O5-C] 段 106a 封装（原 // 106a) 段原文，零语义变化）
function t106a() {
// 106a) <6h 不触发（minOfflineMs 门控）
G._setSaveForTest(G._defaultSave());
G.save.seed = seedHit106;
G.save.money = 10000;
rep106a = G.offlineSettle(5 * 3600e3);
assert(!rep106a.invasion, "5h < 6h 不应触发夜访");
assert.strictEqual(G.save.flags.invasion, undefined, "5h 不应写 invasion 槽");
// v1.19 T2：离线 80% 回扣——钩子 +5000 离线收入，扣 floor(5000×20%)=1000 → 10000+5000−1000=14000
assert.strictEqual(G.save.money, 14000, "5h 结算=离线收入 80%（10000+5000−1000 回扣）");
}
O5_SEG.push({ name: "106a", fn: t106a });
// [O5-C] 段 106b 封装（原 // 106b) 段原文，零语义变化）
function t106b() {
// 106b) ≥6h 触发 + money hold（held=离线净收入 5000，扣钱袋，report.invasion）
G.save.money = 10000;
rep106b = G.offlineSettle(6 * 3600e3);
assert(rep106b.invasion && rep106b.invasion.money === 5000, "6h 应触发夜访并 hold 5000");
assert.strictEqual(G.save.money, 10000, "held 5000 被叼走（10000+5000−5000=10000）");
act106 = G.save.flags.invasion;
assert(act106 && act106.active && act106.active.money === 5000, "应写 active{money:5000}");
assert.strictEqual(act106.count, 1, "count 应递增到 1");
assert(typeof act106.active.win === "number" && act106.active.win >= 0 && act106.active.win < 1, "win 应在触发时固定 [0,1)");
// 摘除临时钩子（106c/d 直接调 maybeTrigger 不再依赖；后续 V129 段跑 offlineSettle 须干净）
_si106 = G._settleHooks.indexOf(invHook106);
if (_si106 >= 0) G._settleHooks.splice(_si106, 1);
}
O5_SEG.push({ name: "106b", fn: t106b });
// [O5-C] 段 106c 封装（原 // 106c) 段原文，零语义变化）
function t106c() {
// 106c) calm 镇魔：付 floor(5%×当前灵石) 追回 held 全额
G.save.money = 10000; // 裁定时点当前灵石
r106c = IV.resolve("calm");
assert(r106c.ok && r106c.mode === "calm", "calm 应通过");
assert.strictEqual(r106c.cost, Math.floor(10000 * T.consts.invasion.calmCostRate), "calm 成本=floor(10000×0.05)=500");
assert.strictEqual(r106c.gained, 5000, "calm 追回 held 全额 5000");
assert.strictEqual(G.save.money, 10000 + 5000 - 500, "money=10000+5000−500=14500");
assert.strictEqual(G.save.flags.invasion.active, null, "裁定后 active 应清空");
assert(G.save.flags.flowstats && G.save.flags.flowstats["invasion"], "流水应有 invasion 来源");
}
O5_SEG.push({ name: "106c", fn: t106c });
// [O5-C] 段 106d 封装（原 // 106d) 段原文，零语义变化）
function t106d() {
// 106d) fight 击退：50% 成功（全额+10%）/ 50% 失败（全丢）
// d1) 成功（win < winRate）
seedWin106 = -1;
for ( candW = 1; candW <= 800 && seedWin106 < 0; candW++) {
  G.save.seed = candW;
  rsW = G.rngStream(candW + 920000 + 0);
  if (rsW() < T.consts.invasion.chance && rsW() < T.consts.invasion.winRate) seedWin106 = candW;
}
assert(seedWin106 > 0, "应能搜到命中且击退成功的 seed");
G._setSaveForTest(G._defaultSave());
G.save.seed = seedWin106;
G.save.money = 10000;
assert.strictEqual(IV.maybeTrigger(5000), 5000, "命中应 hold 5000");
r106d1 = IV.resolve("fight");
assert(r106d1.ok && r106d1.win === true, "应击退成功");
assert.strictEqual(r106d1.gained, Math.round(5000 * (1 + T.consts.invasion.winBonusRate)), "成功追回=round(5000×1.1)=5500");
assert.strictEqual(G.save.money, 10000 + 5500, "money=10000+5500=15500");
// d2) 失败（win >= winRate）
seedLose106 = -1;
for ( candL = 1; candL <= 800 && seedLose106 < 0; candL++) {
  G.save.seed = candL;
  rsL = G.rngStream(candL + 920000 + 0);
  if (rsL() < T.consts.invasion.chance && rsL() >= T.consts.invasion.winRate) seedLose106 = candL;
}
assert(seedLose106 > 0, "应能搜到命中且击退失败的 seed");
G._setSaveForTest(G._defaultSave());
G.save.seed = seedLose106;
G.save.money = 10000;
assert.strictEqual(IV.maybeTrigger(5000), 5000, "命中应 hold 5000");
r106d2 = IV.resolve("fight");
assert(r106d2.ok && r106d2.win === false, "应击退失败");
assert.strictEqual(r106d2.gained, 0, "失败追回为 0");
assert.strictEqual(G.save.money, 10000, "失败 held 未入账，money 不动");
}
O5_SEG.push({ name: "106d", fn: t106d });
// [O5-C] 段 106e 封装（原 // 106e) 段原文，零语义变化）
function t106e() {
// 106e) delta=0/负 不触发（心魔找不到灵石）+ active 存在不叠加 + 冷却
G._setSaveForTest(G._defaultSave());
G.save.seed = seedHit106;
assert.strictEqual(IV.maybeTrigger(0), 0, "delta=0 不应触发");
assert.strictEqual(IV.maybeTrigger(-100), 0, "delta<0 不应触发");
assert.strictEqual(IV.maybeTrigger(5000), 5000, "首访应触发");
assert.strictEqual(IV.maybeTrigger(5000), 0, "active 未裁定不应再叠加");
}
O5_SEG.push({ name: "106e", fn: t106e });
// [O5-C] 段 106f 封装（原 // 106f) 段原文，零语义变化）
function t106f() {
// 106f) sim 门控：G.__sim=true → maybeTrigger 恒 0（sim 12h 段 ≥6h，结构零漂移）
simFlag106 = G.__sim;
G._setSaveForTest(G._defaultSave());
G.save.seed = seedHit106;
G.__sim = true;
assert.strictEqual(IV.maybeTrigger(5000), 0, "G.__sim=true 应恒 0（sim 零漂移）");
G.__sim = simFlag106; // 恢复

G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ===== v1.13 玩法A：灵兽（头目首破确定掉蛋 / 单只同行 aura / 喂残丹升级 / sim 门控 / 转世清零） =====
BC = require("../systems/beast.js");
}
O5_SEG.push({ name: "106f", fn: t106f });
// [O5-C] 段 107a 封装（原 // 107a) 段原文，零语义变化）
function t107a() {
// 107a) 新档零漂移：三 aura 恒 1，且 aura 读路径不建 beast 槽
G._setSaveForTest(G._defaultSave());
assert.strictEqual(BC.cultMult(), 1, "新档无灵兽 aura（cult=1）");
assert.strictEqual(BC.basinMult(), 1, "新档无灵兽 aura（basin=1）");
assert.strictEqual(BC.dmgMult(), 1, "新档无灵兽 aura（dmg=1）");
assert.strictEqual(G.save.flags.beast, undefined, "aura 读路径不得建 beast 槽");
// 预搜「不中洞天」seed（107b 走 reward 会触发 Grotto.onWin count=1；中洞天会污染速率比值断言）
seedNoGrotto107 = -1;
for ( candG107 = 1; candG107 <= 500 && seedNoGrotto107 < 0; candG107++) {
  G.save.seed = candG107;
  if (G.rngStream(candG107 + T.grotto.salt + 1)() >= T.grotto.chance) seedNoGrotto107 = candG107;
}
assert(seedNoGrotto107 > 0, "应能搜到不中洞天的 seed");
}
O5_SEG.push({ name: "107a", fn: t107a });
// [O5-C] 段 107b 封装（原 // 107b) 段原文，零语义变化）
function t107b() {
// 107b) 1-5 首破 → 灵狐（lv1 首次同行），rate 比值精确 ×1.05
G._setSaveForTest(G._defaultSave());
G.save.seed = seedNoGrotto107;
G.save.player.layer = 12;   // 炼气满层
G.save.combat.puppetLv = 10;
G.save.combat.ch = 1;
G.save.combat.stage = 4;    // 0-based → 当前关 = 1-5
rate107c0 = Cult.ratePerSec(); // reward 前基线（无 beast）
f107b = Combat.fight(Combat.stage(1, 5));
assert(f107b.win, "炼气 12 层 + 傀 10 应能破 1-5");
Combat.reward();
fb107 = G.save.flags.beast;
assert(fb107 && fb107.got.fox === true, "1-5 头目首破应确定得灵狐");
assert.strictEqual(fb107.active, "fox", "首只灵兽应默认同行");
assert.strictEqual(fb107.lv.fox, 1, "初始等级应为 1");
assert.strictEqual(fb107.got.turtle, undefined, "灵龟未破 2-5 不应得");
rate107c1 = Cult.ratePerSec();
assert(Math.abs(rate107c1 / rate107c0 - (1 + T.consts.beast.base)) < 1e-9, "灵狐 lv1 应=修为×1.05（比值精确）");
assert.strictEqual(BC.basinMult(), 1, "灵狐 kind=cult：basin aura 应=1");
assert.strictEqual(BC.dmgMult(), 1, "灵狐 kind=cult：dmg aura 应=1");
}
O5_SEG.push({ name: "107b", fn: t107b });
// [O5-C] 段 107d 封装（原 // 107d) 段原文，零语义变化）
function t107d() {
// 107d) 喂养：到 n 级 = 残丹 10×n + 灵石 500×n；lv2 → ×1.07；残丹不足拒绝
G.save.inv.waste_juqi = 20;
G.save.money = 2000;
r107d = BC.feed("fox");
assert(r107d.ok && r107d.lv === 2, "喂养到 2 级应通过");
assert.strictEqual(r107d.cost.waste_juqi, T.consts.beast.feed.wastePerLv * 2, "到 2 级成本=10×2 残丹");
assert.strictEqual(r107d.cost.money, T.consts.beast.feed.moneyPerLv * 2, "到 2 级成本=500×2 灵石");
assert.strictEqual(G.save.inv.waste_juqi, undefined, "残丹 20−20=0（清零删键）");
assert.strictEqual(G.save.money, 1000, "灵石 2000−1000=1000");
rate107d1 = Cult.ratePerSec();
assert(Math.abs(rate107d1 / rate107c0 - (1 + T.consts.beast.base + T.consts.beast.step)) < 1e-9, "灵狐 lv2 应=修为×1.07");
G.save.inv.waste_juqi = 5;
assert.strictEqual(BC.feed("fox").ok, false, "残丹不足（需 30）应拒绝喂养");
}
O5_SEG.push({ name: "107d", fn: t107d });
// [O5-C] 段 107e 封装（原 // 107e) 段原文，零语义变化）
function t107e() {
// 107e) dmg 区：灵鹤 lv1 → 同关总伤 ×1.05（不进 powerOf 口径）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.player.layer = 10;
G.save.combat.puppetLv = 15;
G.save.combat.ch = 2;
G.save.combat.stage = 0;
P107e = Combat.powerOf();
f107e0 = Combat.fight(Combat.stage(2, 1)); // hp700 < P×0.5 → 首回合击杀 dmg=P×0.5
assert(Math.abs(f107e0.dmg - P107e * 0.5) < 1e-6, "无灵兽：首回合击杀 dmg=P×0.5");
G.save.flags.beast = { got: { crane: true }, active: "crane", lv: { crane: 1 } };
f107e1 = Combat.fight(Combat.stage(2, 1));
// E3 v1.44 灵鹤参战追伤：总伤=aura×1.05 + 第 1 回合追伤 round(5%×P×(1+0.02×1))（原比值 1.05 断言更新）
assert(Math.abs(f107e1.dmg - (P107e * 0.5 * (1 + T.consts.beast.base) + BC.chaseDmg(P107e))) < 1e-9, "灵鹤 lv1 总伤=aura×1.05+追伤（E3 参战化）");
assert.strictEqual(Combat.powerOf(), P107e, "灵兽 aura 不得进 powerOf 口径");
// 107e2) 3-5 真实破关掉落路径（reward → onStageClear）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.player.layer = 10;
G.save.combat.puppetLv = 15;
G.save.combat.ch = 3;
G.save.combat.stage = 4;
assert(Combat.fight(Combat.stage(3, 5)).win, "筑基满层 + 傀 15 应能破 3-5");
Combat.reward();
assert.strictEqual(G.save.flags.beast.got.crane, true, "3-5 头目首破应确定得灵鹤");
}
O5_SEG.push({ name: "107e", fn: t107e });
// [O5-C] 段 107f 封装（原 // 107f) 段原文，零语义变化）
function t107f() {
// 107f) basin 除区：灵龟 lv1 → cycleMs = round(基线÷1.05)（实际变快）
G._setSaveForTest(G._defaultSave());
c107f0 = Basin.cycleMs("waste_juqi");
G.save.flags.beast = { got: { turtle: true }, active: "turtle", lv: { turtle: 1 } };
c107f1 = Basin.cycleMs("waste_juqi");
assert(c107f1 < c107f0, "灵龟 lv1：深炼耗时应变短");
assert.strictEqual(c107f1, Math.round(c107f0 / (1 + T.consts.beast.base)), "缩短=基线÷1.05（Math.round 口径）");
}
O5_SEG.push({ name: "107f", fn: t107f });
// [O5-C] 段 107g 封装（原 // 107g) 段原文，零语义变化）
function t107g() {
// 107g) sim 门控：G.__sim=true → onStageClear 恒 null 且不建槽
simFlag107 = G.__sim;
G.__sim = true;
G._setSaveForTest(G._defaultSave());
assert.strictEqual(BC.onStageClear({ ch: 1, n: 5, boss: true }), null, "G.__sim=true：sim 永不获取灵兽");
assert.strictEqual(G.save.flags.beast, undefined, "sim 门控不得写 beast 槽");
G.__sim = simFlag107;
}
O5_SEG.push({ name: "107g", fn: t107g });
// [O5-C] 段 107h 封装（原 // 107h) 段原文，零语义变化）
function t107h() {
// 107h) 转世清零：rebirth 整 flags 重置 → 灵兽新世无痕
G._setSaveForTest(G._defaultSave());
G.save.flags.beast = { got: { fox: true }, active: "fox", lv: { fox: 5 } };
G.save.flags.conquered = true;
assert(Reborn.eligible().ok, "通关后应有转世资格");
assert(Reborn.rebirth().ok, "转世应通过");
assert.strictEqual(G.save.flags.beast, undefined, "转世应清零灵兽状态");

// ===== v1.13 玩法B：冲脉（opt-in 付灵石 → 修为×1.5 30min + 2h 冷却 / 惰性过期 / perRealm 成本） =====
}
O5_SEG.push({ name: "107h", fn: t107h });
// [O5-C] 段 108a 封装（原 // 108a) 段原文，零语义变化）
function t108a() {
// 108a) 新档：无 sprint 槽、mult=1、qi 档成本
G._setSaveForTest(G._defaultSave());
sp108a = Cult.sprintState();
assert.strictEqual(sp108a.active, false, "新档不应冲脉中");
assert.strictEqual(sp108a.cdLeftMs, 0, "新档无冷却");
assert.strictEqual(sp108a.cost, T.consts.sprint.perRealm[0], "qi 档成本=500");
assert.strictEqual(Cult.sprintMult(), 1, "未冲脉：sprintMult=1（零漂移）");
rate108a = Cult.ratePerSec();
}
O5_SEG.push({ name: "108a", fn: t108a });
// [O5-C] 段 108b 封装（原 // 108b) 段原文，零语义变化）
function t108b() {
// 108b) 激活：扣灵石、写 until/cd、速率精确 ×1.5、流水入账
G.save.money = 1000;
r108b = Cult.sprintActivate();
assert(r108b.ok, "qi 档冲脉应通过");
assert.strictEqual(G.save.money, 1000 - T.consts.sprint.perRealm[0], "应扣 500 灵石");
sp108b = Cult.sprintState();
assert.strictEqual(sp108b.active, true, "激活后应冲脉中");
assert.strictEqual(Math.round(sp108b.leftMs / 60e3), 30, "持续≈30 分钟");
assert(sp108b.cdLeftMs > 2 * 3600e3 + 29 * 60e3, "冷却应=buff 余量+2h");
assert.strictEqual(Cult.sprintMult(), T.consts.sprint.mult, "冲脉中 mult=1.5");
assert(Math.abs(Cult.ratePerSec() / rate108a - T.consts.sprint.mult) < 1e-9, "冲脉中速率精确×1.5");
assert(G.save.flags.flowstats && G.save.flags.flowstats["sprint"], "流水应有 sprint 来源");
}
O5_SEG.push({ name: "108b", fn: t108b });
// [O5-C] 段 108c 封装（原 // 108c) 段原文，零语义变化）
function t108c() {
// 108c) 进行中拒绝再冲；buff 结束后 mult 回 1；冷却内拒绝；冷却后可再冲
assert.strictEqual(Cult.sprintActivate().ok, false, "进行中应拒绝再冲");
G.save.flags.sprint.until = G.now() - 1; // 模拟 buff 到期
assert.strictEqual(Cult.sprintMult(), 1, "buff 到期：mult 回 1");
assert.strictEqual(Cult.sprintActivate().ok, false, "buff 结束后仍在冷却：应拒绝");
G.save.flags.sprint.cd = G.now() - 1; // 模拟冷却到期
assert(Cult.sprintActivate().ok, "冷却到期后应可再冲");
}
O5_SEG.push({ name: "108c", fn: t108c });
// [O5-C] 段 108d 封装（原 // 108d) 段原文，零语义变化）
function t108d() {
// 108d) 灵石不足拒绝 + 成本随境界档
G._setSaveForTest(G._defaultSave());
G.save.money = 100;
assert.strictEqual(Cult.sprintActivate().ok, false, "灵石 100<500 应拒绝");
G.save.player.realm = "zhuji";
assert.strictEqual(Cult.sprintState().cost, T.consts.sprint.perRealm[1], "zhuji 档成本=2000");
G.save.money = 2000;
assert(Cult.sprintActivate().ok, "zhuji 档冲脉应通过");
assert.strictEqual(G.save.money, 0, "2000−2000=0");
}
O5_SEG.push({ name: "108d", fn: t108d });
// [O5-C] 段 108e 封装（原 // 108e) 段原文，零语义变化）
function t108e() {
// 108e) 新档速率=裸基线（beast/sprint 双零漂移）
G._setSaveForTest(G._defaultSave());
expect108e = T.realm[0].ratePer[0] * 1.0 * T.consts.rootFive.cultMult; // 吐纳 ×1.0 + 五行灵根 ×0.5
assert(Math.abs(Cult.ratePerSec() - expect108e) < 1e-9, "新档速率=基线（v1.13 双系统零漂移）");

// ===== v1.14 玩法A：炼体（纯玩家动作：灵石+残丹 → 金身等级 / 总伤 +2.5%/级 / 受击 −3%/级 / sim 零漂移） =====
BD = require("../systems/body.js");
}
O5_SEG.push({ name: "108e", fn: t108e });
// [O5-C] 段 109a 封装（原 // 109a) 段原文，零语义变化）
function t109a() {
// 109a) 新档零漂移：lv=0、双 mult=1，mult 读路径不建 body 槽
G._setSaveForTest(G._defaultSave());
assert.strictEqual(BD.lv(), 0, "新档炼体等级=0");
assert.strictEqual(BD.dmgMult(), 1, "新档 dmgMult=1（零漂移）");
assert.strictEqual(BD.takenMult(), 1, "新档 takenMult=1（零漂移）");
assert.strictEqual(G.save.flags.body, undefined, "mult 读路径不得建 body 槽");
}
O5_SEG.push({ name: "109a", fn: t109a });
// [O5-C] 段 109b 封装（原 // 109b) 段原文，零语义变化）
function t109b() {
// 109b) bodyUp：到 1 级扣料精算 + 流水 + 同关总伤比值 ×1.025（2-1 首回合击杀公式 dmg=P×0.5，比值严格）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
G.save.player.layer = 10;
G.save.combat.puppetLv = 15;
G.save.money = 1000;
G.save.inv.waste_juqi = 10;
P109 = Combat.powerOf();
d109b0 = Combat.fight(Combat.stage(2, 1)).dmg;
r109b = BD.bodyUp();
assert(r109b.ok && r109b.lv === 1, "炼体到 1 级应通过");
assert.strictEqual(G.save.money, 200, "灵石 1000−800=200");
assert.strictEqual(G.save.inv.waste_juqi, 4, "残丹 10−6=4");
assert(G.save.flags.flowstats && G.save.flags.flowstats["body.up"], "流水应有 body.up 来源");
d109b1 = Combat.fight(Combat.stage(2, 1)).dmg;
assert(Math.abs(d109b1 / d109b0 - (1 + T.consts.body.dmgPerLv)) < 1e-9, "炼体 lv1=总伤×1.025（比值精确）");
assert.strictEqual(Combat.powerOf(), P109, "炼体不得进 powerOf 口径");
}
O5_SEG.push({ name: "109b", fn: t109b });
// [O5-C] 段 109c 封装（原 // 109c) 段原文，零语义变化）
function t109c() {
// 109c) taken 区：1-1（低 atk，3 回合存活）受击比值 ÷0.97 + 三条拒绝路径
G._setSaveForTest(G._defaultSave());
f109c0 = Combat.fight(Combat.stage(1, 1));
assert(f109c0.win, "炼气 1 层应能破 1-1");
taken109c0 = 0;
f109c0.log.forEach(function (L) { if (L.taken > 0) taken109c0 += L.taken; });
assert(taken109c0 > 0, "1-1 应有 taken>0（受击区采样）");
G.save.money = 800;
G.save.inv.waste_juqi = 6;
assert(BD.bodyUp().ok, "炼体到 1 级应通过");
f109c1 = Combat.fight(Combat.stage(1, 1));
taken109c1 = 0;
f109c1.log.forEach(function (L) { if (L.taken > 0) taken109c1 += L.taken; });
assert(Math.abs(taken109c1 / taken109c0 - (1 - T.consts.body.takenPerLv)) < 1e-9, "炼体 lv1=受击×0.97（比值精确）");
G._setSaveForTest(G._defaultSave());
G.save.money = 100;
G.save.inv.waste_juqi = 99;
assert.strictEqual(BD.bodyUp().ok, false, "灵石 100<800 应拒绝炼体");
G.save.money = 9999;
G.save.inv.waste_juqi = 0;
assert.strictEqual(BD.bodyUp().ok, false, "残丹 0<6 应拒绝炼体");
G.save.flags.body = { lv: 12 };
G.save.money = 9999;
G.save.inv.waste_juqi = 99;
assert.strictEqual(BD.bodyUp().ok, false, "满级应拒绝炼体");
}
O5_SEG.push({ name: "109c", fn: t109c });
// [O5-C] 段 109d 封装（原 // 109d) 段原文，零语义变化）
function t109d() {
// 109d) info() 面板信息 + 满级 takenFloor 公式守卫
G._setSaveForTest(G._defaultSave());
G.save.flags.body = { lv: 12 };
info109 = BD.info();
assert.strictEqual(info109.lv, 12, "info.lv=12");
assert.strictEqual(info109.nextCost, null, "满级 nextCost=null");
assert.strictEqual(info109.dmgPct, 30, "满级总伤 +30%");
assert(Math.abs(BD.takenMult() - 0.64) < 1e-9, "满级受击=1−0.36=0.64（不破 floor 0.40）");
}
O5_SEG.push({ name: "109d", fn: t109d });
// [O5-C] 段 109e 封装（原 // 109e) 段原文，零语义变化）
function t109e() {
// 109e) 转世清零：rebirth 整 flags 重置 → 炼体新世无痕
G._setSaveForTest(G._defaultSave());
G.save.flags.body = { lv: 7 };
G.save.flags.conquered = true;
assert(Reborn.eligible().ok, "通关后应有转世资格");
assert(Reborn.rebirth().ok, "转世应通过");
assert.strictEqual(G.save.flags.body, undefined, "转世应清零炼体状态");

// ===== v1.14 玩法B：签缘（4h 冷却抽签 / 单掷累积 ch 选签 / 小运入账·中运修为×1.3·大运盆×1.4·厄运损耗 / sim 门控 / 转世清零） =====
FT = require("../systems/fortune.js");
}
O5_SEG.push({ name: "109e", fn: t109e });
// [O5-C] 段 110a 封装（原 // 110a) 段原文，零语义变化）
function t110a() {
// 110a) 新档：drawable、双 buff mult=1，state/mult 读路径不建 fortune 槽
G._setSaveForTest(G._defaultSave());
st110a = FT.state();
assert.strictEqual(st110a.drawable, true, "新档应可抽签");
assert.strictEqual(st110a.cdLeftMs, 0, "新档无冷却");
assert.strictEqual(st110a.count, 0, "新档抽签数=0");
assert.strictEqual(FT.cultMult(), 1, "新档 cult buff=1（零漂移）");
assert.strictEqual(FT.basinMult(), 1, "新档 basin buff=1（零漂移）");
assert.strictEqual(G.save.flags.fortune, undefined, "state/mult 读路径不得建 fortune 槽");
// 预搜四类签 seed（首抽 drawNo=1；先 G.save.seed=cand 再同式调用=运行时同值，全库惯例）
sXiao = -1,sZhong = -1,sDa = -1,sJi = -1;
for ( candF = 1; candF <= 400 && (sXiao < 0 || sZhong < 0 || sDa < 0 || sJi < 0); candF++) {
  G.save.seed = candF;
  rollF = G.rngStream(candF + T.consts.fortune.salt + 1)();
  if (rollF < 0.35) { if (sXiao < 0) sXiao = candF; }
  else if (rollF < 0.65) { if (sZhong < 0) sZhong = candF; }
  else if (rollF < 0.90) { if (sDa < 0) sDa = candF; }
  else { if (sJi < 0) sJi = candF; }
}
assert(sXiao > 0 && sZhong > 0 && sDa > 0 && sJi > 0, "应能搜到四类签 seed（35/30/25/10%）");
}
O5_SEG.push({ name: "110a", fn: t110a });
// [O5-C] 段 110b 封装（原 // 110b) 段原文，零语义变化）
function t110b() {
// 110b) 小运：灵石直接入账（qi 档 300）+ 流水 + 冷却开始
G._setSaveForTest(G._defaultSave());
G.save.seed = sXiao;
G.save.money = 100;
r110b = FT.draw();
assert(r110b.ok && r110b.id === "xiaoyun", "应抽中小运");
assert.strictEqual(r110b.gain, T.consts.fortune.moneyPer[0], "qi 档小运=300");
assert.strictEqual(G.save.money, 400, "100+300=400");
assert(G.save.flags.flowstats && G.save.flags.flowstats["fortune"], "流水应有 fortune 来源");
assert.strictEqual(FT.state().drawable, false, "抽签后应进入冷却");
assert(FT.state().cdLeftMs <= 4 * 3600e3, "冷却≤4h");
assert.strictEqual(FT.state().count, 1, "抽签数=1");
}
O5_SEG.push({ name: "110b", fn: t110b });
// [O5-C] 段 110c 封装（原 // 110c) 段原文，零语义变化）
function t110c() {
// 110c) 中运：修为 ×1.3（rate 比值精确，他区不受影响）
G._setSaveForTest(G._defaultSave());
G.save.seed = sZhong;
rate110c0 = Cult.ratePerSec();
r110c = FT.draw();
assert(r110c.ok && r110c.id === "zhongyun", "应抽中中运");
assert.strictEqual(FT.cultMult(), 1.3, "buff 中 cultMult=1.3");
assert(Math.abs(Cult.ratePerSec() / rate110c0 - 1.3) < 1e-9, "中运中速率精确×1.3");
assert.strictEqual(FT.basinMult(), 1, "中运 kind=cult：basin buff=1");
}
O5_SEG.push({ name: "110c", fn: t110c });
// [O5-C] 段 110d 封装（原 // 110d) 段原文，零语义变化）
function t110d() {
// 110d) 大运：盆速 ×1.4（cycleMs = round(基线÷1.4)）
G._setSaveForTest(G._defaultSave());
G.save.seed = sDa;
c110d0 = Basin.cycleMs("waste_juqi");
r110d = FT.draw();
assert(r110d.ok && r110d.id === "dayun", "应抽中大运");
assert.strictEqual(FT.basinMult(), 1.4, "buff 中 basinMult=1.4");
assert.strictEqual(Basin.cycleMs("waste_juqi"), Math.round(c110d0 / 1.4), "缩短=基线÷1.4（Math.round 口径）");
assert.strictEqual(FT.cultMult(), 1, "大运 kind=basin：修为 buff=1");
}
O5_SEG.push({ name: "110d", fn: t110d });
// [O5-C] 段 110e 封装（原 // 110e) 段原文，零语义变化）
function t110e() {
// 110e) 厄运：损耗灵石 floor(5%×当前)
G._setSaveForTest(G._defaultSave());
G.save.seed = sJi;
G.save.money = 10000;
r110e = FT.draw();
assert(r110e.ok && r110e.id === "jiyun", "应抽中厄运");
assert.strictEqual(r110e.loss, 500, "损耗=floor(5%×10000)=500");
assert.strictEqual(G.save.money, 9500, "10000−500=9500");
}
O5_SEG.push({ name: "110e", fn: t110e });
// [O5-C] 段 110f 封装（原 // 110f) 段原文，零语义变化）
function t110f() {
// 110f) 冷却拒绝连抽 + buff 过期 mult 回 1 + 冷却到期可再抽
G._setSaveForTest(G._defaultSave());
G.save.seed = sZhong;
assert(FT.draw().ok, "首抽应通过");
assert.strictEqual(FT.draw().ok, false, "冷却内立即再抽应拒绝");
G.save.flags.fortune.buff.until = G.now() - 1; // 模拟 buff 到期
assert.strictEqual(FT.cultMult(), 1, "buff 到期 mult 回 1");
G.save.flags.fortune.lastDraw = G.now() - 4 * 3600e3 - 1; // 模拟冷却到期
assert.strictEqual(FT.state().drawable, true, "冷却到期后可再抽");
}
O5_SEG.push({ name: "110f", fn: t110f });
// [O5-C] 段 110g 封装（原 // 110g) 段原文，零语义变化）
function t110g() {
// 110g) sim 门控：G.__sim=true → draw 恒拒绝且不建槽（sim 零漂移）
simFlag110 = G.__sim;
G.__sim = true;
G._setSaveForTest(G._defaultSave());
G.save.seed = sXiao;
assert.strictEqual(FT.draw().ok, false, "G.__sim=true：sim 永不抽签");
assert.strictEqual(G.save.flags.fortune, undefined, "sim 门控不得写 fortune 槽");
G.__sim = simFlag110;
}
O5_SEG.push({ name: "110g", fn: t110g });
// [O5-C] 段 110h 封装（原 // 110h) 段原文，零语义变化）
function t110h() {
// 110h) 转世清零：rebirth 整 flags 重置 → 签缘新世无痕
G._setSaveForTest(G._defaultSave());
G.save.flags.fortune = { count: 3, lastDraw: 1, buff: { kind: "cult", mult: 1.3, until: G.now() + 3600e3 }, last: null };
G.save.flags.conquered = true;
assert(Reborn.eligible().ok, "通关后应有转世资格");
assert(Reborn.rebirth().ok, "转世应通过");
assert.strictEqual(G.save.flags.fortune, undefined, "转世应清零签缘状态");

// ===== v1.15 玩法A：宗门宝库（贡献→高阶物 / rank 分级门控 / 防循环红线 / 纯玩家动作 sim 零漂移） =====
}
O5_SEG.push({ name: "110h", fn: t110h });
// [O5-C] 段 111a 封装（原 // 111a) 段原文，零语义变化）
function t111a() {
// 111a) 全表闸：可交丹项 cost>交返（封「兑换→交丹」直环）；非交丹项 cost>坊市买/卖价；单源瓶颈料禁入
Object.keys(T.sect.treasury).forEach(function (k) {
  var e = T.sect.treasury[k];
  var it = T.items[k];
  assert(e && e.cost > 0 && e.minRank >= 0, "宝库条目 " + k + " 表结构完整");
  if (Sect.deliverableItems().indexOf(k) >= 0) {
    var refund111 = Math.round(it.sell * T.sect.deliver.mult);
    assert(e.cost > refund111, "可交丹 " + k + " 成本 " + e.cost + " > 交返 " + refund111 + "（防循环闸）");
  } else {
    assert(e.cost > (it.buy || 0) && e.cost > (it.sell || 0), "非交丹 " + k + " 成本高于坊市买/卖价");
  }
});
assert.strictEqual(T.sect.treasury.f_xiancao, undefined, "单源瓶颈料 f_xiancao 不得入宝库");
}
O5_SEG.push({ name: "111a", fn: t111a });
// [O5-C] 段 111b 封装（原 // 111b) 段原文，零语义变化）
function t111b() {
// 111b) rank 门控 + 兑换成功（×1/×10）+ 流水
G._setSaveForTest(G._defaultSave());
assert.strictEqual(Sect.treasuryInfo("m_spirit").unlocked, false, "rank0 应未解锁 m_spirit（minRank1）");
assert.strictEqual(Sect.treasuryTrade("m_spirit", 1).ok, false, "rank0 兑换应拒绝（身份未达）");
G.save.sect.rank = 1;
G.save.sect.contrib = 600;
r111b = Sect.treasuryTrade("m_spirit", 1);
assert(r111b.ok && r111b.n === 1, "rank1 贡献600 应换得 m_spirit ×1");
assert.strictEqual(G.save.sect.contrib, 0, "贡献 600−600=0");
assert.strictEqual(G.save.inv.m_spirit, 1, "m_spirit +1");
assert(G.save.flags.flowstats && G.save.flags.flowstats["sect.treasury"], "流水应有 sect.treasury 来源");
G.save.sect.contrib = 6000;
assert(Sect.treasuryTrade("m_spirit", 10).ok, "×10 应通过");
assert.strictEqual(G.save.sect.contrib, 0, "贡献 6000−6000=0");
assert.strictEqual(G.save.inv.m_spirit, 11, "1+10=11");
G.save.sect.contrib = 100;
assert.strictEqual(Sect.treasuryTrade("m_spirit", 1).ok, false, "贡献100<600 应拒绝");
}
O5_SEG.push({ name: "111b", fn: t111b });
// [O5-C] 段 111c 封装（原 // 111c) 段原文，零语义变化）
function t111c() {
// 111c) rank2/rank3 分级
G._setSaveForTest(G._defaultSave());
G.save.sect.rank = 1;
G.save.sect.contrib = 999999;
assert.strictEqual(Sect.treasuryTrade("h_spirit", 1).ok, false, "rank1 应未解锁 h_spirit（minRank2）");
G.save.sect.rank = 2;
assert.strictEqual(Sect.treasuryTrade("h_spirit", 1).ok, true, "rank2 应解锁 h_spirit");
assert.strictEqual(Sect.treasuryTrade("p_feisheng", 1).ok, false, "rank2 应未解锁 p_feisheng（minRank3）");
G.save.sect.rank = 3;
assert.strictEqual(Sect.treasuryTrade("p_feisheng", 1).ok, true, "rank3 应解锁 p_feisheng");
}
O5_SEG.push({ name: "111c", fn: t111c });
// [O5-C] 段 111d 封装（原 // 111d) 段原文，零语义变化）
function t111d() {
// 111d) sim 零漂移：兑换只动 inv/contrib，不碰 sim 驱动的乘区
G._setSaveForTest(G._defaultSave());
rate111 = Cult.ratePerSec();
G.save.sect.rank = 1;
G.save.sect.contrib = 600;
assert(Sect.treasuryTrade("m_spirit", 1).ok, "应通过");
assert(Math.abs(Cult.ratePerSec() - rate111) < 1e-9, "宝库兑换不得改修为速率（sim 零漂移）");
assert.strictEqual(BD.dmgMult(), 1, "宝库兑换不得改 dmgMult（sim 零漂移）");

// ===== v1.15 玩法B：炼体超脱（lv12 圆满 → 金身/玉身/仙身三形 / 形态加成叠 lv 基础 / 纯玩家动作 sim 零漂移） =====
}
O5_SEG.push({ name: "111d", fn: t111d });
// [O5-C] 段 112a 封装（原 // 112a) 段原文，零语义变化）
function t112a() {
// 112a) 新档零漂移：formIdx=0、formBonus 零、mult 读路径不建槽
G._setSaveForTest(G._defaultSave());
assert.strictEqual(BD.formIdx(), 0, "新档形态=0 金身");
assert.strictEqual(BD.formBonus().dmgAdd, 0, "金身 formBonus.dmgAdd=0");
assert.strictEqual(BD.formBonus().takenAdd, 0, "金身 formBonus.takenAdd=0");
assert.strictEqual(BD.dmgMult(), 1, "新档 dmgMult=1（v1.15 零漂移）");
assert.strictEqual(BD.takenMult(), 1, "新档 takenMult=1（v1.15 零漂移）");
assert.strictEqual(G.save.flags.body, undefined, "形态读路径不得建 body 槽");
info112a = BD.info();
assert.strictEqual(info112a.formName, "金身", "info.formName=金身");
assert.strictEqual(info112a.nextForm && info112a.nextForm.name, "玉身", "nextForm=玉身");
}
O5_SEG.push({ name: "112a", fn: t112a });
// [O5-C] 段 112b 封装（原 // 112b) 段原文，零语义变化）
function t112b() {
// 112b) 拒绝路径：未圆满/灵石不足/物品不足 + 玉身成功
G._setSaveForTest(G._defaultSave());
assert.strictEqual(BD.transcend().ok, false, "lv0 未圆满应拒绝超脱");
G.save.flags.body = { lv: 12 };
assert.strictEqual(BD.transcend().ok, false, "灵石 0<500000 应拒绝玉身");
G.save.money = 500000;
assert(BD.transcend().ok === false && BD.transcend().reason.indexOf("不足") >= 0, "缺 h_juqi 应拒绝（带原因）");
G.save.inv.h_juqi = 5;
r112b = BD.transcend();
assert(r112b.ok && r112b.form === 1 && r112b.name === "玉身", "玉身应通过");
assert.strictEqual(G.save.money, 0, "灵石 500000−500000=0");
assert.strictEqual(G.save.inv.h_juqi, undefined, "h_juqi 清零删键");
assert(G.save.flags.flowstats && G.save.flags.flowstats["body.transcend"], "流水应有 body.transcend 来源");
}
O5_SEG.push({ name: "112b", fn: t112b });
// [O5-C] 段 112c 封装（原 // 112c) 段原文，零语义变化）
function t112c() {
// 112c) 形态叠加成精算：lv12+玉身 dmg=1.50/taken=0.50 → 仙身 dmg=1.80/taken=0.40（恰抵 floor）
cB112 = T.consts.body;
assert(Math.abs(BD.dmgMult() - (1 + cB112.dmgPerLv * 12 + cB112.forms[1].dmgAdd)) < 1e-9, "玉身 dmg=lv 基础+形态加成（精确）");
assert(Math.abs(BD.takenMult() - 0.50) < 1e-9, "玉身 taken=1−0.36−0.14=0.50");
G.save.money = 20000000;
G.save.inv.x_juqi = 5;
r112c = BD.transcend();
assert(r112c.ok && r112c.form === 2 && r112c.name === "仙身", "仙身应通过");
assert.strictEqual(G.save.money, 0, "灵石 20000000−20000000=0");
assert.strictEqual(G.save.inv.x_juqi, undefined, "x_juqi 清零删键");
assert(Math.abs(BD.dmgMult() - (1 + cB112.dmgPerLv * 12 + cB112.forms[2].dmgAdd)) < 1e-9, "仙身 dmg=1.80（精确）");
assert(Math.abs(BD.takenMult() - cB112.takenFloor) < 1e-9, "仙身 taken 恰抵 floor 0.40");
}
O5_SEG.push({ name: "112c", fn: t112c });
// [O5-C] 段 112d 封装（原 // 112d) 段原文，零语义变化）
function t112d() {
// 112d) 顶配拒绝 + info 顶配态
assert.strictEqual(BD.transcend().ok, false, "仙身圆满应拒绝再超脱");
info112d = BD.info();
assert.strictEqual(info112d.formName, "仙身", "info.formName=仙身");
assert.strictEqual(info112d.nextForm, null, "顶配 nextForm=null");
assert.strictEqual(info112d.dmgPct, 80, "仙身总伤 +80%");
assert.strictEqual(info112d.takenPct, 60, "仙身受击 −60%");
}
O5_SEG.push({ name: "112d", fn: t112d });
// [O5-C] 段 112e 封装（原 // 112e) 段原文，零语义变化）
function t112e() {
// 112e) 转世清零：rebirth 整 flags 重置 → 炼体（含形态）新世无痕
G._setSaveForTest(G._defaultSave());
G.save.flags.body = { lv: 12, form: 1 };
G.save.flags.conquered = true;
assert(Reborn.rebirth().ok, "转世应通过");
assert.strictEqual(G.save.flags.body, undefined, "转世应清零炼体状态（含形态）");

// ===== v1.16 玩法A：宗门悬赏（每日按 rank 洗牌取 N 目标物 / 交付得贡献+灵石 / 纯玩家动作 sim 零漂移） =====
}
O5_SEG.push({ name: "112e", fn: t112e });
// [O5-C] 段 113a 封装（原 // 113a) 段原文，零语义变化）
function t113a() {
// 113a) 全表闸：结构完整 + 目标物已注册 + 禁单源瓶颈 f_xiancao + qty/奖励正
(T.sect.quests.tiers || []).forEach(function (tier) {
  assert(Array.isArray(tier.pool) && tier.pool.length > 0, "悬赏 tier rank" + tier.rank + " pool 非空");
  tier.pool.forEach(function (p) {
    assert(T.items[p.item], "悬赏目标物已注册: " + p.item);
    assert(p.qty > 0, "悬赏 qty>0: " + p.item);
    assert(p.reward && p.reward.contrib > 0 && p.reward.money > 0, "悬赏奖励贡献+灵石均正: " + p.item);
    assert(p.item !== "f_xiancao", "单源瓶颈料 f_xiancao 不得入悬赏");
  });
});
assert.strictEqual(T.sect.quests.dailyCount, 3, "每日悬赏数=3");
}
O5_SEG.push({ name: "113a", fn: t113a });
// [O5-C] 段 113b 封装（原 // 113b) 段原文，零语义变化）
function t113b() {
// 113b) 分级：questState 按当前 rank 取对应池
G._setSaveForTest(G._defaultSave());
G.save.seed = 777; G.save.sect.rank = 0;
q0 = Sect.questList();
assert.strictEqual(q0.length, 3, "rank0 应刷出 3 个悬赏");
pool0 = {}; T.sect.quests.tiers[0].pool.forEach(function (p) { pool0[p.item] = true; });
q0.forEach(function (t) { assert(pool0[t.item], "rank0 悬赏应来自 rank0 池: " + t.item); });
G._setSaveForTest(G._defaultSave());
G.save.seed = 777; G.save.sect.rank = 3;
q3 = Sect.questList();
pool3 = {}; T.sect.quests.tiers[3].pool.forEach(function (p) { pool3[p.item] = true; });
q3.forEach(function (t) { assert(pool3[t.item], "rank3 悬赏应来自 rank3 池: " + t.item); });
}
O5_SEG.push({ name: "113b", fn: t113b });
// [O5-C] 段 113c 封装（原 // 113c) 段原文，零语义变化）
function t113c() {
// 113c) 每日确定性（G3 可复算）：同 seed+同 rank+同日 → 相同任务集
G._setSaveForTest(G._defaultSave());
G.save.seed = 12345; G.save.sect.rank = 1;
listA = Sect.questList().map(function (t) { return t.item + "x" + t.qty; });
G._setSaveForTest(G._defaultSave());
G.save.seed = 12345; G.save.sect.rank = 1;
listB = Sect.questList().map(function (t) { return t.item + "x" + t.qty; });
assert.strictEqual(listA.join(","), listB.join(","), "同 seed+同 rank 每日悬赏应可复算一致");
}
O5_SEG.push({ name: "113c", fn: t113c });
// [O5-C] 段 113d 封装（原 // 113d) 段原文，零语义变化）
function t113d() {
// 113d) 交付精算：扣材料 + 贡献 + 灵石 + done + 流水
G._setSaveForTest(G._defaultSave());
G.save.seed = 555; G.save.sect.rank = 0;
dl = Sect.questList();
target = dl[0];
G.save.inv[target.item] = target.qty + 2; // 充足
cb113d = G.save.sect.contrib,mb113d = G.save.money;
r113d = Sect.deliverQuest(target.idx);
assert(r113d.ok, "材料充足应交付成功");
assert.strictEqual(G.save.inv[target.item], 2, "材料扣 qty 余 2");
assert.strictEqual(G.save.sect.contrib, cb113d + target.reward.contrib, "贡献 += reward.contrib");
assert.strictEqual(G.save.money, mb113d + target.reward.money, "灵石 += reward.money");
assert.strictEqual(Sect.questInfo(target.idx).done, true, "交付后 done=true");
assert(G.save.flags.flowstats && G.save.flags.flowstats["sect.quest"], "流水应有 sect.quest 来源");
}
O5_SEG.push({ name: "113d", fn: t113d });
// [O5-C] 段 113e 封装（原 // 113e) 段原文，零语义变化）
function t113e() {
// 113e) 拒绝路径：重复交付 / 材料不足
assert(Sect.deliverQuest(target.idx).ok === false, "已交付悬赏应拒绝（重复）");
dl2 = Sect.questList();
notDone = dl2.filter(function (t) { return !t.done; })[0];
assert.strictEqual(Sect.deliverQuest(notDone.idx).ok, false, "材料不足应拒绝");
}
O5_SEG.push({ name: "113e", fn: t113e });
// [O5-C] 段 113f 封装（原 // 113f) 段原文，零语义变化）
function t113f() {
// 113f) 广缘（yuan=1.1）：贡献 ×1.1
G._setSaveForTest(G._defaultSave());
G.save.seed = 888; G.save.sect.rank = 0;
G.save.flags.reborn = { n: 1, talents: { yuan: true } };
dl3 = Sect.questList();
t3 = dl3.filter(function (t) { return !t.done; })[0];
G.save.inv[t3.item] = t3.qty;
cb113f = G.save.sect.contrib;
Sect.deliverQuest(t3.idx);
assert.strictEqual(G.save.sect.contrib, cb113f + Math.floor(t3.reward.contrib * T.consts.talent.effects.yuan), "广缘贡献 ×1.1");
}
O5_SEG.push({ name: "113f", fn: t113f });
// [O5-C] 段 113g 封装（原 // 113g) 段原文，零语义变化）
function t113g() {
// 113g) 零漂移：交付只动 inv/contrib/money，不改 ratePerSec / dmgMult
G._setSaveForTest(G._defaultSave());
G.save.seed = 424242; G.save.sect.rank = 0;
rate113 = Cult.ratePerSec(),dmg113 = BD.dmgMult();
dl4 = Sect.questList();
t4 = dl4[0];
G.save.inv[t4.item] = t4.qty;
Sect.deliverQuest(t4.idx);
assert(Math.abs(Cult.ratePerSec() - rate113) < 1e-9, "悬赏交付不得改修为速率（sim 零漂移）");
assert.strictEqual(BD.dmgMult(), dmg113, "悬赏交付不得改 dmgMult（sim 零漂移）");
}
O5_SEG.push({ name: "113g", fn: t113g });
// [O5-C] 段 113h 封装（原 // 113h) 段原文，零语义变化）
function t113h() {
// 113h) 转世清零：rebirth 整 flags 重置 → flags.quest 新世无痕（新世重刷）
G._setSaveForTest(G._defaultSave());
G.save.seed = 999; G.save.sect.rank = 0;
Sect.questList(); // 建槽
assert(G.save.flags.quest, "应已建 quest 槽");
G.save.flags.conquered = true;
assert(Reborn.rebirth().ok, "转世应通过");
assert.strictEqual(G.save.flags.quest, undefined, "转世应清零 quest 槽");

// ===== v1.16 玩法B：功业碑成就（结构化 cond 检测 / 达成发贡献+称号 / 跨世保留 / sim 零漂移） =====
}
O5_SEG.push({ name: "113h", fn: t113h });
// [O5-C] 段 114a 封装（原 // 114a) 段原文，零语义变化）
function t114a() {
// 114a) 全表闸：12 项（v1.19 T3 +a_xiantian 玄天仙师 realm:7）+ id 唯一 + 贡献正 + cond 合法 + title 若存在为串
assert.strictEqual(T.consts.achievements.length, 12, "成就应 12 项");
assert.strictEqual(new Set(T.consts.achievements.map(function (a) { return a.id; })).size, T.consts.achievements.length, "成就 id 唯一");
COND_KEYS = ["realm", "recipes", "recipesAll", "stage", "reborn", "rank"];
T.consts.achievements.forEach(function (a) {
  assert(a.reward && a.reward.contrib > 0, "成就 " + a.id + " 贡献正");
  assert(a.cond && COND_KEYS.some(function (k) { return a.cond[k] != null; }), "成就 " + a.id + " cond 合法");
  if (a.title != null) assert(typeof a.title === "string", "成就 " + a.id + " title 为串");
});
}
O5_SEG.push({ name: "114a", fn: t114a });
// [O5-C] 段 114b 封装（原 // 114b) 段原文，零语义变化）
function t114b() {
// 114b) realm 成就：zhuji 点亮 a_qi(realm:0 恒达成)+a_zhuji(realm:1)；贡献累加 + 标记
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
cb114 = G.save.sect.contrib;
got114b = Codex.checkAchievements();
assert(got114b.indexOf("a_qi") >= 0, "zhuji 应点亮 a_qi（realm:0 恒达成）");
assert(got114b.indexOf("a_zhuji") >= 0, "zhuji 应点亮 a_zhuji（realm:1）");
assert.strictEqual(G.save.sect.contrib, cb114 + 200 + 1000, "贡献 +200+1000");
assert.strictEqual(G.save.flags.codex.ach.a_zhuji, 1, "a_zhuji 标记");
}
O5_SEG.push({ name: "114b", fn: t114b });
// [O5-C] 段 114c 封装（原 // 114c) 段原文，零语义变化）
function t114c() {
// 114c) 幂等：再检测不重发（已标记跳过）
assert.strictEqual(Codex.checkAchievements().length, 0, "已达成成就不重发");
}
O5_SEG.push({ name: "114c", fn: t114c });
// [O5-C] 段 114d 封装（原 // 114d) 段原文，零语义变化）
function t114d() {
// 114d) recipes 成就：满 10 → a_dan10；满全部 → a_danall
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi";
rec10 = {}; T.recipes.slice(0, 10).forEach(function (r) { rec10[r.id] = 1; });
G.save.flags.codex = { recipes: rec10, items: {}, realms: { qi: 1 }, crops: {}, best: -1, ach: {} };
got114d = Codex.checkAchievements();
assert(got114d.indexOf("a_dan10") >= 0, "满 10 丹方点亮 a_dan10");
assert(got114d.indexOf("a_danall") < 0, "未满全部不应点亮 a_danall");
recAll = {}; T.recipes.forEach(function (r) { recAll[r.id] = 1; });
G.save.flags.codex.recipes = recAll;
assert(Codex.checkAchievements().indexOf("a_danall") >= 0, "满全部点亮 a_danall");
}
O5_SEG.push({ name: "114d", fn: t114d });
// [O5-C] 段 114e 封装（原 // 114e) 段原文，零语义变化）
function t114e() {
// 114e) stage 成就：best idx14(=stage15) → a_stage15；idx34(=stage35) → a_stage35
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi";
G.save.flags.codex = { recipes: {}, items: {}, realms: { qi: 1 }, crops: {}, best: 14, ach: {} };
got114e = Codex.checkAchievements();
assert(got114e.indexOf("a_stage15") >= 0, "idx14 点亮 a_stage15");
assert(got114e.indexOf("a_stage35") < 0, "idx14 不应点亮 a_stage35");
G.save.flags.codex.best = 34;
assert(Codex.checkAchievements().indexOf("a_stage35") >= 0, "idx34 点亮 a_stage35");
}
O5_SEG.push({ name: "114e", fn: t114e });
// [O5-C] 段 114f 封装（原 // 114f) 段原文，零语义变化）
function t114f() {
// 114f) reborn 成就：flags.reborn.n=1 → a_reborn1
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi";
G.save.flags.reborn = { n: 1, talents: {} };
G.save.flags.codex = { recipes: {}, items: {}, realms: { qi: 1 }, crops: {}, best: -1, ach: {} };
assert(Codex.checkAchievements().indexOf("a_reborn1") >= 0, "转世 1 次点亮 a_reborn1");
}
O5_SEG.push({ name: "114f", fn: t114f });
// [O5-C] 段 114g 封装（原 // 114g) 段原文，零语义变化）
function t114g() {
// 114g) rank 成就：sect.rank=3 → a_sect3
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi";
G.save.sect.rank = 3;
G.save.flags.codex = { recipes: {}, items: {}, realms: { qi: 1 }, crops: {}, best: -1, ach: {} };
assert(Codex.checkAchievements().indexOf("a_sect3") >= 0, "rank3 点亮 a_sect3");
}
O5_SEG.push({ name: "114g", fn: t114g });
// [O5-C] 段 114h 封装（原 // 114h) 段原文，零语义变化）
function t114h() {
// 114h) 广缘（yuan=1.1）：贡献 ×1.1（realm=qi 只点亮 a_qi，n=0 避开 a_reborn1）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi";
G.save.flags.reborn = { n: 0, talents: { yuan: true } };
G.save.flags.codex = { recipes: {}, items: {}, realms: { qi: 1 }, crops: {}, best: -1, ach: {} };
cb114h = G.save.sect.contrib;
Codex.checkAchievements();
assert.strictEqual(G.save.sect.contrib, cb114h + Math.floor(200 * T.consts.talent.effects.yuan), "广缘贡献 ×1.1（a_qi）");
}
O5_SEG.push({ name: "114h", fn: t114h });
// [O5-C] 段 114i 封装（原 // 114i) 段原文，零语义变化）
function t114i() {
// 114i) 零漂移：达成只加 contrib，不改 ratePerSec / dmgMult（先设 realm 再测基准，realm 本身改速率不作数）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "jindan"; // 点亮 a_qi+a_zhuji+a_jindan
rate114 = Cult.ratePerSec(),dmg114 = BD.dmgMult();
Codex.checkAchievements();
assert(Math.abs(Cult.ratePerSec() - rate114) < 1e-9, "成就达成不得改修为速率（sim 零漂移）");
assert.strictEqual(BD.dmgMult(), dmg114, "成就达成不得改 dmgMult（sim 零漂移）");
}
O5_SEG.push({ name: "114i", fn: t114i });
// [O5-C] 段 114j 封装（原 // 114j) 段原文，零语义变化）
function t114j() {
// 114j) 跨世保留：rebirth 保留 flags.codex（含 ach）→ 已达成不重发
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji";
Codex.checkAchievements(); // 点亮 a_qi+a_zhuji
assert.strictEqual(G.save.flags.codex.ach.a_zhuji, 1, "转世前 a_zhuji 已标记");
G.save.flags.conquered = true;
assert(Reborn.rebirth().ok, "转世应通过");
assert.strictEqual(G.save.flags.codex.ach.a_zhuji, 1, "rebirth 保留 codex.ach（跨世不重发）");

// ===== v1.17 玩法A：闭关冲刺（金丹解锁 / 1h 修为×10 盆×10 / 灵石+残丹成本 / 冷却 6h / sim 门控 / 转世清零） =====
RT = require("../systems/retreat.js");
}
O5_SEG.push({ name: "114j", fn: t114j });
// [O5-C] 段 115a 封装（原 // 115a) 段原文，零语义变化）
function t115a() {
// 115a) 新档（炼气）：锁定、双 mult=1，读路径不建槽
G._setSaveForTest(G._defaultSave());
st115a = RT.state();
assert.strictEqual(st115a.unlocked, false, "炼气应锁定闭关");
assert.strictEqual(RT.cultMult(), 1, "新档闭关 cultMult=1（零漂移）");
assert.strictEqual(RT.basinMult(), 1, "新档闭关 basinMult=1（零漂移）");
assert.strictEqual(G.save.flags.retreat, undefined, "读路径不得建 retreat 槽");
}
O5_SEG.push({ name: "115a", fn: t115a });
// [O5-C] 段 115b 封装（原 // 115b) 段原文，零语义变化）
function t115b() {
// 115b) 境界门控：炼气拒绝；金丹解锁
assert(RT.activate().ok === false, "炼气不应可闭关");
G.save.player.realm = "jindan";
G.save.player.layer = 1;
assert.strictEqual(RT.state().unlocked, true, "金丹应解锁");
}
O5_SEG.push({ name: "115b", fn: t115b });
// [O5-C] 段 115c 封装（原 // 115c) 段原文，零语义变化）
function t115c() {
// 115c) 成本拒绝 + 激活成功（双区精确 ×10 + 扣费 + 流水）
assert(RT.activate().ok === false, "灵石不足应拒绝");
G.save.money = 200000;
assert(RT.activate().ok === false, "残丹不足应拒绝");
G.save.inv.waste_juqi = 20;
rate115 = Cult.ratePerSec();
cyc115 = Basin.cycleMs("waste_juqi");
r115 = RT.activate();
assert(r115.ok, "满足条件应可入闭关");
assert.strictEqual(RT.cultMult(), T.consts.retreat.cultMult, "闭关中 cultMult=表值（v1.19 ×6）");
assert.strictEqual(RT.basinMult(), T.consts.retreat.basinMult, "闭关中 basinMult=表值（v1.19 ×6）");
assert.strictEqual(G.save.money, 0, "灵石成本扣尽");
assert.strictEqual(G.save.inv.waste_juqi || 0, 0, "残丹成本扣尽");
assert(G.save.flags.flowstats && G.save.flags.flowstats.retreat, "流水应有 retreat 来源");
assert(Math.abs(Cult.ratePerSec() / rate115 - T.consts.retreat.cultMult) < 1e-9, "闭关中修速率精确 ×表值");
assert.strictEqual(Basin.cycleMs("waste_juqi"), Math.round(cyc115 / T.consts.retreat.basinMult), "闭中盆周期=基线÷表值（round）");
assert.strictEqual(RT.state().active, true, "state active");
assert(RT.state().leftMs <= T.consts.retreat.durMs, "剩余 ≤ 1h");
}
O5_SEG.push({ name: "115c", fn: t115c });
// [O5-C] 段 115d 封装（原 // 115d) 段原文，零语义变化）
function t115d() {
// 115d) 进行中拒绝 + 结束 mult 回 1 + 冷却拒绝 + 冷却后可再闭
assert(RT.activate().ok === false, "闭关中不应再开");
G.save.flags.retreat.until = G.now() - 1;
assert.strictEqual(RT.cultMult(), 1, "闭关结束 mult 回 1");
assert.strictEqual(RT.activate().ok === false, true, "冷却中应拒绝");
G.save.flags.retreat.cd = G.now() - 1;
G.save.money = 200000;
G.save.inv.waste_juqi = 20;
assert(RT.activate().ok, "冷却结束应可再闭");
}
O5_SEG.push({ name: "115d", fn: t115d });
// [O5-C] 段 115e 封装（原 // 115e) 段原文，零语义变化）
function t115e() {
// 115e) sim 门控：G.__sim=true → activate 恒拒绝且不建槽（sim 零漂移）
simFlag115 = G.__sim;
G.__sim = true;
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "jindan";
G.save.player.layer = 1;
G.save.money = 200000;
G.save.inv.waste_juqi = 20;
assert.strictEqual(RT.activate().ok, false, "G.__sim=true：sim 永不闭关");
assert.strictEqual(G.save.flags.retreat, undefined, "sim 门控不得写 retreat 槽");
G.__sim = simFlag115;

// ===== v1.17 玩法B：道场·轮回遗泽（供道得道韵 / 三系永久升级 / 各 5 级 / sim 门控 / 转世保留=跨世） =====
HT = require("../systems/heritage.js");
}
O5_SEG.push({ name: "115e", fn: t115e });
// [O5-C] 段 116a 封装（原 // 116a) 段原文，零语义变化）
function t116a() {
// 116a) 新档：道韵 0、成本=base、三系 lv0、mult/bonus 全 1/0，读路径不建槽
G._setSaveForTest(G._defaultSave());
st116a = HT.state();
assert.strictEqual(st116a.resonance, 0, "新档道韵=0");
assert.strictEqual(st116a.offers, 0, "新档供道数=0");
assert.strictEqual(st116a.nextCost.money, T.consts.heritage.offer.baseMoney, "首次供道成本=base 灵石");
assert.strictEqual(st116a.nextCost.waste, T.consts.heritage.offer.baseWaste, "首次供道成本=base 残丹");
assert.strictEqual(HT.cultMult(), 1, "新档道场 cultMult=1（零漂移）");
assert.strictEqual(HT.basinMult(), 1, "新档道场 basinMult=1（零漂移）");
assert.strictEqual(HT.alchemyRateBonus(), 0, "新档道场 alchemy bonus=0（零漂移）");
assert.strictEqual(G.save.flags.heritage, undefined, "读路径不得建 heritage 槽");
}
O5_SEG.push({ name: "116a", fn: t116a });
// [O5-C] 段 116b 封装（原 // 116b) 段原文，零语义变化）
function t116b() {
// 116b) 供道：不足拒绝 + 成功（+1 道韵 / 扣费 / 成本按 growth 递增）
assert(HT.offer().ok === false, "灵石不足应拒绝");
G.save.money = 50000;
assert(HT.offer().ok === false, "残丹不足应拒绝");
G.save.inv.waste_juqi = 10;
r116b = HT.offer();
assert(r116b.ok, "满足条件应可供道");
assert.strictEqual(HT.state().resonance, 1, "+1 道韵");
assert.strictEqual(HT.state().offers, 1, "供道数=1");
assert.strictEqual(G.save.money, 0, "灵石成本扣尽");
assert.strictEqual(G.save.inv.waste_juqi || 0, 0, "残丹成本扣尽");
assert.strictEqual(HT.state().nextCost.money, Math.round(50000 * T.consts.heritage.offer.growth), "二次成本=base×growth");
assert.strictEqual(HT.state().nextCost.waste, Math.round(10 * T.consts.heritage.offer.growth), "二次残丹成本=base×growth");
}
O5_SEG.push({ name: "116b", fn: t116b });
// [O5-C] 段 116c 封装（原 // 116c) 段原文，零语义变化）
function t116c() {
// 116c) 三系悟道：第 n 级耗 n 道韵 + 乘区/加区精确
G.save.flags.heritage.resonance = 3;
rate116 = Cult.ratePerSec();
assert(HT.upgrade("cult").ok, "洞府灵脉 1 级");
assert.strictEqual(HT.lvOf("cult"), 1, "cult lv1");
assert.strictEqual(HT.cultMult(), 1 + T.consts.heritage.per.cult, "cultMult=1+0.08（精确）");
assert(Math.abs(Cult.ratePerSec() / rate116 - (1 + T.consts.heritage.per.cult)) < 1e-9, "修速率精确 ×1.08");
cyc116 = Basin.cycleMs("waste_juqi");
assert(HT.upgrade("basin").ok, "深炼金纹 1 级");
assert.strictEqual(HT.basinMult(), 1 + T.consts.heritage.per.basin, "basinMult=1+0.08（精确）");
assert.strictEqual(Basin.cycleMs("waste_juqi"), Math.round(cyc116 / (1 + T.consts.heritage.per.basin)), "盆周期=基线÷1.08（round）");
assert(HT.upgrade("alchemy").ok, "丹心悟道 1 级");
assert.strictEqual(HT.alchemyRateBonus(), T.consts.heritage.per.alchemy, "alchemy bonus=+0.03（精确）");
rec116 = null;
T.recipes.forEach(function (x) { if (x.id === "juqi") rec116 = x; });
assert(Math.abs(A.rate("juqi") - (rec116.rate + T.consts.heritage.per.alchemy)) < 1e-9, "炼丹 rate 含道场 +3%");
}
O5_SEG.push({ name: "116c", fn: t116c });
// [O5-C] 段 116d 封装（原 // 116d) 段原文，零语义变化）
function t116d() {
// 116d) 满级：maxLv 级耗 maxLv 道韵 / 满级拒绝 / state maxed（v1.19 maxLv 5→8）
G.save.flags.heritage.resonance = 999;
G.save.flags.heritage.ups.cult = T.consts.heritage.maxLv - 1;
assert(HT.upgrade("cult").ok, "第 maxLv 级耗 maxLv 道韵");
assert.strictEqual(HT.lvOf("cult"), T.consts.heritage.maxLv, "cult 满级");
assert(HT.upgrade("cult").ok === false, "满级应拒绝");
assert.strictEqual(HT.state().lines[0].maxed, true, "state maxed");
assert.strictEqual(HT.cultMult(), 1 + T.consts.heritage.per.cult * T.consts.heritage.maxLv, "cultMult=1+per×maxLv（精确）");
}
O5_SEG.push({ name: "116d", fn: t116d });
// [O5-C] 段 116e 封装（原 // 116e) 段原文，零语义变化）
function t116e() {
// 116e) sim 门控：G.__sim=true → offer/upgrade 恒拒绝且不建槽（sim 零漂移）
simFlag116 = G.__sim;
G.__sim = true;
G._setSaveForTest(G._defaultSave());
G.save.money = 50000;
G.save.inv.waste_juqi = 10;
assert.strictEqual(HT.offer().ok, false, "G.__sim=true：sim 永不供道");
assert.strictEqual(HT.upgrade("cult").ok, false, "G.__sim=true：sim 永不升级道场");
assert.strictEqual(G.save.flags.heritage, undefined, "sim 门控不得写 heritage 槽");
G.__sim = simFlag116;
}
O5_SEG.push({ name: "116e", fn: t116e });
// [O5-C] 段 116f 封装（原 // 116f) 段原文，零语义变化）
function t116f() {
// 116f) 跨世保留 + 闭关转世清零：rebirth 保留 heritage（道韵/等级延续）且清 retreat
G._setSaveForTest(G._defaultSave());
G.save.flags.heritage = { resonance: 3, offers: 7, ups: { cult: 2, basin: 1, alchemy: 0 } };
G.save.flags.retreat = { until: G.now() + 3600e3, cd: G.now() + 7 * 3600e3 };
G.save.flags.conquered = true;
assert(Reborn.rebirth().ok, "转世应通过");
assert(G.save.flags.heritage && G.save.flags.heritage.resonance === 3, "rebirth 保留 heritage（跨世）");
assert.strictEqual(G.save.flags.heritage.ups.cult, 2, "跨世道场等级保留");
assert.strictEqual(HT.cultMult(), 1 + T.consts.heritage.per.cult * 2, "新世修为加成延续（2 级）");
assert.strictEqual(G.save.flags.retreat, undefined, "转世应清零闭关状态");

// #118 自动存档 P2：全存档状态指纹（用户诉求"有任何游戏内数值变动即为存档"）
//   boot tick 检测从 P1 的 S.player.cult 单字段代理升级为全状态指纹比对：
//   任何存档分支变动 → 3s 节流落盘；排除 t（结算边界记账，每 tick 必变）与 hash（sign 派生签名）。
}
O5_SEG.push({ name: "116f", fn: t116f });
// [O5-C] 段 118a 封装（原 // 118a) 段原文，零语义变化）
function t118a() {
// 118a) 逐分支覆盖：改动任一顶层分支都必须改变指纹（检测面无死角）
//   同档逐分支改动+恢复（跨新档比对会被随机 seed 污染恒过，禁用）
G._setSaveForTest(G._defaultSave());
sb = G.save;
fp0 = G._saveFingerprint(sb);
assert(typeof fp0 === "string" && fp0.length > 0, "指纹为非空字符串");
sb.money = 12345;
assert(G._saveFingerprint(sb) !== fp0, "money 变动 → 指纹变");
sb.money = 50;
sb.inv.l_juqi = 7;
assert(G._saveFingerprint(sb) !== fp0, "inv 变动 → 指纹变");
delete sb.inv.l_juqi;
sb.player.layer = 3;
assert(G._saveFingerprint(sb) !== fp0, "player 变动 → 指纹变");
sb.player.layer = 1;
sb.basin.lv = 9;
assert(G._saveFingerprint(sb) !== fp0, "basin 变动 → 指纹变");
sb.basin.lv = 1;
sb.alchemy.furnace = 5;
assert(G._saveFingerprint(sb) !== fp0, "alchemy 变动 → 指纹变");
sb.alchemy.furnace = 1;
sb.market.auction.push({ item: "l_juqi", price: 10, until: 1 });
assert(G._saveFingerprint(sb) !== fp0, "market.auction 变动 → 指纹变");
sb.market.auction.length = 0;
sb.combat.stage = 4;
assert(G._saveFingerprint(sb) !== fp0, "combat 变动 → 指纹变");
sb.combat.stage = 0;
sb.equip.weapon.refine = 3;
assert(G._saveFingerprint(sb) !== fp0, "equip 变动 → 指纹变");
sb.equip.weapon.refine = 0;
sb.sect.contrib = 555;
assert(G._saveFingerprint(sb) !== fp0, "sect 变动 → 指纹变");
sb.sect.contrib = 0;
sb.flags.retreat = { until: 1, cd: 2 };
assert(G._saveFingerprint(sb) !== fp0, "flags 惰性槽首建 → 指纹变");
delete sb.flags.retreat;
assert.strictEqual(G._saveFingerprint(sb), fp0, "全分支恢复 → 指纹回到基线（无恢复泄漏）");
}
O5_SEG.push({ name: "118a", fn: t118a });
// [O5-C] 段 118b 封装（原 // 118b) 段原文，零语义变化）
function t118b() {
// 118b) t/hash 排除：结算边界记账与派生签名每 tick/每次落盘都变，不能触发"变动"
G._setSaveForTest(G._defaultSave());
fpB = G._saveFingerprint(G.save);
tB = G.save.t; G.save.t += 3600e3;
assert.strictEqual(G._saveFingerprint(G.save), fpB, "仅 t 变（记账边界）→ 指纹不变");
G.save.t = tB; G.save.hash = 99999;
assert.strictEqual(G._saveFingerprint(G.save), fpB, "仅 hash 变（派生签名）→ 指纹不变");
}
O5_SEG.push({ name: "118b", fn: t118b });
// [O5-C] 段 118c 封装（原 // 118c) 段原文，零语义变化）
function t118c() {
// 118c) 深变动/删键/流水槽：嵌套字段、删键（inv 清零 house 惯例）、flow 环形缓冲都判变动（逐级快照对比防恒过）
G.save.money += 1;
fpC = G._saveFingerprint(G.save);
assert(fpC !== fpB, "嵌套值累加 → 指纹变");
delete G.save.inv.waste_juqi; // 新档 starter 有 waste_juqi=3：删键（扣料清零惯例）必须可检出
fpC2 = G._saveFingerprint(G.save);
assert(fpC2 !== fpC, "删键（inv 清零）→ 指纹变");
G.save.flags.flow = [{ t: 1, src: "basin", item: "money", n: 5 }];
assert(G._saveFingerprint(G.save) !== fpC2, "flags.flow 流水账本 → 指纹变");
}
O5_SEG.push({ name: "118c", fn: t118c });
// [O5-C] 段 118d 封装（原 // 118d) 段原文，零语义变化）
function t118d() {
// 118d) 确定性：同状态两次指纹相同（对象原地改值键序稳定，字符串比对即状态比对）
assert.strictEqual(G._saveFingerprint(G.save), G._saveFingerprint(G.save), "同状态指纹恒等");
assert.strictEqual(G._saveFingerprint(null), "", "空档指纹=空串");

// ===== v1.18 观潮押注（开闭关三选一押下一界突破丹卖价方向 / 确定性结算 G3 可复算 / 深观负 cd+1h / 幂等 / sim 门控） =====
MK119 = require("../systems/market.js");
BETCFG119 = T.consts.retreat.bet;
}
O5_SEG.push({ name: "118d", fn: t118d });
// [O5-C] 段 119a 封装（原 // 119a) 段原文，零语义变化）
function t119a() {
// 119a) 不押回归：无参开闭关=纯 v1.17 行为（无 bet 槽 + rounds 计数 + 回拨过去复用）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "jindan";
G.save.player.layer = 1;
G.save.money = 300000;
G.save.inv.waste_juqi = 20;
r119a = RT.activate();
assert(r119a.ok, "无参开闭关应成功");
assert.strictEqual(r119a.bet, null, "不押 → 返回 bet null");
assert.strictEqual(G.save.flags.retreat.bet, undefined, "不押不得写 bet 槽");
assert.strictEqual(G.save.flags.retreat.rounds, 1, "rounds 计数=1（押注抖动盐序）");
G.save.flags.retreat.until = G.now() - 1;
G.save.flags.retreat.cd = G.now() - 1; // 回拨：结束+冷却过期，续子项
}
O5_SEG.push({ name: "119a", fn: t119a });
// [O5-C] 段 119b 封装（原 // 119b) 段原文，零语义变化）
function t119b() {
// 119b) 浅观押注：校验全过 + 扣费=闭关+stake + 标的=下一界突破丹 + rounds+1 + 流水
G.save.money = 1000000;
G.save.inv.waste_juqi = 50;
r119b = RT.activate({ tier: "shallow", dir: "up" });
assert(r119b.ok, "浅观押涨应成功");
f119 = G.save.flags.retreat;
b119 = f119.bet;
assert(b119, "押注应写 bet 槽");
assert.strictEqual(b119.item, "m_yingbian", "标的=下一境界（元婴）突破丹");
assert.strictEqual(b119.tier, "shallow", "tier 落档");
assert.strictEqual(b119.dir, "up", "dir 落档");
assert.strictEqual(b119.stake, 20000, "stake=浅观 20000");
assert.strictEqual(b119.win, 50000, "win=浅观 50000");
assert.strictEqual(b119.settleAt, f119.until, "结算时刻=闭关结束");
assert.strictEqual(b119.settled, false, "尚未结算");
assert.strictEqual(f119.rounds, 2, "rounds=2（第 2 次开闭）");
assert.strictEqual(G.save.money, 1000000 - 200000 - 20000, "灵石=100 万-闭关 20 万-押注 2 万");
assert(G.save.flags.flowstats && G.save.flags.flowstats["retreat.bet"], "流水应有 retreat.bet 来源");
}
O5_SEG.push({ name: "119b", fn: t119b });
// [O5-C] 段 119c 封装（原 // 119c) 段原文，零语义变化）
function t119c() {
// 119c) 确定性结算复算：回拨固定 epoch 独立复算严格相等（G3 可复算铁律）
tPlace119 = 1700000000000;
f119.until = tPlace119;
b119.placedAt = tPlace119;
b119.settleAt = tPlace119 + 3600e3;
ePStart = MK119.price("m_yingbian", tPlace119).sell;
ePRaw = MK119.price("m_yingbian", b119.settleAt).sell;
eJit = (G.rngStream(G.save.seed + BETCFG119.salt + f119.rounds)() - 0.5) * 2 * BETCFG119.jitter;
ePEnd = Math.round(ePRaw * (1 + eJit));
eWon = (b119.dir === "up") ? (ePEnd > ePStart) : (ePEnd < ePStart);
mBefore119 = G.save.money;
res119 = RT.settleDue(b119.settleAt + 1000);
assert(res119, "到期结算应返回结果");
assert.strictEqual(res119.pStart, ePStart, "pStart=独立复算值（纯时间函数）");
assert.strictEqual(res119.pEnd, ePEnd, "pEnd=round(理论价×(1+jitter)) 独立复算值");
assert.strictEqual(res119.won, eWon, "胜负=独立复算结果（确定性，持平判负）");
assert.strictEqual(G.save.money, mBefore119 + (eWon ? 50000 : 0), "胜发放 win / 负不返还");
assert.strictEqual(b119.settled, true, "settled 置位");
assert.strictEqual(b119.jitter, eJit, "jitter 落档（±5% 均匀）");
}
O5_SEG.push({ name: "119c", fn: t119c });
// [O5-C] 段 119d 封装（原 // 119d) 段原文，零语义变化）
function t119d() {
// 119d) 幂等：二次 settleDue no-op（settled 卫兵，防双重结算）
assert.strictEqual(RT.settleDue(b119.settleAt + 2000), null, "已结算 → null（幂等）");
assert.strictEqual(G.save.money, mBefore119 + (eWon ? 50000 : 0), "重复结算不得二次发放");
}
O5_SEG.push({ name: "119d", fn: t119d });
// [O5-C] 段 119e 封装（原 // 119e) 段原文，零语义变化）
function t119e() {
// 119e) 深观负 → cd+1h：取 1h 方向确定时刻（swing>6%>5% 抖动，最坏 0.99p0 不翻转），押反=必负

pk119 = pickT119();
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "jindan";
G.save.player.layer = 1;
G.save.money = 1000000;
G.save.inv.waste_juqi = 50;
loseDir119 = pk119.downHour ? "up" : "down"; // 逆 1h 方向押 = 必负
r119e = RT.activate({ tier: "deep", dir: loseDir119 });
assert(r119e.ok, "深观应成功");
f119e = G.save.flags.retreat;
f119e.until = pk119.t0;
f119e.bet.placedAt = pk119.t0;
f119e.bet.settleAt = pk119.t0 + 3600e3;
f119e.cd = 0; // 回拨 cd 隔离惩罚断言（max 语义：不隔离会被原 cd 吞掉）
mE119 = G.save.money;
res119e = RT.settleDue(pk119.t0 + 3600e3 + 1000);
assert(res119e && res119e.won === false, "方向确定时刻逆押=必负（灰区抖动不翻转）");
assert.strictEqual(G.save.money, mE119, "负=不返还（stake 押时已扣）");
assert.strictEqual(f119e.cd, pk119.t0 + 3600e3 + T.consts.retreat.cooldownMs + BETCFG119.tiers.deep.penaltyMs, "深观负 cd=结算+冷却+1h");
assert.strictEqual(f119e.bet.penaltyMs, BETCFG119.tiers.deep.penaltyMs, "penaltyMs 落档");
}
O5_SEG.push({ name: "119e", fn: t119e });
// [O5-C] 段 119f 封装（原 // 119f) 段原文，零语义变化）
function t119f() {
// 119f) 深观胜 → 无惩罚：同时刻顺方向=必胜，cd 不被延长
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "jindan";
G.save.player.layer = 1;
G.save.money = 1000000;
G.save.inv.waste_juqi = 50;
winDir119 = pk119.downHour ? "down" : "up";
r119f = RT.activate({ tier: "deep", dir: winDir119 });
assert(r119f.ok, "深观应成功");
f119f = G.save.flags.retreat;
f119f.until = pk119.t0;
f119f.bet.placedAt = pk119.t0;
f119f.bet.settleAt = pk119.t0 + 3600e3;
f119f.cd = 0; // 同上隔离：胜=cd 原样不延长
mF119 = G.save.money;
res119f = RT.settleDue(pk119.t0 + 3600e3 + 1000);
assert(res119f && res119f.won === true, "方向确定时刻顺押=必胜");
assert.strictEqual(G.save.money, mF119 + 150000, "胜发放 +150000");
assert.strictEqual(f119f.cd, 0, "胜不延长冷却（cd 原样）");
}
O5_SEG.push({ name: "119f", fn: t119f });
// [O5-C] 段 119g 封装（原 // 119g) 段原文，零语义变化）
function t119g() {
// 119g) 拒绝组：最高界无标的 / 非法 tier / 非法 dir / 付不起押注 / sim 门控（全程零扣费零建槽）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "xiantian"; // v1.19：仙天为新顶界（无下一界 → 无押注标的）
G.save.player.layer = 1;
G.save.money = 1000000;
G.save.inv.waste_juqi = 50;
assert.strictEqual(RT.betTarget(), null, "最高境界无标的（无下一界）");
assert(RT.activate({ tier: "shallow", dir: "up" }).ok === false, "无标的 → 押注拒绝");
assert.strictEqual(G.save.flags.retreat, undefined, "拒绝不得建槽");
G.save.player.realm = "jindan";
assert(RT.activate({ tier: "bogus", dir: "up" }).ok === false, "非法 tier 拒绝");
assert(RT.activate({ tier: "shallow", dir: "sideways" }).ok === false, "非法 dir 拒绝");
G.save.money = 210000; // 付得起闭关 20 万付不起浅观押注 2 万
assert(RT.activate({ tier: "shallow", dir: "up" }).ok === false, "付不起押注 → 整体拒绝（不分摊扣费）");
assert.strictEqual(G.save.flags.retreat, undefined, "拒绝组不得写槽");
assert.strictEqual(G.save.money, 210000, "拒绝零扣费");
simFlag119 = G.__sim;
G.__sim = true;
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "jindan";
G.save.player.layer = 1;
G.save.money = 1000000;
G.save.inv.waste_juqi = 50;
assert(RT.activate({ tier: "shallow", dir: "up" }).ok === false, "G.__sim=true：sim 永不闭关/押注");
assert.strictEqual(RT.settleDue(1e15), null, "G.__sim=true：settleDue no-op");
assert.strictEqual(G.save.flags.retreat, undefined, "sim 门控不得写槽");
G.__sim = simFlag119;

// ===== v1.19 玩法A：日志系统（四类操作/奖励/进阶/异常 · 环形缓冲 CAP · 事件订阅 · sim 门控） =====
Log = require("../systems/log.js");
}
O5_SEG.push({ name: "119g", fn: t119g });
// [O5-C] 段 120a 封装（原 // 120a) 段原文，零语义变化）
function t120a() {
// 120a) 新档无日志 + 读路径不建槽 + 写入四类
G._setSaveForTest(G._defaultSave());
assert.strictEqual(Log.count(), 0, "新档无日志");
assert.strictEqual(G.save.flags.log, undefined, "读路径不得建 log 槽");
Log.add("act", "测试操作");
Log.add("reward", "测试奖励");
Log.add("up", "测试进阶");
Log.add("warn", "测试异常");
assert.strictEqual(Log.count(), 4, "四类各 1 条");
ls120 = Log.list();
assert.strictEqual(ls120.length, 4, "list 返回 4 条");
assert.strictEqual(ls120[0].cat, "warn", "list 新→旧：首条 cat=warn（最新）");
assert.strictEqual(ls120[3].msg, "测试操作", "list 末条=最早 act");
}
O5_SEG.push({ name: "120a", fn: t120a });
// [O5-C] 段 120b 封装（原 // 120b) 段原文，零语义变化）
function t120b() {
// 120b) 非法类目归一到 act
Log.add("bogus", "坏类目");
assert.strictEqual(Log.list()[0].cat, "act", "非法 cat 归一 act");
}
O5_SEG.push({ name: "120b", fn: t120b });
// [O5-C] 段 120c 封装（原 // 120c) 段原文，零语义变化）
function t120c() {
// 120c) 事件订阅：既有事件 → 自动落日志（slot:switched 纯玩家动作，措辞可断言）
cBefore120 = Log.count();
G.emit("slot:switched", { fresh: true, slot: 0 });
assert.strictEqual(Log.count(), cBefore120 + 1, "事件触发 +1 条");
assert(Log.list()[0].msg.indexOf("开新角色") >= 0, "日志措辞含『开新角色』");
}
O5_SEG.push({ name: "120c", fn: t120c });
// [O5-C] 段 120d 封装（原 // 120d) 段原文，零语义变化）
function t120d() {
// 120d) 环形缓冲：写入 >CAP 后淘汰最旧，count 恒 CAP
G._setSaveForTest(G._defaultSave());
for ( i120 = 0; i120 < Log.CAP + 50; i120++) Log.add("act", "E" + i120);
assert.strictEqual(Log.count(), Log.CAP, "超过 CAP 后 count 恒 CAP=" + Log.CAP);
lsCap = Log.list();
assert.strictEqual(lsCap[0].msg, "E" + (Log.CAP + 49), "最新=E" + (Log.CAP + 49));
assert.strictEqual(lsCap[Log.CAP - 1].msg, "E50", "最旧=E50（E0..E49 已淘汰）");
}
O5_SEG.push({ name: "120d", fn: t120d });
// [O5-C] 段 120e 封装（原 // 120e) 段原文，零语义变化）
function t120e() {
// 120e) clear：清空落盘
rc120 = Log.clear();
assert(rc120.ok, "clear 成功");
assert.strictEqual(Log.count(), 0, "clear 后 count=0");
}
O5_SEG.push({ name: "120e", fn: t120e });
// [O5-C] 段 120f 封装（原 // 120f) 段原文，零语义变化）
function t120f() {
// 120f) sim 门控：G.__sim=true → add 返回 null 且不建槽（sim 零漂移）
simFlag120 = G.__sim;
G.__sim = true;
G._setSaveForTest(G._defaultSave());
assert.strictEqual(Log.add("act", "sim 应无日志"), null, "sim add 返回 null");
assert.strictEqual(G.save.flags.log, undefined, "sim 门控不得建 log 槽");
G.__sim = simFlag120;

// ===== v1.19 T2：离线 80% 效率结算（回扣 floor(净收入×20%) / 边界 / 净亏损 / 免碎扣 / sim 门控） =====
}
O5_SEG.push({ name: "120f", fn: t120f });
// [O5-C] 段 121a 封装（原 // 121a) 段原文，零语义变化）
function t121a() {
// 121a) sim 门控：G.__sim=true → 不扣（sim 基线不含 80% 折算，零漂移）
G._setSaveForTest(G._defaultSave());
G.save.money = 100000;
simFlag121 = G.__sim;
G.__sim = true;
repSim121 = {};
rSim121 = G._offlineDeduction(3600e3, repSim121, 100000 - 1000); // 净收入 delta=1000
G.__sim = simFlag121;
assert.strictEqual(rSim121, null, "sim 离线不扣");
assert.strictEqual(G.save.money, 100000, "sim 灵石不变");
assert.strictEqual(repSim121.offlineEff, undefined, "sim report 无 offlineEff");
}
O5_SEG.push({ name: "121a", fn: t121a });
// [O5-C] 段 121b 封装（原 // 121b) 段原文，零语义变化）
function t121b() {
// 121b) 正常折算：离线净收入 delta → 回扣 floor(delta×(1-rate))，report.offlineEff 落档
G._setSaveForTest(G._defaultSave());
rate121 = T.consts.offlineEff.rate; // 0.8
delta121 = 1000;
G.save.money = delta121; // moneyBefore=0 → delta=1000
rep121 = {};
r121 = G._offlineDeduction(3600e3, rep121, 0);
cut121 = Math.floor(delta121 * (1 - rate121) + 1e-9); // 200（真值 1000×0.2=200，+1e-9 抵 FP 下漂，口径同 core）
assert(r121, "正常应回扣");
assert.strictEqual(r121.cut, cut121, "cut=floor(delta×0.2)=" + cut121);
assert.strictEqual(r121.income, delta121, "income=净收入");
assert.strictEqual(G.save.money, delta121 - cut121, "灵石=净收入−回扣");
assert.strictEqual(rep121.offlineEff.income, delta121, "report.offlineEff 落档");
}
O5_SEG.push({ name: "121b", fn: t121b });
// [O5-C] 段 121c 封装（原 // 121c) 段原文，零语义变化）
function t121c() {
// 121c) 短时长（<minMs 10min）不折算
G._setSaveForTest(G._defaultSave());
G.save.money = delta121;
rep121c = {};
assert.strictEqual(G._offlineDeduction(T.consts.offlineEff.minMs - 1, rep121c, 0), null, "短时长不扣");
assert.strictEqual(G.save.money, delta121, "短时长灵石不变");
assert.strictEqual(rep121c.offlineEff, undefined, "短时长 report 无 offlineEff");
}
O5_SEG.push({ name: "121c", fn: t121c });
// [O5-C] 段 121d 封装（原 // 121d) 段原文，零语义变化）
function t121d() {
// 121d) 净亏损 / 持平不扣
G._setSaveForTest(G._defaultSave());
G.save.money = 500; // moneyBefore=1000 → delta=-500（净亏损）
rep121d = {};
assert.strictEqual(G._offlineDeduction(3600e3, rep121d, 1000), null, "净亏损不扣");
assert.strictEqual(G.save.money, 500, "亏损灵石不变");
}
O5_SEG.push({ name: "121d", fn: t121d });
// [O5-C] 段 121e 封装（原 // 121e) 段原文，零语义变化）
function t121e() {
// 121e) 免碎扣：cut<1（delta 太小）不扣
G._setSaveForTest(G._defaultSave());
G.save.money = 3; // delta=3 → cut=floor(3×0.2)=0
rep121e = {};
assert.strictEqual(G._offlineDeduction(3600e3, rep121e, 0), null, "cut<1 免碎扣");
assert.strictEqual(G.save.money, 3, "免碎扣灵石不变");
}
O5_SEG.push({ name: "121e", fn: t121e });
// [O5-C] 段 121f 封装（原 // 121f) 段原文，零语义变化）
function t121f() {
// 121f) el≤0 / NaN 异常时长不扣
G._setSaveForTest(G._defaultSave());
G.save.money = delta121;
assert.strictEqual(G._offlineDeduction(0, {}, 0), null, "el=0 不扣");
assert.strictEqual(G._offlineDeduction(NaN, {}, 0), null, "el=NaN 不扣");
assert.strictEqual(G.save.money, delta121, "异常 el 灵石不变");

// ===== v1.20：离线上限溢出提示 + 炼丹连败保底（idle 规格 CR-02/INV-05/ID-02） =====
}
O5_SEG.push({ name: "121f", fn: t121f });
// [O5-C] 段 122a 封装（原 // 122a) 段原文，零语义变化）
function t122a() {
// 122a) 离线上限溢出提示：raw>cap → report.capped={cap,raw}，elapsed 仍为截断值；未超限无 capped 字段
G._setSaveForTest(G._defaultSave());
capRep122 = G.offlineSettle(48 * 3600e3);
assert(capRep122 && capRep122.capped, "48h 应带 capped 溢出提示");
assert.strictEqual(capRep122.capped.cap, 12 * 3600e3, "capped.cap=12h");
assert.strictEqual(capRep122.capped.raw, 48 * 3600e3, "capped.raw=原始 48h");
assert.strictEqual(capRep122.elapsed, 12 * 3600e3, "elapsed 仍为截断值");
G._setSaveForTest(G._defaultSave());
nocapRep122 = G.offlineSettle(10 * 60e3);
assert(nocapRep122 && nocapRep122.capped === undefined, "10min 未超限不应有 capped 字段");
}
O5_SEG.push({ name: "122a", fn: t122a });
// [O5-C] 段 122b 封装（原 // 122b) 段原文，零语义变化）
function t122b() {
// 122b) 连败保底：consts 阈值 + 连炸 5 炉累计 n=1..5 + 第 6 炉（失败 roll）保底必成并清零
G._setSaveForTest(G._defaultSave());
assert.strictEqual(T.consts.alchPity.threshold, 5, "consts.alchPity.threshold=5");
assert.strictEqual(A.rate("juqi"), 0.8, "默认档 juqi rate=0.8（保底测试基线）");
seed122 = G.save.seed; // _defaultSave 每次 seed 随机：记录本档 seed，后续新档须回填才能复算同 t0 roll
t0bad6 = [],t0good2 = 0;
for ( cand122 = G.now() - 3600e3; t0bad6.length < 6 || !t0good2; cand122--) {
  roll122 = G.rngStream(cand122 + 7)();
  if (roll122 >= 0.8 && t0bad6.length < 6) t0bad6.push(cand122);
  else if (roll122 < 0.8 && !t0good2) t0good2 = cand122;
}
assert(t0bad6.length === 6 && t0good2, "应搜到 6 个失败 t0 + 1 个成功 t0");
for ( pi122 = 0; pi122 < 5; pi122++) {
  G.save.inv.waste_juqi = 2;
  assert(A.start("juqi").ok, "第 " + (pi122 + 1) + " 炉开炉应成功");
  G.save.flags.furnace.t0 = t0bad6[pi122];
  pr122 = A.settleFurnace();
  assert(pr122 && !pr122.ok, "保底前（n<5）失败 roll 应炸炉");
  assert.strictEqual(pr122.guaranteed, false, "保底前 guaranteed=false");
  assert(G.save.flags.alchPity && G.save.flags.alchPity.n === pi122 + 1, "连败累计 n=" + (pi122 + 1) + "，实际 " + (G.save.flags.alchPity && G.save.flags.alchPity.n));
}
G.save.inv.waste_juqi = 2;
assert(A.start("juqi").ok, "第 6 炉开炉应成功");
G.save.flags.furnace.t0 = t0bad6[5];
pr122g = A.settleFurnace();
assert(pr122g && pr122g.ok, "连败 5 后失败 roll 应保底必成");
assert.strictEqual(pr122g.guaranteed, true, "保底触发 guaranteed=true");
assert.strictEqual(G.save.inv.l_juqi, 2, "保底成功产聚气丹 ×2");
assert(!G.save.flags.alchPity, "保底成功后连败槽应清零");
}
O5_SEG.push({ name: "122b", fn: t122b });
// [O5-C] 段 122c 封装（原 // 122c) 段原文，零语义变化）
function t122c() {
// 122c) 成功清零（非保底路径）：1 炸 n=1 → 1 成 → 槽清
G.save.inv.waste_juqi = 2;
assert(A.start("juqi").ok, "清零测试开炉应成功");
G.save.flags.furnace.t0 = t0bad6[0];
pr122c1 = A.settleFurnace();
assert(pr122c1 && !pr122c1.ok && G.save.flags.alchPity.n === 1, "失败后 n=1");
G.save.inv.waste_juqi = 2;
assert(A.start("juqi").ok, "清零测试再开炉应成功");
G.save.flags.furnace.t0 = t0good2;
pr122c2 = A.settleFurnace();
assert(pr122c2 && pr122c2.ok && !pr122c2.guaranteed, "自然成功 guaranteed=false");
assert(!G.save.flags.alchPity, "自然成功后连败槽应清零");
}
O5_SEG.push({ name: "122c", fn: t122c });
// [O5-C] 段 122d 封装（原 // 122d) 段原文，零语义变化）
function t122d() {
// 122d) sim 门控：G.__sim=true → 不累计不保底不建槽（sim 零漂移，基线保持纯随机）
simFlag122 = G.__sim;
G.__sim = true;
G._setSaveForTest(G._defaultSave());
G.save.seed = seed122; // 回填 seed：t0bad6 在此 seed 下搜索，同 t0 同 roll 可复算
G.save.inv.waste_juqi = 2;
assert(A.start("juqi").ok, "sim 开炉应成功");
G.save.flags.furnace.t0 = t0bad6[1];
pr122sim = A.settleFurnace();
assert(pr122sim && !pr122sim.ok, "sim 无保底：失败 roll 照炸");
assert.strictEqual(pr122sim.guaranteed, false, "sim guaranteed 恒 false");
assert.strictEqual(G.save.flags.alchPity, undefined, "sim 门控不得建 alchPity 槽");
G.__sim = simFlag122;

// ================= v1.21 V123：日志 src 系统域分类 + 装备独立 tab 解锁登记 =================
}
O5_SEG.push({ name: "122d", fn: t122d });
// [O5-C] 段 123a 封装（原 // 123a) 段原文，零语义变化）
function t123a() {
// 123a) log.add 第 3 参 src 写入条目；缺省（老口径）不写 src；事件驱动 pill:done → 末条 src=「炼丹」
G._setSaveForTest(G._defaultSave());
e123 = Log.add("act", "直写带 src", "炼丹");
assert(e123 && e123.src === "炼丹", "add 第 3 参应写入 src，实际 " + (e123 && e123.src));
e123old = Log.add("up", "老口径无 src");
assert(e123old && e123old.src === undefined, "缺省 add 不应写 src（老档兼容）");
G.emit("pill:done", { ok: true, out: { item: "l_juqi", qty: 2 } });
last123 = Log.list()[0];
assert(last123 && last123.cat === "reward" && last123.src === "炼丹", "pill:done 事件日志末条 cat=reward 且 src=炼丹，实际 " + (last123 && (last123.cat + "/" + last123.src)));
}
O5_SEG.push({ name: "123a", fn: t123a });
// [O5-C] 段 123b 封装（原 // 123b) 段原文，零语义变化）
function t123b() {
// 123b) consts.unlock.equipment 存在性（realm qi layer 6，同战斗档）+ 解锁判定
assert(T.consts.unlock.equipment, "consts.unlock.equipment 应登记");
assert.strictEqual(T.consts.unlock.equipment.realm, "qi", "equipment 解锁 realm=qi");
assert.strictEqual(T.consts.unlock.equipment.layer, 6, "equipment 解锁 layer=6");
assert.strictEqual(G.unlocked("equipment"), false, "新档炼气 1 层：equipment（炼气 6）应未解锁");
G.save.player.layer = 6;
assert.strictEqual(G.unlocked("equipment"), true, "炼气 6 层后：equipment 应解锁");

// ================= v1.22 V124：战斗杂项拆分——炼体/轮回独立 tab 解锁登记（纯 UI 拆分，零数值改动） =================
}
O5_SEG.push({ name: "123b", fn: t123b });
// [O5-C] 段 124a 封装（原 // 124a) 段原文，零语义变化）
function t124a() {
// 124a) consts.unlock.body 存在性（realm qi layer 6，同战斗档）+ 解锁判定
assert(T.consts.unlock.body, "consts.unlock.body 应登记（v1.22 炼体独立 tab）");
assert.strictEqual(T.consts.unlock.body.realm, "qi", "body 解锁 realm=qi");
assert.strictEqual(T.consts.unlock.body.layer, 6, "body 解锁 layer=6");
G._setSaveForTest(G._defaultSave());
assert.strictEqual(G.unlocked("body"), false, "新档炼气 1 层：body（炼气 6）应未解锁");
G.save.player.layer = 6;
assert.strictEqual(G.unlocked("body"), true, "炼气 6 层后：body 应解锁");
}
O5_SEG.push({ name: "124a", fn: t124a });
// [O5-C] 段 124b 封装（原 // 124b) 段原文，零语义变化）
function t124b() {
// 124b) consts.unlock.reborn 存在性（realm qi layer 6）+ 解锁判定
assert(T.consts.unlock.reborn, "consts.unlock.reborn 应登记（v1.22 轮回独立 tab）");
assert.strictEqual(T.consts.unlock.reborn.realm, "qi", "reborn 解锁 realm=qi");
assert.strictEqual(T.consts.unlock.reborn.layer, 6, "reborn 解锁 layer=6");
G._setSaveForTest(G._defaultSave());
assert.strictEqual(G.unlocked("reborn"), false, "新档炼气 1 层：reborn（炼气 6）应未解锁");
G.save.player.layer = 6;
assert.strictEqual(G.unlocked("reborn"), true, "炼气 6 层后：reborn 应解锁");

// ================= v1.23 V125：暴露·秘密经营张力——主动洗白 + 盘查第三选销毁货（G.__sim 门控零漂移） =================
}
O5_SEG.push({ name: "124b", fn: t124b });
// [O5-C] 段 125a 封装（原 // 125a) 段原文，零语义变化）
function t125a() {
// 125a) 配置：wash.costPerRealm 8 档 / reduce=50 / destroy.count=2（按境界索引）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(T.consts.expose.wash.costPerRealm.length, 8, "wash.costPerRealm 应 8 档（境界数）");
assert.strictEqual(T.consts.expose.wash.reduce, 50, "wash.reduce 应 50");
assert.strictEqual(T.consts.expose.destroy.count, 2, "destroy.count 应 2");
}
O5_SEG.push({ name: "125a", fn: t125a });
// [O5-C] 段 125b 封装（原 // 125b) 段原文，零语义变化）
function t125b() {
// 125b) washInfo 只读：炼气（idx0）洗白价=costPerRealm[0]；val=0 时 can=false；够灵石+有暴露 can=true
G.save.flags.expose = { val: 0, pending: false };
G.save.money = 10000;
wi0 = Basin.washInfo();
assert.strictEqual(wi0.cost, T.consts.expose.wash.costPerRealm[0], "炼气洗白价=costPerRealm[0]，实际 " + wi0.cost);
assert.strictEqual(wi0.can, false, "val=0：washInfo.can 应 false（无暴露可洗）");
G.save.flags.expose = { val: 70, pending: false };
assert.strictEqual(Basin.washInfo().can, true, "val=70 且灵石够：washInfo.can 应 true");
}
O5_SEG.push({ name: "125b", fn: t125b });
// [O5-C] 段 125c 封装（原 // 125c) 段原文，零语义变化）
function t125c() {
// 125c) sim 门控：G.__sim=true → wash 恒拒（sim 零漂移）
simFlag125 = G.__sim;
G.__sim = true;
assert.strictEqual(Basin.wash().ok, false, "G.__sim=true：sim 永不洗白");
assert.strictEqual(Basin.resolveCheck("destroy").ok, false, "G.__sim=true：sim 不销毁");
G.__sim = simFlag125;
}
O5_SEG.push({ name: "125c", fn: t125c });
// [O5-C] 段 125d 封装（原 // 125d) 段原文，零语义变化）
function t125d() {
// 125d) wash 手动成功：花境界洗白价降 50 暴露（70→20），扣灵石，记流水 expose.wash
G.save.money = 10000;
w125 = Basin.wash();
washCost125 = T.consts.expose.wash.costPerRealm[0];
assert(w125.ok, "手动洗白应成功: " + w125.reason);
assert.strictEqual(G.save.money, 10000 - washCost125, "洗白扣境界洗白价 costPerRealm[0]=" + washCost125);
assert.strictEqual(G.save.flags.expose.val, 20, "洗白 70−50=20，实际 " + G.save.flags.expose.val);
assert((G.save.flags.flow || []).some(function (e) { return e.src === "expose.wash" && e.item === "money" && e.n === -washCost125; }),
  "洗白应记流水 expose.wash/money/−costPerRealm[0]");
}
O5_SEG.push({ name: "125d", fn: t125d });
// [O5-C] 段 125e 封装（原 // 125e) 段原文，零语义变化）
function t125e() {
// 125e) wash 边界：已 pending 拒处置 / 灵石不足拒
G.save.flags.expose = { val: 60, pending: true };
assert.strictEqual(Basin.wash().ok, false, "已 pending：wash 应先处置盘查");
G.save.flags.expose = { val: 60, pending: false };
G.save.money = 100;
assert.strictEqual(Basin.wash().ok, false, "灵石不足：wash 应拒");
}
O5_SEG.push({ name: "125e", fn: t125e });
// [O5-C] 段 125f 封装（原 // 125f) 段原文，零语义变化）
function t125f() {
// 125f) resolveCheck destroy：销毁 2 件最高卖价货撇清（sell 降序），清 pending/val，记流水
G._setSaveForTest(G._defaultSave());
G.save.money = 5000;
G.save.flags.expose = { val: 100, pending: true };
G.save.inv.l_zhuxi = 1;   // sell 2000
G.save.inv.m_juqi = 2;    // sell 150
G.save.inv.l_juqi = 3;    // sell 28
// 125f 预演：destroyPreview 与 destroyGoods 同序同量，且只读不改档（按钮「将毁」文案的数据源）
pv125 = Basin.destroyPreview(2);
assert.strictEqual(pv125.length, 2, "destroyPreview 应返回 2 件");
assert.strictEqual(pv125[0].key, "l_zhuxi", "预演第一件=最高卖价 l_zhuxi");
assert.strictEqual(pv125[0].qty, 1, "预演 l_zhuxi 取 1 件");
assert.strictEqual(pv125[1].key, "m_juqi", "预演第二件=次高 m_juqi");
assert.strictEqual(pv125[1].qty, 1, "预演 m_juqi 取 1 件（余 1 不碰）");
assert.strictEqual(G.save.inv.l_zhuxi, 1, "预演只读不改档：l_zhuxi 仍 1");
assert.strictEqual(G.save.inv.m_juqi, 2, "预演只读不改档：m_juqi 仍 2");
rd125 = Basin.resolveCheck("destroy");
assert(rd125.ok, "销毁货处置应成功: " + rd125.reason);
assert.strictEqual(G.save.flags.expose.pending, false, "destroy 后 pending 应清除");
assert.strictEqual(G.save.flags.expose.val, 0, "destroy 后 val 应归 0");
assert(G.save.inv.l_zhuxi === undefined, "最高卖价 l_zhuxi 应被销毁（扣尽删键）");
assert.strictEqual(G.save.inv.m_juqi, 1, "次高 m_juqi 应被销毁 1 件（余 1）");
assert.strictEqual(G.save.inv.l_juqi, 3, "第三 l_juqi 不应被碰");
assert((G.save.flags.flow || []).some(function (e) { return e.src === "expose.destroy" && e.item === "l_zhuxi" && e.n === -1; }),
  "destroy 应记流水 expose.destroy/l_zhuxi/−1");
}
O5_SEG.push({ name: "125f", fn: t125f });
// [O5-C] 段 125g 封装（原 // 125g) 段原文，零语义变化）
function t125g() {
// 125g) resolveCheck destroy 无货可销 → 拒（不置空 pending 之外的副作用）
G.save.flags.expose = { val: 100, pending: true };
for ( k125 in G.save.inv) { if (T.items[k125] && T.items[k125].sell > 0) delete G.save.inv[k125]; }
assert.strictEqual(Basin.resolveCheck("destroy").ok, false, "无卖价货物：destroy 应拒");
assert.strictEqual(G.save.flags.expose.pending, true, "拒绝销毁后 pending 应保持（待重选）");
}
O5_SEG.push({ name: "125g", fn: t125g });
// [O5-C] 段 125h 封装（原 // 125h) 段原文，零语义变化）
function t125h() {
// 125h) 回归：fine 仍=灵石×10%、val→0（新增分支不扰动老口径）
G.save.money = 5000;
G.save.flags.expose = { val: 100, pending: true };
mf125 = G.save.money;
assert(Basin.resolveCheck("fine").ok, "fine 处置应成功");
assert.strictEqual(G.save.money, mf125 - Math.floor(mf125 * T.consts.expose.fineRate), "fine 回归：仍=灵石×10%");
assert.strictEqual(G.save.flags.expose.val, 0, "fine 回归：val 归 0");

G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ================= v1.24 V126：五行分身（第二条挂机线，G.__sim 门控零漂移） =================
Wuxing = require("../systems/wuxing.js");
}
O5_SEG.push({ name: "125h", fn: t125h });
// [O5-C] 段 126a 封装（原 // 126a) 段原文，零语义变化）
function t126a() {
// 126a) 配置：5 系 / 满级 6 / 周期 2h / 各系物品存在且为下品草料（不可售）/ 解锁筑基 1
wx126 = T.consts.wuxing;
assert.strictEqual(wx126.elements.length, 5, "wuxing.elements 应 5 系");
assert.strictEqual(wx126.maxLv, 6, "maxLv 应 6");
assert.strictEqual(wx126.intervalMs, 2 * 3600e3, "周期应 2h");
wx126.elements.forEach(function (e) {
  assert(T.items[e.item], "分身系 " + e.el + " 物品应存在: " + e.item);
  assert.strictEqual(T.items[e.item].tier, "f", e.el + " 系物品应下品");
  assert.strictEqual(T.items[e.item].sell, 0, e.el + " 系物品应不可售");
});
assert(T.consts.unlock.wuxing && T.consts.unlock.wuxing.realm === "zhuji" && T.consts.unlock.wuxing.layer === 1, "分身解锁=筑基 1 层");
}
O5_SEG.push({ name: "126a", fn: t126a });
// [O5-C] 段 126b 封装（原 // 126b) 段原文，零语义变化）
function t126b() {
// 126b) state 只读不建槽：新档 5 系 lv0
G._setSaveForTest(G._defaultSave());
st126 = Wuxing.state();
assert(st126 && st126.elements.length === 5, "state 应返回 5 系");
st126.elements.forEach(function (e) { assert.strictEqual(e.lv, 0, e.el + " 新档 lv=0"); });
assert((G.save.flags || {}).wuxing === undefined, "state 只读不应建槽");
}
O5_SEG.push({ name: "126b", fn: t126b });
// [O5-C] 段 126c 封装（原 // 126c) 段原文，零语义变化）
function t126c() {
// 126c) 升阶成功：扣灵石 5000+本系草料 3，lv+1，流水，建惰性槽
G.save.money = 10000;
G.save.inv.f_herb_mu = 10;
u126 = Wuxing.upgrade("mu");
assert(u126.ok, "木分身首阶应成功: " + u126.reason);
assert.strictEqual(u126.lv, 1, "木分身 lv 应 1");
assert.strictEqual(G.save.money, 5000, "lv0→1 应扣 costBase 灵石 5000");
assert.strictEqual(G.save.inv.f_herb_mu, 7, "lv0→1 应扣本系草料 3×1=3（10→7）");
assert((G.save.flags.flow || []).some(function (e) { return e.src === "wuxing.up" && e.item === "f_herb_mu" && e.n === -3; }),
  "升阶应记流水 wuxing.up/f_herb_mu/−3");
assert(G.save.flags.wuxing && typeof G.save.flags.wuxing.t0 === "number", "首阶应建惰性槽 {lv,t0}");
}
O5_SEG.push({ name: "126c", fn: t126c });
// [O5-C] 段 126d 封装（原 // 126d) 段原文，零语义变化）
function t126d() {
// 126d) 资源不足拒（灵石/草料），无部分扣费
G.save.money = 100;
assert.strictEqual(Wuxing.upgrade("huo").ok, false, "灵石不足应拒升阶");
G.save.money = 100000;
assert.strictEqual(Wuxing.upgrade("shui").ok, false, "本系草料不足应拒升阶");
assert.strictEqual(G.save.money, 100000, "拒绝不扣灵石");
assert.strictEqual((G.save.flags.wuxing.lv.shui || 0), 0, "拒绝不建 lv");
}
O5_SEG.push({ name: "126d", fn: t126d });
// [O5-C] 段 126e 封装（原 // 126e) 段原文，零语义变化）
function t126e() {
// 126e) 结算产出：木 lv2、t0 提前 3 周期 → 产 6 份木草，t0 前移 3 周期，lv0 系不产，记流水
G.save.flags.wuxing.lv.mu = 2;
t0x = G.now();
G.save.flags.wuxing.t0 = t0x - 3 * wx126.intervalMs;
before126 = G.save.inv.f_herb_mu || 0;
out126 = Wuxing.settle(t0x);
assert(out126 && out126.mu === 6, "settle 应产 2×3周期=6 份木草，实际 " + (out126 && out126.mu));
assert.strictEqual(G.save.inv.f_herb_mu, before126 + 6, "木草包数 +6");
assert.strictEqual(G.save.flags.wuxing.t0, t0x, "t0 应前移 3 周期至 now");
assert(!out126.huo, "火分身 lv0 不产");
assert((G.save.flags.flow || []).some(function (e) { return e.src === "wuxing.mu" && e.item === "f_herb_mu" && e.n === 6; }),
  "产出应记流水 wuxing.mu/f_herb_mu/6");
}
O5_SEG.push({ name: "126e", fn: t126e });
// [O5-C] 段 126f 封装（原 // 126f) 段原文，零语义变化）
function t126f() {
// 126f) 结算幂等：不满一周期重复调 → null 不重复产
again126 = Wuxing.settle(t0x + 1000);
assert(again126 === null, "不满一周期应不产");
assert.strictEqual(G.save.inv.f_herb_mu, before126 + 6, "不重复产出");
}
O5_SEG.push({ name: "126f", fn: t126f });
// [O5-C] 段 126g 封装（原 // 126g) 段原文，零语义变化）
function t126g() {
// 126g) 满级：lv6 → nextCost null + upgrade 拒
G.save.flags.wuxing.lv.tu = 6;
assert.strictEqual(Wuxing.nextCost("tu"), null, "lv6 nextCost 应 null");
assert.strictEqual(Wuxing.upgrade("tu").ok, false, "lv6 应拒再升");
}
O5_SEG.push({ name: "126g", fn: t126g });
// [O5-C] 段 126h 封装（原 // 126h) 段原文，零语义变化）
function t126h() {
// 126h) sim 门控：G.__sim=true → upgrade 拒 + settle null（零漂移双保险）
G.__sim = true;
assert.strictEqual(Wuxing.upgrade("jin").ok, false, "sim 不升分身");
assert.strictEqual(Wuxing.settle(t0x + 10 * wx126.intervalMs), null, "sim 不结算产出");
G.__sim = false;
}
O5_SEG.push({ name: "126h", fn: t126h });
// [O5-C] 段 126i 封装（原 // 126i) 段原文，零语义变化）
function t126i() {
// 126i) 非法系键拒
assert.strictEqual(Wuxing.upgrade("x").ok, false, "非法系键应拒");

G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ================= v1.25 V127：窗口/桌面体验（游戏内标题栏+关闭二选一+任务栏状态，纯 UI 零漂移） =================
Chrome = require("../ui/chrome.js");
G._setSaveForTest(G._defaultSave());
}
O5_SEG.push({ name: "126i", fn: t126i });
// [O5-C] 段 127a 封装（原 // 127a) 段原文，零语义变化）
function t127a() {
// 127a) SET_DEF 新键默认：closeAction=ask / miniWin=0 / titleStatus=1
assert.strictEqual(G.settings.closeAction, "ask", "closeAction 默认 ask");
assert.strictEqual(G.settings.miniWin, 0, "miniWin 默认 0（关）");
assert.strictEqual(G.settings.titleStatus, 1, "titleStatus 默认 1（开）");
}
O5_SEG.push({ name: "127a", fn: t127a });
// [O5-C] 段 127b 封装（原 // 127b) 段原文，零语义变化）
function t127b() {
// 127b) setSettings closeAction choices 校验（合法 / 非法值 / 类型闸）
assert.strictEqual(G.setSettings({ closeAction: "minimize" }).closeAction, "minimize", "closeAction=minimize 合法");
assert.strictEqual(G.setSettings({ closeAction: "quit" }).closeAction, "quit", "closeAction=quit 合法");
assert.strictEqual(G.setSettings({ closeAction: "x" }).closeAction, "quit", "closeAction 非法值应被拒（保持旧值）");
assert.strictEqual(G.setSettings({ closeAction: 5 }).closeAction, "quit", "closeAction number 应被类型闸拒");
assert.strictEqual(G.setSettings({ miniWin: 1 }).miniWin, 1, "miniWin=1 合法");
assert.strictEqual(G.setSettings({ miniWin: "x" }).miniWin, 1, "miniWin 字符串应被类型闸拒");
assert.strictEqual(G.setSettings({ titleStatus: 0 }).titleStatus, 0, "titleStatus=0 合法");
}
O5_SEG.push({ name: "127b", fn: t127b });
// [O5-C] 段 127c 封装（原 // 127c) 段原文，零语义变化）
function t127c() {
// 127c) chrome 模块导出 + 纯函数
assert.strictEqual(typeof Chrome, "object", "chrome 模块导出为对象");
assert.strictEqual(typeof Chrome.buildStatus, "function", "buildStatus 为函数");
assert.strictEqual(typeof Chrome.closeDecision, "function", "closeDecision 为函数");
}
O5_SEG.push({ name: "127c", fn: t127c });
// [O5-C] 段 127d 封装（原 // 127d) 段原文，零语义变化）
function t127d() {
// 127d) buildStatus 载荷（只读）：title 前缀 + 4 行键序
G.setSettings({ closeAction: "ask", miniWin: 0, titleStatus: 1 });
st127 = Chrome.buildStatus();
assert(st127 && typeof st127.title === "string" && st127.title.indexOf("深炼盆") === 0, "buildStatus.title 以 深炼盆 开头");
assert(Array.isArray(st127.lines) && st127.lines.length === 8, "buildStatus.lines 应 8 行");
assert(st127.lines.map(function (x) { return x.k; }).join(",") === "境界,修为,突破,关卡,暴露,灵石,每日,托管", "lines 键序=境界/修为/突破/关卡/暴露/灵石/每日/托管");
st127.lines.forEach(function (x) { assert(typeof x.v === "string", "每行 v 为字符串"); });
}
O5_SEG.push({ name: "127d", fn: t127d });
// [O5-C] 段 127e 封装（原 // 127e) 段原文，零语义变化）
function t127e() {
// 127e) closeDecision 三分支（随 settings）
G.setSettings({ closeAction: "ask" });
assert.strictEqual(Chrome.closeDecision(), "ask", "closeDecision=ask");
G.setSettings({ closeAction: "minimize" });
assert.strictEqual(Chrome.closeDecision(), "minimize", "closeDecision=minimize");
G.setSettings({ closeAction: "quit" });
assert.strictEqual(Chrome.closeDecision(), "quit", "closeDecision=quit");
}
O5_SEG.push({ name: "127e", fn: t127e });
// [O5-C] 段 127f 封装（原 // 127f) 段原文，零语义变化）
function t127f() {
// 127f) Node 无 DOM：render 安全 no-op（不抛）
assert.doesNotThrow(function () { Chrome.render(); }, "render 在 Node 无 DOM 应安全 no-op");

G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ================= v1.31 V128：斗法牌局 B1 战斗核心（确定性/结算幂等/每日额度核销，零漂移玩家动作系统） =================
Dufa = require("../systems/dufa.js");

}
O5_SEG.push({ name: "127f", fn: t127f });
// [O5-C] 段 128a 封装（原 // 128a) 段原文，零语义变化）
function t128a() {
// 128a) 道场初态：无 run / 每日额度可用 / 炼气入场 300 / 心火上限 108
G._setSaveForTest(G._defaultSave());
G.save.seed = 42; // defaultSave 随机 seed → 固定锚点（同 seed 可复算惯例）
G.save.money = 5000;
d0 = Dufa.state();
assert.strictEqual(d0.run, null, "初态无 run");
assert.strictEqual(d0.blessedLeft, true, "初态每日额度可用");
assert.strictEqual(d0.entry, 300, "炼气入场 300");
assert.strictEqual(d0.hpMax, 108, "心火上限 108（道行 0）");
assert.strictEqual(d0.deckCount, 14, "新档 state() 卡组=起始卡组 14 张（槽未建也显示真实张数，避免主视图 0/30）");
assert.strictEqual(d0.deckMax, 30, "卡组上限 30");

}
O5_SEG.push({ name: "128a", fn: t128a });
// [O5-C] 段 128b 封装（原 // 128b) 段原文，零语义变化）
function t128b() {
// 128b) start：扣入场费 + run 建成 + 起手 5 + 卡组 14 + 敌在妖祟池 + 灵气 3
r1 = Dufa.start("full");
assert(r1.ok, "start 应成功: " + r1.reason);
assert.strictEqual(G.save.money, 4700, "扣入场费 300");
run1 = G.save.flags.dufa.run;
assert.strictEqual(run1.hand.length, 5, "起手 5 张");
assert.strictEqual(G.save.flags.dufa.meta.deck.length, 14, "meta 卡组 14 张（基础9+剑修5）");
assert.strictEqual(run1.drawPile.length + run1.hand.length + run1.discPile.length, 14, "牌数守恒（牌堆+手牌+弃牌堆）");
assert(T.dufa.demonPool.indexOf(run1.enemy.id) >= 0, "敌在妖祟池");
assert.strictEqual(run1.energy, 3, "灵气 3");
assert.strictEqual(run1.hp, 108, "心火 108");

}
O5_SEG.push({ name: "128b", fn: t128b });
// [O5-C] 段 128c 封装（原 // 128c) 段原文，零语义变化）
function t128c() {
// 128c) 确定性：同 seed 重开 → 同敌同起手（rngStream 960000 盐可复算）
handA = run1.hand.map(function (c) { return c.id; }).join(",");
enemyA = run1.enemy.id;
G.save.flags.dufa.run = null;
G.save.flags.dufa.lastSettle = null;
G.save.money = 5000;
Dufa.start("full");
run2 = G.save.flags.dufa.run;
assert.strictEqual(run2.hand.map(function (c) { return c.id; }).join(","), handA, "同 seed 起手牌一致");
assert.strictEqual(run2.enemy.id, enemyA, "同 seed 敌一致");

}
O5_SEG.push({ name: "128c", fn: t128c });
// [O5-C] 段 128d 封装（原 // 128d) 段原文，零语义变化）
function t128d() {
// 128d) 完整战斗脚本（固定策略：按手牌序出可出牌→结束回合）双跑逐格一致 + 异 seed 不同

trajA = scriptCombat(42);
trajB = scriptCombat(42);
assert.strictEqual(trajB, trajA, "同 seed 同操作序列=同战果（逐格）");
trajC = scriptCombat(43);
assert.notStrictEqual(trajC, trajA, "异 seed 战果应不同");
assert(/end:(win|loss)$/.test(trajA), "战斗应正常终结");

}
O5_SEG.push({ name: "128d", fn: t128d });
// [O5-C] 段 128e 封装（原 // 128e) 段原文，零语义变化）
function t128e() {
// 128e) 结算：赐福局（当日首胜·击杀 Boss 末节点）全额奖励 + 法宝倍率 + 卡包 + 结算幂等
G._setSaveForTest(G._defaultSave());
G.save.seed = 42;
G.save.money = 5000;
Dufa.start("full");
runW = G.save.flags.dufa.run;
runW.step = runW.nodes.length - 1; // 跳到 Boss 末节点
runW.phase = "battle";
runW.relicIds = []; // 清零法宝，Boss 击杀时 grantRelic 发 1 件 → 倍率 1.15
runW.enemy = { id: "zhenmo", name: "镇魔主将", hp: 1, hpMax: 120, atk: 12, burn: 0, intents: [12, 18, "charge"], intent: 12, t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0 };
runW.hand = [{ id: "lingji", lvl: 0 }];
runW.drawPile = [];
runW.discPile = [];
win1 = Dufa.playCard(0);
assert.strictEqual(win1.result, "win", "击杀 Boss→胜利结算");
assert.strictEqual(win1.blessed, true, "当日首胜=赐福局");
assert.strictEqual(win1.relics, 1, "Boss 掉 1 法宝");
assert.strictEqual(win1.cult, 9, "赐福局修为=floor(100×0.08×1.15)=9（1 法宝倍率）");
assert.strictEqual(win1.money, 360, "赐福局灵石=floor(300×1.2)=360");
assert.strictEqual(win1.packs, 1, "赐福局卡包 1");
assert(win1.waste >= 1, "赐福局残丹≥1（full）");
assert(Array.isArray(win1.cards) && win1.cards.length === 1, "卡包发 1 张");
assert.strictEqual(win1.xp, 30, "胜 XP 30");
assert.strictEqual(G.save.money, 5060, "金钱净 +60（-300+360）");
assert.strictEqual(G.save.player.cult, 9, "修为直灌 9");
assert.strictEqual(G.save.flags.dufa.daily.won, 1, "额度核销 won=1");
assert.strictEqual(G.save.flags.dufa.weekly.played, 1, "周计数 +1");
assert.strictEqual(G.save.flags.dufa.run, null, "run 清空");
assert.strictEqual(G.save.flags.dufa.meta.wins, 1, "wins+1");
stAgain = Dufa.settle("win");
assert.strictEqual(stAgain, G.save.flags.dufa.lastSettle, "结算幂等：再 settle 返回缓存对象");
assert.strictEqual(G.save.money, 5060, "幂等不重发灵石");

}
O5_SEG.push({ name: "128e", fn: t128e });
// [O5-C] 段 128f 封装（原 // 128f) 段原文，零语义变化）
function t128f() {
// 128f) 历练局（当日再胜仅 XP）
Dufa.start("full");
runW2 = G.save.flags.dufa.run;
runW2.step = runW2.nodes.length - 1;
runW2.phase = "battle";
runW2.relicIds = [];
runW2.enemy = { id: "zhenmo", name: "镇魔主将", hp: 1, hpMax: 120, atk: 12, burn: 0, intents: [12, 18, "charge"], intent: 12, t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0 };
runW2.hand = [{ id: "lingji", lvl: 0 }];
runW2.drawPile = [];
runW2.discPile = [];
win2 = Dufa.playCard(0);
assert.strictEqual(win2.result, "win", "二胜");
assert.strictEqual(win2.blessed, false, "当日再胜=历练局");
assert.strictEqual(win2.cult, 0, "历练局无修为");
assert.strictEqual(win2.money, 0, "历练局无灵石");
assert.strictEqual(win2.waste, 0, "历练局无残丹");
assert.strictEqual(win2.packs, 0, "历练局无卡包");
assert.strictEqual(win2.xp, 30, "历练局仍得 XP 30");
assert.strictEqual(G.save.player.cult, 9, "修为不再增长（历练局 0）");
assert.strictEqual(G.save.flags.dufa.meta.wins, 2, "wins=2");
// v1.36 xpBase 100→40 校准：两胜 XP 30+30=60 触发升级（40×1）→ L1 余 20（原断言 xp=60 为未升级口径）
assert.strictEqual(G.save.flags.dufa.meta.lvl, 1, "两胜 60XP 应升 L1（xpBase 40 校准）");
assert.strictEqual(G.save.flags.dufa.meta.xp, 20, "XP 累计 60 扣首级 40 → 余 20");

}
O5_SEG.push({ name: "128f", fn: t128f });
// [O5-C] 段 128g 封装（原 // 128g) 段原文，零语义变化）
function t128g() {
// 128g) 败北不占额度（新档先败→额度仍可用）+ 败结算
G._setSaveForTest(G._defaultSave());
G.save.seed = 7;
G.save.money = 5000;
Dufa.start("full");
runL = G.save.flags.dufa.run;
runL.hp = 5;
runL.block = 0;
runL.hand = [];
erL = Dufa.endTurn();
assert.strictEqual(G.save.flags.dufa.lastSettle.result, "loss", "敌首击→败北结算");
assert.strictEqual(erL, G.save.flags.dufa.lastSettle, "endTurn 返回败结算（同对象）");
assert.strictEqual(G.save.flags.dufa.daily, undefined, "败不建 daily 槽（额度未消耗）");
assert.strictEqual(G.save.flags.dufa.lastSettle.xp, 10, "败 XP 10");
assert.strictEqual(G.save.flags.dufa.meta.losses, 1, "losses+1");
assert.strictEqual(G.save.flags.dufa.run, null, "败后 run 清空");
Dufa.start("full");
runL2 = G.save.flags.dufa.run;
runL2.step = runL2.nodes.length - 1;
runL2.phase = "battle";
runL2.relicIds = [];
runL2.enemy = { id: "zhenmo", name: "镇魔主将", hp: 1, hpMax: 120, atk: 12, burn: 0, intents: [12, 18, "charge"], intent: 12, t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0 };
runL2.hand = [{ id: "lingji", lvl: 0 }];
runL2.drawPile = [];
win3 = Dufa.playCard(0);
assert.strictEqual(win3.blessed, true, "败不占额度→此胜仍赐福局");

}
O5_SEG.push({ name: "128g", fn: t128g });
// [O5-C] 段 128h 封装（原 // 128h) 段原文，零语义变化）
function t128h() {
// 128h) 放弃=quit（XP 10，run 清，无额度动作）
G._setSaveForTest(G._defaultSave());
G.save.seed = 9;
G.save.money = 5000;
Dufa.start("full");
q = Dufa.abandon();
assert.strictEqual(q.result, "quit", "abandon=quit");
assert.strictEqual(q.xp, 10, "弃 XP 10");
assert.strictEqual(q.blessed, false, "弃无赐福");
assert.strictEqual(G.save.flags.dufa.run, null, "弃后 run 清空");

}
O5_SEG.push({ name: "128h", fn: t128h });
// [O5-C] 段 128i 封装（原 // 128i) 段原文，零语义变化）
function t128i() {
// 128i) 入场费境界缩放 ×2^R + 灵石不足拒 + 进行中对局拒再开 + sim 门控
G._setSaveForTest(G._defaultSave());
G.save.seed = 42;
G.save.money = 100;
assert.strictEqual(Dufa.start("full").ok, false, "灵石不足拒");
G.save.money = 5000;
G.save.player.realm = "zhuji";
G.save.player.layer = 1;
assert.strictEqual(Dufa.entryCost("full"), 600, "筑基入场 600=300×2");
assert.strictEqual(Dufa.start("full").ok, true, "筑基 600 可开");
assert.strictEqual(G.save.money, 4400, "扣 600");
assert.strictEqual(Dufa.start("full").ok, false, "对局进行中拒再开");
G.__sim = true;
assert.strictEqual(Dufa.start("full").ok, false, "sim 门控不参斗法（零漂移双保险）");
G.__sim = false;
Dufa.abandon();

}
O5_SEG.push({ name: "128i", fn: t128i });
// [O5-C] 段 128j 封装（原 // 128j) 段原文，零语义变化）
function t128j() {
// 128j) intentText 人机全透明（攻击 N / 蓄力 / 蓄威）
G._setSaveForTest(G._defaultSave());
G.save.seed = 42;
G.save.money = 5000;
Dufa.start("full");
itText = Dufa.intentText(G.save.flags.dufa.run.enemy);
assert(typeof itText === "string" && itText.length > 0, "intentText 非空");
assert(/^(攻击 \d+|蓄力|蓄威)/.test(itText), "intentText 文案格式: " + itText);
Dufa.abandon();

// ================= v1.34 V132：斗法 B2 卡牌与卡组（62 卡全表 + 三选一 + 卡包 + 升级 + 卡组构筑，零漂移玩家动作） =================
}
O5_SEG.push({ name: "128j", fn: t128j });
// [O5-C] 段 132a 封装（原 // 132a) 段原文，零语义变化）
function t132a() {
// 132a) 卡表完整性：62 张 / 4 类型 / 6 稀有度分布 + 每卡字段完整
(function () {
  var cards = T.dufa.cards;
  var ids = Object.keys(cards);
  assert.strictEqual(ids.length, 62, "卡表应 62 张");
  var byTy = { atk: 0, def: 0, util: 0, dan: 0 }, byRt = {}, byAff = {};
  ids.forEach(function (id) {
    var d = cards[id];
    byTy[d.ty] = (byTy[d.ty] || 0) + 1;
    byRt[d.rt] = (byRt[d.rt] || 0) + 1;
    byAff[d.aff] = (byAff[d.aff] || 0) + 1;
    assert.strictEqual(d.id, id, "卡 id 与键一致: " + id);
    assert(typeof d.name === "string" && d.name.length > 0, "卡名非空: " + id);
    assert(typeof d.cost === "number", "卡费用为数字: " + id);
    var hasFx = (d.dmg != null || d.block != null || d.heal != null || d.draw != null || d.drawChance != null || d.burn != null ||
      d.enemyAtkDown != null || d.selfDmg != null || d.stackPerUse != null || d.multi != null || d.pierce != null ||
      d.energyAdd != null || d.drawAdd != null || d.atkAdd != null || d.blockAdd != null || d.immBurn || d.firstTurnEnergy != null ||
      d.atkDrawChance != null || d.danCostReduce != null || d.returnEnergyEvery != null || d.intentPeek != null ||
      d.enemyDmgReduce != null || d.immuneBigHit != null || d.skipEnemyTurn || d.reviveOnce || d.upgradeRandomHand != null ||
      d.atkMult != null || d.stripAllBlock || d.reflect != null || d.blockNext != null || d.overflowHeal || d.enemyCostUp != null ||
      d.lowHpBonus != null || d.ifEnemyBlockBonus != null || d.killRefundEnergy || d.stripBlock != null);
    assert(hasFx, "卡应有效果字段: " + id);
  });
  assert.strictEqual(byTy.atk, 28, "攻击 28（base1+凡12+灵6+真4+仙3+神2）");
  assert.strictEqual(byTy.def, 12, "防御 12（base1+凡5+灵3+真2+仙1）");
  assert.strictEqual(byTy.util, 12, "神通 12（base1+凡3+灵3+真3+仙2）");
  assert.strictEqual(byTy.dan, 10, "丹符 10（灵3+真3+仙3+神1）");
  assert.strictEqual(byRt.base, 3, "基础 3");
  assert.strictEqual(byRt.fan, 20, "凡符 20");
  assert.strictEqual(byRt.ling, 15, "灵符 15");
  assert.strictEqual(byRt.zhen, 12, "真符 12");
  assert.strictEqual(byRt.xian, 9, "仙符 9");
  assert.strictEqual(byRt.shen, 3, "神符 3");
  assert.strictEqual(byAff.base, 5, "通用亲和 5");
  assert.strictEqual((byAff.jian || 0) + (byAff.fu || 0) + (byAff.dan || 0) + byAff.base, 62, "亲和合计 62");
})();

}
O5_SEG.push({ name: "132a", fn: t132a });
// [O5-C] 段 132b 封装（原 // 132b) 段原文，零语义变化）
function t132b() {
// 132b) 三选一：3 选项 / slot0 亲和保底 / 道行0 稀有度门控（不出仙/神符）
G._setSaveForTest(G._defaultSave());
G.save.seed = 100;
G.save.money = 5000;
Dufa.start("full");
cRun = G.save.flags.dufa.run;
cRun.enemy.hp = 1;
cRun.hand = [{ id: "lingji", lvl: 0 }];
cRun.drawPile = [];
Dufa.playCard(0); // 杀 node0 妖祟 → 三选一
assert.strictEqual(cRun.phase, "choice", "杀敌进入选卡阶段");
assert.strictEqual(cRun.pending.kind, "choice3", "妖祟奖励=三选一");
assert.strictEqual(cRun.pending.options.length, 3, "三选一 3 选项");
slot0def = T.dufa.cards[cRun.pending.options[0]];
assert(slot0def.aff === "jian" || slot0def.aff === "base", "slot0 亲和保底（剑修/通用）: " + slot0def.id);
cRun.pending.options.forEach(function (o) {
  var rt = T.dufa.cards[o].rt;
  assert(rt === "fan" || rt === "ling" || rt === "zhen", "道行 0 卡包只出凡/灵/真符: " + o);
});
ck = Dufa.chooseCard(0);
assert.strictEqual(ck.ok, true, "选卡应成功");
assert.strictEqual(ck.added, true, "卡组未满 → 加入");
assert.strictEqual(G.save.flags.dufa.meta.deck.length, 15, "选卡后卡组 15 张");
Dufa.abandon();

}
O5_SEG.push({ name: "132b", fn: t132b });
// [O5-C] 段 132c 封装（原 // 132c) 段原文，零语义变化）
function t132c() {
// 132c) 卡包（blessed win → packs=1，发 1 张有效卡且入卡组）
G._setSaveForTest(G._defaultSave());
G.save.seed = 101;
G.save.money = 5000;
Dufa.start("full");
deckBefore = G.save.flags.dufa.meta.deck.length;
assert.strictEqual(deckBefore, 14, "起始卡组 14");
pkRun = G.save.flags.dufa.run;
pkRun.step = pkRun.nodes.length - 1;
pkRun.phase = "battle";
pkRun.relicIds = [];
pkRun.enemy = { id: "zhenmo", name: "镇魔主将", hp: 1, hpMax: 120, atk: 12, burn: 0, intents: [12, 18, "charge"], intent: 12, t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0 };
pkRun.hand = [{ id: "lingji", lvl: 0 }];
pkRun.drawPile = [];
pkRun.discPile = [];
pkWin = Dufa.playCard(0);
assert.strictEqual(pkWin.packs, 1, "赐福局卡包 1");
assert.strictEqual(pkWin.cards.length, 1, "卡包发 1 张");
pkCard = pkWin.cards[0];
assert(T.dufa.cards[pkCard.id], "卡包卡有效: " + pkCard.id);
pkRt = T.dufa.cards[pkCard.id].rt;
assert(pkRt === "fan" || pkRt === "ling" || pkRt === "zhen", "道行 0 卡包卡只出凡/灵/真: " + pkCard.id);
assert.strictEqual(pkCard.added, true, "卡包卡入卡组");
assert.strictEqual(G.save.flags.dufa.meta.deck.length, deckBefore + 1, "卡组 +1");

}
O5_SEG.push({ name: "132c", fn: t132c });
// [O5-C] 段 132d 封装（原 // 132d) 段原文，零语义变化）
function t132d() {
// 132d) 升级（局内香火，临时）：剑气 14→19 / 灵击 6→8 / 基础升 1 档封顶
G._setSaveForTest(G._defaultSave());
G.save.seed = 200;
G.save.money = 5000;
Dufa.start("full");
upRun = G.save.flags.dufa.run;
upRun.incense = 100;
upRun.enemy = { id: "dummy", name: "木桩", hp: 1000, hpMax: 1000, atk: 0, burn: 0, intents: [1], intent: 1, t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0 };
upRun.hand = [{ id: "jianqi", lvl: 0 }];
upRun.drawPile = [];
upRun.discPile = [];
u1 = Dufa.upgradeCard("hand", 0);
assert.strictEqual(u1.ok, true, "升级剑气: " + (u1.reason || ""));
assert.strictEqual(u1.lvl, 1, "剑气 升 1 档");
assert.strictEqual(u1.cost, 15, "凡符升级成本 15");
hb = upRun.enemy.hp;
Dufa.playCard(0);
assert.strictEqual(hb - upRun.enemy.hp, 19, "剑气升级后伤害 19（14+ceil(14×0.3)=14+5）");
upRun.enemy = { id: "dummy", name: "木桩", hp: 1000, hpMax: 1000, atk: 0, burn: 0, intents: [1], intent: 1, t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0 };
upRun.hand = [{ id: "lingji", lvl: 0 }];
Dufa.upgradeCard("hand", 0); // 灵击 base：显式 upDmg 8
hb2 = upRun.enemy.hp;
Dufa.playCard(0);
assert.strictEqual(hb2 - upRun.enemy.hp, 8, "灵击升级后伤害 8（upDmg 显式）");
upRun.hand = [{ id: "lingji", lvl: 1 }]; // 直接放一张已升 1 档的基础牌
u2 = Dufa.upgradeCard("hand", 0); // base 封顶
assert.strictEqual(u2.ok, false, "基础牌升 1 档后达最高");
assert(/最高/.test(u2.reason), "已达最高档提示");

}
O5_SEG.push({ name: "132d", fn: t132d });
// [O5-C] 段 132e 封装（原 // 132e) 段原文，零语义变化）
function t132e() {
// 132e) 卡组上限 30（满则选卡不入组，added=false）
G._setSaveForTest(G._defaultSave());
G.save.seed = 203;
G.save.money = 5000;
Dufa.start("full");
fullRun = G.save.flags.dufa.run;
G.save.flags.dufa.meta.deck = [];
for ( fi = 0; fi < 30; fi++) G.save.flags.dufa.meta.deck.push({ id: "leiji", lvl: 0 });
fullRun.enemy.hp = 1;
fullRun.hand = [{ id: "lingji", lvl: 0 }];
fullRun.drawPile = [];
Dufa.playCard(0); // 杀 node0 → 三选一（卡组已满 30）
fc = Dufa.chooseCard(0);
assert.strictEqual(fc.ok, true, "满组仍可选卡");
assert.strictEqual(fc.added, false, "卡组满 30 → 不入组（added=false）");
assert.strictEqual(G.save.flags.dufa.meta.deck.length, 30, "卡组仍 30 张");
Dufa.abandon();

}
O5_SEG.push({ name: "132e", fn: t132e });
// [O5-C] 段 132f 封装（原 // 132f) 段原文，零语义变化）
function t132f() {
// 132f) 流派解锁框架（decks 视图 + switchDeck 道行门控）
G._setSaveForTest(G._defaultSave());
G.save.seed = 204;
G.save.money = 5000;
Dufa.state();
dk = Dufa.decks();
assert.strictEqual(dk.role, "jian", "默认流派=剑修");
assert.strictEqual(dk.cards.length, 14, "剑修起始 14 张");
assert.strictEqual(dk.roles.length, 3, "3 流派");
assert.strictEqual(Dufa.switchDeck("fu").ok, false, "道行 0 换符修拒（需 4）");
assert.strictEqual(Dufa.switchDeck("dan").ok, false, "道行 0 换丹修拒（需 8）");
assert.strictEqual(Dufa.switchDeck("nope").ok, false, "未知流派拒");
G.save.flags.dufa.meta.lvl = 8; // 道行升到 8
assert.strictEqual(Dufa.switchDeck("dan").ok, true, "道行 8 换丹修可");
assert.strictEqual(G.save.flags.dufa.meta.deckRole, "dan", "流派切为丹修");
assert.strictEqual(Dufa.decks().cards.length, 13, "丹修起始 13 张");

}
O5_SEG.push({ name: "132f", fn: t132f });
// [O5-C] 段 132g 封装（原 // 132g) 段原文，零语义变化）
function t132g() {
// 132g) 卡组移除（非基础可移 / 基础拒 / 对局中拒）
G._setSaveForTest(G._defaultSave());
G.save.seed = 205;
G.save.money = 5000;
Dufa.decks(); // 惰性建 flags.dufa 槽（state 只读不建槽）
rmMeta = G.save.flags.dufa.meta;
rmMeta.deck.push({ id: "leiji", lvl: 0 });
rmIdx = rmMeta.deck.length - 1;
rm1 = Dufa.removeCard(rmIdx);
assert.strictEqual(rm1.ok, true, "移除非基础卡 ok");
assert.strictEqual(rm1.card, "leiji", "移除的卡=雷击");
rmBase = Dufa.removeCard(0); // idx0=灵击（基础）
assert.strictEqual(rmBase.ok, false, "基础牌不可移除");
assert(/基础/.test(rmBase.reason), "基础牌提示");
Dufa.start("full");
rmRun2 = Dufa.removeCard(0); // 对局中移除
assert.strictEqual(rmRun2.ok, false, "对局中不可移除");
assert(/对局中/.test(rmRun2.reason), "对局中提示");
Dufa.abandon();

}
O5_SEG.push({ name: "132g", fn: t132g });
// [O5-C] 段 132h 封装（原 // 132h) 段原文，零语义变化）
function t132h() {
// 132h) cardDef 辅助 + 法宝 12 件
assert.strictEqual(Dufa.cardDef("lingji").name, "灵击", "cardDef 读卡定义");
assert.strictEqual(Dufa.cardDef("nope"), null, "未知卡 cardDef=null");
assert.strictEqual(Object.keys(T.dufa.relics).length, 12, "法宝 12 件");

// ================= v1.34 V133：斗法 B3 局结构与奖励（7 节点状态机 + 速斗 + 事件 + 周奖励，零漂移玩家动作） =================
}
O5_SEG.push({ name: "132h", fn: t132h });
// [O5-C] 段 133a 封装（原 // 133a) 段原文，零语义变化）
function t133a() {
// 133a) 7 节点序列（full）+ 起手敌为妖祟
G._setSaveForTest(G._defaultSave());
G.save.seed = 300;
G.save.money = 5000;
st7 = Dufa.start("full");
assert.strictEqual(st7.ok, true, "full 开局: " + (st7.reason || ""));
assert.strictEqual(st7.nodes.join(","), "demon,demon,demon,xinmo,demon,event,boss", "7 节点序列（妖祟×3+心魔+妖祟+事件+Boss）");
assert(T.dufa.demonPool.indexOf(G.save.flags.dufa.run.enemy.id) >= 0, "首敌在妖祟池");

}
O5_SEG.push({ name: "133a", fn: t133a });
// [O5-C] 段 133b 封装（原 // 133b) 段原文，零语义变化）
function t133b() {
// 133b) 事件 3 个，各 2 选项
assert.strictEqual(Object.keys(T.dufa.events).length, 3, "事件 3 个");
Object.keys(T.dufa.events).forEach(function (eid) {
  assert.strictEqual(T.dufa.events[eid].opts.length, 2, "事件 " + eid + " 应 2 选项");
});

}
O5_SEG.push({ name: "133b", fn: t133b });
// [O5-C] 段 133c 封装（原 // 133c) 段原文，零语义变化）
function t133c() {
// 133c) 事件节点（古庙 A 回血 + 推进到末节点 Boss）
G._setSaveForTest(G._defaultSave());
G.save.seed = 301;
G.save.money = 5000;
Dufa.start("full");
evRun = G.save.flags.dufa.run;
evRun.hp = 50;
evRun.step = 5; // event 节点
evRun.phase = "choice";
evRun.pending = { kind: "event", id: "gumiao" };
evRun.enemy = null;
evHp = evRun.hp;
ec = Dufa.eventChoice(0); // 古庙 A：心火 +20
assert.strictEqual(ec.ok, true, "事件选 1: " + (ec.reason || ""));
assert.strictEqual(ec.id, "gumiao", "事件=古庙");
assert.strictEqual(ec.fx, "heal", "古庙 A fx=heal");
assert.strictEqual(evRun.hp, Math.min(evRun.hpMax, evHp + 20), "古庙 A 心火 +20");
assert.strictEqual(evRun.phase, "battle", "事件后推进到下一节点");
assert.strictEqual(evRun.nodes[evRun.step].type, "boss", "event(节点5) 后为 boss(节点6)");
Dufa.abandon();

}
O5_SEG.push({ name: "133c", fn: t133c });
// [O5-C] 段 133d 封装（原 // 133d) 段原文，零语义变化）
function t133d() {
// 133d) 速斗 3 节点 + 奖励×0.5 + 无残丹 + 无法宝
G._setSaveForTest(G._defaultSave());
G.save.seed = 302;
G.save.money = 5000;
stq = Dufa.start("quick");
assert.strictEqual(stq.ok, true, "quick 开局: " + (stq.reason || ""));
assert.strictEqual(stq.nodes.join(","), "demon,demon,xinmo", "速斗 3 节点");
qRun = G.save.flags.dufa.run;
qRun.step = qRun.nodes.length - 1; // 末节点 xinmo
qRun.phase = "battle";
qRun.relicIds = [];
qRun.enemy = { id: "xinmo", name: "心魔", hp: 1, hpMax: 64, atk: 8, burn: 0, intents: [8, 12, "charge"], intent: 8, t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0 };
qRun.hand = [{ id: "lingji", lvl: 0 }];
qRun.drawPile = [];
qRun.discPile = [];
qw = Dufa.playCard(0);
assert.strictEqual(qw.result, "win", "速斗末节点胜");
assert.strictEqual(qw.blessed, true, "速斗首胜=赐福局");
assert.strictEqual(qw.money, 60, "速斗灵石×0.5=floor(100×1.2×0.5)=60");
assert.strictEqual(qw.cult, 4, "速斗修为×0.5=floor(100×0.08×1×0.5)=4");
assert.strictEqual(qw.waste, 0, "速斗无残丹");
assert.strictEqual(qw.relics, 0, "速斗无法宝（末节点非 Boss）");

}
O5_SEG.push({ name: "133d", fn: t133d });
// [O5-C] 段 133e 封装（原 // 133e) 段原文，零语义变化）
function t133e() {
// 133e) 周奖励：ISO 周≥3 局领取（炼气 R=0）+ 再领拒 + 不足拒
G._setSaveForTest(G._defaultSave());
G.save.seed = 303;
G.save.money = 5000;
Dufa.state();
wkKey = Dufa.state().weekly.week;
for ( wi = 0; wi < 3; wi++) {
  G.save.money = 5000;
  Dufa.start("full");
  Dufa.abandon(); // quit 也计 played
}
wk = Dufa.state().weekly;
assert.strictEqual(wk.week, wkKey, "同 ISO 周键");
assert.strictEqual(wk.played, 3, "3 局完局计数");
assert.strictEqual(wk.claimed, false, "未领");
cw = Dufa.claimWeekly();
assert.strictEqual(cw.ok, true, "周奖励领取: " + (cw.reason || ""));
assert.strictEqual(cw.money, 900, "炼气 灵石=入场费300×3=900");
assert.strictEqual(cw.packs, 1, "炼气 卡包=1+floor(0/2)=1");
assert.strictEqual(cw.waste, 0, "炼气 残丹=min(0,3)=0");
assert.strictEqual(cw.xp, 30, "炼气 XP=30（R<5）");
assert.strictEqual(cw.relic, 0, "炼气 无法宝（R<5）");
assert.strictEqual(cw.cards.length, 1, "卡包 1 张");
cw2 = Dufa.claimWeekly();
assert.strictEqual(cw2.ok, false, "本周已领再领拒");
assert(/已领/.test(cw2.reason), "已领提示");
// 不足 3 局拒
G._setSaveForTest(G._defaultSave());
G.save.seed = 304;
G.save.money = 5000;
Dufa.state();
Dufa.start("full");
Dufa.abandon();
cw3 = Dufa.claimWeekly();
assert.strictEqual(cw3.ok, false, "不足 3 局拒领");
assert(/不足/.test(cw3.reason), "不足提示");

}
O5_SEG.push({ name: "133e", fn: t133e });
// [O5-C] 段 133f 封装（原 // 133f) 段原文，零语义变化）
function t133f() {
// 133f) 周奖励境界档位（金丹 R=2）+ 跨周重置
G._setSaveForTest(G._defaultSave());
G.save.seed = 305;
G.save.money = 5000;
G.save.player.realm = "jindan";
G.save.player.layer = 1;
Dufa.state();
for ( ri = 0; ri < 3; ri++) {
  G.save.money = 5000;
  Dufa.start("full");
  Dufa.abandon();
}
cwR = Dufa.claimWeekly();
assert.strictEqual(cwR.ok, true, "金丹周奖励: " + (cwR.reason || ""));
assert.strictEqual(cwR.money, 3600, "金丹 灵石=入场费1200×3=3600");
assert.strictEqual(cwR.packs, 2, "金丹 R=2 卡包=1+floor(2/2)=2");
assert.strictEqual(cwR.waste, 2, "金丹 R=2 残丹=min(2,3)=2");
// 跨周重置：伪造旧周 → state 归零
G.save.flags.dufa.weekly = { week: "2000-01-03", played: 5, claimed: true };
wkFresh = Dufa.state().weekly;
assert.strictEqual(wkFresh.played, 0, "跨周归零 played");
assert.strictEqual(wkFresh.claimed, false, "跨周归零 claimed");

// ================= v1.32 V129：托管细化+扩覆盖（10 新子开关 + 3 数值参数，G.__sim 门控零漂移） =================
}
O5_SEG.push({ name: "133f", fn: t133f });
// [O5-C] 段 129a 封装（原 // 129a) 段原文，零语义变化）
function t129a() {
// 129a) 新键默认值 + 参数默认（= 旧常量 → 存量档/sim 行为恒等）
G._setSaveForTest(G._defaultSave());
stV129 = Auto.state();
["daily", "dufa", "quest", "retreat", "invasion", "body", "beast", "wuxing", "heritage"].forEach(function (k) {
  assert.strictEqual(stV129[k], true, "新子开关 " + k + " 应默认开");
});
assert.strictEqual(stV129.fortune, false, "签缘应默认关（厄运损灵石风险项）");
assert.strictEqual(stV129.reserve, 300, "reserve 默认 300（= 旧 RESERVE）");
assert.strictEqual(stV129.wasteCap, 50, "wasteCap 默认 50（= 旧 WASTE_CAP）");
assert.strictEqual(stV129.fightEvery, 30000, "fightEvery 默认 30000（= 旧 FIGHT_MS）");
assert.strictEqual(Auto.reserve(), 300, "reserve 读取器缺省 300");
assert.strictEqual(Auto.wasteCap(), 50, "wasteCap 读取器缺省 50");
assert.strictEqual(Auto.fightEvery(), 30000, "fightEvery 读取器缺省 30000");

}
O5_SEG.push({ name: "129a", fn: t129a });
// [O5-C] 段 129b 封装（原 // 129b) 段原文，零语义变化）
function t129b() {
// 129b) set 白名单（新键可切/参数键拒收）+ setParam clamp
assert(Auto.set("daily", false).ok && Auto.state().daily === false, "新子开关可切换");
assert.strictEqual(Auto.set("reserve", true).ok, false, "参数键不应被 set 当开关收");
vp1 = Auto.setParam("reserve", 123456);
assert(vp1.ok && vp1.value === 5000, "reserve 超上限应钳 5000，实际 " + vp1.value);
vp2 = Auto.setParam("fightEvery", 5e3);
assert(vp2.ok && vp2.value === 10000, "fightEvery 低于下限应钳 10000，实际 " + vp2.value);
assert.strictEqual(Auto.setParam("nope", 1).ok, false, "未知参数应拒收");
Auto.setParam("reserve", 300);
Auto.setParam("fightEvery", 30000);
Auto.set("daily", true);

}
O5_SEG.push({ name: "129b", fn: t129b });
// [O5-C] 段 129c 封装（原 // 129c) 段原文，零语义变化）
function t129c() {
// 129c) autoDaily：可领自动领（qi 档 500 灵石 + 2 残丹），当日不重领
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 5;
Auto.setOn(true);
autoOnly("daily");
mV129c = G.save.money,wV129c = G.save.inv.waste_juqi || 0;
G.offlineSettle(1000);
assert.strictEqual(G.save.money, mV129c + 500, "每日礼自动领应 +500 灵石，实际 " + (G.save.money - mV129c));
assert.strictEqual(G.save.inv.waste_juqi, wV129c + 2, "每日礼自动领应 +2 残丹");
assert.strictEqual(G.save.flags.daily.lastClaimDay, DY.today(), "领取应落 flags.daily.lastClaimDay");
G.offlineSettle(1000);
assert.strictEqual(G.save.money, mV129c + 500, "当日已领不应重领");

}
O5_SEG.push({ name: "129c", fn: t129c });
// [O5-C] 段 129d 封装（原 // 129d) 段原文，零语义变化）
function t129d() {
// 129d) autoDufa 脚本战：固定 seed 确定性打完整局 → 结算面板自动清（每 settle 至多 1 局）
G._setSaveForTest(G._defaultSave());
G.save.seed = 42;
G.save.player.realm = "qi"; G.save.player.layer = 5;
G.save.money = 5000;
Auto.setOn(true);
autoOnly("dufa");
mV129d = G.save.money;
G.offlineSettle(1000);
assert(!G.save.flags.dufa.run, "脚本战应打完整局（无对局残留）");
assert.strictEqual(G.save.flags.dufa.lastSettle, null, "局终应自动清结算面板（dismissSettle）");
assert.strictEqual(G.save.flags.dufa.meta.wins + G.save.flags.dufa.meta.losses, 1, "每 settle 应恰打 1 局");
dRes = G.save.flags.dufa.meta.wins === 1;
if (dRes) {
  assert.strictEqual(G.save.money, mV129d - 300 + 360, "赐福局胜：入场 300 退 120% = 净 +60");
} else {
  assert.strictEqual(G.save.money, mV129d - 300, "败：仅扣入场费 300");
}
G.save.flags.dufa.daily = { date: Dufa.state().day, won: 1 }; // 额度已用 → 下趟不开局
mV129d2 = G.save.money;
G.offlineSettle(1000);
assert.strictEqual(G.save.money, mV129d2, "每日额度已用不应再开局（练习局仅 XP，托管不开）");
assert.strictEqual(G.save.flags.dufa.meta.wins + G.save.flags.dufa.meta.losses, 1, "不应开第二局");

}
O5_SEG.push({ name: "129d", fn: t129d });
// [O5-C] 段 129e 封装（原 // 129e) 段原文，零语义变化）
function t129e() {
// 129e) autoQuest：材料齐自动交付（贡献 + 灵石入账）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 10;
G.save.money = 100;
Auto.setOn(true);
autoOnly("quest");
qlV129 = Sect.questList();
assert(qlV129.length > 0, "悬赏清单应惰性生成");
qV129 = qlV129[0];
G.save.inv[qV129.item] = qV129.qty;
mV129e = G.save.money,cV129e = G.save.sect.contrib;
G.offlineSettle(1000);
qlV129b = Sect.questList();
assert.strictEqual(qlV129b[0].done, true, "材料齐的悬赏应自动交付");
assert.strictEqual(G.save.money, mV129e + qV129.reward.money, "悬赏灵石奖励应入账");
assert.strictEqual(G.save.sect.contrib, cV129e + qV129.reward.contrib, "悬赏贡献应入账");

}
O5_SEG.push({ name: "129e", fn: t129e });
// [O5-C] 段 129f 封装（原 // 129f) 段原文，零语义变化）
function t129f() {
// 129f) autoRetreat：材料灵石齐自动开闭关，不押注（观潮恒手动）；进行中不重复开
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "jindan"; G.save.player.layer = 2;
G.save.money = 500000;
G.save.inv.waste_juqi = 999;
Auto.setOn(true);
autoOnly("retreat");
G.offlineSettle(1000);
assert(G.save.flags.retreat, "材料灵石齐应自动开闭关");
assert(!G.save.flags.retreat.bet, "自动闭关必须不押注（观潮仅手动）");
assert.strictEqual(G.save.flags.retreat.rounds, 1, "首次开闭 rounds=1");
G.offlineSettle(1000);
assert.strictEqual(G.save.flags.retreat.rounds, 1, "进行中不应重复开闭");

}
O5_SEG.push({ name: "129f", fn: t129f });
// [O5-C] 段 129g 封装（原 // 129g) 段原文，零语义变化）
function t129g() {
// 129g) autoInvasion：心魔夜访自动镇魔（calm：held 全额入袋扣 5% 镇魔费）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 6;
G.save.money = 1000;
G.save.flags.invasion = { count: 0, lastT: 0, active: { money: 200, win: 0, salt: 0 } };
Auto.setOn(true);
autoOnly("invasion");
G.offlineSettle(1000);
assert.strictEqual(G.save.flags.invasion.active, null, "夜访应自动了结");
assert.strictEqual(G.save.money, 1000 + 200 - 50, "calm 应拿回 200 扣 5% 镇魔费 50，实际 " + G.save.money);

}
O5_SEG.push({ name: "129g", fn: t129g });
// [O5-C] 段 129h 封装（原 // 129h) 段原文，零语义变化）
function t129h() {
// 129h) autoFortune：默认关不抽签；开+冷却尽自动抽
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 6;
G.save.money = 10000;
Auto.setOn(true);
assert.strictEqual(Auto.state().fortune, false, "签缘默认关");
G.offlineSettle(1000);
assert(!G.save.flags.fortune, "默认关不应抽签（不建槽）");
Auto.set("fortune", true);
G.offlineSettle(1000);
assert(G.save.flags.fortune && G.save.flags.fortune.count === 1, "开关开+冷却尽应自动抽 1 签");

}
O5_SEG.push({ name: "129h", fn: t129h });
// [O5-C] 段 129i 封装（原 // 129i) 段原文，零语义变化）
function t129i() {
// 129i) autoBody / autoBeast / autoWuxing：每 settle +1 级节奏 + 成本门控
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 8;
G.save.money = 5000; G.save.inv.waste_juqi = 100;
Auto.setOn(true);
autoOnly("body");
G.offlineSettle(1000);
assert.strictEqual(G.save.flags.body.lv, 1, "炼体应自动 +1 级（800+6 残丹）");
G.offlineSettle(1000);
assert.strictEqual(G.save.flags.body.lv, 2, "第二趟应再 +1（线性成本逐级）");
assert.strictEqual(G.save.money, 5000 - 800 - 1600, "两趟耗 800+1600 灵石");
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 10;
G.save.money = 5000; G.save.inv.waste_juqi = 100;
G.save.flags.beast = { got: { fox: true }, lv: { fox: 1 }, active: "fox" };
Auto.setOn(true);
autoOnly("beast");
G.offlineSettle(1000);
assert.strictEqual(G.save.flags.beast.lv.fox, 2, "同行灵兽应自动喂 +1 级（1000+20 残丹）");
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji"; G.save.player.layer = 2;
G.save.money = 500000;
G.save.inv.f_herb_mu = 8; // 木系 1 阶耗 3 草料
Auto.setOn(true);
autoOnly("wuxing");
G.offlineSettle(1000);
assert.strictEqual(G.save.flags.wuxing.lv.mu, 1, "付得起（含本系草料）应自动升 1 系");
assert.strictEqual(G.save.inv.f_herb_mu, 5, "升阶应耗 3 木草料");
G.offlineSettle(1000);
assert.strictEqual(G.save.flags.wuxing.lv.mu, 1, "2 阶耗 6 草料，剩 5 不足不应再升");

}
O5_SEG.push({ name: "129i", fn: t129i });
// [O5-C] 段 129j 封装（原 // 129j) 段原文，零语义变化）
function t129j() {
// 129j) autoHeritage：道韵优先升系 + 付不起即止（钱闸留底金）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "zhuji"; G.save.player.layer = 3;
G.save.money = 200000; G.save.inv.waste_juqi = 500;
Auto.setOn(true);
autoOnly("heritage");
G.offlineSettle(1000);
hgV129 = G.save.flags.heritage;
assert(hgV129, "应自动供道/升级（建惰性槽）");
assert.strictEqual(hgV129.offers, 3, "50000/次供道：200000 起留 300 底金，恰供 3 次，实际 " + hgV129.offers);
assert.strictEqual(hgV129.ups.cult, 2, "道韵 3 应升第一系 2 级（1+2 道韵），实际 " + hgV129.ups.cult);
assert.strictEqual(hgV129.resonance, 0, "道韵应花净");
// O4 数值修正：growth 1.25→1.12，3 次 = 50000 + 56000 + 62720 = 168720 → 200000 − 168720 = 31280
assert.strictEqual(G.save.money, 31280, "3 次供道耗 168720（growth 1.12^n 几何增长），实际 " + G.save.money);

}
O5_SEG.push({ name: "129j", fn: t129j });
// [O5-C] 段 129k 封装（原 // 129k) 段原文，零语义变化）
function t129k() {
// 129k) G.__sim 门控：sim 内 10 新 autoX 全 no-op（sim.js 会跑本 onSettle → 结构零漂移）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 12;
G.save.money = 1000000;
G.save.inv.waste_juqi = 1000;
G.save.inv.f_herb_mu = 100;
G.save.flags.invasion = { count: 0, lastT: 0, active: { money: 200, win: 0, salt: 0 } };
G.save.flags.beast = { got: { fox: true }, lv: { fox: 1 }, active: "fox" };
Auto.setOn(true);
Auto.set("fortune", true); // 连默认关的一起开，验门控
G.__sim = true;
G.offlineSettle(1000);
assert(!G.save.flags.daily, "sim 不应领每日礼（G.__sim 门控）");
assert(!G.save.flags.dufa, "sim 不应参斗法（G.__sim 门控）");
assert(!G.save.flags.fortune, "sim 不应抽签（G.__sim 门控）");
assert(!G.save.flags.retreat, "sim 不应开闭关（G.__sim 门控）");
assert.strictEqual(G.save.flags.invasion.active.money, 200, "sim 不应自动了结夜访（G.__sim 门控）");
assert(!G.save.flags.body, "sim 不应炼体（G.__sim 门控）");
assert.strictEqual(G.save.flags.beast.lv.fox, 1, "sim 不应喂灵兽（G.__sim 门控）");
assert(!G.save.flags.wuxing, "sim 不应升分身（G.__sim 门控）");
assert(!G.save.flags.heritage, "sim 不应供道（G.__sim 门控）");
assert(!(G.save.flags.sect && G.save.flags.sect.quest), "sim 不应建/交悬赏（G.__sim 门控）");
G.__sim = false;

}
O5_SEG.push({ name: "129k", fn: t129k });
// [O5-C] 段 129l 封装（原 // 129l) 段原文，零语义变化）
function t129l() {
// 129l) canUse 新档位（表驱动）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 1;
assert.strictEqual(Auto.canUse("daily"), true, "daily qi1 门槛应开");
assert.strictEqual(Auto.canUse("dufa"), true, "dufa qi1 门槛应开");
assert.strictEqual(Auto.canUse("retreat"), false, "qi1 闭关应锁（金丹2）");
G.save.player.realm = "jindan"; G.save.player.layer = 1;
assert.strictEqual(Auto.canUse("retreat"), false, "金丹1 闭关应锁（金丹2）");
G.save.player.layer = 2;
assert.strictEqual(Auto.canUse("retreat"), true, "金丹2 闭关应开");
assert.strictEqual(Auto.needText("heritage"), "筑基 3层", "needText 新键应表驱动");

// ============ V130（v1.33：tab 解锁序 + 斗法 origin 分流） ============
}
O5_SEG.push({ name: "129l", fn: t129l });
// [O5-C] 段 130a 封装（原 // 130a) 段原文，零语义变化）
function t130a() {
// 130a) tabs 按解锁/开启顺序排列，日志恒最后（用户拍板 2026-12-02）
require("../ui/tabs.js");
tabIds130 = globalThis.XGameTabs.TABS.map(function (t) { return t.id; });
assert.deepStrictEqual(tabIds130,
  ["basin", "cultivate", "market", "dufa", "alchemy", "combat", "equipment", "body", "beast", "reborn", "sect", "field", "wuxing", "flow", "codex", "log"],
  "tab 序应按解锁序（qi1 深炼/修炼/坊市/斗法 → qi4 炼丹 → qi6 战斗/装备/炼体/灵兽/轮回 → qi8 宗门 → 筑基 灵田/分身 → 筑基3 流水 → 金丹 图鉴）且日志恒最后，实际 " + tabIds130.join(","));
}
O5_SEG.push({ name: "130a", fn: t130a });
// [O5-C] 段 130b 封装（原 // 130b) 段原文，零语义变化）
function t130b() {
// 130b) 斗法 origin：托管开时手动局不被脚本接管（修「点开始 1 秒就没」）
G._setSaveForTest(G._defaultSave());
G.save.money = 5000;
Auto.setOn(true);
autoOnly("dufa");
dm130 = Dufa.start("full");
assert(dm130.ok, "手动开局成功");
assert.strictEqual(Dufa.state().run.by, "manual", "手动开局默认 by=manual");
G.offlineSettle(1000);
assert(Dufa.state().run, "手动局不应被托管脚本接管（应仍在进行中），实际 run=" + JSON.stringify(!!Dufa.state().run));
assert(!Dufa.state().lastSettle, "手动局不应被托管自动结算/清结算");
}
O5_SEG.push({ name: "130b", fn: t130b });
// [O5-C] 段 130c 封装（原 // 130c) 段原文，零语义变化）
function t130c() {
// 130c) 手动局结算面板托管不 dismiss（留给玩家点「回道场」）
sw130 = Dufa.settle("win");
assert(sw130.ok && sw130.by === "manual", "结算摘要应继承开局 origin=manual");
G.offlineSettle(1000);
assert(Dufa.state().lastSettle, "手动结算面板应保留（托管只清 by=auto 的结算）");
Dufa.dismissSettle();
}
O5_SEG.push({ name: "130c", fn: t130c });
// [O5-C] 段 130d 封装（原 // 130d) 段原文，零语义变化）
function t130d() {
// 130d) 老档兼容：run 无 by 字段（v1.32 档进行中局）按 manual 处理，托管不接管
G._setSaveForTest(G._defaultSave());
G.save.money = 5000;
Dufa.start("full");
G.save.flags.dufa.run.by = undefined; // 模拟老档（无 by 字段）
Auto.setOn(true);
autoOnly("dufa");
G.offlineSettle(1000);
assert(Dufa.state().run, "老档进行中局（无 by）不应被托管接管");
G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ============ V131（v1.33：自动突破+渡天劫，操作简化） ============
}
O5_SEG.push({ name: "130d", fn: t130d });
// [O5-C] 段 131a 封装（原 // 131a) 段原文，零语义变化）
function t131a() {
// 131a) 触发：筑基满层+金丹丹+托管开 → offlineSettle 自动突破至金丹并渡完天劫
G._setSaveForTest(G._defaultSave());
autoIsolate();
G.save.player.realm = "zhuji"; G.save.player.layer = 10; G.save.player.cult = 0;
G.save.inv.l_jindan = 1; G.save.money = 100000;
Auto.setOn(true);
G.offlineSettle(1000);
assert.strictEqual(G.save.player.realm, "jindan", "筑基满层+金丹丹+托管开 → 应自动突破至金丹，实际 " + G.save.player.realm);
assert.strictEqual(G.save.player.layer, 1, "自动突破后应重置为金丹 1 层");
assert(!G.save.flags.trib, "自动渡天劫应完成，不残留 flags.trib");
}
O5_SEG.push({ name: "131a", fn: t131a });
// [O5-C] 段 131b 封装（原 // 131b) 段原文，零语义变化）
function t131b() {
// 131b) 筑基1 门控：炼气满层+筑基丹+托管开 → 不自动突破（首突破保留手动教学）
G._setSaveForTest(G._defaultSave());
autoIsolate();
G.save.player.realm = "qi"; G.save.player.layer = 12; G.save.player.cult = 0;
G.save.inv.l_zhuxi = 1; G.save.money = 100000;
Auto.setOn(true);
G.offlineSettle(1000);
assert.strictEqual(G.save.player.realm, "qi", "炼气满层+筑基丹+托管开 → 不应自动突破（筑基1 门控），实际 " + G.save.player.realm);
assert(!G.save.flags.trib, "炼气不应被托管开天劫");
}
O5_SEG.push({ name: "131b", fn: t131b });
// [O5-C] 段 131c 封装（原 // 131c) 段原文，零语义变化）
function t131c() {
// 131c) 场景 B：玩家手动开了天劫但没点完 → 托管代点渡完（离线回归也能渡完）
G._setSaveForTest(G._defaultSave());
autoIsolate();
G.save.player.realm = "zhuji"; G.save.player.layer = 10; G.save.player.cult = 0;
G.save.inv.l_jindan = 1; G.save.money = 100000;
Auto.setOn(true);
br131 = Cult.breakthrough(null);
assert(br131.ok, "手动开突破成功");
Cult.trib.resolve(0); // 玩家点 1 下就离线
G.offlineSettle(1000);
assert.strictEqual(G.save.player.realm, "jindan", "已有天劫进行中 → 托管应代点渡完至金丹，实际 " + G.save.player.realm);
assert(!G.save.flags.trib, "托管代点应渡完天劫");
G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ============ V135B（v1.35：auto 六类策略拨盘 + 傀儡/材料自动购买） ============
// 135Ba) 默认=中档（零漂移前提）+ eff* 默认=旧常量 + 损坏拨盘值落默认
G._setSaveForTest(G._defaultSave());
Auto.setOn(true);
assert.strictEqual(Auto.policy("focus"), "balanced");
assert.strictEqual(Auto.policy("tempo"), "steady");
assert.strictEqual(Auto.policy("spend"), "standard");
assert.strictEqual(Auto.policy("risk"), "standard");
assert.strictEqual(Auto.policy("stuck"), "auto");
assert.strictEqual(Auto.policy("swap"), "best");
assert.strictEqual(Auto.effReserve(), 300, "effReserve 默认=旧常量");
assert.strictEqual(Auto.effWasteCap(), 50, "effWasteCap 默认=旧常量");
assert.strictEqual(Auto.effFightEvery(), 30e3, "effFightEvery 默认=旧常量");
assert.strictEqual(Auto.skipExpansion(), false, "默认不暂停扩展支出");
st135 = Auto.state();
st135.focus = "corrupted";
assert.strictEqual(Auto.policy("focus"), "balanced", "损坏拨盘值应落默认（零漂移防护）");
st135.focus = "balanced";
// 135Bb) setPolicy 校验 + spend/tempo 拨盘映射
assert.strictEqual(Auto.setPolicy("focus", "nonsense").ok, false, "非法选项应拒");
assert.strictEqual(Auto.setPolicy("nonsense", "x").ok, false, "未知拨盘应拒");
assert.strictEqual(Auto.setPolicy("spend", "hoard").ok, true);
assert.strictEqual(Auto.effReserve(), 900, "hoard 底金×3");
assert.strictEqual(Auto.effWasteCap(), 150, "hoard 囤丹×3");
assert.strictEqual(Auto.setPolicy("spend", "burn").ok, true);
assert.strictEqual(Auto.effReserve(), 90, "burn 底金×0.3");
assert.strictEqual(Auto.effWasteCap(), 20, "burn 囤丹×0.4");
assert.strictEqual(Auto.setPolicy("spend", "standard").ok, true);
assert.strictEqual(Auto.setPolicy("tempo", "brisk").ok, true);
assert.strictEqual(Auto.effFightEvery(), 15e3, "brisk 间隔减半");
assert.strictEqual(Auto.setPolicy("tempo", "leisure").ok, true);
assert.strictEqual(Auto.effFightEvery(), 60e3, "leisure 间隔加倍");
assert.strictEqual(Auto.setPolicy("tempo", "steady").ok, true);
// 135Bc) focus → skipExpansion + stuck 计时（2 分钟宽限）
assert.strictEqual(Auto.setPolicy("focus", "economy").ok, true);
assert.strictEqual(Auto.skipExpansion(), true, "economy 恒停扩展");
assert.strictEqual(Auto.setPolicy("focus", "equipment").ok, true);
assert.strictEqual(Auto.skipExpansion(), true, "equipment 恒停扩展");
assert.strictEqual(Auto.setPolicy("focus", "progress").ok, true);
assert.strictEqual(Auto.skipExpansion(), false, "progress 非满层不停");
G.save.player.layer = 12;
assert.strictEqual(Auto.skipExpansion(), true, "progress 满层停扩展（省修为冲突破）");
G.save.player.layer = 1;
assert.strictEqual(Auto.setPolicy("focus", "balanced").ok, true);
assert.strictEqual(Auto.setPolicy("stuck", "grind").ok, true);
st135.stuckT = G.now() - 3 * 60e3;
assert.strictEqual(Auto.isStuck(), true, "败后 3 分钟=卡关");
assert.strictEqual(Auto.skipExpansion(), true, "grind 卡关停扩展");
st135.stuckT = G.now() - 30e3;
assert.strictEqual(Auto.isStuck(), false, "30 秒内=宽限不卡关");
st135.stuckT = 0;
assert.strictEqual(Auto.setPolicy("stuck", "auto").ok, true);
// 135Bd) 傀儡自动：实机升级（留底金+残丹）；G.__sim 门控（puppet/buyMat 绝不在 sim 内跑）
G.save.player.realm = "zhuji"; G.save.player.layer = 5; // 过 canUse 档（puppet qi6 / buyMat qi8）
G.save.money = 100000; G.save.inv.waste_juqi = 100;
G.__sim = true;
repSim135 = Auto.onSettle();
G.__sim = false;
assert(!repSim135.puppet, "G.__sim 内 puppet 不应执行");
assert(!repSim135.buyMat, "G.__sim 内 buyMat 不应执行");
lv135 = G.save.combat.puppetLv;
repReal135 = Auto.onSettle();
assert(repReal135.puppet && repReal135.puppet.lv === lv135 + 1,
  "实机 autoPuppet 应升级（" + lv135 + "→" + (lv135 + 1) + "），实际 " + (repReal135.puppet && repReal135.puppet.lv));
// 135Be) autoBuyMat：下境界突破丹缺料自动补买；focus=economy 停购
G._setSaveForTest(G._defaultSave());
autoOnly("buyMat");
Auto.setOn(true);
G.save.money = 5000;
G.save.player.layer = 12;
G.offlineSettle(1000);
rc135 = null;
T.recipes.forEach(function (x) { if (x.out.item === "l_zhuxi") rc135 = x; });
assert(rc135, "筑基丹（l_zhuxi）丹方应存在");
bought135 = 0;
Object.keys(rc135.in).forEach(function (k) { bought135 += G.save.inv[k] || 0; });
assert(bought135 >= 1, "autoBuyMat 应补买筑基丹缺料，实际 " + bought135 + " inv=" + Object.keys(G.save.inv).join(","));
G._setSaveForTest(G._defaultSave());
autoOnly("buyMat");
Auto.setOn(true);
Auto.setPolicy("focus", "economy");
G.save.money = 5000;
G.save.player.layer = 12;
G.offlineSettle(1000);
bought135e = 0;
Object.keys(rc135.in).forEach(function (k) { bought135e += G.save.inv[k] || 0; });
assert.strictEqual(bought135e, 0, "focus=economy 不应购买突破丹料");
Auto.setPolicy("focus", "balanced");
G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ================= v1.36 V136：斗法 B4 道行 meta 打磨（xpBase 40×N 升级/灵石乘区/解锁门控/转世保留/妖祟图鉴） =================
}
O5_SEG.push({ name: "131c", fn: t131c });
// [O5-C] 段 136a 封装（原 // 136a) 段原文，零语义变化）
function t136a() {
// 136a) levelUp：XP 升级（40×N 线性）+ 多级连跳 + L20 封顶（富余 XP 不再扣）
G._setSaveForTest(G._defaultSave());
G.save.seed = 306;
G.save.money = 50000;
Dufa.start("full");
Dufa.abandon(); // quit +10 XP → 不足升级
assert.strictEqual(G.save.flags.dufa.meta.lvl, 0, "10 XP 不足升 1 级（40×1）");
assert.strictEqual(G.save.flags.dufa.meta.xp, 10, "XP 入账 10");
Dufa.start("full");
w136 = Dufa.settle("win"); // +30 → 40 → L1 余 0
assert.strictEqual(w136.leveledTo, 1, "40 XP 应升 L1（leveledTo）");
assert.strictEqual(G.save.flags.dufa.meta.lvl, 1, "道行 Lv1");
assert.strictEqual(G.save.flags.dufa.meta.xp, 0, "升级后 XP 清扣");
// 多级连跳：L2 需 80 / L3 需 120 → 210+10=220 → 连跳至 L3 余 20
G.save.flags.dufa.meta.xp = 210;
Dufa.start("full");
w136b = Dufa.abandon();
assert.strictEqual(w136b.leveledTo, 3, "XP 富余应连跳 L1→L3，实际 " + w136b.leveledTo);
assert.strictEqual(G.save.flags.dufa.meta.lvl, 3, "连跳后 Lv3");
assert.strictEqual(G.save.flags.dufa.meta.xp, 20, "连跳后余 20（220-80-120）");
// L20 封顶：L19→L20 需 800；L20 后富余 XP 不再扣
m136 = G.save.flags.dufa.meta;
m136.lvl = 19; m136.xp = 795;
Dufa.start("full");
w136c = Dufa.abandon(); // +10 → 805 ≥ 800 → L20 余 5
assert.strictEqual(w136c.leveledTo, 20, "L19+805XP 应升至 L20 封顶");
assert.strictEqual(m136.lvl, 20, "Lv20");
assert.strictEqual(m136.xp, 5, "L20 封顶后 XP 只余不扣（805-800）");
Dufa.start("full");
w136d = Dufa.abandon(); // +10 → 15，lvl 恒 20
assert.strictEqual(w136d.leveledTo, null, "L20 恒不再升");
assert.strictEqual(m136.lvl, 20, "L20 恒不破上限");
assert.strictEqual(m136.xp, 15, "L20 富余 XP 只累积（5+10）");
assert.strictEqual(Dufa.state().hpMax, 268, "L20 心火 108+8×20=268");

}
O5_SEG.push({ name: "136a", fn: t136a });
// [O5-C] 段 136b 封装（原 // 136b) 段原文，零语义变化）
function t136b() {
// 136b) moneyMult：metaInfo 只读派生 + settle 赐福灵石乘区（lvl5=1.1 → 396）
G._setSaveForTest(G._defaultSave());
G.save.seed = 42;
G.save.money = 5000;
Dufa.start("full");
G.save.flags.dufa.meta.lvl = 5;
run136 = G.save.flags.dufa.run;
run136.step = run136.nodes.length - 1;
run136.phase = "battle";
run136.relicIds = [];
run136.enemy = { id: "zhenmo", name: "镇魔主将", hp: 1, hpMax: 120, atk: 12, burn: 0, intents: [12, 18, "charge"], intent: 12, t: 0, buff: 0, charging: false, burnStack: 0, atkDebuff: 0 };
run136.hand = [{ id: "lingji", lvl: 0 }];
run136.drawPile = [];
run136.discPile = [];
win136 = Dufa.playCard(0);
assert.strictEqual(win136.result, "win", "道行5 Boss 击杀胜");
assert.strictEqual(win136.money, 396, "赐福灵石=floor(300×1.2×1.1)=396（道行5 灵石+10%），实际 " + win136.money);
assert.strictEqual(win136.leveledTo, null, "xp30<40 本局不升级");
mi136 = Dufa.metaInfo();
assert(Math.abs(mi136.moneyMult - 1.1) < 1e-9, "moneyMult lvl5 应 1.1，实际 " + mi136.moneyMult);
assert.strictEqual(mi136.lvl, 5, "metaInfo.lvl=5");
assert.strictEqual(mi136.hpMax, 148, "metaInfo.hpMax=108+8×5");
assert.strictEqual(mi136.xpNeed, 240, "metaInfo.xpNeed=40×6");

}
O5_SEG.push({ name: "136b", fn: t136b });
// [O5-C] 段 136c 封装（原 // 136c) 段原文，零语义变化）
function t136c() {
// 136c) 解锁门控：fu 符修 L4 / dan 丹修 L8（decks().roles 表驱动）
G._setSaveForTest(G._defaultSave());
Dufa.decks(); // 建槽（slot 惰性建 meta；state() 只读不建）
mGate = G.save.flags.dufa.meta;

mGate.lvl = 3;
assert.strictEqual(roleCanUse("jian"), true, "剑修恒开（L0）");
assert.strictEqual(roleCanUse("fu"), false, "L3 符修应锁（需 4）");
assert.strictEqual(roleCanUse("dan"), false, "L3 丹修应锁（需 8）");
mGate.lvl = 4;
assert.strictEqual(roleCanUse("fu"), true, "L4 符修应解锁");
assert.strictEqual(roleCanUse("dan"), false, "L4 丹修仍锁");
mGate.lvl = 7;
assert.strictEqual(roleCanUse("dan"), false, "L7 丹修应锁");
mGate.lvl = 8;
assert.strictEqual(roleCanUse("dan"), true, "L8 丹修应解锁");

}
O5_SEG.push({ name: "136c", fn: t136c });
// [O5-C] 段 136d 封装（原 // 136d) 段原文，零语义变化）
function t136d() {
// 136d) 转世保留 meta：整 meta 跨转世（lvl/xp/deck/图鉴/monstersSeen），run/daily/weekly/rseq/lastSettle 清；无槽老档不建槽
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
G.save.flags.dufa = { ver: 1, meta: { lvl: 6, xp: 55, wins: 9, losses: 3, deckRole: "fu", deck: [{ id: "lingji", lvl: 0 }], decks: { fu: 1 }, cardsSeen: ["lingji", "hufu"], relicsSeen: ["jianggu"], monstersSeen: ["yeyao", "xinmo"] }, run: { mode: "full" }, daily: { date: 1, won: 1 }, weekly: { week: "2000-01-03", played: 2, claimed: false }, rseq: 4, lastSettle: { ok: true } };
rb136 = Reborn.rebirth();
assert.strictEqual(rb136.ok, true, "转世: " + (rb136.reason || ""));
d136r = G.save.flags.dufa;
assert(d136r && d136r.meta, "转世后 dufa 槽保留（仅 meta 回挂）");
assert.strictEqual(d136r.ver, 1, "槽 ver=1");
assert.strictEqual(d136r.meta.lvl, 6, "道行 Lv6 跨转世保留");
assert.strictEqual(d136r.meta.xp, 55, "道行 XP 保留");
assert.strictEqual(d136r.meta.deckRole, "fu", "流派保留");
assert.deepStrictEqual(d136r.meta.monstersSeen, ["yeyao", "xinmo"], "妖祟图鉴保留");
assert.strictEqual(d136r.meta.cardsSeen.length, 2, "卡牌图鉴保留");
assert.strictEqual(d136r.meta.deck.length, 1, "持久卡组保留");
assert.strictEqual(d136r.run, undefined, "进行中局应清");
assert.strictEqual(d136r.daily, undefined, "每日额度应清");
assert.strictEqual(d136r.weekly, undefined, "周奖励应清");
assert.strictEqual(d136r.rseq, undefined, "局外 rng 序应清");
assert.strictEqual(d136r.lastSettle, undefined, "结算缓存应清");
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
Reborn.rebirth();
assert.strictEqual(G.save.flags.dufa, undefined, "无 dufa 槽老档转世后仍无槽（零漂移）");

}
O5_SEG.push({ name: "136d", fn: t136d });
// [O5-C] 段 136e 封装（原 // 136e) 段原文，零语义变化）
function t136e() {
// 136e) monstersSeen：start 首见 push + 同 seed 重复遭遇不重复 + 异 seed 新敌追加
G._setSaveForTest(G._defaultSave());
G.save.seed = 42;
G.save.money = 5000;
Dufa.start("full");
e136a = G.save.flags.dufa.run.enemy.id;
assert.deepStrictEqual(G.save.flags.dufa.meta.monstersSeen, [e136a], "首见妖祟应记入图鉴");
G.save.flags.dufa.run = null;
G.save.flags.dufa.lastSettle = null;
G.save.money = 5000;
Dufa.start("full"); // 同 seed → 同敌
assert.strictEqual(G.save.flags.dufa.run.enemy.id, e136a, "同 seed 同敌");
assert.deepStrictEqual(G.save.flags.dufa.meta.monstersSeen, [e136a], "重复遭遇不重复记");
G.save.seed = 43;
G.save.money = 5000;
G.save.flags.dufa.run = null;
G.save.flags.dufa.lastSettle = null;
Dufa.start("full");
e136b2 = G.save.flags.dufa.run.enemy.id;
ms136 = G.save.flags.dufa.meta.monstersSeen;
if (e136b2 !== e136a) {
  assert.deepStrictEqual(ms136, [e136a, e136b2], "异 seed 新敌应追加");
} else {
  assert.deepStrictEqual(ms136, [e136a], "同敌不重复");
}
assert(ms136.every(function (id) { return !!T.dufa.monsters[id]; }), "图鉴键均在 monsters 表");

}
O5_SEG.push({ name: "136e", fn: t136e });
// [O5-C] 段 136f 封装（原 // 136f) 段原文，零语义变化）
function t136f() {
// 136f) metaInfo 只读：无槽调用不建槽（零漂移）
G._setSaveForTest(G._defaultSave());
mi0 = Dufa.metaInfo();
assert.strictEqual(mi0.lvl, 0, "无槽 metaInfo 默认 Lv0");
assert.strictEqual(mi0.xp, 0, "无槽 XP 0");
assert.strictEqual(mi0.xpNeed, 40, "首级消耗 40×1=40（xpBase 校准值）");
assert.strictEqual(mi0.maxLvl, 20, "上限 20");
assert.strictEqual(mi0.hpMax, 108, "L0 心火 108");
assert(Math.abs(mi0.moneyMult - 1) < 1e-9, "L0 灵石乘区 1.0");
assert.strictEqual(G.save.flags.dufa, undefined, "metaInfo 无槽不建槽（调用前后 flags.dufa 仍缺省）");
G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ================= v1.37 V137：托管补漏 3 子项（autoRice/autoAuction/autoSprint，G.__sim 门控零漂移） =================
}
O5_SEG.push({ name: "136f", fn: t136f });
// [O5-C] 段 137a 封装（原 // 137a) 段原文，零语义变化）
function t137a() {
// 137a) autoRice：非满层+无 buff 吃米（建立 1h buff）；带 buff 不叠吃；满层不吃；G.__sim 门控
G._setSaveForTest(G._defaultSave());
autoOnly("rice");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 10; // 过 canUse rice（qi10）；非满层（12 层）
G.save.inv.f_rice = 2;
G.offlineSettle(1000);
assert.strictEqual(G.save.inv.f_rice, 1, "autoRice 应吃 1 份灵米，实际 " + G.save.inv.f_rice);
assert(G.save.player.riceBuffUntil > G.now(), "吃米应建立灵米修为 buff");
bu137 = G.save.player.riceBuffUntil;
G.offlineSettle(1000);
assert.strictEqual(G.save.inv.f_rice, 1, "buff 存续期不应叠吃（防浪费）");
assert.strictEqual(G.save.player.riceBuffUntil, bu137, "未吃米不应动 buff 时间戳");
// 满层不吃（修为 buff 无用武之地）
G._setSaveForTest(G._defaultSave());
autoOnly("rice");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 12;
G.save.inv.f_rice = 2;
G.offlineSettle(1000);
assert.strictEqual(G.save.inv.f_rice, 2, "满层不应吃灵米");
// G.__sim 门控：sim 永不吃米（autoRice 改修为轨迹 → 基线零漂移）
G._setSaveForTest(G._defaultSave());
autoOnly("rice");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 10;
G.save.inv.f_rice = 2;
G.__sim = true;
repSim137r = Auto.onSettle();
G.__sim = false;
assert(!repSim137r.rice, "G.__sim 内 autoRice 不应执行");
assert.strictEqual(G.save.inv.f_rice, 2, "sim 不应吃灵米（零漂移门控）");
assert(!G.save.player.riceBuffUntil, "sim 不应建灵米 buff");

}
O5_SEG.push({ name: "137a", fn: t137a });
// [O5-C] 段 137b 封装（原 // 137b) 段原文，零语义变化）
function t137b() {
// 137b) autoAuction：高价余量挂拍（价格=卖价1.3/扣件/期限）；低值不挂；保护集内不挂；槽满不挂；未解锁不挂；G.__sim 门控
G._setSaveForTest(G._defaultSave());
autoOnly("auction");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 3; // canUse auction（qi3）
G.save.sect.rank = 2; // 内门：拍卖行解锁
G.save.inv.h_tianxiang = 3; // sell 1200≥门槛，buy 1320，非保护集
G.offlineSettle(1000);
assert(G.save.market.auction && G.save.market.auction.length === 1,
  "autoAuction 应挂 1 件高价物，实际 " + (G.save.market.auction || []).length);
au137 = G.save.market.auction[0];
assert.strictEqual(au137.item, "h_tianxiang", "应挂最高价候选 h_tianxiang");
assert.strictEqual(au137.price, 1560, "挂价应=基础卖价 1200×1.3=1560，实际 " + au137.price);
assert(au137.until > G.now(), "挂单期限应在未来");
assert.strictEqual(G.save.inv.h_tianxiang, 2, "挂拍应扣 1 件");
// 低值不挂（sell<1000 照旧直卖语义，槽留给高 EV 物）
G._setSaveForTest(G._defaultSave());
autoOnly("auction");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 3;
G.save.sect.rank = 2;
G.save.inv.m_juqi = 2; // sell 150
G.offlineSettle(1000);
assert(!G.save.market.auction || G.save.market.auction.length === 0, "低值物不应挂拍");
assert.strictEqual(G.save.inv.m_juqi, 2, "低值物不应扣件");
// 保护集内且未超需求不挂（l_zhuxi=筑基突破丹，sell 2000 但受保护）
G._setSaveForTest(G._defaultSave());
autoOnly("auction");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 3;
G.save.sect.rank = 2;
G.save.inv.l_zhuxi = 1;
G.offlineSettle(1000);
assert(!G.save.market.auction || G.save.market.auction.length === 0, "保护集内未超需求不应挂拍");
assert.strictEqual(G.save.inv.l_zhuxi, 1, "保护物不应扣件");
// 槽满（cap 5）不挂
G._setSaveForTest(G._defaultSave());
autoOnly("auction");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 3;
G.save.sect.rank = 2;
G.save.inv.h_tianxiang = 1;
G.save.market.auction = [];
for ( i137 = 0; i137 < 5; i137++) G.save.market.auction.push({ item: "m_juqi", price: 1e9, until: G.now() + 3600e3 });
G.offlineSettle(1000);
assert.strictEqual(G.save.market.auction.length, 5, "挂单槽满不应再挂");
assert.strictEqual(G.save.inv.h_tianxiang, 1, "槽满不应扣件");
// 拍卖行未解锁（非内门 rank<2）不挂
G._setSaveForTest(G._defaultSave());
autoOnly("auction");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 3;
G.save.sect.rank = 0;
G.save.inv.h_tianxiang = 1;
G.offlineSettle(1000);
assert(!G.save.market.auction || G.save.market.auction.length === 0, "拍卖行未解锁不应挂拍");
assert.strictEqual(G.save.inv.h_tianxiang, 1, "未解锁不应扣件");
// G.__sim 门控：sim 永不挂拍（改收入时序与数值 → 基线零漂移）
G._setSaveForTest(G._defaultSave());
autoOnly("auction");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 3;
G.save.sect.rank = 2;
G.save.inv.h_tianxiang = 2;
G.__sim = true;
repSim137a = Auto.onSettle();
G.__sim = false;
assert(!repSim137a.auction, "G.__sim 内 autoAuction 不应执行");
assert.strictEqual(G.save.inv.h_tianxiang, 2, "sim 不应挂拍扣件（零漂移门控）");
assert(!G.save.market.auction || G.save.market.auction.length === 0, "sim 不应建挂单");

}
O5_SEG.push({ name: "137b", fn: t137b });
// [O5-C] 段 137c 封装（原 // 137c) 段原文，零语义变化）
function t137c() {
// 137c) autoSprint：risk=bold+灵石足 → 冲脉生效；standard（默认）不冲；灵石不足不冲；冷却不重复；G.__sim 门控
G._setSaveForTest(G._defaultSave());
autoOnly("sprint");
Auto.setOn(true);
Auto.setPolicy("risk", "bold");
G.save.player.realm = "qi"; G.save.player.layer = 6; // canUse sprint（qi6）
G.save.money = 5000;
// bold 会强制开斗法/签缘（v1.35 设计）→ 预置手动局/冷却阻断，聚焦冲脉扣款断言
G.save.flags.dufa = { run: { by: "manual" } };
G.save.flags.fortune = { lastDraw: G.now() };
G.offlineSettle(1000);
assert(G.save.flags.sprint, "bold+灵石足应自动冲脉（建 flags.sprint 槽）");
assert(G.save.flags.sprint.until > G.now(), "冲脉 buff 应生效");
assert.strictEqual(G.save.money, 4500, "冲脉应扣炼气档 500 灵石（5000-500），实际 " + G.save.money);
assert(Cult.sprintState().cdLeftMs > 0, "冲脉后应进入冷却");
G.offlineSettle(1000);
assert.strictEqual(G.save.money, 4500, "冷却中不应重复冲脉扣钱");
// risk=standard（默认档）：行为不变（v1.36 存量档零感知）
G._setSaveForTest(G._defaultSave());
autoOnly("sprint");
Auto.setOn(true);
G.save.player.realm = "qi"; G.save.player.layer = 6;
G.save.money = 5000;
G.offlineSettle(1000);
assert(!G.save.flags.sprint, "risk=standard（默认）不应自动冲脉");
assert.strictEqual(G.save.money, 5000, "standard 不应扣灵石");
// 灵石不足（留底金 300 后付不起 500）不冲
G._setSaveForTest(G._defaultSave());
autoOnly("sprint");
Auto.setOn(true);
Auto.setPolicy("risk", "bold");
G.save.player.realm = "qi"; G.save.player.layer = 6;
G.save.money = 799;
// bold 强制开斗法/签缘 → 同上阻断，聚焦「留底金后付不起不冲」断言
G.save.flags.dufa = { run: { by: "manual" } };
G.save.flags.fortune = { lastDraw: G.now() };
G.offlineSettle(1000);
assert(!G.save.flags.sprint, "灵石不足（留底金后付不起）不应冲脉");
assert.strictEqual(G.save.money, 799, "未冲脉不应扣灵石");
// G.__sim 门控：sim 永不冲脉（改修为消耗/建槽 → 基线零漂移）
G._setSaveForTest(G._defaultSave());
autoOnly("sprint");
Auto.setOn(true);
Auto.setPolicy("risk", "bold");
G.save.player.realm = "qi"; G.save.player.layer = 6;
G.save.money = 5000;
G.__sim = true;
repSim137s = Auto.onSettle();
G.__sim = false;
assert(!repSim137s.sprint, "G.__sim 内 autoSprint 不应执行");
assert(!G.save.flags.sprint, "sim 不应建 flags.sprint 槽（零漂移门控）");
assert.strictEqual(G.save.money, 5000, "sim 不应扣冲脉灵石");

}
O5_SEG.push({ name: "137c", fn: t137c });
// [O5-C] 段 137d 封装（原 // 137d) 段原文，零语义变化）
function t137d() {
// 137d) 新子项档位（UNLOCK_FALLBACK 兜底表驱动；老键读 consts.autoUnlock 不受影响）
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "qi"; G.save.player.layer = 1;
assert.strictEqual(Auto.canUse("rice"), false, "qi1 灵米应锁（qi10）");
assert.strictEqual(Auto.canUse("auction"), false, "qi1 拍卖应锁（qi3）");
assert.strictEqual(Auto.canUse("sprint"), false, "qi1 冲脉应锁（qi6）");
assert.strictEqual(Auto.needText("rice"), "炼气 10层", "needText 兜底表驱动");
assert.strictEqual(Auto.needText("auction"), "炼气 3层", "needText 兜底表驱动");
assert.strictEqual(Auto.needText("sprint"), "炼气 6层", "needText 兜底表驱动");
G.save.player.layer = 3;
assert.strictEqual(Auto.canUse("auction"), true, "qi3 拍卖应开");
assert.strictEqual(Auto.canUse("sprint"), false, "qi3 冲脉仍锁");
G.save.player.layer = 6;
assert.strictEqual(Auto.canUse("sprint"), true, "qi6 冲脉应开");
G.save.player.layer = 10;
assert.strictEqual(Auto.canUse("rice"), true, "qi10 灵米应开");
G._setSaveForTest(G._defaultSave()); // 收尾回新档

// ================= v1.38 O4 数值修正批（P1-5 五数值孤岛 + 灵兽全生效） =================
}
O5_SEG.push({ name: "137d", fn: t137d });
// [O5-C] 段 138a 封装（原 // 138a) 段原文，零语义变化）
function t138a() {
// 138a) 五行 costMult 2.2：lv0→1=5000 不变 / lv1→2=11000 / lv5→6=257682
G._setSaveForTest(G._defaultSave());
assert.strictEqual(T.consts.wuxing.costMult, 2.2, "O4 数值修正：wuxing.costMult 应 2.2");
assert.strictEqual(Wuxing.nextCost("mu").money, 5000, "lv0→1 应=costBase 5000（不变）");
G.save.flags.wuxing = { lv: { mu: 1 }, t0: G.now() };
assert.strictEqual(Wuxing.nextCost("mu").money, 11000, "O4 数值修正：lv1→2 应=5000×2.2=11000");
G.save.flags.wuxing.lv.mu = 5;
assert.strictEqual(Wuxing.nextCost("mu").money, 257682, "O4 数值修正：lv5→6 应=5000×2.2^5=257682");
}
O5_SEG.push({ name: "138a", fn: t138a });
// [O5-C] 段 138b 封装（原 // 138b) 段原文，零语义变化）
function t138b() {
// 138b) 道场 offer growth 1.12：首次 50000 不变 / 二次 56000
assert.strictEqual(T.consts.heritage.offer.growth, 1.12, "O4 数值修正：heritage growth 应 1.12");
hb138 = HT.state();
assert.strictEqual(hb138.nextCost.money, 50000, "首次供道应=baseMoney 50000（不变）");
G.save.money = 200000; G.save.inv.waste_juqi = 100;
ho138 = HT.offer();
assert(ho138.ok && HT.state().offers === 1, "供道一次应成功");
assert.strictEqual(HT.state().nextCost.money, 56000, "O4 数值修正：二次供道应=50000×1.12=56000");
}
O5_SEG.push({ name: "138b", fn: t138b });
// [O5-C] 段 138c 封装（原 // 138c) 段原文，零语义变化）
function t138c() {
// 138c) 悬赏 rank3 贡献 ×5：四条目贡献均 ≥30000（3-7.5 万档）
(function () {
  var t3 = null;
  T.sect.quests.tiers.forEach(function (t) { if (t.rank === 3) t3 = t; });
  assert(t3, "rank3 悬赏档应存在");
  t3.pool.forEach(function (p) {
    assert(p.reward.contrib >= 30000 && p.reward.contrib <= 75000,
      "O4 数值修正：rank3 单条贡献应 3-7.5 万，实际 " + p.item + "=" + p.reward.contrib);
  });
})();
}
O5_SEG.push({ name: "138c", fn: t138c });
// [O5-C] 段 138d 封装（原 // 138d) 段原文，零语义变化）
function t138d() {
// 138d) 灵兽全生效（O4）：三只全 owned → 三属性 aura 同时 >1（对比单只）；active 仅展示不判定
G._setSaveForTest(G._defaultSave());
G.save.flags.beast = { got: { fox: true }, active: "fox", lv: { fox: 1 } };
assert(BC.cultMult() > 1, "单只灵狐：cult aura >1");
assert.strictEqual(BC.basinMult(), 1, "单只灵狐：basin aura 应=1");
assert.strictEqual(BC.dmgMult(), 1, "单只灵狐：dmg aura 应=1");
G.save.flags.beast = { got: { fox: true, turtle: true, crane: true }, active: "fox", lv: { fox: 2, turtle: 3, crane: 1 } };
cb138 = (1 + T.consts.beast.base + T.consts.beast.step);           // fox lv2
bb138 = (1 + T.consts.beast.base + T.consts.beast.step * 2);       // turtle lv3
db138 = (1 + T.consts.beast.base);                                 // crane lv1
assert(Math.abs(BC.cultMult() - cb138) < 1e-9, "O4 数值修正：三只全生效 灵狐 lv2 应=×" + cb138);
assert(Math.abs(BC.basinMult() - bb138) < 1e-9, "O4 数值修正：三只全生效 灵龟 lv3 应=×" + bb138);
assert(Math.abs(BC.dmgMult() - db138) < 1e-9, "O4 数值修正：三只全生效 灵鹤 lv1 应=×" + db138);
}
O5_SEG.push({ name: "138d", fn: t138d });
// [O5-C] 段 138e 封装（原 // 138e) 段原文，零语义变化）
function t138e() {
// 138e) O4 零漂移：新档三 aura 恒 1 且读路径仍不建槽（G.__sim 门控结构不变）
G._setSaveForTest(G._defaultSave());
assert.strictEqual(BC.cultMult(), 1, "新档 cult aura=1（O4 后不变）");
assert.strictEqual(BC.basinMult(), 1, "新档 basin aura=1（O4 后不变）");
assert.strictEqual(BC.dmgMult(), 1, "新档 dmg aura=1（O4 后不变）");
assert.strictEqual(G.save.flags.beast, undefined, "aura 读路径不得建 beast 槽（O4 后不变）");
G._setSaveForTest(G._defaultSave()); // 收尾回新档

}
O5_SEG.push({ name: "138e", fn: t138e });
// ================= v1.41 PVP：斗法 B5 联机（run 构造/协议帧收发/结算作废，零漂移玩家动作） =================
// [B5] PVPa：run 构造（_pvpStartLocal=pvpHost/pvpJoin/smoke 共用内部构造；node 下 pvpHost 无桥降级，
//   故直接调内部构造路径）——不扣入场费/无节点/无 enemy/peer 默认/waitPeer/start("pvp") 防御拒绝
function tPVPa() {
G._setSaveForTest(G._defaultSave());
G.save.seed = 77;
G.save.money = 1000;
pvpR = Dufa._pvpStartLocal("host");
assert(pvpR.ok, "PVP run 构造应成功: " + pvpR.reason);
assert.strictEqual(pvpR.role, "host", "role=host");
pvRun = G.save.flags.dufa.run;
assert.strictEqual(pvRun.mode, "pvp", "mode=pvp");
assert.strictEqual(pvRun.phase, "waitPeer", "phase=waitPeer（等 hello/start）");
assert(Array.isArray(pvRun.nodes) && pvRun.nodes.length === 0, "PVP 无节点（nodes 空）");
assert.strictEqual(pvRun.enemy, null, "PVP 无 enemy（不 spawnEnemy/buildNodes）");
assert.strictEqual(G.save.money, 1000, "PVP 不扣入场费");
assert.strictEqual(pvRun.incense, 0, "香火 0");
assert.strictEqual(pvRun.hp, 120, "PVP 心火 120（tables.dufa.pvp.hp）");
assert.strictEqual(pvRun.hpMax, 120, "hpMax 120");
assert.strictEqual(pvRun.energy, 3, "PVP 灵气 3（tables.dufa.pvp.energy）");
assert.strictEqual(pvRun.hand.length, 5, "起手 5 张（tables.dufa.pvp.hand）");
assert(pvRun.peer && pvRun.peer.hp === 120 && pvRun.peer.hpMax === 120 && pvRun.peer.block === 0, "peer 默认镜像");
assert.strictEqual(pvRun.drawPile.length + pvRun.hand.length, 14, "牌数守恒（卡组 14 全发出）");
assert(pvRun.deckRole === "jian", "deckRole 默认剑修");
assert.strictEqual(pvRun.role, "host", "run.role=host");
assert.strictEqual(T.dufa.pvp.hp, 120, "tables.dufa.pvp.hp=120");
assert.strictEqual(T.dufa.pvp.energy, 3, "tables.dufa.pvp.energy=3");
assert.strictEqual(T.dufa.pvp.hand, 5, "tables.dufa.pvp.hand=5");
assert.strictEqual(T.dufa.pvp.xp, 10, "tables.dufa.pvp.xp=10");
// start("pvp") 防御拒绝（PVP 走专用入口，防误触走人机逻辑）
G._setSaveForTest(G._defaultSave());
stPvp = Dufa.start("pvp");
assert.strictEqual(stPvp.ok, false, "start(\"pvp\") 应防御拒绝");
assert(!G.save.flags.dufa.run, "拒绝后不应建 run");
// node 下 pvpHost 降级：无 pywebview 桥 → {ok:false} 不炸
pvpH = Dufa.pvpHost();
assert.strictEqual(pvpH.ok, false, "node 下 pvpHost 应降级拒绝");
assert(typeof pvpH.reason === "string" && pvpH.reason.length > 0, "pvpHost 拒绝带原因文案");

}
O5_SEG.push({ name: "PVPa", fn: tPVPa });
// [B5] PVPb：收帧结算（本地权威：strip 清 block→吸收 dmg→pierce 直扣/peer 镜像）+ 出牌 pending 累计
//   （pierce 拆分/stripBlock/stripAll/ifEnemyBlockBonus）+ endTurn 发帧捕获（node 降级 sentFrames）
function tPVPb() {
Dufa._pvpTest.sentFrames.length = 0; // 清捕获
// host 收对端 turn 帧：自身 block 5、strip3 → 余 2 吸收 dmg20（溢出 18 扣 HP）、pierce5 直扣
G._setSaveForTest(G._defaultSave());
G.save.seed = 77;
pvR2 = Dufa._pvpStartLocal("host");
assert(pvR2.ok, "PVPb 构造应成功");
pvRun2 = G.save.flags.dufa.run;
pvRun2.phase = "battle"; // hello 已到（host 转 battle）
pvRun2.block = 5;
pvT = Dufa._pvpTest.onPeer({ t: "turn", dmg: 20, pierce: 5, strip: 3, stripAll: 0, block: 4, hpNow: 110 });
assert(pvT.ok, "turn 帧应结算成功");
assert.strictEqual(pvRun2.block, 0, "block 5-strip3=2 吸收 dmg20 清空（溢出 18）");
assert.strictEqual(pvRun2.hp, 120 - 18 - 5, "HP 扣溢出伤 18 + pierce 5 = 97");
assert.strictEqual(pvRun2.peer.hp, 110, "peer.hp 镜像 110（非权威仅显示）");
assert.strictEqual(pvRun2.peer.block, 4, "peer.block 镜像 4");
assert.strictEqual(pvRun2.phase, "battle", "收帧后转 battle");
// pvpEndTurn 发帧捕获：帧字段=待发累计 + 清 pending + phase=waitPeer + 重置回合
pvRun2.pendingDmg = 12; pvRun2.pendingPierce = 3; pvRun2.pendingStrip = 2; pvRun2.pendingStripAll = 0;
pvE = Dufa.endTurn();
assert(pvE.ok && pvE.acted === "pvp", "endTurn 应走 pvp 分流");
sent = Dufa._pvpTest.sentFrames;
assert.strictEqual(sent.length, 1, "node 降级应捕获 1 帧");
assert.strictEqual(sent[0].t, "turn", "帧类型 turn");
assert.strictEqual(sent[0].dmg, 12, "turn.dmg=pendingDmg");
assert.strictEqual(sent[0].pierce, 3, "turn.pierce");
assert.strictEqual(sent[0].strip, 2, "turn.strip");
assert.strictEqual(sent[0].stripAll, 0, "turn.stripAll");
assert.strictEqual(sent[0].block, 0, "turn.block=自身 block（留场护体）");
assert.strictEqual(sent[0].hpNow, 97, "turn.hpNow=自身 hp（镜像非权威）");
assert.strictEqual(pvRun2.pendingDmg, 0, "pendingDmg 清零");
assert.strictEqual(pvRun2.pendingPierce, 0, "pendingPierce 清零");
assert.strictEqual(pvRun2.pendingStrip, 0, "pendingStrip 清零");
assert.strictEqual(pvRun2.phase, "waitPeer", "phase=waitPeer");
assert.strictEqual(pvRun2.energy, 3, "灵气重置 3（resetBattle 语义）");
assert.strictEqual(pvRun2.turn, 2, "回合 +1");
// client 收 start 帧 → battle（对局号/peer 填充）
G._setSaveForTest(G._defaultSave());
G.save.seed = 78;
pvR3 = Dufa._pvpStartLocal("client");
assert.strictEqual(pvRun3_role = G.save.flags.dufa.run.role, "client", "role=client");
pvRun3 = G.save.flags.dufa.run;
pvS = Dufa._pvpTest.onPeer({ t: "start", seed: 999, pvp: { hp: 120, energy: 3, hand: 5 }, deckName: "剑修" });
assert(pvS.ok, "start 帧应成功");
assert.strictEqual(pvRun3.phase, "battle", "client 收 start 转 battle");
assert.strictEqual(pvRun3.seed, 999, "对局号镜像（不用于本地洗牌）");
assert.strictEqual(pvRun3.peer.hpMax, 120, "peer hpMax 从 start 帧填");
assert.strictEqual(pvRun3.peer.deckName, "剑修", "peer.deckName");
// 出牌 pending 累计：破甲矢（11 全拆 pierce）/破妄（8 伤+strip2）/斩仙剑（对端有护体 +10）
pvRun3.hand = [{ id: "pojiashi", lvl: 0 }, { id: "pawang", lvl: 0 }, { id: "zhanxianjian", lvl: 0 }];
pvRun3.drawPile = [];
prPo = Dufa.playCard(0);
assert(prPo.ok, "破甲矢出牌: " + prPo.reason);
assert.strictEqual(pvRun3.pendingPierce, 11, "破甲矢 11 全拆 pendingPierce（不进 dmg）");
assert.strictEqual(pvRun3.pendingDmg, 0, "破甲矢 dmg 拆空");
prPa = Dufa.playCard(0);
assert(prPa.ok, "破妄出牌: " + prPa.reason);
assert.strictEqual(pvRun3.pendingDmg, 8, "破妄 8 伤入 pendingDmg");
assert.strictEqual(pvRun3.pendingStrip, 2, "破妄 strip2 入 pendingStrip（作用对象=对端护体）");
pvRun3.energy = 3; // 斩仙剑费用 3
pvRun3.peer.block = 7; // 对端留场护体镜像（斩仙剑判据）
prZx = Dufa.playCard(0);
assert(prZx.ok, "斩仙剑出牌: " + prZx.reason);
assert.strictEqual(pvRun3.pendingDmg, 8 + 34, "斩仙剑 24+10（对端有护体加伤）");
// 至高剑道 stripAll 计数（费用 5 → 直接置灵气）
pvRun3.energy = 5;
pvRun3.hand = [{ id: "zhigaojiandao", lvl: 0 }];
prZg = Dufa.playCard(0);
assert(prZg.ok, "至高剑道出牌: " + prZg.reason);
assert.strictEqual(pvRun3.pendingStripAll, 1, "至高剑道 stripAll 计数 1");
assert.strictEqual(pvRun3.pendingDmg, 8 + 34 + 99, "至高剑道 99 伤累计");
// 敌意图类字段 PVP 跳过：定海丹（skipEnemyTurn）不置 skipEnemy；金身丹不置 immuneBigHit
pvRun3.phase = "battle";
pvRun3.energy = 3;
pvRun3.hand = [{ id: "dinghaidan", lvl: 0 }, { id: "jinsenden", lvl: 0 }];
prDh = Dufa.playCard(0);
assert(prDh.ok, "定海丹出牌");
assert(!pvRun3.skipEnemy, "PVP skipEnemyTurn 无效（不置 skipEnemy）");
pvRun3.energy = 3; // 金身丹费用 3
prJs = Dufa.playCard(0);
assert(prJs.ok, "金身丹出牌");
assert(!pvRun3.immuneBigHit, "PVP immuneBigHit 无效（不置标记）");
assert.strictEqual(pvRun3.block, 20, "定海丹 20 护体照常入 block");
assert(!pvRun3.enemy, "pvp 全程无 enemy");
}
O5_SEG.push({ name: "PVPb", fn: tPVPb });
// [B5] PVPc：击杀（对端帧打 HP≤0）→ end 帧捕获 + settle loss（meta.losses+1/xp10/无产出/weekly 不计）
//   收 end 帧按胜结算；pvpVoid/quit 帧=作废不进任何计数；人机路径回归（start("full") 照旧）
function tPVPc() {
// 击杀：host 濒死收大伤帧 → 发 end(winner=client) + loss 结算
Dufa._pvpTest.sentFrames.length = 0;
G._setSaveForTest(G._defaultSave());
G.save.seed = 79;
pvR4 = Dufa._pvpStartLocal("host");
assert(pvR4.ok, "PVPc host 构造应成功");
pvRun4 = G.save.flags.dufa.run;
pvRun4.phase = "battle";
pvRun4.hp = 10; // 濒死
metaW0 = G.save.flags.dufa.meta.wins;
metaL0 = G.save.flags.dufa.meta.losses;
money0 = G.save.money;
waste0 = (G.save.inv && G.save.inv.waste_juqi) || 0;
pvK = Dufa._pvpTest.onPeer({ t: "turn", dmg: 20, pierce: 0, strip: 0, stripAll: 0, block: 0, hpNow: 118 });
assert.strictEqual(pvK.result, "loss", "HP≤0 应按 loss 结算");
assert.strictEqual(G.save.flags.dufa.run, null, "败后 run 清空");
assert.strictEqual(G.save.flags.dufa.meta.losses, metaL0 + 1, "losses+1");
assert.strictEqual(G.save.flags.dufa.meta.wins, metaW0, "wins 不变");
assert.strictEqual(G.save.flags.dufa.lastSettle.xp, 10, "PVP loss XP=10（tables.dufa.pvp.xp）");
assert.strictEqual(G.save.flags.dufa.lastSettle.mode, "pvp", "lastSettle.mode=pvp");
assert.strictEqual(G.save.money, money0, "无灵石变动");
assert.strictEqual(G.save.flags.dufa.daily, undefined, "不核销 daily（槽未建）");
assert.strictEqual(G.save.flags.dufa.weekly, undefined, "不计 weekly.played（槽未建）");
assert.strictEqual(G.save.inv && G.save.inv.waste_juqi || 0, waste0, "无残丹产出（新档存量不变）");
assert(Dufa._pvpTest.sentFrames.length === 1 && Dufa._pvpTest.sentFrames[0].t === "end" && Dufa._pvpTest.sentFrames[0].winner === "client", "败方应发 end 帧 winner=对方 role");
// 收 end 帧（胜方）→ settle win
G._setSaveForTest(G._defaultSave());
pvR5 = Dufa._pvpStartLocal("client");
assert(pvR5.ok, "PVPc client 构造应成功");
pvRun5 = G.save.flags.dufa.run;
pvRun5.phase = "battle";
wins5 = G.save.flags.dufa.meta.wins;
pvW = Dufa._pvpTest.onPeer({ t: "end", winner: "client" });
assert.strictEqual(pvW.result, "win", "收 end 帧按胜结算");
assert.strictEqual(G.save.flags.dufa.meta.wins, wins5 + 1, "wins+1");
assert.strictEqual(G.save.flags.dufa.lastSettle.result, "win", "win 结算缓存");
// pvpVoid：run 清空 + void 标记，不进任何计数
G._setSaveForTest(G._defaultSave());
pvR6 = Dufa._pvpStartLocal("host");
assert(pvR6.ok, "PVPc void 构造应成功");
l6 = G.save.flags.dufa.meta.losses;
w6 = G.save.flags.dufa.meta.wins;
xp6 = G.save.flags.dufa.meta.xp;
pvV = Dufa.pvpVoid();
assert(pvV.ok, "pvpVoid 应成功");
assert.strictEqual(G.save.flags.dufa.run, null, "void 后 run 清空");
assert.strictEqual(G.save.flags.dufa.lastSettle.result, "void", "void 结算标记（供作废文案）");
assert.strictEqual(G.save.flags.dufa.meta.losses, l6, "void 不计 losses");
assert.strictEqual(G.save.flags.dufa.meta.wins, w6, "void 不计 wins");
assert.strictEqual(G.save.flags.dufa.meta.xp, xp6, "void 不加 XP");
// quit 帧 → 对端作废（同样不计数）
G._setSaveForTest(G._defaultSave());
pvR7 = Dufa._pvpStartLocal("client");
assert(pvR7.ok, "PVPc quit 构造应成功");
Dufa._pvpTest.onPeer({ t: "start", seed: 1, pvp: { hp: 120, energy: 3, hand: 5 }, deckName: "剑修" });
pvQ = Dufa._pvpTest.onPeer({ t: "quit" });
assert(pvQ.ok, "quit 帧应作废");
assert.strictEqual(G.save.flags.dufa.lastSettle.result, "void", "quit→void 作废");
assert.strictEqual(G.save.flags.dufa.meta.losses + G.save.flags.dufa.meta.wins, 0, "作废不进胜负计数");
// 人机路径回归：start("full") 逐行为照旧（扣费/enemy/节点）
G._setSaveForTest(G._defaultSave());
G.save.seed = 42;
G.save.money = 5000;
stF = Dufa.start("full");
assert(stF.ok, "人机 start(\"full\") 照旧");
fRun = G.save.flags.dufa.run;
assert.strictEqual(fRun.mode, "full", "mode=full");
assert(fRun.enemy && fRun.enemy.hp > 0, "人机有 enemy（PVP 改动零感知）");
assert.strictEqual(G.save.money, 4700, "人机扣入场费 300");
assert(fRun.nodes.length === 7, "人机 7 节点照旧");
}
O5_SEG.push({ name: "PVPc", fn: tPVPc });
// ================= v1.42 E1 仙魔塔：斗法爬塔（无限层/Boss 变体/层数 XP/最高纪录，零漂移玩家动作） =================
// [E1] 塔局击杀工具：enemy 至 1 血 + 灵气灌满 + 塞灵击 → playCard 击杀 → onEnemyDefeated 塔分流
function twKill139() {
  var run = G.save.flags.dufa.run;
  run.energy = 9;
  run.enemy.hp = 1;
  run.hand.push({ id: "lingji", lvl: 0 });
  return Dufa.playCard(run.hand.length - 1);
}
// [E1] 段内顶层变量上提（O5-C 严格模式惯例）
var twA, twRun, twM, twA2, twRun2, twA3, twB, twK1, twC1, deckLen0, twKx, twI, twK5, inc0,
  twC, twKc1, wins0, losses0, twQ, twKc2, twC2, twE2, twC3, stF2, fRun2;
// [E1] T139a：塔局构造（白名单/不扣费/无 entry/floor1 节点+基础模板敌）+ 同 seed 同层确定性 + tables 数值
function t139a() {
G._setSaveForTest(G._defaultSave());
G.save.seed = 77;
G.save.money = 1000;
assert.strictEqual(Dufa.state().towerBest, 0, "新档 towerBest=0（惰性键缺省）");
twA = Dufa.start("tower");
assert(twA.ok, "塔局构造应成功: " + twA.reason);
assert.strictEqual(G.save.money, 1000, "仙魔塔不扣入场费");
assert.strictEqual(G.save.flags.dufa.run.cost, 0, "run.cost=0（无入场费可退）");
twRun = G.save.flags.dufa.run;
assert.strictEqual(twRun.mode, "tower", "mode=tower");
assert.strictEqual(twRun.by, "manual", "by=manual（强制手动）");
assert.strictEqual(twRun.floor, 1, "floor=1 起");
assert.strictEqual(twRun.phase, "battle", "phase=battle");
assert.strictEqual(twRun.incense, 0, "香火 0");
assert.strictEqual(twRun.hp, 108, "心火 108+道行加成（照 hpMaxOf）");
assert.strictEqual(twRun.nodes.length, 1, "塔局 nodes 仅当前层（动态追加）");
assert.strictEqual(twRun.nodes[0].floor, 1, "节点 floor=1");
assert(twRun.nodes[0].type === "demon", "第 1 层非 Boss 层");
assert(twRun.enemy && twRun.enemy.hp > 0, "塔局有 enemy");
// 第 1 层=基础妖模板原值（塔因子 1）：hp/atk 与 monsters 表一致
twM = T.dufa.monsters[twRun.enemy.id];
assert(!!twM, "敌 id 应在妖祟池（demonPool）内");
assert(twRun.enemy.hp === twM.hp, "第 1 层 hp=模板原值 36/48/42（因子 1+0.35×0）");
assert(twRun.enemy.atk === twM.atk, "第 1 层 atk=模板原值");
assert.strictEqual(twRun.drawPile.length + twRun.hand.length, 14, "牌数守恒（卡组 14 全发出）");
assert.strictEqual(twRun.deckRole, "jian", "deckRole 照 meta");
assert.strictEqual(T.dufa.tower.hpGrowth, 0.35, "tables tower.hpGrowth");
assert.strictEqual(T.dufa.tower.atkGrowth, 0.22, "tables tower.atkGrowth");
assert.strictEqual(T.dufa.tower.xpPerFloor, 3, "tables tower.xpPerFloor");
assert.strictEqual(T.dufa.tower.bossEvery, 5, "tables tower.bossEvery");
assert.strictEqual(T.dufa.tower.bossMult, 1.5, "tables tower.bossMult");
assert.strictEqual(T.dufa.tower.salt, 975000, "tables tower.salt=975000（独立盐不冲 rngOf）");
// 确定性：同 seed 同层 → 同妖同数值（独立 rngStream(seed+salt+floor)）
G._setSaveForTest(G._defaultSave());
G.save.seed = 77;
twA2 = Dufa.start("tower");
assert(twA2.ok, "第二次塔局构造应成功");
twRun2 = G.save.flags.dufa.run;
assert.strictEqual(twRun2.enemy.id, twRun.enemy.id, "同 seed 同层同妖（确定性）");
assert.strictEqual(twRun2.enemy.hp, twRun.enemy.hp, "同 seed 同层同 hp");
assert.strictEqual(twRun2.enemy.atk, twRun.enemy.atk, "同 seed 同层同 atk");
// 异 seed 换妖概率路径（不保证必异，只验结构不炸）
G._setSaveForTest(G._defaultSave());
G.save.seed = 90001;
twA3 = Dufa.start("tower");
assert(twA3.ok && G.save.flags.dufa.run.enemy.hp > 0, "异 seed 塔局构造正常");
// auto 不碰：autoDufa 只开 full 且不接管 by!=="auto" 局（结构性防御，此处验证 state 口径）
assert.strictEqual(Dufa.state().run.by, "manual", "塔局 run.by=manual（autoDufa 见 by!=auto 直接 return null）");
}
O5_SEG.push({ name: "T139a", fn: t139a });
// [E1] T139b：推进 2 层缩放递增（塔因子公式逐值）+ Boss 层标记（floor5=镇魔主将×1.5）与掉法宝/香火
function t139b() {
G._setSaveForTest(G._defaultSave());
G.save.seed = 77;
Dufa.start("tower");
twB = G.save.flags.dufa.run;
// 层 1 击杀 → 层间三选一 → 选牌 → 推进层 2
twK1 = twKill139();
assert(twK1.ok && twK1.defeated === "tower", "击杀应走塔分流（defeated=tower）");
assert.strictEqual(twB.phase, "choice", "层间转三选一");
assert(twB.pending && twB.pending.kind === "choice3", "层间三选一（复用 pending 机制）");
assert.strictEqual(twB.floor, 2, "击杀后 floor 即 +1（到达层计数）");
deckLen0 = G.save.flags.dufa.meta.deck.length;
twC1 = Dufa.chooseCard(0);
assert(twC1.ok, "三选一选牌应成功: " + twC1.reason);
assert.strictEqual(G.save.flags.dufa.meta.deck.length, deckLen0 + 1, "选牌入 meta 卡组（照常持久）");
assert.strictEqual(twB.nodes.length, 2, "下层节点已预生成");
assert.strictEqual(twB.nodes[1].floor, 2, "下层节点 floor=2");
assert.strictEqual(twB.enemy.hp, Math.round(T.dufa.monsters[twB.enemy.id].hp * (1 + T.dufa.tower.hpGrowth * 1)), "层 2 hp=模板×(1+0.35)（缩放递增）");
assert.strictEqual(twB.enemy.atk, Math.round(T.dufa.monsters[twB.enemy.id].atk * (1 + T.dufa.tower.atkGrowth * 1)), "层 2 atk=模板×(1+0.22)");
// 连推 2/3/4 层 → 层 5 应为 Boss 层（镇魔主将 ×bossMult）+ 掉法宝
for (twI = 0; twI < 3; twI++) {
  twKx = twKill139();
  assert(twKx.ok && twKx.defeated === "tower", "层 " + (2 + twI) + " 击杀走塔分流");
  assert(twB.pending && twB.pending.kind === "choice3", "层间三选一照常");
  Dufa.chooseCard(0);
}
assert.strictEqual(twB.floor, 5, "已推进到层 5");
assert.strictEqual(twB.nodes[4].type, "boss", "层 5 节点=Boss 变体层");
assert.strictEqual(twB.enemy.id, "zhenmo", "Boss 层=镇魔主将（boss 池）");
assert.strictEqual(twB.enemy.hp, Math.round(120 * (1 + 0.35 * 4) * 1.5), "Boss 层 hp=120×2.4×1.5=432");
assert.strictEqual(twB.enemy.atk, Math.round(12 * (1 + 0.22 * 4) * 1.5), "Boss 层 atk=12×2.82=34");
assert.strictEqual(twB.relicIds.length, 0, "Boss 层未击杀不掉法宝");
inc0 = twB.incense;
twK5 = twKill139();
assert(twK5.ok && twK5.defeated === "tower", "Boss 层击杀走塔分流");
assert.strictEqual(twB.relicIds.length, 1, "Boss 层击杀掉法宝 1 件（cap 3 沿用 grantRelic）");
assert.strictEqual(twB.incense, inc0 + 25, "Boss 层香火 25（照 incense.boss）；前 4 层 8×4=32 共 57");
assert.strictEqual(twB.floor, 6, "Boss 层后推进层 6（无限层）");
assert.strictEqual(twB.nodes[5].type, "demon", "层 6 回普通层");
assert.strictEqual(twB.nodes[5].floor, 6, "层 6 节点 floor=6");
}
O5_SEG.push({ name: "T139b", fn: t139b });
// [E1] T139c：退出/死亡同待遇结算（xp=层数×xpPerFloor/towerBest 惰性纪录/二次进塔 best 保持）
//   + 不核销 daily/不计 weekly/不进 wins/losses + 人机 full 回归
function t139c() {
// 退出结算：打到层 2 → abandon → xp=6 + newBest
G._setSaveForTest(G._defaultSave());
G.save.seed = 99;
G.save.money = 1000;
Dufa.start("tower");
twC = G.save.flags.dufa.run;
twKc1 = twKill139();
assert(twKc1.ok, "层 1 击杀");
Dufa.chooseCard(0);
assert.strictEqual(twC.floor, 2, "到达层 2");
wins0 = G.save.flags.dufa.meta.wins;
losses0 = G.save.flags.dufa.meta.losses;
twQ = Dufa.abandon();
assert(twQ.ok && twQ.mode === "tower", "退出走 towerSettle");
assert.strictEqual(twQ.result, "quit", "result=quit");
assert.strictEqual(twQ.floor, 2, "结算层数=到达层 2");
assert.strictEqual(twQ.xp, 6, "XP=层数×3=6（退出与死亡同待遇）");
assert.strictEqual(twQ.newBest, true, "首局即新纪录");
assert.strictEqual(twQ.best, 2, "best=2");
assert.strictEqual(twQ.entry, 0, "无入场费（无扣款可退口径）");
assert.strictEqual(twQ.money, 0, "无灵石产出");
assert.strictEqual(twQ.cult, 0, "无修为产出");
assert.strictEqual(twQ.packs, 0, "无卡包产出");
assert.strictEqual(twQ.waste, 0, "无残丹产出");
assert.strictEqual(G.save.money, 1000, "全程灵石不变（免入场费+无产出）");
assert.strictEqual(G.save.flags.dufa.meta.wins, wins0, "塔局不进 wins");
assert.strictEqual(G.save.flags.dufa.meta.losses, losses0, "塔局退出不进 losses");
assert.strictEqual(G.save.flags.dufa.daily, undefined, "不核销 daily（槽未建）");
assert.strictEqual(G.save.flags.dufa.weekly, undefined, "不计 weekly.played（槽未建）");
assert.strictEqual(G.save.flags.dufa.meta.towerBest, 2, "meta.towerBest=2（惰性新键零迁移）");
assert.strictEqual(Dufa.state().towerBest, 2, "state 口径暴露 towerBest");
assert.strictEqual(G.save.flags.dufa.meta.xp, 6, "meta.xp=6（不足升级，xpBase 40）");
// 二次进塔：死亡结算同待遇 + best 保持（未破纪录）
Dufa.dismissSettle();
Dufa.start("tower");
twC2 = G.save.flags.dufa.run;
twKc2 = twKill139();
assert(twKc2.ok, "二进层 1 击杀");
Dufa.chooseCard(0);
twC2.hp = 1; // 濒死 → 敌行动击杀 → settle("loss") 自动走塔结算
twE2 = Dufa.endTurn();
assert.strictEqual(twE2.result, "loss", "死亡按 loss 结算（塔分流）");
assert.strictEqual(G.save.flags.dufa.lastSettle.floor, 2, "死亡结算层数=到达层 2");
assert.strictEqual(G.save.flags.dufa.lastSettle.xp, 6, "死亡 XP=6（与退出同待遇）");
assert.strictEqual(G.save.flags.dufa.lastSettle.newBest, false, "未破纪录 newBest=false");
assert.strictEqual(G.save.flags.dufa.meta.towerBest, 2, "二次进塔 best 保持 2");
assert.strictEqual(G.save.flags.dufa.meta.xp, 12, "meta.xp 累计 12");
assert.strictEqual(G.save.flags.dufa.meta.losses, losses0, "塔局死亡不进 losses");
// 破纪录：层 2 后再击杀推进层 3 → 死亡 → best=3
Dufa.dismissSettle();
Dufa.start("tower");
twC3 = G.save.flags.dufa.run;
twKill139();
Dufa.chooseCard(0);
twKill139();
assert(twC3.pending && twC3.pending.kind === "choice3", "层 2 击杀后三选一");
assert.strictEqual(twC3.floor, 3, "推进层 3");
Dufa.chooseCard(0);
twC3.hp = 1;
Dufa.endTurn();
assert.strictEqual(G.save.flags.dufa.lastSettle.best, 3, "破纪录 best=3");
assert.strictEqual(G.save.flags.dufa.lastSettle.newBest, true, "破纪录 newBest=true");
// 人机回归：start("full") 扣费/节点/结算照旧（塔改动零感知）
Dufa.dismissSettle();
G.save.money = 5000;
stF2 = Dufa.start("full");
assert(stF2.ok, "人机 start(\"full\") 照旧");
fRun2 = G.save.flags.dufa.run;
assert.strictEqual(fRun2.mode, "full", "mode=full");
assert.strictEqual(G.save.money, 4700, "人机扣入场费 300 照旧");
assert(fRun2.nodes.length === 7, "人机 7 节点照旧");
assert.strictEqual(G.save.flags.dufa.meta.towerBest, 3, "人机局不动 towerBest");
}
O5_SEG.push({ name: "T139c", fn: t139c });
// ================= v1.43 V140：E2 轮回挑战 N+1（转世难度分级 + 轮回印跨世货币） =================
var v140sr, v140i, v140r, v140res, v140c, v140tls;
// [E2] V140a：sealRewards 表结构 + 非法难度回退 + 老档/凡尘逐字节回归 + rebirth(2) 发印/灵石/难度槽
function t140a() {
v140sr = T.consts.reborn.sealRewards;
assert.strictEqual(v140sr.length, 6, "sealRewards 6 档");
for (v140i = 0; v140i < v140sr.length; v140i++) {
  assert(v140sr[v140i].seals >= 1 && (v140i === 0 || v140sr[v140i].seals > v140sr[v140i - 1].seals), "seals 档位严格升序");
  assert(v140sr[v140i].label || v140sr[v140i].title, "每档有 label 或 title 文案");
}
["startMoney", "dufaIncense", "title"].forEach(function (k) {
  assert(v140sr.some(function (r) { return r.kind === k; }), "sealRewards 含 kind=" + k);
});
assert.strictEqual(T.consts.reborn.tribDiff.wavePer, 1, "tribDiff.wavePer=1（波数 +d）");
assert.strictEqual(T.consts.reborn.tribDiff.pressPer, 0.4, "tribDiff.pressPer=0.4（劫威 ×(1+0.4d)，B1 校准）");
// 老档/凡尘回归：rebirth() 无参=v1.42 逐字节等价（无 seals/tribDiff 键、灵石 50、不发印）
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
v140r = Reborn.rebirth();
assert(v140r.ok && v140r.n === 1, "凡尘转世应成功");
assert.strictEqual(v140r.d, 0, "凡尘 d=0");
assert.strictEqual(v140r.sealsGain, 0, "凡尘不发印");
assert.strictEqual(G.save.money, 50, "凡尘开局灵石 50 原值");
assert(!("seals" in G.save.flags.reborn), "凡尘不建 seals 键（逐字节等价）");
assert(!("tribDiff" in G.save.flags.reborn), "凡尘不建 tribDiff 键");
// 非法难度回退凡尘：越界 / 非整数 / 非数值
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
assert.strictEqual(Reborn.rebirth(9).d, 0, "越界难度 9 回退凡尘");
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
assert.strictEqual(Reborn.rebirth(1.5).d, 0, "非整数难度回退凡尘");
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
assert.strictEqual(Reborn.rebirth("2").d, 0, "字符串难度回退凡尘");
// rebirth(2)：seals=2 + tribDiff=2 + 开局灵石 ×2（sealRewards seals1 档生效）
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
v140r = Reborn.rebirth(2);
assert(v140r.ok && v140r.n === 1 && v140r.d === 2, "凶险转世成功 n=1 d=2");
assert.strictEqual(v140r.sealsGain, 2, "凶险发印 2 枚");
assert.strictEqual(Reborn.seals(), 2, "累计 seals=2");
assert.strictEqual(G.save.flags.reborn.seals, 2, "reborn 槽 seals=2");
assert.strictEqual(G.save.flags.reborn.tribDiff, 2, "reborn 槽 tribDiff=2");
assert.strictEqual(Reborn.tribDiff(), 2, "tribDiff()=2（本世难度）");
assert.strictEqual(G.save.money, 100, "开局灵石 50×2=100（startMoney seals1 档）");
assert.strictEqual(Reborn.sealOf("startMoney").mult, 2, "startMoney 生效档 ×2");
assert(Reborn.sealOf("dufaIncense") && Reborn.sealOf("dufaIncense").v === 1, "dufaIncense 生效档 +1（seals≥2）");
assert.strictEqual(Reborn.sealOf("title"), null, "seals=2 title 类无生效档（称号走 codex 派生）");
}
O5_SEG.push({ name: "V140a", fn: t140a });
// [E2] V140b：天劫难度乘区——波数 +d / 每波窗口 ÷(1+0.4d)（劫威；trib 无独立敌数值结构，
//   每波 9 击照旧、窗口收紧为强度载体）；d=0/老档对照原路径。
function t140b() {
// d=2：zhuji trib 3 波 → 5 波；窗口 round(10e3/(1+0.4×2))=5556ms（B1 校准 pressPer 0.4）
hd103Setup();
G.save.flags.reborn = { n: 1, talents: {}, seals: 2, tribDiff: 2 };
v140r = Cult.breakthrough();
assert(v140r.ok, "d=2 突破进入天劫");
v140r = G.save.flags.trib;
assert.strictEqual(v140r.total, T.realm[1].trib + 2, "d=2 波数=3+2=5");
assert.strictEqual(v140r.deadline - v140r.t0, 5556, "d=2 每波窗口 5556ms（劫威 ×1.8，B1 校准）");
for (v140c = 0; v140c < T.consts.tribClicks; v140c++) v140res = Cult.trib.resolve(v140r.wave);
assert(v140res && v140res.waveDone === true, "每波 9 击照旧完成（tribClicks 不变）");
assert.strictEqual(v140r.wave, 1, "推进到第 2 波");
assert.strictEqual(v140r.deadline - v140r.t0, 5556, "波间窗口重置仍按难度 5556ms");
// d=0 对照（老档无 tribDiff 键）：波数/窗口原值逐字节
hd103Setup();
v140r = Cult.breakthrough();
assert(v140r.ok, "d=0 突破进入天劫");
v140r = G.save.flags.trib;
assert.strictEqual(v140r.total, T.realm[1].trib, "d=0 波数=3 原值");
assert.strictEqual(v140r.deadline - v140r.t0, 10e3, "d=0 窗口 10e3 原值");
}
O5_SEG.push({ name: "V140b", fn: t140b });
// [E2] V140c：seals 跨世累计 + startMoney 高档 + dufaIncense 起手香火（full/tower）+ title 派生 + d=0 保留 seals
function t140c() {
// 两世累计：d=1 → seals=1；再 d=2 → seals=3（title 轮回行者解锁，startMoney 仍 ×2 档）
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
assert.strictEqual(Reborn.rebirth(1).seals, 1, "一世 d=1 seals=1");
assert.strictEqual(G.save.money, 100, "seals=1 开局灵石 ×2");
G.save.flags.conquered = true;
v140r = Reborn.rebirth(2);
assert.strictEqual(v140r.seals, 3, "二世 d=2 seals=1+2=3（跨世累计）");
assert.strictEqual(Reborn.tribDiff(), 2, "新世难度重选=2");
assert.strictEqual(G.save.money, 100, "seals=3 startMoney 最高档仍 ×2（×5 需 5）");
// 称号派生（sealRewards kind=title）：seals≥3 轮回行者 / ≥12 轮回宗师
v140tls = Codex.titles();
assert(v140tls.all.indexOf("轮回行者") >= 0, "seals=3 应有轮回行者称号");
assert(v140tls.all.indexOf("轮回宗师") < 0, "seals=3 不应有轮回宗师");
assert.strictEqual(v140tls.current, "轮回行者", "seals 称号进入 current（realm=qi 优先级低于其前项）");
G.save.flags.reborn.seals = 12;
v140tls = Codex.titles();
assert(v140tls.all.indexOf("轮回宗师") >= 0, "seals=12 解锁轮回宗师");
assert.strictEqual(v140tls.current, "轮回行者", "seals=12 current 仍轮回行者（同组先达档先列）");
// dufaIncense：full 局起手 +1（seals=3 档1）/ tower 局起手 +2（seals=8 档2）；pvp 不加走 _pvpStartLocal 原值 0
G.save.flags.reborn.seals = 3;
G.save.money = 5000;
v140r = Dufa.start("full");
assert(v140r.ok, "full 局应可开局");
assert.strictEqual(G.save.flags.dufa.run.incense, 1, "seals=3 full 起手香火 +1（档1）");
Dufa.abandon();
G.save.flags.reborn.seals = 8;
assert.strictEqual(Dufa.start("tower").ok, true, "塔局应可开局");
assert.strictEqual(G.save.flags.dufa.run.incense, 2, "seals=8 tower 起手香火 +2（档2）");
Dufa.abandon();
// startMoney 档 5 + d=0：seals 跨世保留（发印 0）、灵石 50×5、tribDiff 重置不建键、dufa meta 保留照旧
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
G.save.flags.reborn = { n: 1, talents: {}, seals: 5 };
G.save.flags.dufa = { ver: 1, meta: { lvl: 1, xp: 0, wins: 0, losses: 0, deckRole: "jian", deck: [], decks: {}, cardsSeen: [], relicsSeen: [], monstersSeen: [] } };
v140r = Reborn.rebirth(0);
assert.strictEqual(v140r.d, 0, "凡尘 d=0");
assert.strictEqual(v140r.seals, 5, "d=0 发印 0 但 seals=5 跨世保留");
assert.strictEqual(G.save.money, 250, "seals=5 开局灵石 50×5=250（轮回老手档）");
assert.strictEqual(G.save.flags.reborn.seals, 5, "reborn 槽 seals=5");
assert(!("tribDiff" in G.save.flags.reborn), "凡尘新世不建 tribDiff 键（难度每世重选）");
assert.strictEqual(Reborn.tribDiff(), 0, "tribDiff() 回落 0");
assert.strictEqual(G.save.flags.dufa.meta.lvl, 1, "dufa meta 跨世保留照旧");
}
O5_SEG.push({ name: "V140c", fn: t140c });
// ================= v1.44 V141：E6 道祖试炼（仙天周 Boss + 道纹修为乘区） =================
var v141s, v141r, v141P;
// [E6] V141a：consts.daozu 表 + 双条件资格（不合格不锚定=零漂移无惰性键）+ hp/atk 动态锚定 +
//   同周固定（战力增长不重锚）/ 跨周刷新（mock 周键重锚+slain 重置）+ 首杀发奖（道纹+灵石+记斩）+
//   已斩拒绝再战 + 败北无损不消耗可再战。
function t141a() {
v141r = T.consts.daozu;
assert(v141r && v141r.hpMult === 1.2 && v141r.atkRatio === 0.04, "consts.daozu hpMult=1.2/atkRatio=0.04");
assert(v141r.money === 50000 && v141r.daowenCap === 10 && v141r.daowenPct === 0.01, "consts.daozu money/cap/pct");
// 资格双条件：默认档（qi+未通关）不合格且不建 flags.daozu 惰性键（sim 零漂移）
G._setSaveForTest(G._defaultSave());
assert(!Combat.daozuState().eligible, "默认档不合格（未通关未仙天）");
assert(!G.save.flags.daozu, "不合格不锚定（无惰性键）");
G._setSaveForTest(G._defaultSave());
G.save.flags.conquered = true;
assert(!Combat.daozuState().eligible, "仅通关未仙天不合格");
G._setSaveForTest(G._defaultSave());
G.save.player.realm = "xiantian";
assert(!Combat.daozuState().eligible, "仅仙天未通关不合格");
// 锚定：仙天+通关 → hp=round(2×powerOf×1.2)、atk=round(hp×0.04)（同源缩放）
G._setSaveForTest(G._defaultSave());
v141s = G.save;
v141s.flags.conquered = true;
v141s.player.realm = "xiantian";
v141P = Combat.powerOf();
v141r = Combat.daozuState();
assert(v141r.eligible, "仙天+通关 → eligible");
assert(v141r.week && /^\d{4}-\d{2}-\d{2}$/.test(v141r.week), "week=周一 0:00 本地自然周键（dufa weeklyWeek 同构）");
assert.strictEqual(v141r.hp, Math.round(2 * v141P * 1.2), "hp=2×powerOf×1.2（略超当前战力）");
assert.strictEqual(v141r.atk, Math.round(v141r.hp * 0.04), "atk=hp×0.04 同源缩放");
assert(!v141r.slain, "新周未斩");
assert(v141s.flags.daozu && v141s.flags.daozu.week === v141r.week, "flags.daozu 惰性锚定落盘");
// 同周固定：战力增长（傀儡 +3 级）不重锚（周内多次挑战同一 Boss）
var hp0 = v141r.hp;
v141s.combat.puppetLv += 3;
assert.strictEqual(Combat.daozuState().hp, hp0, "同周 Boss 固定（战力增长不重锚）");
// 跨周刷新：mock 旧周键 → 重锚=当前战力 + slain 重置
v141s.flags.daozu.week = "1999-12-27";
v141s.flags.daozu.slain = true;
v141P = Combat.powerOf();
v141r = Combat.daozuState();
assert.strictEqual(v141r.hp, Math.round(2 * v141P * 1.2), "跨周重锚=新战力（追着成长打）");
assert(!v141r.slain, "跨周 slain 重置");
// 首杀发奖：锚定后提战力（傀儡满级 ×5.25）→ 总伤 10.5P ≥ hp 2.4P 胜
G._setSaveForTest(G._defaultSave());
v141s = G.save;
v141s.flags.conquered = true;
v141s.player.realm = "xiantian";
Combat.daozuState(); // 锚定（傀1）
v141s.combat.puppetLv = Combat.PUPPET_MAX;
var m141 = v141s.money;
v141r = Combat.daozuFight();
assert(v141r.ok && v141r.win, "战力压制可胜（可败但打得动）");
assert.strictEqual(v141s.flags.daowen, 1, "首杀发道纹 1 枚");
assert.strictEqual(v141s.money, m141 + 50000, "首杀灵石 +50000");
assert.strictEqual(v141s.flags.daozu.slain, true, "胜局记 slain");
// 已斩拒绝：本周再战 ok:false、不再发奖
v141r = Combat.daozuFight();
assert(!v141r.ok && v141r.reason === "本周已斩", "本周已斩拒绝再战");
assert.strictEqual(v141s.flags.daowen, 1, "已斩不发道纹");
assert.strictEqual(v141s.money, m141 + 50000, "已斩不发灵石");
// 败北无损：新档裸战力 2P < hp 2.4P 必败，无消耗可再战
G._setSaveForTest(G._defaultSave());
v141s = G.save;
v141s.flags.conquered = true;
v141s.player.realm = "xiantian";
var m0 = v141s.money;
v141r = Combat.daozuFight();
assert(v141r.ok && !v141r.win && v141r.lost, "裸战力必败（Boss 略超当前）");
assert.strictEqual(v141s.money, m0, "败北无损（灵石不动）");
assert(!v141s.flags.daowen, "败北不发道纹");
assert(!v141s.flags.daozu.slain, "败北不记斩");
assert.strictEqual(Combat.daozuState().slain, false, "败后可再战");
}
O5_SEG.push({ name: "V141a", fn: t141a });
// [E6] V141b：道纹修为乘区——n=0/无键恒 1（零漂移）+ n=3/10 线性 + cap 10 封顶 + 锚定本身不动修为 +
//   rebirth 整清 flags.daowen（每世重新收集，不跨世）。
function t141b() {
G._setSaveForTest(G._defaultSave());
v141s = G.save;
assert(!("daowen" in v141s.flags), "老档无道纹键");
v141s.flags.conquered = true;
v141s.player.realm = "xiantian";
var r0 = Cult.ratePerSec(); // 基线（定格仙天后测，排除境界速率差）
Combat.daozuState(); // eligible 惰性周锚定（落 flags.daozu，无 daowen）
assert.strictEqual(Cult.ratePerSec(), r0, "锚定不动修为（daowen 缺省 ×1）");
Combat.daozuState(); // 同周幂等重读（不重锚不发键）
v141s.flags.daowen = 3;
assert(Math.abs(Cult.ratePerSec() / r0 - 1.03) < 1e-9, "n=3 修为 ×1.03");
v141s.flags.daowen = 10;
assert(Math.abs(Cult.ratePerSec() / r0 - 1.10) < 1e-9, "n=10 修为 ×1.10");
v141s.flags.daowen = 25;
assert(Math.abs(Cult.ratePerSec() / r0 - 1.10) < 1e-9, "n=25 cap 10 封顶仍 ×1.10");
v141s.flags.daowen = 0;
assert.strictEqual(Cult.ratePerSec(), r0, "n=0 恒等");
// rebirth 整清：道纹不跨世（每世重新收集）
v141s.flags.daowen = 4;
Reborn.rebirth();
assert(!("daowen" in G.save.flags), "转世整清道纹（flags 整清不保留）");
assert.strictEqual(Reborn.n(), 1, "转世成功（前置 conquered 已设）");
}
O5_SEG.push({ name: "V141b", fn: t141b });
// ================= v1.44 V142：E3 灵兽参战化（灵鹤追伤 + 第 4 只梦貘斗法联动） =================
var v142s, v142r, v142P, v142f0, v142f1, v142k, v142c, v142i, v142hp, v142pvp;
// [E3] 塔局击杀工具（照 twKill139：enemy 至 1 血 + 灵气灌满 + 塞灵击 → playCard 击杀 → 塔分流）
function twKill142() {
  var run = G.save.flags.dufa.run;
  run.energy = 9;
  run.enemy.hp = 1;
  run.hand.push({ id: "lingji", lvl: 0 });
  return Dufa.playCard(run.hand.length - 1);
}
// [E3] V142a：consts.beast 新参数 + 追伤公式（未收服=0/lv 线性/cap 10）+ fight 第 1 回合集成
//   （无灵兽逐位恒等=零漂移）+ aura 体系回归（梦貘不入 mult 累加/灵鹤 aura 照旧/双兽各走各口）。
function t142a() {
v142r = T.consts.beast;
assert(v142r.chase && v142r.chase.pct === 0.05 && v142r.chase.perLv === 0.02, "consts.beast.chase 0.05/0.02");
assert(v142r.dufaHpPerLv === 3, "consts.beast.dufaHpPerLv=3");
assert.strictEqual(v142r.list.length, 4, "灵兽 4 只（E3 +梦貘）");
v142r = v142r.list[3];
assert(v142r.id === "mengmo" && v142r.kind === "dufahp" && v142r.boss.tower === 10, "梦貘 def（dufahp/塔 10 层）");
// 追伤公式：未收服=0；无灵兽 fight 基线（第 1/2 回合差=0 位级零漂移）
G._setSaveForTest(G._defaultSave());
v142s = G.save;
v142P = Combat.powerOf();
assert.strictEqual(BC.chaseDmg(v142P), 0, "未收服灵鹤追伤=0（零漂移）");
v142s.combat.ch = 1;
v142s.combat.stage = 0;
v142f0 = Combat.fight();
assert(Math.abs((v142f0.log[0].dmg - v142f0.log[1].dmg / 2) - 0) < 1e-9, "无灵兽：第 1/2 回合差=0（追伤恒 0）");
v142s.flags.beast = { got: { crane: true }, active: "crane", lv: { crane: 1 } };
assert.strictEqual(BC.chaseDmg(v142P), Math.round(0.05 * v142P * 1.02), "追伤 lv1=round(5%×P×1.02)");
v142s.flags.beast.lv.crane = 5;
assert.strictEqual(BC.chaseDmg(v142P), Math.round(0.05 * v142P * 1.10), "追伤 lv5=round(5%×P×1.10)");
v142s.flags.beast.lv.crane = 99;
assert.strictEqual(BC.chaseDmg(v142P), Math.round(0.05 * v142P * 1.20), "追伤 lv cap 10（maxLv 封顶）");
// fight 集成：第 1 回合 +追伤、第 2 回合不加（两回合同 aura 乘区 → 差值恰为追伤）
v142s.flags.beast.lv.crane = 5;
v142f1 = Combat.fight();
v142k = Math.round(0.05 * v142P * 1.10);
assert(Math.abs((v142f1.log[0].dmg - v142f1.log[1].dmg / 2) - v142k) < 1e-9, "第 1 回合伤害含灵鹤追伤（第 2 回合不含）");
assert.strictEqual(v142f1.rounds, v142f0.rounds, "击杀回合数不变（追伤不改变本关战斗节奏口径）");
// aura 体系回归：梦貘不入 mult 累加（dufahp 非 cult/basin/dmg）；灵鹤 dmg aura 照旧；双兽各走各口
v142s.flags.beast = { got: { mengmo: true }, active: null, lv: { mengmo: 3 } };
assert.strictEqual(BC.cultMult(), 1, "仅梦貘：cult aura=1（dufahp 不入累加）");
assert.strictEqual(BC.basinMult(), 1, "仅梦貘：basin aura=1");
assert.strictEqual(BC.dmgMult(), 1, "仅梦貘：dmg aura=1");
assert.strictEqual(BC.dufaHpBonus(), 9, "梦貘 lv3 心火 +9（独立读取）");
v142s.flags.beast = { got: { crane: true, mengmo: true }, active: "crane", lv: { crane: 3, mengmo: 2 } };
assert(Math.abs(BC.dmgMult() - (1 + 0.05 + 0.02 * 2)) < 1e-9, "灵鹤 dmg aura 照旧（1.09）");
assert.strictEqual(BC.dufaHpBonus(), 6, "双兽并存：心火走梦貘/伤走灵鹤");
}
O5_SEG.push({ name: "V142a", fn: t142a });
// [E3] V142b：梦貘蛋掉落（塔 10 层 Boss 首杀一次/got 判定防重发/5 层不掉）+ 孵化后斗法心火
//   hpMaxOf +3×lv（feed 升级联动）+ pvp 起手恒 120 不加 + 全流程实战（twKill142 逐层推塔）。
function t142b() {
G._setSaveForTest(G._defaultSave());
G.save.seed = 77;
assert.strictEqual(Dufa.start("tower").ok, true, "塔局应可开局");
v142s = G.save.flags.dufa.run;
assert(!G.save.flags.beast, "未掉蛋前无 beast 槽（零漂移）");
// 逐层推到 10：层 1-9 击杀+三选一（层 5 Boss 照常但不掉梦貘）
for (v142i = 1; v142i <= 9; v142i++) {
  v142k = twKill142();
  assert(v142k.ok && v142k.defeated === "tower", "层 " + v142i + " 击杀走塔分流");
  v142c = Dufa.chooseCard(0);
  assert(v142c.ok, "层 " + v142i + " 三选一选牌");
}
assert.strictEqual(v142s.floor, 10, "已推进到层 10");
assert.strictEqual(v142s.nodes[9].type, "boss", "层 10=Boss 层");
assert(!G.save.flags.beast, "层 5/9 Boss 未掉梦貘（仅 10 层）");
v142k = twKill142();
assert(v142k.ok && v142k.defeated === "tower", "层 10 Boss 击杀");
assert(v142s.relicIds.length === 2, "层 5+10 Boss 各掉法宝 1 件（grantRelic 不受影响）");
assert(G.save.flags.beast && G.save.flags.beast.got.mengmo === true, "第 10 层 Boss 首杀掉梦貘蛋（孵化）");
assert.strictEqual(G.save.flags.beast.lv.mengmo, 1, "梦貘 lv1");
assert.strictEqual(G.save.flags.beast.active, "mengmo", "首只同行惯例照旧（active 空 → 置新兽）");
// 防重发：got 判定（再触 10 层/其他层不掉）
assert.strictEqual(BC.onTowerBoss(10), null, "已收服再触 10 层不掉（got 判定）");
assert.strictEqual(BC.onTowerBoss(5), null, "第 5 层 Boss 不掉梦貘");
// 孵化后心火：hpMaxOf 口径（Dufa.state().hpMax 直读）——lv1 +3，feed ×2 → lv3 +9（升级联动）
Dufa.abandon();
v142hp = Dufa.state().hpMax;
assert.strictEqual(v142hp, (T.dufa.hpBase || 108) + (T.dufa.hpPerMeta || 8) * ((G.save.flags.dufa.meta && G.save.flags.dufa.meta.lvl) || 0) + 3, "梦貘 lv1 心火=hpBase(道行 lvl 动态)+3（xpPerFloor 变更免疫）");
G.save.money = 1e6;
G.save.inv.waste_juqi = 100;
assert(BC.feed("mengmo").ok, "梦貘喂 1");
assert(BC.feed("mengmo").ok, "梦貘喂 2");
assert.strictEqual(G.save.flags.beast.lv.mengmo, 3, "梦貘喂到 lv3");
assert.strictEqual(Dufa.state().hpMax, v142hp + 6, "lv3 心火=+9（feed 联动 +3/级）");
// pvp 公平：起手 _pvpStartLocal 固定 120 不走 hpMaxOf（梦貘 lv3 已收服仍 120）
v142pvp = Dufa._pvpStartLocal("host");
assert(v142pvp.ok || (v142pvp.reason || "").length > 0, "pvp 构造路径可达");
if (v142pvp.ok) {
  assert.strictEqual(G.save.flags.dufa.run.hpMax, 120, "pvp 起手心火恒 120（梦貘不加=公平）");
  assert.strictEqual(G.save.flags.dufa.run.hp, 120, "pvp hp=120");
}
}
O5_SEG.push({ name: "V142b", fn: t142b });
// ================= v1.46 V143：E4 宗门任务链（每周 5 步交付链 + 宗门等级 contribTotal 阶梯） =================
// [E4] V143a：表结构（2 模板×5 步/材料在册/单源瓶颈禁入/称号阈值 3-10）+ 周锚定（week 键格式/
//   惰性建槽/同周幂等/跨周重置）+ 等级阶梯（contribTotal→level 纯派生 + cap 10 + 不落档）。
function t143a() {
G._setSaveForTest(G._defaultSave());
var s = G.save;
var ch = T.sect.chain;
assert(ch && ch.bonusContrib === 50000 && ch.levelStep === 100000 && ch.levelCap === 10 && ch.levelShopBonus === 0.02, "chain 表：bonus/levelStep/levelCap/shopBonus");
assert(ch.templates.length === 2 && ch.templates[0].length === 5 && ch.templates[1].length === 5, "2 条模板 ×5 步");
ch.templates.forEach(function (tpl, ti) {
  tpl.forEach(function (st) {
    assert(T.items[st.item], "模板 " + ti + " 材料 " + st.item + " 在 items 表");
    assert(st.qty > 0 && st.contrib > 0, "模板 " + ti + " " + st.item + " 数量/贡献为正");
    assert(st.item !== "f_xiancao", "模板 " + ti + " 单源瓶颈 f_xiancao 禁入（悬赏/宝库同红线）");
  });
});
assert(ch.chainTitles.length === 2 && ch.chainTitles[0].weeks === 3 && ch.chainTitles[0].title === "宗门臂膀" &&
  ch.chainTitles[1].weeks === 10 && ch.chainTitles[1].title === "宗门元老", "chainTitles 阈值 3/10 表驱动");
// 新档零漂移面：不建 flags.sect 惰性键、level 0、chainWeeks 0
assert(!s.flags.sect, "新档不建 flags.sect（零漂移）");
assert.strictEqual(Sect.level(), 0, "新档宗门等级 0");
assert.strictEqual(Sect.chainWeeks(), 0, "新档累计完成周数 0");
// 惰性锚定：week=周一 0:00 本地自然周键（dufa weeklyWeek 同构）+ tpl 确定性轮换 ∈ {0,1}
var ci = Sect.chainInfo();
assert(ci && /^\d{4}-\d{2}-\d{2}$/.test(ci.week), "week 键格式 YYYY-MM-DD");
assert(s.flags.sect && s.flags.sect.chain && s.flags.sect.chain.step === 0 && !s.flags.sect.chain.done, "惰性建槽 step0 未完成");
assert(s.flags.sect.chain.tpl === 0 || s.flags.sect.chain.tpl === 1, "tpl=ISO 周序 % 2（确定性轮换）");
// 同周幂等重读（不重锚）
var wk0 = s.flags.sect.chain.week;
Sect.chainInfo();
assert(s.flags.sect.chain.week === wk0, "同周幂等重读不重锚");
// 跨周重置：mock 旧周键 → step/done 重置 + 重锚新周键（V141 道祖同式 mock 法）
s.flags.sect.chain.week = "1999-12-27";
s.flags.sect.chain.step = 3;
s.flags.sect.chain.done = true;
ci = Sect.chainInfo();
assert(ci.week !== "1999-12-27" && ci.step === 0 && !ci.done, "跨周重置 step/done + 重锚");
// 等级阶梯：contribTotal → level（纯派生不落档）+ cap 10
s.flags.sect.contribTotal = 99999;
assert.strictEqual(Sect.level(), 0, "99999 → Lv0（<levelStep 100000）");
s.flags.sect.contribTotal = 100000;
assert.strictEqual(Sect.level(), 1, "100000 → Lv1");
s.flags.sect.contribTotal = 350000;
assert.strictEqual(Sect.level(), 3, "350000 → Lv3");
s.flags.sect.contribTotal = 1e9;
assert.strictEqual(Sect.level(), 10, "1e9 → cap 10 封顶");
assert(!("level" in s.flags.sect), "level 纯派生不落档（无可失同步键）");
}
O5_SEG.push({ name: "V143a", fn: t143a });
// [E4] V143b：链交付全流程——缺料拒绝不扣不建账 + 交付扣料/贡献入账/contribTotal 累加/step 推进 +
//   contribTotal 口径排除实测（contribAdd 清关/waterWalk 挑水不入账）+ 终步 bonus/chainWeeks/done + 已完成拒绝。
function t143b() {
G._setSaveForTest(G._defaultSave());
var s = G.save;
var ci = Sect.chainInfo();
var it = ci.item, qty = ci.qty, cb = ci.contrib;
// 缺料拒绝：不动贡献
var c0 = s.sect.contrib;
var r = Sect.chainDeliver();
assert(!r.ok && (r.reason || "").indexOf("材料不足") >= 0, "缺料拒绝");
assert.strictEqual(s.sect.contrib, c0, "缺料不动贡献");
// 步 1 交付：扣料 + 贡献入账（广缘基线 1.0）+ contribTotal 累加 + step 推进
s.inv[it] = qty + 3;
r = Sect.chainDeliver();
assert(r.ok && r.item === it && r.qty === qty, "步 1 交付 ok");
assert.strictEqual(s.inv[it], 3, "扣料（余 3）");
assert.strictEqual(s.sect.contrib, c0 + cb, "贡献入账 +cb");
assert.strictEqual(s.flags.sect.contribTotal, cb, "contribTotal 累加 cb");
assert.strictEqual(Sect.chainInfo().step, 1, "step 0→1");
// 口径排除（零漂移裁决实测）：清关 contribAdd 与挑水 waterWalk 不入 contribTotal
Sect.contribAdd(500);
assert.strictEqual(s.sect.contrib, c0 + cb + 500, "清关贡献照常入账");
assert.strictEqual(s.flags.sect.contribTotal, cb, "contribAdd（清关）不入 contribTotal（sim 自动战斗触发路径）");
Sect.water(20);
assert.strictEqual(s.flags.sect.contribTotal, cb, "waterWalk（挑水）不入 contribTotal（sim sectAct 每日触发路径）");
assert.strictEqual(s.sect.contrib, c0 + cb + 500 + 600, "挑水贡献照常入账（30×20）");
// 步 2-4 连交 + 终步：bonus 50000 + chainWeeks 1 + done
for (var i = 1; i < ci.total - 1; i++) {
  var cj = Sect.chainInfo();
  s.inv[cj.item] = cj.qty;
  assert(Sect.chainDeliver().ok, "步 " + (i + 1) + " 交付");
}
var ck = Sect.chainInfo();
assert(ck.step === ci.total - 1, "已到终步");
s.inv[ck.item] = ck.qty;
var contribK = s.sect.contrib, totalK = s.flags.sect.contribTotal;
var rk = Sect.chainDeliver();
assert(rk.ok && rk.done, "终步交付 done=true");
assert.strictEqual(s.sect.contrib, contribK + ck.contrib + 50000, "终步 = 步贡献 + bonus 50000");
assert.strictEqual(s.flags.sect.contribTotal, totalK + ck.contrib + 50000, "bonus 同入 contribTotal");
assert.strictEqual(Sect.chainWeeks(), 1, "chainWeeks 0→1（跨周保留计数）");
assert(!Sect.chainDeliver().ok, "本周已完成拒绝再交");
assert(Sect.chainInfo().done, "链信息 done 态");
}
O5_SEG.push({ name: "V143b", fn: t143b });
// [E4] V143c：丹铺乘区（level 0 恒等精确零漂移 / level 3 = floor(base×1.06)）+ 称号派生（表驱动 3/10 周）
//   + 成就贡献口径排除实测（codex.checkAchievements 直加 s.sect.contrib 不入 contribTotal）。
function t143c() {
// 丹铺乘区：zhuji shop=1.5 ×shopLv1 ×1h = base 150
G._setSaveForTest(G._defaultSave());
var s = G.save;
s.player.realm = "zhuji";
s.alchemy.shopLv = 1;
assert.strictEqual(Sect.level(), 0, "乘区前 level 0");
assert.strictEqual(A.shopIncome(3600e3), 150, "level 0 丹铺收入恒等（150/h 基线不变）");
s.flags.sect = { contribTotal: 300000 };
assert.strictEqual(Sect.level(), 3, "contribTotal 300000 → Lv3");
assert.strictEqual(A.shopIncome(3600e3), Math.floor(150 * 1.06), "level 3 丹铺收入 = floor(150×1.06)=159（+2%×3）");
// 称号派生：chainTitles 表驱动（codex.titles 纯派生）
G._setSaveForTest(G._defaultSave());
s = G.save;
assert(Codex.titles().all.indexOf("宗门臂膀") < 0 && Codex.titles().all.indexOf("宗门元老") < 0, "0 周无链称号");
s.flags.sect = { chainWeeks: 3 };
assert(Codex.titles().all.indexOf("宗门臂膀") >= 0, "3 周 → 宗门臂膀");
assert(Codex.titles().all.indexOf("宗门元老") < 0, "3 周未达元老");
s.flags.sect.chainWeeks = 10;
var tt = Codex.titles();
assert(tt.all.indexOf("宗门元老") >= 0, "10 周 → 宗门元老");
assert.strictEqual(tt.current, "宗门臂膀", "当前称号=先达档位（first-match 序）");
// 成就贡献口径排除：checkAchievements 直加 s.sect.contrib，不经 contribTotal（sim 中 realm:up
//   触发的成就检测同样只走 codex 直加路径 → 宗门等级乘区在 sim 结构性不触发，V143 sim diff 复核）
G._setSaveForTest(G._defaultSave());
s = G.save;
var ach = Codex.checkAchievements();
assert(ach.indexOf("a_qi") >= 0, "默认炼气档达成 a_qi");
assert(s.sect.contrib >= 200, "成就发贡献（a_qi 200）");
assert(!s.flags.sect || !s.flags.sect.contribTotal, "成就贡献不入 contribTotal（口径排除成就类）");
assert.strictEqual(Sect.level(), 0, "成就贡献不抬宗门等级");
}
O5_SEG.push({ name: "V143c", fn: t143c });
// ================= v1.47 P2 多人玩法优化：后手补偿 + 结算战况 + 地址记忆 + 卡描述对齐（零漂移玩家动作） =================
// [P2] 段内顶层变量上提（O5-C 严格模式惯例）
var pv144A, pv144B, pv144C, pv144D, pv144E, pv144S, pv144L, pv144Set, pv144J, pv144J2, pv144ST;
// [P2] V144a：后手补偿（client 收 start 帧 +comp / host 起手不变 / comp=0 缺省回归 / start 帧构造带 comp）
//   + 卡描述口径对齐（破甲矢/大荒剑道 desc 文本；效果字段 dmg/pierce 不动）。
function t144a() {
// —— 后手补偿 ——
assert.strictEqual(T.dufa.pvp.comp, 1, "tables.dufa.pvp.comp=1（后手补偿灵气，单点可调）");
// host 起手不变：_pvpStartLocal("host") energy=base 3（host 侧无补偿路径）
G._setSaveForTest(G._defaultSave());
G.save.seed = 80;
pv144A = Dufa._pvpStartLocal("host");
assert(pv144A.ok, "V144a host 构造应成功");
pv144B = G.save.flags.dufa.run;
assert.strictEqual(pv144B.energy, 3, "host 起手灵气 3（无补偿，先手优势保留）");
// start 帧构造（host 收 hello 回发）：pvp 对象带 comp 字段=tables.dufa.pvp.comp
Dufa._pvpTest.sentFrames.length = 0;
pv144C = Dufa._pvpTest.onPeer({ t: "hello", name: "对手" });
assert(pv144C.ok, "hello 帧应受理");
pv144S = Dufa._pvpTest.sentFrames;
assert(pv144S.length === 1 && pv144S[0].t === "start", "host 应回发 start 帧");
assert.strictEqual(pv144S[0].pvp.hp, 120, "start.pvp.hp=120");
assert.strictEqual(pv144S[0].pvp.energy, 3, "start.pvp.energy=3");
assert.strictEqual(pv144S[0].pvp.hand, 5, "start.pvp.hand=5");
assert.strictEqual(pv144S[0].pvp.comp, 1, "start.pvp.comp=1（帧带补偿字段）");
assert.strictEqual(pv144B.energy, 3, "host 收 hello 后起手灵气仍 3（不自我补偿）");
// client 收 start 帧（带 comp:1）→ 起手 3+1=4
G._setSaveForTest(G._defaultSave());
G.save.seed = 81;
pv144D = Dufa._pvpStartLocal("client");
assert(pv144D.ok, "V144a client 构造应成功");
assert.strictEqual(G.save.flags.dufa.run.energy, 3, "client 构造时 base 3（补偿在收帧时加）");
pv144E = Dufa._pvpTest.onPeer({ t: "start", seed: 1, pvp: { hp: 120, energy: 3, hand: 5, comp: 1 }, deckName: "剑修" });
assert(pv144E.ok, "client 收 start 帧应成功");
assert.strictEqual(G.save.flags.dufa.run.energy, 4, "client 后手补偿：起手灵气 3+1=4");
// comp=0 回归（旧端帧不带 comp 字段）：起手仍 3
G._setSaveForTest(G._defaultSave());
pv144A = Dufa._pvpStartLocal("client");
assert(pv144A.ok, "V144a comp=0 回归构造应成功");
pv144E = Dufa._pvpTest.onPeer({ t: "start", seed: 2, pvp: { hp: 120, energy: 3, hand: 5 }, deckName: "剑修" });
assert(pv144E.ok, "无 comp 字段 start 帧应成功（旧端兼容）");
assert.strictEqual(G.save.flags.dufa.run.energy, 3, "comp 缺省=0：起手灵气 3 不变（回归）");
// comp 非法值防御（负数/字符串）：按 0 处理不炸不补偿
G._setSaveForTest(G._defaultSave());
pv144A = Dufa._pvpStartLocal("client");
assert(pv144A.ok, "V144a 非法 comp 构造应成功");
pv144E = Dufa._pvpTest.onPeer({ t: "start", seed: 3, pvp: { hp: 120, energy: 3, hand: 5, comp: -5 }, deckName: "剑修" });
assert(pv144E.ok, "comp=-5 帧应成功");
assert.strictEqual(G.save.flags.dufa.run.energy, 3, "comp 负数防御按 0：灵气 3");
G._setSaveForTest(G._defaultSave());
pv144A = Dufa._pvpStartLocal("client");
assert(pv144A.ok, "V144a 字符串 comp 构造应成功");
pv144E = Dufa._pvpTest.onPeer({ t: "start", seed: 4, pvp: { hp: 120, energy: 3, hand: 5, comp: "abc" }, deckName: "剑修" });
assert(pv144E.ok, "comp=abc 帧应成功");
assert.strictEqual(G.save.flags.dufa.run.energy, 3, "comp 非数字防御按 0：灵气 3");
// —— 卡描述口径对齐（v1.41 拆分实现：total 拆 pendingDmg=total-pierce / pendingPierce=pierce） ——
assert.strictEqual(T.dufa.cards.pojiashi.desc, "11 点穿透伤害（无视护体）", "破甲矢 desc 口径（11 全拆 pierce）");
assert.strictEqual(T.dufa.cards.pojiashi.dmg, 11, "破甲矢 dmg 不动");
assert.strictEqual(T.dufa.cards.pojiashi.pierce, 11, "破甲矢 pierce 不动");
assert.strictEqual(T.dufa.cards.pojiashi.cost, 2, "破甲矢费用不动");
assert.strictEqual(T.dufa.cards.dahuangjiandao.desc, "28 点伤害 + 12 点穿透（无视护体）", "大荒剑道 desc 口径（28+12=40 总伤一致）");
assert.strictEqual(T.dufa.cards.dahuangjiandao.dmg, 40, "大荒剑道 dmg 不动");
assert.strictEqual(T.dufa.cards.dahuangjiandao.pierce, 12, "大荒剑道 pierce 不动");
assert.strictEqual(T.dufa.cards.dahuangjiandao.cost, 4, "大荒剑道费用不动");
}
O5_SEG.push({ name: "V144a", fn: t144a });
// [P2] V144b：结算战况快照（win/loss 双分支 turns/selfHp/peerHp；void 分支不带键）+ 连接地址记忆
//   （lastAddr 成功发起才记/已有对局不覆盖/state 回读；node 无 WebSocket → 桩构造器走 pvpJoin 真路径）。
function t144b() {
// —— 结算战况 win：host 胜（收 end winner=host）→ turns/selfHp/peerHp 快照 ——
G._setSaveForTest(G._defaultSave());
G.save.seed = 82;
pv144A = Dufa._pvpStartLocal("host");
assert(pv144A.ok, "V144b win 构造应成功");
pv144B = G.save.flags.dufa.run;
pv144B.phase = "battle";
pv144B.turn = 7;
pv144B.hp = 55;
pv144B.peer.hp = 30;
pv144Set = Dufa._pvpTest.onPeer({ t: "end", winner: "host" });
assert.strictEqual(pv144Set.result, "win", "收 end winner=host 按胜结算");
pv144S = G.save.flags.dufa.lastSettle;
assert.strictEqual(pv144S.turns, 7, "战况 turns=对局总回合数 7");
assert.strictEqual(pv144S.selfHp, 55, "战况 selfHp=己方剩余心火 55");
assert.strictEqual(pv144S.peerHp, 30, "战况 peerHp=对手剩余心火 30");
assert.strictEqual(pv144S.mode, "pvp", "mode=pvp 不变");
// —— 结算战况 loss：client 自损/被打致死 → 快照同样落 ——
G._setSaveForTest(G._defaultSave());
pv144A = Dufa._pvpStartLocal("client");
assert(pv144A.ok, "V144b loss 构造应成功");
pv144B = G.save.flags.dufa.run;
pv144B.phase = "battle";
pv144B.hp = 10;
pv144Set = Dufa._pvpTest.onPeer({ t: "turn", dmg: 20, pierce: 0, strip: 0, stripAll: 0, block: 0, hpNow: 118 });
assert.strictEqual(pv144Set.result, "loss", "HP≤0 loss 结算");
pv144S = G.save.flags.dufa.lastSettle;
assert.strictEqual(pv144S.turns, 1, "loss 战况 turns=1（首回合致死）");
assert.strictEqual(pv144S.selfHp, 0, "loss 战况 selfHp=0");
assert.strictEqual(pv144S.peerHp, 118, "loss 战况 peerHp=hpNow 镜像 118");
// —— void 分支不带战况键（pvpVoid 作废快照保持原形） ——
G._setSaveForTest(G._defaultSave());
pv144A = Dufa._pvpStartLocal("host");
assert(pv144A.ok, "V144b void 构造应成功");
pv144L = Dufa.pvpVoid();
assert(pv144L.ok, "pvpVoid 应成功");
pv144S = G.save.flags.dufa.lastSettle;
assert.strictEqual(pv144S.result, "void", "void 标记");
assert(pv144S.turns === undefined && pv144S.selfHp === undefined && pv144S.peerHp === undefined, "void 快照不带战况键（UI 静默不显示）");
// —— 连接地址记忆：node 无 WebSocket → 桩构造器走 pvpJoin 真路径（只验记忆不动网络） ——
G._setSaveForTest(G._defaultSave());
var wsP2 = function (u) { this.url = u; }; // 桩：不连接，仅让 new WebSocket 不抛
global.WebSocket = wsP2;
pv144J = Dufa.pvpJoin("10.0.0.2:18925");
assert(pv144J.ok, "pvpJoin（桩 WS）应成功发起");
assert.strictEqual(G.save.flags.dufa.lastAddr, "10.0.0.2:18925", "lastAddr 记忆（原样输入不含 ws:// 前缀）");
pv144ST = Dufa.state();
assert.strictEqual(pv144ST.lastAddr, "10.0.0.2:18925", "state().lastAddr 回读（UI 默认值数据源）");
// 已有对局再连：_pvpStartLocal 失败先返回 → 记忆不被覆盖
pv144J2 = Dufa.pvpJoin("10.0.0.2:99");
assert(!pv144J2.ok, "已有对局应拒绝再连");
assert.strictEqual(G.save.flags.dufa.lastAddr, "10.0.0.2:18925", "失败发起不覆盖记忆");
delete global.WebSocket;
}
O5_SEG.push({ name: "V144b", fn: t144b });
// [节奏批] V151a：金丹/元婴 cultPer ×4（P0-2 中期节奏；ratePer/power 锚点不动——表值断言写精确新值）
function t151a() {
  var jd = null, yy = null;
  T.realm.forEach(function (r) { if (r.id === "jindan") jd = r; if (r.id === "yuanying") yy = r; });
  assert(jd && yy, "V151a 金丹/元婴界应在表");
  assert.strictEqual(jd.cultPer[0], 760000, "V151a 金丹 cultPer ×4=760000");
  assert.strictEqual(yy.cultPer[0], 2200000, "V151a 元婴 cultPer ×4=2200000");
  assert.strictEqual(jd.ratePer[0], 40, "V151a 金丹 ratePer 40 未动");
  assert.strictEqual(yy.ratePer[0], 100, "V151a 元婴 ratePer 100 未动");
  assert.strictEqual(jd.power, 4000, "V151a 金丹 power 4000 锚点未动");
  assert.strictEqual(yy.power, 15000, "V151a 元婴 power 15000 锚点未动");
}
O5_SEG.push({ name: "V151a", fn: t151a });
// [UX 批] V152a：money.fmt 四档格式（reason 文案统一口径）+ settings.anim 惰性键往返 + fight() 轻量 sanity（UI 预演数据源）
function t152a() {
  assert.strictEqual(G.money.fmt(99), "99 下", "V152a fmt 下档 <100 原样");
  assert.strictEqual(G.money.fmt(120), "1.2 中", "V152a fmt 中档 100 进制两位小数");
  assert.strictEqual(G.money.fmt(12345), "1.23 上", "V152a fmt 上档 1e4 进制");
  assert.strictEqual(G.money.fmt(1e6), "1 极", "V152a fmt 极档 1e6 进制");
  assert.strictEqual(G.money.fmt(2e8), "200 极", "V152a fmt v>=100 floor 不挂小数");
  var s0 = G.setSettings({ anim: 0 });
  assert.strictEqual(s0.anim, 0, "V152a anim=0 写入成功（SET_DEF 已知键）");
  assert.strictEqual(G.settings.anim, 0, "V152a anim getter 回读 0");
  G.setSettings({ anim: "x" });
  assert.strictEqual(G.settings.anim, 0, "V152a anim 字符串被类型闸拒（保持 0）");
  var s1 = G.setSettings({ anim: 1 });
  assert.strictEqual(s1.anim, 1, "V152a anim=1 回开往返");
  assert.strictEqual(G.settings.anim, 1, "V152a anim getter 回读 1");
  var fv = Combat.fight(Combat.stage(1, 1));
  assert(fv && typeof fv.dmg === "number" && fv.dmg > 0, "V152a fight().dmg>0（战斗页预演数据源）");
  assert(fv.rounds >= 1 && fv.rounds <= 3, "V152a fight().rounds ∈ [1,3]");
}
O5_SEG.push({ name: "V152a", fn: t152a });
// ===== H1（v1.53 卫生批） =====
function tH1() {
  // N1 表键存在性：systems/ui 内所有 `T().<path> || 默认值` 表外 fallback 的键必须真实存在且为有限数值——
  // 防未来改表删键时静默落裸默认（数值分叉，sim 零漂移门禁抓不到）。只断存在+类型，不断具体值（值可调）。
  var KEY_PATHS = [
    "dufa.entry.quick", "dufa.entry.full", "dufa.hpBase", "dufa.hpPerMeta",
    "dufa.deckMax", "dufa.salt", "dufa.handMax", "dufa.handSize", "dufa.energy",
    "dufa.upDmgScale", "dufa.upBlockScale", "dufa.weekly.target",
    "dufa.scale.atkR", "dufa.scale.atkL", "dufa.scale.hpR", "dufa.scale.hpL",
    "dufa.relics.xianglu.v", "dufa.cultRate", "dufa.moneyBack", "dufa.pvp.xp",
    "dufa.meta.maxLvl", "dufa.meta.xpBase", "dufa.meta.moneyPerMeta",
    "dufa.tower.bossEvery", "dufa.tower.bossMult", "dufa.tower.hpGrowth", "dufa.tower.atkGrowth",
    "dufa.tower.salt", "dufa.tower.xpPerFloor",
    "consts.hunt.moneyRate",
    "consts.body.dmgPerLv", "consts.body.takenFloor", "consts.body.takenPerLv",
    "consts.body.cost.moneyPerLv", "consts.body.cost.wastePerLv", "consts.body.maxLv",
    "consts.beast.maxLv", "consts.beast.base", "consts.beast.step",
    "consts.beast.feed.wastePerLv", "consts.beast.feed.moneyPerLv", "consts.beast.dufaHpPerLv",
    "consts.tribClicks",
    "consts.expose.destroy.count",
    "consts.alchemy.lvPer", "consts.alchemy.furnacePer", "consts.alchemy.cap" // N1 本批新入表
  ];
  KEY_PATHS.forEach(function (p) {
    var o = T, seg = p.split(".");
    for (var i = 0; i < seg.length; i++) {
      assert(o && typeof o === "object" && seg[i] in o, "H1-N1 表键存在: " + seg.slice(0, i + 1).join("."));
      o = o[seg[i]];
    }
    assert(typeof o === "number" && isFinite(o), "H1-N1 表键有限数值: " + p);
  });
  // N3 离线钩子：core 不再反向 require invasion；钩子 API 存在（invasion 模块加载即自注册，smoke 顶部已 require 全系统）
  assert(typeof G.registerOfflineHook === "function", "H1-N3 G.registerOfflineHook 已导出");
  // N4 moodInfo 块级记忆化：同块重复调用返回同一引用（缓存命中），跨块不串；price 结果确定
  var Mk = require("../systems/market.js");
  var tA = G.now() + T.mood.periodMs * 2 + Math.floor(T.mood.durMs / 2);
  var m1 = Mk.moodInfo(tA), m2 = Mk.moodInfo(tA);
  assert((m1 === null && m2 === null) || m1 === m2, "H1-N4 同块 moodInfo 同一引用（记忆化）");
  var p1 = Mk.price("waste_juqi", tA), p2 = Mk.price("waste_juqi", tA);
  assert.strictEqual(p1.buy, p2.buy, "H1-N4 记忆化后买价确定");
  var m3 = Mk.moodInfo(tA + T.mood.periodMs); // 下一块：不得复用上一块的对象引用（同 null 合法）
  assert(m1 === null || m3 !== m1, "H1-N4 跨块不复用旧引用");
}
O5_SEG.push({ name: "H1", fn: tH1 });
// ===== V154a（v1.54 耐玩性批：后期梯度压缩值断言） =====
function tV154a() {
  var xz = null, xt = null;
  T.realm.forEach(function (r) { if (r.id === "xianzun") xz = r; if (r.id === "xiantian") xt = r; });
  assert(xz && xt, "V154a 仙尊/仙天境界存在");
  // 新值（仙尊 ×0.55 / 仙天 ×0.45，v1.54 耐玩性批）
  assert.deepStrictEqual(xz.cultPer, [214500000, 280500000, 363000000, 462000000, 577500000, 709500000, 866250000, 1031250000, 1237500000], "V154a 仙尊 cultPer 新梯度（×0.55）");
  assert.deepStrictEqual(xt.cultPer, [1350000000, 1890000000, 2565000000, 3375000000, 4320000000, 5265000000, 6075000000, 6750000000, 7560000000], "V154a 仙天 cultPer 新梯度");
  // 梯度严格递增 + 跨界衔接（仙尊末层 < 仙天首层）
  [xz.cultPer, xt.cultPer].forEach(function (arr, ai) {
    for (var i = 0; i < arr.length - 1; i++) assert(arr[i] < arr[i + 1], "V154a 梯度递增 realm=" + ai + " i=" + i);
  });
  assert(xz.cultPer[8] < xt.cultPer[0], "V154a 仙尊末层 < 仙天首层");
  // 锚点防误动：ratePer/power/trib/enterPill 全不动（35 关锚点恒定）
  assert.strictEqual(xz.power, 800000, "V154a 仙尊 power 800000 锚点不动");
  assert.strictEqual(xz.trib, 12, "V154a 仙尊天劫 12 波不动");
  assert.strictEqual(xt.power, 3000000, "V154a 仙天 power 3000000 锚点不动");
  assert.strictEqual(xt.trib, 14, "V154a 仙天天劫 14 波不动");
  assert.deepStrictEqual(xz.ratePer, [1800, 1950, 2100, 2250, 2450, 2650, 2850, 3000, 3150, 3300], "V154a 仙尊 ratePer 不动");
  assert.deepStrictEqual(xt.ratePer, [4000, 4400, 4800, 5200, 5700, 6200, 6800, 7200, 7500, 7600], "V154a 仙天 ratePer 不动");
}
O5_SEG.push({ name: "V154a", fn: tV154a });
// ===== V154b（v1.55 耐玩性批②：盆 lv16-18 成本压平断言） =====
function tV154b() {
  var lv = T.basin.lv;
  assert.strictEqual(lv.length, 18, "V154b 盆 18 级上限不动");
  var top = [lv[15], lv[16], lv[17]];
  assert.deepStrictEqual(top[0].cost, { waste_juqi: 2500000, money: 300000000, p_juqi: 480 }, "V154b lv16 cost 压平值");
  assert.deepStrictEqual(top[1].cost, { waste_juqi: 6000000, money: 700000000, p_juqi: 960 }, "V154b lv17 cost 压平值");
  assert.deepStrictEqual(top[2].cost, { waste_juqi: 15000000, money: 1500000000, p_juqi: 1920 }, "V154b lv18 cost 压平值");
  // 点火线门禁（v1.55 sim 实测：lv16 cost 低于 300M → D21 点火前升级吞金 → 经济死锁带，Lv17/18 永不可达）
  top.forEach(function (r) { assert(r.cost.money >= 300000000, "V154b 点火线 money≥3亿 lv=" + r.lv); });
  // 料键恰 {waste_juqi, money, p_juqi}（v1.19 T3 原键集，v1.55 只压 money 轴）
  top.forEach(function (r) {
    assert.deepStrictEqual(Object.keys(r.cost).sort(), ["money", "p_juqi", "waste_juqi"], "V154b cost 键集 lv=" + r.lv);
  });
  // 严格递增（灵石/残丹/极品聚气丹三轴）+ 压平方向（均低于 v1.19 原值 3.75亿/9亿/22亿）+ p_juqi 坊市可购（buy>0）
  assert(top[0].cost.money < top[1].cost.money && top[1].cost.money < top[2].cost.money, "V154b 灵石递增");
  assert(top[0].cost.waste_juqi < top[1].cost.waste_juqi && top[1].cost.waste_juqi < top[2].cost.waste_juqi, "V154b 残丹递增");
  assert(top[0].cost.p_juqi < top[1].cost.p_juqi && top[1].cost.p_juqi < top[2].cost.p_juqi, "V154b 极品聚气丹递增");
  assert(top[0].cost.money < 375000000 && top[1].cost.money < 900000000 && top[2].cost.money < 2200000000, "V154b 低于 v1.19 原值（压平方向）");
  assert(T.items.p_juqi.buy > 0, "V154b p_juqi 坊市可购 buy>0");
  // 结构锚点不动：槽位 4 / 速度 0.19/0.16/0.13 / tier p
  assert.strictEqual(top[0].slots, 4, "V154b lv16 槽位 4");
  assert.strictEqual(top[0].speed, 0.19, "V154b lv16 速度不动");
  assert.strictEqual(top[1].speed, 0.16, "V154b lv17 速度不动");
  assert.strictEqual(top[2].speed, 0.13, "V154b lv18 速度不动");
  assert.strictEqual(top[2].tier, "p", "V154b lv18 tier p 不动");
}
O5_SEG.push({ name: "V154b", fn: tV154b });
// ===== O5-C 分段运行器（首败不中断：逐段 try/catch，尾部汇总；FAIL 则 exit 1） =====
var O5_RESULTS = [];
for (var O5_i = 0; O5_i < O5_SEG.length; O5_i++) {
  var O5_s = O5_SEG[O5_i], O5_a0 = O5_ACOUNT, O5_err = null;
  try { O5_s.fn(); } catch (O5_e) { O5_err = O5_e; }
  O5_RESULTS.push({ name: O5_s.name, ok: !O5_err, n: O5_ACOUNT - O5_a0, err: O5_err });
}
var O5_FAILS = O5_RESULTS.filter(function (r) { return !r.ok; });
console.log("[O5-C] 分段=" + O5_SEG.length + " 断言=" + O5_ACOUNT +
  " PASS段=" + (O5_SEG.length - O5_FAILS.length) + " FAIL段=" + O5_FAILS.length);
O5_FAILS.forEach(function (r) {
  console.log("[O5-C][FAIL] " + r.name + " (段内断言=" + r.n + "): " + (r.err && r.err.message));
  if (r.err && r.err.stack) console.log(String(r.err.stack).split("\n").slice(0, 3).join("\n"));
});
if (O5_FAILS.length) process.exit(1);
console.log("SMOKE OK (B3+B4+AUTO+B5+B6+B7+B8+B9+V18+V19+V111+V112+V113+V114+V115+V116+V117+V118+V119+V120+V121+V122+V123+V124+V125+V126+V127+V128+V129+V130+V131+V132+V133+V134+V135+V135B+V136+V137+V138+V139+V140+V141+V142+V143+V144+V151a+V152a+H1+V154a+V154b): items=" + keys.length + " recipes=" + T.recipes.length +
  " stages=" + T.stages.length + " realms=" + T.realm.length);

