// 深炼盆 · 数值模拟器（契约 §7，B5 收口）
// 用法：node core/sim.js --days 30 --profile greedy [--seed N]
//
// 零浏览器依赖（G2 双模式导出）：node 直跑同一份 core/systems 业务代码，不重写任何逻辑。
// 时间模型：G.now() 补丁为 sim 时钟（业务时间逻辑全部走 G.now()，可复算 G3）；
//   每段先推进 simTime 再 offlineSettle(el)，S.t 回写 simTime。
//   起始时刻固定 Date.UTC(2026,10,25) → 同 seed 全量可复现（回归工具）。
//
// 玩家模型（profile=greedy，参数化不写死）：
//   - 一键托管全开（auto.js 五子开关）：放盆/买卖/炼丹/战斗/穿装炼化自动运转
//   - 每日 30min 在线 = 6×5min 窗口；离线 23.5h 拆 12h + 11.5h（12h cap 两段）
//   - 在线窗口 1 次主动决策：余量变现（只留有限需求：丹方 1 批+炼化剩余+突破丹+炉料）
//     → 突破丹料补买 → 补买下一档盆升级料（须先于盆升级判断，见 step 0 注释）
//       → 盆/铺/炉/丹师/傀儡升级（留 300 底金）→ 二刷丹料 + 装备炼化料扫货（v1.4）
//   - 功法解锁即切最高档；满层有丹即突破，天劫每波 9 点击自动完成（回填窗口模拟操作）
//   - 宗门（v1.2）：每日挑水打满 + 自动晋升（与玩家同规则，丹铺/拍卖行解锁不漂移）
//   - 灵田（v1.3）：auto.field 托管收种 + 玩家每日扩田（afford 链末位，保守不影响进度主链）
//
// 验收门禁（契约 §7 / 策划案 §4.3）：筑基 Day2±50%（1~3 天）、金丹 Day7±50%（3.5~10.5 天）
//   超差 → exit 1（回 tables.js 调数重跑，不许动 systems 代码凑数）
"use strict";

var T = require("../data/tables.js");
global.TABLES = T; // G2 双模式：node 侧查表
var G = require("./core.js");
var Basin = require("../systems/basin.js");
var Market = require("../systems/market.js");
var Cult = require("../systems/cultivate.js");
var A = require("../systems/alchemy.js");
var Equip = require("../systems/equipment.js");
var Combat = require("../systems/combat.js");
var Sect = require("../systems/sect.js");
var Field = require("../systems/field.js");
var Auto = require("../systems/auto.js"); // 托管最后注册（onSettle 最后跑）

// ---------- 参数 ----------
var args = { days: 30, profile: "greedy", seed: 20261125 };
for (var ai = 2; ai < process.argv.length; ai++) {
  var a = process.argv[ai];
  if (a === "--days") args.days = Math.max(1, Math.floor(+process.argv[++ai]) || 30);
  else if (a === "--profile") args.profile = process.argv[++ai];
  else if (a === "--seed") args.seed = Math.floor(+process.argv[++ai]);
}
if (args.profile !== "greedy" && args.profile !== "greedy_roi") {
  console.error("暂只支持 --profile greedy（契约 §7 行为模型）");
  process.exit(2);
}

// ---------- sim 时钟（固定起点 → 同 seed 全量可复现） ----------
var simTime = Date.UTC(2026, 10, 25, 0, 0, 0);
G.now = function () { return simTime; };
G.__sim = true; // v1.12：sim 显式标记（心魔夜访等玩家交互系统按 G.__sim 显式跳过 → 结构零漂移）

// ---------- 存档 + 玩家模型初始化 ----------
G._setSaveForTest(G._defaultSave());
G.save.seed = args.seed;
Auto.setOn(true); // 全托管（六子开关默认开；water 默认关，由玩家模型手动挑水）
Auto.set("field", true); // 灵田托管开（v1.3，镜像真实放置玩家：收成熟+补种全自动）

// ---------- 玩家模型：功法解锁即切最高档 ----------
var TECH_RANK = ["tutan", "lihuo", "tianjie", "xianjue", "xiantong", "xuantian"]; // v1.19：玄天经（仙天 7.0×）
function realmRank(id) {
  var i = -1;
  T.realm.forEach(function (r, k) { if (r.id === id) i = k; });
  return i;
}
function bestTech() {
  var s = G.save;
  var idx = realmRank(s.player.realm);
  var best = s.player.tech;
  T.tech.forEach(function (t) {
    if (!t.need) return;
    var ni = realmRank(t.need.realm);
    var ok = ni < idx || (ni === idx && s.player.layer >= t.need.layer);
    if (ok && TECH_RANK.indexOf(t.id) > TECH_RANK.indexOf(best)) best = t.id;
  });
  s.player.tech = best;
}

