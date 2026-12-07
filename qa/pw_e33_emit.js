(function () {
  var m = document.getElementById("dancheng-modal");
  if (m && m.style.display === "block") m.click(); // 清残留
  window.XGame.emit("realm:up", { realm: "huashen", layer: 1, breakthrough: true });
  var m2 = document.getElementById("dancheng-modal");
  var h = m2 && m2.querySelector("#dc-honor");
  var r = m2 && m2.querySelector("#dc-realm");
  return {
    emitVisible: !!(m2 && m2.style.display === "block"),
    honorHuashen: !!(h && h.textContent === "化神尊者"),
    realmHuashen: !!(r && r.textContent === "化神")
  };
})()
