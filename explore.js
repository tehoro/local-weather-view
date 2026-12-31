import {configure} from "./picker.mjs?v=57b9547b149a";
import { countVisit } from "./usage.js?v=57b9547b149a";
import { midnight } from "./fireworks.mjs?v=57b9547b149a";
countVisit();
// Avoid a manifest request outside the New Year forecast window.
async function featureFireworks(api){
  const now=Date.now();
  if(Math.abs(midnight(now)-now)>4*86400000)return;
  const {base}=await dataset();
  const {run,minutes,steps}=await api(base+"5/manifest.json");
  const start=Date.UTC(+run.slice(0,4),+run.slice(4,6)-1,+run.slice(6,8),+run.slice(8));
  const step=(midnight(start)-start)/(minutes*60000);
  if(![step-1,step,step+1].every(k=>steps.includes(k)))return;
  const query=new URLSearchParams({nz:5,name:"Auckland",lat:-36.83765,lon:174.7644,
    axis:189,bearing:189.4,height:2,pitch:3.5,fov:54,buildings:1,photo:0,spacing:minutes,step,cycle:run});
  for(const el of document.querySelectorAll(".nyFeature")){
    el.href="./view.html?"+query;
    el.hidden=false;
  }
}

import {
  available,
  footprints,
  validTime,
  nearest,
  origin,
} from "./regions.js?v=57b9547b149a";
import { iconRuns, pairedRuns, archive, roots } from "./icon.js?v=57b9547b149a";
import { dataset } from "./nz.js?v=57b9547b149a";
import { localClock, zone, picker, applyLandmarkView } from "./global.js?v=57b9547b149a";
import { cameras, cameraLink, latestImageTime } from "./webcam.js?v=57b9547b149a";

const $ = (id) => document.getElementById(id);
const tour = $("tour");
if (tour?.showModal) {
  const video = tour.querySelector("video");
  $("tourLink").onclick = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    tour.showModal();
    video.src = $("tourLink").href;
    video.play().catch(() => {}); // Native controls remain available if playback needs another tap.
  };
  if (new URLSearchParams(location.search).get("tour") === "1") $("tourLink").click();
  tour.onclose = () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
}

import {viewpoints} from "./ross.js?v=57b9547b149a";
const models = {
  amps: ["AMPS", "890 m", "Ross Island", "#036f8b"],
  hrrr: ["HRRR", "3 km", "US & southern Canada", "#b12e61"],
  iconau: ["ICON", "13 km", "Australia", "#6939b8"],
  iconz: ["ICON", "13 km", "New Zealand", "#6939b8"],
  eu: ["ICON-EU", "6.5 km", "Europe", "#1468be"],
  ch: ["ICON-CH1", "1 km", "Swiss Alps", "#8835b8"],
  nz: ["WRF", "5 km", "New Zealand", "#007756"],
  cook: ["WRF", "1 km", "Lower North Island", "#c45307"],
  global: ["Clear sky", "Sun & shadows"],
};
const grids = { cook: 1, nz: 5 };
const keys = {
  amps: "amps",
  hrrr: "hrrr",
  cook: "1",
  nz: "5",
  ch: "",
  iconz: "iconz",
  iconau: "iconau",
  eu: "eu",
  pair: "pair",
  global: "global",
};
const build = new URL(import.meta.url).searchParams.get("v");
const small = matchMedia("(max-width: 830px)");
const query = new URLSearchParams(location.search);
const requested = query.has("global")
  ? "global"
  : query.get("nz") === "1"
    ? "cook"
    : query.get("nz") === "5"
      ? "nz"
      : query.get("model") === "amps" ? "amps"
      : query.get("model") === "hrrr" ? "hrrr"
      : query.has("pair")
        ? "pair"
        : query.get("icon") === "au" ? "iconau"
        : query.get("icon") === "nz" ? "iconz"
        : query.get("icon") === "eu"
          ? "eu"
          : query.has("cycle") || query.get("icon") === "ch"
            ? "ch"
            : null;

function sheet(open) {
  $("sheet").classList.toggle("collapsed", !open);
  $("handle").setAttribute("aria-expanded", open);
  $("sheetBody").scrollTop = 0;
}

function button(parent, text, click) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = click;
  parent.append(b);
  return b;
}

