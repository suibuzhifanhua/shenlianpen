// 背包弹窗 UI：品阶着色列表 + [深炼1]（放首个空槽）+ [售1]；顶栏按钮打开，ESC/遮罩关闭
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var TIERS = ["f", "l", "m", "h", "p"];
  var el = null;
  var open = false;

  function ensure() {
    if (el || !W.document) return;
    el = W.document.createElement("div");
    el.id = "inv-modal";
    el.innerHTML =
      '<div class="inv-mask" data-close="1"></div>' +
      '<div class="inv-box"><div class="inv-head"><h3>背包</h3>' +
      '<button class="btn ghost" data-close="1">关闭</button></div>' +
      '<div class="inv-list"></div>' +
      // B5 存档导出/导入（契约 §9：换机 + 浏览器↔exe 互迁）；v1.10 单角色：三槽位 UI 移除（core 槽位 API 保留）
      '<div class="save-sec"><h4>存档</h4>' +
      '<div class="save-row">' +
      '<button class="btn ghost" data-export="1">导出存档</button>' +
      '<button class="btn ghost" data-import="1">导入存档</button>' +
      "</div>" +
      '<textarea id="save-ta" rows="6" spellcheck="false" placeholder="点击「导出存档」生成全文；或在此粘贴存档文本后点「导入存档」"></textarea>' +
      '<div class="sub save-hint">导出：全选复制后妥善保存。导入：仅校验通过后整体替换当前存档，失败不影响现有进度。</div></div></div>';
    W.document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var t = e.target;
      if (t === el || (t.getAttribute && t.getAttribute("data-close") === "1")) { close(); return; }
      var pk = t.getAttribute && t.getAttribute("data-place");
      var sk = t.getAttribute && t.getAttribute("data-sell");
      if (pk) doPlace(pk);
      else if (sk) doSell(sk);
      else if (t.getAttribute && t.getAttribute("data-export") === "1") doExport();
      else if (t.getAttribute && t.getAttribute("data-import") === "1") doImport();
    });
    W.document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && open) close();
    });
  }

  function firstEmpty() {
    var s = G.save;
    return s ? s.basin.slots.indexOf(null) : -1;
  }

  function doPlace(k) {
    var r = W.XGameBasin.place(firstEmpty(), k, 1);
    G.emit("toast", { msg: r.ok ? "已放入深炼盆：" + W.TABLES.items[k].name : "放入失败：" + r.reason });
    render();
  }

  function doSell(k) {
    var r = W.XGameMarket.sell(k, 1);
    G.emit("toast", { msg: r.ok ? "售出 " + W.TABLES.items[k].name + " ×1（+" + G.money.fmt(r.gain) + "）" : "出售失败：" + r.reason });
    render();
  }

  function doExport() {
    var ta = W.document.getElementById("save-ta");
    if (!ta) return;
    ta.value = G.exportSave();
    if (ta.select) ta.select(); // 全选便于复制
    G.emit("toast", { msg: "存档已导出，请全选复制保存" });
  }

  function doImport() {
    var ta = W.document.getElementById("save-ta");
    if (!ta || !ta.value.trim()) { G.emit("toast", { msg: "请先粘贴存档文本" }); return; }
    var r = G.importSave(ta.value);
    G.emit("toast", { msg: r.ok ? "存档已导入" : "导入失败：" + r.reason + "（当前存档未动）" });
    render();
  }

  function render() {
    if (!open || !el || !G.save) return;
    var s = G.save;
    var items = W.TABLES.items;
    var list = el.querySelector(".inv-list");
    var keys = Object.keys(s.inv).filter(function (k) { return (s.inv[k] || 0) > 0 && items[k]; });
    keys.sort(function (a, b) {
      return TIERS.indexOf(items[a].tier) - TIERS.indexOf(items[b].tier) || a.localeCompare(b);
    });
    if (!keys.length) {
      list.innerHTML = '<div class="sub empty-inv">背包空空如也，去「市场」进点残丹</div>';
      return;
    }
    var html = "";
    keys.forEach(function (k) {
      var it = items[k];
      var canP = W.XGameBasin.canPlace(k);
      html += '<div class="inv-row t-' + it.tier + '">' +
        '<span class="inv-name">' + it.name + ' ×' + s.inv[k] + '</span>' +
        '<span class="inv-desc">' + (it.desc || "") + "</span>" +
        (canP ? '<button class="btn" data-place="' + k + '">深炼1</button>' : "") +
        (it.sell ? '<button class="btn ghost" data-sell="' + k + '">售1</button>' : "") +
        "</div>";
    });
    list.innerHTML = html;
  }

  function openInv() {
    ensure();
    open = true;
    el.style.display = "block";
    render();
  }

  function close() {
    open = false;
    if (el) el.style.display = "none";
  }

  W.XGameInventory = { open: openInv, close: close, render: render };
});
