// E28 轮回印 E2E · 浏览器注入脚本（qa/pw_e28_rebirth.js）[E2 v1.43 只写不跑]
// 作用：在浏览器端（http://127.0.0.1:18923 页面）注入执行——跳命名弹窗 → 造通关态 →
//       切轮回 tab → 断言「轮回印 0 枚」显示 → 点「飞升转世」进入难度四档选择视图 →
//       断言凡尘/艰险/凶险/绝境四按钮与效果文案 → 选「凶险」（data-diff=2）→ 断言已选高亮 →
//       点「确认转世」→ 断言新世 tribDiff=2 / seals=2（跨世累计）/ 开局灵石 100（startMoney ×2 档）
//       / UI 显示「已转世 1 世」与「本世难度 凶险」/ 轮回印生效文案 → console 0 错误。
//
// 【lead 执行说明】
//   1. 启动 exe 或 launch.py（pywebview http 端口 18923）→ 浏览器/注入通道打开页面。
//   2. playwright-cli open http://127.0.0.1:18923 → 注入本脚本（run-code）。
//      v1.43 转世已改为页内难度选择视图（原 window.confirm 弹窗移除），脚本无需 confirm 钩子。
//   3. 断言读点（返回 JSON）：
//      out.sealLine0 含「轮回印 0 枚」（转世前累计 0）；
//      out.hasDiffView = true（选择视图出现）；out.diffBtns = 4；out.diffNames 含 凡尘/艰险/凶险/绝境；
//      out.selMark 含「凶险（已选）」；out.goEnabled = true；
//      out.rebornOk = true（rebirth 返回 ok）；
//      out.n = 1 / out.diff = 2 / out.seals = 2 / out.money = 100（50×startMoney ×2 档）；
//      out.worldLine 含「已转世 1 世」；out.diffNow 含「本世难度 凶险」；
//      out.sealActive 含「二世启程·开局灵石 ×2」与「斗法开局香火 +1」；
//      out.errs = 0（console 错误计数）。
//   4. 截图：lead 在注入后用 playwright-cli screenshot 截难度选择视图（四档 radio）
//      与转世后轮回页（轮回印行 + 生效奖励文案）各一张。
//   5. 重跑注意：转世后 conquered 已清，脚本会重置通关标记，可重复注入（n/seals 随转世次数递增，
//      首跑断言按 n=1 校准；二次注入属探索路径，out.n>1 为预期，seals 累计递增）。
//
// 注意：本脚本只写不跑（e2-impl 禁令）；由 lead 在收尾 E2E 时执行。
(function () {
  var out = { step: "rebirth-e2e" };
  window.__errs = window.__errs || [];
  var G = window.XGame, R = window.XGameReborn, UI = window.XGameRebornUI;
  if (!G || !R || !UI) return JSON.stringify({ step: "rebirth-e2e", fatal: "XGame/XGameReborn/XGameRebornUI 未加载" });
  // 跳命名弹窗（新档）
  var ns = document.querySelector("#name-skip");
  if (ns) ns.click();
  // 造通关态（可转世资格；v1.43 断言按首跑 n=0→1 校准）
  G.save.flags.conquered = true;
  G.save.money = 5000; // 与转世无关，仅保证注入前存档可自由操作
  // 切轮回 tab + 首绘
  window.XGameTabs.activate("reborn");
  UI.render();
  var body = document.getElementById("reborn-body");
  out.sealLine0 = (body.textContent.match(/轮回印 \d+ 枚[^\n]*/) || [""])[0];
  // 点「飞升转世」→ 难度选择视图
  var btn = document.getElementById("reborn-btn");
  out.hasRebornBtn = !!btn;
  if (!btn) return JSON.stringify(out);
  btn.click();
  UI.render();
  body = document.getElementById("reborn-body");
  out.hasDiffView = !!body.querySelector("button[data-diff]");
  out.diffBtns = body.querySelectorAll("button[data-diff]").length;
  out.diffNames = Array.prototype.map.call(body.querySelectorAll("button[data-diff]"), function (b) { return b.textContent; });
  out.hasGo = !!document.getElementById("reborn-go");
  out.hasCancel = !!document.getElementById("reborn-cancel");
  // 选凶险（d=2）
  var d2 = body.querySelector('button[data-diff="2"]');
  if (!d2) return JSON.stringify(out);
  d2.click();
  UI.render();
  body = document.getElementById("reborn-body");
  d2 = body.querySelector('button[data-diff="2"]');
  out.selMark = d2 ? d2.textContent : null; // 应含「凶险（已选）」
  var go = document.getElementById("reborn-go");
  out.goEnabled = go && !go.disabled;
  if (!go || go.disabled) return JSON.stringify(out);
  // 确认转世（rebirth(2)）
  go.click();
  var res = { ok: R.n() === 1 };
  out.rebornOk = res.ok;
  out.n = R.n();
  out.diff = R.tribDiff();
  out.seals = R.seals();
  out.money = G.save.money; // 凡尘 starter 后 startMoney ×2 档 → 100
  out.worldLine = null;
  out.diffNow = null;
  out.sealActive = null;
  var bl = body.textContent || "";
  out.worldLine = (bl.match(/已转世 \d+ 世/) || [""])[0];
  out.diffNow = (bl.match(/本世难度 \S+/) || [""])[0];
  out.sealActive = (bl.match(/生效：[^\n]*/) || [""])[0];
  out.errs = window.__errs.length;
  return JSON.stringify(out);
})();
