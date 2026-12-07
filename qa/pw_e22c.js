(function () {
  var G = window.XGame, UI = window.XGameAutoUI;
  G.save.player.realm = "qi"; G.save.player.layer = 1;
  UI.render();
  var el = document.querySelector("#auto-modal");
  var locked = el.querySelectorAll(".auto-row.locked").length;
  var unlocked = el.querySelectorAll(".auto-row[data-row]").length - locked;
  var sample = el.querySelector("[data-lock=retreat]");
  var sampleTxt = sample ? sample.textContent : "";
  var disabled = el.querySelectorAll(".auto-row[data-row] input[disabled]").length;
  return JSON.stringify({ locked: locked, unlocked: unlocked, retreatLock: sampleTxt, disabled: disabled });
})()
