// 深炼盆 · core 底座（契约 §4.1）
// 挂载 / 事件总线 / 存档(防篡改+回滚) / 离线结算 / 种子随机 / 货币
// 关键约束（契约 §1 G1）：业务一律走"时间戳差值"，tick 只刷新 UI，不做业务判定。
// 双模式导出（G2）：浏览器 window.XGame / node module.exports（sim 与 smoke 复用）。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGame = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var api = null; // 闭包引用（flow 读 api.now()：sim 补丁 G.now 后流水时间戳同走 sim 时钟）

  // 惰性查表：浏览器里 tables.js 先加载（script 顺序）；node 里 smoke/sim 设 global.TABLES（G2 双模式）
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }
  var LS_KEY = "xgame_save", LS_PREV = "xgame_prev";
  var META_KEY = "xgame_meta"; // {active: 0..2} 当前存档槽指针（v1.7 批次D）
  var SLOT_COUNT = 3;          // 存档槽数（槽0 沿用旧键名，老档零迁移）
  var SAVE_MS = 30e3; // 前台定时落盘默认 30s（v1.9 起读 settings.autosaveSec，此处为缺省）

  // ---------- 设置（v1.9 批次J/K）：独立键 xgame_settings，跟随设备不跟随角色 ----------
  // 与存档分离的 rationale：不进 hash 签名/迁移链/槽位切换；换角色保留音乐音量等偏好。
  // node（sim/smoke）无 localStorage → 读写降级为内存态（storageGet 已 try/catch 兜底）。
  var SET_KEY = "xgame_settings";
  var SET_DEF = { music: 1, sfx: 1, musicVol: 50, sfxVol: 80, autosaveSec: 30, closeAction: "ask", miniWin: 0, titleStatus: 1, anim: 1 }; // v1.52 UX 批：anim 动画总开关（1=开 0=关；缺省=开）
  // v1.26 窗口行为：closeAction=点关闭动作（ask 弹窗/minimize 直接缩小到托盘/quit 直接关）；titleStatus=窗口标题状态。
  // miniWin 保留仅为兼容旧设置档（默认 0=关）：v1.26 起小窗改为按需打开（标题栏「状态小窗」按钮/托盘右键菜单），此键不再驱动自动开窗。
  var SETTING_CHOICES = { autosaveSec: [30, 60, 120, 300], closeAction: ["ask", "minimize", "quit"] };
  var SETTINGS = null;
  var lastSaveT = 0; // 最近一次落盘时刻（api.now() 口径，sim 同步走 sim 时钟）

  // ---------- 事件总线（唯一；UI 订阅，业务直调，禁止混用） ----------
  var listeners = {};
  function on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); return function () { off(evt, fn); }; }
  function off(evt, fn) { var a = listeners[evt]; if (a) listeners[evt] = a.filter(function (f) { return f !== fn; }); }
  function emit(evt, payload) { (listeners[evt] || []).slice().forEach(function (f) { f(payload); }); }

  // ---------- 种子随机（mulberry32；同 seed 可复算，市场波动离线重放一致） ----------
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // 单次掷骰（炼丹成功率用）；序列场景用 rngStream 持有生成器
  function rng() { return mulberry32((S.seed ^ 0x9E3779B9) >>> 0)(); }
  function rngStream(salt) { return mulberry32((S.seed + (salt || 0)) >>> 0); }

  // ---------- 货币（最小单位=下品灵石 int；显示自动取最高单位） ----------
  var money = {
    fmt: function (n) {
      n = Math.floor(n || 0);
      // 灵石四档 100:1 递增（策划案 §3.4：中=100下，上=100中，极=100上）
      var tiers = [[1e6, "极"], [1e4, "上"], [100, "中"], [1, "下"]];
      for (var i = 0; i < tiers.length; i++) {
        if (n >= tiers[i][0]) {
          var v = n / tiers[i][0];
          return (v >= 100 ? Math.floor(v) : +v.toFixed(2)) + " " + tiers[i][1];
        }
      }
      return "0 下";
    },
    base: function (n) { return Math.floor(n || 0); }
  };

  // ---------- 默认存档（契约 §3.2 全字段） ----------
  function defaultSave() {
    return {
      v: (T() && T().SAVE_VERSION) || 1, t: Date.now(), seed: (Math.random() * 1e9) | 0, hash: 0,
      // v1.10：name=null=未命名（boot 后 UI 弹命名流程；老档已有名字字符串不受影响）
      player: { name: null, realm: "qi", layer: 1, cult: 0, root: 5, tech: "tutan" },
      basin: { lv: 1, slots: [] },
      // v1.10：开局赠送读 consts.starter（残丹 3 枚，首循环启动料；唯一改数入口在表）
      inv: (function () { var st = (T() && T().consts && T().consts.starter) || {}; var o = {}; for (var k in st) o[k] = st[k]; return o; })(),
      money: 50,
      alchemy: { lv: 1, furnace: 1, shopLv: 0 },
      market: { rep: 0, auction: [] },
      combat: { ch: 1, stage: 0, puppetLv: 1 },
      equip: {
        weapon: { key: null, refine: 0 },
        armor: { key: null, refine: 0 },
        shield: { key: null, refine: 0 }
      },
      sect: { rank: 0, contrib: 0, water: { date: "", trips: 0 } },
      flags: {}
    };
  }

  // ---------- 版本迁移（纯函数追加，见契约 §3.3） ----------
  var MIGRATORS = {};
  function registerMigrator(fromVersion, fn) { MIGRATORS[fromVersion] = fn; }
  // ---------- 离线结算钩子（v1.53 H1-N3：消除 core 对 systems/invasion.js 的反向 require 隐性环） ----------
  // 系统模块（invasion）加载时经 G.registerOfflineHook 自注册；core 离线结算处遍历调用，
  // 钩子返回 held 额（>0 即被叼走，core 汇总后从灵石扣除）；门控（最小离线时长/G.__sim）在钩子内自治。
  var OFFLINE_HOOKS = [];
  function registerOfflineHook(fn) { OFFLINE_HOOKS.push(fn); }
  function migrate(s) {
    var target = (T() && T().SAVE_VERSION) || 1;
    while (s.v < target) {
      var m = MIGRATORS[s.v];
      if (m) m(s);
      s.v++;
    }
  }

  // v1→v2（契约 v1.4 终局线）：旧表 5-5 通关（flags.conquered）档 → 跳 6-1 并解锁终关标记
  // （不重放 5-5 防奖励重发；未通关档自然从当前关续打，ch6 在其后）
  registerMigrator(1, function (s) {
    if (s.flags && s.flags.conquered) {
      s.combat.ch = 6;
      s.combat.stage = 0;
      delete s.flags.conquered;
    }
  });

  // v2→v3（契约 v1.5 仙界篇）：旧表 6-5 通关（flags.conquered）档 → 跳 7-1 并清终关标记
  // （不重放 6-5，防奖励重发；ch6 未通关档原地继续——stages 表是追加章，下标不变）
  registerMigrator(2, function (s) {
    if (s.flags && s.flags.conquered) {
      s.combat.ch = 7;
      s.combat.stage = 0;
      delete s.flags.conquered;
    }
  });

  // v3→v4（契约 v1.7 批次F 转世）：无结构变更——转世槽 flags.reborn / 图鉴 flags.codex
  // 均为运行时惰性槽（reborn.js/codex.js 首调补默认），旧档无需改动，空迁移只走版本号
  registerMigrator(3, function (s) { /* 空迁移：v1.7 新槽惰性补全 */ });

  // ---------- 防篡改（fnv1a + prev 镜像回滚，契约 §3.4） ----------
  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  // hash 只覆盖关键字段（灵石/境界/修为/盆等级/物品种类数），其余字段被改不影响校验
  function hashFields(s) {
    return JSON.stringify([s.v, s.t, s.money, s.player.realm, s.player.layer, Math.floor(s.player.cult), s.basin.lv, Object.keys(s.inv).length]);
  }
  function sign(s) { s.hash = fnv1a(hashFields(s)); }
  function verify(s) { return !!s && typeof s.hash === "number" && s.hash === fnv1a(hashFields(s)); }

  // ---------- 全存档状态指纹（2026-11-28 自动存档 P2：任何游戏内数值变动即为存档） ----------
  // 覆盖全部存档分支（排除 t/hash）：t=结算边界记账（settleStep 每 tick 必变，非玩法数值，
  // 且其持久化滞后 ≤3s 只影响下次离线补算起点，无双重结算——补算从存档 t 起算天然正确）；
  // hash=sign 派生签名（saveNow 内重建，非独立数值）。其余任何字段变动（灵石/背包/境界/盆/
  // 市场/战斗/宗门/flags 惰性槽/流水账本…）都会改变指纹 → boot tick 检测 → 3s 节流落盘。
  // 取代 v1.16 P1 的 S.player.cult 单字段代理（修为恒增使其事实上常 3s 存，但语义面只覆盖修为）。
  // 键序稳定性：存档对象只原地改值/增删键（migrate 仅 load 时跑），同对象 stringify 键序恒定，
  // 字符串比对即等价状态比对；删键（inv 清零 house 惯例）与增键（惰性槽首建）同样判为变动。
  function saveFingerprint(s) {
    if (!s) return "";
    return JSON.stringify([s.v, s.seed, s.money, s.player, s.basin, s.inv, s.alchemy, s.market, s.combat, s.equip, s.sect, s.flags]);
  }

  function storageGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function storageSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 隐私模式等写入失败：静默，下次 tick 再试 */ } }

  // ---------- 存档读写（v1.7 批次D：3 槽位） ----------
  // 槽0 键名沿用 xgame_save/xgame_prev（老档零迁移）；槽1/2 = xgame_save.1/.2 + prev。
  // 活跃槽指针存 xgame_meta {active}（缺省 0，与旧行为一致）。
  var S = null; // 当前存档
  var ACTIVE = 0;

  function keyFor(n, prev) { return (prev ? LS_PREV : LS_KEY) + (n > 0 ? "." + n : ""); }
  function curKey(prev) { return keyFor(ACTIVE, prev); }

  function readMeta() {
    try {
      var m = JSON.parse(storageGet(META_KEY) || "{}");
      return (m && m.active >= 0 && m.active < SLOT_COUNT) ? m.active : 0;
    } catch (e) { return 0; }
  }
  function setMeta() { storageSet(META_KEY, JSON.stringify({ active: ACTIVE })); }

  // 单槽完整读取：parse→migrate→verify→prev 镜像回滚→新档（原 load 语义按槽化）
  function loadSlot(n) {
    var raw = storageGet(keyFor(n, false));
    if (raw) {
      try {
        var s = JSON.parse(raw);
        migrate(s);
        if (verify(s)) { S = s; return { fresh: false, rolled: false }; }
        // 校验失败：回滚 prev 镜像
        var prevRaw = storageGet(keyFor(n, true));
        if (prevRaw) {
          var p = JSON.parse(prevRaw);
          migrate(p);
          if (verify(p)) { S = p; emit("toast", { msg: "存档异常，已回滚至上一次校验点" }); return { fresh: false, rolled: true }; }
        }
      } catch (e) { /* 解析失败走新档 */ }
    }
    S = defaultSave();
    sign(S);
    var s0 = JSON.stringify(S);
    storageSet(keyFor(n, true), s0);
    storageSet(keyFor(n, false), s0);
    return { fresh: true, rolled: false };
  }

  function load() {
    ACTIVE = readMeta();
    return loadSlot(ACTIVE);
  }

  function saveNow() {
    if (!S) return;
    sign(S);
    var s = JSON.stringify(S);
    storageSet(curKey(true), s);
    storageSet(curKey(false), s);
    lastSaveT = (api && api.now) ? api.now() : Date.now();
  }

  // ---------- 设置读写（v1.9 批次J/K） ----------
  function loadSettings() {
    if (SETTINGS) return SETTINGS;
    var out = {};
    for (var k in SET_DEF) out[k] = SET_DEF[k];
    var raw = storageGet(SET_KEY);
    if (raw) {
      try {
        var p = JSON.parse(raw);
        for (var k2 in SET_DEF) {
          if (p && typeof p[k2] === typeof SET_DEF[k2]) {
            var ch2 = SETTING_CHOICES[k2];
            if (ch2) {
              if (ch2.indexOf(p[k2]) >= 0) out[k2] = p[k2];
            } else out[k2] = p[k2];
          }
        }
      } catch (e) { /* 设置损坏 → 全默认 */ }
    }
    SETTINGS = out;
    return SETTINGS;
  }
  function saveSettings() {
    if (SETTINGS) storageSet(SET_KEY, JSON.stringify(SETTINGS));
  }
  function setSettings(patch) {
    var st = loadSettings();
    var changed = false;
    for (var k in patch) {
      if (!(k in SET_DEF)) continue; // 未知键忽略
      if (k in SETTING_CHOICES) {
        if (SETTING_CHOICES[k].indexOf(patch[k]) < 0) continue;
      } else if (typeof patch[k] !== typeof SET_DEF[k]) continue;
      st[k] = patch[k];
      changed = true;
    }
    if (changed) saveSettings();
    return st;
  }

  // 存档信息（设置面板/顶栏存盘点用，只读）
  // 命名（v1.10 开局流程）：1~12 字，写入 player.name 并落盘；返回 {ok, reason?}
  function setName(v) {
    if (!S) return { ok: false, reason: "无存档" };
    var n = (typeof v === "string" ? v : "").trim();
    if (!n) return { ok: false, reason: "名字不能为空" };
    if (n.length > 12) return { ok: false, reason: "名字最长 12 字" };
    S.player.name = n;
    saveNow();
    return { ok: true, name: n };
  }

  function saveInfo() {
    var st = loadSettings();
    return {
      lastT: lastSaveT,
      bytes: S ? JSON.stringify(S).length : 0,
      autosaveSec: st.autosaveSec,
      slot: ACTIVE,
      version: (T() && T().SAVE_VERSION) || 1
    };
  }

  // ---------- 玩法解锁查询（v1.9 批次M，UI 层门槛，系统层不锁） ----------
  function realmIndex(id) {
    var t = T();
    if (!t || !t.realm) return -1;
    for (var i = 0; i < t.realm.length; i++) if (t.realm[i].id === id) return i;
    return -1;
  }
  function curRealmText() {
    var s = S;
    if (!s) return "";
    var name = "";
    var t = T();
    if (t && t.realm) { for (var i = 0; i < t.realm.length; i++) if (t.realm[i].id === s.player.realm) name = t.realm[i].name; }
    return (name || s.player.realm) + " " + s.player.layer + "层";
  }
  function unlocked(id) {
    var t = T();
    var g = t && t.consts && t.consts.unlock && t.consts.unlock[id];
    if (!g) return true; // 未登记的玩法不锁（容错）
    var s = S;
    if (!s) return false;
    var ri = realmIndex(s.player.realm), gi = realmIndex(g.realm);
    if (ri < 0 || gi < 0) return true; // 表损坏不锁（容错偏开放）
    if (ri !== gi) return ri > gi;
    return s.player.layer >= g.layer;
  }
  function unlockInfo(id) {
    var t = T();
    var g = t && t.consts && t.consts.unlock && t.consts.unlock[id];
    var info = { id: id, unlocked: unlocked(id), name: g ? g.name : id, needText: "", curText: curRealmText(), tip: g ? (g.tip || "") : "" };
    if (g) {
      var rn = "";
      if (t.realm) { for (var i = 0; i < t.realm.length; i++) if (t.realm[i].id === g.realm) rn = t.realm[i].name; }
      info.needText = rn + " " + g.layer + "层";
    }
    return info;
  }

  // ---------- 槽位管理（v1.7 批次D） ----------
  function activeSlot() { return ACTIVE; }

  // 各槽摘要（只读 localStorage，不动当前存档）
  function slots() {
    var out = [];
    for (var n = 0; n < SLOT_COUNT; n++) {
      var e = { slot: n, active: n === ACTIVE, exists: false, realm: "", layer: 0, money: 0, t: 0 };
      var raw = storageGet(keyFor(n, false));
      if (raw) {
        try {
          var s = JSON.parse(raw);
          if (s && s.player) {
            e.exists = true;
            e.realm = s.player.realm || "";
            e.layer = s.player.layer || 0;
            e.money = Math.floor(s.money || 0);
            e.t = s.t || 0;
          }
        } catch (err) { /* 损坏槽显示空（切过去走 prev 回滚/新档） */ }
      }
      out.push(e);
    }
    return out;
  }

  // 切换槽位：先落盘当前槽 → 改指针 → 完整读取目标槽
  function switchSlot(n) {
    if (typeof n !== "number" || n < 0 || n >= SLOT_COUNT) return { ok: false, reason: "无效存档槽" };
    if (n === ACTIVE) return { ok: true, switched: false };
    if (S) saveNow(); // 当前槽先落盘（含 prev 镜像）
    ACTIVE = n;
    setMeta();
    var r = loadSlot(ACTIVE);
    emit("slot:switched", { slot: n, fresh: r.fresh });
    emit("toast", { msg: r.fresh ? "槽位 " + (n + 1) + " 已开新角色" : "已切换到槽位 " + (n + 1) });
    return { ok: true, switched: true, fresh: r.fresh };
  }

  // 新角色：覆盖指定槽（活跃槽直接换 S；非活跃槽只写盘不切）
  function newSave(n) {
    if (typeof n !== "number" || n < 0 || n >= SLOT_COUNT) return { ok: false, reason: "无效存档槽" };
    if (S && n === ACTIVE) {
      S = defaultSave();
      sign(S);
      saveNow();
      emit("slot:switched", { slot: n, fresh: true });
    } else {
      var s = defaultSave();
      sign(s);
      var s0 = JSON.stringify(s);
      storageSet(keyFor(n, true), s0);
      storageSet(keyFor(n, false), s0);
    }
    return { ok: true, slot: n };
  }

  // ---------- 存档导出/导入（契约 §9：换机 + 浏览器↔exe 互迁） ----------
  // 导出 = 重签后的 JSON 文本；导入 = parse → 结构校验 → 版本校验 → migrate → verify，
  // 全通过才整体替换存档并落盘；任一失败当前存档不动（不半写）
  function structuralCheck(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return "不是有效存档对象";
    if (typeof s.v !== "number") return "缺少版本号 v";
    if (!s.player || typeof s.player.realm !== "string" || typeof s.player.layer !== "number") return "缺少玩家数据";
    if (typeof s.money !== "number" || typeof s.seed !== "number") return "缺少灵石/随机种子";
    if (!s.basin || !Array.isArray(s.basin.slots)) return "缺少深炼盆数据";
    if (!s.market || !Array.isArray(s.market.auction)) return "缺少坊市数据";
    if (!s.inv || typeof s.inv !== "object") return "缺少背包数据";
    return null;
  }

  // 只校验不动存档（UI 提示 / smoke 用）
  function verifyImport(text) {
    var s;
    try { s = JSON.parse(text); } catch (e) { return { ok: false, reason: "内容不是有效 JSON" }; }
    var bad = structuralCheck(s);
    if (bad) return { ok: false, reason: bad };
    var target = (T() && T().SAVE_VERSION) || 1;
    if (s.v > target) return { ok: false, reason: "存档版本高于当前游戏版本" };
    migrate(s);
    if (!verify(s)) return { ok: false, reason: "防篡改校验失败" };
    return { ok: true };
  }

  function exportSave() {
    if (!S) return "";
    sign(S);
    return JSON.stringify(S);
  }

  function importSave(text) {
    var v = verifyImport(text);
    if (!v.ok) return v;
    var s;
    try { s = JSON.parse(text); } catch (e) { return { ok: false, reason: "内容不是有效 JSON" }; }
    migrate(s);
    S = s;
    saveNow();
    emit("toast", { msg: "存档已导入" });
    return { ok: true };
  }

  // ---------- 结算（时间戳差值模型） ----------
  var settleHooks = []; // systems 注册 onSettle(el, now) → 返回增量报告
  function onSettle(fn) { settleHooks.push(fn); }

  // 离线 80% 效率回扣（v1.19 T2）：离线结算按「相同时长在线奖励的 80%」发放。
  // 实现=结算钩子已按 100% 产出，此处对离线净收入回扣 20%（cut=floor(delta×(1-rate))）：
  //   delta = S.money - moneyBefore（结算前基线差=离线净收入，含夜访扣减后）。
  // 结构免疫重复领取：settleStep / offlineSettle 谁先跑谁更新 S.t，另一方 el<1000 早退 → 不二次扣。
  // 边界/异常安全：el≤0 / NaN / el<minMs(10min 短时长) / delta≤0(净亏损) / cut<1(免碎扣) 全跳过。
  // G.__sim 门控：sim 玩家不扣（零漂移，sim 基线不含 80% 折算）。
  function offlineDeduction(el, report, moneyBefore) {
    if (api && api.__sim) return null;
    var c = (T() && T().consts) ? T().consts.offlineEff : null;
    if (!c) return null;
    var rate = (c.rate == null) ? 0.8 : c.rate;
    if (!(el > 0) || el < (c.minMs || 0)) return null; // el≤0 / NaN / 短时长不扣
    var before = (typeof moneyBefore === "number") ? moneyBefore : 0;
    var after = (typeof S.money === "number") ? S.money : 0;
    var delta = after - before;
    if (!(delta > 0)) return null; // 净亏损 / 持平不扣
    // +1e-9 抵 FP 下漂：5000×(1−0.8) 在 IEEE754 下=999.9999999999998，floor 会误得 999（真值 1000）；
    // 1e-9 远小于 0.2（delta×0.2 最小非零小数部分），只对「真值恰为整数」的边界纠偏，不跨整数位。
    var cut = Math.floor(delta * (1 - rate) + 1e-9);
    if (!(cut >= 1)) return null; // 免碎扣（<1 灵石）
    S.money -= cut;
    flow("offline.eff", { money: -cut });
    if (report && typeof report === "object") report.offlineEff = { income: delta, cut: cut, rate: rate };
    return report && report.offlineEff;
  }

  // 核心结算：el 显式传入（sim/测试）或按 now - S.t 计算；超过 12h 上限截断
  function offlineSettle(elapsedOverride) {
    var now = Date.now();
    var el = (typeof elapsedOverride === "number" && elapsedOverride > 0) ? elapsedOverride : now - S.t;
    if (el < 1000) return null;
    var cap = (T() && T().consts) ? T().consts.offlineCapMs : 12 * 3600e3;
    var rawEl = el;
    el = Math.min(el, cap);
    var report = { elapsed: el };
    if (rawEl > cap) report.capped = { cap: cap, raw: rawEl }; // v1.20 ID-02：溢出提示（report 扩展，零新事件；topbar 面板显示「超出部分未计入」）
    var moneyBefore = (typeof S.money === "number") ? S.money : 0; // v1.12 夜访：结算前灵石基线（离线净收入=两刻差值）
    settleHooks.forEach(function (fn) {
      try {
        var r = fn(el, now);
        if (r && typeof r === "object") { for (var k in r) report[k] = r[k]; }
      } catch (e) {
        // 单个系统结算失败不阻塞其他系统（G1 容错）
        if (typeof console !== "undefined") console.error("settle error:", e);
      }
    });
    // 心魔夜访（v1.12）：仅离线回归 el≥minOffline 触发；held=离线灵石净收入（不入钱袋，待 invasion.resolve 二选一裁定）
    // sim 零漂移：sim.js 显式 G.__sim=true（sim 有 12h 段 ≥6h 门限，必须显式门控）→ maybeTrigger 恒 0
    var invHeld = 0;
    for (var oh = 0; oh < OFFLINE_HOOKS.length; oh++) {
      try {
        var hr = OFFLINE_HOOKS[oh](el, (S.money || 0) - moneyBefore);
        if (typeof hr === "number" && hr > 0) invHeld += hr;
      } catch (e) {
        if (typeof console !== "undefined") console.error("offline hook error:", e);
      }
    }
    if (invHeld > 0) S.money -= invHeld;
    // v1.19 T2：离线 80% 效率回扣（净收入含夜访扣减后；结构免疫重复领取；G.__sim 门控）
    offlineDeduction(el, report, moneyBefore);
    S.t = now;
    saveNow();
    if (invHeld > 0) report.invasion = { money: invHeld };
    emit("offline:settled", report);
    return report;
  }

  // 前台 1s tick 用的小步结算（不落盘，落盘由计时控制）
  function settleStep() {
    var now = Date.now();
    var el = now - S.t;
    if (el < 1000) return null;
    var cap = (T() && T().consts) ? T().consts.offlineCapMs : 12 * 3600e3;
    var rawEl = el;
    el = Math.min(el, cap);
    var report = { elapsed: el };
    if (rawEl > cap) report.capped = { cap: cap, raw: rawEl }; // v1.20 ID-02：溢出提示（boot 补算路径同口径）
    var moneyBefore = (typeof S.money === "number") ? S.money : 0; // v1.19 T2：离线 80% 基线（结算前）
    settleHooks.forEach(function (fn) {
      try {
        var r = fn(el, now);
        if (r && typeof r === "object") { for (var k in r) report[k] = r[k]; }
      } catch (e) { if (typeof console !== "undefined") console.error("settle error:", e); }
    });
    // v1.19 T2：boot 重开后首 tick 补算离线（el 可能 ≥10min）也走 80% 回扣（与 offlineSettle 双路径共用 helper）
    offlineDeduction(el, report, moneyBefore);
    S.t = now;
    emit("offline:settled", report);
    return report;
  }

  // ---------- 流水账本（P1 日志功能，契约 v1.3 §4.1） ----------
  // G.flow(src, changes)：纯记录不改资源，各系统在改动 money/inv 后调用。
  //   src = 来源标签（basin / market.buy / combat / sect.water / field / upgrade …）
  //   changes = { money: n, <itemKey>: n, contrib: n } 带符号增量（正=获得 负=消耗）
  // 落 flags 运行时槽（不动 schema / 不加 migrator）：
  //   flags.flow      环形缓冲近 FLOW_CAP 笔 {t, src, item, n}
  //   flags.flowstats 按来源累计 {src: {item: n}}（「各类获取情况」聚合源）
  var FLOW_CAP = 200;
  function flow(src, changes) {
    if (!S || !changes || typeof changes !== "object") return;
    if (!S.flags) S.flags = {};
    var buf = S.flags.flow;
    if (!Array.isArray(buf)) S.flags.flow = buf = [];
    var stats = S.flags.flowstats;
    if (!stats || typeof stats !== "object") S.flags.flowstats = stats = {};
    // 走 api.now()（api 在下方构造，运行时必已就绪）：sim 补丁 G.now 后流水时间戳同走 sim 时钟（G3 可复算）
    var now = (api && api.now) ? api.now() : Date.now();
    for (var k in changes) {
      var n = Math.floor(changes[k]);
      if (!n) continue;
      buf.push({ t: now, src: src, item: k, n: n });
      if (!stats[src]) stats[src] = {};
      stats[src][k] = (stats[src][k] || 0) + n;
    }
    if (buf.length > FLOW_CAP) buf.splice(0, buf.length - FLOW_CAP);
  }
  // 单物品便捷口（ES5 无计算属性名，避免各系统 var o={};o[k]=n 样板）
  function flowItem(src, item, n) { var o = {}; o[item] = n; flow(src, o); }

  // ---------- 模块注册（契约 §4：业务直调 + settle 钩子自动挂） ----------
  var modules = {};
  function reg(name, api) {
    modules[name] = api;
    if (api && typeof api.onSettle === "function") settleHooks.push(api.onSettle);
  }

  // ---------- 启动（浏览器才跑 tick；node 仅 load） ----------
  var lastSaveAt = 0;
  var lastSnap = ""; // P2：上一 tick 的全存档状态指纹（比对检测「任何数值变动」）
  function boot() {
    if (typeof window === "undefined") { load(); loadSettings(); return { fresh: true }; }
    var r = load();
    loadSettings(); // 设置与存档同刻加载（独立键）
    // 后台节流对策（G1）：页面隐藏/关闭落一次档，回到前台补算离开的差值
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { saveNow(); saveSettings(); }
      else offlineSettle();
    });
    window.addEventListener("pagehide", function () { saveNow(); saveSettings(); });
    setInterval(function () {
      settleStep();
      emit("tick", { now: Date.now() });
      var now = Date.now();
      // v1.9：定时落盘间隔读 settings.autosaveSec（设置面板可调 30/60/120/300s）
      var gap = (loadSettings().autosaveSec || 30) * 1000;
      // P2（2026-11-28 用户诉求"有任何游戏内数值变动即为存档"）：全存档状态指纹比对（saveFingerprint
      //   覆盖 灵石/背包/境界/盆/市场/战斗/宗门/flags/流水账本 等全分支，排除记账 t 与派生 hash），
      //   取代 P1 的 S.player.cult 单字段代理 → 任何数值变动 = 3s 节流落盘（强杀/断电最多丢 ~3s 状态）；
      //   无变动 → 保持 autosaveSec 周期兜底（省 IO）。每 tick 一次 ~20KB stringify（<1ms，1Hz 可忽略）。
      //   settleStep 只走 boot setInterval（sim 走 offlineSettle 不调此路径），sim 零漂移不受影响。
      var snap = S ? saveFingerprint(S) : "";
      var changed = snap !== lastSnap;
      lastSnap = snap;
      var saveGap = changed ? Math.min(3000, gap) : gap;
      if (now - lastSaveAt >= saveGap) { lastSaveAt = now; saveNow(); }
    }, 1000);
    return r;
  }

  api = {
    reg: reg, modules: modules,
    on: on, off: off, emit: emit, onSettle: onSettle,
    FLOW_CAP: FLOW_CAP, flow: flow, flowItem: flowItem,
    get save() { return S; },
    now: function () { return Date.now(); },
    rng: rng, rngStream: rngStream,
    money: money,
    load: load, saveNow: saveNow, boot: boot,
    // 设置（v1.9 批次J/K）：独立键持久化 + 存档信息
    get settings() { return loadSettings(); },
    loadSettings: loadSettings, saveSettings: saveSettings, setSettings: setSettings,
    saveInfo: saveInfo,
    setName: setName, // v1.10：首开命名（trim/1~12 字校验 + 落盘）
    unlocked: unlocked, unlockInfo: unlockInfo,
    SLOT_COUNT: SLOT_COUNT, activeSlot: activeSlot, slots: slots, switchSlot: switchSlot, newSave: newSave,
    offlineSettle: offlineSettle, settleStep: settleStep,
    sign: sign, verify: verify, migrate: migrate, registerOfflineHook: registerOfflineHook,
    exportSave: exportSave, importSave: importSave, verifyImport: verifyImport,
    _defaultSave: defaultSave, // 测试/sim 注入用
    _setSaveForTest: function (s) { S = s; },
    _settleHooks: settleHooks, // 测试钩子（smoke #106 临时钩子摘除；v1.32 V129 后续段跑 offlineSettle 不受残留污染）
    _saveFingerprint: saveFingerprint, // P2 测试钩子：全存档状态指纹（smoke #118）
    _offlineDeduction: offlineDeduction // v1.19 T2 测试钩子：离线 80% 效率回扣（smoke #121）
  };
  return api;
});
