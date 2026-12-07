// 游戏内窗口框（v1.25 窗口/桌面体验）：无边框窗口下的自绘标题栏 + 关闭二选一弹窗 + 状态桥
// v1.26：标题栏增「状态小窗」按钮（show_mini 打开悬浮小窗）；小窗不再自动开；缩小=缩到系统托盘
// 零漂移红线：只读 G.save/G.settings，不改任何系统数值；仅 UI tick 调用（sim 不加载 ui/ 文件）。
// 双模式导出（G2）：浏览器 window.XGameChrome / node module.exports（smoke 复用）。
// Node 安全：所有 document 访问 guard W.document；buildStatus/closeDecision 为纯逻辑，smoke 可直测。
// 浏览器降级：window.pywebview 不存在（playwright/纯浏览器）时桥方法静默 no-op，标题栏仍可渲染/测试。
(function (root, factory) {
  var api = factory(root);
  if (typeof window !== "undefined") { root.XGameChrome = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var el = null;      // #titlebar
  var dlg = null;     // #close-modal 关闭弹窗
  var lastPush = 0;   // 状态推送节流
  var PUSH_MS = 3000; // 每 3s 推一次状态到托盘标题/小窗口（1Hz tick 内节流）

  // ---------- 纯逻辑（smoke 可测，无 DOM 依赖） ----------
  // 当前"点关闭"应执行的动作：ask（弹窗二选一）/ minimize（直接最小化）/ quit（直接关）
  function closeDecision() {
    var a = (G.settings && G.settings.closeAction) || "ask";
    return a;
  }

  // 任务栏状态载荷（只读）：title=主窗标题串，lines=小窗口行 [{k,v}]
  function buildStatus() {
    var s = G.save;
    if (!s) return null;
    var realm = "未知";
    try {
      realm = (W.XGameTopbar && typeof W.XGameTopbar.realmText === "function")
        ? W.XGameTopbar.realmText()
        : (s.player.realm + " " + s.player.layer + "层");
    } catch (e) { realm = s.player.realm + " " + s.player.layer + "层"; }
    var money = G.money.fmt(s.money);
    var daily = "-";
    try {
      if (W.XGameDaily) { var d = W.XGameDaily.state(); if (d) daily = d.claimable ? "可领" : "已领"; }
    } catch (e) { /* 未加载按 - 处理 */ }
    var autoOn = "关";
    try {
      if (W.XGameAuto) { var st = W.XGameAuto.state(); if (st && st.on) autoOn = "开"; }
    } catch (e) { /* 未加载按 关 处理 */ }
    // v1.25-fix 增 4 行（修为/突破/关卡/暴露）：全部只读 G.save / TABLES / 既有系统只读方法，
    // 不写存档、不调惰性建槽（暴露值直接读 flags.expose.val 而非 exposeInfo()）→ 纯展示零漂移
    //（sim 不加载 ui/ 文件，本函数仅浏览器 tick 与 smoke 调用）。
    var TB = W.TABLES || null;
    function realmIdx() {
      var i = -1;
      if (TB && TB.realm) TB.realm.forEach(function (r, k) { if (r.id === s.player.realm) i = k; });
      return i;
    }
    var cultPct = "-";
    var cultBar = -1; // -1=未知/异常不显进度条；0-100=修为占当前层百分比（满层=100）
    var realmBar = -1; // v1.29：当前层占该境总层百分比（layer/totalLayers），填小窗"境界"行中间
    try {
      if (TB && TB.realm) {
        var i0 = realmIdx();
        if (i0 >= 0) {
          var r0 = TB.realm[i0];
          realmBar = Math.max(0, Math.min(100, Math.floor((s.player.layer / (r0.layers || 1)) * 100)));
          if (s.player.layer < r0.layers) {
            var pct = Math.max(0, Math.min(100, Math.floor((s.player.cult / (r0.cultPer[s.player.layer - 1] || 1)) * 100)));
            cultPct = Math.min(99, pct) + "%";
            cultBar = pct;
          } else {
            cultPct = "满层";
            cultBar = 100;
          }
        }
      }
    } catch (e) { cultPct = "-"; cultBar = -1; }
    var brk = "-";
    var brkBar = -1; // v1.29：突破进度（丹 x/y %；可突破=100；已最高/未知=-1 不显条）
    try {
      if (W.XGameCultivate && W.XGameCultivate.canBreakthrough().ok) {
        brk = "可突破"; brkBar = 100;
      } else if (TB && TB.realm) {
        var i1 = realmIdx();
        var nxt = (i1 >= 0 && i1 < TB.realm.length - 1) ? TB.realm[i1 + 1] : null;
        if (nxt && nxt.enterPill) {
          var px = (s.inv[nxt.enterPill.item] || 0), py = (nxt.enterPill.qty || 1);
          brk = "丹 " + px + "/" + py;
          brkBar = Math.max(0, Math.min(100, Math.floor((px / py) * 100)));
        } else if (i1 < 0 || i1 >= TB.realm.length - 1) brk = "已最高";
      }
    } catch (e) { brk = "-"; brkBar = -1; }
    var stage = "-";
    try {
      stage = (s.flags && s.flags.conquered) ? "已通关" : (s.combat.ch + "-" + (s.combat.stage + 1));
    } catch (e) { stage = "-"; }
    var expose = "-";
    var exposeBar = -1; // v1.29：暴露威胁度（exv/exmax %），小窗"暴露"行中间进度条
    try {
      var exmax = (TB && TB.consts && TB.consts.expose) ? TB.consts.expose.max : 100;
      var exv = (s.flags && s.flags.expose && typeof s.flags.expose.val === "number") ? s.flags.expose.val : 0;
      expose = Math.min(exmax, Math.floor(exv)) + "/" + exmax;
      exposeBar = Math.max(0, Math.min(100, Math.floor((exv / (exmax || 1)) * 100)));
    } catch (e) { expose = "-"; exposeBar = -1; }
    var title = "深炼盆 · " + realm + " · 灵石 " + money;
    var lines = [
      { k: "境界", v: realm, bar: realmBar },
      { k: "修为", v: cultPct, bar: cultBar },
      { k: "突破", v: brk, bar: brkBar },
      { k: "关卡", v: stage },
      { k: "暴露", v: expose, bar: exposeBar },
      { k: "灵石", v: money },
      { k: "每日", v: daily },
      { k: "托管", v: autoOn }
    ];
    return { title: title, lines: lines };
  }

  // ---------- 标题栏 DOM（无边框窗口自绘框，drag 区 + 三按钮） ----------
  function ensure() {
    if (el || !W.document || !W.document.body) return;
    el = W.document.createElement("div");
    el.id = "titlebar";
    el.innerHTML =
      '<span class="tb-brand2" aria-hidden="true">深炼盆</span>' +
      '<span class="tb-ver" id="tb-ver"></span>' +
      '<span class="tb-btns">' +
      '<button class="tb-btn tb-mini" id="tb-mini" title="打开状态小窗口（悬浮显示进度）" aria-label="状态小窗">状态小窗</button>' +
      '<button class="tb-btn" id="tb-min" title="最小化到托盘" aria-label="最小化到托盘">&#8211;</button>' +
      '<button class="tb-btn" id="tb-max" title="最大化/还原" aria-label="最大化">&#9633;</button>' +
      '<button class="tb-btn tb-close" id="tb-close" title="关闭" aria-label="关闭">&#10005;</button>' +
      "</span>";
    W.document.body.insertBefore(el, W.document.body.firstChild);
    var ver = el.querySelector("#tb-ver");
    try {
      var info = G.saveInfo();
      if (info) ver.textContent = "v" + info.version;
    } catch (e) { /* 版本号显示可选 */ }
    el.querySelector("#tb-mini").addEventListener("click", onMini);
    el.querySelector("#tb-min").addEventListener("click", onMin);
    el.querySelector("#tb-max").addEventListener("click", onMax);
    el.querySelector("#tb-close").addEventListener("click", onClose);
  }

  // 桥句柄：pywebview 注入的 window.pywebview.api（exe 内有，浏览器无）
  function api() {
    return (W.window && W.window.pywebview && W.window.pywebview.api) ? W.window.pywebview.api : null;
  }

  function onMin() { var a = api(); if (a && a.minimize_main) a.minimize_main(); }
  function onMax() { var a = api(); if (a && a.maximize_toggle) a.maximize_toggle(); }
  function onMini() { var a = api(); if (a && a.show_mini) a.show_mini(); }

  // 最大化态图标切换（resize 启发式：贴满可用区域即视为最大化）
  function trackMax() {
    if (!el || !W.document || !W.window) return;
    var b = el.querySelector("#tb-max");
    if (!b) return;
    var maxed = (W.window.innerWidth >= W.document.documentElement.clientWidth - 2) &&
      (W.window.innerHeight >= W.document.documentElement.clientHeight - 2);
    b.innerHTML = maxed ? "&#8630;" : "&#9633;"; // 还原↔最大化
    b.title = maxed ? "还原" : "最大化";
  }

  // ---------- 关闭二选一 ----------
  function ensureDlg() {
    if (dlg || !W.document || !W.document.body) return;
    dlg = W.document.createElement("div");
    dlg.id = "close-modal";
    dlg.innerHTML =
      '<div class="close-mask"></div>' +
      '<div class="close-box"><h3>关闭窗口</h3>' +
      '<div class="close-tip">游戏可缩小到系统托盘后台继续修炼（离线照常结算，不会掉进度；左键托盘图标随时唤回）</div>' +
      '<div class="close-opts">' +
      '<label class="close-opt"><input type="radio" name="ca" value="minimize" checked><span>缩小到后台（托盘图标，后台继续修炼）</span></label>' +
      '<label class="close-opt"><input type="radio" name="ca" value="quit"><span>关闭游戏</span></label>' +
      '</div>' +
      '<label class="close-remember"><input type="checkbox" id="close-remember">不再询问，记住本次选择</label>' +
      '<div class="close-btns"><button class="btn" id="close-ok">确定</button>' +
      '<button class="btn ghost" id="close-cancel">取消</button></div></div>';
    W.document.body.appendChild(dlg);
    dlg.querySelector("#close-ok").addEventListener("click", onDlgOk);
    dlg.querySelector("#close-cancel").addEventListener("click", hideDlg);
    dlg.querySelector(".close-mask").addEventListener("click", hideDlg);
  }

  function chosenAction() {
    if (!dlg) return "minimize";
    var r = dlg.querySelector('input[name="ca"]:checked');
    return r ? r.value : "minimize";
  }
  function rememberChecked() {
    if (!dlg) return false;
    var c = dlg.querySelector("#close-remember");
    return c ? !!c.checked : false;
  }

  function doMinimize() { var a = api(); if (a && a.minimize_main) a.minimize_main(); }
  function doQuit() {
    try { if (G.saveNow) G.saveNow(); } catch (e) { /* 关闭前尽力存一次 */ }
    var a = api();
    if (a && a.quit) a.quit();
    else { try { if (W.window) W.window.close(); } catch (e) { /* 浏览器降级 */ } }
  }

  function onClose() {
    var act = closeDecision();
    if (act === "minimize") { doMinimize(); return; }
    if (act === "quit") { doQuit(); return; }
    ensureDlg();
    dlg.style.display = "block";
  }

  function onDlgOk() {
    var act = chosenAction();
    if (rememberChecked()) {
      try { G.setSettings({ closeAction: act }); } catch (e) { /* 记住失败不阻断关闭 */ }
    }
    hideDlg();
    if (act === "quit") doQuit(); else doMinimize();
  }
  function hideDlg() { if (dlg) dlg.style.display = "none"; }

  // ---------- 状态桥（tick 节流推送，只读）----------
  // v1.26：小窗不再随游戏自动打开（原 syncMini 已删）——改由游戏页「状态小窗」按钮或托盘右键菜单显式打开。
  // lines 恒下发：小窗打开时保持刷新（关闭时 evaluate_js 目标不可见无副作用，Python 侧亦有保护）。
  function pushStatus() {
    var a = api();
    if (!a || typeof a.pushStatus !== "function" || !G.save) return;
    var now = Date.now();
    if (now - lastPush < PUSH_MS) return;
    lastPush = now;
    var p = buildStatus();
    if (!p) return;
    var st = G.settings;
    var payload = {
      title: (st && st.titleStatus) ? p.title : "深炼盆",
      lines: p.lines
    };
    try { a.pushStatus(payload); } catch (e) { /* 桥不可用则跳过 */ }
  }

  function render() { ensure(); trackMax(); pushStatus(); }

  var apiObj = {
    render: render,
    buildStatus: buildStatus,     // 纯逻辑：smoke/E2E 直测
    closeDecision: closeDecision, // 纯逻辑：smoke/E2E 直测
    onClose: onClose,             // E2E：程序化触发关闭流程
    hideDlg: hideDlg,
    _internal: { chosenAction: chosenAction, rememberChecked: rememberChecked, api: api }
  };

  if (G.on) {
    G.on("tick", render);
  }
  if (W.window && W.window.addEventListener) {
    W.window.addEventListener("resize", trackMax);
  }
  return apiObj;
});
