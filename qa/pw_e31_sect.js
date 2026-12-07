// E31 宗门任务链 E2E · 浏览器注入脚本（qa/pw_e31_sect.js）[E4 v1.46 只写不跑]
// 作用：在浏览器端（http://127.0.0.1:18923 页面）注入执行——跳命名弹窗 → 清 flags.sect →
//       读 chainInfo（week/step0/终局材料）→ 造当前步材料 → 宗门页断言任务链卡（宗门任务链/
//       宗门 Lv 文案 + 交付按钮可点）→ 点交付 → step 0→1 + 贡献/contribTotal 入账断言 →
//       连交至终步（bonus 50000 + done + chainWeeks=1）→ 宗门 Lv 1（累计 144000 ≥ levelStep 100000）→
//       丹铺乘区实测（zhuji shopLv1 ×1h = floor(150×1.02)=153）→ 已完成态 UI 文案 → console 0 错误。
//
// 【lead 执行说明】
//   1. 启动 exe 或 launch.py（pywebview http 端口 18923）→ 浏览器/注入通道打开页面。
//   2. 本脚本内容【零单引号】（playwright-cli eval 包装铁律）：lead 用 base64 atob 注入最稳——
//      base64 -w0 qa/pw_e31_sect.js 得 s → eval(atob("s"))；直接 run-code 注入亦可。
//   3. 断言读点（返回 JSON）：
//      out.cardOk = true（链卡含「宗门任务链」与「宗门 Lv」）；
//      out.stepOk = true（交付后 step 0→1）；out.contribOk = true（贡献入账）；
//      out.totalOk = true（flags.sect.contribTotal 入账）；out.done = true（终步完成态）；
//      out.chainWeeks = 1（跨周累计）；out.level = 1（144000 → Lv1）；out.levelOk = true；
//      out.shopOk = true（丹铺收入 153 = floor(150×1.02)，+2%×Lv1）；out.doneCardOk = true（已完成态文案）；
//      out.errs = 0（console 错误计数）。
//   4. 截图：lead 在注入后用 playwright-cli screenshot 截宗门页任务链卡（等级行+交付按钮）一张。
//   5. 重跑注意：脚本清 flags.sect 可重复注入；若中断返回 JSON 含 step/fail 信息便于定位。
//
// 注意：本脚本只写不跑（e4-impl 禁令）；由 lead 在收尾 E2E 时执行。
(function () {
  var out = { step: "sect-chain-e4-e2e" };
  window.__errs = window.__errs || [];
  window.addEventListener("error", function (e) { window.__errs.push(String(e && e.message || e)); });
  var G = window.XGame, S = window.XGameSect, SU = window.XGameSectUI, TB = window.XGameTabs, A = window.XGameAlchemy;
  if (!G || !S || !SU || !TB || !A) return JSON.stringify({ step: out.step, fatal: "XGame/XGameSect/XGameSectUI/XGameTabs/XGameAlchemy 未加载" });
  // 跳命名弹窗（新档）+ 清链槽（可重复注入）
  var ns = document.getElementById("name-skip");
  if (ns) ns.click();
  delete G.save.flags.sect;
  // 读链信息（惰性锚定本周）
  var ci = S.chainInfo();
  if (!ci || !ci.item) return JSON.stringify({ step: out.step, fail: "chainInfo 为空或无当前步" });
  out.week = ci.week;
  out.step0 = ci.step;
  out.item = ci.item;
  out.level0 = ci.level;
  if (!(out.step0 === 0 && out.level0 === 0)) return JSON.stringify({ step: out.step, fail: "新档应为 step0/Lv0", ret: out });
  // 造料：当前步材料入包
  G.save.inv[ci.item] = ci.qty;
  // 宗门页：任务链卡断言（等级行 + 交付按钮亮起）
  TB.activate("sect");
  SU.render();
  var el = document.getElementById("sect-body");
  if (!el) return JSON.stringify({ step: out.step, fail: "sect-body 不存在" });
  out.card = el.textContent;
  out.cardOk = !!(out.card && out.card.indexOf("宗门任务链") >= 0 && out.card.indexOf("宗门 Lv") >= 0);
  var btn = el.querySelector("[data-act=\"chaindel\"]");
  if (!btn || btn.disabled) return JSON.stringify({ step: out.step, fail: "交付按钮缺失或未亮", card: out.card });
  // 点交付：step 0→1 + 贡献/contribTotal 入账（UI onclick 内含 render）
  var contrib0 = G.save.sect.contrib;
  var per = ci.contrib;
  btn.click();
  var ci1 = S.chainInfo();
  out.step1 = ci1.step;
  out.stepOk = ci1.step === 1;
  out.contribOk = G.save.sect.contrib === contrib0 + per;
  out.totalOk = !!(G.save.flags.sect && G.save.flags.sect.contribTotal === per);
  if (!(out.stepOk && out.contribOk && out.totalOk)) return JSON.stringify({ step: out.step, fail: "步 1 交付断言失败", ret: out });
  // 连交步 2-5：终步 bonus 50000 + done + chainWeeks=1
  var i, cj, res;
  for (i = 1; i < ci.total; i++) {
    cj = S.chainInfo();
    G.save.inv[cj.item] = cj.qty;
    res = S.chainDeliver();
    if (!(res && res.ok)) return JSON.stringify({ step: out.step, fail: "步 " + (i + 1) + " 交付失败", ret: res });
  }
  cj = S.chainInfo();
  out.done = !!cj.done;
  out.chainWeeks = cj.chainWeeks;
  out.level = cj.level;
  // 累计贡献 = 步贡献总和(94000) + bonus(50000) = 144000 → Lv1（≥ levelStep 100000）
  out.levelOk = out.done && out.chainWeeks === 1 && out.level === 1;
  if (!out.levelOk) return JSON.stringify({ step: out.step, fail: "终步/周数/等级断言失败", ret: out });
  // 丹铺乘区实测：zhuji shop=1.5 ×shopLv1 ×1h = 150 → Lv1 ×1.02 = floor 153
  G.save.player.realm = "zhuji";
  G.save.alchemy.shopLv = 1;
  var m0 = G.save.money;
  var got = A.shopIncome(3600e3);
  out.shop = got;
  out.shopOk = got === Math.floor(150 * 1.02) && G.save.money === m0 + got;
  // 已完成态 UI：本周任务链已完成文案 + 交付按钮不再出现
  SU.render();
  var el2 = document.getElementById("sect-body");
  out.doneCardOk = !!(el2 && el2.textContent.indexOf("本周任务链已完成") >= 0 && !el2.querySelector("[data-act=\"chaindel\"]"));
  out.errs = window.__errs.length;
  return JSON.stringify(out);
})();
