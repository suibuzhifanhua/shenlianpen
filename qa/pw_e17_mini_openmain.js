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
  if (window.__setSt) window.__setSt(lines);
  var om = document.getElementById("open-main");
  var x = document.getElementById("x");
  var head = document.querySelector(".head");
  var btns = head ? Array.prototype.slice.call(head.querySelectorAll("button")) : [];
  function measure(tag) {
    var f = document.querySelector(".foot"), c = document.getElementById("card");
    var fr = f.getBoundingClientRect(), cr = c.getBoundingClientRect();
    var omR = om ? om.getBoundingClientRect() : null;
    var rows = Array.prototype.slice.call(document.querySelectorAll("#lines .row"));
    var overlap = 0;
    for (var i = 1; i < rows.length; i++) {
      var p = rows[i - 1].getBoundingClientRect(), q = rows[i].getBoundingClientRect();
      if (q.top < p.bottom - 0.5) overlap++;
    }
    return {
      tag: tag,
      rowCount: rows.length,
      bars: document.querySelectorAll("#lines .bar").length,
      leads: document.querySelectorAll("#lines .lead").length,
      footInside: fr.bottom <= cr.bottom + 0.5,
      rowOverlap: overlap,
      omVisible: omR ? (omR.width > 10 && omR.height > 10) : false
    };
  }
  var base = measure("std340");
  document.documentElement.style.cssText = "width:227px;height:156px";
  var stress = measure("stress227x156");
  document.documentElement.style.cssText = "";
  return JSON.stringify({
    hasOpenBtn: !!om,
    omTxt: om ? om.textContent.trim() : null,
    omTitle: om ? om.getAttribute("title") : null,
    omInHead: !!(om && head && head.contains(om)),
    omBeforeX: btns.length >= 2 && btns.indexOf(om) >= 0 && btns.indexOf(om) < btns.indexOf(x),
    headH: head ? Math.round(head.getBoundingClientRect().height * 10) / 10 : null,
    std: base,
    stress: stress
  });
})()
