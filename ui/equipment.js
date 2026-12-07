// 装备页 UI（v1.21 自战斗页迁出）：飞剑 / 道袍 / 护盾三槽 + 包内装备列表 + 刻禁制 / 穿上 / 卸下。
// v1.35 品质词条：槽位与包内件均显示品质徽（普通/精良/稀有）+ 副词条清单；炼化「共鸣」事件 toast 提示。
// 业务直调 E.equip/E.refine；纯观测：仅装备 tab 激活时 1Hz 重绘（切走即停，省 CPU）；tab 激活事件即时首绘。
// 静态样式（1Hz 重绘区禁动画）；CSS 类 eq-slot / eq-list / t-* 复用 main.css 既有。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var E = W.XGameEquipment;
  var I = W.XGameIcons;
  var SLOT_CN = { weapon: "飞剑", armor: "道袍", shield: "护盾" };
  // v1.35 品质徽（id→CSS 类）+ 副词条中文
  var QCLS = { normal: "eq-q0", fine: "eq-q1", rare: "eq-q2" };
  var AFFIX_CN = { atk: "攻击", armor: "防御", shield: "减伤", cult: "修为" };

  function qualityOf(key) {
    var q = E.qualityOf(key); // {id, cn, mult, affixes}
    var tag = '<span class="eq-q ' + (QCLS[q.id] || "eq-q0") + '">' + q.cn + "</span>";
    var aff = "";
    if (q.affixes && q.affixes.length) {
      aff = "（" + q.affixes.map(function (a) {
        return (AFFIX_CN[a.stat] || a.stat) + "+" + a.pct + "%";
      }).join(" ") + "）";
    }
    return { tag: tag, aff: aff };
  }

  function body() { return W.document && W.document.getElementById("equipment-body"); }

  function html() {
    var s = G.save;
    var h = '<h3 class="sec">装备 · 禁制</h3>';
    E.SLOTS.forEach(function (slot) {
      var e = s.equip[slot];
      var b = E.bonus(slot);
      var bonusTxt = slot === "weapon" ? "攻击 +" + (b.atk * 100).toFixed(0) + "%"
        : slot === "armor" ? "防御 +" + (b.armor * 100).toFixed(0) + "%"
          : "减伤 +" + (b.shield * 100).toFixed(0) + "%";
      if (e && e.key) {
        var cfg = W.TABLES.equip[e.key];
        var canR = e.refine < cfg.refineMax;
        var rc = cfg.cost || {};
        var canPay = (s.player.cult || 0) >= (rc.cult || 0) && (!rc.item || (s.inv[rc.item] || 0) >= (rc.qty || 1));
        var q = qualityOf(e.key); // v1.35 品质徽 + 副词条
        // v1.40 重铸（E5-B）：×N/3 已重铸计数；扣费 p_juqi×qtyByTier[tier]+灵石×moneyByTier[tier]
        var erc = W.TABLES.consts && W.TABLES.consts.equipRand && W.TABLES.consts.equipRand.recast;
        var rCnt = (s.flags.equipRecast && s.flags.equipRecast[e.key]) || 0;
        var rTier = cfg.tier || "l";
        var rQty = erc ? ((erc.qtyByTier && erc.qtyByTier[rTier]) || 0) : 0;
        var rMoney = erc ? ((erc.moneyByTier && erc.moneyByTier[rTier]) || 0) : 0;
        var rCanPay = s.money >= rMoney && (!rQty || !erc || !erc.item || (s.inv[erc.item] || 0) >= rQty);
        var rCostTxt = (erc && erc.item && rQty ? W.TABLES.items[erc.item].name + "×" + rQty + "+" : "") + "灵石 " + rMoney;
        h += '<div class="eq-slot t-' + cfg.tier + '">' +
          '<span class="eq-name">' + I.iconFor(e.key) + cfg.name + q.tag + " · 禁制 " + e.refine + "/" + cfg.refineMax + "</span>" +
          "<span class='sub'>" + bonusTxt + "</span>" +
          (q.aff ? '<span class="sub eq-aff">' + q.aff + "</span>" : "") +
          (canR
            ? '<button class="btn ghost" data-refine="' + slot + '"' + (canPay ? "" : " disabled") + ">刻禁制（修为 " + (rc.cult || 0) + " + " + (rc.item ? W.TABLES.items[rc.item].name + " ×" + (rc.qty || 1) : "") + ")</button>"
            : '<span class="sub up-max">禁制圆满</span>') +
          (erc
            ? '<button class="btn ghost" data-recast="' + slot + '"' + (rCnt >= erc.maxPerItem || !rCanPay ? " disabled" : "") + ">重铸 ×" + rCnt + "/" + erc.maxPerItem + "（" + rCostTxt + "）</button>"
            : "") +
          '<button class="btn ghost" data-uneq="' + slot + '">卸下</button></div>';
      } else {
        h += '<div class="eq-slot eq-empty"><span class="sub">' + SLOT_CN[slot] + " 槽（空）· " + bonusTxt + " · 装备掉落自各章头目</span></div>";
      }
    });
    var owned = E.list();
    if (owned.length) {
      h += '<div class="eq-list sub">包内装备：';
      owned.forEach(function (k) {
        var q = qualityOf(k); // v1.35：包内件也显品质+副词条（换装前可比 roll）
        h += '<button class="btn ghost" data-eq="' + k + '">' + W.TABLES.items[k].name + q.tag + " ×" + s.inv[k] + (q.aff ? '<span class="eq-aff">' + q.aff + "</span>" : "") + " · 穿上</button> ";
      });
      h += "</div>";
    } else {
      h += '<div class="eq-list sub">包内暂无装备——破各章头目掉落。</div>';
    }
    return h;
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    el.innerHTML = html();
    el.querySelectorAll("[data-eq]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.dataset.eq;
        var r = E.equip(W.TABLES.equip[k].slot, k);
        G.emit("toast", { msg: r.ok ? "已穿上 " + W.TABLES.items[k].name : "穿戴失败：" + r.reason });
        render();
      });
    });
    el.querySelectorAll("[data-refine]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = E.refine(b.dataset.refine);
        // v1.35 共鸣事件：本次免费且 +1 额外层（纯 buff 提示）
        G.emit("toast", { msg: r.ok ? (r.resonance ? "共鸣！本次免费，禁制刻至 " + r.refine + " 层" : "禁制刻至 " + r.refine + " 层") : "刻制失败：" + r.reason });
        render();
      });
    });
    el.querySelectorAll("[data-recast]").forEach(function (b) {
      b.addEventListener("click", function () {
        // v1.40 重铸（E5-B）：成功「重铸：普通→精良」；失败原因含「不足」自动响 denied 音效
        var r = E.recast(b.dataset.recast);
        G.emit("toast", { msg: r.ok ? "重铸：" + r.oldQ + "→" + r.newQ : "重铸失败：" + r.reason });
        render();
      });
    });
    el.querySelectorAll("[data-uneq]").forEach(function (b) {
      b.addEventListener("click", function () {
        E.equip(b.dataset.uneq, null);
        G.emit("toast", { msg: "已卸下（禁制随件重刻）" });
        render();
      });
    });
  }

  function isActive() {
    var p = W.document && W.document.getElementById("panel-equipment");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "equipment") render(); });

  W.XGameEquipmentUI = { render: render };
});
