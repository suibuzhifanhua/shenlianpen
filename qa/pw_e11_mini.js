(function(){
  var lines=[
    {k:"境界",v:"筑基 5层"},
    {k:"修为",v:"46%",bar:46},
    {k:"突破",v:"丹 1/1"},
    {k:"关卡",v:"4-3"},
    {k:"暴露",v:"34/100"},
    {k:"灵石",v:"1.69 极"},
    {k:"每日",v:"已领"},
    {k:"托管",v:"已开"}
  ];
  window.__setSt(lines);
  var card=document.getElementById("card");
  var rect=card.getBoundingClientRect();
  var rows=Array.prototype.slice.call(document.querySelectorAll("#lines .row"));
  var foot=document.querySelector(".foot");
  var footRect=foot.getBoundingClientRect();
  var vals=rows.map(function(r){
    var v=r.querySelector(".v");
    var vr=v.getBoundingClientRect();
    return {v:v.textContent,clip:v.scrollWidth>v.clientWidth+1,rightGap:Math.round(rect.right-vr.right)};
  });
  var bar=!!document.querySelector(".bar-fill");
  return JSON.stringify({
    cardW:Math.round(rect.width),
    cardH:Math.round(rect.height),
    rowCount:rows.length,
    barExists:bar,
    footBottom:Math.round(footRect.bottom),
    cardBottom:Math.round(rect.bottom),
    footFits:footRect.bottom<rect.bottom,
    vals:vals
  });
})()
