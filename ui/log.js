// 日志页 UI（v1.19 玩法A；v1.21 +系统域/类别筛选）：只读 flags.log（新→旧）+ 模块/类别筛选 + 清空。
// 筛选状态存闭包变量（srcFilter/catFilter，1Hz 重绘不丢失）；老档条目无 src → 归「系统」类。
// 纯观测页：只在日志 tab 激活时 1Hz 重绘（切走即停）；tab 激活事件即时首绘。
// 静态样式（1Hz 重绘区禁动画）；msg/src 一律 esc 防注入。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;

  var CAT_META = {
    act: { name: "操作", cls: "lg-act" },
    reward: { name: "奖励", cls: "lg-reward" },
    up: { name: "进阶", cls: "lg-up" },
    warn: { name: "异常", cls: "lg-warn" }
  };
  var SRC_SYS = "系统"; // 老档条目无 src → 归此类

  var srcFilter = null; // null=全部；否则=某系统域中文名
  var catFilter = null; // null=全部；否则=act/reward/up/warn

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtTime(t) {
    var d = new Date(t);
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }
  function srcOf(e) { return e.src || SRC_SYS; }
  function match(e) {
    if (srcFilter !== null && srcOf(e) !== srcFilter) return false;
    if (catFilter !== null && e.cat !== catFilter) return false;
    return true;
  }

  function html() {
    var all = W.XGameLog.list();
    // 模块（系统域）计数——取当前 buffer 内 src 并集（新→旧首现序）
    var srcCount = {};
    var srcOrder = [];
    all.forEach(function (e) {
      var k = srcOf(e);
      if (!srcCount[k]) { srcCount[k] = 0; srcOrder.push(k); }
      srcCount[k]++;
    });

    var shown = all.filter(match).length;
    var h = '<div class="log-toolbar">' +
      '<span class="log-count">显示 ' + shown + " / 共 " + all.length + " 条（近 " + W.XGameLog.CAP + " 条）</span>" +
      '<button class="btn ghost log-clear" id="log-clear">清空</button>' +
      "</div>";

    // 模块（系统域）筛选芯片：全部 + 各系统域带计数
    h += '<div class="lg-chips" data-dim="src"><button class="lg-chip' + (srcFilter === null ? " on" : "") + '" data-src="">全部</button>';
    srcOrder.forEach(function (k) {
      h += '<button class="lg-chip' + (srcFilter === k ? " on" : "") + '" data-src="' + esc(k) + '">' + esc(k) + " " + srcCount[k] + "</button>";
    });
    h += "</div>";

    // 类别筛选芯片：全部 + 四类
    h += '<div class="lg-chips" data-dim="cat"><button class="lg-chip' + (catFilter === null ? " on" : "") + '" data-cat="">全部</button>';
    Object.keys(CAT_META).forEach(function (c) {
      h += '<button class="lg-chip' + (catFilter === c ? " on" : "") + '" data-cat="' + c + '">' + CAT_META[c].name + "</button>";
    });
    h += "</div>";

    var rows = all.filter(match);
    if (!rows.length) {
      h += '<div class="sub log-empty">' + (all.length ? "无匹配日志——试试切换上方筛选" : "暂无日志——突破 / 奖励 / 升级 / 异常等关键事件会记在这里") + "</div>";
      return h;
    }
    h += '<div class="log-list">';
    rows.forEach(function (e) {
      var m = CAT_META[e.cat] || CAT_META.act;
      h += '<div class="log-row ' + m.cls + '">' +
        '<span class="lg-time">' + fmtTime(e.t) + "</span>" +
        '<span class="lg-tag">' + m.name + "</span>" +
        '<span class="lg-src">' + esc(srcOf(e)) + "</span>" +
        '<span class="lg-msg">' + esc(e.msg) + "</span></div>";
    });
    h += "</div>";
    return h;
  }

  function render() {
    var el = W.document && W.document.getElementById("log-body");
    if (!el || !G.save || !W.XGameLog) return;
    el.innerHTML = html();
    var b = el.querySelector("#log-clear");
    if (b) b.addEventListener("click", function () {
      var r = W.XGameLog.clear();
      if (r.ok) G.emit("toast", { msg: "日志已清空" });
      render();
    });
    // 模块筛选芯片（data-src="" = 全部）
    el.querySelectorAll('[data-dim="src"] .lg-chip').forEach(function (btn) {
      btn.addEventListener("click", function () {
        var v = btn.getAttribute("data-src");
        srcFilter = v === "" ? null : v;
        render();
      });
    });
    // 类别筛选芯片（data-cat="" = 全部）
    el.querySelectorAll('[data-dim="cat"] .lg-chip').forEach(function (btn) {
      btn.addEventListener("click", function () {
        var v = btn.getAttribute("data-cat");
        catFilter = v === "" ? null : v;
        render();
      });
    });
  }

  function isActive() {
    var p = W.document && W.document.getElementById("panel-log");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "log") render(); });

  W.XGameLogUI = { render: render };
});
