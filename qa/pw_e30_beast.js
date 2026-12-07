// E30 灵兽参战化 E2E · 浏览器注入脚本（qa/pw_e30_beast.js）[E3 v1.44 只写不跑]
// 作用：在浏览器端（http://127.0.0.1:18923 页面）注入执行——跳命名弹窗 → 种子 77 →
//       开仙魔塔局逐层击杀推进至第 10 层 Boss（灵气灌满+塞灵击一套击杀循环）→ 首杀掉梦貘蛋 →
//       断言 flags.beast.got.mengmo / Dufa.state().hpMax=108+3=111 → pvp 起手恒 120（公平不加）→
//       置灵鹤 lv5 → C.fight() 第 1 回合追伤断言（r1 − r2/2 = round(5%×P×1.10)）→
//       灵兽页断言梦貘卡（斗法局心火上限 +3 · 仙魔塔第 10 层文案）→ console 0 错误。
//
// 【lead 执行说明】
//   1. 启动 exe 或 launch.py（pywebview http 端口 18923）→ 浏览器/注入通道打开页面。
//   2. 本脚本内容【零单引号】（playwright-cli eval 包装铁律）：lead 用 base64 atob 注入最稳——
//      base64 -w0 qa/pw_e30_beast.js 得 s → eval(atob("s"))；直接 run-code 注入亦可。
//   3. 断言读点（返回 JSON）：
//      out.towerOk = true（塔局开局）；out.floors = 10（推进层数）；out.mengmoGot = true（首杀掉蛋孵化）；
//      out.mengmoLv = 1；out.hpMax = 111（108+3，梦貘 lv1 心火）；out.pvpHpMax = 120（公平不加）；
//      out.chaseOk = true（灵鹤 lv5 追伤公式命中）；out.chase = 追伤数值；
//      out.beastCard 含「梦貘·织梦」与「斗法局心火上限」与「仙魔塔第 10 层」；
//      out.relicCnt ≥ 1（层 10 Boss 照常掉法宝）；out.errs = 0（console 错误计数）。
//   4. 截图：lead 在注入后用 playwright-cli screenshot 截灵兽页四卡（梦貘卡新效果文案）
//      与战斗页战报（灵鹤追伤首回合）各一张。
//   5. 重跑注意：脚本重置存档种子并重开塔局（flags.beast 先清），可重复注入；若中途断言失败
//      返回 JSON 含 step/fail 信息便于定位。
//
// 注意：本脚本只写不跑（e6-impl 禁令）；由 lead 在收尾 E2E 时执行。
(function () {
  var out = { step: "beast-e3-e2e" };
  window.__errs = window.__errs || [];
  window.addEventListener("error", function (e) { window.__errs.push(String(e && e.message || e)); });
  var G = window.XGame, B = window.XGameBeast, D = window.XGameDufa, C = window.XGameCombat;
  if (!G || !B || !D || !C) return JSON.stringify({ step: "beast-e3-e2e", fatal: "XGame/XGameBeast/XGameDufa/XGameCombat 未加载" });
  // 跳命名弹窗（新档）+ 重置灵兽槽（可重复注入）
  var ns = document.getElementById("name-skip");
  if (ns) ns.click();
  G.save.seed = 77;
  delete G.save.flags.beast;
  delete G.save.flags.dufa;
  // 开塔局 + 逐层击杀推进（灵气灌满 + enemy 至 1 血 + 塞灵击，照 smoke twKill139 口径）
  var st = D.start("tower");
  out.towerOk = !!(st && st.ok);
  if (!out.towerOk) return JSON.stringify(out);
  var run = G.save.flags.dufa.run;
  function killFloor() {
    run.energy = 9;
    run.enemy.hp = 1;
    run.hand.push({ id: "lingji", lvl: 0 });
    return D.playCard(run.hand.length - 1);
  }
  var i, k, c;
  for (i = 1; i <= 9; i++) {
    k = killFloor();
    if (!(k && k.ok && k.defeated === "tower")) return JSON.stringify({ step: out.step, fail: "层 " + i + " 击杀失败", ret: k });
    c = D.chooseCard(0);
    if (!(c && c.ok)) return JSON.stringify({ step: out.step, fail: "层 " + i + " 三选一失败", ret: c });
  }
  out.floors = run.floor;
  out.relicCnt = run.relicIds.length;
  if (out.floors !== 10) return JSON.stringify({ step: out.step, fail: "未推进到层 10", floor: run.floor });
  k = killFloor();
  out.tenthKill = !!(k && k.ok && k.defeated === "tower");
  if (!out.tenthKill) return JSON.stringify({ step: out.step, fail: "层 10 Boss 击杀失败", ret: k });
  // 首杀掉梦貘（got 判定防重发；beast:got → UI toast）
  var b = G.save.flags.beast;
  out.mengmoGot = !!(b && b.got && b.got.mengmo);
  out.mengmoLv = b && b.lv ? (b.lv.mengmo || 0) : 0;
  if (!out.mengmoGot) return JSON.stringify({ step: out.step, fail: "层 10 Boss 未掉梦貘蛋" });
  // 孵化后斗法心火：hpMaxOf 口径（meta lvl0 → 108+3×1=111）
  D.abandon();
  out.hpMax = D.state().hpMax;
  out.hpMaxOk = out.hpMax === (108 + 3 * out.mengmoLv);
  // pvp 公平：起手恒 120（梦貘已收服仍不加）
  var pv = D._pvpStartLocal("host");
  out.pvpHpMax = (pv && pv.ok && G.save.flags.dufa.run) ? G.save.flags.dufa.run.hpMax : null;
  out.pvpHpMaxOk = out.pvpHpMax === 120;
  // 灵鹤追伤（第 1 回合追加，第 2 回合不含）：置灵鹤 lv5 → fight 校验 r1 − r2/2 = round(5%×P×1.10)
  if (G.save.flags.dufa.run) D.abandon();
  G.save.flags.beast.got.crane = true;
  G.save.flags.beast.lv.crane = 5;
  var P = C.powerOf();
  var chase = Math.round(0.05 * P * 1.10);
  out.chase = chase;
  var f = C.fight();
  out.chaseOk = !!(f && f.log && f.log.length >= 2 && Math.abs((f.log[0].dmg - f.log[1].dmg / 2) - chase) < 1e-6);
  // 灵兽页 UI：梦貘卡文案（斗法心火 + 塔掉落来源）
  window.XGameTabs.activate("beast");
  window.XGameBeastUI.render();
  var bb = document.getElementById("beast-body");
  out.beastCard = bb ? bb.textContent : null;
  out.beastCardOk = !!(out.beastCard && out.beastCard.indexOf("梦貘·织梦") >= 0 &&
    out.beastCard.indexOf("斗法局心火上限") >= 0 && out.beastCard.indexOf("仙魔塔第 10 层") >= 0);
  out.errs = window.__errs.length;
  return JSON.stringify(out);
})();
