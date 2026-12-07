// 深炼页 UI：槽位网格 + 进度条 + 预估产出（含相性标注）+ 炼化升级
//   + 暴露值条（v1.7：结算按品阶累积 / 2h 衰减；v1.23 分档变色 lo/mid/hi + 主动洗白按钮）
//   + 宗门盘查弹窗（v1.23 三选：罚金 / 藏盆 2h / 销毁货）
// 只读 state，订阅 tick / basin:settled / expose:check
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var B = W.XGameBasin;
  var TIER_NAME = { f: "凡货", l: "下品", m: "中品", h: "上品", p: "极品" };
  var modalEl = null;

  function body() { return W.document && W.document.getElementById("basin-body"); }

  function fmtMs(ms) {
    if (ms <= 0) return "待结算";
    var s = Math.ceil(ms / 1000);
    if (s < 60) return s + "秒";
    var m = Math.floor(s / 60), rs = s % 60;
    if (m < 60) return rs ? m + "分" + rs + "秒" : m + "分";
    var h = Math.floor(m / 60), rm = m % 60;
    return rm ? h + "时" + rm + "分" : h + "时";
  }

  function costText(cost) {
    if (!cost) return "免费";
    return Object.keys(cost).map(function (k) {
      return k === "money" ? "灵石 " + G.money.fmt(cost[k]) : W.TABLES.items[k].name + " ×" + cost[k];
    }).join(" + ");
  }

  // v1.27 深炼页增量渲染：tick(1Hz) 不再每秒全量重建 innerHTML——全量重建每秒打断盆地伪元素动画+让槽位进度条跳变（用户"一卡一卡"）。结构签名不变时只 update 高频值，不销毁 DOM。
  var builtSig = "";

  function slotSig(s) {
    var cfg = W.TABLES.basin.lv[s.basin.lv - 1];
    var p = ["lv" + s.basin.lv, "sl" + cfg.slots,
      "up" + (s.basin.lv < W.TABLES.basin.lv.length ? 1 : 0),
      "exh" + (s.flags && s.flags.expose && s.flags.expose.hideLeft > 0 ? 1 : 0)];
    for (var i = 0; i < cfg.slots; i++) {
      var sl = s.basin.slots[i];
      p.push(sl ? ("b" + sl.item + sl.qty + sl.t0 + sl.dur) : "e");
    }
    return p.join("|");
  }

  function build() {
    var el = body();
    if (!el || !G.save) return;
    var s = G.save;
    var cfg = W.TABLES.basin.lv[s.basin.lv - 1];
    B.ensureSlots();

    var html = '<div class="basin-head"><span>深炼盆 <b>Lv' + s.basin.lv + '</b>' +
      ' <span class="sub">速度 ×' + cfg.speed.toFixed(2) + '</span></span>' +
      '<span class="sub">可炼至 ' + TIER_NAME[cfg.tier] + ' · 槽位 ' + cfg.slots + '</span></div>';

    // 暴露值条（v1.7）：满 100 触发盘查；藏盆停摆中显示倒计时
    // v1.23：分档变色（≥80 红 hi / ≥50 黄 mid / 余绿 lo）+ 主动洗白按钮（花灵石降暴露）
    var ex = B.exposeInfo();
    var exPct = Math.min(100, ex.val / ex.max * 100);
    var exLvl = ex.val >= 80 ? "hi" : (ex.val >= 50 ? "mid" : "lo");
    var wsh = B.washInfo();
    html += '<div class="expose-card"><span class="sub">暴露值 ' + ex.val + " / " + ex.max +
      '（炼化暴露：上+3 极+6 品+10 · 衰减 2/时 · 满值触发宗门盘查）</span>' +
      '<div class="bar expose-bar ex-' + exLvl + '"><i style="width:' + exPct.toFixed(1) + '%"></i></div>' +
      (ex.hidden ? '<div class="sub bad">盆已藏匿停摆（余 ' + fmtMs(ex.hideLeft) + '）</div>' : "") +
      '<div class="expose-wash"><button class="btn sm" id="basin-wash"' + (wsh.can ? "" : " disabled") +
      '>洗白 −' + wsh.reduce + ' 暴露（' + G.money.fmt(wsh.cost) + ' 灵石）</button>' +
      '<span class="sub">花灵石压低调子，避开盘查；越接近满值越划算</span></div>' +
      '</div>';

    html += '<div class="slots">';
    var cooking = false; // 炼化中（v1.8 美术v3：盆体旋光开关）
    for (var i = 0; i < cfg.slots; i++) {
      var sl = s.basin.slots[i];
      if (sl) {
        cooking = true;
        var it = W.TABLES.items[sl.item];
        var p = Math.min(1, (G.now() - sl.t0) / sl.dur);
        var out = B.preview(sl);
        var aff = Math.min(W.TABLES.consts.affinity.maxBonus, Math.floor(sl.qty / W.TABLES.consts.affinity.step));
        html += '<div class="slot busy t-' + it.tier + '" data-idx="' + i + '">' +
          '<div class="slot-item">' + it.name + ' ×' + sl.qty + (aff > 0 ? ' <i class="aff-tag">相性+' + aff + "</i>" : "") + '</div>' +
          '<div class="slot-out">产出 ' + W.TABLES.items[out.key].name + ' ×' + out.qty + '</div>' +
          '<div class="bar"><i style="width:' + (p * 100).toFixed(1) + '%"></i></div>' +
          '<div class="slot-time">' + fmtMs(sl.t0 + sl.dur - G.now()) + '</div></div>';
      } else {
        html += '<div class="slot empty" data-idx="' + i + '">空槽<span class="sub">点顶栏「背包」放入物品</span></div>';
      }
    }
    html += '</div>';

    if (s.basin.lv < W.TABLES.basin.lv.length) {
      var next = W.TABLES.basin.lv[s.basin.lv];
      html += '<div class="basin-up"><button class="btn" id="basin-up-btn">炼化升级 → Lv' + (s.basin.lv + 1) + '</button>' +
        '<span class="sub">' + costText(next.cost) + '（槽位 ' + cfg.slots + '→' + next.slots + '，速度 ×' + cfg.speed.toFixed(2) + '→×' + next.speed.toFixed(2) + '）</span></div>';
    }
    el.innerHTML = html;
    el.classList.toggle("cooking", cooking); // 炼化中→盆体旋光（CSS v1.8 美术v3）

    var upBtn = W.document.getElementById("basin-up-btn");
    if (upBtn) {
      upBtn.addEventListener("click", function () {
        var r = B.upgrade();
        G.emit("toast", { msg: r.ok ? "深炼盆升至 Lv" + r.lv : "升级失败：" + r.reason });
        render();
        G.emit("money:change", null);
      });
    }

    // 洗白（v1.23）：玩家主动压暴露（G.__sim 门控在系统层；UI 只选手动模式）
    var washBtn = W.document.getElementById("basin-wash");
    if (washBtn) {
      washBtn.addEventListener("click", function () {
        var r = B.wash();
        G.emit("toast", { msg: r.ok ? "洗白成功：暴露 −" + wsh.reduce + "（余 " + r.val + "）" : r.reason });
        render();
        G.emit("money:change", null);
      });
    }
  }

  function update() {
    // v1.27：结构未变时只刷新高频动态值（槽位进度条/时间 + cooking 类），不重建 DOM → 盆地伪元素动画连续 + 进度条平滑（配 .bar>i transition）
    var el = body();
    if (!el || !G.save) return;
    var s = G.save, now = G.now();
    var cfg = W.TABLES.basin.lv[s.basin.lv - 1];
    var cooking = false;
    for (var i = 0; i < cfg.slots; i++) {
      var sl = s.basin.slots[i];
      if (sl) cooking = true;
      var slotEl = el.querySelector('.slot[data-idx="' + i + '"]');
      if (!slotEl || !sl) continue;
      var p = Math.min(1, (now - sl.t0) / sl.dur);
      var bar = slotEl.querySelector(".bar > i");
      if (bar) bar.style.width = (p * 100).toFixed(1) + "%";
      var tm = slotEl.querySelector(".slot-time");
      if (tm) tm.textContent = fmtMs(sl.t0 + sl.dur - now);
    }
    el.classList.toggle("cooking", cooking);
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    var sg = slotSig(G.save);
    if (sg !== builtSig) { builtSig = sg; build(); return; }
    update();
  }

  // ---------- 宗门盘查弹窗（v1.7 / v1.23 三选）：暴露值满 100 → 罚金（灵石×10%）/ 藏盆 2h / 销毁货 ----------
  function ensureModal() {
    if (modalEl || !W.document) return;
    modalEl = W.document.createElement("div");
    modalEl.id = "expose-modal";
    modalEl.innerHTML =
      '<div class="trib-box expose-box">' +
      '<div class="trib-wave"><b>宗门盘查</b></div>' +
      '<div class="expose-tip">深炼盆暴露值已满，执事前来盘问——选一个交代：</div>' +
      '<div class="expose-choice">' +
      '<button class="btn" id="expose-fine">缴罚金（当前灵石 ×10%）</button>' +
      '<button class="btn ghost" id="expose-hide">藏匿深炼盆（停摆 2 小时）</button>' +
      '<button class="btn ghost" id="expose-destroy">销毁货物（毁 2 件最高价货撇清）</button>' +
      '</div>' +
      "</div>";
    W.document.body.appendChild(modalEl);
    modalEl.querySelector("#expose-fine").addEventListener("click", function () { doResolve("fine"); });
    modalEl.querySelector("#expose-hide").addEventListener("click", function () { doResolve("hide"); });
    modalEl.querySelector("#expose-destroy").addEventListener("click", function () { doResolve("destroy"); });
  }

  function autoOn() {
    try { return !!(W.XGameAuto && G.save && W.XGameAuto.state() && W.XGameAuto.state().on); } catch (e) { return false; }
  }

  // 销毁按钮实时预演（v1.23 数值复核）：盘查时最高卖价货常是玩家自存的突破丹，
  // 点开弹窗即显示「将毁：X×n + Y×n」，知情抉择（口径=destroyGoods 同序）
  function updateDestroyBtn() {
    var btn = modalEl && modalEl.querySelector("#expose-destroy");
    if (!btn) return;
    var pv = B.destroyPreview((W.TABLES.consts.expose.destroy || {}).count || 2);
    var names = pv.map(function (x) { return x.name + "×" + x.qty; }).join("、");
    btn.textContent = names
      ? "销毁货物（将毁：" + names + "，撇清）"
      : "销毁货物（背包无货，不可选）";
  }

  function openCheck() {
    // 托管中 auto 下趟结算即自动缴罚金，不弹窗（否则闪现 1s）；手动模式 pending 常驻弹出
    if (!G.save || !(G.save.flags && G.save.flags.expose && G.save.flags.expose.pending) || autoOn()) return;
    ensureModal();
    updateDestroyBtn(); // 每次弹出刷新预演（背包可能已变）
    modalEl.style.display = "block";
  }

  function closeCheck() {
    if (modalEl) modalEl.style.display = "none";
  }

  function doResolve(choice) {
    var r = B.resolveCheck(choice);
    if (!r.ok) { G.emit("toast", { msg: r.reason }); return; }
    closeCheck();
    var msg = choice === "fine" ? "已缴罚金，执事满意离去"
      : choice === "destroy" ? "货物当众销毁，执事无奈离去"
      : "深炼盆藏入地窖，2 小时内不可炼化";
    G.emit("toast", { msg: msg });
    G.emit("money:change", null);
    render();
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不做增量/重建渲染；切入时 ui:tab 补一次 render。
  // openCheck 不门控：盘查弹窗是全局 overlay 且 O(1) 早退（无 pending 直接 return），
  // 需要在任何 tab 下兜底弹出/保持。
  function isActive() {
    var p = W.document && W.document.getElementById("panel-basin");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () {
    if (isActive()) render();
    openCheck(); // 兜底：pending 常驻期间（手动模式）保持弹窗
  });
  G.on("ui:tab", function (p) { if (p && p.id === "basin") render(); });
  G.on("basin:settled", function (list) {
    // v1.12 美术v5-1：结算涟漪+灵气迸发（纯 CSS；去类+强制回流重触发，托管高频结算同样逐次播放）
    var bb = body();
    if (bb && bb.classList) {
      bb.classList.remove("settle-burst");
      void bb.offsetWidth;
      bb.classList.add("settle-burst");
    }
    // 托管中自动放盆结算频繁：静音 toast（手动放盆照旧提示）
    if (!autoOn()) (list || []).forEach(function (x) {
      G.emit("toast", { msg: "深炼完成：" + W.TABLES.items[x.item].name + " ×" + x.qty });
    });
    render();
  });
  G.on("expose:check", openCheck); // 事件即时弹（tick 兜底同逻辑）
  G.on("expose:resolved", function () { closeCheck(); render(); });

  W.XGameBasinUI = { render: render, openCheck: openCheck, closeCheck: closeCheck };
});
