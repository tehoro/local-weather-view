// Look for a date change in hourly brackets, then bisect to the minute.
// UTC arithmetic keeps repeated hours and fractional offsets unambiguous.
function dayBoundaries(origin, end, calendar) {
  const result = [], day = n => calendar.format(origin + n * 60000);
  let prev = day(0);
  for (let start = 0; start < end; start += 60) {
    let lo = start, hi = Math.min(end, start + 60);
    const next = day(hi);
    if (next === prev) continue;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (day(mid) === prev) lo = mid;
      else hi = mid;
    }
    result.push(hi);
    prev = next;
  }
  return result;
}

export function todayRange(zone, origin, end, stride, now = Date.now()) {
  const calendar = new Intl.DateTimeFormat("en-CA", {
    timeZone:zone, year:"numeric", month:"numeric", day:"numeric",
  });
  const key = calendar.format(now);
  const marks = [0, ...dayBoundaries(origin,end,calendar), end];
  for (let i=1; i<marks.length; i++) {
    if (calendar.format(origin + marks[i-1]*60000) !== key) continue;
    const from = Math.ceil(marks[i-1]/stride)*stride;
    const to = Math.floor(marks[i]/stride)*stride;
    if (from < to) return [from,to];
  }
  return null;
}

export function timelineLabels({scene,endMinute,origin,$,bar,formatTime,zoneAt}, browser=window){
  const {document,ResizeObserver}=browser;
  const localDay=new Intl.DateTimeFormat("en-GB",{timeZone:scene.zone,weekday:"short",day:"numeric"});
  const dayAt=n=>localDay.format(origin+n*60000);
  for(const [id,n] of [["seekStart",0],["seekEnd",endMinute]]){
    const span=$(id);
    span.prepend(dayAt(n)+" · ");
  }
  const markers=document.createElement("div"), tip=document.createElement("div");
  markers.id="dayTicks";tip.id="dragDate";tip.hidden=true;
  for(const e of [markers,tip]){e.setAttribute("aria-hidden","true");$("seek").append(e)}
  function mark(n,label,now=false){
    const tick=document.createElement("span");
    tick.style.left=100*n/endMinute+"%";
    tick.textContent=label; tick.className=now?"now":"midnight";
    markers.append(tick);
    return tick;
  }
  // Compute real day boundaries, including short/long days and half-hour zones.
  for (const minute of dayBoundaries(origin,endMinute,localDay))
    mark(minute,dayAt(minute));
  const nowTick=mark(0,"Now",true);
  function align(){
    const width=bar.clientWidth-18;
    markers.style.width=Math.max(0,width)+"px";
    const parent=$("seek").getBoundingClientRect(), box=bar.getBoundingClientRect();
    markers.style.left=box.left-parent.left+9+"px";
    markers.style.top=box.top-parent.top+box.height/2+"px";
    const n=(Date.now()-origin)/60000;
    nowTick.hidden=n<0||n>endMinute||!!scene.study;
    nowTick.style.left=100*Math.max(0,Math.min(1,n/endMinute))+"%";
    let prev=-100;
    for(const tick of markers.children){
      const x=tick.offsetLeft;
      const tight=x<27||width-x<27||(tick!==nowTick && x-prev<55)||(!tick.classList.contains("now")&&!nowTick.hidden&&Math.abs(x-nowTick.offsetLeft)<55);
      tick.classList.toggle("tickOnly",tight);
      if(!tight)prev=x;
    }
  }
  new ResizeObserver(align).observe(bar);
  document.addEventListener("visibilitychange",align);
  browser.setInterval(()=>{if(!document.hidden)align()},60000);
  let fade;
  function bubble(){
    const n=bar.valueAsNumber,t=origin+n*60000;
    const title=dayAt(n)+" · "+formatTime(t)+" "+zoneAt(t);
    tip.textContent=title;tip.hidden=false;
    bar.setAttribute("aria-valuetext",title);
    const x=bar.getBoundingClientRect().left+9+(bar.clientWidth-18)*n/endMinute;
    const guard=tip.offsetWidth/2+6;
    tip.style.left=Math.min(browser.innerWidth-guard,Math.max(guard,x))-$("seek").getBoundingClientRect().left+"px";
    clearTimeout(fade);fade=setTimeout(()=>tip.hidden=true,1500);
  }
  bar.addEventListener("input",bubble);
  bar.addEventListener("pointerdown",bubble);
  bar.addEventListener("pointercancel",()=>tip.hidden=true);
  return dayAt;
}
