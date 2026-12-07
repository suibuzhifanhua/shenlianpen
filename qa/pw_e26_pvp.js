// E26 斗法联机 PVP E2E · 浏览器侧（client）脚本（qa/pw_e26_pvp.js）
// 作用：在浏览器端（http://127.0.0.1:18923 页面）注入执行——跳命名弹窗 → 切斗法 tab →
//       点「联机·连接」→ 填 ws://127.0.0.1:18925 → 确认 → 等 start 帧 → 出牌 N 次 →
//       断言 peer.hp 变化 / console 0 错误。
//
// 【lead 执行时的双端操作顺序（重要）】
//   1. 启动 exe 侧（桌面 host）：运行打包 exe 或 launch.py → 主窗斗法 tab → 点「联机·托管」
//      → toast 应显示「托管已就绪（端口 18925）」。此步需在浏览器注入本脚本【之前】完成
//      （本脚本假定 exe host 已开，不自动点托管）。
//   2. 浏览器侧：playwright-cli open http://127.0.0.1:18923 → 注入本脚本（run-code）。
//   3. 对局自动走 host 先手：host 出牌并结束回合 → client（浏览器）收 turn 帧解锁行动 →
//      本脚本自动出牌 + 结束回合 → 双端各走 1-2 个回合后返回 JSON 快照。
//   4. 断言读点：out.peerHpChanged（peer.hp 与初始 120 有差 = 收到对端伤害结算）/
//      out.errs = 0 / out.phase 流转 waitPeer→battle→waitPeer。
//   5. 截图：lead 在注入后用 playwright-cli screenshot 截取浏览器侧对战画面 +
//      exe 主窗画面各一张（对比双端 peer/心火镜像一致）。
//
// 注意：本脚本只写不跑（b5-impl 禁令）；由 lead 在双端收尾 E2E 时执行。
(function () {
  var out = { step: "pvp-e2e-client" };
  window.__errs = window.__errs || [];
  var G = window.XGame, X = window.XGameDufa;
  if (!G || !X) return JSON.stringify({ step: "pvp-e2e-client", fatal: "XGame/XGameDufa 未加载" });
  // 跳命名弹窗（新档）
  var ns = document.querySelector("#name-skip");
  if (ns) ns.click();
  // 若上局残留（重跑）先清
  if (X.state().run && X.state().run.mode === "pvp") X.pvpQuit();
  // 切斗法 tab + 回道场主视图
  XGameTabs.activate("dufa");
  window.XGameDufaUI.render();
  // 点「联机·连接」展开输入框（第一次点击仅展开）
  var joinBtn = document.getElementById("df-pvp-join");
  var addrInput = document.getElementById("df-pvp-addr");
  out.hasJoinBtn = !!joinBtn;
  out.hasAddrInput = !!addrInput;
  if (!joinBtn || !addrInput) return JSON.stringify(out);
  joinBtn.click(); // 展开
  out.inputShown = addrInput.style.display !== "none";
  // 填 host 地址 + 确认（第二次点击发起连接）
  addrInput.value = "ws://127.0.0.1:18925";
  joinBtn.click();
  var st0 = X.state();
  out.joinOk = !!(st0.run && st0.run.mode === "pvp" && st0.run.role === "client");
  out.phase0 = st0.run ? st0.run.phase : null;
  // 等 start 帧（host hello 回 start → client 转 battle；超时 8s）
  var waited = 0;
  while (X.state().run && X.state().run.phase === "waitPeer" && waited < 8000) {
    var w0 = Date.now();
    while (Date.now() - w0 < 100) { /* 忙等 100ms（页面注入环境无 setTimeout 破坏性） */ }
    waited += 100;
  }
  var st1 = X.state();
  out.phase1 = st1.run ? st1.run.phase : null;
  out.peerName = st1.run && st1.run.peer ? st1.run.peer.name : null;
  out.peerDeck = st1.run && st1.run.peer ? st1.run.peer.deckName : null;
  out.peerHp0 = st1.run && st1.run.peer ? st1.run.peer.hp : null;
  // 等 host 先手 turn 帧（host 打完第一回合 → client 解锁；超时 12s）
  waited = 0;
  while (X.state().run && X.state().run.phase !== "battle" && waited < 12000) {
    var w1 = Date.now();
    while (Date.now() - w1 < 100) { /* 忙等 */ }
    waited += 100;
  }
  var st2 = X.state();
  out.unlocked = !!(st2.run && st2.run.phase === "battle");
  out.peerHpAfterHostTurn = st2.run && st2.run.peer ? st2.run.peer.hp : null;
  out.selfHpAfterHostTurn = st2.run ? st2.run.hp : null;
  out.selfBlockAfterHostTurn = st2.run ? st2.run.block : null;
  // 出牌 N 次（可出尽出）→ 结束回合（伤害落 pending，帧由 endTurn 发出）
  var plays = 0;
  if (st2.run && st2.run.phase === "battle") {
    for (var i = 0; i < 10; i++) {
      var stp = X.state();
      if (!stp.run || stp.run.phase !== "battle") break;
      var idx = -1;
      stp.run.hand.forEach(function (c, k) {
        var def = window.TABLES.dufa.cards[c.id];
        if (idx < 0 && def.cost <= stp.run.energy) idx = k;
      });
      if (idx < 0) break;
      var pr = X.playCard(idx);
      if (!pr.ok) break;
      plays++;
    }
    var pend = X.state().run;
    out.pendingDmgSent = pend ? (pend.pendingDmg || 0) + (pend.pendingPierce || 0) : null;
    var er = X.endTurn();
    out.endTurnOk = !!er.ok;
  }
  out.plays = plays;
  // 等对方下一帧（回合流转；超时 12s）
  waited = 0;
  while (X.state().run && X.state().run.phase !== "battle" && waited < 12000) {
    var w2 = Date.now();
    while (Date.now() - w2 < 100) { /* 忙等 */ }
    waited += 100;
  }
  var st3 = X.state();
  out.phaseFinal = st3.run ? st3.run.phase : null;
  out.settle = st3.lastSettle ? st3.lastSettle.result : null;
  out.peerHpFinal = st3.run && st3.run.peer ? st3.run.peer.hp : null;
  // 断言读点
  out.peerHpChanged = out.peerHp0 != null && out.peerHpFinal != null && out.peerHp0 !== out.peerHpFinal;
  out.errs = (window.__errs || []).length;
  out.turn = st3.run ? st3.run.turn : null;
  return JSON.stringify(out);
})()
