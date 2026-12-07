// 炼体页 UI（v1.22 自战斗页迁出）：炼体（金身/玉身/仙身）等级 + 双区加成 + 超脱三形。
// 系统层 XGameBody 独立；本页只做渲染 + 业务直调。炼体加成进 combat.fight（总伤/受击），不进 powerOf。
// 纯观测：仅炼体 tab 激活时 1Hz 重绘（切走即停，省 CPU）；tab 激活事件即时首绘。
// 静态样式（1Hz 重绘区禁动画）；CSS 类 body-card / form-* / transcend-box / body-figure 复用 main.css 既有。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var I = W.XGameIcons;

  function body() { return W.document && W.document.getElementById("body-body"); }

  // 超脱绽放光爆（v1.15 美术v8-2）：一次性遮罩挂 body（1Hz innerHTML 重建清不掉），2.2s 自毁
  function burst() {
    var d = W.document;
    if (!d || !d.body) return;
    var old = d.getElementById("transcend-burst");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var ov = d.createElement("div");
    ov.id = "transcend-burst";
    d.body.appendChild(ov);
    setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 2200);
  }

  // 炼体（v1.14 玩法A 金身 / v1.15 玩法B 超脱三形）：人形（form-* 变色）+ 等级 pips + 双区加成 + 成本 + 炼体按钮；
  //   lv 满后显超脱区（下一形态成本 灵石+高阶料 + 超脱按钮，成功触发 #transcend-burst 光爆）
  function html() {
    var s = G.save;
    var BD = W.XGameBody;
    var bi = BD.info();
    var bcfg = ((W.TABLES.consts || {}).body) || {};
    var pips = "";
    for (var pbi = 0; pbi < bi.maxLv; pbi++) {
      pips += '<i class="' + (pbi < bi.lv ? "on" : "") + '"></i>';
    }
    var bforms = (((W.TABLES.consts || {}).body) || {}).forms || [];
    var bformId = (bforms[bi.form] && bforms[bi.form].id) || "jins";
    var h = '<h3 class="sec">炼体（' + bi.formName + '）</h3><div class="pup-card body-card form-' + bformId + (bi.nextCost ? "" : " max") + '">' +
      '<div class="body-figure" aria-hidden="true"></div>' +
      '<div class="body-info">' +
      '<b>' + bi.formName + " " + bi.lv + " / " + bi.maxLv + "</b>" +
      '<div class="body-pips">' + pips + "</div>" +
      '<span class="sub">战斗总伤 +' + bi.dmgPct + "% · 受击 −" + bi.takenPct + "%（永久，转世清零）</span>";
    if (bi.nextCost) {
      var bhaveM = s.money, bhaveW = s.inv.waste_juqi || 0;
      var bok = bhaveM >= bi.nextCost.money && bhaveW >= bi.nextCost.waste_juqi;
      h += '<div class="up-cost">' +
        '<span class="sub mat' + (bhaveM < bi.nextCost.money ? " lack" : "") + '">灵石 ' + G.money.fmt(bhaveM) + " / " + G.money.fmt(bi.nextCost.money) + "</span> " +
        '<span class="sub mat' + (bhaveW < bi.nextCost.waste_juqi ? " lack" : "") + '">' + I.iconFor("waste_juqi") + " " + bhaveW + " / " + bi.nextCost.waste_juqi + "</span></div>" +
        '<button class="btn" id="body-btn"' + (bok ? "" : " disabled") + ">炼体（每级 总伤 +" + Math.round((bcfg.dmgPerLv || 0) * 100) + "% · 受击 −" + Math.round((bcfg.takenPerLv || 0) * 100) + "%）</button>";
    } else {
      h += '<span class="sub up-max">炼体圆满</span>';
      // 超脱（v1.15 玩法B）：lv 满后按下一形态成本（灵石+高阶料）转形；顶配（仙身）只显圆满
      if (bi.nextForm) {
        var nf = bi.nextForm;
        var ncost = nf.cost || {};
        var haveM2 = s.money;
        var lackM = haveM2 < (ncost.money || 0);
        var itemHtml = "";
        var lackI = false;
        Object.keys(ncost).filter(function (k) { return k !== "money"; }).forEach(function (k) {
          var hv = s.inv[k] || 0;
          if (hv < ncost[k]) lackI = true;
          itemHtml += '<span class="sub mat' + (hv < ncost[k] ? " lack" : "") + '">' + I.iconFor(k) + " " + hv + " / " + ncost[k] + "</span> ";
        });
        var okT = !lackM && !lackI;
        h += '<div class="transcend-box">' +
          '<div class="sub">超脱为 <b>' + nf.name + "</b>（" + nf.desc + "）</div>" +
          '<div class="up-cost">' +
          '<span class="sub mat' + (lackM ? " lack" : "") + '">灵石 ' + G.money.fmt(haveM2) + " / " + G.money.fmt(ncost.money || 0) + "</span> " + itemHtml + "</div>" +
          '<button class="btn" id="transcend-btn"' + (okT ? "" : " disabled") + ">超脱：" + nf.name + "</button></div>";
      }
    }
    h += "</div></div>";
    return h;
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    el.innerHTML = html();
    // v1.14 炼体按钮
    var bdb = el.querySelector("#body-btn");
    if (bdb) bdb.addEventListener("click", function () {
      var r = W.XGameBody.bodyUp();
      G.emit("toast", { msg: r.ok ? "炼体成功：" + W.XGameBody.info().formName + " " + r.lv + " 级（总伤 +2.5% · 受击 -3% / 级）" : "炼体失败：" + r.reason });
      render();
    });
    // v1.15 超脱按钮：转形 + 绽放光爆
    var tb = el.querySelector("#transcend-btn");
    if (tb) tb.addEventListener("click", function () {
      var r = W.XGameBody.transcend();
      if (r.ok) {
        burst();
        G.emit("toast", { msg: "超脱成功：" + r.name + "（总伤 +" + ((W.XGameBody.dmgMult() - 1) * 100).toFixed(1) + "% · 受击 -" + ((1 - W.XGameBody.takenMult()) * 100).toFixed(1) + "%）" });
      } else {
        G.emit("toast", { msg: "超脱失败：" + r.reason });
      }
      render();
    });
  }

  function isActive() {
    var p = W.document && W.document.getElementById("panel-body");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "body") render(); });

  W.XGameBodyUI = { render: render };
});
