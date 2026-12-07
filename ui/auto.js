// 托管弹窗 UI：总开关 + 24 子开关（5 分组，v1.32 扩覆盖 / v1.35 +傀儡/买料 / v1.37 +灵米/拍卖/冲脉 /
//   v1.40 +巡猎 hunt 默认关）
//   + 3 数值参数面板
//   + v1.35 六类策略拨盘 + v1.40 第 7 拨盘 hdMode（心魔印策略，A.POLICIES 同源，表驱动渲染零 UI 改动）
// 不新增事件（契约事件清单已冻结）：按钮态与勾选态靠 tick 1Hz 刷新
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var A = W.XGameAuto;
  var el = null;
  var open = false;

  // v1.37 分组：[组名, [[key, 名称, 说明], ...]]（23 行 = 原 8 + v1.32 新 10 + v1.35 新 2 + v1.37 新 3）
  var GROUPS = [
    ["生产与商业", [
      ["alchemy", "自动炼丹", "有材料自动开炉，优先炼下境界突破丹"],
      ["basin", "自动深炼", "空槽自动放入最高品阶可炼物品"],
      ["market", "自动坊市", "自动卖货，自动囤残丹（按底金/囤积上限参数）"],
      ["auction", "自动拍卖", "高价余量（卖价上千）自动挂拍卖行：挂价卖价 1.3 倍，到期退件回包照常直卖"],
      ["buyMat", "材料自动购买", "下境界突破丹缺料自动按丹方补买（留底金；经济优先时停）"],
      ["sellSurplus", "超需求卖余量", "囤料只留一批丹方料+突破丹+炼化/炉料，超出部分卖金变现"],
      ["daily", "每日礼", "每日礼可领时自动领取（灵石+残丹）"],
      ["fortune", "签缘", "签缘冷却结束自动抽签（默认关：有损灵石厄运；风险拨盘可强开/强关）"]
    ]],
    ["进度与战斗", [
      ["combat", "自动战斗", "按设定间隔推进关卡，离线继续清图"],
      ["hunt", "仙界巡猎", "通关后自动重刷 7-5：灵石×0.1+额外仙阶炼化料（默认关）"],
      ["puppet", "傀儡自动", "付得起（留底金+残丹）自动升傀儡，清图战力提速"],
      ["dufa", "斗法", "付得起自动开局并脚本打完（每日 1 局赐福局；胜回灵石+修为）"],
      ["body", "炼体", "付得起自动炼体 +1 级（耗灵石+残丹，逐级不追平）"],
      ["retreat", "闭关", "材料灵石齐自动开闭关（观潮押注默认手动；激进风险拨盘自动浅观押注）"],
      ["sprint", "自动冲脉", "激进风险拨盘且灵石付得起（留底金）自动冲脉：修为 1.4 倍 30 分钟；标准档不冲"]
    ]],
    ["日常与防务", [
      ["water", "自动挑水", "每日挑水日任务自动打满（默认关，教学玩法手动）"],
      ["invasion", "夜访防务", "心魔夜访自动镇魔了结（拿回 95%，安全高期望；激进风险拨盘改迎战）"],
      ["field", "自动灵田", "成熟自动收，空田自动补种（默认关；筑基后生效）"]
    ]],
    ["宗门与成长", [
      ["quest", "悬赏", "材料齐自动交付宗门悬赏（贡献+灵石）"],
      ["rice", "自动灵米", "修为增长期（非满层）且无灵米 buff 时自动吃灵米（+20% 修为 1 小时，防叠浪费）"],
      ["beast", "灵兽", "付得起自动喂养同行灵兽 +1 级"],
      ["wuxing", "五行分身", "付得起（含本系草料）自动升 1 系分身"],
      ["heritage", "道场", "道韵自动升系，付得起自动供道攒韵"],
      ["refine", "自动装备炼化", "高品阶自动换装，禁制炼化到满层（换装/炼化节奏受策略拨盘影响）"]
    ]]
  ];
  // 参数面板：[key, 显示名, min, max, 默认]（fightEvery 存毫秒，界面按秒）
  var PARAMS = [
    ["reserve", "囤货保留底金（灵石）", 0, 5000, 300],
    ["wasteCap", "残丹囤积上限（个）", 0, 200, 50],
    ["fightEvery", "自动战斗间隔（秒）", 10, 60, 30]
  ];

  function rowHtml(r) {
    return '<label class="auto-row" data-row="' + r[0] + '"><input type="checkbox" data-key="' + r[0] + '">' +
      '<span class="auto-name">' + r[1] + "</span>" +
      '<span class="auto-desc">' + r[2] + "</span>" +
      '<span class="auto-lock" data-lock="' + r[0] + '"></span></label>';
  }

  function ensure() {
    if (el || !W.document) return;
    el = W.document.createElement("div");
    el.id = "auto-modal";
    var body = GROUPS.map(function (g) {
      return '<div class="auto-sec">' + g[0] + "</div>" + g[1].map(rowHtml).join("");
    }).join("");
    var params = PARAMS.map(function (p) {
      if (p[0] === "fightEvery") {
        return '<label class="auto-param" data-prow="' + p[0] + '"><span class="auto-name">' + p[1] + "</span>" +
          '<select data-pkey="' + p[0] + '">' +
          '<option value="10">10 秒</option><option value="30">30 秒</option><option value="60">60 秒</option>' +
          "</select></label>";
      }
      return '<label class="auto-param" data-prow="' + p[0] + '"><span class="auto-name">' + p[1] + "</span>" +
        '<input type="number" data-pkey="' + p[0] + '" min="' + p[2] + '" max="' + p[3] + '" step="1"></label>';
    }).join("");
    // v1.35 策略拨盘（A.POLICIES 同源：[key, 名, 选项, 说明]；中档=默认行为，存量档零感知）
    var policies = (A.POLICIES || []).map(function (p) {
      var opts = p[2].map(function (o) {
        return '<option value="' + o[0] + '">' + o[1] + "</option>";
      }).join("");
      return '<div class="auto-param auto-policy" data-srow="' + p[0] + '"><span class="auto-name">' + p[1] + "</span>" +
        '<select data-skey="' + p[0] + '">' + opts + "</select>" +
        '<span class="auto-desc">' + (p[3] || "") + "</span></div>";
    }).join("");
    el.innerHTML =
      '<div class="auto-mask" data-close="1"></div>' +
      '<div class="auto-box"><div class="auto-head"><h3>一键托管</h3>' +
      '<button class="btn ghost" data-close="1">关闭</button></div>' +
      '<label class="auto-row master"><input type="checkbox" data-master="1">' +
      '<span class="auto-name">托管总开关</span>' +
      '<span class="auto-desc">开启后以下自动化持续运转，离线照常</span></label>' +
      '<div class="auto-rows">' + body + "</div>" +
      '<div class="auto-sec auto-sec-params">托管参数</div>' +
      '<div class="auto-params">' + params + "</div>" +
      '<div class="auto-sec auto-sec-policy">策略拨盘（不同配置收益/速度/损耗/路线分化；中档=默认行为）</div>' +
      '<div class="auto-params">' + policies + "</div>" +
      '<div class="sub auto-note">托管中：炼丹 / 深炼 / 战斗 / 坊市提示自动静音；' +
      '筑基起大境界突破自动渡天劫（炼气首突破保留手动教学）；心魔劫按「心魔印策略」拨盘自动应对（默认正抗），玩家手动抢跑三选仍优先；观潮押注保留手动（激进风险拨盘除外）</div></div>';
    W.document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var t = e.target;
      if (t === el || (t.getAttribute && t.getAttribute("data-close") === "1")) { close(); return; }
      if (t.getAttribute && t.getAttribute("data-master") === "1") {
        A.setOn(t.checked);
        G.emit("toast", { msg: t.checked ? "托管已开启，放开了" : "托管已关闭" });
        render();
        return;
      }
      var k = t.getAttribute && t.getAttribute("data-key");
      if (k) { A.set(k, t.checked); render(); }
    });
    el.addEventListener("change", function (e) {
      var t = e.target;
      // v1.35 策略拨盘（setPolicy 校验选项；非法值后端拒收）
      var sk = t && t.getAttribute ? t.getAttribute("data-skey") : null;
      if (sk) { A.setPolicy(sk, t.value); render(); return; }
      var pk = t && t.getAttribute ? t.getAttribute("data-pkey") : null;
      if (!pk) return;
      var v = +t.value;
      // fightEvery 界面按秒 → 存毫秒
      if (pk === "fightEvery") v = Math.round(v) * 1000;
      A.setParam(pk, v);
      render();
    });
    W.document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && open) close();
    });
  }

  function render() {
    if (!open || !el || !G.save) return;
    var st = A.state();
    if (!st) return;
    var m = el.querySelector("[data-master]");
    if (m) m.checked = !!st.on;
    var s = G.save;
    var rn = "";
    (W.TABLES.realm || []).forEach(function (r) { if (r.id === s.player.realm) rn = r.name; });
    var cur = rn + " " + s.player.layer + "层";
    el.querySelectorAll("[data-key]").forEach(function (cb) {
      var k = cb.getAttribute("data-key");
      var usable = A.canUse(k);
      cb.checked = usable ? !!st[k] : false;
      // v1.9 批次L：锁定项禁用并显示条件；解锁后恢复（1Hz 自然刷新，无需事件）
      cb.disabled = !usable || !st.on;
      var lock = el.querySelector('[data-lock="' + k + '"]');
      if (lock) lock.textContent = usable ? "" : "未解锁 · " + A.needText(k) + " 开放（当前 " + cur + "）";
      var row = cb.closest && cb.closest("[data-row]");
      if (row) row.classList.toggle("locked", !usable);
    });
    // v1.32 参数面板（总开关关=禁用；fightEvery 毫秒→秒）
    el.querySelectorAll("[data-pkey]").forEach(function (inp) {
      var pk = inp.getAttribute("data-pkey");
      var v = st[pk];
      if (pk === "fightEvery") v = Math.round((typeof v === "number" ? v : 30000) / 1000);
      inp.value = (typeof v === "number" && isFinite(v)) ? v : "";
      inp.disabled = !st.on;
    });
    // v1.35 策略拨盘（A.policy 读默认；总开关关=禁用）
    el.querySelectorAll("[data-skey]").forEach(function (sel) {
      var sk = sel.getAttribute("data-skey");
      sel.value = A.policy(sk);
      sel.disabled = !st.on;
    });
  }

  function openAuto() { ensure(); open = true; el.style.display = "block"; render(); }
  function close() { open = false; if (el) el.style.display = "none"; }

  W.XGameAutoUI = { open: openAuto, close: close, render: render };
  G.on("tick", render);
});
