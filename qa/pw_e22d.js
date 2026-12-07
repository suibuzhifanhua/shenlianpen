(function () {
  return JSON.stringify({ errs: window.__errs.length, errSample: window.__errs.slice(0, 3) });
})()
