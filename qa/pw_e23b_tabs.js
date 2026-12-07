(function () {
  var order = Array.prototype.map.call(document.querySelectorAll(".tabs button[data-tab]"), function (b) { return b.getAttribute("data-tab"); });
  var expected = ["basin", "cultivate", "market", "dufa", "alchemy", "combat", "equipment", "body", "beast", "reborn", "sect", "field", "wuxing", "flow", "codex", "log"];
  return JSON.stringify({
    n: order.length,
    order: order.join("->"),
    matchExpected: JSON.stringify(order) === JSON.stringify(expected),
    lastIsLog: order[order.length - 1] === "log",
    dufaPos: order.indexOf("dufa") + 1
  });
})()
