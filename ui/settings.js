// 设置弹窗 UI（v1.9 批次J/K）：音频开关/音量 + 自动存档间隔/状态 + 版本信息
// 设置持久化走 G.setSettings（独立键 xgame_settings，跟随设备不跟随角色）；
// 不新增事件（契约事件清单冻结）：面板开着时靠 tick 1Hz 刷新「上次保存」
(function (root, factory) {
  factory(root);
})(typeof window !== "undefined" ? window : globalThis, function (W) {
  var G = W.XGame;
  var el = null;
  var open = false;

  function fmtT(t) {
    if (!t) return "尚未";
    var d = new Date(t);
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }

  function ensure() {
    if (el || !W.document) return;
    el = W.document.createElement("div");
    el.id = "set-modal";
    el.innerHTML =
      '<div class="set-mask" data-close="1"></div>' +
      '<div class="set-box"><div class="set-head"><h3>设置</h3>' +
      '<button class="btn ghost" data-close="1">关闭</button></div>' +
      // 音频
      '<div class="set-sec"><h4>音频</h4>' +
      '<label class="set-row"><input type="checkbox" data-set="music">' +
      '<span class="set-name">背景音乐</span>' +
      '<input type="range" min="0" max="100" data-vol="musicVol" class="set-vol">' +
      '<span class="set-volnum" data-volnum="musicVol"></span></label>' +
      '<label class="set-row"><input type="checkbox" data-set="sfx">' +
      '<span class="set-name">音效</span>' +
      '<input type="range" min="0" max="100" data-vol="sfxVol" class="set-vol">' +
      '<span class="set-volnum" data-volnum="sfxVol"></span>' +
      '<button class="btn ghost" data-test="1">试听</button></label>' +
      '<div class="sub set-hint">音量 0 等同关闭；音乐为游戏内置生成音，无需下载</div></div>' +
      // 存档
      '<div class="set-sec"><h4>存档</h4>' +
      '<div class="set-row"><span class="set-name">自动存档间隔</span>' +
      '<select data-set="autosaveSec" class="set-sel">' +
      '<option value="30">30 秒</option><option value="60">60 秒</option>' +
      '<option value="120">2 分钟</option><option value="300">5 分钟</option></select></div>' +
      '<div class="set-row"><span class="set-name">上次保存</span><span class="set-val" id="set-last">-</span></div>' +
      // v1.52 UX 批：导入导出从背包弹窗底部提到设置页直调（G.exportSave/G.importSave）
      '<div class="set-row set-saveops">' +
      '<button class="btn ghost" data-savbtn="export">导出存档</button>' +
      '<button class="btn ghost" data-savbtn="import">导入存档</button></div>' +
      '<textarea id="set-save-ta" rows="4" spellcheck="false" placeholder="点击「导出存档」生成全文；或在此粘贴存档文本后点「导入存档」"></textarea>' +
      '<div class="sub set-hint">导出：全选复制后妥善保存。导入：仅校验通过后整体替换当前存档，失败不影响现有进度</div>' +
      '<div class="sub set-hint">关键状态变化（突破/破关/转世/悟道/洞天等）即时保存；关闭/切后台再存一次</div></div>' +
      // 窗口（v1.26 后台运行/系统托盘；小窗改按需打开，miniWin 自动开已停用）
      '<div class="set-sec"><h4>窗口</h4>' +
      '<div class="set-row"><span class="set-name">点关闭时</span>' +
      '<select data-set="closeAction" class="set-sel">' +
      '<option value="ask">询问（二选一）</option>' +
      '<option value="minimize">直接缩小到后台（托盘）</option>' +
      '<option value="quit">直接关闭游戏</option></select></div>' +
      '<label class="set-row"><input type="checkbox" data-set="titleStatus">' +
      '<span class="set-name">窗口标题显示境界/灵石</span></label>' +
      '<div class="sub set-hint">点关闭/最小化会缩小到系统托盘后台继续修炼（离线照常结算不掉进度）；状态小窗在标题栏「状态小窗」按钮或托盘右键菜单打开，悬浮于桌面随时查看进度</div></div>' +
      // v1.52 UX 批：动画总开关（settings.anim 惰性键，缺省=开；html.no-anim 全局禁动画）
      '<div class="set-sec"><h4>显示</h4>' +
      '<label class="set-row"><input type="checkbox" data-set="anim">' +
      '<span class="set-name">游戏内动画（庆典特效/氛围粒子/突破金闪）</span></label>' +
      '<div class="sub set-hint">关闭后所有动画与过渡静止（内容不受影响）；系统跟随「减少动态效果」时同样静止</div></div>' +
      // 关于
      '<div class="set-sec"><h4>关于</h4>' +
      '<div class="set-row"><span class="set-name">游戏版本</span><span class="set-val" id="set-ver">-</span></div>' +
      '<div class="set-row"><span class="set-name">存档体积</span><span class="set-val" id="set-size">-</span></div>' +
      '</div></div>';
    W.document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var t = e.target;
      if (t === el || (t.getAttribute && t.getAttribute("data-close") === "1")) { close(); return; }
      if (t.getAttribute && t.getAttribute("data-test") === "1") {
        if (W.XGameSound) { W.XGameSound.sfx("pill"); W.XGameSound.sfx("grotto"); }
        return;
      }
      // v1.52：存档导入/导出直调（与背包弹窗同口径，复用 G.exportSave/G.importSave）
      var sv = t.getAttribute && t.getAttribute("data-savbtn");
      if (sv === "export") {
        var ta = el.querySelector("#set-save-ta");
        if (ta) { ta.value = G.exportSave(); if (ta.select) ta.select(); }
        G.emit("toast", { msg: "存档已导出，请全选复制保存" });
        return;
      }
      if (sv === "import") {
        var ta2 = el.querySelector("#set-save-ta");
        if (!ta2 || !ta2.value.trim()) { G.emit("toast", { msg: "请先粘贴存档文本" }); return; }
        var r = G.importSave(ta2.value);
        G.emit("toast", { msg: r.ok ? "存档已导入" : "导入失败：" + r.reason + "（当前存档未动）" });
        if (r.ok) render();
        return;
      }
      var sk = t.getAttribute && t.getAttribute("data-set");
      if (sk) {
        var patch = {};
        // 复选框=0/1；下拉：数字串（autosaveSec）转 number，字符串（closeAction）保持原值
        var raw = (t.type === "checkbox") ? (t.checked ? 1 : 0) : t.value;
        patch[sk] = (typeof raw === "string" && raw !== "" && !isNaN(+raw)) ? +raw : raw;
        G.setSettings(patch);
        applySound();
        render();
        return;
      }
      var vk = t.getAttribute && t.getAttribute("data-vol");
      if (vk) {
        var pv = {};
        pv[vk] = +t.value;
        G.setSettings(pv);
        applySound();
        render();
      }
    });
    el.addEventListener("input", function (e) {
      var t = e.target;
      var vk = t.getAttribute && t.getAttribute("data-vol");
      if (!vk) return;
      var pv = {};
      pv[vk] = +t.value;
      G.setSettings(pv);
      applySound();
      var num = el.querySelector('[data-volnum="' + vk + '"]');
      if (num) num.textContent = t.value + "%";
    });
    W.document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && open) close();
    });
  }

  function applySound() {
    if (W.XGameSound) {
      W.XGameSound.apply();
      W.XGameSound.startMusic(); // 已在手势（打开面板即点击）后，安全
    }
  }

  function render() {
    if (!open || !el || !G.save) return;
    var s = G.settings;
    var cb = el.querySelector('[data-set="music"]');
    if (cb) cb.checked = !!s.music;
    cb = el.querySelector('[data-set="sfx"]');
    if (cb) cb.checked = !!s.sfx;
    var r1 = el.querySelector('[data-vol="musicVol"]');
    if (r1) r1.value = s.musicVol;
    var r2 = el.querySelector('[data-vol="sfxVol"]');
    if (r2) r2.value = s.sfxVol;
    var n1 = el.querySelector('[data-volnum="musicVol"]');
    if (n1) n1.textContent = s.musicVol + "%";
    var n2 = el.querySelector('[data-volnum="sfxVol"]');
    if (n2) n2.textContent = s.sfxVol + "%";
    var sel = el.querySelector('[data-set="autosaveSec"]');
    if (sel) sel.value = String(s.autosaveSec);
    var ca = el.querySelector('[data-set="closeAction"]');
    if (ca) ca.value = (s.closeAction && String(s.closeAction)) || "ask";
    var ts = el.querySelector('[data-set="titleStatus"]');
    if (ts) ts.checked = !!s.titleStatus;
    var an = el.querySelector('[data-set="anim"]');
    if (an) an.checked = s.anim !== 0; // v1.52：缺省（undefined）= 开
    applyAnim();
    var info = G.saveInfo();
    var last = el.querySelector("#set-last");
    if (last) last.textContent = fmtT(info.lastT) + "（每 " + (info.autosaveSec >= 60 ? (info.autosaveSec / 60) + " 分钟" : info.autosaveSec + " 秒") + "）";
    var ver = el.querySelector("#set-ver");
    if (ver) ver.textContent = "深炼盆 · 闭关放置（存档 v" + info.version + "）";
    var size = el.querySelector("#set-size");
    if (size) size.textContent = (info.bytes / 1024).toFixed(1) + " KB";
  }

  function openSet() { ensure(); open = true; el.style.display = "block"; render(); }
  function close() { open = false; if (el) el.style.display = "none"; }

  // v1.52：动画总开关落地——settings.anim=0 → html.no-anim（CSS 全局禁动画+静态兜底见 main.css）
  function applyAnim() {
    if (!W.document || !W.document.documentElement || !G.settings) return;
    W.document.documentElement.classList.toggle("no-anim", G.settings.anim === 0);
  }
  applyAnim(); // 启动即应用（老档无 anim 键 → 不挂类，行为不变）

  W.XGameSettingsUI = { open: openSet, close: close, render: render, applyAnim: applyAnim };
  G.on("tick", function () { render(); applyAnim(); });
});
