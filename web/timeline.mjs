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

// Use the viewer's solar centre and level horizon, as in the clear-sky
// picker. UTC minutes also handle short/long civil days and the date line.
export function solarEvents(origin,end,lat,lon,solar) {
  const up = n=>solar(new Date(origin+n*60000),lat,lon,0,1)[2]>=0;
  let previous=up(-1);
  const events=[];
  for(let n=0;n<=end;n++){
    const above=up(n);
    if(above!==previous) events.push({minute:n,rise:above});
    previous=above;
  }
  return events;
}

// Keep labels tappable even for short nights, without moving their ticks.
export function labelPositions(points,width,size) {
  let end=-size/2;
  const positions=points.map(x=>end=Math.max(x,end+size));
  end=width+size/2;
  for(let i=positions.length-1;i>=0;i--)positions[i]=end=Math.min(positions[i],end-size);
  return positions;
}

function eventButtons({scene,origin,endMinute,bar,seek,dayAt,formatTime,zoneAt,jump,position},doc) {
  const row=doc.createElement("div");
  row.id="sunTimes";
  seek.append(row);
  const now=doc.createElement("button");
  now.type="button";now.textContent="Now";now.id="jumpNow";
  now.onclick=()=>jump(Math.min(endMinute,Math.max(0,Math.floor((Date.now()-origin)/60000))));
  seek.append(now);
  let last, signature,items=[];
  function update() {
    const pos=position();
    if(last && Math.hypot(pos.x-last.x,pos.y-last.y)<2000)return;
    last=pos;
    const events=solarEvents(origin,endMinute,pos.lat,pos.lon,scene.solar);
    const next=JSON.stringify(events);
    if(signature===next)return;
    signature=next;
    row.replaceChildren();
    items=events.map(({minute,rise})=>{
      const t=origin+minute*60000;
      const button=doc.createElement("button");
      const label=rise?"Sunrise":"Sunset";
      button.type="button";button.className=rise?"sunrise":"sunset";
      button.title=label+" · "+dayAt(minute)+" · "+formatTime(t)+" "+zoneAt(t);
      button.setAttribute("aria-label",button.title);
      button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20h20M6 17a6 6 0 0 1 12 0M2 15h1M4 9l2 2M20 9l-2 2M21 15h1M12 2v6'+(rise?'M9 5l3-3 3 3':'M9 5l3 3 3-3')+'"/></svg>';
      const time=doc.createElement("span");
      button.append(time);
      const tick=doc.createElement("i");
      tick.style.left=100*minute/endMinute+"%";
      button.onclick=()=>jump(minute, label);
      row.append(button,tick);
      return {time,button,minute,t};
    });
    seek.classList.toggle("hasSun",items.length>0);
    align();
  }
  function align() {
    const width=Math.max(0,bar.clientWidth-18);
    const left=bar.getBoundingClientRect().left-seek.getBoundingClientRect().left+9;
    row.style.width=width+"px";row.style.left=left+"px";
    if(items.length && width>0) {
      const size=Math.min(96,width/items.length);
      const xs=labelPositions(items.map(({minute})=>minute*width/endMinute),width,size);
      row.classList.toggle("small",size<90);
      items.forEach(({button,time,t},i)=>{
        button.style.left=xs[i]+"px";button.style.width=size+"px";
        time.textContent=size<52?"":size<90?new Date(t).toLocaleTimeString("en-GB",{timeZone:scene.zone,hour:"2-digit",minute:"2-digit"}):formatTime(t);
      });
    }
    const n=(Date.now()-origin)/60000;
    now.hidden=n<0||n>endMinute||!!scene.study;
    now.style.left=left+Math.min(width-21,Math.max(21,n/endMinute*width))+"px";
  }
  update();
  return {align,update};
}

export function timelineLabels({scene,endMinute,origin,$,bar,formatTime,zoneAt,jump,position}, browser=window){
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
  const nowTick=mark(0,jump?"":"Now",true);
  const events=jump && scene.solar && eventButtons({scene,origin,endMinute,bar,seek:$("seek"),dayAt,
    formatTime,zoneAt,position,jump:(minute,label)=>{
      if (bar.disabled)return;
      jump(minute);
      bubble(label||"Now");
    }},document);
  if(events)dayAt.updateSun=events.update;
  function align(){
    const width=bar.clientWidth-18;
    markers.style.width=Math.max(0,width)+"px";
    const parent=$("seek").getBoundingClientRect(), box=bar.getBoundingClientRect();
    markers.style.left=box.left-parent.left+9+"px";
    markers.style.top=box.top-parent.top+box.height/2+"px";
    const n=(Date.now()-origin)/60000;
    nowTick.hidden=n<0||n>endMinute||!!scene.study;
    nowTick.style.left=100*Math.max(0,Math.min(1,n/endMinute))+"%";
    events?.align();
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
  function bubble(event){
    const n=bar.valueAsNumber,t=origin+n*60000;
    const title=dayAt(n)+" · "+formatTime(t)+" "+zoneAt(t);
    tip.textContent=typeof event==="string"?event+" · "+title:title;tip.hidden=false;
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
