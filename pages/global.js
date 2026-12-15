// Local civil time at the launch point. No geolocation or time service required.
import tzlookup from "./zones.js";
export const duration = 36*60;
export function zone(lat,lon) {
  try {
    const name = tzlookup(lat,lon);
    return new Intl.DateTimeFormat("en",{timeZone:name}).resolvedOptions().timeZone;
  } catch { return "UTC"; }
}
export function startMinute() {
  return Math.floor(Date.now()/60000)*60000;
}
export function midday(start,timeZone) {
  const format = new Intl.DateTimeFormat("en-GB",{timeZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  for (let i=0;i<duration;) {
    const [h,m]=format.format(start+i*60000).split(":").map(Number);
    const delta=(2160-h*60-m)%1440;
    if (!delta) return i;
    i+=Math.min(delta,60); // Recheck local time across daylight saving changes.
  }
  return 0;
}

export function picker(pin,saved,build) {
  const $=id=>document.getElementById(id);
  const start=startMinute();
  let offset=Math.min(duration,Math.max(0,Number(saved?.step||0)*60+Number(saved?.minute||0)));
  $("extent").textContent="World map";
  $("query").placeholder="New York or 40.71, -74.01";
  document.querySelector("h1+p").textContent="Pick a launch point to explore the terrain and watch the sun and shadows move.";
  document.querySelector("section > small:last-child").textContent="36 hours from now · Clear sky without forecast data · WebGPU required";
  document.querySelector("footer").textContent="Terrain © Mapterhorn · Place search by Open-Meteo / GeoNames";
  $("run").hidden=true;
  document.querySelector('[for="run"]').style.display='none';
  const label=document.querySelector('[for="step"]');
  label.textContent="Time at viewpoint";
  const range=document.createElement("input");
  range.type="range"; range.min=0; range.max=duration; range.step=1;
  range.style.width="100%";
  range.setAttribute("aria-label","Time at viewpoint to the minute");
  const buttons=document.createElement("div");
  buttons.className="flex";
  $("step").after(range,buttons);
  let fmt, timeZone;
  function select(minutes) {
    offset=minutes;
    range.value=offset;
    const time=fmt.format(start+offset*60000);
    range.setAttribute("aria-valuetext",time);
    if($("step").lastElementChild?.dataset.custom) $("step").lastElementChild.remove();
    if(minutes%60) {
      const option=new Option(time,minutes);
      option.dataset.custom="1";
      $("step").add(option);
    }
    $("step").value=minutes;
  }
  for(const [text,at] of [["Now",()=>0],["Next midday",()=>midday(start,timeZone)]]) {
    const button=document.createElement("button");
    button.textContent=text;button.type="button";button.onclick=()=>select(at());
    buttons.append(button);
  }
  function refresh(){
    const p=pin();
    timeZone=zone(p.lat,p.lon);
    fmt=new Intl.DateTimeFormat("en-GB",{timeZone,weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZoneName:"short"});
    $("step").replaceChildren();
    for(let i=0;i<=duration;i+=60) $("step").add(new Option(fmt.format(start+i*60000),i));
    select(offset);
  }
  refresh();
  $("step").onchange=()=>select(+$("step").value);
  range.oninput=()=>select(+range.value);
  $("go").disabled=false;
  $("go").textContent="Open drone view →";
  $("go").onclick=()=>{
    const p=pin(), step=Math.floor(offset/60), minute=offset%60;
    sessionStorage.setItem("viewpointglobal",JSON.stringify({...p,step,minute}));
    const q=new URLSearchParams({global:1,start,step,minute,lat:p.lat,lon:p.lon,name:p.name,axis:p.bearing,height:300,pitch:-18,photo:1});
    if(+p.lat===46.204 && +p.lon===6.152){ q.set("height","95"); q.set("pitch","-3"); }
    if(+p.lat===-36.8413 && +p.lon===174.7654){ q.set("height","210"); q.set("pitch","-2"); }
    if(build)q.set("v",build);
    location.href="view.html?"+q;
  };
  return refresh;
}

export async function launch(url,adapter,status,terrain,streamTerrain,solar) {
  const q=url.searchParams;
  const p={lat:+q.get("lat"),lon:+q.get("lon"),bearing:+q.get("axis"),step:+q.get("step"),name:(q.get("name")||"Map point").slice(0,76),fine:true,global:true};
  if (!(q.has("lat") && q.has("lon") && Math.abs(p.lat)<=85 && Math.abs(p.lon)<=180 && p.bearing>=0 && p.bearing<=360 && Number.isInteger(p.step) && p.step>=0 && p.step<=36))
    throw Error("Choose a point on the world map.");
  const start=+q.get("start")||startMinute();
  if(!Number.isSafeInteger(start)||start<0||start>8640000000000000-36*3600000)throw Error("Invalid start time");
  if(q.get("noon")==="1"){
    const offset=midday(start,zone(p.lat,p.lon));
    p.step=Math.floor(offset/60);
    q.set("minute",offset%60);
    q.set("step",p.step);
    q.delete("noon");
  }
  q.set("start",start);
  history.replaceState(null,"",url);
  const $=id=>document.getElementById(id);
  document.title="Global · "+p.name;
  $("placeTitle").textContent=p.name;
  $("model").textContent="Global · Sun and shadows";
  $("back").href="./?global=1";
  document.body.classList.add("globalView");
  const style=document.createElement("style");
  style.textContent=`#readings,#flightWeather,#graph,#skySwitch,#met,#units,#clouds,#village,#line,#label,#driftOption,#rainOption,#fall,#pause,#quick label:has(#chartSwitch){display:none!important}
  #strip {display:flex!important;justify-content:space-between} #direction{margin-left:auto}`;
  document.head.append(style);
  $("weather").querySelector("summary").textContent="Time and playback";
  $("more").querySelector("summary").textContent="View and performance";
  for(const help of document.querySelectorAll("#options > small")) {
    help.textContent=help.textContent.replace("watch the weather","watch the sunlight change").replace(/Surface readings.*Reset returns/,"Reset returns");
  }
  $("smooth").checked=true;
  document.querySelector("footer").textContent="Global · Terrain © Mapterhorn";
  const a=Math.sin(p.bearing*Math.PI/180), b=Math.cos(p.bearing*Math.PI/180);
  status("Building the terrain…");
  const land=await terrain(p,status);
  const detail=land.detail;
  const iso=step=>new Date(start+step*3600000).toISOString();
  const light=(step,east=0,north=0)=>solar(new Date(start+step*3600000),p.lat+north/111160,
    p.lon+east/(111320*Math.cos(p.lat*Math.PI/180)),a,b);
  globalThis.localPack={
    id:"pages",global:true,light,request:p,place:p.name,target:"Initial view",lat:p.lat,lon:p.lon,
    model:"global",minutes:60,km:0,zone:zone(p.lat,p.lon),run:iso(0),times:[iso(p.step)],defaultHour:0,
    steps:Array.from({length:37},(_,i)=>i),bearing:p.bearing,pitch:-18,fov:66,
    base:land.base,eye:land.base+4,modelHeights:[],patch:land.patch,
    streamTerrain:(publish,unavailable)=>streamTerrain({...p,detail},publish,unavailable),preparedTerrain:!!land.preset,
  };
  $("eye").textContent=land.base+4+" m";
  document.querySelector("header .muted").textContent="Global · "+(detail?"Detailed terrain":"Regional terrain");
  // The renderer binds a single empty volume throughout playback.
  Object.assign(globalThis,{viewerAdapter:adapter,sun:[light(p.step)],weather:[[0,0,0,0,0]],snow:[[]],
    swath:{cells:[],z:[],amount:[[],[]]},localData:{far:land.far,peak:land.peak,alps:land.alps,h0:new ArrayBuffer(4096*254)}});
  status("Drawing the view…");
}
