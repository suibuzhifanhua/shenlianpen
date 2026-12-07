// 主 Tab UI：九页切换（B0 为占位面板，B1+ 各系统注入真实内容；v1.3 加灵田/流水；v1.7 加图鉴）
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  // v1.33 顺序=玩家实际解锁/开启顺序（consts.unlock 档位升序，同档保持原相对序）；日志恒末位（用户拍板）
  // 档位：qi1 深炼/修炼/坊市/斗法 → qi4 炼丹 → qi6 战斗/装备/炼体/灵兽/轮回 → qi8 宗门 → 筑基 灵田/分身 → 筑基3 流水 → 金丹 图鉴；日志恒解锁排最后
  // v1.21 每 tab 加 intro（是什么+玩家决策+关键数字，≤3 句），init 注入 panel-intro 块
  var TABS = [
    { id: "basin", name: "深炼", note: "", intro: "盆里放料，按时间自动产出残丹与资源；放什么、何时收由你定。升级花盆扩容，盆速受炼体 / 道场 / 闭关加成。" },
    { id: "cultivate", name: "修炼", note: "", intro: "吃修为升境界，大境界突破要渡天劫。冲脉短时加速，道心天赋与境界加成决定成长斜率；当前境界是全游戏解锁的门槛。" },
    { id: "market", name: "市场", note: "", intro: "买卖资源换灵石。可购物买价 ≈ 卖价 ×1.1（买高卖低），套利无利可图；价格随 6 小时正弦波动，关键料靠这里流转。" },
    { id: "dufa", name: "斗法", note: "", intro: "牌类 Roguelike：起始卡组 13-14 张（三流派）、每回合 3 灵气，护体挡伤、敌意图全透明。不设门槛，炼气即开。每日仅首胜为赐福局（修为+灵石全额），当日再胜仅道行 XP。" },
    { id: "alchemy", name: "炼丹", note: "", intro: "选丹方投料，按成功率开炉炼丹。炸炉返 30% 材料并得残丹，连炸 5 炉必成一炉；成功率受丹心 / 道场 / 转世加成。" },
    { id: "combat", name: "战斗", note: "", intro: "3 回合自动演武破关，头目掉落装备与灵兽。喂傀儡、布阵提战力；通关后去「轮回」页飞升转世。炼气 6 层解锁。" },
    { id: "equipment", name: "装备", note: "", intro: "飞剑 / 道袍 / 护盾三槽，装备掉落自各章头目。穿上换属性，刻禁制花修为 + 丹升层（卸下重刻归零）。与战斗同档，炼气 6 层解锁。" },
    { id: "body", name: "炼体", note: "", intro: "炼体强自身：每级提升战斗总伤与减伤（转世清零）；圆满后可超脱为玉身 / 仙身，永久强化。加成进战斗演武，与战斗同档，炼气 6 层解锁。" },
    { id: "beast", name: "灵兽", note: "", intro: "破 1-5/2-5/3-5 头目掉蛋，孵化后随行给修为 / 盆速 / 战斗光环，喂残丹升阶。与战斗同档，炼气 6 层解锁。" },
    { id: "reborn", name: "轮回", note: "", intro: "通关后飞升转世，永久加成随世数累积；每世得道心点悟天赋，道场供道攒道韵升跨世遗泽。终局玩法，炼气 6 层解锁。" },
    { id: "sect", name: "宗门", note: "", intro: "晋升宗门换贡献与宝库兑换，悬赏交付材料换贡献。暴露值满 100 触发盘查（罚金或藏盆停摆）。炼气 8 层解锁。" },
    { id: "field", name: "灵田", note: "", intro: "种灵材，按田块轮转产出；高阶单源料（揽星草等）只在这里产。灵田升级扩容田块。筑基解锁。" },
    { id: "wuxing", name: "分身", note: "", intro: "五行分身自动产本系草料供炼丹（真正的第二条挂机线，离线也产）。每只 0-6 级，升阶投喂本系草料 = 自产自喂养成环。筑基解锁。" },
    { id: "flow", name: "流水", note: "", intro: "只读账本：记录每笔灵石 / 资源进出的来源与去向。查哪里漏了、哪块最赚。筑基 3 层解锁。" },
    { id: "codex", name: "图鉴", note: "", intro: "自动收录炼过的丹 / 境界 / 装备 / 作物，集齐点亮功业碑得称号。判定事件驱动 + 幂等，跨世保留。金丹解锁。" },
    { id: "log", name: "日志", note: "", intro: "近 300 条关键事件流水（操作 / 奖励 / 进阶 / 异常），按系统域与类别筛选；老条目归「系统」。恒解锁，恒排最后。" }
  ];

  // v1.9 批次M：玩法阶梯解锁（表=consts.unlock，UI 层门槛，系统层不锁）
  // 锁定面板 = 遮罩层盖住 body（系统 UI 照常渲染在遮罩下，解锁瞬间零初始化成本）；
  // realm:up 时刷新全部遮罩，新解锁的玩法发 toast（含玩法 tip 教学）

  function lockCardHtml(id) {
    var info = G.unlockInfo(id);
    return '<div class="lock-ov" id="lock-' + id + '">' +
      '<div class="lock-card">' +
      '<div class="lock-name">' + info.name + "</div>" +
      '<div class="lock-need">' + (info.needText ? "解锁条件：" + info.needText : "未开放") + "</div>" +
      '<div class="sub lock-cur">当前境界：' + (info.curText || "-") + "</div>" +
      (info.tip ? '<div class="sub lock-tip">' + info.tip + "</div>" : "") +
      "</div></div>";
  }

  function refreshLocks() {
    if (!W.document) return;
    TABS.forEach(function (t) {
      var ov = W.document.getElementById("lock-" + t.id);
      if (!ov) return;
      var unlocked = G.unlocked(t.id);
      ov.style.display = unlocked ? "none" : "block";
      if (!unlocked) {
        // 遮罩可见时同步条件卡文案（当前境界随突破增长）
        var info = G.unlockInfo(t.id);
        var cur = ov.querySelector(".lock-cur");
        if (cur) cur.textContent = "当前境界：" + (info.curText || "-");
      }
      var btn = W.document.querySelector('.tabs button[data-tab="' + t.id + '"]');
      if (btn) btn.classList.toggle("locked", !unlocked);
    });
  }

  // v1.52 UX 批：解锁浮条（原 2.5s toast 错过即无 → 右下可点击浮条，队列逐条、30s 自动过）
  var unlockQueue = [];
  var unlockTimer = null;
  function ensureUnlockBar() {
    if (W.document.getElementById("unlock-bar") || !W.document) return;
    var b = W.document.createElement("div");
    b.id = "unlock-bar";
    b.style.display = "none";
    b.innerHTML =
      '<div class="ub-text"></div>' +
      '<div class="ub-btns">' +
      '<button class="btn" data-ub="go">去看看</button>' +
      '<button class="btn ghost" data-ub="ok">知道了</button>' +
      "</div>";
    W.document.body.appendChild(b);
    b.addEventListener("click", function (e) {
      var t = e.target;
      var act = t.getAttribute && t.getAttribute("data-ub");
      if (!act) return;
      if (act === "go") {
        var top = unlockQueue.shift();
        if (top) activate(top.id); // 点击直达刚解锁的玩法页
        showUnlock();
      } else {
        unlockQueue.shift();
        showUnlock();
      }
    });
  }
  function showUnlock() {
    ensureUnlockBar();
    var b = W.document.getElementById("unlock-bar");
    if (!b) return;
    clearTimeout(unlockTimer);
    if (!unlockQueue.length) { b.style.display = "none"; return; }
    var top = unlockQueue[0];
    b.querySelector(".ub-text").textContent = "新玩法解锁：" + top.name + (top.tip ? "——" + top.tip : "");
    b.style.display = "flex";
    // 每条 30s 自动过（「知道了」=提前过，与超时同路径）
    unlockTimer = setTimeout(function () {
      unlockQueue.shift();
      showUnlock();
    }, 30000);
  }

  function init() {
    var nav = W.document.getElementById("tabs");
    var main = W.document.getElementById("panels");
    if (!nav || !main) return;

    TABS.forEach(function (t, i) {
      var b = W.document.createElement("button");
      b.textContent = t.name;
      b.dataset.tab = t.id;
      b.className = i === 0 ? "active" : "";
      b.addEventListener("click", function () { activate(t.id); });
      nav.appendChild(b);

      var p = W.document.createElement("section");
      p.className = "panel" + (i === 0 ? " active" : "");
      p.id = "panel-" + t.id;
      p.style.position = "relative";
      // v1.21 统一建面板：body id = t.id + "-body"（各 renderer 只写子节点）；
      // intro 注入 body div 上方 = init 时静态 DOM，1Hz tick 只重建 #X-body 子节点，不触及介绍块
      p.innerHTML = "<h2>" + t.name + "</h2>" +
        (t.intro ? '<div class="panel-intro">' + t.intro + "</div>" : "") +
        "<div id='" + t.id + "-body'></div>" + lockCardHtml(t.id);
      main.appendChild(p);
    });
    refreshLocks();
    // 突破/升层后重判解锁：新解锁玩法 toast 提示（含玩法教学 tip）
    G.on("realm:up", function () {
      var newly = [];
      TABS.forEach(function (t) { if (G.unlocked(t.id)) newly.push(t.id); });
      // 与上一次的解锁集合比较需要快照：用 dataset 记在 nav 上（DOM 态，不污染存档）
      var prev = (nav.dataset.unlocked || "").split(",");
      newly.forEach(function (id) {
        if (prev.indexOf(id) < 0) {
          var info = G.unlockInfo(id);
          // v1.52：2.5s toast 改右下可点击浮条（错过不再丢失；「去看看」直达该玩法页）
          unlockQueue.push({ id: id, name: info.name, tip: info.tip || "" });
        }
      });
      showUnlock();
      nav.dataset.unlocked = newly.join(",");
      refreshLocks();
    });
    (function () {
      var list = [];
      TABS.forEach(function (t) { if (G.unlocked(t.id)) list.push(t.id); });
      nav.dataset.unlocked = list.join(",");
    })();
  }

  function activate(id) {
    W.document.querySelectorAll(".tabs button").forEach(function (b) {
      b.className = (b.dataset.tab === id ? "active" : "") + (G.unlocked(id) ? "" : " locked");
    });
    W.document.querySelectorAll(".panel").forEach(function (p) {
      p.className = p.id === "panel-" + id ? "panel active" : "panel";
    });
    refreshLocks();
    // 通知业务模块当前页（B1+ 用）；锁定与否不影响系统 UI 渲染（遮罩层负责视觉拦截）
    G.emit("ui:tab", { id: id });
  }

  W.XGameTabs = { init: init, activate: activate, refreshLocks: refreshLocks, TABS: TABS };
});
