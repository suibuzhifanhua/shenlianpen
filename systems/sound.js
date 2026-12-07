// 深炼盆 · sound 音频（v1.9 批次K）
// 全 WebAudio 合成音，零外部资源（沿用项目零外部图片政策，exe 打包零负担）。
// 双通道：SFX（事件驱动短音）+ BGM（生成式五声音阶环境音，rngStream(seed+777777) 可复算）。
// 浏览器自动播放策略：AudioContext 首次用户手势（任意 click）后才 create/resume，
// 因此 BGM 实际从玩家第一次点击后起（放置游戏天然有操作，无感）。
// 音量/开关实时读 G.settings（core 独立键持久化，设置面板即时生效）。
// node（sim/smoke）不加载本文件（无 window）；UMD 导出仅为契约一致性。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameSound = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  if (typeof window === "undefined") return { sfx: function () {}, apply: function () {}, startMusic: function () {} };
  var G = window.XGame;
  var AC = null, sfxGain = null, musicGain = null, musicTimer = null, musicRng = null;
  var MUSIC_SALT = 777777; // BGM 生成随机盐（与灵象 1000003 / 洞天 900000 错开）
  var MUSIC_STEP_MS = 3000; // 每 3s 一个音符决策节拍
  // C 宫五声（低八度，环境音底色）+ 高五声点缀
  var SCALE_LO = [130.81, 146.83, 164.81, 196.00, 220.00]; // C3 D3 E3 G3 A3
  var SCALE_HI = [261.63, 293.66, 329.63, 392.00, 440.00]; // C4 D4 E4 G4 A4

  function st() { return (G && G.settings) || {}; }

  // 首次手势后才建 AudioContext（自动播放策略）；suspended 态 resume
  function ctx() {
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    if (!AC) {
      AC = new Ctor();
      sfxGain = AC.createGain();
      sfxGain.connect(AC.destination);
      musicGain = AC.createGain();
      musicGain.connect(AC.destination);
      apply();
    }
    if (AC.state === "suspended") { AC.resume(); }
    return AC;
  }

  // 设置 → 增益（总音量映射：0-100 → 0-0.5 / 0-0.22，环境音刻意压低）
  function apply() {
    var s = st();
    if (sfxGain) sfxGain.gain.value = (s.sfx ? (s.sfxVol || 0) / 100 : 0) * 0.5;
    if (musicGain) musicGain.gain.value = (s.music ? (s.musicVol || 0) / 100 : 0) * 0.22;
  }

  // 单音：osc + 包络（快起慢落，避免爆音）
  function tone(freq, at, dur, type, vol, dest) {
    var c = ctx();
    if (!c) return;
    var t0 = c.currentTime + (at || 0);
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = type || "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol || 0.5), t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(dest || sfxGain);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  // SFX 音序表：[freq, 起始偏移s, 时长s, 波形, 音量]（无 magic number 说明：
  // 全部取自五声/八度关系，点击=高频短促、成丹=上行双音、突破=四连上行琶音）
  var SFX = {
    click: [[660, 0, 0.04, "square", 0.35]],
    settle: [[440, 0, 0.09, "sine", 0.7], [660, 0.08, 0.12, "sine", 0.7]],
    pill: [[523.25, 0, 0.1, "triangle", 0.8], [783.99, 0.09, 0.14, "triangle", 0.8]],
    break: [[523.25, 0, 0.12, "sine", 0.9], [659.25, 0.1, 0.12, "sine", 0.9], [783.99, 0.2, 0.12, "sine", 0.9], [1046.5, 0.3, 0.3, "sine", 0.9]],
    win: [[392, 0, 0.08, "square", 0.4], [523.25, 0.07, 0.08, "square", 0.4], [659.25, 0.14, 0.15, "square", 0.45]],
    grotto: [[659.25, 0, 0.25, "sine", 0.6], [880, 0.2, 0.4, "sine", 0.6]],
    denied: [[180, 0, 0.12, "sawtooth", 0.3]],
    // B4 斗法 SFX：card=出牌（短促轻点击变体，三角波高频）/ hit=结束回合（低频敲击，敌我交手厚重感）
    card: [[783.99, 0, 0.05, "triangle", 0.35]],
    hit: [[130.81, 0, 0.1, "sawtooth", 0.4]],
    // O2 里程碑：xianle=转世仙乐（约 0.68s 上行双音，C5→G5 纯五度悠长收束，沿用五声/八度音程惯例）
    xianle: [[523.25, 0, 0.3, "sine", 0.75], [783.99, 0.28, 0.4, "sine", 0.75]]
  };

  function sfx(name) {
    var s = st();
    if (!s.sfx) return;
    var c = ctx();
    if (!c) return;
    var seq = SFX[name] || SFX.click;
    for (var i = 0; i < seq.length; i++) {
      tone(seq[i][0], seq[i][1], seq[i][2], seq[i][3], seq[i][4], sfxGain);
    }
  }

  // BGM：每 3s 一拍，25% 概率留白（呼吸感）；低音五声为主，30% 叠高八度回响
  function musicTick() {
    var s = st();
    if (!s.music) return;
    var c = ctx();
    if (!c) return;
    if (!musicRng) musicRng = G.rngStream(((G.save && G.save.seed) || 1) + MUSIC_SALT);
    if (musicRng() < 0.25) return; // 留白
    var lo = SCALE_LO[Math.floor(musicRng() * SCALE_LO.length)];
    tone(lo, 0, 2.8, "sine", 0.5 + musicRng() * 0.5, musicGain);
    if (musicRng() < 0.3) {
      var hi = SCALE_HI[Math.floor(musicRng() * SCALE_HI.length)];
      tone(hi, 0.5, 2.2, "sine", 0.28, musicGain);
    }
  }

  function startMusic() {
    if (musicTimer) return;
    musicTimer = setInterval(musicTick, MUSIC_STEP_MS);
  }

  // ---------- 事件接线（订阅契约事件清单既有事件，不新增） ----------
  G.on("basin:settled", function () { sfx("settle"); });
  G.on("pill:done", function (p) { sfx(p && p.ok === false ? "denied" : "pill"); });
  G.on("realm:up", function () { sfx("break"); });
  G.on("combat:stage", function () { sfx("win"); });
  G.on("grotto:found", function () { sfx("grotto"); });
  G.on("talent:up", function () { sfx("pill"); });
  // B4 斗法音效：dufa:state 按 payload 分发（出牌 play→card / 结束回合 endTurn→hit / settle 且 win→复用 win）；
  //   道行升级 dufa:levelup→复用 break 琶音。dufa 事件全为玩家动作路径触发，浏览器端才有订阅，零漂移安全。
  G.on("dufa:state", function (p) {
    var why = p && p.why;
    if (why === "play") sfx("card");
    else if (why === "endTurn") sfx("hit");
    else if (why === "settle" && p.result === "win") sfx("win");
  });
  G.on("dufa:levelup", function () { sfx("break"); });

  // O2 失败音效接线：toast 文案含失败关键词（不足/失败/无法/拒绝）→ denied 低鸣。
  // 同秒节流：托管批量失败会连发多条失败 toast，1s 内只响一次防音效轰炸。
  // 浏览器端订阅（node/sim 不加载本文件），触发条件只读 toast 文案，不改任何行为语义。
  var lastDeniedAt = 0;
  G.on("toast", function (p) {
    var msg = (p && p.msg) || "";
    if (!/不足|失败|无法|拒绝/.test(msg)) return;
    var now = Date.now();
    if (now - lastDeniedAt < 1000) return;
    lastDeniedAt = now;
    sfx("denied");
  });

  // O2 里程碑音效（事件名经 grep systems/ 实证：reborn.js:102 / codex.js:175 / sect.js:169，payload 不用）：
  //   转世完成 reborn:done → 新增长音 xianle；图鉴成就 codex:ach → 复用 grotto；宗门晋阶 sect:rankup → 复用 break。
  G.on("reborn:done", function () { sfx("xianle"); });
  G.on("codex:ach", function () { sfx("grotto"); });
  G.on("sect:rankup", function () { sfx("break"); });

  // 按钮点击音（document 级委托，.btn 通用）+ 首手势解锁 AudioContext
  document.addEventListener("click", function (e) {
    var c = ctx();
    if (c && !musicTimer) startMusic();
    var t = e && e.target;
    if (t && t.closest && t.closest(".btn")) sfx("click");
  });

  var api = { sfx: sfx, apply: apply, startMusic: startMusic, _ctx: ctx };
  G.reg("sound", api);
  return api;
});
