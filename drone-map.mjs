// Drone navigation uses the same local projection as cameraCoordinates.
const rad = Math.PI/180;
export function localPoint(scene, p) {
  const east = ((p.lng - scene.lon + 540) % 360 - 180)*111320*Math.cos(scene.lat*rad);
  const north = (p.lat - scene.lat)*111160;
  const a = Math.sin(scene.bearing*rad), b = Math.cos(scene.bearing*rad);
  return {x:east*a+north*b, y:north*a-east*b};
}
export function flightZoom(lat, height, previous) {
  const span = Math.max(650, 5*height + 180);
  const z = Math.log2(156543.03*Math.cos(lat*rad)*150/span);
  if (previous && Math.abs(previous-z) < .72) return previous;
  return Math.min(16,Math.max(4,Math.round(z)));
}
const wrap = (lon,near) => lon+360*Math.round((near-lon)/360);
const distance = d => d < 1000 ? Math.round(d)+" m" : (d/1000).toFixed(1)+" km";
const credit = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';
const arrow = '<svg viewBox="0 0 32 32" width="30" height="30"><path d="M16 2L28 28L16 22L4 28Z" fill="#023d62" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>';

async function leaflet() {
  if (window.L) return window.L;
  await Promise.all(["css","js"].map(ext => new Promise((resolve,reject)=>{
    const el=document.createElement(ext==="css"?"link":"script");
    if(ext==="css") {el.rel="stylesheet";el.href="./leaflet.css";}
    else el.src="./leaflet.js";
    el.onload=resolve;
    el.onerror=reject;
    document.head.append(el);
  })));
  return window.L;
}

export function modelKey(scene) {
  if (scene.global) return null;
  if (scene.model==="wrf") return scene.km===1 ? "cook" : "nz";
  return ({"icon-ch1":"ch","icon-eu":"eu","icon-nz":"iconz","icon-au":"iconau",
    hrrr:"hrrr",amps:"amps"})[scene.model];
}
const titles = {cook:"WRF 1 km",nz:"WRF 5 km",ch:"ICON-CH1",eu:"ICON-EU",
  iconz:"ICON-NZ",iconau:"ICON-AU",hrrr:"HRRR",amps:"AMPS"};

// A local flight box is aligned to the launch bearing. For a fixed forecast
// also intersect it with the saved weather volume (which can be off-centre).
export function flightBox(limit, fixed) {
  const edge=(c,side)=>side*Math.min(limit,fixed ? fixed.radius+side*c : limit);
  const left=edge(fixed?.x,-1), right=edge(fixed?.x,1);
  const bottom=edge(fixed?.y,-1), top=edge(fixed?.y,1);
  return {left,right,bottom,top};
}
export function insideBox({left,right,bottom,top},{x,y}) {
  return x>=left && x<=right && y>=bottom && y<=top;
}

