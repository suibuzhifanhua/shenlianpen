(function () {
  var G = window.XGame, A = window.XGameAuto, Cult = window.XGameCultivate;
  var out = { step: "auto-breakthrough" };
  // 场景 A：托管下满层 + 有突破丹 → 离线结算自动突破 + 连点渡天劫
  G.save.player.realm = "zhuji";
  G.save.player.layer = 10;
  G.save.inv.l_jindan = 1;
  G.save.money = 100000;
  A.setOn(true);
  out.canBreak = !!Cult.canBreakthrough().ok;
  var rep = G.offlineSettle(1000);
  out.btRep = (rep && rep.breakthrough) ? rep.breakthrough : null;
  out.realm = G.save.player.realm;
  out.layer = G.save.player.layer;
  out.brokeToJindan = (G.save.player.realm === "jindan" && G.save.player.layer === 1 && !Cult.trib.state());
  // 场景 B：门控——炼气层突破保留手动（托管不自动突破）
  G.save.player.realm = "qi";
  G.save.player.layer = 12;
  G.save.inv.l_zhuxi = 1;
  A.setOn(true);
  var rep2 = G.offlineSettle(1000);
  out.btRep2 = (rep2 && rep2.breakthrough) ? rep2.breakthrough : null;
  out.gateRealm = G.save.player.realm;
  out.gateKeptQi = (G.save.player.realm === "qi");
  A.setOn(false);
  out.errs = (window.__errs || []).length;
  return JSON.stringify(out);
})()
