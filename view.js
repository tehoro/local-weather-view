import {fireworksStep,harbourPitch} from "./fireworks.mjs?v=ddfe596e85e2";
import { countVisit } from "./usage.js?v=ddfe596e85e2";
import { resumeStudy, restoreStudy, studyControls, studyURL } from "./study.js?v=ddfe596e85e2";
import { field, mountFields, windRows } from "./fields.js?v=ddfe596e85e2";
import { solar } from "./weather.js?v=ddfe596e85e2";
import { launch, zone } from "./global.js?v=ddfe596e85e2";
import { linkedRun, retimeLink, archive } from "./icon.js?v=ddfe596e85e2";
import { dataset } from "./nz.js?v=ddfe596e85e2";
import "./shell.js?v=ddfe596e85e2";
// Decode the next forecast off the UI thread while the GPU draws the current pair.
const sources = {};
let study;
function forecastLoader(p, manifest, run, model) {
  const source = {manifest};
  if (!p.center) sources[model] = source;
  const worker = new Worker("./forecast-worker.js?v=ddfe596e85e2", { type: "module" });
  if (study) worker.postMessage({files:study.files});
  let heights;
  const pending = new Map();
  let failure;
  let buffer;
  if (manifest.km)
    buffer = {
      interval: manifest.interval,
      loaded: new Set(),
      fetch(chunk) {
        const key = "warm" + chunk;
        if (failure) return Promise.reject(failure);
        if (pending.has(key)) return pending.get(key).promise;
        const promise = new Promise((resolve, reject) => {
          pending.set(key, { resolve, reject });
          worker.postMessage({ manifest, warm: chunk });
        });
        pending.get(key).promise = promise;
        return promise;
      },
    };
  worker.onmessage = ({ data: { step, result, error, packed, windTile } }) => {
    if(windTile){
      const {name,bytes}=windTile;
      if(!pointTiles.has(manifest.base+"wind"+name))
        pointTiles.set(manifest.base+"wind"+name,Promise.resolve(windRows(bytes,manifest.steps.length,manifest.wind)));
      return;
    }
    if (packed) {
      buffer.loaded = new Set(packed);
      buffer.changed?.();
      return;
    }
    if(result?.thermal?.heights){
      const h=result.thermal.heights;
      // Moving levels can change with time. Only share exact duplicates.
      if(heights && heights.length===h.length && h.every((z,i)=>z===heights[i]))
        result.thermal.heights=heights;
      else heights=h;
    }
    if (result?.fieldSizes) source.sizes=result.fieldSizes;
    const task = pending.get(step);
    pending.delete(step);
    if (error) task.reject(Error(error));
    else task.resolve(result);
  };
  worker.onerror = () => {
    failure = Error("Forecast worker unavailable. Reload the viewer.");
    for (const task of pending.values()) task.reject(failure);
    pending.clear();
  };
  let sequence = 0;
  const readSurface = (surface) =>
    new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      const id = "surface" + sequence++;
      pending.set(id, { resolve, reject });
      worker.postMessage({ surface, id, manifest });
    });
  const load = (step, indexSurface = false) =>
    new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      pending.set(step, { resolve, reject });
      worker.postMessage({
        request: { ...p, step, indexSurface },
        manifest,
        time: new Date(+run + step * (manifest.minutes || 60) * 60000),
      });
    });
  load.prioritize=steps=>worker.postMessage({prioritize:steps,interval:manifest.km?manifest.interval:0});
  load.activate = () => {
    sources[model] = source;
    globalThis.loadForecast = load;
    globalThis.readWRFSurface = readSurface;
    globalThis.wrfBuffer = buffer;
    return buffer;
  };
  load.dispose = () => {
    worker.terminate();
    failure = Error("Forecast area replaced");
    for (const task of pending.values()) task.reject(failure);
    pending.clear();
  };
  return load;
}
import { terrain, streamTerrain } from "./terrain.js?v=ddfe596e85e2";
const status = (text) => (document.querySelector("#msg").textContent = text);
// A one-degree tile contains many native cells. Decode it once per visit.

