// 市场页 UI：买/卖双列 + 拍卖行（B5，筑基解锁）+ 涨跌箭头（涨红跌绿）+ 售1/全卖（事件委托）
// 拍卖挂单表单值在 1Hz 重建前快照、重建后回填；#auc-price 聚焦期间暂停重绘保输入
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var M = W.XGameMarket;
  var S = W.XGameSect;

  function body() { return W.document && W.document.getElementById("market-body"); }

  function arrow(f) {
    return f >= 1 ? '<i class="up">↑</i>' : '<i class="down">↓</i>';
  }

  // ---------- 拍卖行 ----------
  function realmName() {
    var s = G.save;
    var r = null;
    W.TABLES.realm.forEach(function (x) { if (x.id === s.player.realm) r = x; });
    return r ? r.name : "?";
  }

  function fmtLeft(ms) {
    var m = Math.max(0, ms / 60e3);
    if (m < 60) return Math.ceil(m) + " 分";
    var h = m / 60;
    if (h < 24) return (h >= 10 ? Math.floor(h) : +h.toFixed(1)) + " 时";
    return (h / 24).toFixed(1) + " 日";
  }

  function auctionCol() {
    var s = G.save;
    var html = '<div class="mkt-col"><h3>拍卖行（出价 0.7~1.8 波动 · 出价≥挂价成交 · 到期退件）</h3>';
    if (!M.auctionUnlocked()) {
      html += '<div class="sub empty-auc">内门弟子后开启（当前 ' + (S ? S.rankInfo().name : "?") + " · " + realmName() + "）</div>" +
        '<p class="sub auc-tip">极品货的高价出口：出价随 6h 周期波动，挂价低于当前出价即秒成交。</p>';
      return html + "</div>";
    }
    // 可挂拍物品 = 持有且可卖
    var opts = "";
    Object.keys(W.TABLES.items).forEach(function (k) {
      if (W.TABLES.items[k].sell > 0 && (s.inv[k] || 0) > 0) {
        opts += '<option value="' + k + '">' + W.TABLES.items[k].name + "（余 " + s.inv[k] + "）</option>";
      }
    });
    html += '<div class="auc-form">' +
      '<select id="auc-item">' + (opts || '<option value="">背包无可挂物品</option>') + "</select>" +
      '<input id="auc-price" type="number" min="1" placeholder="挂价"> ' +
      '<select id="auc-until"><option value="6">6时</option><option value="12">12时</option><option value="24">24时</option></select>' +
      '<button class="btn" id="auc-post" ' + (opts ? "" : "disabled") + ">挂拍</button>" +
      '</div><div class="sub auc-bid">当前出价 <b id="auc-bidv">—</b></div>' +
      '<div class="auc-list">';
    var list = s.market.auction;
    if (!list.length) {
      html += '<div class="sub empty-auc">暂无挂单。参考当前出价挂单，挂价 ≤ 出价则立即成交。</div>';
    } else {
      var now = G.now();
      list.forEach(function (a) {
        var it = W.TABLES.items[a.item];
        var bid = M.keyBid(a.item);
        var hit = bid >= a.price;
        html += '<div class="mkt-row t-' + (it ? it.tier : "f") + '">' +
          '<span class="mkt-name">' + (it ? it.name : a.item) + "</span>" +
          '<span class="mkt-qty">挂 ' + G.money.fmt(a.price) + " / 出 " + G.money.fmt(bid) + "</span>" +
          '<span class="mkt-qty">' + fmtLeft(a.until - now) + "</span>" +
          '<span class="auc-state' + (hit ? " hot" : "") + '">' + (hit ? "将成交" : "等待中") + "</span></div>";
      });
    }
    return html + "</div></div>";
  }

  // 表单值快照/回填（1Hz 整页重建不丢输入）
  // 灵象横幅（v1.7，策划案 §3.3）：当前买价事件一行提示（无事件不渲染）
  function moodBanner() {
    var m = M.moodInfo();
    if (!m) return "";
    var names = { l: "下品货", m: "中品货", h: "上品货", p: "极品货" };
    var name = m.kind === "waste" ? "残丹" : (names[m.tier] || m.tier);
    var dir = m.mult < 1 ? "买价低 " + Math.round((1 - m.mult) * 100) + "%" : "买价涨 " + Math.round((m.mult - 1) * 100) + "%";
    return '<div class="mkt-mood ' + (m.mult < 1 ? "good" : "bad") + '">灵象：' + name + " " + dir +
      "（余 " + fmtLeft(m.until - G.now()) + "）</div>";
  }

  function readAucState(el) {
    var sel = el.querySelector("#auc-item");
    if (!sel) return null;
    return {
      item: sel.value,
      price: el.querySelector("#auc-price").value,
      until: el.querySelector("#auc-until").value
    };
  }

  function restoreAucState(el, st) {
    var sel = el.querySelector("#auc-item");
    if (!sel || !st) return;
    var found = false;
    Array.prototype.forEach.call(sel.options, function (o) { if (o.value === st.item) found = true; });
    if (found) sel.value = st.item;
    var pr = el.querySelector("#auc-price");
    if (st.price) pr.value = st.price;
    else if (sel.value) pr.value = M.keyBid(sel.value); // 默认预填当前出价
    var un = el.querySelector("#auc-until");
    if (st.until) un.value = st.until;
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    // 挂价输入中：暂停 1Hz 重建，blur 后下一 tick 自动恢复
    var ae = W.document.activeElement;
    if (ae && ae.id === "auc-price") return;
    var prev = readAucState(el);

    var s = G.save;
    var items = W.TABLES.items;
    var buys = [], sells = [];
    Object.keys(items).forEach(function (k) {
      if (items[k].buy > 0) buys.push(k);
      if (items[k].sell > 0) sells.push(k);
    });

    var html = moodBanner() + '<div class="mkt"><div class="mkt-col"><h3>买入（点箭头=当前行情）</h3>';
    buys.forEach(function (k) {
      var p = M.price(k);
      html += '<div class="mkt-row t-' + items[k].tier + '">' +
        '<span class="mkt-name">' + items[k].name + arrow(p.factor) + '</span>' +
        '<span class="mkt-price">' + G.money.fmt(p.buy) + '</span>' +
        '<button class="btn ghost" data-buy="' + k + '">买1</button></div>';
    });
    html += '</div><div class="mkt-col"><h3>卖出（售出累计商誉）</h3>';
    sells.forEach(function (k) {
      var p = M.price(k);
      var have = s.inv[k] || 0;
      html += '<div class="mkt-row t-' + items[k].tier + '">' +
        '<span class="mkt-name">' + items[k].name + arrow(p.factor) + '</span>' +
        '<span class="mkt-qty">持有 ' + have + '</span>' +
        '<span class="mkt-price">' + G.money.fmt(p.sell) + '</span>' +
        '<button class="btn ghost" data-sell="' + k + '"' + (have < 1 ? " disabled" : "") + '>售1</button>' +
        '<button class="btn ghost" data-sellall="' + k + '"' + (have < 1 ? " disabled" : "") + '>全售</button></div>';
    });
    html += "</div>" + auctionCol() + "</div>";
    el.innerHTML = html;
    restoreAucState(el, prev);
    // 当前出价随选中物品刷新（1Hz 重建兜底 + change 即时反馈）
    var asel = el.querySelector("#auc-item");
    var abv = el.querySelector("#auc-bidv");
    if (asel && abv) {
      var upd = function () { abv.textContent = asel.value ? G.money.fmt(M.keyBid(asel.value)) : "—"; };
      upd();
      asel.addEventListener("change", upd);
    }

    // 事件委托：整页 1Hz 重建，按钮不单独绑定
    el.onclick = function (e) {
      var t = e.target;
      var bk = t.getAttribute("data-buy");
      var sk = t.getAttribute("data-sell");
      var ak = t.getAttribute("data-sellall");
      var pc = t.id === "auc-post" || t.getAttribute("data-auctpost");
      if (bk) {
        var r = M.buy(bk, 1);
        G.emit("toast", { msg: r.ok ? "购入 " + W.TABLES.items[bk].name + " ×1（" + G.money.fmt(r.cost) + "）" : "购买失败：" + r.reason });
      } else if (sk) {
        var r2 = M.sell(sk, 1);
        G.emit("toast", { msg: r2.ok ? "售出 " + W.TABLES.items[sk].name + " ×1（+" + G.money.fmt(r2.gain) + "）" : "出售失败：" + r2.reason });
      } else if (ak) {
        var r3 = M.sell(ak, -1);
        G.emit("toast", { msg: r3.ok ? "全售 " + W.TABLES.items[ak].name + " ×" + r3.n + "（+" + G.money.fmt(r3.gain) + "）" : "出售失败：" + r3.reason });
      } else if (pc) {
        var selI = el.querySelector("#auc-item");
        var prI = el.querySelector("#auc-price");
        var unI = el.querySelector("#auc-until");
        var k = selI ? selI.value : "";
        var p = prI ? Math.floor(+prI.value) : 0;
        var hrs = unI ? (+unI.value || 6) : 6;
        var r4 = M.auctionPost(k, p, G.now() + hrs * 3600e3);
        G.emit("toast", { msg: r4.ok ? "已挂拍 " + W.TABLES.items[k].name + "（" + G.money.fmt(p) + "）" : "挂拍失败：" + r4.reason });
        if (r4.ok && prI) prI.value = "";
      }
      if (bk || sk || ak || pc) render();
    };
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不参与 1Hz 全量重建；切入时 ui:tab 补一次 render
  function isActive() {
    var p = W.document && W.document.getElementById("panel-market");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "market") render(); });

  W.XGameMarketUI = { render: render };
});