// ---------- 玩家模型：突破 + 天劫自动（9 点击/波，窗口过期回填模拟玩家重新点击） ----------
function tryBreakthrough() {
  var s = G.save;
  if (s.flags.trib) return false; // 同步完成，不应残留
  if (!Cult.canBreakthrough().ok) return false;
  Cult.breakthrough();
  var tr = s.flags.trib;
  var guard = 0;
  while (tr && guard++ < 50) {
    if (simTime > tr.deadline) tr.deadline = simTime + 10e3;
    for (var c = 0; c < T.consts.tribClicks; c++) {
      var res = Cult.trib.resolve(tr.wave);
      if (!res.ok) return true; // 防御：理论不可达
    }
    tr = s.flags.trib; // 渡完 = null
  }
  return true;
}

// ---------- 玩家模型：在线窗口主动决策（greedy：清库存变现 > 进度 > 产能 > 收入 > 成长） ----------
var RES = 300; // 保留底金（与 auto.RESERVE 同口径）

// 贪心变现：只留「有限需求」，超出部分全卖换金。
// 需求上限 = 已解锁丹方各 1 批材料 + 已装备炼化剩余 + 突破丹保底
//          + 炉/铺升级料（剩余各阶 2×级 精确求和，l_spirit/l_juqi；带钱闸——只计灵石付得起的阶）
// v1.39 O5-A：需求上限收敛到 systems/auto.js demandCaps 共享纯函数（原为与 auto.js 手工同步的
//   双份实现，三处同步红线：auto.demandCaps / sim.sellSurplus / alchemy.costs 公式——
//   2026-11-26 曾因漏同步发生「炼气 12 冻结 30 天」死锁）。sim 只保留自己的变现循环
//   （对 caps 之上全卖），caps 计算全部走 Auto.demandCaps()（sim 已 require auto，同 core 单例）。
// 说明：auto 保护集永不卖囤货物（l_juqi/m_juqi 等），主动玩家会卖余量变现（v1.6 买价翻转后坊市无套利，卖余量=纯变现）
function sellSurplus() {
  var s = G.save;
  var caps = Auto.demandCaps(); // O5-A 共享纯函数（算法本体唯一实现处，见 systems/auto.js demandCaps）
  var sold = 0;
  Object.keys(s.inv).forEach(function (k) {
    var it = T.items[k];
    if (!it || !it.sell) return;
    var sur = s.inv[k] - (caps[k] || 0);
    if (sur > 0) {
      var r = Market.sell(k, sur);
      if (r.ok) sold += r.n;
    }
  });
  return sold;
}

function afford(cost) {
  var s = G.save;
  if (s.money < (cost.money || 0) + RES) return false;
  for (var k in cost) {
    if (k === "money") continue;
    if ((s.inv[k] || 0) < cost[k]) return false;
  }
  return true;
}

// 买价走 Market.price live 价（v1.7 灵象事件自动同步：sim 相对日程 s.t 固定 → 事件时刻确定可复现）
// 整批购买（v1.7 批次F 性能修复）：原逐件 while（Market.buy(k,1) 单次 saveNow/flow）在 lv15
//   盆升级料（100 万残丹）下 → 百万次存档序列化，sim 单天 >90s。同刻单价恒定（时间冻结），
//   「钱 < 单价+底金 即停」的逐件决策 = 整批 maxN = floor((money-RES)/buy)，一次 Market.buy，
//   购买总量/停止点/数值口径与逐件完全一致（零漂移）。
function buyItem(k, n) {
  var s = G.save;
  var pr = Market.price(k);
  if (!pr || !pr.buy || n < 1) return;
  var maxN = Math.floor((s.money - RES) / pr.buy);
  if (maxN < 1) return;
  if (maxN > n) maxN = n;
  Market.buy(k, maxN);
}

// 下境界突破丹的丹方材料补买（进度第一优先；所有丹方料 buy>0 无死路）
function buyPillMats() {
  var s = G.save;
  var idx = realmRank(s.player.realm);
  if (idx < 0 || idx >= T.realm.length - 1) return;
  var next = T.realm[idx + 1];
  if (!next || !next.enterPill) return;
  if ((s.inv[next.enterPill.item] || 0) >= next.enterPill.qty) return;
  var r = null;
  T.recipes.forEach(function (x) { if (x.out.item === next.enterPill.item) r = x; });
  if (!r) return;
  for (var k in r.in) buyItem(k, r.in[k] - (s.inv[k] || 0));
}

