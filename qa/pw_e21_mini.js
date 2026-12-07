(() => {
  window.__errs = window.__errs || [];
  window.addEventListener("error", function (e) {
    window.__errs = (window.__errs || []).concat([String(e.message)]);
  });
  var ce = console.error;
  console.error = function () {
    window.__errs = (window.__errs || []).concat([Array.prototype.slice.call(arguments).join(" ")]);
    try { ce.apply(console, arguments); } catch (e) {}
  };
  var b = document.getElementById("open-main");
  return JSON.stringify({
    hasOpen: !!b,
    title: b ? b.title : null,
    label: b ? b.textContent : null,
    hasX: !!document.getElementById("x"),
    rows: document.querySelectorAll("#lines .row").length,
    hasSetSt: typeof window.__setSt === "function",
    errs: window.__errs || []
  });
})()