export function navigation({scene,home,pose,pause,jump,coordinates,change,weather,planner}) {
  const dock=document.createElement("div"), dialog=document.createElement("dialog");
  dock.id="navDock";
  dock.hidden=true;
  dock.innerHTML=`
    <div id="navFrame"><div id="navMap"></div><span id="navNorth">N</span>
      <span id="navError" hidden>Map unavailable</span></div>
    <button id="navExpand" aria-label="Expand drone map" title="Expand drone map"></button>
    <button id="navFold" aria-label="Minimise map" title="Minimise map">−</button>
    <button id="navShow" hidden aria-label="Show drone map">${arrow} Map</button>
    <span id="navCredit">${credit}</span>`;
  dialog.id="navDialog";
  dialog.setAttribute("aria-label","Drone navigation");
  dialog.innerHTML=`
    <header><strong>Drone map</strong>
      <button id="navCloud" aria-pressed="false">Cloud</button>
      <button id="navRain" aria-pressed="false">Rain &amp; snow</button>
      <button id="navModels">Model</button><button id="navLimits">Limits</button><button id="navBack" autofocus>Back to flight</button></header>
    <div id="navArea"><div id="navKey"><span id="navModel"></span><span>Flight limit</span><time id="navTime" hidden></time></div>
      <div id="navWeather" hidden>
        <div id="navScale"><b id="navCloudKey">Cloud est.</b><b id="navRainKey">Rain</b><b id="navSnowKey">Snow</b></div>
        <label>Opacity <input id="navOpacity" type="range" min="10" max="100" value="75" step="5"></label>
        <div id="navStatus" role="status"></div>
      </div>
    </div>
    <div id="navTimeline" hidden>
      <button id="navPlay" aria-label="Play forecast" title="Play forecast">▶</button>
      <div id="navStamp"></div>
      <button id="navPrev" aria-label="Previous forecast step">‹</button>
      <div id="navTrack">
        <input type="range" id="navSeek" aria-label="Map forecast time" min="0" step="1">
        <div><span id="navStart"></span><span id="navEnd"></span></div>
      </div>
      <button id="navNext" aria-label="Next forecast step">›</button>
      <button id="navRestore" title="Return to the time when the map opened">Reset time</button>
    </div>
    <footer><div id="navReadings"><div id="navInfo" role="status"></div><div id="navSample"></div></div>
      <button id="navCenter">Centre</button><button id="navAdd" hidden disabled>＋ Waypoint</button><button id="navMove" disabled>Move here</button></footer>`;
  const deck=document.querySelector("#pilot .flightDeck");
  deck.append(dock);
  document.querySelector("figure").append(dialog);
  // Anchor the inset to the deck, including when it folds. In short
  // landscape windows use the space beside the sticks instead.
  function fitDock() {
    if (dock.hidden) return;
    const rect=deck.getBoundingClientRect();
    const top=Math.max(...["fly","titleBlock","layerRow"].map(id=>
      document.getElementById(id)?.getBoundingClientRect().bottom ?? 0));
    const room=Math.floor(rect.top-top-18);
    const beside=room<112 && rect.left>168;
    dock.classList.toggle("beside",beside);
    dock.classList.toggle("compact",!beside && room<104);
    dock.classList.toggle("crowded",room<50 && !document.getElementById("layerRow")?.hidden);
    dock.style.setProperty("--nav-room", (beside?122:Math.max(104,room))+"px");
  }
  const sizes=new ResizeObserver(fitDock);
  for(const el of [deck, document.getElementById("top"), document.getElementById("layerRow"), document.getElementById("bottom"), document.querySelector("figure")])
    if(el)sizes.observe(el);
  const $=id=>document.getElementById(id);
  const frame=$("navFrame"), info=$("navInfo"), move=$("navMove");
  let L,map,tiles,trail,plane,launch,pin,route,zoomControl,scale,attribution;
  let last,zoom,interval,opening,chosen,working=false,folded=false;
  const key="lwv:drone-map-folded";
  try { folded=localStorage.getItem(key)==="1"; } catch {}
  const track=[];
  let planned, pins, pendingPlan;
  function plot(route,views,circle){
    pendingPlan=[route,views,circle];
    if(!planned)return;
    planned.setLatLngs(route.map(p=>point(coordinates(p))));
    pins.clearLayers();
    views.forEach((v,i)=>L.marker(point(coordinates(v)),{interactive:false,keyboard:false,
      icon:icon('<span style="display:grid;place-items:center;width:21px;height:21px;border-radius:50%;background:#ffcf75;color:#072036;border:2px solid #092336;font:bold 13px system-ui">'+(circle?'◎':i+1)+'</span>',25)
    }).addTo(pins));
  }
  const point=p=>L.latLng(p.lat,wrap(p.lon,scene.lon));
  const icon=(html,size)=>L.divIcon({html,className:"navIcon",iconSize:[size,size]});
  function reset() {
    track.length=0;
    last=null;
    trail?.setLatLngs([]);
  }
  async function init(){
    L=await leaflet();
    if(dock.hidden || folded) return;
    const pos=pose();
    zoom=flightZoom(pos.lat,pos.altitude);
    map=L.map("navMap",{zoomControl:false,attributionControl:false,keyboard:false,
      zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false,
      minZoom:3,maxZoom:18,doubleClickZoom:false,boxZoom:false,inertia:false})
      .setView(point(pos),zoom);
    if(new URLSearchParams(location.search).has("eclipse") || (pos.lat>=10&&pos.lat<=40&&pos.lon>=-18&&pos.lon<=60)){
      try{
        const english=await import("./english-map.mjs?v=923634c46a4e");
        tiles=await english.englishMap(L);
        $("navCredit").innerHTML=english.credit;
      }catch{tiles=null}
    }
    tiles=(tiles||L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      referrerPolicy:"strict-origin",keepBuffer:1,updateWhenIdle:true,updateWhenZooming:false,
      attribution:credit,maxZoom:18,
    })).on("tileerror",()=>{$("navError").hidden=false;})
      .on("tileload",()=>{$("navError").hidden=true;}).addTo(map);
    launch=L.marker(point(home()),{interactive:false,keyboard:false,
      icon:icon('<span class="navHome" title="Starting point">H</span>',22)}).addTo(map);
    trail=L.polyline([],{color:"#005174",opacity:.8,weight:3,interactive:false}).addTo(map);
    planned=L.polyline([],{color:"#b34d09",weight:3,dashArray:"5 5",interactive:false}).addTo(map);
    pins=L.layerGroup().addTo(map);
    if(pendingPlan)plot(...pendingPlan);
    plane=L.marker(point(pos),{interactive:false,keyboard:false,zIndexOffset:900,
      icon:icon('<div class="navBearing"><i></i>'+arrow+'</div>',30)}).addTo(map);
    zoomControl=L.control.zoom();
    scale=L.control.scale({imperial:false});
    map.on("click",e=>select(e.latlng));
    // At regional scales the fan should not obscure towns or boundaries.
    map.on("zoomend",()=>frame.classList.toggle("regional",map.getZoom()<11));
    controls(false);
    render(true);
  }
  function controls(on) {
    for (const handler of [map.dragging,map.touchZoom,map.scrollWheelZoom,map.keyboard])
      on?handler.enable():handler.disable();
    if(on){zoomControl.addTo(map);scale.addTo(map);attribution=L.control.attribution({prefix:false}).addTo(map);}
    else {
      zoomControl.remove();scale.remove();attribution?.remove();
    }
  }
  function render(force=false) {
    if(!map || dock.hidden || folded || document.hidden || dialog.open)return;
    if(!force && dock.classList.contains("compact"))return;
    const pos=pose(), here=point(pos);
    if (Math.abs(pos.lat)>85.05) {$("navError").hidden=false;return;}
    // Keep recording the route without panning or requesting tiles off screen.
    const record=!track.length || track.at(-1).distanceTo(here)>=Math.max(6,pos.altitude*.025);
    if(record) {
      track.push(here);
      if(track.length>200)track.shift();
    }
    if(document.body.classList.contains("clearView")) {
      last=null;
      return;
    }
    if(record || !last)trail.setLatLngs(track);
    const z=flightZoom(pos.lat,pos.altitude,zoom);
    const moved=!last||last.lat!==pos.lat||last.lon!==pos.lon;
    if(force||zoom!==z||moved) {
      if(force||zoom!==z) map.setView(here,z,{animate:false});
      else {
        const offset=map.latLngToContainerPoint(here).subtract(map.getSize().divideBy(2)).round();
        if(offset.x||offset.y)map.panBy(offset,{animate:false});
      }
      zoom=z;
      plane.setLatLng(here);
    }
    if (force||!last||pos.az!==last.az||pos.fov!==last.fov) {
      const el=plane.getElement().firstElementChild;
      el.style.transform="rotate("+pos.az+"deg)";
      el.style.setProperty("--angle",pos.fov+"deg");
    }
    last=pos;
  }
  let box, boundary, coverage, showAll, pending, openingId=0;
  const legend=$("navModel"), overview=$("navLimits");
  function showLimits() {
    const id=++openingId, key=modelKey(scene), pos=pose();
    box=flightBox(pos.limit,pos.fixed);
    const {left,right,bottom,top}=box;
    const corners=[[left,bottom],[right,bottom],[right,top],[left,top]];
    const rim=[];
    for (let i=0;i<4;i++) {
      const [x,y]=corners[i], [u,v]=corners[(i+1)%4];
      for(let j=0;j<32;j++) rim.push(point(coordinates({x:x+(u-x)*j/32,y:y+(v-y)*j/32})));
    }
    boundary=L.polygon(rim,{interactive:false,weight:3,color:"#005184",dashArray:"7 5",fill:false}).addTo(map);
    showAll=boundary.getBounds().pad(0);
    legend.hidden=!key;
    overview.disabled=pending=!!key;
    if (!key) return;
    legend.textContent=titles[key];
    import("./regions.js?v=923634c46a4e").then(({footprints,contains})=>{
      if (id!==openingId) return;
      const area=footprints[key].map(([lat,lon])=>[lat,wrap(lon,scene.lon)]);
      coverage=L.polygon(area,{interactive:false,weight:3,color:"#bb420b",fillOpacity:.055}).addTo(map);
      boundary.bringToFront();
      showAll.extend(coverage.getBounds());
      inModel=ll=>contains(area,ll.lat,ll.lng);
      overlay?.clip();
    }).catch(()=>{
      if (id===openingId) legend.textContent="Outline unavailable";
    }).finally(()=>{
      if (id===openingId) overview.disabled=pending=false;
    });
  }
  let inModel,overlay,session;
  const cloud=$("navCloud"),rain=$("navRain");
  const enabled=()=>[cloud,rain].some(b=>b.getAttribute("aria-pressed")==="true");
  const slider=$("navSeek"),player=$("navPlay"),timeline=$("navTimeline");
  let playing=false,advance,original,applied;
  function play(on){
    clearTimeout(advance);
    playing=on;
    player.textContent=on?"Ⅱ":"▶";
    player.title=on?"Pause forecast":"Play forecast";
    player.setAttribute("aria-label",player.title);
  }
  function presented(ok){
    clearTimeout(advance);
    if(!playing)return;
    if(!ok || slider.valueAsNumber>=Number(slider.max))return play(false);
    advance=setTimeout(()=>{
      if(!dialog.open || document.hidden || working)return play(false);
      choose(slider.valueAsNumber+1);
    },420);
  }
  function stamp(){
    timeline.hidden=!session || (!enabled() && session===original);
    if(!session)return;
    slider.value=session.steps.indexOf(session.step);
    slider.setAttribute("aria-valuetext",session.clock);
    const split=session.clock.lastIndexOf(", ");
    const date=document.createElement("span");
    date.textContent=session.clock.slice(0,split);
    $("navStamp").replaceChildren(date," "+session.clock.slice(split+2));
    $("navPrev").disabled=slider.valueAsNumber===0 && !session.f;
    $("navNext").disabled=slider.value===slider.max;
    $("navRestore").disabled=session.step===original.step && session.f===original.f;
    player.disabled=!enabled() || session.steps.length<2;
  }
  function choose(index,dragging=false){
    if(working || !session)return;
    const k=session.steps[index];
    if(k==null)return;
    session={...original,...original.describe(k)};
    stamp();
    if(enabled())overlay?.preview(session,dragging);
  }
  slider.onpointerdown=()=>play(false);
  slider.oninput=()=>{play(false);choose(slider.valueAsNumber,true);};
  slider.onchange=slider.onpointerup=slider.onpointercancel=()=>overlay?.settle();
  $("navPrev").onclick=()=>{play(false);choose(slider.valueAsNumber-(session.f?0:1));};
  $("navNext").onclick=()=>{play(false);choose(slider.valueAsNumber+1);};
  $("navRestore").onclick=()=>{
    play(false);session=original;stamp();
    if(enabled())overlay?.preview(session);
  };
  player.onclick=()=>{
    if(playing)return play(false);
    play(true);
    choose(slider.value===slider.max?0:slider.valueAsNumber+1);
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden)play(false);});
  async function layers(){
    if(!session || !dialog.open)return;
    const id=original;
    play(false);stamp();
    if(!enabled()){overlay?.close();return;}
    try {
      const {weatherLayers}=await import("./map-weather.mjs?v=923634c46a4e");
      if(original!==id || !enabled() || !dialog.open)return;
      overlay??=weatherLayers({L,map,$,presented,inside:ll=>!inModel||inModel(ll),area:()=>coverage?.getLatLngs()[0]});
      overlay.open(session,pin?.getLatLng());
    }catch{
      if(session===id)info.textContent="Weather layers unavailable. Try reopening the map.";
    }
  }
  for(const b of [rain,cloud])b.onclick=()=>{
    b.setAttribute("aria-pressed",String(b.getAttribute("aria-pressed")!=="true"));
    layers();
  };
  overview.onclick=()=>{
    clearPin();
    map.fitBounds(showAll,{animate:false,padding:[28,35]});
  };
  let destination, outside;
  // Commit once, only when the preview is used. Esc discards the preview.
  async function applyTime(){
    play(false);
    if(!session || session===applied)return true;
    working=true;
    const old=info.textContent;
    info.textContent="Loading "+session.clock+" for flight…";
    const locked=[...dialog.querySelectorAll("button:not(:disabled),input:not(:disabled)")];
    for(const el of locked)el.disabled=true;
    try{
      await session.apply(session.step,session.f);
      applied=session;
      info.textContent=old;
      return true;
    }catch(e){
      info.textContent=e.message;
      return false;
    }finally{
      working=false;
      for(const el of locked)el.disabled=false;
    }
  }
  async function alternatives(){
    if(working || !await applyTime())return;
    change(destination ?? pose(),outside || "Change model",!!outside || !!destination);
  }
  $("navModels").onclick=alternatives;
  function clearPin(){
    overlay?.pin(null);
    destination=outside=null;
    move.textContent="Move here";
    pin?.remove();pin=null;route?.remove();chosen=null;move.disabled=true;
    $("navAdd").hidden=!planner?.plotting;
    $("navAdd").disabled=true;
    info.textContent=planner?.plotting?"Tap a point, then ＋ Waypoint. The route starts at the drone.":"Tap a destination. Pinch to zoom or drag to explore.";
  }
  function select(ll){
    if (!dialog.open || working) return;
    clearPin();
    ll=L.latLng(ll.lat,wrap(ll.lng,scene.lon));
    const p=localPoint(scene,ll), here=point(planner?.plotting?coordinates(planner.previous):pose());
    const d=here.distanceTo(ll);
    pin=L.circleMarker(ll,{radius:8,color:"white",weight:3,fillColor:"#d65519",fillOpacity:1,interactive:false}).addTo(map);
    route=L.polyline([here,ll],{color:"#aa4118",weight:3,dashArray:"6 6",interactive:false}).addTo(map);
    if(pending){info.textContent="Loading model outline. Tap again in a moment.";return;}
    overlay?.pin(ll);
    destination={lat:ll.lat,lon:wrap(ll.lng,0)};
    if(inModel && !inModel(ll)) outside="Outside "+titles[modelKey(scene)]+" coverage";
    else if(!insideBox(box,p)) outside="Outside the flight area";
    if(outside) {
      info.textContent=outside+" · "+distance(d)+" away";
      move.textContent="Options…";move.disabled=false;
      return;
    }
    if(d<2){ info.textContent="Already here. Choose another point.";return; }
    chosen=p;
    $("navAdd").disabled=false;
    info.textContent=distance(d)+(planner?.plotting?" leg · "+planner.level+" m MSL · Same camera angle":" away · Keep height above ground");
    move.disabled=false;
  }
  function centre(){
    clearPin();
    map.setView(point(pose()),planner?.plotting?Math.min(18,zoom+2):Math.max(3,zoom-1),{animate:false});
  }
  $("navExpand").onclick=()=>{
    if(!map || Math.abs(pose().lat)>85.05)return;
    $("navBack").textContent=planner?.plotting?"Back to flight plan":"Back to flight";
    pause();
    render(true);
    $("navArea").append(frame);
    applied=original=session=weather?.();
    if(session){
      slider.max=session.steps.length-1;
      const edge=k=>session.describe(k).clock.replace(/^[^0-9]+/,"").replace(/ [A-Z]{2,5}$/,"");
      $("navStart").textContent=edge(session.steps[0]);
      $("navEnd").textContent=edge(session.steps.at(-1));
    }
    stamp();
    rain.hidden=cloud.hidden=!session;
    dialog.showModal();
    controls(true);
    map.invalidateSize({pan:false});centre();showLimits();layers();
  };
  $("navBack").onclick=async()=>{if(!working && await applyTime())dialog.close();};
  $("navCenter").onclick=centre;
  $("navAdd").onclick=()=>{
    if(!chosen||working||!planner?.plotting)return;
    const message=planner.addPin(chosen);
    clearPin();
    info.textContent=message;
  };
  function openPlan(){
    if(!map && !opening && !folded)return false;
    if(Math.abs(pose().lat)>85.05)return false;
    if(folded){folded=false;refresh()}
    (opening??Promise.resolve()).then(()=>{
      if(!dock.hidden && planner?.plotting && !dialog.open)$("navExpand").click();
    });
    return true;
  }
  dialog.oncancel=e=>{if(working)e.preventDefault();};
  dialog.onclose=()=>{
    openingId++;
    play(false);applied=original=session=null;overlay?.close();
    boundary?.remove();coverage?.remove();coverage=inModel=null;
    clearPin();
    controls(false);
    dock.prepend(frame);
    map.invalidateSize({pan:false});render(true);
  };
  move.onclick=async()=>{
    if(outside)return alternatives();
    if(!chosen||working || !await applyTime())return;
    working=true;
    move.disabled=$("navModels").disabled=overview.disabled=$("navBack").disabled=$("navCenter").disabled=true;
    info.textContent="Checking terrain and forecast…";
    try {
      await jump(chosen);
      reset();
      dialog.close();
    } catch(e) {
      info.textContent=e.message||"Unable to move there.";
      if(e.message?.startsWith("Forecast unavailable")){
        outside="Forecast unavailable";move.textContent="Options…";
      }
    } finally {
      working=false;
      move.disabled=!chosen;
      $("navModels").disabled=overview.disabled=$("navBack").disabled=$("navCenter").disabled=false;
    }
  };
  function refresh() {
    clearInterval(interval);
    dock.classList.toggle("folded",folded);
    $("navShow").hidden=!folded;
    if(dock.hidden||folded)return;
    if(!map && !opening)opening=init().catch(()=>{
      $("navError").hidden=false;
    }).finally(()=>{opening=null});
    if(map){map.invalidateSize({pan:false});render(true);}
    interval=setInterval(()=>render(),200);
  }
  for(const id of ["navFold","navShow"])$(id).onclick=()=>{
    if (dock.classList.contains("compact")) {
      if (folded) { folded=false; refresh(); }
      (opening ?? Promise.resolve()).then(()=>$("navExpand").click());
      return;
    }
    folded=!folded;
    try{localStorage.setItem(key,folded?"1":"0");}catch{}
    refresh();
  };
  new ResizeObserver(()=>{
    if(map && !dock.hidden && !folded && !document.body.classList.contains("clearView"))
      map.invalidateSize({animate:false});
  }).observe(frame);
  return {reset,plot,openPlan,active(on){
    if(!on){if(dialog.open)dialog.close();reset();}
    dock.hidden=!on;
    if(on)fitDock();
    refresh();
  }};
}