const pointTiles = new Map();
function cachedTile(key, load) {
  if (!pointTiles.has(key)) {
    const task = load().catch((e) => {
      pointTiles.delete(key);
      throw e;
    });
    pointTiles.set(key, task);
  }
  return pointTiles.get(key);
}
async function pointSeries({ tile, index, count }, { steps, base: iconBase }) {
  const view = await cachedTile(iconBase + "series" + tile, async () => {
    const r = await field(
      iconBase + "series/" + tile + ".bin?hours=" + steps.join("-"),
    );
    if (!r.ok) throw Error("Meteogram unavailable");
    const bytes = await new Response(
      r.body.pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer();
    if (bytes.byteLength !== 10 * count * steps.length)
      throw Error("Incomplete meteogram");
    return new DataView(bytes);
  });
  function value(offset) {
    const n = view.getUint16(2 * offset, true),
      e = (n >> 10) & 31,
      m = n & 1023;
    return (n & 32768 ? -1 : 1) * (e ? 1 + m / 1024 : m / 512) * 2 ** (e - 15);
  }
  return steps.map((_, i) =>
    Array.from({ length: 5 }, (_, j) => value((5 * i + j) * count + index)),
  );
}
async function cloudWind(
  { tile },
  p,
  { steps, base: iconBase, tileDegrees = 1, wind: format },
) {
  const windColumns = tileDegrees * 10;
  const data = await cachedTile(iconBase + "wind" + tile, async () => {
    const response = await field(
      iconBase + "wind/" + tile + ".bin?hours=" + steps.join("-"),
    );
    if (!response.ok) throw Error("Cloud winds unavailable");
    return windRows(await response.arrayBuffer(), steps.length, format);
  });
  const stride = 4 + steps.length * 6;
  if (!data.length || data.length % stride)
    throw Error("Incomplete cloud winds");
  const [lon, lat] = tile.split("_").map(Number);
  let best = Infinity,
    profile;
  for (let i = 0; i < data.length; i += stride) {
    const cell = data[i];
    const distance = Math.hypot(
      (lon + ((cell % windColumns) + 0.5) / 10 - p.lon) *
        Math.cos((p.lat * Math.PI) / 180),
      lat + (Math.floor(cell / windColumns) + 0.5) / 10 - p.lat,
    );
    if (distance < best) {
      profile = data.slice(i + 1, i + stride);
      best = distance;
    }
  }
  return profile;
}
async function start() {
  if (!isSecureContext) {
    status("WebGPU requires a secure connection. Open this view over HTTPS.");
    if (
      location.protocol === "http:" &&
      location.hostname === "localweatherview.neilgordon.me"
    ) {
      const link = document.createElement("a");
      link.href = location.href.replace(/^http:/, "https:");
      link.textContent = "Open this view securely";
      document.querySelector("#msg").append(link);
    }
    return;
  }
  const safari = navigator.userAgent.match(/Version\/([\d.]+).*Safari\//);
  if (!navigator.gpu?.requestAdapter) {
    status(
      safari
        ? "Safari " +
            safari[1] +
            " does not offer WebGPU on this page. Check for Safari and macOS updates, or open this same link in Chrome."
        : "This browser does not offer WebGPU on this page. Try an updated browser with hardware acceleration enabled.",
    );
    return;
  }
  status("Starting WebGPU…");
  let adapter;
  try {
    adapter = await navigator.gpu.requestAdapter();
  } catch (error) {
    status(
      "WebGPU failed to start (" +
        error.name +
        "). Restart the browser or open this link in another browser.",
    );
    return;
  }
  if (!adapter) {
    status(
      (safari ? "Safari " + safari[1] : "This browser") +
        " supports WebGPU but could not find a compatible GPU. Restart the browser or try this link in another browser.",
    );
    return;
  }
  let url = new URL(location.href);
  const id=url.searchParams.get("study");
  if(id){
    status("Opening saved weather…");
    study=await resumeStudy(id);
    mountFields(study.files);
    url=studyURL(study.meta,id,location.href);
    history.replaceState(history.state,"",url);
  }
  const q=url.searchParams;
  const directNY=q.get("fireworks")==="1" && !study && !q.has("era") && !q.has("lat");
  if(directNY){
    url.search=new URLSearchParams({nz:5,name:"Auckland",lat:-36.83765,lon:174.7644,
      axis:189,bearing:189.4,height:2,pitch:harbourPitch(innerWidth,innerHeight),
      fov:54,buildings:1,photo:0});
  }
  function finish(){
    const scene=globalThis.localPack;
    if(study)restoreStudy(scene,study);
    Object.assign(scene,{sources,studyControls,countVisit,solar,directNY});
    return import("./app.js?v=ddfe596e85e2");
  }
  let era,landJob,weatherProgress='',landProgress='',active=true;
  const report=()=>{if(active)status([landProgress,weatherProgress].filter(Boolean).join('\n'))};
  if(q.has('era')&&!study){
    if(q.get('era')==='archive'){
      const {openDay}=await import('./history.mjs?v=ddfe596e85e2');
      try {
        era=await openDay(q,text=>{weatherProgress=text;report()},point=>{
          landProgress='Loading regional terrain…';report();
          landJob=terrain(point,text=>{landProgress=text;report()})
            .then(land=>{landProgress='Terrain ready';report();return {land}},error=>({error}));
        });
        weatherProgress='ERA5 · Selected hour ready';report();
      }catch(e){
        active=false;
        const box=document.createElement('div');
        box.textContent=e.message;
        for(const [href,label] of [[location.href,'Retry'],['./era5.html','Saved examples'],['./','Back to map']]){
          const a=document.createElement('a');
          a.href=href;a.textContent=label;
          a.style.cssText='display:inline-block;background:#a4e7fc;color:#092438;border-radius:12px;margin:14px 6px;padding:10px 16px;text-decoration:none';
          box.append(a);
        }
        box.firstElementChild.before(document.createElement('br'));
        document.querySelector('#msg').replaceChildren(box);
        return;
      }
    }else era=await (await import('./era.mjs?v=ddfe596e85e2')).replay(q);
  }
  if(q.get("global")==="1"){
    const ground=landJob?async()=>{const result=await landJob;active=false;if(result.error)throw result.error;return result.land}:terrain;
    await launch(url,adapter,t=>{if(!landJob||!active)status(t)},ground,streamTerrain,solar,study,era);
    await finish();
    return;
  }
  const nz = ["1", "5"].includes(q.get("nz")) ? Number(q.get("nz")) : 0;
  const requested = q.get("cycle");
  status("Checking the forecast…");
  const source = nz ? (study ? {cycle:requested,base:"https://archive.invalid/run/grid/"} : await dataset(requested)) : null;
  const base = nz ? source.base + nz + "/" : "";
  const eu = !nz && q.get("icon") === "eu";
  const iconAU = !nz && q.get("icon") === "au";
  const iconNZ = !nz && q.get("icon") === "nz";
  const hrrr = !nz && q.get("model") === "hrrr";
  const amps = !nz && q.get("model") === "amps";
  const model = amps ? "amps" : hrrr ? "hrrr" : nz ? "wrf" : iconAU ? "icon-au" : iconNZ ? "icon-nz" : eu ? "icon-eu" : "icon-ch1";
  const paired = !nz && !amps && !hrrr && !iconAU && !iconNZ && q.get("pair") === "1";
  const key = amps ? "amps" : hrrr ? "hrrr" : iconAU ? "iconau" : iconNZ ? "iconz" : eu ? "eu" : "ch";
  const linked = study || nz ? null : await linkedRun(key, requested || archive, paired, q.has("preview"));
  const pair = paired ? linked : null;
  const manifest = study?.meta.manifest ?? (nz
    ? await (await fetch(base + "manifest.json")).json()
    : pair ? pair[eu ? "eu" : "ch"] : linked);
  if(!study && !pair && (iconAU || iconNZ || eu) && (manifest.cloudDiagnostics===1 || manifest.run==="2026121800")){
    manifest.enhancedClouds=globalThis.enhancedClouds=q.get("enhancedClouds")!=="0";
    const label=document.createElement("label"), box=document.createElement("input");
    box.type="checkbox";box.checked=manifest.enhancedClouds;
    label.append(box," Enhanced ICON clouds (reloads view)");
    document.getElementById("clouds").parentElement.after(label);
    box.onchange=()=>{
      const next=new URL(location.href);
      next.searchParams.set("enhancedClouds",box.checked?"1":"0");
      location.replace(next);
    };
  }
  const steps = study?.meta.visible ?? pair?.steps ?? manifest.steps;
  if(directNY){
    const step=fireworksStep(manifest);
    if(step===null){
      status("The current Auckland forecast does not cover New Year midnight. ");
      const link=document.createElement("a");
      link.href="./";link.textContent="Open the weather map";link.style.color="#a5eaff";
      document.querySelector("#msg").append(link);
      return;
    }
    q.set("step",step);q.set("spacing",manifest.minutes);
  }
  // Legacy national links used hourly indices. Cook Strait started at ten minutes.
  const spacing = nz ? Number(q.get("spacing")) || (nz === 5 ? 60 : requested ? 20 : 10) : 60;
  const replaced = !study && /^\d{10}$/.test(requested) && requested !== manifest.run;
  if (replaced) {
    retimeLink(q, manifest.run, steps, manifest.minutes || 60, spacing, zone(+q.get("lat"), +q.get("lon")));
    if (pair?.preview) q.set("preview","1");
    if (!nz) history.replaceState(history.state, "", url);
  }
  const label = amps ? "AMPS · 890 m" : hrrr ? "HRRR · 3 km" : (iconAU || iconNZ) ? "ICON · 13 km" : eu
    ? "ICON-EU"
    : manifest.run === archive
      ? "Archived ICON-CH1"
      : "ICON-CH1";
  if (!nz) {
    if (amps || hrrr || eu || iconAU || iconNZ) {
      document.querySelector("#metAxis span").textContent = "Local time";
      document.querySelector("footer").textContent =
        (amps ? "NSF NCAR · " : hrrr ? "NOAA · " : "Modified DWD ") + label + " · Terrain © Mapterhorn";
      document.querySelector("#met summary b").textContent =
        label + " meteogram";
      document.querySelector("#met small").textContent =
        "Local time · Nearest " + label + (amps ? " cell · Hourly totals · Rain/snow split estimated from temperature" : hrrr ? " cell · Hourly precipitation ending at the labelled time" : manifest.rainColumns ? " cell · Estimated 3D rain" : " cell · Surface precipitation only");
    }
  }
  if (pair) {
    document.querySelector("#metAxis span").textContent = "Local time";
    document.querySelector("footer").textContent =
      "MeteoSwiss · Modified DWD ICON-EU · Terrain © Mapterhorn";
  }
  if (nz) {
    if (manifest.run !== source.cycle)
      throw Error("Forecast cycle mismatch. Reload to retry.");
    if (!replaced && spacing !== manifest.minutes) {
      const offset =
        Number(q.get("step")) * spacing + Number(q.get("minute") || 0);
      q.set("step", Math.floor(offset / manifest.minutes));
      q.set("minute", offset % manifest.minutes);
    }
    q.set("spacing", manifest.minutes);
    q.set("cycle", manifest.run);
    history.replaceState(history.state, "", url);
    manifest.base = base;
    document.querySelector("footer").innerHTML =
      '<a href="./about.html">About &amp; credits</a> · WRF by Neil Gordon · Contains modified <a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">ECMWF data</a> © ECMWF 2026 · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Terrain <a href="https://mapterhorn.com/attribution">© Mapterhorn</a>';
    document.querySelector("#met small").textContent =
      "Choose a time · Nearest WRF cell · Arrows point downwind · " +
      manifest.minutes +
      " min mean rates ending at the labelled time · Snow includes graupel, in water equivalent";
    document.querySelector("#met summary b").textContent = "WRF meteogram";
    if (manifest.minutes === 20) {
      document.querySelector("#prev").textContent = "−20 min";
      document.querySelector("#next").textContent = "+20 min";
    }
  }
  const p = {
    name: (q.get("name") || "Map point").slice(0, 76),
    lat: Number(q.get("lat")),
    lon: Number(q.get("lon")),
    bearing: Number(q.get("axis")),
    fine: !amps,
    step: Number(q.get("step")),
    run: manifest.run,
  };
  if (!(
    (nz
      ? p.lat >= -49 && p.lat <= -33 && ((p.lon >= 163 && p.lon <= 180) || (p.lon >= -180 && p.lon <= -178))
      : amps ? p.lat>=-78.45 && p.lat<=-76.55 && p.lon>=164.6 && p.lon<=170.4 : hrrr ? p.lat >= 20 && p.lat <= 55 && p.lon >= -140 && p.lon <= -55 : iconAU ? p.lat >= -45 && p.lat < -8 && p.lon >= 111 && p.lon < 161
      : iconNZ ? p.lat >= -48 && p.lat <= -33 && p.lon >= 165 && p.lon <= 179.5
      : eu
        ? p.lat >= 24 && p.lat <= 72 && p.lon >= -26 && p.lon <= 65
        : p.lat >= 42 && p.lat <= 51 && p.lon >= -1 && p.lon <= 18) &&
    p.bearing >= 0 &&
    p.bearing <= 360 &&
    steps.includes(p.step)
  ))
    throw Error("Choose a location and an available hour on the map.");
  const run = new Date(
    Date.UTC(
      +p.run.slice(0, 4),
      +p.run.slice(4, 6) - 1,
      +p.run.slice(6, 8),
      +p.run.slice(8),
    ),
  );
  const time = new Date(+run + p.step * (manifest.minutes || 60) * 60000);
  const stamp = (d) => d.toISOString().replace(".000Z", "Z");
  document.getElementById("placeTitle").textContent = p.name;
  document.getElementById("model").textContent = nz
    ? "WRF " +
      nz +
      " km · " +
      manifest.run.slice(6, 8) +
      " " +
      new Date(+run).toLocaleDateString("en-GB", {
        month: "short",
        timeZone: "UTC",
      }) +
      " " +
      manifest.run.slice(8) +
      " UTC run"
    : label + " · " + stamp(run).slice(0, 13).replace("T", " ") + " UTC run";
  document.title = "Local Weather View · " + p.name;
  document.querySelector("h1").textContent = document.title;
  status(
    nz
      ? "Loading nearby WRF columns…"
      : "Reading nearby " + label + " columns…",
  );
  const center = study?.meta.center;
  const loader=forecastLoader(center ? {...p,center} : p, manifest, run,model);
  loader.activate();
  let worker,stopped=false,air,land;
  async function firstTerrain(){
    if(typeof OffscreenCanvas!=="undefined")try{
      return await new Promise((resolve,reject)=>{
        worker=new Worker("./terrain.js?v=ddfe596e85e2",{type:"module"});
        worker.onerror=()=>reject(Error("Terrain worker unavailable"));
        worker.onmessage=({data})=>{
          if(data.progress)status(data.progress);
          else if(data.land)resolve(data.land);
          else reject(Error("Terrain worker failed"));
        };
        worker.postMessage({initial:true,p:{lat:p.lat,lon:p.lon,bearing:p.bearing,fine:p.fine,global:p.global}});
      });
    }catch(error){
      if(stopped)throw error;
    }finally{worker?.terminate()}
    return terrain(p,status);
  }
  try{
    [air,land]=await Promise.all([loader(p.step,true),firstTerrain()]);
  }catch(error){
    stopped=true;worker?.terminate();loader.dispose();throw error;
  }
  function locationAt(cell) {
    const angle = (p.bearing * Math.PI) / 180;
    const a = Math.sin(angle),
      b = Math.cos(angle);
    return {
      lat: p.lat + (cell.x * b + cell.y * a) / 111.16,
      lon:
        p.lon +
        (cell.x * a - cell.y * b) /
          (111.32 * Math.cos((p.lat * Math.PI) / 180)),
    };
  }
  async function surfaceAt(cell, m = manifest) {
    if (nz) return trimSeries(await globalThis.readWRFSurface(cell));
    const location = locationAt(cell);
    const [rows, windProfile] = await Promise.all([
      pointSeries(cell, m),
      cloudWind(cell, location, m).catch(() => null),
    ]);
    return trimSeries({rows,windProfile});
  }
  const offset=manifest.steps.indexOf(steps[0]);
  function trimSeries({rows,windProfile,heights}){
    const end=offset+steps.length;
    return {rows:rows.slice(offset,end), heights:heights?.slice(offset,end),
      windProfile:windProfile && [...windProfile.slice(0,3),...windProfile.slice(3+6*offset,3+6*end)]};
  }
  function forecastWind(point, origin) {
    if (nz) return point.windProfile;
    const location = origin ? locationAt({x:origin.x/1000,y:origin.y/1000}) : p;
    return cloudWind(point, location, manifest).catch(() => null);
  }
  const windProfile=await forecastWind(air.point,center);
  const detail = land.detail;
  const models =
    pair &&
    ["ch", "eu"].map((key) => {
      const m = pair[key];
      return {
        model: key === "ch" ? "icon-ch1" : "icon-eu",
        label: key === "ch" ? "ICON-CH1" : "ICON-EU",
        spacingKm: m.spacingKm || 1,
        load:
          m === manifest ? globalThis.loadForecast : forecastLoader(p, m, run,key==="ch"?"icon-ch1":"icon-eu"),
        surfaceAt: (cell) => surfaceAt(cell, m),
        wind: (point) => cloudWind(point, p, m).catch(() => null),
        ...(m === manifest
          ? {
              locations: air.locations,
              modelHeights: air.modelHeights,
              windProfile,
            }
          : {}),
      };
    });
  const cam = !nz && !iconAU && !iconNZ && q.has("webcam") ? await import("./webcam.js?v=ddfe596e85e2") : null;
  const camera = cam?.cameras.find(c=>c.id===q.get("webcam") && c.lat===p.lat && c.lon===p.lon);
  const webcam = camera ? {camera, time: +time} : null;
  if (camera) document.getElementById("titleBlock").append(cam.cameraLink(camera, () => webcam.time));
  globalThis.localPack = {
    webcam,
    replaced,
    erebus: amps ? (await import("./ross.js?v=ddfe596e85e2")).erebus(p,manifest) : null,
    ampsSurface: amps ? await (await import("./ross.js?v=ddfe596e85e2")).surface(p,manifest) : null,
    id: "pages",
    models,
    center,
    forecastWind,
    nextForecast: !study && !pair && !eu
      ? center => forecastLoader({...p,center},manifest,run,model)
      : null,
    driftOffset:offset,
    windProfile,
    async seaRows(cell,model){
      if(nz)return trimSeries(await globalThis.readWRFSurface(cell)).rows;
      const m=pair?(model==="icon-ch1"?pair.ch:pair.eu):manifest;
      return trimSeries({rows:await pointSeries(cell,m)}).rows;
    },
    surfaceAt,
    locations: air.locations,
    thermal: air.thermal,
    request: p,
    place: p.name,
    target: "Initial view",
    lat: p.lat,
    lon: p.lon,
    model,
    spacingKm: manifest.spacingKm,
    minutes: manifest.minutes || 60,
    km: nz,
    zone: zone(p.lat, p.lon),
    run: stamp(run),
    times: [stamp(time)],
    defaultHour: 0,
    steps,
    bearing: p.bearing,
    pitch: webcam?.camera.pitch ?? land.pitch,
    fov: webcam ? cam.openingFov(camera,innerWidth/innerHeight) : land.preset ? (land.patch ? 49 : 43) : 66,
    base: land.base,
    eye: land.base + 4,
    modelHeights: air.modelHeights,
    patch: land.patch,
    streamTerrain: (publish, unavailable) =>
      streamTerrain({ ...p, detail }, publish, unavailable),
    preparedTerrain: !!land.preset,
  };
  document.querySelector("header .muted").textContent =
    (nz
      ? "WRF · " + nz + " km · " + manifest.minutes + " min · "
      : label + " · ") +
    stamp(run).slice(0, 13).replace("T", " ") +
    " UTC run · " +
    (land.preset
      ? "Swiss terrain · 2 m source"
      : land.detail
        ? "Detailed terrain"
        : "Regional terrain (detail unavailable)") +
    (land.far ? "" : " · Distant terrain unavailable") +
    (air.partial ? " · Partial model coverage" : "");
  Object.assign(globalThis, {
    sun: air.sun,
    swath: air.swath,
    weather: air.weather,
    snow: air.snow,
    localData: {
      far: land.far,
      peak: land.peak,
      alps: land.alps,
      h0: air.raw.buffer, ice:air.ice, rainPresent:air.rainPresent, snowPresent:air.snowPresent,
    },
  });
  status("Drawing the view…");
  globalThis.viewerAdapter = adapter;
  await finish();
}
start().catch((e) =>
  status(e.message + " Return to the map to try another view."),
);
