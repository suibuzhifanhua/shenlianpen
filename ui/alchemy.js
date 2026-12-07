// 炼丹页 UI：丹炉卡 + 丹方列表 + 丹师/丹炉/丹铺三升级卡（业务直调 + tick/pill:done 订阅）
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var A = W.XGameAlchemy;
  var I = W.XGameIcons;

  function body() { return W.document && W.document.getElementById("alchemy-body"); }

  function fmtMs(ms) {
    if (ms < 60e3) return Math.round(ms / 1000) + "s";
    if (ms < 3600e3) return Math.round(ms / 60e3) + "min";
    return (ms / 3600e3).toFixed(1) + "h";
  }

  function shopText() {
    var s = G.save;
    var shop = 0;
    W.TABLES.realm.forEach(function (r) { if (r.id === s.player.realm) shop = r.shop; });
    var perH = Math.floor(100 * s.alchemy.shopLv * shop);
    if (!s.alchemy.shopLv) return "未开业（筑基后开启）";
    if (!shop) return "当前境界无客源";
    return "产出 " + perH + " 灵石/时（离线照常）";
  }

  // 升级卡：cost null = 满级
  function upCard(title, desc, cost, btnId) {
    if (!cost) {
      return '<div class="up-card"><b>' + title + '</b><div class="sub">' + desc + "</div><div class='sub up-max'>已满级</div></div>";
    }
    var s = G.save;
    var parts = [];
    var ok = true;
    Object.keys(cost).forEach(function (k) {
      var have = k === "money" ? s.money : (s.inv[k] || 0);
      if (have < cost[k]) ok = false;
      var label = k === "money" ? G.money.fmt(have) + " / " + G.money.fmt(cost[k])
        : I.iconFor(k) + " " + have + " / " + cost[k];
      parts.push('<span class="sub mat' + (have < cost[k] ? " lack" : "") + '">' + label + "</span>");
    });
    return '<div class="up-card"><b>' + title + '</b><div class="sub">' + desc + "</div>" +
      '<div class="up-cost">' + parts.join("") + '</div>' +
      '<button class="btn" data-up="' + btnId + '"' + (ok ? "" : " disabled") + ">升级</button></div>";
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    var s = G.save;
    var j = A.job();
    var html = "";

    // 连败保底（v1.20，CR-02/INV-05）：flags.alchPity={n} 惰性槽；达阈下一炉必成
    var pth = (W.TABLES.consts.alchPity && W.TABLES.consts.alchPity.threshold) || 5;
    var ap = s.flags.alchPity;
    var pityTxt = (ap && ap.n > 0) ? " · 连败 " + ap.n + "/" + pth + (ap.n >= pth ? "（下一炉必成）" : "") : "";

    // 丹炉卡
    html += '<h3 class="sec">丹炉</h3>';
    if (j) {
      var r = A.recipeOf(j.recipe);
      var remain = Math.max(0, j.t0 + j.dur - G.now());
      var pct = Math.min(100, (1 - remain / j.dur) * 100);
      html += '<div class="fur-card">' +
        '<div class="fur-title">' + I.iconFor(r.out.item) + "<b>" + r.name + "</b> 炼化中</div>" +
        '<div class="bar big"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="sub">成功率 ' + Math.round(A.rate(r) * 100) + "% · 余 " + Math.ceil(remain / 1000) + "s · 炸炉产残丹并返 30% 材料" + pityTxt + "</div></div>";
    } else {
      html += '<div class="fur-card idle"><span class="sub">丹炉空闲 —— 选下方丹方开炉（单炉，一次一丹）' + pityTxt + "</span></div>";
    }

    // 丹方列表
    html += '<h3 class="sec">丹方</h3><div class="recipes">';
    A.recipes().forEach(function (r) {
      var can = !j;
      var mats = [];
      Object.keys(r.in).forEach(function (k) {
        var have = s.inv[k] || 0;
        if (have < r.in[k]) can = false;
        mats.push('<span class="sub mat' + (have < r.in[k] ? " lack" : "") + '">' +
          I.iconFor(k) + " " + have + "/" + r.in[k] + "</span>");
      });
      var outIt = W.TABLES.items[r.out.item];
      html += '<div class="recipe t-' + outIt.tier + '">' +
        '<div class="rp-head">' + I.iconFor(r.out.item) + "<b>" + r.name + "</b>" +
        '<span class="sub rp-rate">' + r.grade + " 品 · 成 " + Math.round(A.rate(r) * 100) + "%</span></div>" +
        '<div class="rp-in">' + mats.join(" ") + ' → ' + I.iconFor(r.out.item) + outIt.name + " ×" + r.out.qty +
        '<span class="sub">（' + fmtMs(r.timeMs) + "）</span></div>" +
        '<button class="btn" data-recipe="' + r.id + '"' + (can ? "" : " disabled") + ">开炉</button></div>";
    });
    html += "</div>";

    // 三升级卡
    html += '<h3 class="sec">道业</h3><div class="up3">' +
      upCard("丹师 Lv" + s.alchemy.lv + " / " + A.LV_MAX, "每级 +3% 成功率", A.costs().lv, "lv") +
      upCard("丹炉 " + s.alchemy.furnace + " / " + A.FURNACE_MAX + " 阶", "每阶 +5% 成功率", A.costs().furnace, "furnace") +
      upCard("丹铺 " + s.alchemy.shopLv + " / " + A.SHOP_MAX + " 级", shopText(), A.costs().shop, "shop") +
      "</div>";

    el.innerHTML = html;
    el.querySelectorAll("[data-recipe]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = A.start(b.dataset.recipe);
        G.emit("toast", { msg: r.ok ? "开炉：" + A.recipeOf(b.dataset.recipe).name : "开炉失败：" + r.reason });
        render();
      });
    });
    el.querySelectorAll("[data-up]").forEach(function (b) {
      b.addEventListener("click", function () {
        var fn = { lv: A.lvUp, furnace: A.furnaceUp, shop: A.shopUp }[b.dataset.up];
        var r = fn();
        G.emit("toast", { msg: r.ok ? "升级成功" : "升级失败：" + r.reason });
        render();
      });
    });
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不参与 1Hz 全量重建；切入时 ui:tab 补一次 render
  function isActive() {
    var p = W.document && W.document.getElementById("panel-alchemy");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "alchemy") render(); });
  G.on("pill:done", function (p) {
    if (!p) return;
    if (p.auto) return; // 托管自动开的炉：结算静音不刷屏
    if (p.ok) {
      G.emit("toast", { msg: (p.guaranteed ? "炼丹成功（连败保底触发）：" : "炼丹成功：") + W.TABLES.items[p.out.item].name + " ×" + p.out.qty });
    } else {
      var ap2 = G.save.flags.alchPity;
      var pth2 = (W.TABLES.consts.alchPity && W.TABLES.consts.alchPity.threshold) || 5;
      var pityToast = ap2 ? (ap2.n >= pth2 ? "，下一炉必成" : "（连败 " + ap2.n + "/" + pth2 + "）") : "";
      G.emit("toast", { msg: "炸炉！得残丹 ×" + p.waste.qty + "，返还 30% 材料（残丹可入盆深炼）" + pityToast });
    }
  });
  G.on("realm:up", function (p) {
    if (p && p.breakthrough) G.emit("toast", { msg: "境界提升，新的丹方已解锁" });
  });

  W.XGameAlchemyUI = { render: render };
});
