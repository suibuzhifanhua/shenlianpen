// E27 仙魔塔 E2E · 浏览器注入脚本（qa/pw_e27_tower.js）
// 作用：在浏览器端（http://127.0.0.1:18923 页面）注入执行——跳命名弹窗 → 切斗法 tab →
//       道场主视图断言「仙魔塔」入口按钮 + 历史最高层 chip → 点仙魔塔开局 →
//       实点出牌 1 层（bounded：可出尽出 + 结束回合）→ 三选一点选 → 第 2 层 forceFinish 击杀 →
//       第 3 层死亡（濒死 + 结束回合）→ 塔结算视图 → 断言 floor/xp/towerBest/新纪录/console 0 错误。
//
// 【lead 执行说明】
//   1. 启动 exe 或 launch.py（pywebview http 端口 18923）→ 浏览器/注入通道打开页面。
//   2. playwright-cli open http://127.0.0.1:18923 → 注入本脚本（run-code）。
//      脚本自带 window.confirm 置真钩子（塔退出确认弹窗自动通过，本脚本走死亡结算无需确认）。
//   3. 断言读点：
//      out.hasTowerBtn = 道场入口按钮存在；
//      out.bestChip0 = 开局前历史最高层文案（新档「第 0 层」）；
//      out.mode = "tower" / out.floorKill1 = 1 / out.sawChoice3 = true（层间三选一）；
//      out.floorKill2 = 2（forceFinish 第 2 层）；
//      out.died = true（第 3 层濒死结束回合死亡）；
//      out.settleTitle 含「仙魔塔止步第 3 层 · 新纪录」；
//      out.settleXp = 9（3 层×xpPerFloor 3）；out.best = 3；out.newBest = true；
//      out.moneyUnchanged = true（塔局全程灵石不变）；out.errs = 0。
//   4. 截图：lead 在注入后用 playwright-cli screenshot 截道场入口 + 塔战斗横幅（Boss 层标记）
//      + 塔结算视图各一张。
//   5. 重跑注意：脚本可重复注入（二次进塔走 best 保持路径，newBest=false 为预期）。
//
// 注意：本脚本只写不跑（e1-impl 禁令）；由 lead 在收尾 E2E 时执行。
(function () {
  var out = { step: "tower-e2e" };
  window.__errs = window.__errs || [];
  var G = window.XGame, X = window.XGameDufa;
  if (!G || !X) return JSON.stringify({ step: "tower-e2e", fatal: "XGame/XGameDufa 未加载" });
  window.confirm = function () { return true; }; // 退出确认弹窗自动通过（本脚本主路径走死亡，钩子兜底）
  // 跳命名弹窗（新档）
  var ns = document.querySelector("#name-skip");
  if (ns) ns.click();
  // 若上局残留（重跑）先按塔口径退出（quit 与死亡同待遇结算）
  var st0 = X.state();
  if (st0 && st0.run) X.abandon();
  if (st0 && st0.lastSettle) X.dismissSettle();
  // 切斗法 tab + 道场主视图
  window.XGameTabs.activate("dufa");
  window.XGameDufaUI.render();
  // 道场入口断言 + 点仙魔塔
  var towerBtn = document.getElementById("df-tower");
  out.hasTowerBtn = !!towerBtn;
  var bestChip = document.querySelector("#dufa-body .df-startrow .df-chip.df-meta");
  out.bestChip0 = bestChip ? bestChip.textContent : null;
  out.money0 = G.save.money;
  if (!towerBtn) return JSON.stringify(out);
  towerBtn.click();
  var st1 = X.state();
  out.mode = st1.run && st1.run.mode;
  out.floorStart = st1.run && st1.run.floor;
  out.moneyAfterStart = G.save.money; // 免入场费：应与 money0 相同
  out.enemy1 = st1.run && st1.run.enemy ? st1.run.enemy.name : null;
  out.battleBanner = (document.querySelector("#dufa-body .df-banner") || {}).textContent || null;
  // 层 1：实点出牌（bounded）→ 结束回合 → 击杀（forceFinish 兜底，手法参照 pw_e24）
  function forceFinish() {
    var st = X.state();
    var r = st.run;
    r.energy = 99;
    r.enemy.hp = 1;
    r.hand.push({ id: "lingji", lvl: 0 });
    X.playCard(r.hand.length - 1);
  }
  var plays = 0;
  for (var i = 0; i < 8; i++) {
    var stp = X.state();
    if (!stp.run || stp.run.phase !== "battle") break;
    var before = stp.run.enemy.hp;
    var btn = document.querySelector("#dufa-body .df-cplay:not([disabled])");
    if (!btn) break;
    btn.click();
    plays++;
    var stq = X.state();
    if (!stq.run) break;
    if (stq.run.enemy && stq.run.enemy.hp >= before) { /* 未破防继续 */ }
  }
  out.realPlays = plays;
  var st2 = X.state();
  if (st2.run && st2.run.phase === "battle") forceFinish();
  var st3 = X.state();
  out.floorKill1 = st3.run ? st3.run.floor : null; // 击杀后 floor=2（到达层计数）
  out.sawChoice3 = !!(st3.run && st3.run.pending && st3.run.pending.kind === "choice3");
  // 三选一点选（实点，降级直调）→ 推进层 2
  var ci = document.querySelector("#dufa-body [data-df-ci]");
  if (ci) ci.click(); else X.chooseCard(0);
  var st4 = X.state();
  out.floor2 = st4.run && st4.run.floor;
  // 层 2：forceFinish 击杀 → 层 3
  if (st4.run && st4.run.phase === "battle") forceFinish();
  var st5 = X.state();
  out.floorKill2 = st5.run ? st5.run.floor : null; // 3
  var ci2 = document.querySelector("#dufa-body [data-df-ci]");
  if (ci2) ci2.click(); else X.chooseCard(0);
  // 层 3：濒死 + 结束回合 → 死亡结算（塔分流）
  var st6 = X.state();
  if (st6.run) {
    st6.run.hp = 1;
    X.endTurn();
  }
  var fin = X.state();
  out.died = !!(fin.lastSettle && fin.lastSettle.result === "loss");
  out.settleMode = fin.lastSettle && fin.lastSettle.mode;
  out.settleFloor = fin.lastSettle && fin.lastSettle.floor;
  out.settleXp = fin.lastSettle && fin.lastSettle.xp;
  out.best = fin.lastSettle && fin.lastSettle.best;
  out.newBest = fin.lastSettle && fin.lastSettle.newBest;
  out.settleEl = !!document.querySelector("#dufa-body .df-settle");
  out.settleTitle = (document.querySelector("#dufa-body .df-settle-title") || {}).textContent || null;
  out.moneyUnchanged = G.save.money === out.money0; // 塔局全程灵石不变
  out.dailyWon = fin.daily ? fin.daily.won : null; // 期望 null（不核销 daily）
  out.weeklyPlayed = fin.weekly ? fin.weekly.played : null; // 期望 null（不计 weekly）
  out.stateBest = X.state().towerBest;
  // 回道场 → 历史最高层 chip 更新
  var cont = document.getElementById("df-continue");
  if (cont) cont.click();
  var bestChip2 = document.querySelector("#dufa-body .df-startrow .df-chip.df-meta");
  out.bestChip1 = bestChip2 ? bestChip2.textContent : null; // 期望「历史最高 第 3 层」
  out.errs = window.__errs || [];
  return JSON.stringify(out);
})()
