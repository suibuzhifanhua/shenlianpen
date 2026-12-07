// 图鉴页 UI（v1.7 批次C）：称号 + 总览 + 丹方/装备/境界/作物 四组收集 + 最高关卡
//   + 功业碑成就卡（v1.16 玩法B：一次性里程碑，达成点亮金印 + 贡献/称号；纯展示）
// 纯观测页：只读 flags.codex + 派生称号，1Hz tick 整页重建（同 flow.js 模式，v1.36 加激活页门控）
//   成就检测走 tick 首行 checkAchievements（惰性兜底，含 reborn/rank/stage 非 realm:up 达成），
//   _checking 卫兵防 codex:ach 同步 re-entrancy。检测在门控外保持 1Hz 全局驱动——
//   reborn/rank/stage 类成就在其他页达成，若随 render 门控会延迟到切回图鉴页才发放（语义必须与改前一致）。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var T = W.TABLES;
  var C = W.XGameCodex;
  var _checking = false; // 功业碑检测重入卫兵（codex:ach → render 二次进入时跳过 checkAchievements）

  var TIER_CH = { f: "凡", l: "下", m: "中", h: "极", p: "仙", x: "仙" };
  var SLOT_CH = { weapon: "攻", armor: "防", shield: "盾" };

  function chip(name, seen, tag) {
    var t = tag ? '<i class="chip-tag">' + tag + "</i>" : "";
    if (seen) return '<span class="chip seen">' + t + name + "</span>";
    return '<span class="chip un" title="未收录">' + t + "？？？</span>";
  }

  function groupCard(title, items, withTier) {
    var seen = 0;
    items.forEach(function (x) { if (x.seen) seen++; });
    var html = '<div class="codex-card"><div class="codex-card-h">' + title +
      ' <span class="codex-cnt">' + seen + " / " + items.length + "</span></div><div class=\"codex-chips\">";
    items.forEach(function (x) {
      var tag = x.tier ? TIER_CH[x.tier] : (x.slot ? SLOT_CH[x.slot] : "");
      html += chip(x.name, x.seen, withTier ? tag : "");
    });
    return html + "</div></div>";
  }

  // 功业碑卡（v1.16 玩法B）：一次性里程碑成就清单，达成点亮金印（纯展示，检测在 render 首行）
  function achCard() {
    var list = C.achievements();
    var done = 0;
    list.forEach(function (a) { if (a.done) done++; });
    var html = '<div class="codex-card ach-card"><div class="codex-card-h">功业碑（成就） <span class="codex-cnt">' + done + " / " + list.length + "</span></div>";
    list.forEach(function (a) {
      var rw = "贡献 +" + a.contrib + (a.title ? " · 称号『" + a.title + "』" : "");
      html += '<div class="ach-row' + (a.done ? " done" : "") + '">' +
        '<span class="ach-seal' + (a.done ? "" : " lock") + '">' + (a.done ? "成" : "碑") + "</span>" +
        '<div class="ach-body">' +
          '<div class="ach-name">' + a.name + '<span class="ach-desc">' + a.desc + "</span></div>" +
          '<div class="ach-sub">' + rw + "</div>" +
        "</div>" +
      "</div>";
    });
    return html + "</div>";
  }

  function render() {
    var el = W.document && W.document.getElementById("codex-body");
    if (!el || !G.save || !C) return;
    // 功业碑检测已移至 tick 处理器（门控外保持 1Hz 驱动），render 只负责绘制
    var st = C.stats();
    var tt = C.titles();

    var titles = tt.all.length
      ? tt.all.map(function (t, i) {
        return '<span class="codex-title-chip' + (i === 0 ? " cur" : "") + '">『' + t + "』</span>";
      }).join("")
      : '<span class="codex-title-chip">『云游散修』</span>';

    var best = st.best
      ? "已破至 第 " + st.best.ch + " 章 · 第 " + st.best.n + " 关（" + st.best.name + (st.best.boss ? " · Boss" : "") + "）"
      : "尚未启程（首胜自动入册）";

    el.innerHTML =
      '<div class="codex-card codex-titles"><div class="codex-card-h">称号</div>' +
      '<div class="codex-cur-title">『' + tt.current + "』</div>" +
      '<div class="codex-chips">' + titles + "</div></div>" +

      achCard() +

      '<div class="codex-card"><div class="codex-card-h">收集总览 <span class="codex-cnt">' + st.got + " / " + st.total + " · " + st.pct + "%</span></div>" +
      '<div class="codex-bar"><i style="width:' + st.pct + '%"></i></div>' +
      '<div class="codex-sub">丹方 ' + st.recipes.seen + "/" + st.recipes.total +
      " · 装备 " + st.items.seen + "/" + st.items.total +
      " · 境界 " + st.realms.seen + "/" + st.realms.total +
      " · 作物 " + st.crops.seen + "/" + st.crops.total +
      ' <span class="codex-best">' + best + "</span></div></div>" +

      groupCard("丹方（首次炼成入册）", C.recipes(), true) +
      groupCard("装备（首次掉落入册）", C.items(), true) +
      groupCard("境界（突破入册）", C.realms(), false) +
      groupCard("作物（首次收获入册）", C.crops(), false);
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不参与 1Hz 全量重建；切入时 ui:tab 补一次 render。
  // 成就检测在门控外保持 1Hz 全局驱动（原实现随 render 每秒跑，频率语义不变）
  function isActive() {
    var p = W.document && W.document.getElementById("panel-codex");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () {
    if (!_checking) { _checking = true; try { C.checkAchievements(); } finally { _checking = false; } }
    if (isActive()) render();
  });
  G.on("ui:tab", function (p) { if (p && p.id === "codex") render(); });
  G.on("codex:new", render);
  // 功业碑达成即时反馈：realm:up（系统侧）或 render 兜底检测到新成就 → toast + 即时刷新
  G.on("codex:ach", function (p) {
    if (p) G.emit("toast", { msg: "功业碑点亮『" + p.name + "』" + (p.contrib ? "（贡献 +" + p.contrib + "）" : "") + (p.title ? " · 称号『" + p.title + "』" : "") });
    render();
  });
  W.XGameCodexUI = { render: render };
});
