(function(){
  var lines=[
    {k:"境界",v:"筑基 5层"},
    {k:"修为",v:"75%",bar:75},
    {k:"突破",v:"丹 1/1"},
    {k:"关卡",v:"4-3"},
    {k:"暴露",v:"56/100"},
    {k:"灵石",v:"2.46 极"},
    {k:"每日",v:"已领"},
    {k:"托管",v:"开"}
  ];
  window.__setSt(lines);
  var card=document.getElementById("card");
  var rect=card.getBoundingClientRect();
  var rows=Array.prototype.slice.call(document.querySelectorAll("#lines .row"));
  var tops=rows.map(function(r){return Math.round(r.getBoundingClientRect().top);});
  var gaps=[];
  for(var i=1;i<tops.length;i++){gaps.push(tops[i]-tops[i-1]);}
  var foot=document.querySelector(".foot");
  var footRect=foot.getBoundingClientRect();
  var vals=rows.map(function(r){
    var v=r.querySelector(".v");
    var vr=v.getBoundingClientRect();
    return {v:v.textContent,clip:v.scrollWidth>v.clientWidth+1,rightGap:Math.round(rect.right-vr.right)};
  });
  var bar=!!document.querySelector(".bar-fill");
  var head=document.querySelector(".head");
  var headRect=head.getBoundingClientRect();
  return JSON.stringify({
    cardW:Math.round(rect.width),
    cardH:Math.round(rect.height),
    rowCount:rows.length,
    barExists:bar,
    headBottom:Math.round(headRect.bottom),
    firstRowTop:tops[0],
    lastRowBottom:Math.round(rows[rows.length-1].getBoundingClientRect().bottom),
    footTop:Math.round(footRect.top),
    footBottom:Math.round(footRect.bottom),
    cardBottom:Math.round(rect.bottom),
    footFits:footRect.bottom<rect.bottom,
    rowGaps:gaps,
    vals:vals
  });
})()