// 已穿装备的炼化料补买（h_sword/h_armor 28 层靠 6 章掉落+扫货；autoRefine 只消耗不购买）
function buyRefineMats() {
  var s = G.save;
  Equip.SLOTS.forEach(function (slot) {
    var e = s.equip[slot];
    var cfg = e && e.key ? T.equip[e.key] : null;
    if (cfg && cfg.cost && cfg.cost.item && e.refine < cfg.refineMax) {
      buyItem(cfg.cost.item, cfg.refineMax - e.refine);
    }
  });
}

// 宗门：每日挑水打满（clamped 到剩余趟数，教学前 3 天自动 50% 已计入）+ 能升尽升
function sectAct() {
  Sect.water(T.sect.water.dailyTrips);
  var ru;
  while ((ru = Sect.rankUp()).ok) {}
}

function playerAct() {
  var s = G.save;
  sectAct(); // 挑水贡献 600/日 → 外门 Day1 / 内门≈筑基（丹铺/拍卖行解锁同玩家节奏）
  sellSurplus(); // 先变现（auto 囤货转现金，解锁后续购买力）
  buyPillMats();
  // 0) 补买下一档升级材料（残丹/聚气丹均可买；贪心玩家会为升级扫货）
  // 顺序铁律：必须先于盆升级判断——sellSurplus 每趟把残丹打回需求上限(≈53)、
  // autoMarket 只囤 WASTE_CAP=50，若先判后买则 upgrade 永久差 150 死锁
  var blv2 = T.basin.lv;
  if (s.basin.lv < blv2.length) {
    var bc = blv2[s.basin.lv].cost;
    for (var k2 in bc) {
      if (k2 === "money") continue;
      if ((s.inv[k2] || 0) < bc[k2]) buyItem(k2, bc[k2] - (s.inv[k2] || 0));
    }
  }
  // 1) 盆升级（吞吐=放置核心；waste 由 auto 囤、h/p 档聚气靠战斗掉+深炼）
  var blv = T.basin.lv;
  if (s.basin.lv < blv.length && afford(blv[s.basin.lv].cost)) Basin.upgrade();
  // 2) 丹铺（被动收入）/ 3) 丹炉（成功率）/ 4) 丹师（成功率）
  // 先补料后升级（同趟重试）：旧 else-if 结构买完不重试，买进的料当天被炼化吃掉 → 连日差 1 卡级
  var c = A.costs();
  if (c.shop) {
    if (!afford(c.shop) && (s.inv.l_juqi || 0) < c.shop.l_juqi) buyItem("l_juqi", c.shop.l_juqi - (s.inv.l_juqi || 0));
    if (afford(c.shop)) A.shopUp();
  }
  if (c.furnace) {
    if (!afford(c.furnace) && (s.inv.l_spirit || 0) < c.furnace.l_spirit) buyItem("l_spirit", c.furnace.l_spirit - (s.inv.l_spirit || 0));
    if (afford(c.furnace)) A.furnaceUp();
  }
  if (c.lv && afford(c.lv)) A.lvUp();
  // 5) 傀儡（清图速度）
  var pc = Combat.puppetCost();
  if (pc && afford(pc)) Combat.puppetUp();
  // 6) 灵田（筑基后：扩田块；种收走 auto.field 托管）
  var fc = Field.unlocked() ? Field.upCost() : null;
  if (fc && afford(fc)) Field.upgrade();
  buyPillMats(); // 升级解锁新丹方后二刷补料
  buyRefineMats(); // v1.4：h/p 档装备 28 层禁制的聚气丹扫货（飞升后终局循环）
}

// ---------- 单段结算（推进 simTime → 结算 → 回写 S.t → 玩家后手） ----------
function settle(ms) {
  simTime += ms;
  var r = G.offlineSettle(ms) || {};
  G.save.t = simTime; // core 内部 S.t=真实 now，回写 sim 时间（业务均走 G.now()，此处保存档一致）
  bestTech();
  tryBreakthrough();
  return r;
}

