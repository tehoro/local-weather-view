// Roundshot settings.json coordinates. Fit centre, horizon and roll to
// 15 Dec 2026 skylines. Estimated heights use terrain plus ~8 m where
// provider altitude conflicts with the camera site.
export const gorn = {
  id:"gornergrat",lat:45.98314,lon:7.78331,msl:3110,bearing:265.5,pitch:-1.3,fov:66,
  title:"Gornergrat · Matterhorn",site:"https://gornergrat.roundshot.com/",
  credit:"MGB",owner:"Matterhorn Gotthard Bahn",folder:"654a1a9541a1f0.15183569",
  centre:2269.3/4877,width:4877,horizon:426.1,roll:0,
};
export const cameras = [
  {
    id:"kirchbuehl",lat:46.627035,lon:8.046107,msl:1110,estimated:true,bearing:202,pitch:13,fov:72,
    title:"Grindelwald · Kirchbühl – Eiger",site:"https://kirchbuehl.roundshot.com/",
    credit:"Hotel Kirchbühl",folder:"53a9904e274b39.54073038",
    centre:2708.5/5718,width:5718,horizon:684.8,roll:16.2,
  },{
    id:"maennlichen",lat:46.610971,lon:7.942,msl:2233,estimated:true,bearing:159,pitch:2,fov:72,
    title:"Männlichen · Eiger to Jungfrau",site:"https://maennlichen.roundshot.com/",
    credit:"GGM",owner:"Grindelwald-Männlichen Gondelbahn AG",folder:"5dea20fe356da5.66127651",
    centre:790/5376,width:5376,horizon:439.7,roll:-1.2,
  },{
    id:"birg",lat:46.56235,lon:7.85823,msl:2670,bearing:96,pitch:1,fov:72,
    title:"Birg · Bernese Alps",site:"https://schilthorn.roundshot.com/birg/",
    credit:"Schilthorn",folder:"5639f2324797c3.98380703",
    centre:941.9/5952,width:5952,horizon:505.4,roll:9.5,
  },{
    id:"allmendhubel",lat:46.56413,lon:7.887601,msl:1939,estimated:true,bearing:117,pitch:2,fov:72,
    title:"Mürren · Allmendhubel – Jungfrau",site:"https://schilthorn.roundshot.com/allmendhubel/",
    credit:"Schilthorn",folder:"5639f2dbddec02.49212452",
    centre:3959.4/7840,width:7840,horizon:512.1,roll:13.9,
  },gorn,
];
// Keep the initial rectilinear view inside the cylindrical image vertically,
// including on taller tablet displays. Manual zoom remains unrestricted.
export function openingFov(camera,aspect) {
  const rad=Math.PI/180, focal=camera.width/(2*Math.PI);
  const margin=Math.abs(camera.roll)+3;
  const top=Math.atan((camera.horizon-margin)/focal)-camera.pitch*rad;
  const bottom=Math.atan((1024-camera.horizon-margin)/focal)+camera.pitch*rad;
  return Math.min(camera.fov,2*Math.atan(aspect*Math.tan(Math.min(top,bottom)))/rad);
}
const zone = "Europe/Zurich";
const day = new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
const clock = new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit"});
const label = new Intl.DateTimeFormat("en-GB",{timeZone:zone,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZoneName:"short"});
// Roundshot encodes Swiss wall time in its archive filenames. Derive the
// offset for the date itself, excluding the ambiguous autumn repeat hour.
export function archiveFrame(item,date,camera=gorn) {
  const path = item?.structure?.archiveprev?.url_full;
  const match = /^https:\/\/storage\d*\.roundshot\.com\/[a-f0-9]+\.\d+\/(\d{4}-\d\d-\d\d)\/(\d\d)-(\d\d)-00\/\1-\2-\3-00_archiveprev\.jpg$/.exec(path);
  if (!match || path.split("/")[3]!==camera.folder || match[1]!==date || item.status!=="finished") return null;
  const hm = match[2]+":"+match[3];
  const wall = Date.parse(date+"T"+hm+":00Z");
  if (!Number.isFinite(wall)) return null;
  const times = [wall-3600000,wall-7200000].filter(t=>clock.format(t)===hm && day.format(t)===date);
  return times.length===1 ? {t:times[0],url:path.replace("_archiveprev.jpg","_half.jpg")} : null;
}
const days = new Map();
async function listed(date,camera) {
  const key = camera.id+date;
  if (days.get(key)?.until>Date.now()) return days.get(key).frames;
  const [year,month,d] = date.split("-");
  const url = new URL("archive_sliderfeed.json",camera.site);
  url.search = new URLSearchParams({range:"d",year,month:+month,day:+d});
  const response = await fetch(url,{signal:AbortSignal.timeout(12000),credentials:"omit"});
  if (!response.ok) throw Error("Webcam archive unavailable");
  const {slider_feed} = await response.json();
  const frames = slider_feed.map(i=>archiveFrame(i,date,camera)).filter(Boolean);
  days.set(key,{frames,until:Date.now()+180000});
  return frames;
}
export async function archive(start,end,camera=gorn) {
  const stop = Math.min(end,Date.now());
  if (stop<start) return [];
  const dates = new Set([day.format(stop)]);
  for (let t=start;t<stop;t+=12*3600000) dates.add(day.format(t));
  const results = await Promise.allSettled([...dates].map(date=>listed(date,camera)));
  if (results.every(r=>r.status==="rejected")) throw Error("Webcam archive unavailable");
  return results.flatMap(r=>r.value||[]).filter(f=>f.t>=start&&f.t<=stop).sort((a,b)=>a.t-b.t);
}
export function nearest(frames,t) {
  return frames.reduce((best,f)=>!best || Math.abs(f.t-t)<Math.abs(best.t-t)?f:best,null);
}
export function matchFrame(frames,t) {
  const f=nearest(frames,t);
  return f && Math.abs(f.t-t)<=15*60000 ? f : null;
}
export function fillFrames(select,frames) {
  select.replaceChildren(...frames.map(f=>new Option(label.format(f.t),f.t)));
}

