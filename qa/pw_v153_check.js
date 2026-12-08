// v1.53 H1 批 exe 实跑核验（playwright-core 自包含版，替代 playwright-cli）
// 打开 http://127.0.0.1:18923/ → 注入 console hook → 等 4s（游戏 tick）→ eval 状态 → 截图 → 汇总 console 错误
// 用法：node qa/pw_v153_check.js（exe 需在运行中）
"use strict";
var PW = require("C:/Users/A1/.workbuddy/binaries/node/workspace/node_modules/playwright-core");
var OUT = "qa/shot_v154_dom.png";

(async function () {
  var browser = await PW.chromium.launch({
    executablePath: "C:/Users/A1/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe",
    headless: true
  });
  var page = await browser.newPage();
  var errs = [];
  page.on("console", function (m) { if (m.type() === "error") errs.push(String(m.text()).slice(0, 200)); });
  page.on("pageerror", function (e) { errs.push("pageerror: " + String(e).slice(0, 200)); });
  await page.addInitScript(function () {
    window.__ce = [];
    var oe = console.error;
    console.error = function () { window.__ce.push([].slice.call(arguments)); return oe.apply(console, arguments); };
    window.addEventListener("error", function (e) { window.__ce.push([String(e.message)]); });
  });
  // 入口必须是 /index.html：pywebview http 服务器只路由显式文件，根路径 / 恒 500（exe 窗内走 asset("index.html")）
  await page.goto("http://127.0.0.1:18923/index.html", { waitUntil: "load", timeout: 30000 });
  await page.waitForTimeout(4000);
  var out = await page.evaluate(() => {
    var r = { hasG: !!window.XGame, realm: null, money: null, bodyLen: 0, title: document.title };
    if (window.XGame && window.XGame.save) {
      r.realm = window.XGame.save.player && window.XGame.save.player.realm;
      r.money = window.XGame.save.money;
    }
    r.bodyLen = document.body ? document.body.innerText.length : 0;
    return r;
  });
  await page.screenshot({ path: OUT });
  await browser.close();
  console.log("RESULT " + JSON.stringify({ page: out, consoleErrors: errs.length, errs: errs.slice(0, 5), shot: OUT }));
  process.exit(errs.length > 0 ? 1 : 0);
})().catch(function (e) {
  console.error("FATAL " + e.message);
  process.exit(2);
});
