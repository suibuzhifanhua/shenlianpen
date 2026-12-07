// E32b P2 多人玩法优化 E2E · 浏览器侧脚本（qa/pw_e32_pvp2.js）
// 作用：单页内用 _pvpTest 钩子模拟 host+client 本地对打（捕获帧当传输层，不需要真 WS 对端）：
//       Phase H（host 侧）：_pvpStartLocal(host) → 注入 hello 帧 → 捕获 start 帧（断言带 comp:1）→
//                           host 出牌 + 结束回合 → 捕获 turn 帧 → pvpQuit 收尾。
//       Phase L（lastAddr）：pvpJoin 发起（桩地址）→ 断言 lastAddr 记忆 + 连接输入框默认值回填。
//       Phase C（client 侧）：_pvpStartLocal(client) → 注入 start 帧（comp:1）→ 断言起手灵气 3+1=4 →
//                           回放 host turn 帧（本地权威结算）→ client 出牌 + 结束回合 →
//                           注入 end 帧（winner=client）→ win 结算 → 渲染断言结算战况行。
//       断言读点：clientEnergyAfterStart=4 / startFrameComp=1 / lastAddr / addrInputValue /
//                 settleLine（含 历经 N 回合 · 我方余 X / 对手余 Y） / errs=0。
//
// 【lead 执行说明（只写不跑，由 lead 收尾时执行）】
//   1. 启动浏览器通道即可（无需 exe host 对端）：playwright-cli open http://127.0.0.1:18923
//      （或本地 index.html 静态服务）。本脚本全部走 _pvpTest 钩子与捕获帧，不依赖真联机。
//   2. 注入方式（零单引号铁律）：base64 -w0 qa/pw_e32_pvp2.js 取摘要，在 run-code 里
//      eval(atob("BASE64")) 注入执行（脚本内无单引号，base64 路径安全）。
//   3. 返回值为 JSON 字符串，校验字段：out.startFrameComp===1、out.clientEnergyBase===3、
//      out.clientEnergyAfterStart===4、out.settleResult==="win"、out.settleLine 含「历经」与「战况」、
//      out.lastAddr==="10.0.0.2:18925"、out.addrInputFilled===true、out.errs===0。
//   4. 截图：lead 在注入后对结算视图 screenshot 一张（战况行目检：历经 N 回合 · 我方余 X / 对手余 Y）。
//   5. 本脚本不改任何存档持久设置（对局作废收尾，不进胜负计数）。
//
// 注意：本脚本只写不跑（p2-pvp 禁令）；由 lead 在收尾 E2E 时执行。
(function () {
  var out = { step: "pvp-e32b-p2" };
  window.__errs = window.__errs || [];
  window.addEventListener("error", function (e) { window.__errs.push(String(e.message || e)); });
  var G = window.XGame, X = window.XGameDufa;
  if (!G || !X) return JSON.stringify({ step: "pvp-e32b-p2", fatal: "XGame/XGameDufa 未加载" });
  // 跳命名弹窗（新档）
  var ns = document.querySelector("#name-skip");
  if (ns) ns.click();
  // 残留对局清理（重跑防污染）
  if (X.state().run && X.state().run.mode === "pvp") X.pvpQuit();
  var cap = X._pvpTest.sentFrames;
  cap.length = 0;
  // ========== Phase H：host 侧（托管在浏览器通道无桥 → 帧走捕获） ==========
  var h0 = X._pvpStartLocal("host");
  out.hostBuilt = !!(h0 && h0.ok);
  var hr = X.state().run;
  out.hostEnergyBase = hr ? hr.energy : null; // host 起手 3（无补偿）
  // 注入 hello 帧（模拟 client 连入）→ host 回发 start 帧（应带 comp:1）+ 转 battle
  var hel = X._pvpTest.onPeer({ t: "hello", name: "对手" });
  out.helloOk = !!(hel && hel.ok);
  var startF = null;
  for (var i = 0; i < cap.length; i++) { if (cap[i].t === "start") startF = cap[i]; }
  out.startFrameComp = startF ? (startF.pvp ? startF.pvp.comp : null) : null;
  out.startFrameEnergy = startF ? (startF.pvp ? startF.pvp.energy : null) : null;
  // host 出牌（可出尽出）+ 结束回合 → 捕获 turn 帧
  var plays = 0;
  for (var k = 0; k < 8; k++) {
    var stp = X.state();
    if (!stp.run || stp.run.phase !== "battle") break;
    var idx = -1;
    stp.run.hand.forEach(function (c, j) {
      var def = window.TABLES.dufa.cards[c.id];
      if (idx < 0 && def.cost <= stp.run.energy) idx = j;
    });
    if (idx < 0) break;
    var pr = X.playCard(idx);
    if (!pr.ok) break;
    plays++;
  }
  out.hostPlays = plays;
  var er = X.endTurn();
  out.hostEndTurnOk = !!(er && er.ok && er.acted === "pvp");
  var hostTurnF = null;
  for (var m = cap.length - 1; m >= 0; m--) { if (cap[m].t === "turn") { hostTurnF = cap[m]; break; } }
  out.hostTurnCaptured = !!hostTurnF;
  // host 收尾作废（quit 帧捕获 + 本地 void，不进计数；lastAddr 不受影响）
  X.pvpQuit();
  out.hostRunCleared = !X.state().run;
  // ========== Phase L：lastAddr 连接地址记忆 + 输入框默认值回填 ==========
  var jr = X.pvpJoin("10.0.0.2:18925");
  out.joinAccepted = !!(jr && jr.ok);
  out.lastAddr = (X.state().lastAddr || null);
  // 回道场主视图渲染 → 输入框 value 应预填 lastAddr
  window.XGameDufaUI.render();
  var addrInput = document.getElementById("df-pvp-addr");
  out.addrInputValue = addrInput ? addrInput.value : null;
  out.addrInputFilled = !!(addrInput && addrInput.value === "10.0.0.2:18925");
  // 连接收尾（对局作废；lastAddr 保留）
  X.pvpQuit();
  out.lastAddrAfterQuit = X.state().lastAddr;
  // ========== Phase C：client 侧（后手补偿 + 本地对打回放 + 结算战况行） ==========
  var c0 = X._pvpStartLocal("client");
  out.clientBuilt = !!(c0 && c0.ok);
  var cr0 = X.state().run;
  out.clientEnergyBase = cr0 ? cr0.energy : null; // 构造时 base 3
  // 注入 start 帧（host 实发的 startF 原样回放：带 comp:1）→ 起手灵气 3+1=4
  var sres = X._pvpTest.onPeer(startF);
  out.startApplied = !!(sres && sres.ok);
  var cr1 = X.state().run;
  out.clientEnergyAfterStart = cr1 ? cr1.energy : null; // 期望 4
  // 回放 host turn 帧（client 本地权威结算：扣血 + phase=battle）
  var tres = X._pvpTest.onPeer(hostTurnF);
  out.turnApplied = !!(tres && tres.ok);
  var cr2 = X.state().run;
  out.clientHpAfterHostTurn = cr2 ? cr2.hp : null;
  out.clientPhaseAfterTurn = cr2 ? cr2.phase : null;
  // client 出牌 + 结束回合（帧捕获当回执）
  var playsC = 0;
  for (var p = 0; p < 8; p++) {
    var stc = X.state();
    if (!stc.run || stc.run.phase !== "battle") break;
    var idxC = -1;
    stc.run.hand.forEach(function (c, j) {
      var def = window.TABLES.dufa.cards[c.id];
      if (idxC < 0 && def.cost <= stc.run.energy) idxC = j;
    });
    if (idxC < 0) break;
    var prC = X.playCard(idxC);
    if (!prC.ok) break;
    playsC++;
  }
  out.clientPlays = playsC;
  var erC = X.endTurn();
  out.clientEndTurnOk = !!(erC && erC.ok && erC.acted === "pvp");
  // 注入 end 帧（winner=client → client win 结算）
  var endRes = X._pvpTest.onPeer({ t: "end", winner: "client" });
  out.settleResult = endRes ? endRes.result : null;
  var ls = X.state().lastSettle || {};
  out.settleTurns = ls.turns;
  out.settleSelfHp = ls.selfHp;
  out.settlePeerHp = ls.peerHp;
  // 渲染结算视图 → 断言战况行（复用 df-settle-line，文本含「历经 N 回合 · 我方余 X / 对手余 Y」）
  window.XGameDufaUI.render();
  var bodyEl = document.getElementById("dufa-body");
  var html = bodyEl ? bodyEl.innerHTML : "";
  out.settleVisible = html.indexOf("df-settle") >= 0;
  out.settleLine = html.indexOf("战况") >= 0 && html.indexOf("历经") >= 0 && html.indexOf("对手余") >= 0;
  out.settleLineClass = html.indexOf("df-settle-line") >= 0;
  // 汇总判定
  out.pass = out.hostBuilt && out.helloOk && out.startFrameComp === 1 && out.hostEndTurnOk &&
    out.hostTurnCaptured && out.hostRunCleared && out.joinAccepted &&
    out.lastAddr === "10.0.0.2:18925" && out.addrInputFilled && out.clientBuilt &&
    out.clientEnergyBase === 3 && out.clientEnergyAfterStart === 4 && out.startApplied &&
    out.turnApplied && out.clientEndTurnOk && out.settleResult === "win" &&
    out.settleVisible && out.settleLine && out.settleLineClass;
  out.errs = (window.__errs || []).length;
  return JSON.stringify(out);
})()
