// 心魔夜访 UI（v1.12 玩法B / 美术v5-2 暗夜仪式主题）：#inv-modal 二选弹窗（z-index 98）
//   90s 倒计时超时自动镇魔（安全项，同心魔劫超时默认持心语义）；「稍后决定」暂隐 60s，1Hz 复检补弹；
//   击退胜负在点击后才揭晓（state 不暴露 win，决策前不可窥探）。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var IV = W.XGameInvasion;
  var el = null;
  var open = false;
  var timer = null;
  var hiddenUntil = 0;

  function ensure() {
    if (el || !W.document) return;
    el = W.document.createElement("div");
    el.id = "inv-modal";
    el.innerHTML =
      '<div class="inv-mask"></div>' +
      '<div class="inv-box">' +
      '<div class="inv-moon" aria-hidden="true"></div>' +
      '<h3 class="inv-title">心魔夜访</h3>' +
      '<div class="inv-line sub" id="inv-line"></div>' +
      '<div class="inv-held"><b id="inv-held-n"></b><span class="sub"> 灵石悬在刀尖</span></div>' +
      '<div class="bar inv-timer"><i></i></div>' +
      '<div class="inv-cards">' +
      '<button class="inv-card inv-calm" id="inv-calm"><b>以灵石镇魔</b><span class="sub" id="inv-calm-d"></span></button>' +
      '<button class="inv-card inv-fight" id="inv-fight"><b>挥剑击退</b><span class="sub" id="inv-fight-d"></span></button>' +
      "</div>" +
      '<button class="btn ghost inv-later" id="inv-later">稍后决定</button>' +
      "</div>";
    W.document.body.appendChild(el);
    el.querySelector("#inv-calm").addEventListener("click", function () { doResolve("calm"); });
    el.querySelector("#inv-fight").addEventListener("click", function () { doResolve("fight"); });
    el.querySelector("#inv-later").addEventListener("click", function () {
      hiddenUntil = G.now() + 60e3; // 暂隐 60s；1Hz 复检补弹
      close();
    });
  }

  function doResolve(mode) {
    var r = IV.resolve(mode);
    if (!r.ok) { G.emit("toast", { msg: r.reason }); return; }
    if (mode === "calm") {
      G.emit("toast", { msg: "镇魔：" + G.money.fmt(r.cost) + " 灵石定住心魔，" + G.money.fmt(r.gained) + " 全部追回" });
    } else if (r.win) {
      G.emit("toast", { msg: "击退心魔！" + G.money.fmt(r.gained) + " 灵石全部追回（含斩魔加成）" });
    } else {
      G.emit("toast", { msg: "击退失败……心魔卷走灵石遁入夜色" });
    }
    G.emit("money:change", null);
  }

  function openInv() {
    ensure();
    if (!el || !G.save) return;
    var st = IV.state();
    if (!st.active) return;
    var c = (W.TABLES.consts || {}).invasion || {};
    var lines = c.lines || {};
    el.querySelector("#inv-line").textContent = lines.visit || "";
    el.querySelector("#inv-held-n").textContent = G.money.fmt(st.money);
    el.querySelector("#inv-calm-d").textContent = (lines.subdue || "") + "（付 " + G.money.fmt(st.calmCost) + " 灵石）";
    el.querySelector("#inv-fight-d").textContent = lines.fight || "";
    open = true;
    el.style.display = "block";
    var t0 = G.now();
    var win = c.windowMs || 90e3;
    var bar = el.querySelector(".inv-timer i");
    if (bar) bar.style.width = "100%";
    clearInterval(timer);
    timer = setInterval(function () {
      if (!open) { clearInterval(timer); return; }
      var remain = win - (G.now() - t0);
      if (bar) bar.style.width = Math.max(0, remain / win * 100).toFixed(1) + "%";
      if (remain <= 0) { clearInterval(timer); doResolve("calm"); } // 超时=默认镇魔（安全项）
    }, 100);
  }

  function close() {
    open = false;
    clearInterval(timer);
    if (el) el.style.display = "none";
  }

  G.on("invasion:active", function () { openInv(); });
  G.on("invasion:resolved", function () { close(); });
  G.on("tick", function () { // 1Hz 复检：pending 夜访未暂隐即弹（覆盖「弹窗未开时已回归」路径）
    if (open || G.now() < hiddenUntil) return;
    var st = null;
    try { st = IV.state(); } catch (e) { return; }
    if (st && st.active) openInv();
  });

  W.XGameInvasionUI = { open: openInv, close: close };
});