// Rectilinear rays identical to web/ray.wgsl, projected onto a cylindrical
// panorama. Leave angles beyond the camera's vertical coverage unpainted.
export function project(source,canvas,{az,pitch,fov},aspect,camera=gorn) {
  const {data,width:w,height:h} = source;
  const width = canvas.width = Math.min(1440,Math.round(canvas.clientWidth*(globalThis.devicePixelRatio||1)),
    Math.round(1500*aspect));
  if (!width) return;
  const height = canvas.height = Math.round(width/aspect);
  const ctx = canvas.getContext("2d"), out=ctx.createImageData(width,height);
  const rad=Math.PI/180, cos=Math.cos(pitch*rad), sin=Math.sin(pitch*rad);
  const scale=2*Math.tan(fov*rad/2)/width, focal=w/(2*Math.PI);
  const offset=(az-camera.bearing)*rad, cx=w*camera.centre+focal*offset;
  const cy=h*camera.horizon/1024, roll=h*camera.roll/1024;
  for(let y=0;y<height;y++){
    const v=(y+.5-height/2)*scale, forward=cos+v*sin, up=sin-v*cos;
    for(let x=0;x<width;x++){
      const u=(x+.5-width/2)*scale;
      const delta=Math.atan2(u,forward);
      const row=cy+roll*Math.sin(offset+delta)-focal*up/Math.sqrt(forward*forward+u*u);
      if (!(row>=0 && row<h-1)) continue;
      const col=(cx+focal*delta+2*w)%w;
      const a=Math.floor(col), b=Math.floor(row), fx=col-a, fy=row-b;
      const i=4*(b*w+a), j=4*(b*w+(a+1)%w), stride=4*w, k=4*(y*width+x);
      for(let c=0;c<3;c++)
        out.data[k+c]=(1-fy)*((1-fx)*data[i+c]+fx*data[j+c])+
                       fy*((1-fx)*data[i+stride+c]+fx*data[j+stride+c]);
      out.data[k+3]=255;
    }
  }
  ctx.putImageData(out,0,0);
}

async function panorama(frame,signal) {
  const response = await fetch(frame.url,{signal,credentials:"omit"});
  if (!response.ok) throw Error("Image unavailable");
  const image = await createImageBitmap(await response.blob());
  try {
    const buffer = document.createElement("canvas");
    buffer.width = image.width;
    buffer.height = image.height;
    const ctx = buffer.getContext("2d");
    ctx.drawImage(image,0,0);
    return ctx.getImageData(0,0,image.width,image.height);
  } finally { image.close(); }
}

