// 灵兽页 UI（v1.13 玩法A + 美术v6-2；E3 v1.44 第 4 只梦貘）：4 卡灵体（纯 CSS 物种造型）+ 收服/切换/喂养 + 等级灵纹
// 渲染时机：boot / 切页 / beast 事件 / realm:up——不走 1Hz tick（避免整卡重绘打断灵体 bob 动画；
//   成本数字是表静态值，灵石是否够在点击时判定并 toast，与「突破」按钮同口径）
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var B = W.XGameBeast;
  var KIND_NAME = { cult: "修为", basin: "深炼", dmg: "战斗", dufahp: "斗法" };

  function body() { return W.document && W.document.getElementById("beast-body"); }

  function lvPips(lv, maxLv) {
    var out = "";
    for (var i = 0; i < maxLv; i++) out += '<i class="' + (i < lv ? "on" : "") + '"></i>';
    return out;
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    var list = B.list();
    var html = '<div class="beast-hint sub">破 1-5 / 2-5 / 3-5 头目 + 仙魔塔第 10 层头目（梦貘），灵兽蛋确定孵化；已获灵兽全部同时生效（v1.38 数值修正），加成永久（转世清零）。喂残丹+灵石升级，每级 +2%（梦貘每级心火上限 +3）。</div>';
    html += '<div class="beast-grid">';
    list.forEach(function (b) {
      // E3（v1.44）：dufahp=平加文案 / 塔掉落来源文案
      var bonusTxt = b.got
        ? (b.flat
          ? "加成 斗法局心火上限 +" + b.bonusPct + "（每级 +3）"
          : "加成 +" + b.bonusPct + "%")
        : (b.boss.tower
          ? "加成（仙魔塔第 " + b.boss.tower + " 层头目收服）"
          : "加成（破 " + b.boss.ch + "-" + b.boss.n + " 头目收服）");
      html += '<div class="beast-card ' + (b.got ? "got" : "locked") + (b.active ? " active" : "") + '">' +
        '<div class="beast-sprite beast-' + b.id + '" aria-hidden="true"></div>' +
        "<b>" + b.name + "</b>" +
        '<div class="sub beast-kind">' + (KIND_NAME[b.kind] || b.kind) + bonusTxt + "</div>" +
        (b.got
          ? '<div class="beast-lv">' + lvPips(b.lv, b.maxLv) +
            '<span class="sub">Lv' + b.lv + (b.lv >= b.maxLv ? " · 满级" : "") + "</span></div>"
          : '<div class="beast-lv"><span class="sub">未收服</span></div>') +
        (b.got && b.nextCost
          ? '<button class="btn ghost beast-feed" data-feed="' + b.id + '">喂养 · ' + b.nextCost.waste_juqi + " 残丹 + " + G.money.fmt(b.nextCost.money) + " 灵石</button>"
          : "") +
        (b.got ? '<span class="sub beast-on">生效中</span>' : "") +
        "</div>";
    });
    html += "</div>";
    el.innerHTML = html;

    var btns = el.querySelectorAll("[data-feed]");
    Array.prototype.forEach.call(btns, function (btn) {
      btn.addEventListener("click", function () {
        var r;
        if (btn.dataset.feed) {
          r = B.feed(btn.dataset.feed);
          G.emit("toast", { msg: r.ok ? "灵兽进境：Lv" + r.lv + "（加成见卡片）" : "喂养失败：" + r.reason });
        }
        render();
      });
    });
  }

  G.on("beast:got", function (p) {
    if (!p) return;
    G.emit("toast", { msg: "灵兽蛋孵化：" + p.name + " 前来拜主（加成已生效）" });
    render();
  });
  G.on("ui:tab", function (p) { if (p && p.id === "beast") render(); });
  G.on("realm:up", function () { render(); }); // 解锁遮罩由 tabs.js 负责，此处刷新卡内容

  W.XGameBeastUI = { render: render };
});
