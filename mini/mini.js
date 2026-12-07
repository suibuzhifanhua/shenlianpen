// v1.25 任务栏状态小窗口脚本：纯展示，不跑游戏逻辑。
// 由 Python 端 evaluate_js 调用 window.__setSt(lines) 只读刷新；✕ 调 window.pywebview.api.close_mini() 隐藏。
// v1.25-fix：行项支持可选 bar（0-100）→ 在 k/v 之间渲染横向进度条（修为进度），填满中间空白。
// v1.29：中间元素通用化——it.bar 为 number 渲染真实进度条，否则渲染点状引导线(.lead)填满 k/v 空隙，
//   使每行中间都有内容（数据行=真 bar，纯文本行=引导线），彻底消除"中间空的没利用"。
(function () {
  function api() {
    return (window.pywebview && window.pywebview.api) ? window.pywebview.api : null;
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function midHtml(it) {
    // v1.29：每行中轴通用元素——有 bar 画真进度条，无 bar 画点状引导线填空隙
    if (typeof it.bar === "number" && !isNaN(it.bar)) {
      var w = Math.max(0, Math.min(100, it.bar));
      return '<span class="bar"><span class="bar-fill" style="width:' + w + '%"></span></span>';
    }
    return '<span class="lead" aria-hidden="true"></span>';
  }
  window.__setSt = function (lines) {
    var box = document.getElementById("lines");
    if (!box || !lines || !lines.length) return;
    box.innerHTML = lines.map(function (it) {
      return '<div class="row"><span class="k">' + esc(it.k) + '</span>' +
        midHtml(it) + '<span class="v">' + esc(it.v) + "</span></div>";
    }).join("");
  };
  document.getElementById("x").addEventListener("click", function () {
    var a = api();
    if (a && a.close_mini) a.close_mini();
  });
  // v1.30-fix：小窗「主窗」按钮——调 Python show_main（v1.26 托盘同款：显窗+置前+Win32 焦点兜底）。
  // v1.31-fix：改调 toggle_main 切换语义——主窗可见→隐藏到托盘，隐藏→显示+置前；
  //   旧版桥无 toggle_main 时降级 show_main（只开不关，向后兼容）。
  // 浏览器无 pywebview → api()=null 降级 no-op，纯展示页面不受影响。
  var om = document.getElementById("open-main");
  if (om) {
    om.addEventListener("click", function () {
      var a = api();
      if (!a) return;
      if (a.toggle_main) { a.toggle_main(); return; }
      if (a.show_main) a.show_main();
    });
  }
})();
