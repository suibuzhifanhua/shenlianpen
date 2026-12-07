(function () {
  var lines = [
    { k: "境界", v: "筑基 9层", bar: 100 },
    { k: "修为", v: "满层", bar: 100 },
    { k: "突破", v: "丹 99/99", bar: 100 },
    { k: "关卡", v: "已通关" },
    { k: "暴露", v: "100/100", bar: 100 },
    { k: "灵石", v: "9.99 极" },
    { k: "每日", v: "可领" },
    { k: "托管", v: "开" }
  ];
  document.documentElement.style.cssText = "width:272px;height:187px;";
  window.__setSt(lines);
  var card = document.getElementById("card");
  var cr = card.getBoundingClientRect();
  var foot = document.querySelector(".foot").getBoundingClientRect();
  var rows = Array.prototype.slice.call(document.querySelectorAll("#lines .row"));
  var vFull = true;
  rows.forEach(function (r) {
    var v = r.querySelector(".v");
    if (v.scrollWidth > v.clientWidth + 1) vFull = false;
  });
  return JSON.stringify({ w: Math.round(cr.width), h: Math.round(cr.height), vFull: vFull, footBottom: Math.round(foot.bottom), cardBottom: Math.round(cr.bottom), footInside: foot.bottom <= cr.bottom + 0.5 });
})()
