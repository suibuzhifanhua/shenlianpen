(function () {
  var G = window.XGame, X = window.XGameDufa, A = window.XGameAuto;
  var out = { step: "dufa-origin" };
  G.save.money = 20000;
  A.setOn(true);
  out.dufaToggle = A.state().dufa;
  // 手动开局（= UI 点「开始」的 X.start("full")，by 默认 manual）
  var r = X.start("full");
  out.startOk = !!r.ok;
  var s1 = X.state();
  out.runBy = s1.run ? s1.run.by : null;
  out.runPresent = !!s1.run;
  // 托管 tick：手动局不应被脚本接管（run 仍在、未结算）
  G.offlineSettle(1000);
  var s2 = X.state();
  out.notHijacked = !!s2.run && !s2.lastSettle;
  // 手动局脚本打完 → 结算 by=manual
  var guard = 0;
  while (X.state().run && guard++ < 60) {
    var st = X.state();
    var idx = -1;
    st.run.hand.forEach(function (c, i) { if (idx < 0 && window.TABLES.dufa.cards[c.id].cost <= st.run.energy) idx = i; });
    if (idx < 0) { var e = X.endTurn(); if (!e.ok) break; } else { X.playCard(idx); }
  }
  var s3 = X.state();
  out.settleBy = s3.lastSettle ? s3.lastSettle.by : null;
  // 托管 tick：手动局结算不应被清（留玩家看）
  G.offlineSettle(1000);
  var s4 = X.state();
  out.settleKept = !!s4.lastSettle;
  // 收尾
  if (s4.lastSettle) X.dismissSettle();
  A.setOn(false);
  out.errs = (window.__errs || []).length;
  return JSON.stringify(out);
})()