export function init({ map, choose, sites, api, message, dot, cone, aim }) {
  featureFireworks(api).catch(()=>{});
  let point,
    camera,
    choices = [],
    mode,
    runList = [],
    generation = 0,
    clearTime;
  const initialSetup=history.state?.setup;
  window.rememberMap=q=>{
    try {
      const key=crypto.randomUUID(),center=map.getCenter();
      const setup={...position(),key,historyDate:q.get('day'),clearDay:q.has('day')&&!q.has('era'),center:[center.lat,center.lng],zoom:map.getZoom(),
        model:$("compare").checked?"pair":mode,run:active()?.run,step:parseInt($("step").value),
        spacing:active()?.minutes||60,minute:minute(),when:currentTime(),start:+q.get("start"),
        overlays:["showBuildings","showSurveys"].filter(id=>$(id).getAttribute("aria-pressed")==="true"),
        coverage:$("coverage").open};
      history.replaceState({...history.state,setup},"");
      sessionStorage.setItem("mapLaunch",JSON.stringify({key,url:new URL("view.html?"+q,location.href).href}));
    } catch {}
    return true;
  };
  function droneOption(){
    const s=history.state?.setup;
    if(!s)return;
    try{
      const d=JSON.parse(sessionStorage.getItem("drone:"+s.key));
      $("useDrone").hidden=!d;
      if(d)$("useDrone").onclick=()=>choose("Drone position",d.lat,d.lon,d.bearing,true,
        {model:mode,pose:d.pose,when:currentTime(),saved:{run:active()?.run,step:parseInt($("step").value),spacing:active()?.minutes||60,minute:minute()}});
    }catch{}
  }
  addEventListener("pageshow",droneOption);
  async function resume(s){
    choose(s.name,s.lat,s.lon,s.bearing,false,{saved:s,model:s.model,camera:cameras.find(c=>c.id===s.webcam),when:s.when});
    $("coverage").open=s.coverage;
    map.stop().setView(s.center,s.zoom,{animate:false});
    for(const id of ["showBuildings","showSurveys"])
      if(($(id).getAttribute("aria-pressed")==="true")!==s.overlays.includes(id))$(id).click();
    sheet(true);
    droneOption();
  }
  const areas = { ...footprints };
  function chooseRoss([name,,lat,lon,axis,height,pitch]){
    map.closePopup();
    choose(name,lat,lon,axis,true,{pose:{height,pitch}});
  }
  function polarView(panel,view) {
    const [name,description]=view;
    const b=button(panel,name,()=>chooseRoss(view));
    b.title=description;
  }
  if (!roots.amps) delete areas.amps;
  else for(const view of viewpoints) {
    polarView($("rossViews"),view);
    const [name,,lat,lon,axis,height,pitch]=view;
    sites.push([name,lat,lon,axis,true,{pose:{height,pitch}}]);
  }
  if (!roots.hrrr) delete areas.hrrr;
  if (!roots.iconau) delete areas.iconau;
  if (!roots.iconz) delete areas.iconz;
  if (!roots.eu) delete areas.eu;
  const boundaries = [];
  const cameraPins = L.layerGroup();
  function focus(bounds) {
    sheet(!small.matches);
    map.fitBounds(bounds, { padding: [25, 35], maxZoom: 12, animate: false });
  }
  function world() {
    map.invalidateSize({ animate: false });
    const { x, y } = map.getSize();
    const width = Math.min(x, 1.85 * y);
    map.setView([19, 13], Math.log2(width / 256), {
      animate: false,
    });
  }
  function position() {
    return {
      lat: camera?.lat ?? point.lat,
      lon: camera?.lon ?? point.lng,
      webcam: camera?.id,
      pose,
      name: $("place").textContent,
      bearing: +$("bearing").value,
    };
  }
  const historical=()=>document.body.classList.contains('past');
  function changePeriod(past){
    if(past)message("");
    document.body.classList.toggle("past",past);
    $("selection").classList.toggle("liveMode",!past);
    $("eraMode").setAttribute("aria-pressed",String(past));
    $("forecastMode").setAttribute("aria-pressed",String(!past));
    for(const layer of boundaries){
      if(past)layer.remove();
      else if(!map.hasLayer(layer))layer.addTo(map).bringToBack();
    }
    if(past)cameraPins.remove();
    sheet(true);
    if(!point)$("handle").textContent=past?"Time Machine · Saved days":"Choose a location";
    map.invalidateSize({pan:false});
  }
  function clear() {
    surveys?.dismiss();
    generation++;
    camera = point = mode = clearTime = null;
    runList = [];
    cameraPins.remove();
    dot.remove();
    cone.setLatLngs([]);
    $("webcam").value = "";
    $("cameraList").open = false;
    $("selection").hidden = true;
    $("discover").hidden = false;
    $("handle").textContent = document.querySelector("#panel h1").textContent = "Choose a location";
    $("useDrone").hidden=true;
    $("coverage").open = true;
    $("bearing").value = 180;
    message("");
    aim(false);
    changePeriod(historical());
    $("hint").textContent = "Search or choose a point";
  }
  function buildingPins() {
    const layer = L.layerGroup();
    const toggle = $("showBuildings");
    const cityNames = {nyc:"New York City",la:"Los Angeles",sf:"San Francisco",dc:"Washington, DC",boston:"Boston and Cambridge"};
    const features = {
      sydney:[["Sydney Opera House", -33.85678, 151.2153, 67, 245, 350], ["Sydney Harbour Bridge", -33.85231, 151.21079, 134, 285, 850], ["Sydney Tower", -33.87045, 151.20893, 309, 255, 680]],
      melbourne:[["Eureka Tower", -37.82167, 144.96461, 297, 160, 650]],
      brisbane:[["Story Bridge", -27.46345, 153.035, 74, 275, 470]],
      perth:[["The Bell Tower", -31.95895, 115.85839, 82, 350, 200]],
      adelaide:[["Adelaide Oval", -34.91555, 138.59615, 44, 340, 390, 176, -20]],
      canberra:[["Parliament House", -35.308, 149.1245, 81, 215, 560]],
      hobart:[["Wrest Point", -42.9025, 147.3368, 73, 295, 230]],
      darwin:[["Parliament House", -12.4666, 130.8432, 27, 5, 175, 46, -7]],
      goldcoast:[["Q1 Tower", -28.0061, 153.4294, 323, 280, 720]],
      newcastle:[["Nobbys Lighthouse", -32.91875, 151.7985, 10, 315, 118, 45, -5]],

      boston:[["MIT Green Building",42.360319,-71.08934,90],["200 Clarendon",42.34921,-71.075206,241],["Prudential Tower",42.34717,-71.08251,285]],
      dc:[["Capitol",38.88981,-77.00905,88],["White House",38.89768,-77.03655,22],["Washington Monument",38.889475,-77.035243,169],["Lincoln Memorial",38.889272,-77.05017,25],["Jefferson Memorial",38.881405,-77.03655,32]],
      santamonica:[["Santa Monica Pier",34.008227,-118.497834,75,55]],
      bonn:[["ECMWF · Robert-Schuman-Platz",50.70685,7.13864,23,103,96,34,-13],["ECMWF · Rheinaue (under construction)",50.70930,7.13895,68,18,171,52,-7]],
      bologna:[["ECMWF · Bologna data centre",44.51998,11.36024,15,272,222,44,-9]],
      reading:[["ECMWF · Shinfield Park",51.41968,-0.95079,14,218,153,46,-14],["ECMWF · Whiteknights (planned)",51.43981,-0.93444,20,194,122,31,-10]],
      exeter:[["Exeter Cathedral",50.72251,-3.5299,43,52,170,44,-9],["Met Office headquarters",50.72732,-3.47515,20,305,233,58,-12]],
      london:[["London Eye",51.503342,-.119677,135,100],["Houses of Parliament",51.49932,-.12458,97,280],["The Shard",51.50441,-.08644,310],["The Gherkin",51.51448,-.08033,180]],
      wellington:[["Beehive and Parliament",-41.2782,174.7765,52,270],["Former MetService",-41.28387,174.76848,18],["Mount Victoria",-41.296,174.79663,38],["Mount Kaukau",-41.23353,174.77941,104]],
      otakicamp:[["Camp overview",-40.745394,175.115343,10,255,162,49,-15],["Historic rotunda",-40.745365,175.114957,10,335,49,17,-14]],
      newplymouth:[["Wind Wand",-39.056018,174.071912,45],["Power station chimney",-39.05735,174.027466,198]],
      toronto:[["CN Tower",43.64259,-79.387087,553]],
      halifax:[["Old Town Clock",44.647456,-63.577622,22,300]],
      ottawa:[["Peace Tower",45.424794,-75.699635,92]],
      paris:[["Eiffel Tower",48.8583,2.2945,324]],
      la:[["Hollywood sign",34.1341,-118.32155,25]],
      sf:[["Transamerica Pyramid",37.795,-122.403,260],["Golden Gate Bridge",37.8199,-122.4783,227],["Bay Bridge",37.798,-122.377,160]],
      boulder:[["NCAR Mesa Lab",39.978,-105.275,32,291,260,75,-7]],
      denver:[["Colorado Convention Center",39.7424,-104.99665,26]],
      auckland:[["Sky Tower",-36.848466,174.762184,328],["Harbour Bridge",-36.8308,174.745,85]],
      geneva:[["Jet d’Eau",46.20739,6.15590,140],["WMO headquarters",46.2232583,6.1462425,38,311,156,87,-22]],
      marchissy:[["Village and temple",46.48721,6.24721,23,315,235,114,-19]],
      cairo:[["Giza pyramids",29.97917,31.13421,146]],
      christchurch:[["Cathedral Square",-43.53093,172.63706,36]],
      dunedin:[["Railway station",-45.8746,170.50786,37]],
    };
    const tall = {berlin:368,chicago:527,frankfurt:300,lasvegas:350,houston:305,edmonton:251,seattle:184,detroit:222,stlouis:192,prague:216,rotterdam:185,minneapolis:241,warsaw:237,sanantonio:229,calgary:191,vancouver:168,dallas:170};
    let explicit, extent;
    function refresh(){
      const on=explicit ?? map.getZoom()>=6;
      toggle.setAttribute("aria-pressed",String(on));
      if(on) layer.addTo(map);
      else {layer.remove();extent?.remove();}
    }
    toggle.onclick=()=>{explicit=!map.hasLayer(layer);refresh();};
    map.on("zoomend", refresh);
    refresh();
    const icon = L.divIcon({className:"cityPin",iconSize:[24,24],html:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 20V9h5v11zm7 0V4h2V1h2v3h2v16zm8 0V12h5v8z"/></svg>'});
    fetch("./buildings-v1/index.json",{cache:"no-cache"}).then(r=>r.json()).then(list=>{
      for(const area of [...list,{name:"paris",lat:48.8583,lon:2.2945}]){
        const {name,lat,lon,radius,anchor}=area;
        const title=cityNames[name]||area.label||name[0].toUpperCase()+name.slice(1);
        const marker=L.marker([lat,lon],{icon,title:"3D buildings · "+title,alt:title,riseOnHover:true});
        const panel=L.DomUtil.create("div","cityPanel");
        L.DomUtil.create("strong","",panel).textContent=title;
        L.DomUtil.create("small","",panel).textContent=name==="marchissy" ? "Village, farms and roads across the commune" : name==="otakicamp" ? "Former children’s health camp · 3D buildings" : radius ? "3D buildings · roughly "+(2*radius)+" km across" : "3D buildings near the Eiffel Tower";
        if(name==="ross") for(const view of viewpoints.slice(0,2)) polarView(panel,view);
        const views=features[name] || (anchor?.length ? [[area.landmark,...anchor,tall[name]||105]] : []);
        for (const [label,y,x,h,bearing=0,distance,altitude,pitch=0] of views) {
          button(panel,label+" ↗",()=>{
            const d=distance ?? Math.max(160,h*2.1),a=bearing*Math.PI/180;
            map.closePopup();
            choose(title+" · "+label,y-d*Math.cos(a)/111160,x-d*Math.sin(a)/(111320*Math.cos(y*Math.PI/180)),bearing,true,
              {pose:{height:altitude ?? Math.round(h*.52),pitch,fov:62}});
          });
        }
        if(name!=="ross" && name!=="otakicamp") button(panel,"Choose city centre",()=>{map.closePopup();choose(title,lat,lon,0);});
        marker.bindPopup(panel,{maxWidth:240,autoPanPadding:[25,45]}).addTo(layer);
        marker.on("click",()=>{
          if(small.matches)sheet(false);
          if(radius){
            const dy=radius/111.16,dx=radius/(111.32*Math.cos(lat*Math.PI/180));
            const bounds=[[lat-dy,lon-dx],[lat+dy,lon+dx]];
            extent?.remove();
            extent=L.rectangle(bounds,{color:"#bd7410",fillOpacity:.08,weight:2,interactive:false}).addTo(map);
            if(map.getZoom()<10)map.fitBounds(bounds,{animate:false,padding:[34,45]});
          }
          marker.openPopup();
        });
        marker.on("popupclose",()=>extent?.remove());
      }
    }).catch(()=>{toggle.disabled=true;toggle.textContent="Building map unavailable";});
  }
  let surveys, pose;
  function start(earlyChoice) {
    const aerial = L.control({position:"topright"});
    aerial.onAdd = () => {
      const box = L.DomUtil.create("div","surveyControl");
      L.DomEvent.disableClickPropagation(box);
      L.DomEvent.disableScrollPropagation(box);
      box.innerHTML = `<button id="showSurveys" aria-pressed="false" aria-controls="surveyKey">Aerial coverage</button>
        <button id="showBuildings" aria-pressed="false">3D buildings</button>
        <div id="surveyKey" hidden><span>National &amp; regional</span><span>OpenAerialMap</span>
        <small role="status"></small></div>`;
      const toggle = box.querySelector("button"), key = box.querySelector("#surveyKey");
      const notice = key.querySelector("small");

      toggle.onclick = async () => {
        key.hidden = toggle.getAttribute("aria-pressed") === "true";
        if (!key.hidden && small.matches) sheet(false);
        toggle.setAttribute("aria-pressed", String(!key.hidden));
        if (!key.hidden && !surveys) {
          notice.textContent = "Loading overview…";
          toggle.disabled = true;
          try {
            const {overlay} = await import("./aerial-coverage.js?v=57b9547b149a");
            surveys = overlay(map,notice, () => { if (small.matches) sheet(false); });
          } catch {
            notice.textContent = "Coverage unavailable";
          } finally { toggle.disabled = false; }
        }
        surveys?.show(!key.hidden);
      };
      return box;
    };
    aerial.addTo(map);
    buildingPins();
    new ResizeObserver(() =>
      map.invalidateSize({ pan: true, animate: false }),
    ).observe($("map"));
    if (!earlyChoice) {
      clear();
      world();
    }
    function forget(){history.replaceState({...history.state,setup:null},"",location.pathname);clear()}
    $("reset").onclick = forget;
    $("extent").onclick = () => {
      forget();
      $("query").value = "";
      $("query").dispatchEvent(new Event("input", {bubbles:true}));
      $("panel").scrollTop = 0;
      world();
    };
    $("handle").onclick = () =>
      sheet($("sheet").classList.contains("collapsed"));
    let startY;
    $("handle").onpointerdown = (e) => {
      startY = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    $("handle").onpointerup = (e) => {
      if (Math.abs(e.clientY - startY) > 12) {
        $("handle").addEventListener(
          "click",
          (e) => e.stopImmediatePropagation(),
          { capture: true, once: true },
        );
        sheet(e.clientY < startY);
      }
    };
    $("query").addEventListener("focus", () => {
      if (small.matches) sheet(false);
    });
    for (const [key, polygon] of Object.entries(areas)) {
      const [name, res, region, color] = models[key];
      const shape = L.polygon(polygon, {
        color,
        weight: 2,
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(map);
      shape.bringToBack();
      boundaries.push(shape);
      shape.bindTooltip(name + " · " + res, {
        permanent: true,
        direction: key === "iconz" ? "bottom" : "top",
        className: "coverageLabel",
        opacity: 0.95,
      });
      const showLabel = () => {
        const bounds = shape.getBounds();
        const width =
          map.latLngToLayerPoint(bounds.getNorthEast()).x -
          map.latLngToLayerPoint(bounds.getNorthWest()).x;
        if (!historical() && width > 105 && map.getZoom() < 8)
          shape.openTooltip([key === "iconz" ? bounds.getSouth() : bounds.getNorth(), bounds.getCenter().lng]);
        else shape.closeTooltip();
      };
      map.on("zoomend", showLabel);
      showLabel();
      if (key === "nz") {
        boundaries.push(
          L.polygon(
            polygon.map(([y, x]) => [y, x - 360]),
            shape.options,
          ).addTo(map),
        );
      }
      const link = button($("legend"), region, () => focus(shape.getBounds()));
      link.style.setProperty("--area", color);
      const detail = document.createElement("span");
      detail.textContent = name + " · " + res;
      link.append(detail);
    }
    function updateLayers() {
      for (const layer of boundaries)
        layer.setStyle({ fillOpacity: map.getZoom() >= 8 ? 0 : 0.14 });
      if (!historical() && map.getZoom() >= 8 && !camera) {
        cameraPins.addTo(map);
        for (const marker of cameraPins.getLayers()) {
          const near =
            point &&
            map
              .latLngToLayerPoint(point)
              .distanceTo(map.latLngToLayerPoint(marker.getLatLng())) < 28;
          marker.getElement().hidden = !!near;
        }
      } else cameraPins.remove();
    }
    for (const c of cameras) {
      $("webcam").add(new Option(c.title, c.id));
      const icon = L.divIcon({
        className: "cameraPin",
        iconSize: [28, 28],
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 6h5l2-3h6l2 3h5v15H2Z"/><circle cx="12" cy="13" r="4"/></svg>',
      });
      L.marker([c.lat, c.lon], { icon, title: c.title })
        .bindTooltip(c.title)
        .addTo(cameraPins)
        .on("click", () => useCamera(c));
    }
    $("cameraList").ontoggle = () => {
      if ($("cameraList").open && !point) {
        map.fitBounds(
          cameras.map((c) => [c.lat, c.lon]),
          { padding: [40, 45], animate: false },
        );
        cameraPins.addTo(map);
      }
    };
    $("webcam").onchange = () => {
      const c = cameras.find((c) => c.id === $("webcam").value);
      if (c) useCamera(c);
    };
    $("eraMode").onclick=()=>changePeriod(true);
    $("forecastMode").onclick=()=>{changePeriod(false);updateLayers()};
    changePeriod(new URLSearchParams(location.search).get("mode")==="history");
    map.on("zoomend moveend", updateLayers);
    updateLayers();
    $("compare").onchange = () =>
      switchModel($("compare").checked ? "pair" : mode);
    $("run").onchange = () => {
      message("");
      populateSteps();
    };
    $("step").onchange = () => message("");
    $("latest").onclick = matchLatest;
    if(initialSetup&&!earlyChoice){resume(initialSetup);return}
    if (earlyChoice) {
      select(...earlyChoice);
      return;
    }
    if (requested==="amps") {
      const view=viewpoints.find(([name])=>name.toLowerCase().replaceAll(" ","-")===query.get("view"));
      if(view) return chooseRoss(view);
    }
    if (requested) {
      restore(requested);
    } else {
      try {
        const key = sessionStorage.getItem("lastViewpointKey");
        const model = Object.keys(keys).find((id) => keys[id] === key);
        if (model && sessionStorage.getItem("viewpoint" + key))
          button($("shortcuts"), "Last location", () => restore(model));
      } catch {} // The full chooser is available without session storage.
    }
    function restore(requested) {
      const saved = JSON.parse(
        sessionStorage.getItem("viewpoint" + keys[requested]) || "null",
      );
      const c = cameras.find(
        (c) =>
          c.lat === saved?.lat &&
          c.lon === saved?.lon &&
          c.title === saved?.name,
      );
      const [name, lat, lon, bearing] =
        requested === "iconau" ? ["Sydney Harbour", -33.855, 151.220, 256] :
        sites[{ cook: 4, nz: 8, iconz: 8, hrrr: 25, global: 13 }[requested] ?? 0];
      if(!saved && requested==="amps") return chooseRoss(viewpoints[0]);
      const p = saved || { name, lat, lon, bearing };
      choose(p.name, p.lat, p.lon, p.bearing, true, {
        model: requested,
        saved,
        camera: c,
      });
    }
  }
  function useCamera(c) {
    choose(c.title, c.lat, c.lon, c.bearing, true, { camera: c });
  }
  function select(pin, options) {
    surveys?.dismiss();
    pose = options.pose ?? options.saved?.pose;
    camera = options.camera;
    point = pin;
    if(options.saved)changePeriod(!!options.saved.historyDate);
    configure(pin,position,q=>{if(window.rememberMap(q))location.href="view.html?"+q;},options.saved);
    $("selection").hidden = false;
    $("discover").hidden = true;
    $("coverage").open = false;
    if(history.state?.setup && options.saved!==initialSetup)history.replaceState({...history.state,setup:null},"");
    $("useDrone").hidden=true;
    document.querySelector("#panel h1").textContent="Set up your view";
    $("handle").textContent = "Set up your view · "+$("place").textContent;
    $("sheetBody").scrollTop=0; $("panel").scrollTop=0;
    $("cameraTools").hidden = !camera;
    $("latest").disabled = false;
    $("officialWebcam")?.remove();
    if (camera) {
      cameraPins.remove();
      $("coords").textContent +=
        " · " + (camera.estimated ? "≈" : "") + camera.msl + " m MSL";
      const link = cameraLink(camera, currentTime);
      link.id = "officialWebcam";
      $("cameraTools").prepend(link);
    } else if (!historical() && map.getZoom() >= 8) cameraPins.addTo(map);
    choices = available(areas, pin.lat, pin.lng);
    $("choices").hidden = !choices.length;
    $("compareRow").hidden = !(
      choices.includes("ch") && choices.includes("eu")
    );
    $("models").replaceChildren();
    for (const key of [...choices, "global"]) {
      const [name, res] = models[key];
      const b = button($("models"), name, () => switchModel(key));
      b.dataset.model = key;
      const sub = document.createElement("span");
      sub.textContent = res;
      b.append(sub);
    }
    const preferred = options.model;
    const key =
      preferred === "global" ||
      choices.includes(preferred) ||
      (preferred === "pair" && !$("compareRow").hidden)
        ? preferred
        : choices[0] || "global";
    runList = [];
    clearTime = null;
    sheet(true);
    switchModel(key, options);
  }

  function active() {
    return runList.find((r) => r.run === $("run").value);
  }
  function currentTime() {
    if (mode === "global") return clearTime?.();
    const run = active();
    return (
      run && validTime(run, parseInt($("step").value, 10)) + minute() * 60000
    );
  }
  const minute = () => Number($("step").value.split("m")[1] || 0);
  const format = (t) => localClock(zone(point.lat, point.lng)).option(t);
  function populateSteps(target) {
    const r = active();
    const clock = localClock(zone(point.lat, point.lng)).option;
    $("step").replaceChildren(
      ...r.steps.map((k) => new Option(clock(validTime(r, k)), k)),
    );
    const explicit = Number.isFinite(target);
    if (!Number.isFinite(target))
      target = r.run === archive ? validTime(r, 8) : Date.now();
    const k = nearest(r, target);
    $("step").value = k;
    if (
      target < validTime(r, r.steps[0]) ||
      target > validTime(r, r.steps.at(-1))
    )
      return;
    const base = r.steps.filter((i) => validTime(r, i) <= target).at(-1);
    const minutes = Math.floor((target - validTime(r, base)) / 60000);
    if (minutes && explicit) {
      const option = new Option(
        clock(validTime(r, base) + minutes * 60000),
        base + "m" + minutes,
      );
      $("step").add(option, r.steps.indexOf(base) + 1);
      $("step").value = option.value;
    }
  }
  function switchModel(key, options = {}) {
    const target = options.when ?? currentTime(),
      previous = active()?.run;
    const ticket = ++generation;
    const pair = key === "pair";
    if (!pair) mode = key;
    else if (!["ch", "eu"].includes(mode)) mode = "ch";
    $("compare").checked = pair;
    for (const b of $("models").children)
      b.setAttribute("aria-pressed", b.dataset.model === mode);
    $("forecast").hidden = mode === "global";
    $("clear").hidden = mode !== "global";
    $("description").textContent = pair
      ? "Same viewpoint and time on both ICON grids. Switch models in the viewer."
      : mode === "global"
        ? choices.length
          ? "Clear sky · Sun, shadows and snow cover"
          : "Clear sky only. No regional forecast here."
        : mode === "amps" ? "NSF NCAR Polar WRF · Hourly to 39 h · 00 and 12 UTC · New Zealand time"
        : mode === "hrrr" ? "NOAA HRRR · Hourly to 36 h · Updated every 6 hours"
        : ["iconz", "iconau"].includes(mode) ? "DWD global ICON · Hourly to 36 h · 00 and 12 UTC runs · Surface rain and snow rates only"
        : mode === "eu"
          ? "Hourly · Surface rain and snow rates only"
          : grids[mode]
            ? "WRF · 20-minute forecast steps"
            : "Hourly · Swiss high-resolution forecast";
    message("");
    runList = [];
    clearTime = null;
    $("latest").disabled = true;
    if (mode === "global") {
      clearTime = picker(position, build, target,options.saved?.start);
      return;
    }
    $("go").textContent = "Open weather view →";
    $("go").disabled = true;
    $("step").replaceChildren();
    $("run").replaceChildren(new Option("Checking forecasts…"));
    const km = grids[mode];
    async function forecasts() {
      if (pair) return pairedRuns();
      if (!km) return iconRuns(mode);
      const current = await dataset();
      const manifest = (source) => api(source.base + km + "/manifest.json");
      const list = [await manifest(current)];
      if (current.previous) {
        try {
          const older = await dataset(current.previous);
          if (older.cycle === current.previous)
            list.push(await manifest(older));
        } catch {} // Previous cycles can expire during an update.
      }
      return list;
    }
    forecasts()
      .then((list) => {
        if (ticket !== generation) return;
        runList = list;
        $("run").replaceChildren(
          ...list.map(
            ({ run, preview }, i) =>
              new Option(
                new Date(origin(run))
                  .toISOString()
                  .slice(0, 13)
                  .replace("T", " ") +
                  ":00" +
                  (preview
                    ? " · preview"
                    : run === archive
                      ? " · demo archive"
                      : i
                        ? ""
                        : " · latest"),
                run,
              ),
          ),
        );
        if (!list.length) throw Error("No published runs available.");
        const wanted = options.model
          ? options.saved?.run || query.get("cycle")
          : previous;
        if (list.some((r) => r.run === wanted)) $("run").value = wanted;
        else if (Number.isFinite(target)) {
          const covering = list.find(
            (r) =>
              validTime(r, r.steps[0]) <= target &&
              target <= validTime(r, r.steps.at(-1)),
          );
          if (covering) $("run").value = covering.run;
        }
        const saved = options.saved;
        populateSteps(
          saved && saved.run === active().run
            ? origin(saved.run) +
                (saved.step * (saved.spacing || active().minutes || 60) +
                  (saved.minute || 0)) *
                  60000
            : target,
        );
        $("go").disabled = false;
        $("go").onclick = launch;
        $("latest").disabled = false;
      })
      .catch((e) => {
        if (ticket !== generation) return;
        $("run").replaceChildren(new Option("Unavailable"));
        if(!historical())message(e.message + " Choose another model or clear sky.");
      });
  }
  async function matchLatest() {
    const ticket = generation;
    $("latest").disabled = true;
    try {
      const t = await latestImageTime(camera);
      if (ticket !== generation) return;
      const r = runList.find(
        (r) =>
          validTime(r, r.steps[0]) <= t && t <= validTime(r, r.steps.at(-1)),
      );
      if (!r)
        throw Error("Latest image falls outside the available forecasts.");
      $("run").value = r.run;
      populateSteps(t);
      message("Matched webcam · " + format(t));
    } catch (e) {
      if (ticket === generation) message(e.message);
    } finally {
      if (ticket === generation) $("latest").disabled = false;
    }
  }
  function launch() {
    const r = active(),
      p = {
        ...position(),
        run: r.run,
        spacing: r.minutes || 60,
        minute: minute(),
        step: parseInt($("step").value, 10),
      };
    const pair = $("compare").checked;
    const km = grids[mode];
    const key = keys[pair ? "pair" : mode];
    try {
      sessionStorage.setItem("viewpoint" + key, JSON.stringify(p));
      sessionStorage.setItem("lastViewpointKey", key);
    } catch {}
    const q = new URLSearchParams({
      lat: p.lat,
      lon: p.lon,
      name: p.name,
      axis: p.bearing,
      cycle: p.run,
      step: p.step,
    });
    if (km) {
      q.set("nz", km);
      q.set("spacing", p.spacing);
    }
    if (mode === "hrrr" || mode==="amps") q.set("model",mode);
    applyLandmarkView(q,p);
    if (mode === "iconau") q.set("icon", "au");
    if (mode === "iconz") q.set("icon", "nz");
    if (mode === "eu") q.set("icon", "eu");
    if (pair) {
      q.set("pair", 1);
      if (r.preview) q.set("preview", 1);
    }
    if (minute()) q.set("minute", minute());
    if (camera) q.set("webcam", camera.id);
    if (p.lat === -45.87416 && p.lon === 170.50362) q.set("pitch", -10);
    if (p.lat === 48.86255 && p.lon === 2.288) {
      q.set("pitch", 8);
      q.set("fov", 72);
    }
    if (build) q.set("v", build);
    if(window.rememberMap(q)) location.href = "view.html?" + q;
  }
  return { start, select, inspectSurvey: point => surveys?.inspect(point) };
}
