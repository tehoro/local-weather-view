import {civilDay} from "./civil.mjs?v=e1ea8ee5b20f";
import { solar } from "./weather.js?v=e1ea8ee5b20f";
import { replayCover } from "./study.js?v=e1ea8ee5b20f";
import { localClock } from "./time.mjs?v=e1ea8ee5b20f";
export { localClock };
import {destination} from "./terrain.js?v=e1ea8ee5b20f";
// Local civil time at the launch point. No geolocation or time service required.
import tzlookup from "./zones.js?v=e1ea8ee5b20f";
export const duration = 36*60;
export function zone(lat,lon) {
  if(lat>=-78.45 && lat<=-76.55 && lon>=164.6 && lon<=170.4) return "Pacific/Auckland";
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

// Match the renderer's solar elevation. Look for an upward crossing over
// the full timeline, including at the date line and during polar seasons.
export function sunrise(start,lat,lon) {
  const above = minute => solar(new Date(start+minute*60000),lat,lon,0,1)[2]>=0;
  let up=above(-1);
  for(let minute=0;minute<=duration;minute++){
    const next=above(minute);
    if(next&&!up)return minute;
    up=next;
  }
  return null;
}

export function picker(pin,build,target,previousStart) {
  const $=id=>document.getElementById(id);
  const start=previousStart||startMinute();
  let offset, dawn;
  const label=document.createElement("label");
  label.htmlFor="clearTime";
  const steps=document.createElement("select");
  steps.id="clearTime";
  $("clear").replaceChildren(label,steps);
  const range=document.createElement("input");
  range.type="range"; range.min=0; range.max=duration; range.step=1;
  range.style.width="100%";
  range.setAttribute("aria-label","Time at viewpoint to the minute");
  const buttons=document.createElement("div");
  buttons.className="flex";
  steps.after(range,buttons);
  let optionLabel, timeZone;
  function select(minutes) {
    offset=minutes;
    range.value=offset;
    const time=optionLabel(start+offset*60000);
    range.setAttribute("aria-valuetext",time);
    if(steps.lastElementChild?.dataset.custom) steps.lastElementChild.remove();
    if(minutes%60) {
      const option=new Option(time,minutes);
      option.dataset.custom="1";
      steps.add(option);
    }
    steps.value=minutes;
  }
  for(const [text,at] of [["Now",()=>0],["Sunrise",()=>dawn],["Midday",()=>midday(start,timeZone)]]) {
    const button=document.createElement("button");
    button.textContent=text;button.type="button";button.onclick=()=>select(at());
    buttons.append(button);
  }
  function refresh(){
    const p=pin();
    timeZone=zone(p.lat,p.lon);
    optionLabel=localClock(timeZone).option;
    steps.replaceChildren();
    for(let i=0;i<=duration;i+=60) steps.add(new Option(optionLabel(start+i*60000),i));
    dawn=sunrise(start,p.lat,p.lon);
    buttons.children[1].disabled=dawn===null;
    label.textContent=dawn===null?"Local time · No sunrise in these 36 hours":"Time at viewpoint";
    const requested = Math.round((target-start)/60000);
    const landmark = !!p.pose || !!californiaView(p) || (+p.lat===39.97753 && +p.lon===-105.27275) ||
      (+p.lat===39.743 && +p.lon===-104.99412) ||
      (+p.lat===39.97843 && +p.lon===-105.27438) ||
      (+p.lat===39.74316 && +p.lon===-104.99764);
    select(requested>=0 && requested<=duration ? requested :
      landmark ? midday(start,timeZone) : dawn ?? midday(start,timeZone));
  }
  refresh();
  steps.onchange=()=>select(+steps.value);
  range.oninput=()=>select(+range.value);
  $("go").disabled=false;
  $("go").textContent="Open clear-sky view →";
  $("go").onclick=()=>{
    const p=pin(), step=Math.floor(offset/60), minute=offset%60;
    try {
      sessionStorage.setItem("viewpointglobal",JSON.stringify({...p,step,minute}));
      sessionStorage.setItem("lastViewpointKey","global");
    } catch {}
    const q=new URLSearchParams({global:1,start,step,minute,lat:p.lat,lon:p.lon,name:p.name,axis:p.bearing,height:30,pitch:-3,photo:1});
    applyLandmarkView(q,p);
    if(p.webcam){q.set("webcam",p.webcam);q.delete("height");q.delete("pitch");}
    if(+p.lat===-36.8413 && +p.lon===174.7654){ q.set("pitch","-2"); }
    if(+p.lat===29.9747 && +p.lon===31.1445){ q.set("pitch","-6"); q.set("fov","75"); }
    if(+p.lat===29.97572 && +p.lon===31.13824){ q.set("pitch","-16"); q.set("fov","75"); }

    if(build)q.set("v",build);
    if(!window.rememberMap||window.rememberMap(q))location.href="view.html?"+q;
  };
  return () => start + offset*60000;
}

export async function launch(url,adapter,status,terrain,streamTerrain,solar,study,era) {
  const q=url.searchParams;
  const p={lat:+q.get("lat"),lon:+q.get("lon"),bearing:+q.get("axis"),step:+q.get("step"),name:(q.get("name")||"Map point").slice(0,76),fine:true,global:true};
  if (!(q.has("lat") && q.has("lon") && Math.abs(p.lat)<=85 && Math.abs(p.lon)<=180 && p.bearing>=0 && p.bearing<=360 && Number.isInteger(p.step) && p.step>=0 && p.step<=(q.has("day")?52:36)))
    throw Error("Choose a point on the world map.");
  const day=q.has("day")?civilDay(q.get("day"),zone(p.lat,p.lon)):null;
  if(era && (day?.start!==era.start||day.length/day.minutes!==(era.count??24)))throw Error("Historical time zone mismatch");
  const sky=day?await import("./sky-day.mjs?v=e1ea8ee5b20f"):null;
  const start=day?.start??(+q.get("start")||startMinute());
  const minutes=day?.minutes??60,count=day?day.length/minutes:36;
  if(day && (!q.has("step")||p.step>count)){
    p.step=Math.floor(day.noon/minutes);
    q.set("step",p.step);
    q.set("minute",day.noon%minutes);
  }
  if(!Number.isSafeInteger(start)||(!day && start<0)||start>8640000000000000-36*3600000)throw Error("Invalid start time");
  if(!day && (q.get("noon")==="1" || (!q.has("step") && !q.has("minute")))){
    const offset=(q.get("noon")==="1"?null:sunrise(start,p.lat,p.lon)) ?? midday(start,zone(p.lat,p.lon));
    p.step=Math.floor(offset/60);
    q.set("minute",offset%60);
    q.set("step",p.step);
    q.delete("noon");
  }
  q.set("start",start);
  history.replaceState(history.state,"",url);
  const $=id=>document.getElementById(id);
  document.title="Global · "+p.name;
  $("placeTitle").textContent=p.name;
  $("model").textContent=era?"ERA5 · Hourly reanalysis · ~31 km":day?"Time Machine · Clear sky":"Global · Sun and shadows";
  document.body.classList.add(era?"eraView":"globalView");
  const style=document.createElement("style");
  style.textContent=`#readings,#flightWeather,#graph,#skySwitch,#met,#units [data-unit="temperature"],#units [data-unit="rain"],#clouds,#village,#line,#label,#driftOption,#rainOption,#fall,#pause,#quick label:has(#chartSwitch){display:none!important}
  #strip {display:flex!important;justify-content:space-between} #direction{margin-left:auto}`;
  if(era){
    style.textContent="#village,#line,#label{display:none!important}";
    document.querySelector("#met summary b").textContent="ERA5 meteogram";
    document.querySelector("#met small").textContent="Surface at current location · Interpolated ERA5 · Precipitation for the preceding hour · Snow in water equivalent · Arrows point downwind";
  }
  document.head.append(style);
  $("weather").querySelector("summary").textContent="Time and playback";
  $("more").querySelector("summary").textContent="View and performance";
  if(!era)for(const help of document.querySelectorAll("#options > small")) {
    help.textContent=help.textContent.replace("watch the weather","watch the sunlight change").replace(/Surface readings.*Reset returns/,"Reset returns");
  }
  $("smooth").checked=true;
  document.querySelector("footer").textContent="Global · Terrain © Mapterhorn";
  const a=Math.sin(p.bearing*Math.PI/180), b=Math.cos(p.bearing*Math.PI/180);
  status("Building the terrain…");
  const cover=day?null:study?replayCover(study):globalCover(p,start).catch(error=>{console.warn(error);return null;});
  const land=await terrain(p,status);
  const detail=land.detail;
  const iso=step=>new Date(start+step*minutes*60000).toISOString();
  const light=(step,east=0,north=0)=>solar(new Date(start+step*minutes*60000),p.lat+north/111160,
    p.lon+east/(111320*Math.cos(p.lat*Math.PI/180)),a,b);
  const cam=q.has("webcam") ? await import("./webcam.js?v=e1ea8ee5b20f") : null;
  const camera=cam?.cameras.find(c=>c.id===q.get("webcam") && c.lat===p.lat && c.lon===p.lon);
  const webcam=camera ? {camera,time:start+p.step*3600000+(+q.get("minute")||0)*60000} : null;
  if(camera)$("titleBlock").append(cam.cameraLink(camera,()=>webcam.time));
  globalThis.localPack={
    webcam,day,sky,era,
    id:"pages",global:true,cover,light,request:p,place:p.name,target:"Initial view",lat:p.lat,lon:p.lon,
    model:"global",minutes,km:0,zone:zone(p.lat,p.lon),run:iso(0),times:[iso(p.step)],defaultHour:0,
    steps:Array.from({length:count+1},(_,i)=>i),bearing:p.bearing,pitch:camera?.pitch??-3,fov:camera?cam.openingFov(camera,innerWidth/innerHeight):66,
    base:land.base,eye:land.base+4,modelHeights:[],patch:land.patch,
    streamTerrain:(publish,unavailable)=>streamTerrain({...p,detail},publish,unavailable),preparedTerrain:!!land.preset,
  };
  document.querySelector("header .muted").textContent="Global · "+(detail?"Detailed terrain":"Regional terrain");
  // The renderer binds a single empty volume throughout playback.
  Object.assign(globalThis,{viewerAdapter:adapter,sun:[light(p.step)],weather:[[0,0,0,0,0]],snow:[[]],
    swath:{cells:[],z:[],amount:[[],[]]},localData:{far:land.far,peak:land.peak,alps:land.alps,h0:era?era.hour(p.step):new ArrayBuffer(4096*254)}});
  status("Drawing the view…");
}

// Resample the same 0.1° IFS fields as Weather Explorer into the viewer's
// rotated terrain coordinates. A 3 km mesh spans the entire distant DEM.
const side=129, cells=side*side, points=101*101;
const root="https://lwv-fields.neilgordon.workers.dev/ifs/";
export function coverGrid({lat,lon,bearing}){
  const a=Math.sin(bearing*Math.PI/180), b=Math.cos(bearing*Math.PI/180);
  const tiles=new Map();
  for(let i=0;i<cells;i++){
    const u=(i%side-64)*3,v=(Math.floor(i/side)-64)*3;
    const [latitude,longitude]=destination(lat,lon,u*a-v*b,u*b+v*a);
    const x=((longitude+360)%360)*10;
    const y=(90-latitude)*10;
    const name=[x,y].map(t=>String(Math.floor(t/100)).padStart(2,"0")).join("-")+".bin.gz";
    if(!tiles.has(name))tiles.set(name,[]);
    const dx=x%1,dy=y%1;
    tiles.get(name).push([i,Math.floor(x%100)+101*Math.floor(y%100),
      [(1-dx)*(1-dy),dx*(1-dy),(1-dx)*dy,dx*dy]]);
  }
  return tiles;
}

export function fillCover(out, data, samples){
  if(data.length!==points*7)throw Error("Incomplete IFS cover");
  const offsets=[0,1,101,102];
  // Keep six existing ground layers in renderer order, then add sea ice.
  const order=[0,2,3,4,5,6,1];
  for(const [i,index,w] of samples){
    for(let j=0;j<7;j++){
      const c=order[j],base=index+c*points;
      let sum=0,weight=0;
      for(let k=0;k<4;k++){
        const value=data[base+offsets[k]];
        if(value===65535)continue;
        sum+=value*w[k]; weight+=w[k];
      }
      out[j*cells+i]=weight?sum/weight/([2,4,6].includes(c)?5000:65534):0;
    }
  }
}

async function readCover(path,binary=false){
  for(let attempt=0;attempt<2;attempt++){
    try{
      const r=await fetch(root+path,{signal:AbortSignal.timeout(10000)});
      if(!r.ok)throw Error("IFS cover unavailable");
      if(!binary)return await r.json();
      const raw=await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      return new Uint16Array(raw);
    }catch(e){if(attempt)throw e;}
  }
}

export async function globalCover(p,start){
  const latest=await readCover("latest.json");
  const end=start+duration*60000;
  for(const run of [latest.run,latest.previous_run]){
    if(!/^\d{10}$/.test(run))continue;
    const meta=await readCover(run+"/manifest.json");
    const times=meta.times.map(Date.parse);
    if(meta.run!==run || meta.surface_cover?.path!=="surface-cover-v6" ||
       meta.surface_cover.format!==3 || times[0]>start || times.at(-1)<end)continue;
    const grid=coverGrid(p), maps=new Map(), jobs=[];
    for(let i=0;i<times.length;i++){
      if(times[i+1]<=start || times[i-1]>=end)continue;
      const map=new Float32Array(cells*7);
      maps.set(times[i],map);
      const path=run+"/surface-cover-v6/"+String(meta.steps[i]).padStart(3,"0")+"/";
      for(const [name,samples] of grid)
        jobs.push(async()=>fillCover(map,await readCover(path+name,true),samples));
    }
    async function lane(){while(jobs.length)await jobs.shift()();}
    await Promise.all(Array.from({length:5},lane));
    return {run,side,at(step,half){
      const t=start+step*3600000, i=times.findIndex(v=>v>=t);
      if(times[i]===t)return Uint16Array.from(maps.get(t),half);
      const a=maps.get(times[i-1]),b=maps.get(times[i]);
      const f=(t-times[i-1])/(times[i]-times[i-1]);
      return Uint16Array.from(a,(v,k)=>half(v+(b[k]-v)*f));
    }};
  }
  throw Error("No IFS cover for these dates");
}

function californiaView(p) {
  const views = [[34.1308, -118.3213, 35, 14, 47], [34.058, -118.244, 170, 0, 73], [37.8274, -122.489, 80, -5, 73], [37.799, -122.392, 130, -3, 75], [37.8, -122.402, 145, 0, 64]];
  const row = views.find(([lat,lon])=>lat===+p.lat && lon===+p.lon);
  if(row) return {height:row[2],pitch:row[3],fov:row[4]};
}

export function applyLandmarkView(q,p) {
    for (const k of ["height","pitch","fov"]) if (Number.isFinite(p.pose?.[k])) q.set(k,p.pose[k]);
    const ca = californiaView(p);
    if(ca) for(const [k,v] of Object.entries(ca)) q.set(k,v);
    if(+p.lat===39.97753 && +p.lon===-105.27275) { q.set("height",55); q.set("pitch","-1"); }
    if(+p.lat===39.743 && +p.lon===-104.99412) {
      q.set("height",12);
      q.set("pitch",1);
      q.set("fov",78);
    }
}
