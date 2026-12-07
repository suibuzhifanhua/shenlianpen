// E29 道祖试炼 E2E · 浏览器注入脚本（qa/pw_e29_daozu.js）[E6 v1.44 只写不跑]
// 作用：在浏览器端（http://127.0.0.1:18923 页面）注入执行——跳命名弹窗 → 造仙天+通关态 →
//       切战斗 tab → 断言「道祖试炼」卡出现（Boss hp/atk 预览 + 道纹计数行）→
//       裸战力点「挑战道祖」（必败）→ 断言败北无损（灵石/道纹不动、按钮仍可挑战）→
//       傀儡拉满提战力再挑战（必胜）→ 断言道纹 +1 / 灵石 +50000 / 按钮禁用显「已斩（本周）」→
//       console 0 错误。
//
// 【lead 执行说明】
//   1. 启动 exe 或 launch.py（pywebview http 端口 18923）→ 浏览器/注入通道打开页面。
//   2. 本脚本内容【零单引号】（playwright-cli eval 包装铁律）：lead 用 base64 atob 注入最稳——
//      base64 -w0 qa/pw_e29_daozu.js 得 s → eval(atob("s"))；直接 run-code 注入亦可（内容无双引号冲突）。
//   3. 断言读点（返回 JSON）：
//      out.hasCard = true（道祖试炼卡出现）；out.hasBtn = true（#daozu-btn）；
//      out.previewLine 含「敌生命」与「我方战力」（Boss hp/atk 预览）；
//      out.daowenLine 含「道纹 0/10 · 修为 +0%」；
//      out.loseOk = true（裸战力挑战返回 lost）；out.moneyAfterLose = 灵石不变；out.daowenAfterLose = 0；
//      out.winOk = true（傀儡拉满后挑战胜利）；out.daowen = 1；out.moneyGain = 50000；
//      out.slain = true；out.btnDisabled = true；out.btnText 含「已斩（本周）」；
//      out.errs = 0（console 错误计数）。
//   4. 截图：lead 在注入后用 playwright-cli screenshot 截战斗页道祖卡（败北态 + 已斩态）各一张。
//   5. 重跑注意：脚本会重置 flags.daozu/daowen 再校准（每周 Boss 键随当天日期变化，同周重跑
//      先删 flags.daozu 令其重锚——脚本已内置清理，可重复注入）。
//
// 注意：本脚本只写不跑（e6-impl 禁令）；由 lead 在收尾 E2E 时执行。
(function () {
  var out = { step: "daozu-e2e" };
  window.__errs = window.__errs || [];
  window.addEventListener("error", function (e) { window.__errs.push(String(e && e.message || e)); });
  var G = window.XGame, C = window.XGameCombat, UI = window.XGameCombatUI;
  if (!G || !C || !UI) return JSON.stringify({ step: "daozu-e2e", fatal: "XGame/XGameCombat/XGameCombatUI 未加载" });
  // 跳命名弹窗（新档）
  var ns = document.getElementById("name-skip");
  if (ns) ns.click();
  // 造资格态：通关 7-5 + 仙天境界；清理道祖/道纹惰性键保证首跑校准
  G.save.flags.conquered = true;
  G.save.player.realm = "xiantian";
  delete G.save.flags.daozu;
  delete G.save.flags.daowen;
  var money0 = G.save.money;
  var daowen0 = G.save.flags.daowen || 0;
  // 切战斗 tab + 首绘（conquered 分支：巡猎卡 + 道祖卡）
  window.XGameTabs.activate("combat");
  UI.render();
  var body = document.getElementById("combat-body");
  out.hasCard = body.textContent.indexOf("道祖试炼") >= 0;
  var btn = document.getElementById("daozu-btn");
  out.hasBtn = !!btn;
  out.previewLine = (body.textContent.match(/敌生命 \d+ · 敌攻击 \d+ · 我方战力 \d+[^\n]*/) || [""])[0];
  out.daowenLine = (body.textContent.match(/道纹 \d+\/\d+ · 修为 \+\d+%(）)?/) || [""])[0];
  if (!btn) return JSON.stringify(out);
  // 裸战力挑战（Boss 略超当前战力 → 必败、无损可再战）
  var r1 = C.daozuFight();
  out.loseOk = !!(r1 && r1.ok && !r1.win && r1.lost);
  out.moneyAfterLose = G.save.money === money0;
  out.daowenAfterLose = (G.save.flags.daowen || 0) === daowen0;
  UI.render();
  body = document.getElementById("combat-body");
  btn = document.getElementById("daozu-btn");
  out.btnStillEnabled = !!(btn && !btn.disabled);
  // 傀儡拉满提战力（总伤 ≈ 10.5×P ≥ hp 2.4×P）→ 必胜首杀
  G.save.combat.puppetLv = C.PUPPET_MAX;
  var r2 = C.daozuFight();
  out.winOk = !!(r2 && r2.ok && r2.win);
  out.daowen = G.save.flags.daowen || 0;
  out.moneyGain = G.save.money - money0;
  out.slain = !!(G.save.flags.daozu && G.save.flags.daozu.slain);
  UI.render();
  body = document.getElementById("combat-body");
  btn = document.getElementById("daozu-btn");
  out.btnDisabled = !!(btn && btn.disabled);
  out.btnText = btn ? btn.textContent : null;
  out.errs = window.__errs.length;
  return JSON.stringify(out);
})();
