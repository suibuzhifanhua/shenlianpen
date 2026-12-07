// 顶栏 UI：境界 / 灵石 / 灵米 / 贡献（只读 state，订阅事件总线，契约 §4）
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;

  // 盆形 SVG logo（金线盆 + 灵液 + 紫气升腾，零外部图片）
  var LOGO =
    '<span class="tb-logo" aria-hidden="true">' +
    '<svg viewBox="0 0 48 48" width="30" height="30">' +
    '<path d="M8 20 H40 C40 31 33 38 24 38 C15 38 8 31 8 20 Z" fill="rgba(184,134,11,0.08)" stroke="#b8860b" stroke-width="2.4"/>' +
    '<path d="M11.5 24 C17 27 31 27 36.5 24" fill="none" stroke="#2e7d32" stroke-width="2" opacity="0.75"/>' +
    '<path d="M18 14 C16.5 11 18.5 8.5 17.5 5" fill="none" stroke="#7b1fa2" stroke-width="1.6" opacity="0.55" stroke-linecap="round"/>' +
    '<path d="M30 14 C28.5 11 30.5 8.5 29.5 5" fill="none" stroke="#7b1fa2" stroke-width="1.6" opacity="0.4" stroke-linecap="round"/>' +
    "</svg></span>" +
    '<span class="tb-brand">深炼盆</span>';

  function realmText() {
    var s = G.save;
    var r = (W.TABLES.realm || []).find(function (x) { return x.id === s.player.realm; }) || {};
    return (r.name || s.player.realm) + " " + s.player.layer + "层";
  }

  // 称号（v1.7 图鉴派生）：无 codex 模块时不显示（旧档/测试容错）
  function titleText() {
    try {
      if (W.XGameCodex && G.save) return W.XGameCodex.titles().current;
    } catch (e) { /* 未加载按无处理 */ }
    return "";
  }

  // 托管态（tick 1Hz 刷新按钮，不新增事件，契约事件清单冻结）
  function autoOn() {
    try {
      if (W.XGameAuto && G.save) {
        var st = W.XGameAuto.state();
        if (st && st.on) return " on";
      }
    } catch (e) { /* 未加载时按关处理 */ }
    return "";
  }

  // 每日礼 chip（v1.11 玩法B）：可领=红点脉冲；点击即领（toast 播报），已领置灰（tick 1Hz 刷新跨日）
  // v1.36 改为静态骨架节点（见 ensure/render），chip 组装函数不再需要

  // ---------- v1.10 首开命名（新档 name=null → 弹命名流程；确定/跳过都落值防重弹） ----------
  var nameEl = null;
  var nameOpen = false;
  function ensureNameModal() {
    if (nameEl || !W.document) return;
    nameEl = W.document.createElement("div");
    nameEl.id = "name-modal";
    nameEl.innerHTML =
      '<div class="name-mask"></div>' +
      '<div class="name-box"><h3>修行者命名</h3>' +
      '<div class="sub name-tip">此号只有一位角色，取个名号吧（1~12 字）</div>' +
      '<input type="text" id="name-input" class="name-input" maxlength="12" placeholder="如：青蘅" />' +
      '<div class="sub name-err" id="name-err"></div>' +
      '<div class="name-btns">' +
      '<button class="btn" id="name-ok">确定</button>' +
      '<button class="btn ghost" id="name-skip">跳过（无名散修）</button>' +
      "</div></div>";
    W.document.body.appendChild(nameEl);
    nameEl.querySelector("#name-ok").addEventListener("click", doName);
    nameEl.querySelector("#name-skip").addEventListener("click", function () {
      G.setName("无名散修");
      closeName();
    });
    nameEl.querySelector("#name-input").addEventListener("keydown", function (e) {
      if (e.key === "Enter") doName();
    });
  }
  function doName() {
    if (!nameEl) return;
    var r = G.setName(nameEl.querySelector("#name-input").value);
    if (!r.ok) { nameEl.querySelector("#name-err").textContent = r.reason || "命名失败"; return; }
    closeName();
  }
  function closeName() {
    nameOpen = false;
    if (nameEl) nameEl.style.display = "none";
  }
  function maybeOpenName() {
    if (nameOpen || !W.document || !G.save || G.save.player.name) return;
    ensureNameModal();
    var inp = nameEl.querySelector("#name-input");
    if (inp) { inp.value = ""; inp.focus(); }
    var err = nameEl.querySelector("#name-err");
    if (err) err.textContent = "";
    nameEl.style.display = "block";
    nameOpen = true;
  }

  // ---------- v1.19 T2 离线结算面板（offline:settled 且 offlineEff 存在=真实离线期，才弹一次） ----------
  // ensure-once 弹窗（仿命名流程）：时长 / 净产出 / 80% 折算回扣；O2 改为按收益分档自动收起
  // （正收益 20s / 无收益 8s，点击遮罩/按钮关闭照旧）；夜访扣除行仅 report.invasion 存在时显示。
  var offEl = null;
  function offDur(ms) {
    ms = Math.max(0, ms | 0);
    var h = Math.floor(ms / 3600e3), m = Math.floor((ms % 3600e3) / 60e3);
    return h > 0 ? h + " 小时 " + m + " 分" : (m > 0 ? m + " 分钟" : "不足 1 分钟");
  }
  function ensureOfflineModal() {
    if (offEl || !W.document) return;
    offEl = W.document.createElement("div");
    offEl.id = "offline-modal";
    offEl.innerHTML =
      '<div class="offline-mask"></div>' +
      '<div class="offline-box"><h3>离线结算</h3>' +
      '<div class="offline-lines" id="offline-lines"></div>' +
      '<div class="sub offline-note">离线奖励按相同时长在线奖励的 80% 折算发放（短时离开不足 10 分钟不折算）</div>' +
      '<div class="offline-btns"><button class="btn" id="offline-ok">收下</button></div></div>';
    W.document.body.appendChild(offEl);
    offEl.querySelector("#offline-ok").addEventListener("click", closeOffline);
    offEl.querySelector(".offline-mask").addEventListener("click", closeOffline);
  }
  function closeOffline() {
    if (offEl) offEl.style.display = "none";
  }
  function showOffline(p) {
    if (!p || !p.offlineEff || !W.document) return;
    var e = p.offlineEff;
    ensureOfflineModal();
    // v1.20 ID-02：超 12h 上限溢出提示（report.capped 存在才显示；静态行无动画，1Hz 区无关）
    var capLine = "";
    if (p.capped) {
      var overMs = Math.max(0, p.capped.raw - p.capped.cap);
      capLine = '<div class="offline-line"><span>超出 ' + Math.round(p.capped.cap / 3600e3) + ' 小时上限</span><b>另有 ' + offDur(overMs) + ' 未计入</b></div>';
    }
    // O2 心魔夜访扣除行：report.invasion={money} 仅 core.js:481 在 invHeld>0 时写入，红字明细（内联样式，不动 css/main.css）
    var invLine = "";
    if (p.invasion && p.invasion.money > 0) {
      invLine = '<div class="offline-line"><span style="color:#c0392b">心魔夜访扣除</span><b style="color:#c0392b">−' + G.money.fmt(p.invasion.money) + "</b></div>";
    }
    offEl.querySelector("#offline-lines").innerHTML =
      '<div class="offline-line"><span>离线时长</span><b>' + offDur(p.elapsed) + "</b></div>" +
      capLine +
      '<div class="offline-line"><span>离线净产出</span><b>' + G.money.fmt(e.income) + " 灵石</b></div>" +
      '<div class="offline-line"><span>按 80% 折算</span><b>实得 ' + G.money.fmt(e.income - e.cut) + " · 折回 " + G.money.fmt(e.cut) + "</b></div>" +
      invLine;
    offEl.style.display = "block";
    clearTimeout(offEl._timer);
    // O2：有正收益（offlineEff.income>0）延长到 20s 让玩家看清明细；无收益维持 8s 防挡操作
    offEl._timer = setTimeout(closeOffline, e.income > 0 ? 20000 : 8000);
  }

  var lastMoney = ""; // 灵石跳动脉冲（v1.8 美术v3：数值变化时 b 节点带 pulse 类）
  // v1.36 静态骨架重构：LOGO/按钮/监听 ensure-once（同 chrome.js 惯例），render 只更新动态值
  // （textContent / 显示隐藏 / class 切换），绝不重建节点——1Hz tick 不再整栏 innerHTML。
  var tbEl = null; // #topbar

  function ensure() {
    if (tbEl || !W.document) return;
    tbEl = W.document.getElementById("topbar");
    if (!tbEl) return;
    tbEl.innerHTML =
      LOGO +
      '<span class="tb-item pname" title="修行者" id="tb-pname"></span>' +
      '<span class="tb-item realm">境界 <b id="tb-realm"></b></span>' +
      '<span class="tb-item title" title="称号" style="display:none" id="tb-title"></span>' +
      '<span class="tb-item money">灵石 <b id="tb-money"></b></span>' +
      '<button class="tb-item daily-btn" id="daily-btn" style="display:none">每日<i class="daily-dot" style="display:none"></i></button>' +
      '<span class="tb-item grotto" style="display:none" id="tb-grotto"></span>' +
      '<span class="tb-item">灵米 <b id="tb-rice"></b></span>' +
      '<span class="tb-item">贡献 <b id="tb-contrib"></b></span>' +
      '<button class="btn auto-btn" id="auto-btn">托管<span class="auto-dot"></span></button>' +
      '<button class="btn inv-btn" id="inv-btn">背包</button>' +
      '<button class="btn set-btn" id="set-btn">设置<span class="save-dot" id="save-dot"></span></button>';
    tbEl.querySelector("#auto-btn").addEventListener("click", function () {
      if (W.XGameAutoUI) W.XGameAutoUI.open();
    });
    tbEl.querySelector("#inv-btn").addEventListener("click", function () {
      if (W.XGameInventory) W.XGameInventory.open();
    });
    tbEl.querySelector("#set-btn").addEventListener("click", function () {
      if (W.XGameSettingsUI) W.XGameSettingsUI.open();
    });
    tbEl.querySelector("#daily-btn").addEventListener("click", function () {
      if (W.XGameDaily) {
        var r = W.XGameDaily.claim();
        G.emit("toast", { msg: r.ok ? "每日礼：" + G.money.fmt(r.reward.money) + " 灵石 + 残丹 ×" + r.reward.waste : r.reason });
      }
    });
  }

  // v1.36 saveInfo 降频：core.saveInfo 内含 JSON.stringify(S) 全量序列化（bytes 字段），
  // topbar 只用 lastT（存档金点）与 autosaveSec（点 title），缓存 5s 取一次，不再 1Hz 全量 stringify。
  var infoCache = { lastT: 0, autosaveSec: 0 };
  var infoAt = 0;
  var INFO_MS = 5000;
  function saveInfoLite() {
    var now = Date.now();
    if (now - infoAt >= INFO_MS) {
      infoAt = now;
      try {
        var info = G.saveInfo();
        infoCache.lastT = info.lastT;
        infoCache.autosaveSec = info.autosaveSec;
      } catch (e) { /* 缓存沿用上次值 */ }
    }
    return infoCache;
  }

  function render() {
    if (!W.document || !G.save) return;
    ensure();
    if (!tbEl) return;
    var s = G.save;
    var info = saveInfoLite();
    // 境界主题（v1.8 美术v3）：body[data-realm] → CSS --realm 变量驱动全界面 accent
    W.document.body.setAttribute("data-realm", s.player.realm);
    var mt = G.money.fmt(s.money);
    tbEl.querySelector("#tb-pname").textContent = s.player.name || "无名散修";
    tbEl.querySelector("#tb-realm").textContent = realmText();
    var tt = titleText();
    var tc = tbEl.querySelector("#tb-title");
    if (tt) { tc.style.display = ""; tc.textContent = "『" + tt + "』"; }
    else tc.style.display = "none";
    var mb = tbEl.querySelector("#tb-money");
    mb.textContent = mt;
    if (mt !== lastMoney) {
      mb.classList.remove("pulse");
      void mb.offsetWidth; // 同节点重触发脉冲动画（对齐改前重建节点即重播的行为）
      mb.classList.add("pulse");
      lastMoney = mt;
    } else {
      mb.classList.remove("pulse");
    }
    // 每日礼 chip：可领=红点脉冲 + 金字；已领置灰（按钮节点静态，仅切 class/title/红点显隐）
    var db = tbEl.querySelector("#daily-btn");
    var d = null;
    try { if (W.XGameDaily && G.save) d = W.XGameDaily.state(); } catch (e) { d = null; }
    if (d) {
      db.style.display = "";
      db.classList.toggle("claimable", !!d.claimable);
      db.title = d.claimable
        ? "每日礼可领：" + G.money.fmt(d.reward.money) + " 灵石 + 残丹 ×" + d.reward.waste
        : "今日已领，明日再来";
      db.querySelector(".daily-dot").style.display = d.claimable ? "" : "none";
    } else {
      db.style.display = "none";
    }
    // 洞天 chip：生效中显示名称+剩余时间，否则隐藏（节点静态，1Hz 刷新自然过期）
    var g = null;
    try { if (W.XGameGrotto && G.save) g = W.XGameGrotto.active(); } catch (e) { g = null; }
    var gc = tbEl.querySelector("#tb-grotto");
    if (g) {
      var h = Math.floor(g.leftMs / 3600e3), m = Math.floor((g.leftMs % 3600e3) / 60e3);
      gc.style.display = "";
      gc.title = "洞天福地：" + g.name + "（" + g.desc + "，6 小时）";
      gc.textContent = "洞天·" + g.name + " " + (h > 0 ? h + "时" : m + "分");
    } else {
      gc.style.display = "none";
    }
    tbEl.querySelector("#tb-rice").textContent = s.inv["f_rice"] || 0;
    tbEl.querySelector("#tb-contrib").textContent = s.sect.contrib;
    tbEl.querySelector("#auto-btn").classList.toggle("on", autoOn() !== "");
    var sd = tbEl.querySelector("#save-dot"); // v1.9：5s 内有落盘=金点，否则灰点；title 带存盘间隔
    sd.className = "save-dot" + (info.lastT && (Date.now() - info.lastT) < 5000 ? " fresh" : "");
    sd.title = "自动存档：每 " + info.autosaveSec + "s";
    maybeOpenName(); // v1.10：新档未命名时弹出命名流程（1Hz tick 自然重试）
  }

  // 突破庆典（v1.8 美术v3）：大境界突破（breakthrough=true）全屏金闪+境界名
  function celebrate(realmId) {
    var doc = W.document;
    if (!doc) return;
    var dm = doc.getElementById("dancheng-modal");
    if (dm && dm.style.display === "block") return; // v1.51：丹成弹窗已开→它接管突破庆典，不同屏双显
    var r = (W.TABLES.realm || []).find(function (x) { return x.id === realmId; }) || {};
    var d = doc.getElementById("celebrate");
    if (!d) { d = doc.createElement("div"); d.id = "celebrate"; doc.body.appendChild(d); }
    d.textContent = "突破 · " + (r.name || realmId);
    d.classList.remove("show");
    void d.offsetWidth; // 重启动画
    d.classList.add("show");
  }

  // 只订阅 UI 事件（契约：事件=UI 通知）
  // v1.36：money:change 加 rAF 去抖——settle 批量买入连发 20+ 次，同一帧合并为一次重绘
  var moneyRafPending = false;
  G.on("money:change", function () {
    if (moneyRafPending) return;
    moneyRafPending = true;
    var raf = W.requestAnimationFrame || function (f) { W.setTimeout(f, 16); };
    raf(function () {
      moneyRafPending = false;
      render();
    });
  });
  G.on("offline:settled", function (p) { showOffline(p); }); // v1.19 T2：离线结算面板（offlineEff 存在才弹）
  G.on("realm:up", function (p) {
    render();
    if (p && p.breakthrough) celebrate(p.realm);
  });
  G.on("tick", render);
  // O2 toast 栈式：#toast 复用为栈容器（运行时改内联样式，css/main.css 与 index.html 均不动），
  // 最多 3 条同时堆叠，新条追加在栈底（即原单槽的视觉位置，屏幕中部偏上），栈满最旧先出；
  // 每条独立计时：成功 2.5s，失败类文案（含「不足/失败/无法/拒绝」）4s 且红边红底区分。
  // 条目样式走一次性 <style> 注入（并行批次约束禁改 css/main.css，注入只做一次零重复）。
  var toastCssDone = false;
  function ensureToastStyle() {
    if (toastCssDone || !W.document.head) return;
    toastCssDone = true;
    var st = W.document.createElement("style");
    st.textContent =
      ".toast-item{background:rgba(44,38,32,0.9);color:#fff;font-size:13px;padding:8px 16px;border-radius:6px;transition:opacity .25s;}" +
      ".toast-item.fail{background:rgba(88,26,26,0.92);border:1px solid #c0392b;}" +
      ".toast-item.hide{opacity:0;}";
    W.document.head.appendChild(st);
  }
  var TOAST_MAX = 3;
  function toastIsFail(msg) {
    return /不足|失败|无法|拒绝/.test(String(msg || ""));
  }
  G.on("toast", function (p) {
    if (!p || !W.document) return;
    var t = W.document.getElementById("toast");
    if (!t) return;
    ensureToastStyle();
    // 单槽改栈容器：原 #toast 的底/内边距转到条目上，容器只保留定位与纵向排列
    t.style.background = "none";
    t.style.padding = "0";
    t.style.display = "flex";
    t.style.flexDirection = "column";
    t.style.alignItems = "center";
    t.style.gap = "6px";
    while (t.children.length >= TOAST_MAX) t.removeChild(t.firstChild); // 栈满最旧先出（立即移除不淡出）
    var fail = toastIsFail(p.msg);
    var item = W.document.createElement("div");
    item.className = "toast-item" + (fail ? " fail" : "");
    item.textContent = p.msg || ""; // toast 文案内容照旧，不改语义
    t.appendChild(item);
    t.style.display = "flex";
    setTimeout(function () {
      item.classList.add("hide"); // 淡出 250ms 后摘除
      setTimeout(function () {
        if (item.parentNode) item.parentNode.removeChild(item);
        if (!t.children.length) t.style.display = "none"; // 栈空恢复隐藏（css 默认态）
      }, 260);
    }, fail ? 4000 : 2500);
  });

  W.XGameTopbar = { render: render, realmText: realmText };
});
