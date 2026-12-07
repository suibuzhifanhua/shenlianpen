(function () {
  var out = { step: "dufa-e2e" };
  var G = window.XGame, X = window.XGameDufa;
  out.globals = Object.keys(window).filter(function (k) { return k.indexOf("XGame") === 0; }).length;
  out.tabs = document.querySelectorAll(".tabs button").length;
  // 新档 money=50 < 300 入场 → 测试垫资（仅 E2E 用）
  G.save.money = 2000;
  G.saveNow();
  XGameTabs.activate("dufa");
  var startBtn = document.getElementById("df-start");
  out.hasStart = !!startBtn;
  if (startBtn) startBtn.click();
  var st = X.state();
  out.runStarted = !!st.run;
  out.enemy = st.run ? st.run.enemy.name : null;
  out.handCount = st.run ? st.run.hand.length : 0;
  out.handIds = st.run ? st.run.hand.map(function (c) { return c.id; }).join(",") : "";
  var cardEls = document.querySelectorAll("#dufa-body .df-card").length;
  out.cardEls = cardEls;
  // 脚本化对打：按手牌序出可出牌 → 结束回合（≤12 回合）
  var turns = 0;
  while (X.state().run && turns < 12) {
    turns++;
    var plays = 0;
    while (plays < 12) {
      var stt = X.state();
      if (!stt.run) break;
      var idx = -1;
      stt.run.hand.forEach(function (c, i) {
        if (idx < 0 && window.TABLES.dufa.cards[c.id].cost <= stt.run.energy) idx = i;
      });
      if (idx < 0) break;
      var r = X.playCard(idx);
      if (!r.ok) break;
      plays++;
    }
    if (!X.state().run) break;
    X.endTurn();
  }
  var fin = X.state();
  out.turns = turns;
  out.result = fin.lastSettle ? fin.lastSettle.result : "running";
  out.blessed = fin.lastSettle ? fin.lastSettle.blessed : null;
  out.dailyWon = fin.daily.won;
  out.money = G.save.money;
  out.cult = G.save.player.cult;
  out.xp = fin.meta.xp;
  out.settleEl = !!document.querySelector("#dufa-body .df-settle");
  // 结算页 → 回道场
  var cont = document.getElementById("df-continue");
  out.hasContinue = !!cont;
  if (cont) cont.click();
  out.backDojo = !!document.getElementById("df-start");
  out.errs = window.__errs || [];
  return JSON.stringify(out);
})()
