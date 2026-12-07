(function () {
  var out = { step: "dojo" };
  var G = window.XGame, X = window.XGameDufa;
  G.save.money = 5000;
  try { if (G.saveNow) G.saveNow(); } catch (e) {}
  window.XGameTabs.activate("dufa");
  var B = function (s) { return document.querySelector("#dufa-body " + s); };
  // 道场·主
  out.startFull = !!document.getElementById("df-start");
  out.startFullEnabled = !!document.getElementById("df-start") && !document.getElementById("df-start").disabled;
  out.startQuick = !!document.getElementById("df-startq");
  out.weeklyCard = !!B(".df-weekly");
  out.weeklyBtn = !!document.getElementById("df-weekly");
  out.navDeck = !!B("[data-df-view=deck]");
  out.navRelic = !!B("[data-df-view=relics]");
  out.chips = document.querySelectorAll("#dufa-body .df-chip").length;
  var st = X.state();
  out.deckCount = st ? st.deckCount : null;
  out.deckMax = st ? st.deckMax : null;
  out.xp = st && st.meta ? st.meta.xp : null;
  out.dailyWon = st && st.daily ? st.daily.won : null;
  out.weeklyPlayed = st && st.weekly ? st.weekly.played : null;
  // 卡组构筑视图
  var dNav = B("[data-df-view=deck]");
  if (dNav) dNav.click();
  out.deckHead = !!B(".df-deck-head");
  out.deckCards = document.querySelectorAll("#dufa-body .df-dcard").length;
  out.roleBtns = document.querySelectorAll("#dufa-body [data-df-role]").length;
  out.roleActive = (document.querySelector("#dufa-body [data-df-role].on") || {}).getAttribute ? document.querySelector("#dufa-body [data-df-role].on").getAttribute("data-df-role") : null;
  out.rmBtns = document.querySelectorAll("#dufa-body [data-df-rm]").length;
  out.baseLocks = document.querySelectorAll("#dufa-body .df-lock").length;
  out.deckBack = !!B("[data-df-view=main]");
  // 法宝图鉴视图（relics 导航只在道场·主，先回主再进）
  var back1 = B("[data-df-view=main]");
  if (back1) back1.click();
  var rNav = B("[data-df-view=relics]");
  if (rNav) rNav.click();
  out.relicHead = !!B(".df-deck-head");
  out.relicRows = document.querySelectorAll("#dufa-body .df-rrow").length;
  out.relicUndiscovered = document.querySelectorAll("#dufa-body .df-rrow.df-undiscovered").length;
  out.relicBack = !!B("[data-df-view=main]");
  // 返回道场·主（截图用）
  var back = B("[data-df-view=main]");
  if (back) back.click();
  out.backOnMain = !!document.getElementById("df-start");
  out.errs = window.__errs || [];
  return JSON.stringify(out);
})()
