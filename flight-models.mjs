import { dataset } from "./nz.js?v=517d1846d0ce";
import { iconRuns, roots } from "./icon.js?v=517d1846d0ce";
import { modelKey } from "./drone-map.mjs?v=517d1846d0ce";

const names={cook:"WRF 1 km",nz:"WRF 5 km",iconz:"ICON-NZ 13 km",iconau:"ICON-AU 13 km",
  ch:"ICON-CH1 1 km",eu:"ICON-EU 6.5 km",hrrr:"HRRR 3 km",amps:"AMPS 890 m"};
const km={cook:1,nz:5};

export function atMinute(run, time) {
  const {run:id, steps, minutes=60}=run;
  if (!/^\d{10}$/.test(id) || !steps?.length || !(minutes>0)) return null;
  const start=Date.UTC(+id.slice(0,4),+id.slice(4,6)-1,+id.slice(6,8),+id.slice(8));
  const elapsed=(time-start)/60000;
  const step=Math.floor(elapsed/minutes), minute=elapsed-step*minutes;
  if(!Number.isInteger(minute)||!steps.includes(step)||(minute&&!steps.includes(step+1)))return null;
  return {cycle:id,spacing:minutes,step,minute};
}

async function matchingRun(key,time,wrf) {
  if(!km[key]) {
    const runs=await iconRuns(key);
    return runs.map(r=>atMinute(r,time)).find(Boolean);
  }
  const current=await wrf;
  for(const cycle of new Set([current.cycle,current.previous].filter(Boolean))) {
    const src=cycle===current.cycle?current:await dataset(cycle);
    if(src.cycle!==cycle)continue;
    const r=await fetch(src.base+km[key]+"/manifest.json",{signal:AbortSignal.timeout(10000)});
    if(!r.ok)continue;
    const run=await r.json();
    const stamp=run.run===cycle && atMinute(run,time);
    if(stamp)return stamp;
  }
}

// Always start from a clean query. Old grid offsets, saved cases and
// forecast-specific flags cannot carry over to a new launch point.
export function continuationURL(base, key, stamp, state) {
  const {lat,lon,az,pitch,fov,height,time,hold,speed,settings}=state;
  const bearing=((az%360)+360)%360;
  const url=new URL("view.html",base);
  const q=url.searchParams;
  const fields={lat,lon,axis:bearing,bearing,pitch,fov,height:Math.max(2,Math.round(height)),
    drone:1,hold,travel:speed};
  if(key==="global") {
    const start=Math.max(0,Math.floor(time/3600000)*3600000-12*3600000);
    Object.assign(fields,{global:1,start,step:Math.floor((time-start)/3600000),minute:time/60000%60});
  } else {
    Object.assign(fields,stamp);
    if(km[key])fields.nz=km[key];
    if(key==="iconz"||key==="iconau"||key==="eu")fields.icon={iconz:"nz",iconau:"au",eu:"eu"}[key];
    if(key==="amps"||key==="hrrr")fields.model=key;
  }
  for(const [k,v] of Object.entries(fields))q.set(k,v);
  for(const k of ["photo","buildings","haze","rainbows","halos","skyLabels"])
    if(settings.has(k))q.set(k,settings.get(k));
  return url.href;
}

export async function offerModels(scene,state,reason,relaunch) {
  const {lat,lon,time}=state;
  const dialog=document.createElement("dialog");
  dialog.id="flightModels";
  dialog.setAttribute("aria-labelledby","flightHeading");
  dialog.innerHTML=`<h2 id="flightHeading"></h2><p></p><div role="status"></div>
    <section></section><small>Opens a new flight here at the same time and height above ground. The drone will hover.</small>
    <button type="button" autofocus>Cancel</button>`;
  const cancel=dialog.querySelector("button");
  const status=dialog.querySelector("div");
  const options=dialog.querySelector("section");
  dialog.querySelector("h2").textContent=reason || "Change model";
  dialog.querySelector("p").textContent=lat.toFixed(4)+"°, "+lon.toFixed(4)+"° · "+state.clock;
  cancel.onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  document.querySelector("figure").append(dialog);
  dialog.showModal();
  if(Math.abs(lat)>85||Math.abs(lon)>180) {
    status.textContent="Outside the world map. Choose a nearer point.";
    return;
  }
  function choice(label,key,stamp) {
    const link=document.createElement("a");
    link.textContent=label;
    link.href=continuationURL(location.href,key,stamp,state);
    link.dataset.model=key;
    return link;
  }
  if(!scene.global || relaunch)options.append(choice("Terrain and clear skies","global"));
  status.textContent="Checking forecasts for this minute…";
  try {
    const {footprints,available}=await import("./regions.js?v=517d1846d0ce");
    if (!dialog.open) return;
    const keys=available(footprints,lat,lon).filter(k=>
      (relaunch || k!==modelKey(scene)) && (km[k]||roots[k]));
    const wrf=keys.some(k=>km[k]) ? dataset() : null;
    let failed=false;
    const rows=keys.map(key=>{
      const row=document.createElement("div");
      options.insertBefore(row,options.querySelector('[data-model="global"]'));
      return row;
    });
    await Promise.all(keys.map(async (key,i)=>{
      try {
        const stamp=await matchingRun(key,time,wrf);
        if(!dialog.open || !stamp)return;
        const label=(key===modelKey(scene)?"Restart with ":"")+names[key];
        const item=choice(label,key,stamp);
        const sub=document.createElement("span");
        sub.textContent=stamp.cycle.slice(6,8)+" "+new Date(Date.UTC(+stamp.cycle.slice(0,4),+stamp.cycle.slice(4,6)-1,1))
          .toLocaleString("en-GB",{month:"short",timeZone:"UTC"})+" "+stamp.cycle.slice(8)+" UTC run";
        item.append(sub);
        rows[i].replaceWith(item);
      } catch { failed=true; }
    }));
    status.textContent=failed?"Some forecasts could not be checked.":
      options.querySelector('a:not([data-model="global"])')?"Available at this time":"No other forecast covers this point and time.";
  } catch {
    status.textContent="Forecast coverage could not be checked.";
  }
}
