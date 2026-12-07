(function () {
  var G = window.XGame, A = window.XGameAuto, UI = window.XGameAutoUI;
  G.save.player.realm = "zhuji"; G.save.player.layer = 3;
  A.setOn(true);
  UI.open();
  var el = document.querySelector("#auto-modal");
  var rows = el.querySelectorAll(".auto-row[data-row]").length;
  var secs = el.querySelectorAll(".auto-sec").length;
  var nums = el.querySelectorAll("input[data-pkey]").length;
  var sels = el.querySelectorAll("select[data-pkey]").length;
  var locked = el.querySelectorAll(".auto-row.locked").length;
  var lockKeys = Array.prototype.map.call(el.querySelectorAll(".auto-row.locked [data-key]"), function (c) { return c.getAttribute("data-key"); });
  var rv = el.querySelector("input[data-pkey=reserve]").value;
  var wv = el.querySelector("input[data-pkey=wasteCap]").value;
  var fv = el.querySelector("select[data-pkey=fightEvery]").value;
  var master = el.querySelector("[data-master]").checked;
  return JSON.stringify({ rows: rows, secs: secs, nums: nums, sels: sels, locked: locked, lockKeys: lockKeys, reserve: rv, wasteCap: wv, fightEvery: fv, master: master });
})()
