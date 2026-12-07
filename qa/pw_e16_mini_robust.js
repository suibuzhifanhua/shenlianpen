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
  function fit(w, h) {
    document.documentElement.style.cssText = "width:" + w + "px;height:" + h + "px;";
    window.__setSt(lines);
    var card = document.getElementById("card");
    var cr = card.getBoundingClientRect();
    var foot = document.querySelector(".foot");
    var fr = foot.getBoundingClientRect();
    var x = document.getElementById("x");
    var xr = x.getBoundingClientRect();
    var rows = Array.prototype.slice.call(document.querySelectorAll("#lines .row"));
    var vFull = true;
    var minMid = 9999;
    var rowOverlap = 0;
    var prevBottom = 0;
    rows.forEach(function (r, i) {
      var v = r.querySelector(".v");
      if (v.scrollWidth > v.clientWidth + 1) vFull = false;
      var mid = r.querySelector(".bar") || r.querySelector(".lead");
      if (mid) {
        var mw = Math.round(mid.getBoundingClientRect().width);
        if (mw < minMid) minMid = mw;
      }
      var rr = r.getBoundingClientRect();
      if (i > 0 && rr.top < prevBottom - 0.5) rowOverlap++;
      prevBottom = rr.bottom;
    });
    return {
      win: w + "x" + h,
      cardW: Math.round(cr.width),
      cardH: Math.round(cr.height),
      vFull: vFull,
      minMidW: minMid,
      footInside: fr.bottom <= cr.bottom + 0.5,
      footBottom: Math.round(fr.bottom),
      cardBottom: Math.round(cr.bottom),
      xVisible: xr.right <= cr.right + 0.5 && xr.width > 8,
      rowOverlap: rowOverlap
    };
  }
  var a = fit(340, 234);
  var b = fit(300, 210);
  var c = fit(272, 187);
  var d = fit(227, 156);
  document.documentElement.style.cssText = "width:340px;height:234px;";
  window.__setSt(lines);
  return JSON.stringify({ at340: a, at300: b, at272: c, at227: d });
})()
