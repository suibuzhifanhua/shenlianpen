// 修炼页 UI：境界进度 + 速率 + 突破按钮 + 天劫弹窗（每波 9 点击 / 10s 窗口）
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var C = W.XGameCultivate;
  var FT = W.XGameFortune; // v1.14 签缘
  var RT = W.XGameRetreat; // v1.17 闭关冲刺
  var TRIB_WINDOW_MS = 10e3;
  var modalEl = null;
  var tribShown = false;

  function body() { return W.document && W.document.getElementById("cultivate-body"); }

  function realmName(id) {
    var r = null;
    W.TABLES.realm.forEach(function (x) { if (x.id === id) r = x; });
    return r ? r.name : id;
  }

  // v1.13 冲脉倒计时格式化：ms → 「1 时 32 分 / 28 分 31 秒 / 45 秒」
  function fmtMs(ms) {
    var t = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(t / 3600);
    var m = Math.floor((t % 3600) / 60);
    var sec = t % 60;
    if (h > 0) return h + " 时 " + m + " 分";
    if (m > 0) return m + " 分 " + sec + " 秒";
    return sec + " 秒";
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    RT.settleDue(); // v1.18 观潮押注：tick 惰性结算（幂等；settleDue 唯一生产驱动源在此，tick 门控后由 tick 处理器对隐藏路径补驱动，见下方 isActive）
    var s = G.save;
    var idx = -1;
    W.TABLES.realm.forEach(function (r, i) { if (r.id === s.player.realm) idx = i; });
    var r = W.TABLES.realm[idx];
    var next = W.TABLES.realm[idx + 1] || null;
    var rate = C.ratePerSec();
    var isMax = s.player.layer >= r.layers;
    var need = isMax ? null : r.cultPer[s.player.layer - 1];
    var pct = isMax ? 100 : Math.min(100, s.player.cult / need * 100);
    var tech = null;
    (W.TABLES.tech || []).forEach(function (t) { if (t.id === s.player.tech) tech = t; });

    var html = '<div class="cult-head"><span>境界 <b>' + r.name + " " + s.player.layer + " / " + r.layers + " 层</b></span>" +
      '<span class="sub">功法 ' + (tech ? tech.name : "?") + (s.player.root === 5 ? " · 五行灵根 ×0.5" : "") + "</span></div>";
    html += '<div class="bar big"><i style="width:' + pct.toFixed(1) + '%"></i></div>';
    html += '<div class="cult-info">' +
      (isMax ? '<span class="sub">已满层，等待突破</span>' :
        '<span class="sub">修为 ' + Math.floor(s.player.cult) + " / " + need + "</span>") +
      '<span class="sub">+' + rate.toFixed(1) + " 修为/秒（离线同样积累）</span>" +
      (next ? '<span class="sub">下一境界 ' + next.name +
        (next.enterPill ? "（需 " + W.TABLES.items[next.enterPill.item].name + " ×" + next.enterPill.qty + "）" : "") +
        " · 天劫 " + next.trib + " 波</span>" : '<span class="sub">已至最高境界</span>') +
      "</div>";
    var marks = (s.flags && s.flags.hdMarks) || 0;
    if (marks > 0) { // v1.12 心魔印徽（以煞破魔路线的可见身份）
      var markRate = (((W.TABLES.consts || {}).heartdemon) || {}).markRate || 0;
      html += '<div class="hd-marks"><span class="hd-mark" aria-hidden="true">印</span>' +
        '<span class="sub">心魔印 ×' + marks + "（修为 +" + Math.round(markRate * 100 * marks) + "%，转世清零）</span></div>";
    }

    // v1.13 冲脉：三态 chip（进行中 / 冷却 / 可冲）
    var sp = C.sprintState();
    if (sp) {
      var spCfg = ((W.TABLES.consts || {}).sprint) || {};
      if (sp.active) {
        html += '<div class="sprint-chip on">冲脉 ' + fmtMs(sp.leftMs) + " 内（修为 ×" + (spCfg.mult || 1.5) + "）</div>";
      } else if (sp.cdLeftMs > 0) {
        html += '<div class="sprint-chip">冲脉冷却 ' + fmtMs(sp.cdLeftMs) + " 后可再冲</div>";
      } else {
        html += '<div class="sprint-chip"><button class="btn" id="sprint-btn">冲脉 · ' + G.money.fmt(sp.cost) + " 灵石</button>" +
          '<span class="sub">修为 ×' + (spCfg.mult || 1.5) + " 持续 " + Math.round((spCfg.durMs || 0) / 60e3) +
          " 分钟（结束冷却 " + Math.round((spCfg.cooldownMs || 0) / 3600e3) + " 小时）</span></div>";
      }
    }

    // v1.17 闭关冲刺（玩法A）：四态（未解锁 / 进行中 / 冷却 / 可开）——择时开炼，期间市场照走
    var rt = RT.state();
    if (rt) {
      if (rt.active) {
        var liveBetTxt = "";
        if (rt.bet && !rt.bet.settled) { // v1.18 押注中：金标（标的+方向+押注+实时价）
          var tNm = ((rt.betTiers || {})[rt.bet.tier] || {}).name || rt.bet.tier;
          liveBetTxt = '<span class="bet-live">观潮 · ' + tNm + " 押" + (rt.bet.dir === "up" ? "涨" : "跌") + " " + rt.bet.itemName +
            "（押 " + G.money.fmt(rt.bet.stake) + " / 现 " + rt.bet.currentPrice + "）</span>";
        }
        html += '<div class="retreat-chip on">闭关 ' + fmtMs(rt.leftMs) + " 内（修为 ×" + rt.cultMult + " · 盆速 ×" + rt.basinMult + "，市场照走）" + liveBetTxt + "</div>";
      } else if (!rt.unlocked) {
        html += '<div class="retreat-chip"><span class="sub lock">闭关 · ' + rt.minRealm + " 解锁</span></div>";
      } else if (rt.cdLeftMs > 0) {
        // v1.18 结算印章：上局押注结果（胜=金印 / 负=墨印；深观负带 +1h 提示）
        var sealTxt = "";
        if (rt.bet && rt.bet.settled) {
          sealTxt = '<span class="bet-seal ' + (rt.bet.won ? "win" : "lose") + '">' + (rt.bet.won ? "胜" : "负") + "</span>" +
            '<span class="sub">观潮' + (rt.bet.won ? "押中 +" : "押输 -") + G.money.fmt(rt.bet.won ? rt.bet.win : rt.bet.stake) +
            " 灵石（" + rt.bet.itemName + " 卖价 " + rt.bet.pStart + " → " + rt.bet.pEnd + ")" +
            (rt.bet.penaltyMs ? " · 冷却 +1h" : "") + "</span>";
        }
        html += '<div class="retreat-chip">闭关冷却 ' + fmtMs(rt.cdLeftMs) + " 后可再闭" + sealTxt + "</div>";
      } else {
        var wkName = W.TABLES.items[rt.cost.wasteKey] ? W.TABLES.items[rt.cost.wasteKey].name : rt.cost.wasteKey;
        html += '<div class="retreat-chip"><button class="btn" id="retreat-btn"' + (rt.canPay ? "" : " disabled") + ">闭关 · " +
          G.money.fmt(rt.cost.money) + " 灵石 + " + wkName + " ×" + rt.cost.wasteQty + "</button>" +
          '<span class="sub">修为 ×' + rt.cultMult + " · 盆速 ×" + rt.basinMult + " 持续 " +
          Math.round(rt.durMs / 3600e3) + " 小时（结束冷却 " + Math.round(rt.cooldownMs / 3600e3) +
          " 小时；期间市场波动照走，择时开炼）</span></div>";
        // v1.18 观潮押注：三选一（不押=上按钮 / 浅观 / 深观 × 涨|跌）；标的=下一境界突破丹卖价
        if (rt.betTiers && rt.betItem) {
          var btName = W.TABLES.items[rt.betItem] ? W.TABLES.items[rt.betItem].name : rt.betItem;
          var tiers = rt.betTiers;
          var canShallow = rt.canPay && s.money >= rt.cost.money + tiers.shallow.stake;
          var canDeep = rt.canPay && s.money >= rt.cost.money + tiers.deep.stake;
          html += '<div class="retreat-bet">' +
            '<span class="sub">观潮押注 · 标的 <b>' + btName + "</b> 现卖价 " + (rt.betNowPrice == null ? "?" : rt.betNowPrice) +
            "（押 1 小时方向；结算价有 ±" + rt.betJitterPct + "% 浮动，峰谷灰区是真风险）</span>" +
            '<div class="bet-row"><span class="sub">' + tiers.shallow.name + " " + G.money.fmt(tiers.shallow.stake) + " → " + G.money.fmt(tiers.shallow.win) + "</span>" +
            '<button class="btn mini" id="bet-shallow-up"' + (canShallow ? "" : " disabled") + ">涨</button>" +
            '<button class="btn mini" id="bet-shallow-down"' + (canShallow ? "" : " disabled") + ">跌</button></div>" +
            '<div class="bet-row"><span class="sub">' + tiers.deep.name + " " + G.money.fmt(tiers.deep.stake) + " → " + G.money.fmt(tiers.deep.win) + "（输则冷却 +1h）</span>" +
            '<button class="btn mini" id="bet-deep-up"' + (canDeep ? "" : " disabled") + ">涨</button>" +
            '<button class="btn mini" id="bet-deep-down"' + (canDeep ? "" : " disabled") + ">跌</button></div>" +
            "</div>";
        } else if (rt.betTiers) {
          html += '<div class="retreat-bet"><span class="sub">观潮押注 · 已至最高境界，无标的</span></div>';
        }
      }
    }

    // v1.14 签缘（玩法B）：三态（buff 进行中 / 可抽 / 冷却）+ 上一签 mini 行（静态，盖章动画走弹窗）
    var fs = FT.state();
    if (fs) {
      if (fs.buff) {
        html += '<div class="fortune-buff ' + (fs.buff.kind === "cult" ? "cult" : "basin") + '">签运 · ' +
          (fs.buff.kind === "cult" ? "修为 ×" : "盆速 ×") + fs.buff.mult + " " + fmtMs(fs.buff.leftMs) + " 内</div>";
      } else if (fs.drawable) {
        html += '<div class="fortune-block"><button class="btn" id="fortune-btn">抽签 · 问签缘</button>' +
          '<span class="sub">小运得灵石 / 中运修为 ×1.3 / 大运盆速 ×1.4 / 厄运损灵石（4 小时一签）</span></div>';
      } else {
        html += '<div class="fortune-block"><span class="sub">签缘冷却 ' + fmtMs(fs.cdLeftMs) + " 后再问</span></div>";
      }
      if (fs.last) {
        var lastTxt = fs.last.desc;
        if (typeof fs.last.gain === "number") lastTxt += "（+" + G.money.fmt(fs.last.gain) + "）";
        else if (typeof fs.last.loss === "number") lastTxt += "（-" + G.money.fmt(fs.last.loss) + "）";
        html += '<div class="fortune-last sub">上一签「' + fs.last.name + '」：' + lastTxt + "</div>";
      }
    }

    var c = C.canBreakthrough();
    if (c.ok) {
      html += '<div class="cult-break"><button class="btn" id="trib-start">突破 · ' + next.name + '</button>' +
        '<span class="sub">天劫 ' + next.trib + " 波，每波 9 次点击 / 10 秒窗口，失误清当前波</span></div>";
    } else {
      html += '<div class="cult-break"><button class="btn" disabled>突破</button><span class="sub">' + c.reason + "</span></div>";
    }
    el.innerHTML = html;

    var btn = W.document.getElementById("trib-start");
    if (btn) {
      btn.addEventListener("click", function () {
        var c = C.canBreakthrough();
        if (!c.ok) { G.emit("toast", { msg: "突破失败：" + c.reason }); return; }
        openHd(c.next); // v1.11：突破前先过心魔三选
      });
    }

    // v1.13 冲脉按钮 + 美术v6-1（激活时 #cultivate-body 挂 sprint-active 灵气奔涌）
    var spBtn = W.document.getElementById("sprint-btn");
    if (spBtn) {
      spBtn.addEventListener("click", function () {
        var r = C.sprintActivate();
        G.emit("toast", { msg: r.ok ? "冲脉：灵气奔涌，修为 ×1.4（30 分钟）" : "冲脉失败：" + r.reason });
        render();
      });
    }
    // v1.17 闭关按钮：activate → toast（失败=reason）
    var rtBtn = W.document.getElementById("retreat-btn");
    if (rtBtn) {
      rtBtn.addEventListener("click", function () {
        var r = RT.activate();
        G.emit("toast", { msg: r.ok ? "闭关：金光结界结成，修为 ×6 · 盆速 ×6（1 小时）" : "闭关失败：" + r.reason });
        render();
      });
    }
    // v1.18 观潮押注：4 按钮（浅观/深观 × 涨/跌）→ activate({tier,dir})；不开押注=上面的闭关按钮
    var betWires = [
      ["bet-shallow-up", "shallow", "up"], ["bet-shallow-down", "shallow", "down"],
      ["bet-deep-up", "deep", "up"], ["bet-deep-down", "deep", "down"]
    ];
    for (var bi = 0; bi < betWires.length; bi++) {
      var bb = W.document.getElementById(betWires[bi][0]);
      if (bb) {
        (function (tier, dir) {
          bb.addEventListener("click", function () {
            var r = RT.activate({ tier: tier, dir: dir });
            if (r.ok) {
              var tNm = (((W.TABLES.consts || {}).retreat.bet || {}).tiers || {})[tier] && ((W.TABLES.consts || {}).retreat.bet.tiers)[tier].name || tier;
              G.emit("toast", { msg: "观潮 · " + tNm + " 押" + (dir === "up" ? "涨" : "跌") + "：印已落，潮转见分晓（1 小时后结算）" });
            } else {
              G.emit("toast", { msg: "押注失败：" + r.reason });
            }
            render();
          });
        })(betWires[bi][1], betWires[bi][2]);
      }
    }
    // v1.14 签缘抽签：draw → 签纸弹窗（一次性盖章动画，ensure-once 模式，不进 tick 重绘区）
    var fbtn = W.document.getElementById("fortune-btn");
    if (fbtn) {
      fbtn.addEventListener("click", function () {
        var r = FT.draw();
        if (!r || r.ok === false) {
          G.emit("toast", { msg: "抽签失败：" + (r ? r.reason : "未知") });
          return;
        }
        var moneyTxt = (typeof r.gain === "number") ? "（+" + G.money.fmt(r.gain) + " 灵石）"
          : (typeof r.loss === "number" ? "（-" + G.money.fmt(r.loss) + " 灵石）" : "");
        G.emit("toast", { msg: "签缘 · " + r.name + "：" + r.desc + moneyTxt });
        openFortunePaper(r);
        render();
      });
    }
    if (W.document.getElementById("cultivate-body")) {
      W.document.getElementById("cultivate-body").classList.toggle("sprint-active", !!(sp && sp.active));
      W.document.getElementById("cultivate-body").classList.toggle("retreat-active", !!(rt && rt.active)); // v1.17 闭关金光结界
    }
  }

  // ---------- v1.11 心魔劫弹窗：突破前三选 + 15s 倒计时（超时默认持心守正；点「离开」=取消突破不耗丹） ----------
  var hdEl = null;
  var hdOpen = false;
  var hdTimer = null;

  function ensureHd() {
    if (hdEl || !W.document) return;
    hdEl = W.document.createElement("div");
    hdEl.id = "hd-modal";
    hdEl.innerHTML =
      '<div class="hd-mask"></div>' +
      '<div class="hd-box">' +
      '<div class="hd-eye" aria-hidden="true"></div>' +
      '<h3 class="hd-title">心魔劫</h3>' +
      '<div class="hd-line sub" id="hd-line"></div>' +
      '<div class="bar hd-timer"><i></i></div>' +
      '<div class="hd-cards">' +
      '<button class="hd-card hd-resist" id="hd-resist"><b>持心守正</b><span class="sub" id="hd-resist-d"></span></button>' +
      '<button class="hd-card hd-break" id="hd-break"><b>以煞破魔</b><span class="sub" id="hd-break-d"></span></button>' +
      '<button class="hd-card hd-swallow" id="hd-swallow"><b>献祭吞魔</b><span class="sub" id="hd-swallow-d"></span></button>' +
      "</div>" +
      '<button class="btn ghost hd-cancel" id="hd-cancel">离开（取消突破）</button>' +
      "</div>";
    W.document.body.appendChild(hdEl);
    hdEl.querySelector("#hd-resist").addEventListener("click", function () { chooseHd("resist"); });
    hdEl.querySelector("#hd-break").addEventListener("click", function () { chooseHd("break"); });
    hdEl.querySelector("#hd-swallow").addEventListener("click", function () { chooseHd("swallow"); });
    hdEl.querySelector("#hd-cancel").addEventListener("click", closeHd);
  }

  function openHd(next) {
    ensureHd();
    if (!hdEl || !G.save) return;
    var hd = (W.TABLES.consts || {}).heartdemon || {};
    var line = (hd.lines || {})[next.id] || "无形之影拦路。破，或退？";
    var cost = Math.floor((G.save.money || 0) * (hd.swallowCostRate || 0.2));
    hdEl.querySelector("#hd-line").textContent = line;
    hdEl.querySelector("#hd-resist-d").textContent = "直面心魔，天劫照旧（" + next.trib + " 波）";
    var breakBtn = hdEl.querySelector("#hd-break");
    if (next.trib < 2) {
      breakBtn.disabled = true;
      breakBtn.classList.add("off");
      breakBtn.querySelector(".sub").textContent = "天劫仅 1 波，无可削减";
    } else {
      breakBtn.disabled = false;
      breakBtn.classList.remove("off");
      breakBtn.querySelector(".sub").textContent =
        "削减 1 波（剩 " + (next.trib - (hd.breakWavesCut || 1)) + " 波）；末波 " + Math.round((hd.breakFailRate || 0.3) * 100) +
        "% 概率反噬：扣 " + Math.round((hd.breakFineRate || 0.15) * 100) + "% 灵石、回第 1 波重试" +
        "；渡劫成功 +1 心魔印（永久 修为+" + Math.round((hd.markRate || 0.02) * 100) + "%）";
    }
    hdEl.querySelector("#hd-swallow-d").textContent = "喂食心魔 " + G.money.fmt(cost) + " 灵石，跳过天劫立即突破";
    hdOpen = true;
    hdEl.style.display = "block";
    var t0 = G.now();
    var win = hd.windowMs || 15000;
    var bar = hdEl.querySelector(".hd-timer i");
    if (bar) bar.style.width = "100%";
    clearInterval(hdTimer);
    hdTimer = setInterval(function () {
      if (!hdOpen) { clearInterval(hdTimer); return; }
      var remain = win - (G.now() - t0);
      if (bar) bar.style.width = Math.max(0, remain / win * 100).toFixed(1) + "%";
      if (remain <= 0) { clearInterval(hdTimer); chooseHd("resist"); } // 超时=心魔气盛，默认持心
    }, 100);
  }

  function closeHd() {
    hdOpen = false;
    clearInterval(hdTimer);
    if (hdEl) hdEl.style.display = "none";
  }

  function chooseHd(mode) {
    if (!hdOpen) return;
    closeHd();
    var r2 = C.breakthrough(mode === "resist" ? null : { mode: mode });
    if (!r2.ok) { G.emit("toast", { msg: "突破失败：" + r2.reason }); return; }
    if (r2.swallowed) {
      G.emit("toast", { msg: "献祭吞魔：" + G.money.fmt(r2.cost) + " 灵石喂魔，直入 " + realmName(r2.realm) });
    }
    // resist/break：evt:tribulation 事件自动开天劫弹窗（既有线）
  }

  // ---------- v1.14 签缘 · 签纸弹窗（美术v7-2）：红纸签一次性盖章入（fortuneStamp 0.5s）+ 2.6s 自动关 ----------
  // UI 渲染时机铁律：签纸是一次性入场动画，不能放修炼页 1Hz tick 重绘区——
  //   ensure-once 弹窗（同 hd-modal 模式：只建一次，重开只重填内容 + 重启动画）。
  var fpEl = null;
  var fpOpen = false;
  var fpTimer = null;

  function ensureFortuneModal() {
    if (fpEl || !W.document) return;
    fpEl = W.document.createElement("div");
    fpEl.id = "fortune-modal";
    fpEl.innerHTML =
      '<div class="fp-mask"></div>' +
      '<div class="fp-box">' +
      '<div class="fp-paper" id="fp-paper"><span class="fortune-char" id="fp-char"></span>' +
      '<div class="fp-name" id="fp-name"></div>' +
      '<div class="fp-desc sub" id="fp-desc"></div>' +
      "</div>" +
      "</div>";
    W.document.body.appendChild(fpEl);
    fpEl.addEventListener("click", closeFortunePaper); // 点任意处收起
  }

  function openFortunePaper(res) {
    ensureFortuneModal();
    if (!fpEl || !res) return;
    var paper = fpEl.querySelector("#fp-paper");
    paper.classList.toggle("kp-lose", res.kind === "lose");
    fpEl.querySelector("#fp-char").textContent = res.name.charAt(0);
    fpEl.querySelector("#fp-name").textContent = res.name;
    fpEl.querySelector("#fp-desc").textContent = res.desc;
    // 重启一次性盖章入动画（去 class → 强制回流 → 重加）
    paper.classList.remove("stamped");
    void paper.offsetWidth;
    paper.classList.add("stamped");
    fpOpen = true;
    fpEl.style.display = "block";
    clearTimeout(fpTimer);
    fpTimer = setTimeout(function () { closeFortunePaper(); }, 2600);
  }

  function closeFortunePaper() {
    fpOpen = false;
    clearTimeout(fpTimer);
    if (fpEl) fpEl.style.display = "none";
  }

  // ---------- v1.51 节奏批（P0-2）丹成弹窗：大境界突破全屏一次性动画（realm:up breakthrough）----------
  // UI 渲染时机铁律（同签纸/心魔劫弹窗）：ensure-once 直挂 body，不进 1Hz tick 重绘区；
  //   重开=去 show 类→强制回流→重加（重启一次性入场动画）；2.6s 自动淡出 + 点遮罩立即关。
  var dcEl = null;
  var dcTimer = null;

  function ensureDanCheng() {
    if (dcEl || !W.document) return;
    dcEl = W.document.createElement("div");
    dcEl.id = "dancheng-modal";
    dcEl.innerHTML =
      '<div class="dc-mask"></div>' +
      '<div class="dc-box">' +
      '<div class="dc-pill" aria-hidden="true"></div>' +
      '<div class="dc-title">丹成</div>' +
      '<div class="dc-realm" id="dc-realm"></div>' +
      '<div class="dc-honor sub" id="dc-honor"></div>' +
      "</div>";
    W.document.body.appendChild(dcEl);
    dcEl.addEventListener("click", closeDanCheng);
  }

  function openDanCheng(realmId) {
    ensureDanCheng();
    if (!dcEl) return;
    var c = W.document.getElementById("celebrate");
    if (c) c.classList.remove("show"); // v1.51：丹成弹窗接管突破庆典，清掉可能先触发的金闪（顺序无关护栏）
    var Codex = W.XGameCodex;
    var honor = Codex && typeof Codex.realmTitle === "function" ? Codex.realmTitle(realmId) : null;
    dcEl.querySelector("#dc-realm").textContent = realmName(realmId);
    dcEl.querySelector("#dc-honor").textContent = honor || "";
    var box = dcEl.querySelector(".dc-box");
    box.classList.remove("show");
    void box.offsetWidth; // 强制回流，重启一次性入场动画
    box.classList.add("show");
    dcEl.style.display = "block";
    clearTimeout(dcTimer);
    dcTimer = setTimeout(function () { closeDanCheng(); }, 2600);
  }

  function closeDanCheng() {
    clearTimeout(dcTimer);
    if (dcEl) dcEl.style.display = "none";
  }

  // ---------- 天劫弹窗 ----------
  function ensureModal() {
    if (modalEl || !W.document) return;
    modalEl = W.document.createElement("div");
    modalEl.id = "trib-modal";
    modalEl.innerHTML =
      '<div class="trib-box">' +
      '<div class="trib-wave"></div>' +
      '<div class="trib-dots"></div>' +
      '<div class="bar trib-timer"><i></i></div>' +
      '<button class="btn trib-strike" id="trib-btn">引雷</button>' +
      '<div class="trib-tip sub">在窗口耗尽前点击 9 次引雷渡波；超时本波清零</div>' +
      "</div>";
    W.document.body.appendChild(modalEl);
    modalEl.querySelector("#trib-btn").addEventListener("click", doStrike);
  }

  function openTrib() {
    ensureModal();
    tribShown = true;
    modalEl.style.display = "block";
    renderTrib();
  }

  function closeTrib() {
    tribShown = false;
    if (modalEl) modalEl.style.display = "none";
  }

  function doStrike() {
    var tr = C.trib.state();
    if (!tr) { closeTrib(); return; }
    var res = C.trib.resolve(tr.wave);
    if (!res.ok) {
      G.emit("toast", { msg: res.reason });
      return;
    }
    if (res.miss) {
      G.emit("toast", { msg: "窗口超时，本波点击清零" });
    } else if (res.waveDone && !res.done) {
      G.emit("toast", { msg: "第 " + tr.wave + " 波渡劫完成" });
    }
    renderTrib();
    render();
  }

  function renderTrib() {
    if (!modalEl || !G.save) return;
    var tr = C.trib.state();
    if (!tr) { closeTrib(); return; }
    var clicks = tr.clicks;
    var total = W.TABLES.consts.tribClicks;
    var remain = Math.max(0, tr.deadline - G.now());
    var dots = "";
    for (var i = 0; i < total; i++) {
      dots += '<i class="dot' + (i < clicks ? " on" : "") + '"></i>';
    }
    modalEl.querySelector(".trib-wave").innerHTML =
      '<b>' + realmName(tr.realm) + " · 天劫 " + (tr.wave + 1) + " / " + tr.total + " 波</b>";
    modalEl.querySelector(".trib-dots").innerHTML = dots;
    modalEl.querySelector(".trib-timer i").style.width = (remain / ((C.tribWindow && C.tribWindow()) || TRIB_WINDOW_MS) * 100).toFixed(1) + "%";
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不参与 1Hz 全量重建；切入时 ui:tab 补一次 render。
  // 两个例外不能门控：
  //   1) RT.settleDue()——观潮押注惰性结算，render 首行是唯一生产驱动源，隐藏期间必须保持 1Hz 驱动（幂等，可见时由 render 内部调用，此处只补隐藏路径）；
  //   2) renderTrib()——天劫弹窗是全局 overlay（body 直挂），任何 tab 下都要计时刷新。
  function isActive() {
    var p = W.document && W.document.getElementById("panel-cultivate");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () {
    if (isActive()) render();
    else RT.settleDue();
    if (tribShown) renderTrib();
  });
  G.on("ui:tab", function (p) { if (p && p.id === "cultivate") render(); });
  G.on("realm:up", function (p) {
    if (!p) return;
    if (p.breakthrough) {
      G.emit("toast", { msg: "突破成功！进入 " + realmName(p.realm) });
      closeTrib();
      openDanCheng(p.realm); // v1.51 节奏批：全屏丹成动画（境界名+称号，单一代码路径覆盖全大境界）
    } else if (p.ups) {
      G.emit("toast", { msg: "修为精进：" + realmName(p.realm) + " " + p.layer + " 层" });
    }
  });
  G.on("evt:tribulation", function () { openTrib(); });
  // v1.11 心魔反噬（天劫进行中触发：toast + 天劫弹窗自动回第 1 波——renderTrib 读 state 天然刷新）
  G.on("heartdemon:backlash", function (p) {
    if (!p) return;
    G.emit("toast", { msg: "心魔反噬！" + G.money.fmt(p.fine) + " 灵石散去，天劫自第 1 波重来" });
  });
  G.on("heartdemon:swallowed", function () { closeHd(); });
  // v1.12 心魔印：toast + 修炼页徽刷新
  G.on("heartdemon:mark", function (p) {
    if (!p) return;
    var markRate = (((W.TABLES.consts || {}).heartdemon) || {}).markRate || 0;
    G.emit("toast", { msg: "心魔印 +1（共 " + p.marks + " 印，修为 +" + Math.round(markRate * 100 * p.marks) + "%）" });
    render();
  });
  // v1.18 观潮押注结算：toast + 印章刷新（settleDue 由 render 首行惰性触发、幂等；此处只吃事件播反馈）
  G.on("retreat:betsettled", function (p) {
    if (!p) return;
    var m = "观潮结算 · " + p.itemName + " 卖价 " + p.pStart + " → " + p.pEnd + " ";
    if (p.won) {
      m += "押中 +" + G.money.fmt(p.win) + " 灵石";
    } else {
      m += "押输 -" + G.money.fmt(p.stake) + " 灵石" + (p.penaltyMs ? "（深观：冷却 +1h）" : "");
    }
    G.emit("toast", { msg: m });
    render();
  });

  W.XGameCultivateUI = { render: render, openTrib: openTrib, closeTrib: closeTrib, openHd: openHd, closeHd: closeHd,
    openFortunePaper: openFortunePaper, closeFortunePaper: closeFortunePaper,
    openDanCheng: openDanCheng, closeDanCheng: closeDanCheng }; // v1.14 签纸弹窗 + v1.51 丹成弹窗
});
