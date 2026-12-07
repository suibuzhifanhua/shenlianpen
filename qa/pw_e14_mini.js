(function () {
  var lines = [
    { k: "境界", v: "筑基 九层", bar: 100 },
    { k: "修为", v: "68%", bar: 68 },
    { k: "突破", v: "丹 3/5", bar: 60 },
    { k: "关卡", v: "12-5" },
    { k: "暴露", v: "56/100", bar: 56 },
    { k: "灵石", v: "20 中 灵石" },
    { k: "每日", v: "可领" },
    { k: "托管", v: "开" }
  ];
  window.__setSt(lines);
  var card = document.getElementById("card");
  var cardRect = card.getBoundingClientRect();
  var rows = Array.prototype.slice.call(document.querySelectorAll("#lines .row"));
  var per = rows.map(function (r) {
    var k = r.querySelector(".k");
    var v = r.querySelector(".v");
    var bar = r.querySelector(".bar");
    var lead = r.querySelector(".lead");
    var mid = bar || lead;
    var midW = mid ? Math.round(mid.getBoundingClientRect().width) : -1;
    var midType = bar ? "bar" : (lead ? "lead" : "none");
    var fill = bar ? bar.querySelector(".bar-fill") : null;
    var fillW = fill ? Math.round(fill.getBoundingClientRect().width) : -1;
    return { k: k.textContent, v: v.textContent, mid: midType, midW: midW, fillW: fillW, vClip: v.scrollWidth > v.clientWidth };
  });
  var foot = document.querySelector(".foot");
  var footRect = foot.getBoundingClientRect();
  var firstRow = rows[0].getBoundingClientRect();
  var lastRow = rows[rows.length - 1].getBoundingClientRect();
  return JSON.stringify({
    cardW: Math.round(cardRect.width),
    cardH: Math.round(cardRect.height),
    rowCount: rows.length,
    bars: rows.filter(function (r) { return r.querySelector(".bar"); }).length,
    leads: rows.filter(function (r) { return r.querySelector(".lead"); }).length,
    firstRowTop: Math.round(firstRow.top),
    lastRowBottom: Math.round(lastRow.bottom),
    footTop: Math.round(footRect.top),
    footBottom: Math.round(footRect.bottom),
    cardBottom: Math.round(cardRect.bottom),
    footFits: footRect.bottom <= cardRect.bottom,
    rows: per
  });
})()
