(function () {
  var m = document.getElementById("dancheng-modal");
  return {
    autoFadeClosed: !m || m.style.display === "none",
    errs: window.__errs || null,
    consoleCount: (window.__errs || []).length,
    domPanel: !!document.getElementById("panel-cultivate"),
    pageTitle: document.title
  };
})()
