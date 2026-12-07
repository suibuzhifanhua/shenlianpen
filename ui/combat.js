// 战斗页 UI（v1.22 纯化）：傀儡试炼关卡卡 + 战报（3 回合明细）+ 傀儡升级 + 傀儡阵法 + 装备摘要。
// v1.22：转世/道心天赋/道场迁 ui/reborn.js（轮回页）；炼体/超脱迁 ui/body.js（炼体页）；装备 v1.21 已迁 ui/equipment.js。
// 业务直调 C.fight/C.puppetUp/C.setFormation；1Hz 全量重绘（战报 / 关卡态随 tick 刷新）。
// 静态样式（1Hz 重绘区禁动画）；CSS 类 stage-card / pup-card / form-row / eq-summary / report 复用 main.css 既有。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var C = W.XGameCombat;
  var E = W.XGameEquipment;
  var I = W.XGameIcons;
  var SLOT_CN = { weapon: "飞剑", armor: "道袍", shield: "护盾" };
  var lastReport = null;
  var lastDaozu = null; // v1.44 E6：道祖试炼上局摘要（win/rounds/enemyLeft/week，跨周不显示）

  function body() { return W.document && W.document.getElementById("combat-body"); }

  function reportHtml(r) {
    var cls = r.win ? "win" : "lose";
    var h = '<div class="report ' + cls + '"><div class="rp-title">' +
      (r.win ? "胜" : "败") + " · " + r.stage.name + "（" + r.rounds + " 回合）</div>";
    r.log.forEach(function (L) {
      h += '<div class="sub rl">第' + L.round + "回合" + (L.skill ? " · 技能" : "") +
        "：出手 " + Math.floor(L.dmg) +
        (L.kill ? "，破敌" : "，敌余 " + Math.max(0, Math.floor(L.enemyHp)) +
          "；受创 " + L.taken.toFixed(1) + "，己余 " + Math.floor(L.hp)) + "</div>";
    });
    if (r.win && r.rewarded) {
      var g = r.rewarded.got;
      h += '<div class="rl reward">收获：灵石 +' + g.money;
      Object.keys(g.drops).forEach(function (k) {
        h += " · " + I.itemName(k, g.drops[k]);
      });
      // v1.40 巡猎局（E5-A）：不推进关卡，提示重刷语义
      h += r.rewarded.last ? " · 已通全部 " + W.TABLES.stages.length + " 关"
        : (r.rewarded.hunt ? " · 巡猎重刷（关卡不推进）</div>"
          : " · 推进至第 " + G.save.combat.ch + " 章 " + (G.save.combat.stage + 1) + " 关</div>");
    } else if (!r.win) {
      h += '<div class="rl reward">战力不足：提升修为层数 / 炼禁制 / 养傀儡后再战</div>';
    }
    return h + "</div>";
  }

  function render() {
    var el = body();
    if (!el || !G.save) return;
    var s = G.save;
    var P = C.powerOf();
    var st = C.stage();
    var conquered = s.flags && s.flags.conquered;
    // v1.52 UX 批：3 回合总伤改 fight() 预演（纯函数零副作用）——含阵法/灵兽/炼体/灵鹤追伤全部乘区，
    // 原 2P 裸值不含任何加成，玩家加成后数字不变误以为无效
    var pv = st ? C.fight(st) : null;
    var dmgApprox = Math.floor(pv ? pv.dmg : 2 * P);

    var html = '<h3 class="sec">傀儡试炼 · 第 ' + s.combat.ch + " 章 " + (s.combat.stage + 1) + " / 5 关</h3>";
    if (st && !conquered) {
      html += '<div class="stage-card' + (st.boss ? " boss" : "") + '">' +
        '<div class="st-name"><b>' + st.name + "</b>" + (st.boss ? '<span class="tag">头目</span>' : "") + "</div>" +
        '<div class="sub">敌生命 ' + st.hp + " · 敌攻击 " + st.atk + " · 我方战力 " + Math.floor(P) + "（3 回合总伤 ≈ " + dmgApprox + "）</div></div>" +
        '<div class="fight-row"><button class="btn" id="fight-btn">开战</button>' +
        '<span class="sub">3 回合自动演武：第 2 回合放技能（双倍伤害）</span></div>';
      if (lastReport) html += reportHtml(lastReport);
    } else if (st) {
      // v1.40 巡猎卡（E5-A）：通关后可重刷终关——按钮复用 doFight（fight()→reward() 自动走巡猎分支）
      var hc = (W.TABLES.consts && W.TABLES.consts.hunt) || null;
      html += '<div class="stage-card boss"><div class="st-name"><b>' + st.name + '</b><span class="tag">巡猎</span></div>' +
        '<div class="sub">敌生命 ' + st.hp + " · 敌攻击 " + st.atk + " · 我方战力 " + Math.floor(P) + "（3 回合总伤 ≈ " + dmgApprox + "）</div>" +
        '<div class="sub">巡猎奖励：灵石 ×' + (hc ? hc.moneyRate : 0.1) + " + 额外仙阶炼化料（关卡不推进）</div>" +
        '<div class="fight-row"><button class="btn" id="fight-btn">巡猎</button>' +
        '<span class="sub">3 回合自动演武：第 2 回合放技能（双倍伤害）</span></div>';
      if (lastReport) html += reportHtml(lastReport);
      // v1.44 道祖试炼卡（E6）：仙天+通关后每周 Boss——资格未达显示条件；达成显示预览+挑战+已斩态+道纹计数。
      //   Boss 周首锚定略超当前战力（追着成长打）；败北无损可再战；周一自动刷新。
      var dz = C.daozuState();
      var dzh = '<h3 class="sec">道祖试炼（每周）</h3>';
      if (!dz || !dz.eligible) {
        dzh += '<div class="stage-card"><b>道祖法身</b>' +
          '<div class="sub">需证仙天境界且通关 7-5 后开启（当前未达资格）</div>' +
          '<div class="sub">首杀奖励：灵石 +' + G.money.fmt(dz ? dz.money : 50000) +
          " · 道纹 +1（每枚修为 +" + (dz ? Math.round(dz.daowenPct * 100) : 1) + "%，cap 10 枚）</div></div>";
      } else {
        var dwPct = Math.min(dz.daowen, dz.daowenCap);
        dzh += '<div class="stage-card boss"><div class="st-name"><b>道祖法身</b><span class="tag">周Boss</span></div>' +
          '<div class="sub">敌生命 ' + dz.hp + " · 敌攻击 " + dz.atk + " · 我方战力 " + Math.floor(P) +
          "（3 回合总伤 ≈ " + Math.floor(2 * P) + "）</div>" +
          '<div class="sub">首杀奖励：灵石 +' + G.money.fmt(dz.money) + " · 道纹 +1" +
          "（道纹 " + dwPct + "/" + dz.daowenCap + " · 修为 +" + dwPct + "%）</div>" +
          '<div class="fight-row"><button class="btn" id="daozu-btn"' + (dz.slain ? " disabled" : "") + ">" +
          (dz.slain ? "已斩（本周）" : "挑战道祖") + "</button>" +
          '<span class="sub">可败重来：败北无损不消耗；周一刷新新道祖（数值随战力重锚）</span></div>';
        if (lastDaozu && lastDaozu.week === dz.week) {
          dzh += '<div class="sub rl">' + (lastDaozu.win
            ? "上局：胜 · " + lastDaozu.rounds + " 回合破敌"
            : "上局：败 · " + lastDaozu.rounds + " 回合，敌余 " + Math.floor(lastDaozu.enemyLeft) + "——战力成长后可再战") + "</div>";
        }
        dzh += "</div>";
      }
      html += dzh;
    } else {
      html += '<div class="stage-card done"><b>已破尽 ' + W.TABLES.stages.length + ' 关，傀儡试炼圆满</b></div>' +
        '<div class="eq-summary sub" style="margin-top:8px">通关后去「轮回」页飞升转世（永久加成跨世累积）</div>';
    }

    // 傀儡
    var lv = s.combat.puppetLv;
    var pcost = C.puppetCost();
    html += '<h3 class="sec">傀儡</h3><div class="pup-card">' +
      '<b>机巧傀儡 Lv' + lv + " / " + C.PUPPET_MAX + "</b>" +
      '<span class="sub">每级战力 +25%（当前 ×' + (1 + 0.25 * (lv - 1)).toFixed(2) + "）</span>";
    if (pcost) {
      var haveM = s.money, haveW = s.inv.waste_juqi || 0;
      var ok = haveM >= pcost.money && haveW >= pcost.waste_juqi;
      html += '<div class="up-cost">' +
        '<span class="sub mat' + (haveM < pcost.money ? " lack" : "") + '">灵石 ' + G.money.fmt(haveM) + " / " + G.money.fmt(pcost.money) + "</span> " +
        '<span class="sub mat' + (haveW < pcost.waste_juqi ? " lack" : "") + '">' + I.iconFor("waste_juqi") + " " + haveW + " / " + pcost.waste_juqi + "</span></div>" +
        '<button class="btn" id="pup-btn"' + (ok ? "" : " disabled") + ">喂养升级</button>";
    } else {
      html += '<span class="sub up-max">已满级</span>';
    }
    html += "</div>";

    // 傀儡阵法（v1.7 批次E）：单选；未解锁显示门槛
    html += '<h3 class="sec">傀儡阵法（单选）</h3><div class="pup-card">';
    C.formationList().forEach(function (f) {
      html += '<div class="form-row' + (f.active ? " cur" : "") + '">' +
        '<span class="form-name">' + f.name + (f.active ? "（布阵中）" : "") + "</span>" +
        '<span class="sub">' + f.desc + "</span>" +
        (f.unlocked
          ? (f.active ? '<button class="btn ghost" data-form="" >撤阵</button>'
            : '<button class="btn ghost" data-form="' + f.id + '">布阵</button>')
          : '<span class="sub lock">傀儡 Lv' + W.TABLES.formation[f.id].puppetMin + " 解锁</span>") +
        "</div>";
    });
    html += '<div class="sub form-tip">阵法单选：切换即替换，撤阵后无加成。战斗/卖出即时生效。</div></div>';

    // 装备/禁制（v1.21 迁至独立「装备」页）：此处仅留一行只读摘要（换装 / 刻禁制见装备页）
    var eqParts = [];
    E.SLOTS.forEach(function (slot) {
      var e = s.equip[slot];
      eqParts.push(e && e.key
        ? W.TABLES.equip[e.key].name + " 禁制 " + e.refine + "/" + W.TABLES.equip[e.key].refineMax
        : SLOT_CN[slot] + " 空");
    });
    html += '<div class="eq-summary sub">当前装备：' + eqParts.join(" · ") + "（换装 / 刻禁制见「装备」页）</div>";

    el.innerHTML = html;

    var fb = el.querySelector("#fight-btn");
    if (fb) fb.addEventListener("click", doFight);
    var db = el.querySelector("#daozu-btn");
    if (db) db.addEventListener("click", doDaozu);
    var pb = el.querySelector("#pup-btn");
    if (pb) pb.addEventListener("click", function () {
      var r = C.puppetUp();
      G.emit("toast", { msg: r.ok ? "傀儡升至 Lv" + r.lv : "升级失败：" + r.reason });
      render();
    });
    el.querySelectorAll("[data-form]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.dataset.form || null; // "" = 撤阵
        var r = C.setFormation(id);
        G.emit("toast", { msg: r.ok ? (id ? "已布阵：" + W.TABLES.formation[id].name : "已撤阵") : "布阵失败：" + r.reason });
        render();
      });
    });
  }

  // v1.44 E6：道祖试炼挑战（系统侧 daozuFight——胜发奖记斩、败无损可再战、已斩拒绝）
  function doDaozu() {
    var r = C.daozuFight();
    if (!r || !r.ok) {
      G.emit("toast", { msg: "挑战失败：" + ((r && r.reason) || "未知") });
      render();
      return;
    }
    var ds = C.daozuState();
    lastDaozu = {
      week: ds ? ds.week : null,
      win: r.win,
      rounds: r.report.rounds,
      enemyLeft: r.report.log.length ? (r.report.log[r.report.log.length - 1].enemyHp || 0) : 0
    };
    if (r.win) {
      G.emit("toast", { msg: "道祖法身告破！灵石 +" + r.got.money + " · 道纹 +1（现有 " + r.got.daowen + " 枚）" });
    } else {
      G.emit("toast", { msg: "败北无损：道祖法身不动，提升战力后可再战（本周不刷新）" });
    }
    render();
  }

  function doFight() {
    var r = C.fight();
    if (!r) return;
    lastReport = r;
    if (r.win) {
      var rw = C.reward();
      r.rewarded = rw;
      // v1.40 巡猎局（E5-A）：提示语区分重刷语义
      G.emit("toast", { msg: rw.last ? "终关告破，试炼圆满！" : (rw.hunt ? "巡猎得手：灵石 +" + rw.got.money : "破敌！灵石 +" + rw.got.money) });
    } else {
      G.emit("toast", { msg: "败北：提升修为/禁制/傀儡后再战" });
    }
    render();
  }

  // 激活页门控（同 log.js/body.js 惯例）：隐藏页不参与 1Hz 全量重建；切入时 ui:tab 补一次 render
  function isActive() {
    var p = W.document && W.document.getElementById("panel-combat");
    return p && p.classList.contains("active");
  }
  G.on("tick", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "combat") render(); });
  G.on("combat:stage", function (p) {
    if (p && p.last) G.emit("toast", { msg: "傀儡试炼全部通关" });
  });

  W.XGameCombatUI = { render: render };
});