export function compare(start,end,seek,reset,camera) {
  const figure = document.querySelector("figure");
  figure.insertAdjacentHTML("beforeend",`
    <aside id="webcamBox" aria-label="${camera.title} webcam">
      <div><button id="wcToggle" aria-expanded="true">Webcam −</button>
        <select aria-label="Compare views" id="wcMode">
          <option value="inset">Inset</option><option value="pair">Side by side</option><option value="swipe">Swipe</option>
        </select>
        <button id="wcHome">Reset view</button>
      </div>
      <div><button id="wcPrev" aria-label="Previous image">‹</button>
        <select aria-label="Archive time" id="wcTime"></select>
        <button id="wcNext" aria-label="Next image">›</button>
        <button id="wcReload" aria-label="Refresh archive">↻</button>
      </div>
      <div><span id="wcStatus"></span><a title="© ${camera.owner || camera.credit}" href="${camera.site}" target="_blank" rel="noopener">© ${camera.credit} · Roundshot ↗</a></div>
      <canvas id="wcPhoto" aria-label="${camera.title} observation" hidden></canvas>
      <input type="range" id="wcSplit" aria-label="Divide forecast and webcam" value="50" hidden>
    </aside>`);
  const el = id=>document.getElementById("wc"+id);
  const photo=el("Photo"), mode=el("Mode"), times=el("Time"), split=el("Split");
  let frames=[], t, pose, collapsed=false, status="", target, source, pending, timer, drawTimer, drawn;
  function layout() {
    const visible = !!source && !collapsed && !pose.away;
    const style = visible ? mode.value : "";
    figure.classList.toggle("wcPair",style==="pair");
    figure.classList.toggle("wcSwipe",style==="swipe");
    if (photo.className!==style) photo.className = style;
    photo.hidden = !visible;
    split.hidden = style!=="swipe";
    if (!visible) return;
    const key = [pose.az,pose.pitch,pose.fov,innerWidth,innerHeight,style].join();
    if (drawn===key || drawTimer) return;
    drawTimer=setTimeout(()=>{
      drawTimer=null;
      if (photo.hidden) return;
      project(source,photo,pose,figure.clientWidth/figure.clientHeight,camera);
      drawn = [pose.az,pose.pitch,pose.fov,innerWidth,innerHeight,photo.className].join();
    },40);
  }
  function sync() {
    if (!pose) return;
    const frame=matchFrame(frames,t);
    const delta=frame && Math.round((frame.t-t)/60000);
    const pivot=frame?.t ?? t;
    if (+times.value!==(frame?.t ?? 0)) times.value=frame?.t ?? "";
    el("Prev").disabled=!frames.length || frames[0].t>=pivot;
    el("Next").disabled=!frames.length || frames.at(-1).t<=pivot;
    times.disabled=!frames.length;
    const next=collapsed || pose.away ? null : frame;
    if (next!==target) {
      target=next;
      pending?.abort();
      clearTimeout(timer);
      source=drawn=null;
      status="";
      if (target) {
        status="Loading image…";
        timer=setTimeout(async()=>{
          const controller=pending=new AbortController();
          const timeout=setTimeout(()=>controller.abort(),16000);
          try {
            const data=await panorama(next,controller.signal);
            if (pending!==controller || target!==next) return;
            source=data;
            status="";
          } catch {
            if (pending!==controller || target!==next) return;
            status="Image unavailable";
          } finally { clearTimeout(timeout); }
          sync();
        },180);
      }
    }
    const message=pose.away ? "Moved · reset to compare" : status ||
      (!frame ? "No nearby image" : delta ? "Camera "+(delta>0?"+":"")+delta+" min" : "Time matched");
    if (el("Status").textContent!==message) el("Status").textContent=message;
    layout();
  }
  async function refresh() {
    el("Reload").disabled=true;
    frames=[];
    sync();
    status="Checking archive…";
    sync();
    try {
      frames=await archive(start,end,camera);
      status=frames.length ? "" : "No images in run";
    } catch { status="Archive unavailable"; }
    fillFrames(times,frames);
    times.prepend(new Option("Choose image…",""));
    el("Reload").disabled=false;
    sync();
  }
  el("Toggle").onclick=()=>{
    collapsed=!collapsed;
    el("Toggle").textContent=collapsed?"Webcam +":"Webcam −";
    el("Toggle").setAttribute("aria-expanded",String(!collapsed));
    document.getElementById("webcamBox").classList.toggle("closed",collapsed);
    sync();
  };
  el("Home").onclick=reset;
  el("Reload").onclick=()=>{days.clear();refresh();};
  el("Prev").onclick=()=>seek(frames.findLast(f=>f.t<(+times.value||t)).t);
  el("Next").onclick=()=>seek(frames.find(f=>f.t>(+times.value||t)).t);
  times.onchange=()=>{if(times.value) seek(+times.value);else sync();};
  mode.onchange=layout;
  split.oninput=()=>photo.style.setProperty("--split",split.value+"%");
  addEventListener("resize",layout);
  refresh();
  return (time,view)=>{
    const changed = time!==t || pose?.away!==view.away;
    t=time;
    pose=view;
    if (changed) sync();
    else layout();
  };
}
