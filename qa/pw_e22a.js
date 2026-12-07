(function () {
  window.__errs = [];
  window.addEventListener("error", function (e) { window.__errs.push(String(e.message)); });
  var ce = console.error;
  console.error = function () { window.__errs.push(Array.prototype.map.call(arguments, function (x) { return String(x); }).join(" ")); ce.apply(console, arguments); };
  var ns = document.querySelector("#name-skip");
  var skipped = false;
  if (ns) { ns.click(); skipped = true; }
  var g = Object.keys(window).filter(function (k) { return k.indexOf("XGame") === 0; }).length;
  var tabs = document.querySelectorAll(".tabs button[data-tab]").length;
  return JSON.stringify({ skipped: skipped, globals: g, tabs: tabs });
})()
