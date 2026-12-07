(function(){
  var G = window.XGame;
  var bb = document.querySelector("#basin-body");
  var head1 = bb ? bb.querySelector(".basin-head") : null;
  var barI = bb ? bb.querySelector(".bar > i") : null;
  var trans = barI ? getComputedStyle(barI).transitionProperty : null;
  var willBefore = bb ? getComputedStyle(bb, "::before").willChange : null;
  try { G.emit("tick"); } catch (e) {}
  var head2 = bb ? bb.querySelector(".basin-head") : null;
  var sameNode = !!(head1 && head2 && head1 === head2);
  try { G.emit("tick"); } catch (e) {}
  var head3 = bb ? bb.querySelector(".basin-head") : null;
  var sameNode2 = !!(head2 && head3 && head2 === head3);
  var slots = bb ? bb.querySelectorAll(".slot").length : 0;
  var slotIdx = bb ? bb.querySelectorAll(".slot[data-idx]").length : 0;
  return JSON.stringify({
    hasBasin: !!bb,
    hasHead: !!head1,
    incrementalSameNode: sameNode,
    incrementalSameNode2: sameNode2,
    barTransition: trans,
    basinWillChange: willBefore,
    slots: slots,
    slotsWithDataIdx: slotIdx
  });
})()
