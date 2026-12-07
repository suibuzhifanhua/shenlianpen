// 战斗 · combat 系统（契约 §4.2 B4）
// 纯函数模拟：3 回合（10s/回合 ≈ 30s），第 2 回合技能自动释放（当回合伤害 ×2），无随机（G3 可复算）
// P_eff = 境界 power × (1+0.3×(layer-1)) × (1+0.25×(puppetLv-1)) × (1+武器禁制)
// 输出：每回合 0.5×P_eff，技能回合 ×2 → 完整 3 回合总伤 = 2×P_eff；玩家生命 = 1.2×P_eff
// 受击 = max(0, 敌 atk×0.5 - P_eff×0.1×(1+甲禁制)) × (1 - min(0.9, 盾禁制))（纸老虎：高 hp 低 atk）
// 数值口径（tables.js 已重锚）：各境界满层可清本章 boss；越级 1-2 关必败
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameCombat = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var Equip = (typeof window !== "undefined") ? window.XGameEquipment : require("./equipment.js");
  var Sect = (typeof window !== "undefined") ? window.XGameSect : require("./sect.js");
  var Grotto = (typeof window !== "undefined") ? window.XGameGrotto : require("./grotto.js"); // v1.8 洞天（grotto.js 先于 combat 加载）
  var Beast = (typeof window !== "undefined") ? window.XGameBeast : require("./beast.js"); // v1.13 灵兽（beast.js 先于 combat 加载）
  var Body = (typeof window !== "undefined") ? window.XGameBody : require("./body.js"); // v1.14 炼体（body.js 先于 combat 加载）
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  var PUPPET_MAX = 18; // v1.19 T3 扩上限：傀儡上限 18（成本公式不变 1000×lv+残丹5×lv）

  function realmPower(s) {
    var r = null;
    T().realm.forEach(function (x) { if (x.id === s.player.realm) r = x; });
    return r ? r.power : 10;
  }

  // 有效战力（UI/数值表直调）
  function powerOf() {
    var s = G.save;
    if (!s) return 0;
    var b = Equip.bonus("weapon");
    return realmPower(s)
      * (1 + 0.3 * (s.player.layer - 1))
      * (1 + 0.25 * (s.combat.puppetLv - 1))
      * (1 + b.atk);
  }

  // stage(ch,n) 1-based 查表；不传参 = 当前关（save.combat {ch, stage 0-4}）
  function stage(ch, n) {
    if (ch == null) {
      var s = G.save;
      if (!s) return null;
      ch = s.combat.ch;
      n = s.combat.stage + 1;
    }
    var idx = (ch - 1) * 5 + (n - 1);
    return T().stages[idx] || null;
  }

  // 3 回合纯函数模拟（同输入同结果）；st 缺省 = 当前关
  // 阵法（v1.7）：dmg 乘总伤 / taken 乘受击（仅 fight 内生效，不进 powerOf 口径）
  function fight(st) {
    var s = G.save;
    if (!s) return null;
    st = st || stage();
    if (!st) return null;
    var P = powerOf();
    var bA = Equip.bonus("armor"), bS = Equip.bonus("shield");
    var fDmg = formMult("dmg"), fTaken = formMult("taken");
    var hp = P * 1.2;
    var enemyHp = st.hp;
    var dmgTotal = 0;
    var log = [];
    for (var rd = 1; rd <= 3; rd++) {
      var skill = rd === 2; // 技能固定第 2 回合
      // 灵兽·灵鹤（v1.13）：dmg 乘总伤，仿 formMult 只在 fight 内生效（不进 powerOf 口径）；无灵兽 =1
      // 炼体（v1.14）：再乘金身 dmg 加成；未炼体 =1（零漂移）
      var dmg = P * 0.5 * (skill ? 2 : 1) * fDmg * Beast.dmgMult() * Body.dmgMult();
      // E3 灵鹤参战追伤（v1.44）：第 1 回合追加 round(5%×P×(1+0.02×craneLv))——独立乘区不乘阵法/dmg aura，
      //   对所有战斗生效（关卡/巡猎/道祖）；未收服灵鹤=0（+0 位级不变，sim 零漂移）
      if (rd === 1) dmg += Beast.chaseDmg(P);
      enemyHp -= dmg;
      dmgTotal += dmg;
      if (enemyHp <= 0) {
        log.push({ round: rd, skill: skill, dmg: dmg, enemyHp: 0, hp: hp, kill: true });
        break;
      }
      // 炼体（v1.14）：受击 ×金身 taken 加成（满级 0.64×，floor 0.40）；未炼体 =1（零漂移）
      var taken = Math.max(0, st.atk * 0.5 - P * 0.1 * (1 + bA.armor)) * (1 - Math.min(0.9, bS.shield)) * fTaken * Body.takenMult();
      hp -= taken;
      log.push({ round: rd, skill: skill, dmg: dmg, enemyHp: enemyHp, taken: taken, hp: hp, kill: false });
      if (hp <= 0) break;
    }
    return { win: enemyHp <= 0, dmg: dmgTotal, rounds: log.length, hp: Math.max(0, hp), log: log, power: P, stage: st };
  }

  // ---------- 傀儡阵法（v1.7 批次E）：单选，s.combat.formation = null|"atk"|"def"|"trade" ----------
  // 老档无此字段 → 按 null（不升 SAVE_VERSION、不加 migrator）
  function formMult(kind) {
    var s = G.save;
    if (!s || !s.combat.formation) return 1;
    var f = T().formation[s.combat.formation];
    return f && f.kind === kind ? f.mult : 1;
  }

  function formationList() {
    var s = G.save;
    var lv = s ? s.combat.puppetLv : 1;
    var out = [];
    ["atk", "def", "trade"].forEach(function (id) {
      var f = T().formation[id];
      out.push({
        id: id, name: f.name, desc: f.desc, mult: f.mult,
        unlocked: lv >= f.puppetMin,
        active: !!(s && s.combat.formation === id)
      });
    });
    return out;
  }

  // id=null 撤阵
  function setFormation(id) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (id !== null && !T().formation[id]) return { ok: false, reason: "未知阵法" };
    if (id && s.combat.puppetLv < T().formation[id].puppetMin) {
      return { ok: false, reason: "需傀儡 Lv" + T().formation[id].puppetMin };
    }
    s.combat.formation = id;
    G.saveNow();
    G.emit("formation:set", { id: id });
    return { ok: true, id: id };
  }

  // 胜利奖励 + 推进（UI 在 fight().win 后调用）；终关胜利置 flags.conquered 不再推进
  // v1.40 仙界巡猎（E5-A）：conquered 后再战同一（终）关走巡猎分支——灵石/掉落按 consts.hunt.moneyRate
  //   折算（floor；x_armor 1×0.1=0 自然归零防装备复制）+ 额外炼化料 dropItem×dropQty；
  //   不推进关卡、不重置 conquered、不重复首破类事件（contrib/洞天 8% 重掷/灵兽首破守卫全跳过防挂机刷屏）；
  //   Equip.onDrop 照常走（已掷守卫不重掷，天然防品质复刷）；flow 用 "combat.hunt" 区分。
  function reward() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var st = stage();
    if (!st) return { ok: false, reason: "无当前关卡" };
    var got = { money: 0, drops: {}, contrib: 0 };
    var hunt = !!s.flags.conquered; // 巡猎局（通关后重刷终关）
    var hc = T().consts && T().consts.hunt;
    var rate = hunt ? ((hc && hc.moneyRate) || 0.1) : 1;
    var last = false; // 首破终关标记（巡猎局恒 false：不推进、不触发通关事件）
    if (st.reward.money) {
      var mg = Math.floor(st.reward.money * rate);
      if (mg) { s.money += mg; got.money = mg; }
    }
    // 清关贡献（宗门 v1.2：贡献源之一，tables.sect.combat=100；广缘天赋放大后按实际增量记流水 v1.8）
    // 巡猎局跳过（重刷不发贡献）
    if (!hunt) {
      var cc = T().sect.combat || 0;
      if (cc) { var cBefore = s.sect.contrib; Sect.contribAdd(cc); got.contrib = s.sect.contrib - cBefore; }
    }
    var drop = st.reward.drop || {};
    var stageIdx = (st.ch - 1) * 5 + (st.n - 1); // v1.35 装备掉落掷骰盐序（同关同掷，G3 可复算零漂移）
    for (var k in drop) {
      var n = Math.floor(drop[k] * rate); // 巡猎局按 moneyRate floor（7-5 x_armor 1×0.1=0 不发，防装备复制）
      if (n <= 0) continue;
      s.inv[k] = (s.inv[k] || 0) + n;
      got.drops[k] = (got.drops[k] || 0) + n;
      // v1.35 装备掉落：种子 rng 掷品质+副词条+额外炼化料（sim 与实机同关同结果；老档 normal 零漂移）
      if (T().equip[k]) {
        var dq = Equip.onDrop(k, stageIdx);
        if (dq) {
          var affTxt = dq.affixes.length ? " · 随机词条×" + dq.affixes.length : "";
          var bonTxt = dq.bonus ? " · 附炼化料" : "";
          G.emit("toast", { msg: "获得 " + T().items[k].name + "（" + dq.cn + "）" + affTxt + bonTxt });
        }
      }
    }
    // 巡猎局额外炼化料（consts.hunt 单点可调；与表内掉落累计同格）
    if (hunt && hc && hc.dropItem && hc.dropQty) {
      s.inv[hc.dropItem] = (s.inv[hc.dropItem] || 0) + hc.dropQty;
      got.drops[hc.dropItem] = (got.drops[hc.dropItem] || 0) + hc.dropQty;
    }
    G.flow(hunt ? "combat.hunt" : "combat", got); // money + drops + contrib（flow 自动跳过 0 值项）
    // 洞天/灵兽/推进：巡猎局全跳过（洞天 8% 重掷防挂机刷屏；灵兽头目首破守卫防复刷；关卡不推进）
    if (!hunt) {
      // 洞天福地（v1.8 批次H）：每次破关掷 8% 发现 6h buff（seed+累计破关数可复算，sim 同时钟同口径）
      var gf = Grotto.onWin();
      if (gf) G.emit("toast", { msg: "发现洞天「" + gf.name + "」：" + gf.desc + "（6 小时）" });
      // v1.13 灵兽：头目首破确定掉蛋（G.__sim 门控，sim 零漂移）
      var bg = Beast.onStageClear(st);
      if (bg) G.emit("toast", { msg: "灵兽蛋孵化：" + bg.name + " 前来拜主" });
      // 终关=表末关（v1.4 起为 6-5；取表不硬编码，加章不用改代码）
      var lastSt = T().stages[T().stages.length - 1];
      last = s.combat.ch === lastSt.ch && s.combat.stage === lastSt.n - 1;
      if (last) {
        s.flags.conquered = true;
      } else {
        s.combat.stage++;
        if (s.combat.stage > 4) { s.combat.ch++; s.combat.stage = 0; }
      }
    }
    G.saveNow();
    G.emit("money:change", null);
    // drops（v1.7 图鉴）：刚破之关的掉落清单，codex 据此入册装备（巡猎局 last=false 不触发通关 toast）
    G.emit("combat:stage", { ch: s.combat.ch, stage: s.combat.stage, boss: !!st.boss, last: last, drops: got.drops });
    return { ok: true, got: got, last: last, next: stage(), hunt: hunt };
  }

  // 傀儡升级：灵石 1000×lv + 残丹 5×lv，上限 10（残丹第二消耗口）
  function puppetUp() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var lv = s.combat.puppetLv;
    if (lv >= PUPPET_MAX) return { ok: false, reason: "傀儡已满级" };
    var cost = { money: 1000 * lv, waste_juqi: 5 * lv };
    if (s.money < cost.money) return { ok: false, reason: "灵石不足", cost: cost };
    if ((s.inv.waste_juqi || 0) < cost.waste_juqi) return { ok: false, reason: "残丹不足", cost: cost };
    s.money -= cost.money;
    s.inv.waste_juqi -= cost.waste_juqi;
    if (s.inv.waste_juqi <= 0) delete s.inv.waste_juqi;
    G.flow("upgrade.puppet", { money: -cost.money, waste_juqi: -cost.waste_juqi });
    s.combat.puppetLv++;
    G.saveNow();
    G.emit("money:change", null);
    return { ok: true, lv: s.combat.puppetLv, cost: cost };
  }

  function puppetCost() {
    var s = G.save;
    if (!s) return null;
    var lv = s.combat.puppetLv;
    if (lv >= PUPPET_MAX) return null;
    return { money: 1000 * lv, waste_juqi: 5 * lv };
  }

  // ---------- 道祖试炼（v1.44 E6）：仙天+通关 7-5 的每周 Boss ----------
  // 周锚定照 dufa weeklyWeek 惰性槽惯例（周一 0:00 本地自然周键）：新周首次读 daozuState() 即锚定
  //   hp=round(2×powerOf()×hpMult)（永远略超玩家当前 → 追着成长打）、atk=hp×atkRatio，落 flags.daozu
  //   {week,hp,atk,slain}；周内固定（战力增长不重锚），周一自动刷新（week 键变更即重锚+slain 重置）。
  // daozuFight 复用 fight()（3 回合纯函数）传动态 enemy 对象，不动现有巡猎/关卡路径；
  //   胜=首杀发灵石+道纹（flags.daowen 惰性键，rebirth 整清每世重集）+记 slain；败={lost:true} 无损不消耗。
  // sim 零漂移：sim/auto 永不调 daozuState/daozuFight → flags.daozu/daowen 惰性键 sim 恒缺省
  //   （cultivate.daowenMult 无键恒 1），基线逐格不变。
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function daozuWeek() {
    var d = new Date(G.now());
    var day = d.getDay(); // 0=Sun..6=Sat
    var mondayOffset = (day === 0 ? 6 : day - 1);
    var monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - mondayOffset);
    return monday.getFullYear() + "-" + pad2(monday.getMonth() + 1) + "-" + pad2(monday.getDate());
  }

  function daozuCfg() {
    var c = (T().consts && T().consts.daozu) || {};
    return {
      hpMult: c.hpMult != null ? c.hpMult : 1.2,
      atkRatio: c.atkRatio != null ? c.atkRatio : 0.04,
      money: c.money != null ? c.money : 50000,
      daowenCap: c.daowenCap != null ? c.daowenCap : 10,
      daowenPct: c.daowenPct != null ? c.daowenPct : 0.01
    };
  }

  // 资格：境界≥仙天（表内 xiantian 序）+ 通关 7-5（flags.conquered）双条件
  function daozuEligible(s) {
    var xi = -1, ri = -1;
    T().realm.forEach(function (r, k) {
      if (r.id === "xiantian") xi = k;
      if (r.id === s.player.realm) ri = k;
    });
    return xi >= 0 && ri >= xi && !!s.flags.conquered;
  }

  // 只读出参 {eligible, week, slain, hp, atk, daowen, daowenCap, daowenPct, money}；
  //   eligible 时含惰性周锚定副作用（新周首读即锚定+落盘，周内幂等）
  function daozuState() {
    var s = G.save;
    if (!s) return null;
    var c = daozuCfg();
    var wk = daozuWeek();
    var dw = (s.flags.daowen || 0);
    if (!daozuEligible(s)) {
      return { eligible: false, week: wk, slain: false, hp: null, atk: null,
        daowen: dw, daowenCap: c.daowenCap, daowenPct: c.daowenPct, money: c.money };
    }
    var dz = s.flags.daozu;
    if (!dz || dz.week !== wk || typeof dz.hp !== "number" || !(dz.hp > 0)) {
      var hp = Math.round(2 * powerOf() * c.hpMult);
      dz = { week: wk, hp: hp, atk: Math.round(hp * c.atkRatio), slain: false };
      s.flags.daozu = dz;
      G.saveNow();
    }
    return { eligible: true, week: wk, slain: !!dz.slain, hp: dz.hp, atk: dz.atk,
      daowen: dw, daowenCap: c.daowenCap, daowenPct: c.daowenPct, money: c.money };
  }

  // 挑战：胜=首杀发奖；败无损可再战；本周已斩拒绝
  function daozuFight() {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var ds = daozuState();
    if (!ds || !ds.eligible) return { ok: false, reason: "需证仙天且通关 7-5" };
    if (ds.slain) return { ok: false, reason: "本周已斩" };
    var r = fight({ ch: 0, n: 0, name: "道祖法身", hp: ds.hp, atk: ds.atk, boss: true, reward: {} });
    if (!r) return { ok: false, reason: "战斗失败" };
    if (!r.win) return { ok: true, win: false, lost: true, report: r }; // 无损不消耗（不落盘）
    s.flags.daozu.slain = true;
    var c = daozuCfg();
    s.money += c.money;
    s.flags.daowen = (s.flags.daowen || 0) + 1;
    G.flow("daozu", { money: c.money });
    G.saveNow();
    G.emit("money:change", null);
    G.emit("daozu:slain", { week: ds.week, daowen: s.flags.daowen, money: c.money });
    return { ok: true, win: true, got: { money: c.money, daowen: s.flags.daowen }, report: r };
  }

  var api = {
    PUPPET_MAX: PUPPET_MAX,
    stage: stage, powerOf: powerOf, fight: fight,
    reward: reward, puppetUp: puppetUp, puppetCost: puppetCost,
    formationMult: formMult, formationList: formationList, setFormation: setFormation,
    // v1.44 E6：道祖试炼（周 Boss；daozuState eligible 时含惰性周锚定副作用）
    daozuState: daozuState, daozuFight: daozuFight, daozuWeek: daozuWeek
  };
  G.reg("combat", api);
  return api;
});
