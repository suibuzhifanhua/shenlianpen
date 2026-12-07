// 轮回页 UI（v1.22 自战斗页迁出）：飞升转世 + 道心天赋 + 道场·轮回遗泽。
// 系统层 XGameReborn / XGameHeritage 独立；本页只做渲染 + 业务直调。
// 纯观测：仅轮回 tab 激活时 1Hz 重绘（切走即停，省 CPU）；tab 激活事件即时首绘。
// 静态样式（1Hz 重绘区禁动画）；CSS 类 reborn-card / talent-* / heritage-* 复用 main.css 既有。
// E2 轮回印（v1.43）：转世加难度四档选择（先选难度再确认；d=0 凡尘=原行为），
//   显示轮回印累计与生效奖励；选择态存模块变量（1Hz 重绘安全，幂等重建）。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var I = W.XGameIcons;
  var selDiff = null;   // 难度选择视图当前选中档（null=未选）
  var selecting = false; // 是否处于难度选择视图

  function body() { return W.document && W.document.getElementById("reborn-body"); }

  // 道场行当前加成文案（cult/basin 乘区 → +n%，alchemy 加区 → +n%）
  function pctOf(ln) {
    var txt;
    if (ln.kind === "cult") txt = "修为 +" + Math.round(ln.per * 100 * ln.lv) + "%";
    else if (ln.kind === "basin") txt = "盆速 +" + Math.round(ln.per * 100 * ln.lv) + "%";
    else txt = "炼丹成功率 +" + Math.round(ln.per * 100 * ln.lv) + "%";
    return txt;
  }

  // 难度档文案（E2）：name + 效果描述（读 consts.reborn.tribDiff 参数，d=0 凡尘原路径）
  var DIFF_NAMES = ["凡尘", "艰险", "凶险", "绝境"];
  function diffLine(d) {
    var dd = W.XGameReborn.diffDesc(d);
    if (d === 0) return "天劫照旧（波数不加、劫威不变），不发轮回印";
    return "天劫波数 +" + dd.waveAdd + " · 劫威 ×" + dd.press + "（每波窗口收紧，每波 9 击照旧） · 得 " + d + " 轮回印";
  }

  // 转世难度选择视图（E2）：四档 radio 式 + 确认/取消
  function diffSelHtml(rn) {
    var h = '<b>选择转世难度</b><span class="sub"> 第 ' + (rn + 1) + " 世 · 难度越高天劫越烈，轮回印越多</span>";
    for (var d = 0; d < 4; d++) {
      h += '<div class="fight-row" data-diffrow="' + d + '">' +
        '<button class="btn' + (selDiff === d ? "" : " ghost") + '" data-diff="' + d + '">' + DIFF_NAMES[d] + (selDiff === d ? "（已选）" : "") + "</button>" +
        '<span class="sub">' + diffLine(d) + "</span></div>";
    }
    h += '<div class="fight-row">' +
      '<button class="btn" id="reborn-go"' + (selDiff === null ? " disabled" : "") + ">确认转世" + (selDiff !== null ? "（" + DIFF_NAMES[selDiff] + "）" : "") + "</button>" +
      '<button class="btn ghost" id="reborn-cancel">取消</button>' +
      '<span class="sub">重置境界/灵石/背包/盆炉铺/关卡装备/灵田/宗门，保留图鉴·称号·道心天赋·道场遗泽·转世次数·轮回印</span></div>';
    return h;
  }

  function html() {
    var s = G.save;
    var R = W.XGameReborn;
    var rn = R.n();
    var h = "";

    // 飞升转世（v1.7 批次F）：通关后可飞升转世，永久加成随转世次数累积
    // E2 v1.43：显示轮回印累计与生效奖励；通关后先选难度（四档）再确认
    h += '<h3 class="sec">飞升转世</h3><div class="reborn-card">' +
      '<b>已转世 ' + rn + " 世</b>" +
      '<span class="sub">永久加成：修为 ×' + R.cultMult().toFixed(2) +
      " · 盆速 ×" + R.basinSpeedMult().toFixed(2) +
      " · 炼丹成功率 +" + (R.alchemyRateBonus() * 100).toFixed(0) + "%</span>" +
      '<span class="sub">轮回印 ' + R.seals() + " 枚（跨世累计） · 本世难度 " + DIFF_NAMES[R.tribDiff()] + sealRewardTxt(R) + "</span>" +
      (s.flags && s.flags.conquered
        ? (selecting
          ? diffSelHtml(rn)
          : '<div class="fight-row"><button class="btn" id="reborn-btn">飞升转世</button>' +
            '<span class="sub">重置境界/灵石/背包/盆炉铺/关卡装备/灵田/宗门，保留图鉴·称号·道心天赋·道场遗泽·转世次数，加成永久提升</span></div>')
        : '<span class="sub lock">需通关终关后方可转世（转世后须再次通关才能二次转世）</span>') +
      "</div>";

    // 道心天赋（v1.8 批次G）：每次转世 +1 点，3 系×2 各耗 1 点，跨转世保留（首世未转世=全锁）
    h += '<h3 class="sec">道心天赋<span class="sub"> 第 ' + rn + " 世 · 可用 " + R.ptsAvail() + " 点</span></h3>" +
      '<div class="talent-grid">';
    R.talentList().forEach(function (t) {
      h += '<div class="talent-card' + (t.owned ? " owned" : t.avail ? " avail" : "") + '">' +
        '<b>' + t.name + '</b><span class="sub">' + t.desc + "</span>" +
        (t.owned ? '<span class="tag">已悟</span>'
          : t.avail ? '<button class="btn ghost" data-tal="' + t.key + '">悟道（1 点）</button>'
            : '<span class="sub lock">需道心点（转世获得）</span>') +
        "</div>";
    });
    h += "</div>";

    // 道场·轮回遗泽（v1.17 玩法B）：供道得道韵 + 三系永久升级（跨世保留，rebirth 不动）
    var H = W.XGameHeritage;
    var hs = H.state();
    if (hs) {
      var hw = s.inv.waste_juqi || 0;
      h += '<h3 class="sec">道场 · 轮回遗泽<span class="sub"> 道韵 ' + hs.resonance + " · 跨世保留</span></h3>" +
        '<div class="heritage-card">' +
        '<div class="heritage-offer">' +
        '<button class="btn" id="heritage-offer-btn"' + (hs.canOffer ? "" : " disabled") + ">供道 · " +
        G.money.fmt(hs.nextCost.money) + " 灵石 + " + I.iconFor("waste_juqi") + " " + hs.nextCost.waste + "</button>" +
        '<span class="sub mat' + (s.money < hs.nextCost.money || hw < hs.nextCost.waste ? " lack" : "") + '">灵石 ' + G.money.fmt(s.money) + " / " +
        G.money.fmt(hs.nextCost.money) + " · " + I.iconFor("waste_juqi") + " " + hw + " / " + hs.nextCost.waste +
        "（每次供道 +1 道韵，成本递增）</span></div>";
      hs.lines.forEach(function (ln) {
        var pips = "";
        for (var hi = 0; hi < ln.maxLv; hi++) pips += '<i class="' + (hi < ln.lv ? "on" : "") + '"></i>';
        h += '<div class="heritage-line">' +
          '<span class="form-name">' + ln.name + " " + ln.lv + " / " + ln.maxLv + '</span>' +
          '<div class="body-pips">' + pips + "</div>" +
          '<span class="sub">当前 ' + pctOf(ln) + (ln.maxed ? " · 圆满" : " · 升 " + (ln.lv + 1) + " 级耗 " + ln.nextCost + " 道韵") + "</span>" +
          (ln.maxed ? '<span class="sub up-max">圆满</span>'
            : '<button class="btn ghost" data-heritage="' + ln.kind + '"' + (ln.afford ? "" : " disabled") + ">悟道（" + ln.nextCost + " 道韵）</button>") +
          "</div>";
      });
      h += '<div class="sub form-tip">道场功德不随转世消解：供道耗灵石与残丹，三系加成跨世累积。</div></div>';
    }

    return h;
  }

  // 轮回印已生效奖励文案（E2）：sealRewards 中 seals 达档且有 label 的项（title 类无 label 跳过）
  function sealRewardTxt(R) {
    var cur = R.seals(), lbl = [];
    ((W.TABLES.consts.reborn || {}).sealRewards || []).forEach(function (r) {
      if (cur >= r.seals && r.label) lbl.push(r.label);
    });
    return lbl.length ? " · 生效：" + lbl.join(" / ") : "";
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    el.innerHTML = html();
    // 道心天赋解锁按钮（v1.8 批次G）
    var talBtns = el.querySelectorAll("button[data-tal]");
    for (var ti = 0; ti < talBtns.length; ti++) {
      (function (b) {
        b.addEventListener("click", function () {
          var r = W.XGameReborn.unlockTalent(b.getAttribute("data-tal"));
          G.emit("toast", { msg: r.ok ? "道心已悟（余 " + r.pts + " 点）" : "悟道失败：" + r.reason });
          render();
        });
      })(talBtns[ti]);
    }
    // v1.17 道场：供道 + 三系悟道
    var hb = el.querySelector("#heritage-offer-btn");
    if (hb) hb.addEventListener("click", function () {
      var r = W.XGameHeritage.offer();
      G.emit("toast", { msg: r.ok ? "供道：道韵 +" + (r.resonance) + "（累计）" : "供道失败：" + r.reason });
      render();
    });
    el.querySelectorAll("[data-heritage]").forEach(function (b) {
      b.addEventListener("click", function () {
        var kind = b.dataset.heritage;
        var r = W.XGameHeritage.upgrade(kind);
        var names = ((W.TABLES.consts || {}).heritage || {}).names || {};
        var nm = names[kind] || kind;
        G.emit("toast", { msg: r.ok ? "道场悟道：" + nm + " " + r.lv + " 级（跨世保留）" : "悟道失败：" + r.reason });
        render();
      });
    });
    // v1.43 E2：转世入口 = 飞升按钮 → 难度四档选择视图 → 确认（rebirth(selDiff)，d=0 凡尘=原行为）
    var rb = el.querySelector("#reborn-btn");
    if (rb) rb.addEventListener("click", function () {
      selecting = true;
      selDiff = 0; // 默认凡尘（原行为），玩家可改选
      render();
    });
    el.querySelectorAll("button[data-diff]").forEach(function (b) {
      b.addEventListener("click", function () {
        selDiff = parseInt(b.getAttribute("data-diff"), 10);
        render();
      });
    });
    var go = el.querySelector("#reborn-go");
    if (go) go.addEventListener("click", function () {
      if (selDiff === null) return;
      var d = selDiff;
      var r = W.XGameReborn.rebirth(d);
      selecting = false;
      selDiff = null;
      G.emit("toast", { msg: r.ok
        ? "转世完成：第 " + r.n + " 世（" + DIFF_NAMES[r.d] + "，得 " + r.sealsGain + " 轮回印，累计 " + r.seals + "），仙途重启"
        : "转世失败：" + r.reason });
      render();
    });
    var cancel = el.querySelector("#reborn-cancel");
    if (cancel) cancel.addEventListener("click", function () {
      selecting = false;
      selDiff = null;
      render();
    });
  }

  function isActive() {
    var p = W.document && W.document.getElementById("panel-reborn");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "reborn") render(); });

  W.XGameRebornUI = { render: render };
});
