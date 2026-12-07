(function () {
  window.__errs = [];
  window.addEventListener("error", function (e) { window.__errs.push(String(e.message)); });
  var ce = console.error;
  console.error = function () { window.__errs.push(Array.prototype.map.call(arguments, function (x) { return String(x); }).join(" ")); ce.apply(console, arguments); };
  var ns = document.querySelector("#name-skip");
  var skipped = false;
  if (ns) { ns.click(); skipped = true; }
  return JSON.stringify({
    skipped: skipped,
    hasG: !!window.XGame,
    hasDufa: !!window.XGameDufa,
    hasDufaUI: !!window.XGameDufaUI,
    hasAuto: !!window.XGameAuto,
    hasTables: !!(window.TABLES && window.TABLES.dufa),
    cardCount: window.TABLES && window.TABLES.dufa && window.TABLES.dufa.cards ? Object.keys(window.TABLES.dufa.cards).length : 0,
    relicCount: window.TABLES && window.TABLES.dufa && window.TABLES.dufa.relics ? Object.keys(window.TABLES.dufa.relics).length : 0,
    tabs: document.querySelectorAll(".tabs button[data-tab]").length
  });
})()
