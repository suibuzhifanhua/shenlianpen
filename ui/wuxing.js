// 分身页 UI（v1.24；v1.33 起第 13 tab，灵田后流水前）：五行分身 5 卡（等级 / 每周期产出 / 下次产出倒计时 / 升阶按钮）。
// 业务直调 X.upgrade；纯观测：仅分身 tab 激活时 1Hz 重绘（切走即停，省 CPU）；tab 激活事件即时首绘。
// 静态样式（1Hz 重绘区禁动画）；CSS 类 wx-* 见 main.css v1.24 段。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var X = W.XGameWuxing;

  function body() { return W.document && W.document.getElementById("wuxing-body"); }

  function fmtMs(ms) {
    if (ms <= 0) return "0秒";
    var s = Math.ceil(ms / 1000);
    if (s < 60) return s + "秒";
    var m = Math.floor(s / 60), rs = s % 60;
    if (m < 60) return rs ? m + "分" + rs + "秒" : m + "分";
    var h = Math.floor(m / 60), rm = m % 60;
    return rm ? h + "时" + rm + "分" : h + "时";
  }

  function html() {
    var st = X.state();
    if (!st) return "";
    var h = '<div class="wx-grid">';
    st.elements.forEach(function (e) {
      h += '<div class="wx-card wx-' + e.el + '">' +
        '<div class="wx-head"><b>' + e.cn + "分身</b><span class='sub'>Lv" + e.lv + "/" + e.maxLv + "</span></div>" +
        (e.lv > 0
          ? '<div class="wx-prod sub">每 ' + fmtMs(st.intervalMs) + " 产 " + e.itemName + " ×" + e.perCycle + "</div>" +
            '<div class="wx-next sub">下次产出 ' + fmtMs(e.cycleLeftMs) + " 后</div>" +
            '<div class="wx-inv sub">背包 ' + e.itemName + " ×" + e.inv + "</div>"
          : '<div class="wx-prod sub">未成化——成化后自动产 ' + e.itemName + "</div>") +
        (e.cost
          ? '<button class="btn sm" data-wx="' + e.el + '"' + (e.canPay ? "" : " disabled") + ">" +
            "升阶（" + G.money.fmt(e.cost.money) + " 灵石 + " + e.itemName + " ×" + e.cost.qty + "）</button>"
          : '<span class="sub up-max">分身圆满</span>') +
        "</div>";
    });
    h += "</div>";
    h += '<div class="sub wx-tip">分身产出与闭关 / 藏盆 / 暴露值互不影响——真正的第二条挂机线；草料供炼丹 / 悬赏 / 灵田轮转，升阶喂本系草料 = 自产自喂养成环。离线也照常产（草料单价低，不设上限）。</div>';
    return h;
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    el.innerHTML = html();
    el.querySelectorAll("[data-wx]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = X.upgrade(b.dataset.wx);
        G.emit("toast", { msg: r.ok ? "分身升阶至 Lv" + r.lv : r.reason });
        render();
      });
    });
  }

  function isActive() {
    var p = W.document && W.document.getElementById("panel-wuxing");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "wuxing") render(); });

  W.XGameWuxingUI = { render: render };
});
