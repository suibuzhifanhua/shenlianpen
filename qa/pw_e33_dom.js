(function () {
  var out = {};
  var m = document.getElementById("dancheng-modal");
  out.modalHTML = m ? m.innerHTML.slice(0, 400) : null;
  var box = m && m.querySelector(".dc-box");
  var cs = box ? getComputedStyle(box) : null;
  out.boxDisplay = cs ? cs.display : null;
  out.boxFlexDir = cs ? cs.flexDirection : null;
  out.modalZ = m ? getComputedStyle(m).zIndex : null;
  var title = m && m.querySelector(".dc-title");
  var tcs = title ? getComputedStyle(title) : null;
  out.titleFontSize = tcs ? tcs.fontSize : null;
  out.titleOpacity = tcs ? tcs.opacity : null;
  var realm = m && m.querySelector("#dc-realm");
  var rcs = realm ? getComputedStyle(realm) : null;
  out.realmFontSize = rcs ? rcs.fontSize : null;
  out.realmText = realm ? realm.textContent : null;
  var honor = m && m.querySelector("#dc-honor");
  var hcs = honor ? getComputedStyle(honor) : null;
  out.honorFontSize = hcs ? hcs.fontSize : null;
  out.honorText = honor ? honor.textContent : null;
  var hits = [];
  var all = document.querySelectorAll("body *");
  for (var i = 0; i < all.length; i++) {
    var el = all[i];
    if (el.children.length === 0 && el.textContent && el.textContent.indexOf("突破") === 0) {
      var r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) hits.push({ tag: el.tagName, cls: String(el.className).slice(0, 40), txt: el.textContent.slice(0, 12), y: Math.round(r.top) });
    }
  }
  out.breakthroughVisible = hits;
  return out;
})()
