(function () {
  window.__errs = [];
  window.addEventListener("error", function (e) { window.__errs.push(String(e.message)); });
  var origErr = console.error;
  console.error = function () {
    window.__errs.push(Array.prototype.slice.call(arguments).join(" "));
    origErr.apply(console, arguments);
  };
  var gs = Object.keys(window).filter(function (k) { return k.indexOf("XGame") === 0; });
  return JSON.stringify({
    globals: gs.length,
    hasDufa: !!window.XGameDufa,
    hasDufaUI: !!window.XGameDufaUI,
    tabs: document.querySelectorAll(".tabs button").length,
    nameModal: !!document.getElementById("name-modal"),
    errs: window.__errs
  });
})()
