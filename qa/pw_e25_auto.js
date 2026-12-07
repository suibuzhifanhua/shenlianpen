(function () {
  var A = window.XGameAuto, UI = window.XGameAutoUI, out = {};
  // force a realm where every auto sub-item is unlocked so rows/selects render enabled
  window.XGame.save.player.realm = "zhuji";
  window.XGame.save.player.layer = 5;
  window.XGame.save.money = 500000;
  A.setOn(true);
  UI.open();
  var modal = document.querySelector("#auto-modal");
  out.modalShown = !!(modal && modal.style.display !== "none");
  out.policySelects = modal ? modal.querySelectorAll("select[data-skey]").length : 0;
  out.policySection = modal ? modal.querySelectorAll(".auto-sec-policy").length : 0;
  var skeys = [];
  var svals = {};
  if (modal) {
    modal.querySelectorAll("select[data-skey]").forEach(function (s) {
      skeys.push(s.getAttribute("data-skey"));
      svals[s.getAttribute("data-skey")] = s.value;
      s.disabledFlag = s.disabled;
    });
  }
  out.skeys = skeys;
  out.svals = svals;
  // expected default (middle) values per contract
  out.defFocus = A.policy("focus");
  out.defTempo = A.policy("tempo");
  out.defSpend = A.policy("spend");
  out.defRisk = A.policy("risk");
  out.defStuck = A.policy("stuck");
  out.defSwap = A.policy("swap");
  // master on + sub rows present
  out.masterOn = A.state() ? A.state().on : false;
  out.subRows = modal ? modal.querySelectorAll("label.auto-row[data-row]").length : 0;
  // change a dial and confirm backend reflects it, then restore
  A.setPolicy("focus", "economy");
  out.afterSetFocus = A.policy("focus");
  A.setPolicy("risk", "bold");
  out.afterSetRisk = A.policy("risk");
  // illegal value must fall back to default (whitelist)
  A.setPolicy("spend", "corrupted");
  out.illegalSpend = A.policy("spend");
  // restore middle defaults
  A.setPolicy("focus", "balanced");
  A.setPolicy("tempo", "steady");
  A.setPolicy("spend", "standard");
  A.setPolicy("risk", "standard");
  A.setPolicy("stuck", "auto");
  A.setPolicy("swap", "best");
  out.restoredFocus = A.policy("focus");
  out.restoredRisk = A.policy("risk");
  out.restoredSpend = A.policy("spend");
  // eff helpers at defaults must equal legacy constants
  out.effReserveDefault = A.effReserve();
  out.effWasteCapDefault = A.effWasteCap();
  out.errs = window.__errs.length;
  // NOTE: modal intentionally left open so the next CLI step can screenshot it
  return JSON.stringify(out);
})()
