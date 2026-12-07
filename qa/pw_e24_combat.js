(function () {
  var out = { step: "combat" };
  var G = window.XGame, X = window.XGameDufa;
  G.save.money = 5000;
  window.XGameTabs.activate("dufa");
  function forceFinish(st) {
    var r = st.run;
    r.energy = 99;
    r.enemy.hp = 1;
    r.hand.push({ id: "lingji", lvl: 0 });
    X.playCard(r.hand.length - 1);
  }
  var sb = document.getElementById("df-start");
  out.startClicked = !!sb && !sb.disabled;
  if (sb) sb.click();
  var guard = 0, maxGuard = 300;
  var sawChoice3 = 0, sawEvent = 0, sawUpgradeBtn = false, sawBattle = 0, maxNodes = 0, realPlays = 0;
  var firstEnemy = X.state() && X.state().run ? X.state().run.enemy.name : null;
  while (guard++ < maxGuard) {
    var st = X.state();
    if (!st) break;
    if (st.lastSettle) break;
    if (!st.run) break;
    maxNodes = Math.max(maxNodes, st.run.step + 1);
    if (st.run.phase === "battle") {
      sawBattle++;
      if (!sawUpgradeBtn) sawUpgradeBtn = !!document.querySelector("#dufa-body [data-df-up]");
      var turns = 0, dead = false;
      while (turns < 2) {
        var plays = 0;
        while (plays < 6) {
          var stt = X.state();
          if (!stt.run) { dead = true; break; }
          if (stt.run.phase !== "battle") { dead = true; break; }
          var btn = document.querySelector("#dufa-body .df-cplay:not([disabled])");
          if (!btn) break;
          btn.click();
          plays++; realPlays++;
        }
        if (dead) break;
        var st2 = X.state();
        if (!st2.run) { dead = true; break; }
        if (st2.run.phase !== "battle") break;
        var et = document.getElementById("df-endturn");
        if (et) et.click();
        turns++;
      }
      var st3 = X.state();
      if (st3.run && st3.run.phase === "battle") forceFinish(st3);
    } else if (st.run.phase === "choice") {
      if (st.run.pending && st.run.pending.kind === "choice3") {
        sawChoice3++;
        var c = document.querySelector("#dufa-body [data-df-ci]");
        if (c) c.click(); else X.chooseCard(0);
      } else if (st.run.pending && st.run.pending.kind === "event") {
        sawEvent++;
        var ev = document.querySelector("#dufa-body [data-df-ei]");
        if (ev) ev.click(); else X.eventChoice(0);
      }
    }
  }
  var fin = X.state();
  out.firstEnemy = firstEnemy;
  out.guards = guard;
  out.maxNodes = maxNodes;
  out.sawBattle = sawBattle;
  out.sawChoice3 = sawChoice3;
  out.sawEvent = sawEvent;
  out.sawUpgradeBtn = sawUpgradeBtn;
  out.realPlays = realPlays;
  out.result = fin.lastSettle ? fin.lastSettle.result : "running";
  out.blessed = fin.lastSettle ? fin.lastSettle.blessed : null;
  out.cult = fin.lastSettle ? fin.lastSettle.cult : null;
  out.money = fin.lastSettle ? fin.lastSettle.money : null;
  out.waste = fin.lastSettle ? fin.lastSettle.waste : null;
  out.packs = fin.lastSettle ? fin.lastSettle.packs : null;
  out.relics = fin.lastSettle ? fin.lastSettle.relics : null;
  out.xp = fin.lastSettle ? fin.lastSettle.xp : null;
  out.settleEl = !!document.querySelector("#dufa-body .df-settle");
  out.settleLines = document.querySelectorAll("#dufa-body .df-settle-line").length;
  out.settleTitle = (document.querySelector("#dufa-body .df-settle-title") || {}).textContent || null;
  out.continueBtn = !!document.getElementById("df-continue");
  out.dailyWon = fin.daily ? fin.daily.won : null;
  out.weeklyPlayed = fin.weekly ? fin.weekly.played : null;
  out.metaWins = fin.meta ? fin.meta.wins : null;
  out.errs = window.__errs || [];
  return JSON.stringify(out);
})()
