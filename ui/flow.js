// 流水页 UI（v1.3）：近期流水（近 40 笔倒序）+ 按来源累计获取/消耗（flags.flowstats 聚合）
// 纯观测页：只读 flags.flow / flags.flowstats，不触碰任何业务。1Hz tick 整页重建（同 sect.js 模式）
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var T = W.TABLES;

  // 来源标签 → 中文名（未知标签原样显示，前向兼容）
  var SRC_NAME = {
    "basin": "深炼产出", "basin.place": "炼化投入",
    "market.buy": "坊市买入", "market.sell": "坊市卖出", "auction": "拍卖成交",
    "alchemy": "炼丹", "alchemy.waste": "炸炉返料", "shop": "丹铺",
    "combat": "战斗清关", "equipment.refine": "禁制炼化", "breakthrough": "突破耗丹",
    "sect.water": "宗门挑水", "sect.month": "宗门月俸", "sect.rice": "吃灵米",
    "field": "灵田收获", "field.plant": "灵田播种",
    "offline.eff": "离线 80% 折算",
    "upgrade.basin": "深炼升级", "upgrade.puppet": "傀儡升级", "upgrade.field": "灵田扩田",
    "upgrade.alchemy.lv": "丹师升级", "upgrade.alchemy.furnace": "丹炉升级", "upgrade.alchemy.shop": "丹铺升级"
  };

  function srcName(k) {
    if (SRC_NAME[k]) return SRC_NAME[k];
    return k.indexOf("upgrade.") === 0 ? "升级" : k;
  }

  // 物品键 → 显示名（money/contrib/cult 非背包物品，特殊口径）
  function itemName(k) {
    if (k === "money") return "灵石";
    if (k === "contrib") return "贡献";
    if (k === "cult") return "修为";
    var it = T.items[k];
    return it ? it.name : k;
  }

  function fmtTime(t) {
    var d = new Date(t);
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  var RECENT_N = 40;

  function recentCard() {
    var buf = G.save.flags && G.save.flags.flow;
    var html = '<div class="sect-card flow-card"><h3>近期流水（近 ' + RECENT_N + " 笔）</h3>";
    if (!buf || !buf.length) {
      html += '<div class="sub">暂无流水——买卖/深炼/战斗/宗门/灵田等获取都会记在这里</div></div>';
      return html;
    }
    html += '<div class="flow-list">';
    var n = buf.length;
    for (var i = Math.max(0, n - RECENT_N); i < n; i++) {
      var e = buf[i];
      var pos = e.n > 0;
      html += '<div class="flow-row">' +
        '<span class="flow-t">' + fmtTime(e.t) + "</span>" +
        '<span class="flow-src">' + srcName(e.src) + "</span>" +
        '<span class="flow-item">' + itemName(e.item) + "</span>" +
        '<span class="flow-n ' + (pos ? "pos" : "neg") + '">' + (pos ? "+" : "") + e.n + "</span></div>";
    }
    html += "</div></div>";
    return html;
  }

  // 按来源累计：正=净获得 负=净消耗；来源按固定序（获取类在前，消耗类在后）
  var SRC_ORDER = ["basin", "field", "combat", "shop", "auction", "market.sell", "sect.month", "sect.water", "market.buy", "alchemy.waste"];
  function statsCard() {
    var st = G.save.flags && G.save.flags.flowstats;
    var html = '<div class="sect-card flow-card"><h3>按来源累计（本存档全程）</h3>';
    if (!st) {
      html += '<div class="sub">暂无数据</div></div>';
      return html;
    }
    var keys = Object.keys(st);
    if (!keys.length) {
      html += '<div class="sub">暂无数据</div></div>';
      return html;
    }
    // 固定序在前，其余（消耗类/新来源）按获得总量降序补后
    var rest = keys.filter(function (k) { return SRC_ORDER.indexOf(k) < 0; });
    function net(k) {
      var o = st[k], s = 0;
      for (var x in o) s += o[x];
      return s;
    }
    rest.sort(function (a, b) { return net(b) - net(a); });
    var ordered = SRC_ORDER.filter(function (k) { return st[k]; }).concat(rest);
    html += '<div class="flow-list">';
    ordered.forEach(function (k) {
      var o = st[k], parts = [];
      Object.keys(o).forEach(function (x) {
        var v = o[x];
        parts.push(itemName(x) + " " + (v > 0 ? "+" : "") + v);
      });
      html += '<div class="flow-row"><span class="flow-src">' + srcName(k) + '</span>' +
        '<span class="flow-item flow-stat">' + parts.join("，") + "</span></div>";
    });
    html += "</div></div>";
    return html;
  }

  function render() {
    var el = W.document && W.document.getElementById("flow-body");
    if (!el || !G.save) return;
    el.innerHTML = recentCard() + statsCard();
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不参与 1Hz 全量重建；切入时 ui:tab 补一次 render
  function isActive() {
    var p = W.document && W.document.getElementById("panel-flow");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "flow") render(); });
  W.XGameFlowUI = { render: render };
});
