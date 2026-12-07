// 灵田页 UI（v1.3）：田块网格（生长进度/收获/播种）+ 田级升级卡
// 1Hz tick 整页重建 + 事件委托（与 sect.js 同模式，契约事件清单不变）
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var F = W.XGameField;
  var T = W.TABLES;

  function body() { return W.document && W.document.getElementById("field-body"); }

  function fmtLeft(ms) {
    var m = Math.max(0, ms / 60e3);
    if (m < 60) return Math.ceil(m) + " 分";
    var h = m / 60;
    return (h >= 10 ? Math.floor(h) : +h.toFixed(1)) + " 时";
  }

  // 田级卡：当前级/田块数/可种作物 + 升级按钮
  function lvCard() {
    var lv = F.lv(), cfg = F.lvCfg();
    var html = '<div class="sect-card field-card"><h3>灵田 ' + lv + " 级（田块 " + cfg.plots + "/" + F.MAX_PLOTS + "）</h3>";
    html += '<div class="sub">' + cfg.crops.map(function (k) { return T.items[k].name; }).join(" / ") + "</div>";
    var cost = F.upCost();
    if (cost) {
      var nxt = T.field.lv[lv]; // upCost 非空 ⇔ nxt 存在
      var can = (G.save.money || 0) >= (cost.money || 0);
      var newCrops = nxt.crops.filter(function (k) { return cfg.crops.indexOf(k) < 0; })
        .map(function (k) { return T.items[k].name; }).join("/");
      html += '<div class="sub">扩田：灵石 ×' + (cost.money || 0) + " → 田块 +" + (nxt.plots - cfg.plots) +
        (newCrops ? "、解锁 " + newCrops : "") + "</div>";
      html += '<button class="btn" data-act="up"' + (can ? "" : " disabled") + ">扩田</button>";
    } else {
      html += '<div class="sub ok">田已至最高（' + F.MAX_PLOTS + " 块）</div>";
    }
    return html + "</div>";
  }

  // 单田格：生长中=作物+进度条+剩余；成熟=收获按钮；空=播种按钮组
  function plotCard(i) {
    var p = F.state().plots[i];
    var html = '<div class="field-plot' + (p ? (F.mature(i) ? " ready" : " growing") : " empty") + '">';
    html += '<div class="field-plot-no">田 ' + (i + 1) + "</div>";
    if (p) {
      var c = T.field.crops[p.crop];
      var left = p.t0 + p.dur - G.now();
      var pct = Math.min(100, Math.round((G.now() - p.t0) / p.dur * 100));
      html += '<div class="field-crop">' + T.items[p.crop].name + "（产 " + c.yield + "）</div>";
      if (F.mature(i)) {
        html += '<div class="sub ok">已成熟</div><button class="btn" data-act="harv" data-plot="' + i + '">收获</button>';
      } else {
        html += '<div class="sect-bar"><div class="sect-bar-in" style="width:' + pct + '%"></div></div>' +
          '<div class="sub">余 ' + fmtLeft(left) + "</div>";
      }
    } else {
      html += '<div class="sub">空置</div><div class="field-seeds">';
      F.crops().forEach(function (c) {
        var can = (G.save.money || 0) >= c.seed;
        html += '<button class="btn ghost sm" data-act="plant" data-plot="' + i + '" data-crop="' + c.item + '"' +
          (can ? "" : " disabled") + ">" + c.name + " " + c.seed + "</button>";
      });
      html += "</div>";
    }
    return html + "</div>";
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    if (!F.unlocked()) {
      var u = T.field.unlock;
      var rn = "未知";
      T.realm.forEach(function (r) { if (r.id === u.realm) rn = r.name; });
      el.innerHTML = '<div class="sect-card field-card"><h3>灵田（未开）</h3>' +
        '<div class="sub">' + rn + " " + u.layer + " 层解锁：以灵石为种、时间生长，产出炼丹草药（成本低至坊市 3 折）</div>" +
        (G.save.player.realm === u.realm
          ? '<div class="sub">还差 ' + Math.max(0, u.layer - G.save.player.layer) + " 层</div>" : "") +
        "</div>";
      return;
    }
    var html = lvCard();
    html += '<div class="field-grid">';
    for (var i = 0; i < F.plotCount(); i++) html += plotCard(i);
    html += "</div>";
    html += '<div class="sect-card"><button class="btn ghost" data-act="harvAll" id="field-harv-all">全部收获</button>' +
      '<span class="sub">成熟作物自动入袋（离线也收），补种可开「托管·灵田」自动</span></div>';
    el.innerHTML = html;
    el.onclick = function (e) {
      var t = e.target;
      var act = t.getAttribute && t.getAttribute("data-act");
      if (!act) return;
      var plot = parseInt(t.getAttribute("data-plot"), 10);
      var r;
      if (act === "plant") {
        r = F.plant(plot, t.getAttribute("data-crop"));
        G.emit("toast", { msg: r.ok ? "已播种" + T.items[t.getAttribute("data-crop")].name : r.reason });
      } else if (act === "harv") {
        r = F.harvest(plot);
        G.emit("toast", { msg: r.ok ? "收获" + T.items[r.item].name + " ×" + r.qty : r.reason });
      } else if (act === "harvAll") {
        var hs = F.harvestAll();
        G.emit("toast", { msg: hs.length ? "收获 " + hs.length + " 田" : "暂无成熟作物" });
      } else if (act === "up") {
        r = F.upgrade();
        G.emit("toast", { msg: r.ok ? "灵田升至 " + r.lv + " 级" : r.reason });
      }
      render();
    };
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不参与 1Hz 全量重建；切入时 ui:tab 补一次 render
  function isActive() {
    var p = W.document && W.document.getElementById("panel-field");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "field") render(); });
  W.XGameFieldUI = { render: render };
});
