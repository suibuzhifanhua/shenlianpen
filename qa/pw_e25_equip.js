(function () {
  var G = window.XGame, E = window.XGameEquipment, out = {};
  // force realm so equipment tab is unlocked
  G.save.player.realm = "zhuji";
  G.save.player.layer = 5;
  G.save.money = 500000;
  // give quality to two pieces (deterministic, no rng): rare(2) weapon w/ 2 affixes, fine(1) armor w/ 1 affix
  if (!G.save.flags) G.save.flags = {};
  if (!G.save.flags.equipQ) G.save.flags.equipQ = {};
  G.save.flags.equipQ["l_sword"] = { q: 2, affixes: [{ stat: "atk", pct: 8 }, { stat: "cult", pct: 5 }] };
  G.save.flags.equipQ["l_armor"] = { q: 1, affixes: [{ stat: "armor", pct: 6 }] };
  G.save.equip.weapon = { key: "l_sword", refine: 2 };
  G.save.equip.armor = { key: "l_armor", refine: 1 };
  G.save.inv.l_sword = 2;
  G.save.inv.l_armor = 1;
  // API-level quality assertions (deterministic)
  out.swordQ = E.qualityOf("l_sword").id;
  out.swordAffixN = E.qualityOf("l_sword").affixes.length;
  out.armorQ = E.qualityOf("l_armor").id;
  out.armorAffixN = E.qualityOf("l_armor").affixes.length;
  out.cultMult = E.cultMult();
  // activate equipment tab and render
  window.XGameTabs.activate("equipment");
  var body = document.getElementById("equipment-body");
  out.panelActive = !!(body && body.parentElement && body.parentElement.classList.contains("active"));
  out.eqBadges = body ? body.querySelectorAll(".eq-q").length : 0;
  out.rareBadges = body ? body.querySelectorAll(".eq-q.eq-q2").length : 0;
  out.fineBadges = body ? body.querySelectorAll(".eq-q.eq-q1").length : 0;
  out.normalBadges = body ? body.querySelectorAll(".eq-q.eq-q0").length : 0;
  out.affixSpans = body ? body.querySelectorAll(".eq-aff").length : 0;
  out.equipSlots = body ? body.querySelectorAll(".eq-slot").length : 0;
  out.bagButtons = body ? body.querySelectorAll("[data-eq]").length : 0;
  out.errs = window.__errs.length;
  return JSON.stringify(out);
})()
