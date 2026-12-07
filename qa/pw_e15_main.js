(function () {
  var skip = document.getElementById("name-skip");
  if (skip) skip.click();
  var tb = document.getElementById("titlebar");
  var miniBtn = document.getElementById("tb-mini");
  var xg = 0;
  for (var k in window) { if (k.indexOf("XGame") === 0) xg++; }
  var hasTables = typeof window.TABLES !== "undefined";
  return JSON.stringify({
    titlebar: !!tb,
    miniBtn: !!miniBtn,
    xgameGlobals: xg,
    hasTables: hasTables
  });
})()
