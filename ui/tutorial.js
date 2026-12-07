// 新手引导浮条 UI（v1.9 批次M）：只读 systems/tutorial.js 状态机，1Hz 轮询
// 展示规则：当前未完成步 current() + 该步 show 玩法已解锁（G.unlocked）+ 未在「知道了」暂隐期内；
// 按钮：知道了=暂隐 hideMs（6 分钟）后若仍未完成再提示 / 跳过=markDone 直接进下一步
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var TU = W.XGameTutorial;
  var el = null;
  var hiddenUntil = 0;

  function ensure() {
    if (el || !W.document) return;
    el = W.document.createElement("div");
    el.id = "tutorial-bar";
    el.style.display = "none";
    el.innerHTML =
      '<div class="tb-text"></div>' +
      '<div class="tb-btns">' +
      '<button class="btn ghost" data-act="skip">跳过这步</button>' +
      '<button class="btn" data-act="know">知道了</button>' +
      "</div>";
    W.document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var t = e.target;
      var act = t.getAttribute && t.getAttribute("data-act");
      if (!act) return;
      var cur = TU.current();
      if (act === "know") {
        var tcfg = (W.TABLES.consts && W.TABLES.consts.tutorial) || {};
        hiddenUntil = Date.now() + (tcfg.hideMs || 600000);
        render();
      } else if (act === "skip" && cur) {
        TU.markDone(cur.id);
        render();
      }
    });
  }

  function render() {
    ensure();
    if (!el || !G.save) return;
    var cur = TU.current();
    var show = false;
    if (cur && Date.now() >= hiddenUntil) {
      show = !cur.show || G.unlocked(cur.show);
    }
    el.style.display = show ? "flex" : "none";
    if (show) {
      var txt = el.querySelector(".tb-text");
      if (txt) txt.textContent = cur.text;
    }
  }

  W.XGameTutorialUI = { render: render };
  // 门控（v1.36）：浮条是全局 overlay（无所属 tab 面板，不能用 panel active 判定）。
  // 隐藏期间用与 render 完全同口径的廉价预判（TU.current() + 暂隐窗口 + G.unlocked，
  // 全部只读 O(1)）：显示决策未翻转则跳过 render——覆盖「步进切换」「知道了 6 分钟到期」
  // 「show 玩法在隐藏期间解锁（realm:up）」三类显隐翻转，行为与改前逐帧一致。
  var lastHiddenShow = null; // null=未知（隐藏后首个 tick 必渲染一次对齐）
  G.on("tick", function () {
    if (el && el.style.display === "none") {
      var cur = TU.current();
      var show = false;
      if (cur && Date.now() >= hiddenUntil) show = !cur.show || G.unlocked(cur.show);
      if (show === lastHiddenShow) return;
      lastHiddenShow = show;
    }
    render();
  });
});
