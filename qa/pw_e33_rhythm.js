// v1.51 节奏批 E2E（lead 跑，单 bash 命令串；零单引号铁律；只写不跑）
// 流程：Phase A（本文件 IIFE）→ sleep 3 → Phase B（lead 内联 eval 断言自动淡出）→ 截图
// Phase A：emit 金丹突破 → 断言 overlay 四要素 → 点击遮罩关闭 → emit 元婴突破 → 断言称号 → 关闭 → console 0
(function () {
  var out = { phase: "A", checks: {}, errs: [] };
  try {
    var G = window.XGame;
    var D = window.document;
    var m = D.getElementById("dancheng-modal");
    if (!m) {
      G.emit("realm:up", { realm: "jindan", layer: 1, breakthrough: true });
      m = D.getElementById("dancheng-modal");
    }
    out.checks.modalExists = !!m;
    out.checks.modalVisible = !!(m && m.style.display === "block");
    var box = m && m.querySelector(".dc-box");
    out.checks.showClass = !!(box && box.classList.contains("show"));
    var realmEl = m && m.querySelector("#dc-realm");
    var honorEl = m && m.querySelector("#dc-honor");
    out.checks.realmJindan = !!(realmEl && realmEl.textContent === "金丹");
    out.checks.honorJindan = !!(honorEl && honorEl.textContent === "金丹道君");
    // 点遮罩立即关
    if (m) m.click();
    out.checks.dismissOnClick = !m || m.style.display === "none";
    // 元婴突破：称号换绑
    G.emit("realm:up", { realm: "yuanying", layer: 1, breakthrough: true });
    var m2 = D.getElementById("dancheng-modal");
    var honor2 = m2 && m2.querySelector("#dc-honor");
    out.checks.reemitVisible = !!(m2 && m2.style.display === "block");
    out.checks.honorYuanying = !!(honor2 && honor2.textContent === "元婴真君");
    var realm2 = m2 && m2.querySelector("#dc-realm");
    out.checks.realmYuanying = !!(realm2 && realm2.textContent === "元婴");
    if (m2) m2.click();
    out.checks.dismiss2 = !m2 || m2.style.display === "none";
  } catch (e) { out.errs.push(String(e)); }
  return out;
})()
