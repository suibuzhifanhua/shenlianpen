(function () {
  var e = window.__errs || [];
  return JSON.stringify({ errs: e.length, sample: e.slice(0, 5) });
})()
