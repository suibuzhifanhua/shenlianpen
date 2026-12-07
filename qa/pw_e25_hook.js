(function () {
  window.__errs = [];
  window.addEventListener("error", function (e) { window.__errs.push("ERR:" + String(e.message)); });
  var ce = console.error;
  console.error = function () { window.__errs.push("CE:" + Array.prototype.map.call(arguments, function (x) { return String(x); }).join(" ")); ce.apply(console, arguments); };
  var nw = console.warn;
  console.warn = function () { window.__errs.push("CW:" + Array.prototype.map.call(arguments, function (x) { return String(x); }).join(" ")); nw.apply(console, arguments); };
  var ns = document.querySelector("#name-skip");
  var skipped = false;
  if (ns) { ns.click(); skipped = true; }
  var g = 0;
  for (var k in window) { if (k.indexOf("XGame") === 0 && window[k]) g++; }
  return JSON.stringify({
    skipped: skipped,
    globals: g,
    tabs: document.querySelectorAll(".tabs button[data-tab]").length,
    hasG: !!window.XGame,
    hasAuto: !!window.XGameAuto,
    hasAutoUI: !!window.XGameAutoUI,
    hasEquip: !!window.XGameEquipment,
    hasEquipUI: !!window.XGameEquipmentUI,
    hasTabs: !!window.XGameTabs,
    policiesLen: window.XGameAuto && window.XGameAuto.POLICIES ? window.XGameAuto.POLICIES.length : 0,
    errs: window.__errs.length
  });
})()
