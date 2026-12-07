// 宗门页 UI：身份卡（当前/晋升条件进度 + 亲传专属炉徽标）+ 挑水日任务 + 灵米 buff
//   + 交丹卡（v1.7：持有丹药 → 贡献，无偿）+ 贡献兑换卡（贡献 → 消耗品，红线=单源料禁入）
//   + 宝库卡（v1.15：贡献 → 高阶物，rank 分级解锁；纯玩家动作，sim 零漂移）
//   + 悬赏榜卡（v1.16 玩法A：每日 3 随机悬赏，交付目标物 → 贡献+灵石；纯玩家动作，sim 零漂移）
//   + 任务链卡（v1.46 E4：每周 5 步材料交付链 + 宗门等级显示；手动交付，auto 零改动）
// 1Hz tick 整页重建 + 事件委托（与 market.js 同模式，契约事件清单不变）
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var S = W.XGameSect;
  var T = W.TABLES;

  function body() { return W.document && W.document.getElementById("sect-body"); }

  function fmtLeft(ms) {
    var m = Math.max(0, ms / 60e3);
    if (m < 60) return Math.ceil(m) + " 分";
    var h = m / 60;
    if (h < 24) return (h >= 10 ? Math.floor(h) : +h.toFixed(1)) + " 时";
    return (h / 24).toFixed(1) + " 日";
  }

  function rankCard() {
    var info = S.rankInfo();
    var ranks = T.sect.ranks;
    var html = '<div class="sect-card">';
    html += '<div class="sect-ranks">';
    ranks.forEach(function (r) {
      html += '<span class="sect-rank' + (r.rank === info.rank ? " cur" : r.rank < info.rank ? " got" : "") + '">' + r.name + "</span>";
    });
    html += "</div>";
    var pay = ranks[info.rank].spiritPerMonth
      ? ("月度待遇：灵石直发 ×" + ranks[info.rank].spiritPerMonth)
      : ("月度待遇：灵米 ×" + info.rice);
    html += '<div class="sub sect-pay">' + pay + "</div>";
    if (info.need) {
      var n = info.need;
      html += '<div class="sub sect-need">晋升' + info.next + "：" +
        (n.realmOk ? '<span class="ok">' + n.realmName + " " + n.layer + " 层 ✓</span>" : "需 " + n.realmName + " " + n.layer + " 层") +
        " · " + (n.contribOk ? '<span class="ok">贡献 ' + n.contrib + " ✓</span>" : "贡献 " + G.save.sect.contrib + "/" + n.contrib) +
        '</div><button class="btn" data-act="rankup"' + ((n.realmOk && n.contribOk) ? "" : " disabled") + ">晋升</button>";
    } else {
      html += '<div class="sub sect-need">已是最尊身份</div>';
    }
    if (info.rank >= 3) {
      html += '<div class="sub ok">亲传专属炉：炼丹成功率 +' + Math.round(T.sect.deliver.furnaceBonus * 100) + "%（cap 95%）</div>";
    }
    return html + "</div>";
  }

  function waterCard() {
    var d = S.daily().water;
    var pct = Math.min(100, Math.round(d.trips / d.total * 100));
    var html = '<div class="sect-card"><h3>挑水日任务（' + d.trips + "/" + d.total + " 趟）</h3>";
    html += '<div class="sect-bar"><div class="sect-bar-in" style="width:' + pct + '%"></div></div>';
    html += '<div class="sub">每趟 +' + d.perTrip.cult + " 修为 +" + d.perTrip.contrib + " 贡献；完成发灵米 ×" + T.sect.water.ricePerDay + "</div>";
    if (d.done) {
      html += '<div class="sub ok">今日已完成，明日重置（前 3 天自动 50%）</div>';
    } else {
      html += '<button class="btn" data-act="water1">挑 1 趟</button>' +
        '<button class="btn ghost" data-act="waterAll">挑完（' + (d.total - d.trips) + " 趟）</button>";
    }
    return html + "</div>";
  }

  function riceCard() {
    var have = G.save.inv.f_rice || 0;
    var left = S.buffLeft();
    var html = '<div class="sect-card"><h3>灵米（' + have + " 份）</h3>";
    html += '<div class="sub">吃 1 份 = 修为 +20% 持续 1 小时' + (left > 0 ? '（生效中，余 ' + fmtLeft(left) + "）" : "") + "</div>";
    html += '<button class="btn" data-act="rice"' + (have < 1 ? " disabled" : "") + ">吃灵米</button></div>";
    return html;
  }

  // 交丹卡（v1.7）：持有可交丹（丹方产出 sell>0）逐行 交1/全交；贡献 = round(sell×1.2)×n，无偿
  function deliverCard() {
    var s = G.save;
    var keys = S.deliverableItems();
    var held = keys.filter(function (k) { return (s.inv[k] || 0) > 0; });
    var html = '<div class="sect-card"><h3>交丹（丹药换贡献 · 无偿）</h3>';
    if (!held.length) {
      html += '<div class="sub">背包无可交丹药。每枚 +' + "贡献 = 卖价 × " + T.sect.deliver.mult + "（不进灵石）</div>";
      return html + "</div>";
    }
    held.forEach(function (k) {
      var it = T.items[k];
      var per = Math.round(it.sell * T.sect.deliver.mult);
      html += '<div class="sect-trade-row"><span class="mkt-name">' + it.name + "（持 " + s.inv[k] + "）</span>" +
        '<span class="sub">+' + per + " 贡献/枚</span>" +
        '<button class="btn ghost" data-act="d1" data-key="' + k + '">交1</button>' +
        '<button class="btn ghost" data-act="dall" data-key="' + k + '">全交</button></div>';
    });
    return html + "</div>";
  }

  // 贡献兑换卡（v1.7）：tables.sect.trade 表逐行 ×1/×10；贡献扣减，物品入包
  function tradeCard() {
    var s = G.save;
    var keys = S.tradeItems();
    var html = '<div class="sect-card"><h3>贡献兑换（贡献 → 消耗品）</h3>' +
      '<div class="sub">当前贡献 <b>' + s.sect.contrib + "</b>（单源灵植不在此列，须灵田自种）</div>";
    keys.forEach(function (k) {
      var cost = T.sect.trade[k];
      html += '<div class="sect-trade-row"><span class="mkt-name">' + T.items[k].name + "</span>" +
        '<span class="sub">' + cost + " 贡献/件</span>" +
        '<button class="btn ghost" data-act="t1" data-key="' + k + '">×1</button>' +
        '<button class="btn ghost" data-act="t10" data-key="' + k + '">×10</button></div>';
    });
    return html + "</div>";
  }

  // 宝库卡（v1.15 玩法A）：tables.sect.treasury 逐行 ×1/×10；rank 分级（锁定行显门槛，不出按钮）
  function treasuryCard() {
    var s = G.save;
    var keys = S.treasuryItems();
    var html = '<div class="sect-card treasury-card"><h3>宗门宝库（贡献 → 高阶物）</h3>' +
      '<div class="sub">按身份分级；当前贡献 <b>' + s.sect.contrib + "</b></div>";
    keys.forEach(function (e) {
      var it = T.items[e.key];
      var rn = T.sect.ranks[e.minRank] ? T.sect.ranks[e.minRank].name : "";
      html += '<div class="sect-trade-row treas-row' + (e.unlocked ? "" : " locked") + '">' +
        '<span class="mkt-name">' + it.name + "</span>" +
        '<span class="sub">' + e.cost + " 贡献/件</span>" +
        (e.unlocked
          ? '<button class="btn ghost" data-act="tr1" data-key="' + e.key + '">×1</button>' +
            '<button class="btn ghost" data-act="tr10" data-key="' + e.key + '">×10</button>'
          : '<span class="sub lock">需 ' + rn + "</span>") +
        "</div>";
    });
    return html + "</div>";
  }

  // 悬赏榜卡（v1.16 玩法A）：每日 3 随机悬赏，交付目标物 → 贡献+灵石（纯玩家动作，sim 零漂移）
  function questCard() {
    var list = S.questList();
    var html = '<div class="sect-card quest-card"><h3>宗门悬赏（每日刷新）</h3>' +
      '<div class="sub">交付目标物换 贡献+灵石；目标物从背包扣，材料不足时按钮置灰</div>';
    list.forEach(function (t) {
      html += '<div class="quest-row' + (t.done ? " done" : "") + '">' +
        '<div class="quest-head">' +
          '<span class="mkt-name">' + t.name + " ×" + t.qty + "</span>" +
          (t.done
            ? '<span class="quest-seal">已交付</span>'
            : '<button class="btn ghost" data-act="qdel" data-idx="' + t.idx + '"' + (t.enough ? "" : " disabled") + ">交付</button>") +
        "</div>" +
        '<div class="quest-sub">持 ' + t.have + "/" + t.qty +
          " · 赏 贡献 " + t.reward.contrib + " + 灵石 " + t.reward.money + "</div>" +
      "</div>";
    });
    return html + "</div>";
  }

  // 任务链卡（v1.46 E4）：每周 5 步材料交付链（当前步材料需求+奖励预览+交付按钮，可交付亮/缺料灰）
  //   + 宗门等级显示（contribTotal 累计阶梯，每级丹铺收入 +2%）+ 累计完成周数 + 已完成态
  function chainCard() {
    var info = S.chainInfo();
    if (!info) return "";
    var html = '<div class="sect-card chain-card"><h3>宗门任务链（每周刷新 · 第 ' + (info.step + 1) + "/" + info.total + " 步）</h3>";
    html += '<div class="sub chain-level">宗门 Lv ' + info.level + "/" + info.levelCap +
      " · 丹铺收入 +" + Math.round(info.shopBonus * 100) + "%×" + info.level +
      " · 累计完成 " + info.chainWeeks + " 周</div>";
    if (info.done) {
      html += '<div class="sub ok">本周任务链已完成（终步另加 贡献 +' + info.bonus + " 已入账），周一 0:00 刷新</div>";
    } else {
      html += '<div class="quest-row"><div class="quest-head">' +
        '<span class="mkt-name">' + info.name + " ×" + info.qty + "</span>" +
        '<button class="btn ghost" data-act="chaindel"' + (info.enough ? "" : " disabled") + ">交付</button></div>" +
        '<div class="quest-sub">持 ' + info.have + "/" + info.qty + " · 赏 贡献 " + info.contrib +
        (info.step === info.total - 1 ? "（终步另加 +" + info.bonus + "）" : "") + "</div></div>";
    }
    return html + "</div>";
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    el.innerHTML = rankCard() + chainCard() + waterCard() + riceCard() + deliverCard() + tradeCard() + treasuryCard() + questCard();
    el.onclick = function (e) {
      var t = e.target;
      var act = t.getAttribute && t.getAttribute("data-act");
      if (!act) return;
      if (act === "water1") {
        var r1 = S.water(1);
        G.emit("toast", { msg: r1.ok ? "挑水 1 趟（+" + r1.cult + " 修为 +" + r1.contrib + " 贡献" + (r1.rice ? "，灵米 +" + r1.rice + "）" : "）") : r1.reason });
      } else if (act === "waterAll") {
        var r2 = S.water(9999);
        G.emit("toast", { msg: r2.ok ? "挑水 " + r2.n + " 趟（+" + r2.cult + " 修为 +" + r2.contrib + " 贡献" + (r2.rice ? "，灵米 +" + r2.rice + "）" : "）") : r2.reason });
      } else if (act === "rankup") {
        var r3 = S.rankUp();
        G.emit("toast", { msg: r3.ok ? "晋升" + r3.name + "弟子" : r3.reason });
      } else if (act === "rice") {
        var r4 = S.eatRice();
        G.emit("toast", { msg: r4.ok ? "灵米下肚，修为 +20%（1 小时）" : r4.reason });
      } else if (act === "d1" || act === "dall") {
        var dk = t.getAttribute("data-key");
        var r5 = S.deliver(dk, act === "dall" ? -1 : 1);
        G.emit("toast", { msg: r5.ok ? "交 " + T.items[dk].name + " ×" + r5.n + "（贡献 +" + r5.contrib + "）" : r5.reason });
      } else if (act === "t1" || act === "t10") {
        var tk = t.getAttribute("data-key");
        var r6 = S.trade(tk, act === "t10" ? 10 : 1);
        G.emit("toast", { msg: r6.ok ? "换得 " + T.items[tk].name + " ×" + r6.n + "（贡献 -" + r6.contrib + "）" : r6.reason });
      } else if (act === "tr1" || act === "tr10") {
        var tk2 = t.getAttribute("data-key");
        var r7 = S.treasuryTrade(tk2, act === "tr10" ? 10 : 1);
        G.emit("toast", { msg: r7.ok ? "宝库换得 " + T.items[tk2].name + " ×" + r7.n + "（贡献 -" + r7.contrib + "）" : r7.reason });
      } else if (act === "qdel") {
        var qi = parseInt(t.getAttribute("data-idx"), 10);
        var r8 = S.deliverQuest(qi);
        G.emit("toast", { msg: r8.ok ? "悬赏交付 " + T.items[r8.item].name + " ×" + r8.qty + "（贡献 +" + r8.contrib + " 灵石 +" + r8.money + "）" : r8.reason });
      } else if (act === "chaindel") {
        var r9 = S.chainDeliver();
        G.emit("toast", { msg: r9.ok ? "任务链交付 " + T.items[r9.item].name + " ×" + r9.qty + "（贡献 +" + r9.contrib + (r9.done ? "，本周链完成" : "") + "）" : r9.reason });
      }
      render();
    };
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不参与 1Hz 全量重建；切入时 ui:tab 补一次 render
  function isActive() {
    var p = W.document && W.document.getElementById("panel-sect");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "sect") render(); });
  W.XGameSectUI = { render: render };
});
