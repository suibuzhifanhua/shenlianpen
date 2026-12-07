// 印章图标：物品名首字封成方印（零外部图片，纯 CSS，品阶着色）
// 用法：XGameIcons.iconFor("l_juqi") → '<span class="ic ic-l">聚</span>'
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  function iconFor(key, extraCls) {
    var it = W.TABLES && W.TABLES.items ? W.TABLES.items[key] : null;
    var ch = it ? it.name.charAt(0) : "?";
    var tier = it ? it.tier : "f";
    var cls = "ic ic-" + tier + (extraCls ? " " + extraCls : "");
    return '<span class="' + cls + '" title="' + (it ? it.name : key) + '">' + ch + "</span>";
  }

  // 图标 + 品阶着色名称（可带数量）
  function itemName(key, qty) {
    var it = W.TABLES && W.TABLES.items ? W.TABLES.items[key] : null;
    if (!it) return "?";
    var s = (typeof qty === "number") ? " ×" + qty : "";
    return iconFor(key) + '<span class="item-name t-' + it.tier + '">' + it.name + s + "</span>";
  }

  W.XGameIcons = { iconFor: iconFor, itemName: itemName };
});
