// 暴露值动态测量（一次性诊断，零侵入：只拦 G.emit 事件，不改 sim/系统本体，sim 基线不受影响）
// 用途：v1.23 数值复核——实测 40 天 greedy 下盘查触发频率/罚金总额/暴露日均峰值/洗白价 vs 罚金比
// 用法：node qa/expose_audit.js
process.argv = [process.argv[0], "sim", "--days", "40", "--profile", "greedy", "--seed", "20261125"];
var T = require("../data/tables.js");
var G = require("../core/core.js");

var T0 = Date.UTC(2026, 10, 25, 0, 0, 0); // sim 固定起点（sim.js line 50）
var checks = [];
var resolves = {};
var dailyMax = {};
function dayOf(t) { return Math.floor((t - T0) / 86400e3) + 1; }
function realmIdx(id) {
  var i = -1;
  for (var k = 0; k < T.realm.length; k++) { if (T.realm[k].id === id) { i = k; break; } }
  return i;
}

// 预演 destroyGoods(count) 会毁哪几件（只读：复制排序，不改存档）
function destroyPreview(count) {
  var s = G.save;
  var inv = s.inv || {};
  var cand = [];
  for (var k in inv) {
    var it = T.items[k];
    if (it && it.sell > 0 && inv[k] > 0) cand.push({ key: k, sell: it.sell, name: it.name, qty: inv[k] });
  }
  cand.sort(function (a, b) { return b.sell - a.sell || (a.key < b.key ? -1 : 1); });
  var left = count, out = [];
  for (var i = 0; i < cand.length && left > 0; i++) {
    var take = Math.min(left, cand[i].qty);
    out.push(cand[i].name + "×" + take + "(" + cand[i].sell + ")");
    left -= take;
  }
  return out;
}

var origEmit = G.emit;
G.emit = function (ev, data) {
  if (ev === "expose:check") {
    var s = G.save;
    checks.push({
      day: dayOf(G.now()), realm: s.player.realm, layer: s.player.layer, money: s.money,
      destroy: destroyPreview(T.consts.expose.destroy.count),
      isEnterPill: (function () {
        var hit = false;
        for (var i = 0; i < T.realm.length; i++) {
          var ep = T.realm[i].enterPill;
          if (ep && s.inv && s.inv[ep.item] > 0) hit = true;
        }
        return hit;
      })()
    });
  } else if (ev === "expose:resolved") {
    resolves[data.choice] = (resolves[data.choice] || 0) + 1;
  } else if (ev === "basin:settled") {
    var e = G.save.flags && G.save.flags.expose;
    if (e) { var d = dayOf(G.now()); if (e.val > (dailyMax[d] || 0)) dailyMax[d] = Math.floor(e.val); }
  }
  return origEmit(ev, data);
};

var origExit = process.exit;
process.exit = function (code) {
  console.log("");
  console.log("=== [expose_audit] 40 天暴露动态实测（sim 路径=玩家挂机时的真实压力） ===");
  console.log("盘查总次数: " + checks.length + "  处置分布: " + JSON.stringify(resolves));
  var totalFine = 0, washBeatFine = 0;
  checks.forEach(function (c) {
    var fine = Math.floor(c.money * T.consts.expose.fineRate);
    totalFine += fine;
    var wc = T.consts.expose.wash.costPerRealm[Math.max(0, realmIdx(c.realm))];
    if (fine > 0 && wc < fine) washBeatFine++;
  });
  console.log("罚金总额: " + totalFine + " 下品（" + G.money.fmt(totalFine) + "）  其中「洗白价<罚金」次数: " + washBeatFine + "/" + checks.length + "（=洗白无脑赚的次数）");
  console.log("盘查明细（Day/境界/当时灵石/罚金/该界洗白价/洗白÷罚金）:");
  checks.forEach(function (c) {
    var fine = Math.floor(c.money * T.consts.expose.fineRate);
    var wc = T.consts.expose.wash.costPerRealm[Math.max(0, realmIdx(c.realm))];
    var dval = 0;
    for (var di = 0; di < c.destroy.length; di++) {
      var mm = c.destroy[di].match(/\((\d+)\)/);
      if (mm) dval += +mm[1];
    }
    console.log("  Day" + c.day + " " + c.realm + (T.realm[realmIdx(c.realm)].layers > 1 ? "层" + c.layer : "") +
      "  money=" + G.money.fmt(c.money) + "  fine=" + G.money.fmt(fine) +
      "  wash=" + G.money.fmt(wc) + "  [2W/F=" + (fine > 0 ? (2 * wc / fine).toFixed(2) : "-") + "]" +
      "  将毁=" + (c.destroy.join("+") || "无") + " 毁值=" + G.money.fmt(dval) +
      (c.isEnterPill ? "  ⚠背包含突破丹" : ""));
  });
  var days = Object.keys(dailyMax).map(Number).sort(function (a, b) { return a - b; });
  console.log("每日暴露峰值（结算前采样，含衰减后）:");
  for (var g = 0; g < days.length; g += 7) {
    console.log("  " + days.slice(g, g + 7).map(function (d) { return "D" + d + ":" + dailyMax[d]; }).join("  "));
  }
  origExit.call(process, code);
};

require("../core/sim.js");
