// 斗法页 UI（v1.34 B2+B3）：道场（主/卡组/法宝图鉴）+ 战斗（含三选一/事件/升级/法宝/节点进度）+ 结算。
// 事件驱动（设计 §15.3）：G.on("dufa:state") 重绘 + tab 激活首绘；tick 仅做跨日守卫（道场视图日更）。
// 业务直调 XGameDufa；无 1Hz 全量重建；CSS 类 df-* 见 main.css v1.34 段。
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var X = W.XGameDufa;
  var TDUFA = (W.TABLES && W.TABLES.dufa) || {};
  var CARDS = TDUFA.cards || {};
  var RELICS = TDUFA.relics || {};
  var EVENTS = TDUFA.events || {};
  var RNAME = TDUFA.rarityName || {};
  var RCOL = TDUFA.rarityColor || {};

  function body() { return W.document && W.document.getElementById("dufa-body"); }
  function isActive() {
    var p = W.document && W.document.getElementById("panel-dufa");
    return p && p.classList.contains("active");
  }
  // 道场子视图：main / deck / relics（闭包保留，1Hz 重绘不丢）
  var dojoView = "main";

  function barHtml(pct, label, fill) {
    var p = Math.max(0, Math.min(100, pct));
    return '<div class="df-bar"><i style="width:' + p + "%" + (fill ? ";background:" + fill : "") + '"></i><span>' + label + "</span></div>";
  }
  function rtBadge(rt) {
    return '<span class="df-rt" style="color:' + (RCOL[rt] || "#888") + '">' + (RNAME[rt] || rt) + "</span>";
  }

  // ---------- 道场·主 ----------
  function dojoMainHtml(st) {
    var h = '<div class="df-dojo">';
    // B4 道行 chip（metaInfo 只读，未玩过斗法时为 Lv0 默认值）
    var mi = X.metaInfo();
    h += '<div class="df-chips">' +
      '<span class="df-chip ' + (st.blessedLeft ? "df-ok" : "df-used") + '">今日赐福 ' + (st.blessedLeft ? "1/1 可领" : "0/1 已用") + "</span>" +
      '<span class="df-chip df-meta">道行 Lv' + mi.lvl + " · " + mi.xp + "/" + (mi.xpNeed == null ? "MAX" : mi.xpNeed) +
        " · 心火 +" + (mi.hpMax - (TDUFA.hpBase || 108)) + " · 灵石 +" + Math.round((mi.moneyMult - 1) * 100) + "%</span>" +
      '<span class="df-chip">道行 XP ' + st.meta.xp + "（胜 " + st.meta.wins + " / 败 " + st.meta.losses + "）</span>" +
      '<span class="df-chip">卡组 ' + st.deckCount + "/" + st.deckMax + " · " + (st.deckRole === "jian" ? "剑修" : st.deckRole === "fu" ? "符修" : "丹修") + "</span>" +
      "</div>";
    // 周奖励进度
    var wk = st.weekly, tgt = st.weeklyTarget;
    var canClaim = wk.played >= tgt && !wk.claimed;
    h += '<div class="df-weekly">' +
      '<div class="df-weekly-head">周奖励<span class="sub">本周完局 ' + wk.played + "/" + tgt + "</span></div>" +
      '<div class="df-weekly-bar">' +
        '<button class="btn ' + (canClaim ? "" : "ghost") + '" id="df-weekly"' + (canClaim ? "" : " disabled") + ">" +
          (wk.claimed ? "本周已领" : (canClaim ? "领取周奖励" : "再胜 " + (tgt - wk.played) + " 局可领")) +
        "</button>" +
      "</div></div>";
    // 开局按钮（full + quick）
    var afford = G.save.money >= st.entry, affordQ = G.save.money >= st.entryQuick;
    h += '<div class="df-startrow">' +
      '<button class="btn" id="df-start"' + (afford ? "" : " disabled") + ">开始镇魔局（" + G.money.fmt(st.entry) + " 灵石 · 7 节点）</button>" +
      '<button class="btn ghost" id="df-startq"' + (affordQ ? "" : " disabled") + ">速斗（" + G.money.fmt(st.entryQuick) + " 灵石 · 3 节点 · 奖励×0.5）</button>" +
      "</div>";
    // B5 联机：托管（host，本机起 WS 18925）/连接（client，展开 IP:port 输入后确认）
    h += '<div class="df-startrow">' +
      '<button class="btn ghost" id="df-pvp-host">联机·托管（本机为 host，端口 18925）</button>' +
      '<button class="btn ghost" id="df-pvp-join">联机·连接</button>' +
      '<input id="df-pvp-addr" placeholder="对手 IP:port（如 10.0.0.2:18925）" value="' +
        String(st.lastAddr || "").replace(/"/g, "").replace(/</g, "") + '" style="display:none;width:220px" />' +
      "</div>";
    // E1 仙魔塔入口（无限层爬塔；历史最高层 chip；强制手动，不占赐福/周额度）
    h += '<div class="df-startrow">' +
      '<button class="btn ghost" id="df-tower">仙魔塔（无限层 · 每 5 层 Boss 变体 · 免入场费）</button>' +
      '<span class="df-chip df-meta">历史最高 第 ' + (st.towerBest || 0) + " 层</span>" +
      "</div>";
    // 子视图导航
    h += '<div class="df-nav">' +
      '<button class="btn ghost sm" data-df-view="deck">卡组构筑</button>' +
      '<button class="btn ghost sm" data-df-view="relics">法宝图鉴</button>' +
      "</div>";
    // B4 一次性教程 intro 卡（flags.dufa.introSeen 惰性标记；UI 层写槽，sim 不加载 UI 层）
    if (!(G.save.flags && G.save.flags.dufa && G.save.flags.dufa.introSeen)) {
      h += '<div class="df-intro">' +
        "<b>道场须知</b><ul>" +
        "<li>每回合 3 灵气，出牌消耗灵气，回合结束补抽。</li>" +
        "<li>护体先挡伤害，回合开始清零（龟壳等除外）。</li>" +
        "<li>敌人意图全透明——蓄力/蓄威提前布防。</li>" +
        "<li>每日仅首胜为赐福局，奖励全额；败与弃不占额度。</li>" +
        "</ul>" +
        '<button class="btn sm" id="df-intro-ok">知道了</button>' +
        "</div>";
    }
    // v1.52 UX 批：规则框重构——icon 短句 + 术语 title hover 悬停释义 + 稀有度图例（表驱动 RNAME/RCOL 零硬编码）；
    //   顺带订正 v1.46-fix 遗留「14 张起始卡组」旧文案（实为三流派 13-14 张：jian14/fu14/dan13）
    var rarKeys = Object.keys(RNAME);
    var rarLegend = rarKeys.map(function (k) {
      return '<span class="df-rt" style="color:' + (RCOL[k] || "#888") + '">' + RNAME[k] + "</span>";
    }).join(" <i class='sub'>·</i> ");
    h += '<div class="sub df-rules">' +
      "<b>规则</b> · " +
      '<span title="每回合 3 点灵气，出牌消耗灵气，结束回合补抽">灵气 3/回合</span> · ' +
      '<span title="护体先吸收伤害，回合开始清零（龟壳等卡除外）">护体挡伤</span> · ' +
      '<span title="敌人意图全透明：蓄力/蓄威可提前布防">意图透明</span> · ' +
      '<span title="每日首胜=赐福局（修为+灵石全额）；当日再胜=历练局（仅道行 XP）；败与弃不占额度">首胜=赐福</span> · ' +
      '<span title="妖祟/心魔节点三选一拿卡；末节点 Boss 掉法宝；第 6 节点遇事件">三选一·法宝·事件</span> · ' +
      "起始卡组 13-14 张（三流派）· 上限 30 张" +
      "<br>稀有度 " + rarLegend + "（低→高）" +
      "</div>";
    return h + "</div>";
  }

  // ---------- 道场·卡组 ----------
  function deckHtml(st) {
    var dk = X.decks();
    var h = '<div class="df-dojo df-deck">';
    h += '<div class="df-deck-head">' +
      '<b>卡组构筑</b><span class="sub">' + dk.cards.length + "/" + dk.deckMax + " 张</span></div>";
    // 流派切换
    h += '<div class="df-roles">';
    dk.roles.forEach(function (r) {
      h += '<button class="btn ghost sm df-role' + (r.active ? " on" : "") + '" data-df-role="' + r.id + '"' +
        (r.active || !r.canUse ? " disabled" : "") + ">" + r.name + (r.canUse ? "" : "（道行" + r.lvl + "）") + "</button>";
    });
    h += "</div>";
    // 卡牌列表
    h += '<div class="df-decklist">';
    dk.cards.forEach(function (c, i) {
      var def = CARDS[c.id] || {};
      h += '<div class="df-dcard df-ty-' + (c.ty || "util") + '">' +
        '<span class="df-c-cost">' + (def.cost != null ? def.cost : 0) + "</span>" +
        '<div class="df-dc-mid"><b>' + c.name + (c.lvl ? ' <i>' + c.lvl + "</i>" : "") + "</b>" +
        "<span>" + rtBadge(c.rt) + "</span></div>" +
        (c.base ? '<span class="df-lock" title="基础牌不可移除">基</span>' :
          '<button class="df-rm" data-df-rm="' + i + '" title="移除（不可逆）">×</button>') +
        "</div>";
    });
    h += "</div>";
    h += '<div class="df-actions"><button class="btn ghost sm" data-df-view="main">返回道场</button></div>';
    return h + "</div>";
  }

  // ---------- 道场·法宝/妖祟图鉴 ----------
  function relicsHtml(st) {
    var seen = (st.meta && st.meta.relicsSeen) || [];
    var ids = Object.keys(RELICS);
    var h = '<div class="df-dojo df-relics">';
    h += '<div class="df-deck-head"><b>法宝图鉴</b><span class="sub">已发现 ' + seen.length + "/" + ids.length + "</span></div>";
    h += '<div class="df-reliclist">';
    ids.forEach(function (id) {
      var r = RELICS[id];
      var got = seen.indexOf(id) >= 0;
      h += '<div class="df-rrow' + (got ? "" : " df-undiscovered") + '">' +
        "<b>" + (got ? r.name : "？？？") + "</b>" +
        '<span class="sub">' + (got ? (r.desc || "") : "尚未在此局中获得") + "</span></div>";
    });
    h += "</div>";
    // B4 妖祟图鉴：full 7 节点全部敌人类型（tables.dufa.monsters，含心魔/镇魔主将），monstersSeen 首见高亮
    var monSeen = (st.meta && st.meta.monstersSeen) || [];
    var monIds = Object.keys(TDUFA.monsters || {});
    h += '<div class="df-deck-head df-mon-head"><b>妖祟图鉴</b><span class="sub">已遭遇 ' + monSeen.length + "/" + monIds.length + "</span></div>";
    h += '<div class="df-monlist">';
    monIds.forEach(function (id) {
      var mm = TDUFA.monsters[id];
      var got = monSeen.indexOf(id) >= 0;
      h += '<div class="df-rrow' + (got ? "" : " df-undiscovered") + '">' +
        "<b>" + (got ? mm.name : "？？？") + "</b>" +
        '<span class="sub">' + (got ? ("心火 " + mm.hp + " · 攻击 " + mm.atk + (mm.burn ? " · 灼烧 " + mm.burn : "")) : "尚未遭遇") + "</span></div>";
    });
    h += "</div>";
    h += '<div class="df-actions"><button class="btn ghost sm" data-df-view="main">返回道场</button></div>';
    return h + "</div>";
  }

  // ---------- 战斗视图 ----------
  function nodeProgress(run) {
    var names = { demon: "妖", xinmo: "魔", event: "事", boss: "主" };
    var h = '<div class="df-nodes">';
    run.nodes.forEach(function (n, i) {
      var cls = i < run.step ? "df-done" : (i === run.step ? "df-cur" : "");
      var ttl = "节点 " + (i + 1) + " " + n.type;
      var sym = names[n.type] || "?";
      h += '<span class="df-node ' + cls + '" title="' + ttl + '">' + sym + "</span>";
    });
    h += "</div>";
    return h;
  }
  // E1 仙魔塔横幅（层数/Boss 层标记，替代节点圆点区——照 pvpBattleHtml 的分流模式）
  function towerBanner(run) {
    var tw = TDUFA.tower || {};
    var fl = run.floor || 1;
    var boss = (fl % (tw.bossEvery || 5) === 0);
    return '<div class="df-nodes"><span class="df-banner' + (boss ? " boss" : "") + '">仙魔塔 第 ' + fl + " 层" + (boss ? " · Boss" : "") + "</span></div>";
  }
  function relicChips(run) {
    var ids = run.relicIds || [];
    if (!ids.length) return "";
    var h = '<div class="df-relicchips">';
    ids.forEach(function (id) {
      var r = RELICS[id] || {};
      h += '<span class="df-rchip" title="' + (r.desc || "") + '">' + (r.name || id) + "</span>";
    });
    h += "</div>";
    return h;
  }
  function battleHtml(st, run) {
    if (run.mode === "pvp") return pvpBattleHtml(run); // B5：联机视图（意图隐藏/对手镜像/待发伤害）
    var e = run.enemy;
    var h = '<div class="df-battle">';
    if (run.mode === "tower") h += towerBanner(run); // E1：塔局=层数横幅（无节点圆点）
    else h += nodeProgress(run);
    h += relicChips(run);
    h += '<div class="df-enemy">' +
      '<div class="df-en-head"><b>' + e.name + '</b><span class="sub">' + X.intentText(e, run) + "</span></div>" +
      barHtml(e.hp / e.hpMax * 100, e.hp + " / " + e.hpMax, "linear-gradient(90deg,#7d3c98,#9b59b6)") +
      "</div>";
    h += '<div class="df-player">' +
      '<div class="df-p-head"><b>心火</b><span class="sub">回合 ' + run.turn + " · 护体 " + run.block + " · 灵气 " + run.energy + " · 香火 " + (run.incense || 0) + "</span></div>" +
      barHtml(run.hp / run.hpMax * 100, run.hp + " / " + run.hpMax, "linear-gradient(90deg,#8e2f22,#c0392b)") +
      "</div>";
    h += '<div class="df-hand">';
    run.hand.forEach(function (card, i) {
      var def = CARDS[card.id] || {};
      var cost = def.cost != null ? def.cost : 0;
      var can = run.energy >= cost;
      var up = X.upgradeInfo(card.id, card.lvl || 0);
      var incenseOk = (run.incense || 0) >= (up.cost || 0);
      h += '<div class="df-card df-ty-' + (def.ty || "util") + '"' + (can ? "" : " df-dim") + ">" +
        '<button class="df-cplay" data-df-i="' + i + '"' + (can ? "" : " disabled") + ">" +
        '<span class="df-c-cost">' + cost + '</span><b>' + (def.name || card.id) + (card.lvl ? ' <i>' + card.lvl + "</i>" : "") + "</b>" +
        '<span class="df-c-desc">' + (def.desc || "") + "</span></button>" +
        (up.canUp ? '<button class="df-cup" data-df-up="' + i + '"' + (incenseOk ? "" : " disabled") + ' title="消耗 ' + up.cost + ' 香火升级（局内临时）">升 ' + up.cost + "</button>" : "") +
        "</div>";
    });
    h += "</div>";
    h += '<div class="df-actions">' +
      '<button class="btn" id="df-endturn">结束回合</button>' +
      '<button class="btn ghost sm" id="df-quit">退出本局</button>' +
      "</div>";
    return h + "</div>";
  }

  // ---------- 战斗视图（B5 联机）：对手镜像/无意图/待发伤害/等待态禁用 ----------
  function pvpBattleHtml(run) {
    var peer = run.peer || { name: "对手", hp: 120, hpMax: 120, block: 0, deckName: "" };
    var waiting = run.phase === "waitPeer";
    var pend = (run.pendingDmg || 0) + (run.pendingPierce || 0);
    var h = '<div class="df-battle">';
    // 联机无节点圆点：改回合横幅（host 标先手）
    h += '<div class="df-nodes"><span class="df-banner">联机对决 · 回合 ' + run.turn + (run.role === "host" ? " · 先手" : "") + "</span></div>";
    h += '<div class="df-enemy">' +
      '<div class="df-en-head"><b>' + (peer.name || "对手") + '</b><span class="sub">' +
      (peer.deckName || "流派未知") + " · 护体 " + (peer.block || 0) + "</span></div>" +
      barHtml(peer.hp / peer.hpMax * 100, peer.hp + " / " + peer.hpMax, "linear-gradient(90deg,#7d3c98,#9b59b6)") +
      "</div>";
    h += '<div class="df-player">' +
      '<div class="df-p-head"><b>心火</b><span class="sub">回合 ' + run.turn + " · 护体 " + run.block +
      " · 灵气 " + run.energy + " · 待发伤害 " + pend + "</span></div>" +
      barHtml(run.hp / run.hpMax * 100, run.hp + " / " + run.hpMax, "linear-gradient(90deg,#8e2f22,#c0392b)") +
      "</div>";
    h += '<div class="df-hand">';
    run.hand.forEach(function (card, i) {
      var def = CARDS[card.id] || {};
      var cost = def.cost != null ? def.cost : 0;
      var can = !waiting && run.energy >= cost;
      var up = X.upgradeInfo(card.id, card.lvl || 0);
      var incenseOk = (run.incense || 0) >= (up.cost || 0);
      h += '<div class="df-card df-ty-' + (def.ty || "util") + '"' + (can ? "" : " df-dim") + ">" +
        '<button class="df-cplay" data-df-i="' + i + '"' + (can ? "" : " disabled") + ">" +
        '<span class="df-c-cost">' + cost + '</span><b>' + (def.name || card.id) + (card.lvl ? ' <i>' + card.lvl + "</i>" : "") + "</b>" +
        '<span class="df-c-desc">' + (def.desc || "") + "</span></button>" +
        (up.canUp ? '<button class="df-cup" data-df-up="' + i + '"' + (!waiting && incenseOk ? "" : " disabled") + ' title="消耗 ' + up.cost + ' 香火升级（局内临时）">升 ' + up.cost + "</button>" : "") +
        "</div>";
    });
    h += "</div>";
    if (waiting) h += '<div class="sub df-note">等待对方行动…</div>';
    h += '<div class="df-actions">' +
      '<button class="btn" id="df-endturn"' + (waiting ? " disabled" : "") + ">结束回合</button>" +
      '<button class="btn ghost sm" id="df-quit">退出联机</button>' +
      "</div>";
    return h + "</div>";
  }

  // ---------- 节点过渡：三选一 / 事件 ----------
  function choiceHtml(st, run) {
    var pd = run.pending;
    var h = '<div class="df-battle">';
    if (run.mode === "tower") h += towerBanner(run); // E1：塔局=层数横幅
    else h += nodeProgress(run);
    h += relicChips(run);
    if (pd && pd.kind === "choice3") {
      h += '<div class="df-choose-title">选择 1 张加入卡组（本局牌堆同步加入）</div>';
      if (st.deckCount >= st.deckMax) h += '<div class="sub df-note">卡组已满 ' + st.deckMax + " 张——本张仅入本局牌堆，不入卡组。</div>";
      h += '<div class="df-choice3">';
      pd.options.forEach(function (id, i) {
        var def = CARDS[id] || {};
        h += '<button class="df-card df-choice df-ty-' + (def.ty || "util") + '" data-df-ci="' + i + '">' +
          '<span class="df-c-cost">' + (def.cost != null ? def.cost : 0) + "</span>" +
          "<b>" + (def.name || id) + "</b>" +
          "<span>" + rtBadge(def.rt) + "</span>" +
          '<span class="df-c-desc">' + (def.desc || "") + "</span></button>";
      });
      h += "</div>";
    } else if (pd && pd.kind === "event") {
      var ev = EVENTS[pd.id] || {};
      h += '<div class="df-choose-title">遇到「' + (ev.name || pd.id) + '」</div>';
      h += '<div class="df-event">';
      (ev.opts || []).forEach(function (o, i) {
        h += '<button class="df-evopt" data-df-ei="' + i + '">' + (o.label || o.id) + "</button>";
      });
      h += "</div>";
    }
    return h + "</div>";
  }

  // ---------- 结算视图 ----------
  function settleHtml(st, res) {
    if (res.mode === "pvp") return pvpSettleHtml(res); // B5：联机结算（win/loss/void 文案）
    if (res.mode === "tower") return towerSettleHtml(res); // E1：塔局结算（止步层数/XP/纪录）
    var label = res.result === "win" ? (res.blessed ? "胜 · 赐福局" : "胜 · 历练局") : (res.result === "loss" ? "败北" : "已退出");
    var h = '<div class="df-settle">';
    h += '<div class="df-settle-title">' + label + "</div>";
    if (res.result === "win" && res.blessed) {
      h += '<div class="df-settle-line"><span>修为（下 tick 自然升层）</span><b>+' + res.cult + "</b></div>";
      h += '<div class="df-settle-line"><span>灵石（入场费×1.2）</span><b>+' + res.money + "</b></div>";
      if (res.waste) h += '<div class="df-settle-line"><span>残丹</span><b>+' + res.waste + "</b></div>";
      if (res.packs && res.cards && res.cards.length) {
        var names = res.cards.map(function (c) { var d = CARDS[c.id] || {}; return d.name || c.id; }).join("、");
        h += '<div class="df-settle-line"><span>卡包（入卡组）</span><b>' + names + "</b></div>";
      }
      if (res.relics) h += '<div class="df-settle-line"><span>法宝（本局获得）</span><b>' + res.relics + " 件</b></div>";
      h += '<div class="df-settle-line"><span>道行 XP</span><b>+' + res.xp + "</b></div>";
    } else if (res.result === "win") {
      h += '<div class="df-settle-line"><span>道行 XP</span><b>+' + res.xp + "</b></div>";
      h += '<div class="sub df-note">今日赐福额度已用，本局为历练局——仅道行 XP。</div>';
    } else {
      h += '<div class="df-settle-line"><span>道行 XP</span><b>+' + res.xp + "</b></div>";
      h += '<div class="sub df-note">入场费不退还；败与弃不占今日赐福额度，明日首胜仍可全额。</div>';
    }
    // B4：结算期道行升级（xpBase 40×N 连跳）
    if (res.leveledTo) h += '<div class="df-settle-line"><span>道行提升至</span><b>Lv ' + res.leveledTo + "</b></div>";
    h += '<div class="df-actions"><button class="btn" id="df-continue">回道场</button></div>';
    return h + "</div>";
  }

  // ---------- 结算视图（B5 联机）：胜/败 +10 道行；void=对手离开作废（不显示 XP） ----------
  function pvpSettleHtml(res) {
    var label = res.result === "win" ? "对决胜利" : (res.result === "loss" ? "对决落败" : "对手已离开，本局作废");
    var h = '<div class="df-settle">';
    h += '<div class="df-settle-title">' + label + "</div>";
    if (res.result !== "void") h += '<div class="df-settle-line"><span>道行 XP</span><b>+' + res.xp + "</b></div>";
    // P2 结算战况行（pvpSettle 快照字段；旧档/异常缺字段时静默不显示）
    if (res.result !== "void" && res.turns != null) {
      h += '<div class="df-settle-line"><span>战况</span><b>历经 ' + res.turns + " 回合 · 我方余 " +
        (res.selfHp == null ? "?" : res.selfHp) + " / 对手余 " + (res.peerHp == null ? "?" : res.peerHp) + "</b></div>";
    }
    if (res.leveledTo) h += '<div class="df-settle-line"><span>道行提升至</span><b>Lv ' + res.leveledTo + "</b></div>";
    h += '<div class="df-actions"><button class="btn" id="df-continue">回道场</button></div>';
    return h + "</div>";
  }

  // ---------- 结算视图（E1 仙魔塔）：死亡/退出同待遇——止步层数×3 道行 XP，新纪录标记 ----------
  function towerSettleHtml(res) {
    var h = '<div class="df-settle">';
    h += '<div class="df-settle-title">仙魔塔止步第 ' + res.floor + " 层" + (res.newBest ? " · 新纪录" : "") + "</div>";
    if (res.relics) h += '<div class="df-settle-line"><span>法宝（Boss 层本局获得，已保留）</span><b>' + res.relics + " 件</b></div>";
    h += '<div class="df-settle-line"><span>道行 XP</span><b>+' + res.xp + "</b></div>";
    h += '<div class="df-settle-line"><span>历史最高层</span><b>第 ' + res.best + " 层</b></div>";
    if (res.leveledTo) h += '<div class="df-settle-line"><span>道行提升至</span><b>Lv ' + res.leveledTo + "</b></div>";
    h += '<div class="sub df-note">死亡与退出同待遇：XP=层数×3；仙魔塔不占每日赐福与周奖励额度。</div>';
    h += '<div class="df-actions"><button class="btn" id="df-continue">回道场</button></div>';
    return h + "</div>";
  }

  // ---------- 主渲染（事件驱动） ----------
  var lastDay = null;
  function render() {
    var el = body();
    if (!el || !G.save || !X) return;
    var st = X.state();
    if (!st) return;
    var h;
    if (st.lastSettle) h = settleHtml(st, st.lastSettle);
    else if (st.run && st.run.phase === "choice") h = choiceHtml(st, st.run);
    else if (st.run) h = battleHtml(st, st.run);
    else if (dojoView === "deck") h = deckHtml(st);
    else if (dojoView === "relics") h = relicsHtml(st);
    else h = dojoMainHtml(st);
    el.innerHTML = h;
    lastDay = st.day;

    // B4 教程 intro「知道了」：置惰性标记（UI 层写 flags 槽，sim 不加载 UI 层）
    var introBtn = el.querySelector("#df-intro-ok");
    if (introBtn) introBtn.addEventListener("click", function () {
      G.save.flags = G.save.flags || {};
      G.save.flags.dufa = G.save.flags.dufa || { ver: 1 };
      G.save.flags.dufa.introSeen = true;
      G.saveNow();
      render();
    });
    // 手牌出牌
    el.querySelectorAll("[data-df-i]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = X.playCard(+b.dataset.dfI);
        if (!r.ok) G.emit("toast", { msg: r.reason });
        render();
      });
    });
    // 手牌升级
    el.querySelectorAll("[data-df-up]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        var r = X.upgradeCard("hand", +b.dataset.dfUp);
        G.emit("toast", { msg: r.ok ? "「" + r.card + "」升 " + r.lvl + " 档" : r.reason });
        render();
      });
    });
    // 三选一
    el.querySelectorAll("[data-df-ci]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = X.chooseCard(+b.dataset.dfCi);
        if (!r.ok) G.emit("toast", { msg: r.reason });
        render();
      });
    });
    // 事件选项
    el.querySelectorAll("[data-df-ei]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = X.eventChoice(+b.dataset.dfEi);
        G.emit("toast", { msg: r.ok ? r.msg : r.reason });
        render();
      });
    });
    // 卡组移除
    el.querySelectorAll("[data-df-rm]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = X.removeCard(+b.dataset.dfRm);
        G.emit("toast", { msg: r.ok ? "已移除「" + r.card + "」" : r.reason });
        render();
      });
    });
    // 流派切换
    el.querySelectorAll("[data-df-role]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = X.switchDeck(b.dataset.dfRole);
        G.emit("toast", { msg: r.ok ? "已切换流派" : r.reason });
        render();
      });
    });
    // 子视图导航
    el.querySelectorAll("[data-df-view]").forEach(function (b) {
      b.addEventListener("click", function () {
        dojoView = b.dataset.dfView;
        render();
      });
    });
    // 周奖励领取
    var wkBtn = el.querySelector("#df-weekly");
    if (wkBtn) wkBtn.addEventListener("click", function () {
      var r = X.claimWeekly();
      if (r.ok) {
        var packsTxt = r.packs ? "、卡包 " + r.packs + " 张" : "";
        G.emit("toast", { msg: "周奖励：灵石 +" + r.money + packsTxt + (r.waste ? "、残丹 +" + r.waste : "") + "、道行 +" + r.xp });
      } else G.emit("toast", { msg: r.reason });
      render();
    });
    // 开局
    var startBtn = el.querySelector("#df-start");
    if (startBtn) startBtn.addEventListener("click", function () {
      var r = X.start("full");
      G.emit("toast", { msg: r.ok ? "遭遇「" + r.enemy + "」——镇魔局开始" : r.reason });
      render();
    });
    var startqBtn = el.querySelector("#df-startq");
    if (startqBtn) startqBtn.addEventListener("click", function () {
      var r = X.start("quick");
      G.emit("toast", { msg: r.ok ? "遭遇「" + r.enemy + "」——速斗开始" : r.reason });
      render();
    });
    // E1 仙魔塔开局（强制手动：run.by="manual"，autoDufa 不接管手动局）
    var towerBtn = el.querySelector("#df-tower");
    if (towerBtn) towerBtn.addEventListener("click", function () {
      var r = X.start("tower");
      G.emit("toast", { msg: r.ok ? "遭遇「" + r.enemy + "」——仙魔塔 第 1 层" : r.reason });
      render();
    });
    // B5 联机：托管（pywebview Promise 通道：pvpHost 受理后异步完成，结果由 then 内 toast+dufa:state 驱动）/连接（展开输入框+确认）
    var hostBtn = el.querySelector("#df-pvp-host");
    if (hostBtn) hostBtn.addEventListener("click", function () {
      var r = X.pvpHost();
      if (r.accepted) {
        G.emit("toast", { msg: "正在开托管…" });
      } else if (r.ok) {
        G.emit("toast", { msg: "托管已就绪（端口 " + r.port + "），等待对手连接" });
      } else G.emit("toast", { msg: r.reason });
      render();
    });
    var joinBtn = el.querySelector("#df-pvp-join");
    var addrInput = el.querySelector("#df-pvp-addr");
    if (joinBtn && addrInput) joinBtn.addEventListener("click", function () {
      if (addrInput.style.display === "none") {
        addrInput.style.display = "";
        joinBtn.textContent = "确认连接";
        addrInput.focus();
        return;
      }
      var r = X.pvpJoin(addrInput.value);
      G.emit("toast", { msg: r.ok ? "已发起连接，等待对手" : r.reason });
      render();
    });
    // 回合 / 退出 / 继续
    var endBtn = el.querySelector("#df-endturn");
    if (endBtn) endBtn.addEventListener("click", function () {
      X.endTurn();
      render();
    });
    var quitBtn = el.querySelector("#df-quit");
    if (quitBtn) quitBtn.addEventListener("click", function () {
      var stQ = X.state();
      var isPvp = stQ && stQ.run && stQ.run.mode === "pvp";
      var isTower = stQ && stQ.run && stQ.run.mode === "tower";
      if (W.confirm(isPvp ? "退出联机？双方本局作废（不计胜负）。" :
        isTower ? "退出仙魔塔？按当前层数结算道行 XP（与死亡同待遇）。" :
        "退出本局？入场费不退还，按败北结算。")) {
        X.abandon();
        render();
      }
    });
    var contBtn = el.querySelector("#df-continue");
    if (contBtn) contBtn.addEventListener("click", function () {
      dojoView = "main";
      X.dismissSettle();
      render();
    });
  }

  G.on("dufa:state", function () { if (isActive()) render(); });
  G.on("ui:tab", function (p) { if (p && p.id === "dufa") render(); });
  // 跨日守卫：道场视图的每日额度 date 自然翻转（战斗/结算视图跳过）
  G.on("tick", function () {
    if (!isActive() || !G.save) return;
    var st = X.state();
    if (!st || st.run || st.lastSettle) return;
    if (lastDay !== null && st.day !== lastDay) render();
  });

  W.XGameDufaUI = {
    render: render,
    // B5 net 桥：launch.py PvpNetServer 收帧后 evaluate_js 直调此入口（守卫式，非法帧静默忽略）
    net: {
      onPeer: function (json) {
        try { X.onPeer(typeof json === "string" ? JSON.parse(json) : json); } catch (e) { /* 忽略 */ }
      }
    }
  };
});
