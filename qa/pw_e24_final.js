(function () {
  var out = { step: "final" };
  var G = window.XGame, X = window.XGameDufa;
  window.XGameTabs.activate("dufa");
  // 结算页 → 回道场
  out.onSettle = !!document.querySelector("#dufa-body .df-settle");
  var cont = document.getElementById("df-continue");
  out.hasContinue = !!cont;
  if (cont) cont.click();
  out.backOnMain = !!document.getElementById("df-start");
  // 周奖励：设本周完局=3 → 领取
  var st = X.state();
  out.weeklyPlayedBefore = st.weekly ? st.weekly.played : null;
  var wk = G.save.flags.dufa.weekly;
  wk.played = 3;
  window.XGameDufaUI.render(); // 重绘刷新领取按钮态（canClaim=played>=target 且未领）
  var wbtn = document.getElementById("df-weekly");
  out.weeklyBtnFound = !!wbtn;
  out.weeklyDisabled = wbtn ? !!wbtn.disabled : null;
  var moneyBefore = G.save.money;
  var xpBefore = X.state().meta.xp;
  var out2 = null;
  if (wbtn && !wbtn.disabled) {
    wbtn.click();
    var st2 = X.state();
    out2 = {
      money: G.save.money, moneyDelta: G.save.money - moneyBefore,
      xp: st2.meta.xp, xpDelta: st2.meta.xp - xpBefore,
      claimed: st2.weekly.claimed
    };
  }
  out.weeklyResult = out2;
  out.errs = window.__errs || [];
  out.totalErrs = (window.__errs || []).length;
  return JSON.stringify(out);
})()
