(function () {
  window.__errs = [];
  window.addEventListener("error", function (e) { window.__errs.push(String(e.message)); });
  window.addEventListener("unhandledrejection", function (e) { window.__errs.push(String(e.reason)); });
  return { hook: true };
})()