// ---------- 里程碑（策划案 §4.3） ----------
var MILESTONES = [
  { id: "qi6", name: "炼气 6", targetDay: 1, rank: 0, layer: 6 },
  { id: "qi12", name: "炼气 12", targetDay: 2, rank: 0, layer: 12 },
  { id: "zhuji", name: "筑基", targetDay: 2, rank: 1 },
  { id: "jindan", name: "金丹", targetDay: 7, rank: 2 },
  { id: "yuanying", name: "元婴", targetDay: 14, rank: 3 },
  { id: "huashen", name: "化神", targetDay: 30, rank: 4 },
  { id: "feisheng", name: "飞升", targetDay: 15, rank: 5 }, // v1.4 终局线（仅报告，门禁仍只看筑基/金丹）
  { id: "xianzun", name: "仙尊", targetDay: 14, rank: 6 }, // v1.5 仙界篇（仅报告；v1.54 梯度批后 ~D12 不变，目标日上修）
  { id: "xiantian", name: "仙天", targetDay: 24, rank: 7 }, // v1.19 终局延线（仅报告，门禁仍只看筑基/金丹；v1.54 压缩后 ~D23）
  { id: "conquer", name: "通关 7-5", targetDay: 22 } // 终关=表末关（v1.5 起 7-5；flags.conquered），同飞升线报告
];
var firstDay = {};
function checkMilestones(s) {
  var rank = realmRank(s.player.realm);
  MILESTONES.forEach(function (m) {
    if (m.id in firstDay) return;
    if (m.id === "conquer") { if (s.flags.conquered) firstDay[m.id] = dayNo; return; }
    var ok = rank > m.rank || (rank === m.rank && (!m.layer || s.player.layer >= m.layer));
    if (ok) firstDay[m.id] = dayNo;
  });
}
var dayNo = 0; // checkMilestones 闭包用（ES5 无 let）

// ---------- 主循环 ----------
console.log("[SIM] 深炼盆数值模拟  profile=" + args.profile + "  days=" + args.days + "  seed=" + args.seed +
  "  模型=全托管+在线主动决策(余量变现/买丹料/升级)+功法切换+天劫自动");
console.log("日期\t境界\t灵石\t日净\t战斗\t盆\t傀儡\t主收入");

var dayStats = { shop: 0, mkt: 0, auc: 0, wins: 0 };
function addStats(r) {
  if (r.shop) dayStats.shop += r.shop;
  if (r.market && r.market.gain) dayStats.mkt += r.market.gain;
  if (r.auction && r.auction.gain) dayStats.auc += r.auction.gain;
  if (r.combat && r.combat.wins) dayStats.wins += r.combat.wins;
}
function resetStats() { dayStats.shop = dayStats.mkt = dayStats.auc = dayStats.wins = 0; }
function mainSource() {
  var cands = [["丹铺", dayStats.shop], ["售卖", dayStats.mkt], ["拍卖", dayStats.auc]];
  var best = cands[0];
  cands.forEach(function (c) { if (c[1] > best[1]) best = c; });
  if (best[1] > 0) return best[0];
  return dayStats.wins > 0 ? "清图×" + dayStats.wins : "修炼";
}

for (var day = 1; day <= args.days; day++) {
  dayNo = day;
  var m0 = G.save.money;
  resetStats();
  for (var w = 0; w < 6; w++) { // 在线 30min = 6×5min 窗口
    if (w === 0) playerAct();
    addStats(settle(5 * 60e3));
  }
  addStats(settle(12 * 3600e3));   // 离线 12h（cap）
  addStats(settle(11.5 * 3600e3)); // 离线 11.5h（共 23.5h）
  var s = G.save;
  checkMilestones(s);
  var rm = T.realm[realmRank(s.player.realm)];
  var date = new Date(simTime).toISOString().slice(5, 10);
  console.log("Day" + day + " " + date + "\t" + rm.name + (rm.layers > 1 ? s.player.layer + "层" : "") +
    "\t" + G.money.fmt(s.money) +
    "\t" + (s.money >= m0 ? "+" : "") + G.money.fmt(Math.abs(s.money - m0)) +
    "\t" + s.combat.ch + "-" + (s.combat.stage + 1) +
    "\tLv" + s.basin.lv +
    "\tLv" + s.combat.puppetLv +
    "\t" + mainSource());
}

// ---------- 里程碑 + 门禁 ----------
console.log("");
var msTxt = MILESTONES.map(function (m) {
  return m.name + "=" + (firstDay[m.id] ? "Day" + firstDay[m.id] : "未达成");
}).join("  ");
console.log("[里程碑] " + msTxt);

function gateOk(actual, target) {
  return actual != null && actual >= target / 2 && actual <= target * 1.5;
}
var gZhuji = gateOk(firstDay.zhuji, 2);
var gJindan = gateOk(firstDay.jindan, 7);
console.log("[门禁] 筑基 Day2±50%（1~3 天）: 实际 " + (firstDay.zhuji ? "Day" + firstDay.zhuji : "未达成") + (gZhuji ? "  PASS" : "  FAIL"));
console.log("[门禁] 金丹 Day7±50%（3.5~10.5 天）: 实际 " + (firstDay.jindan ? "Day" + firstDay.jindan : "未达成") + (gJindan ? "  PASS" : "  FAIL"));
if (gZhuji && gJindan) {
  console.log("SIM PASS");
  process.exit(0);
} else {
  console.log("SIM FAIL（门禁超差 → 回 tables.js 调数重跑，不许动 systems 代码凑数）");
  process.exit(1);
}
