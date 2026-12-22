import {stationaryTerrain} from "./stationary-terrain.mjs?v=2b0892cee3cb";
import { encodePhoto, creditVideo } from "./export-credit.js?v=2b0892cee3cb";
import { lunarSky, lunarPixels } from "./moon.mjs?v=2b0892cee3cb";
import { localClock } from "./time.mjs?v=2b0892cee3cb";
import { movie, movieSize } from "./movie.js?v=2b0892cee3cb";
import { meteogram, windFrom, speedText, tempText, heightText, unit } from "./meteogram.js?v=2b0892cee3cb";
import {
  surfaceOffset,
  half, encodeDetail,
  surfaceCell,
  particleField, particleView,
  sampleParticles,
  flakeAmount,
  particleWind,
  flightTemperature,
  snowAppearance,
  flightPosition, forecastRadius, weatherDistance, weatherTarget,
  cameraCoordinates, coordinateLabel, photoPlace,
  flightDelta,
  playbackClock,
  scene,
  readView,
  shareURL,
  sunlight,
  camsSampler, camsPoint, aerosolProfile,
  textureDrift,
} from "./view.mjs?v=2b0892cee3cb";
const $ = (id) => document.getElementById(id),
  cv = $("view"),
  deg = Math.PI / 180,
  home = scene.bearing;
let trees = null;
let city = null, blocks = null, cityCredit = "IGN BD TOPO® Dec 2026";
let movieDelta = null,
  captureFrame = null,
  lakeCredit = "",
  movieCredit = "",
  movieURL;
let animate = () => {},
  air = true,
  paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
let az = home,
  pitch = scene.pitch,
  fov = scene.fov,
  h = scene.defaultHour,
  show = !scene.global && (scene.study?.meta.settings.show ?? true),
  ready = false,
  busy = false,
  drag = false,
  running = false,
  dirty = false,
  timer,
  render,
  deviceName = "",
  failed = false;

function fail(e) {
  failed = true;
  $("msg").textContent = String(e);
}
// Safari may deliver errors from injected scripts to the page, even when
// every viewer module is still running. Keep those in the developer console.
function viewerError(error, file) {
  const source =
    file ||
    String(error?.stack || "")
      .split("\n")
      .find((line) => line.includes("://"));
  if (!hosted || (!ready && source?.includes(location.origin + "/")))
    fail(error);
}
addEventListener("unhandledrejection", (e) => viewerError(e.reason));
addEventListener("error", (e) => viewerError(e.error || e.message, e.filename));
const { formatTime, zoneAt, option: localOption } = localClock(scene.zone, scene.km || scene.model === "icon-nz" ? "en-NZ" : "en-GB");
const live = scene.request;
const viewpointKey = scene.global ? "global" : scene.km || (scene.models ? "pair" :
  scene.model === "amps" ? "amps" : scene.model === "hrrr" ? "hrrr" : scene.model === "icon-au" ? "iconau" : scene.model === "icon-nz" ? "iconz" : scene.model === "icon-eu" ? "eu" : "");
const hosted = scene.id === "pages";
const camera = !!live && typeof bundle === "undefined";
const grindelwald =
  !!live &&
  Math.hypot((scene.lat - 46.624) * 111.16, (scene.lon - 8.041) * 76.5) < 2;
const params = new URL(location.href).searchParams;
const requestedHeight = Number(params.get("height"));

const homeHeight = scene.webcam ? Math.max(2,scene.webcam.camera.msl-scene.base) : hosted ? 30 : 4;
let altitude =
  camera &&
  params.get("height")?.trim() &&
  requestedHeight >= 0 &&
  Number.isSafeInteger(Math.round(requestedHeight))
    ? Math.round(requestedHeight)
    : homeHeight;
let showHaze = !hosted || params.get("haze") !== "0";
let photo = camera && params.get("photo") !== "0",
  maps = null,
  controller,
  loadPhoto;
const drone = hosted && $("fly");
let flight = flightPosition(
  scene.patch,
  drone ? +params.get("flyX") : 0,
  drone ? +params.get("flyY") : 0,
);
const placeTitle = $("placeTitle");
const launchTitle = placeTitle?.textContent;
function syncPlace() {
  if (!placeTitle) return;
  const place = photoPlace(scene, flight);
  const title = place === scene.place ? launchTitle : place;
  if (placeTitle.textContent !== title) placeTitle.textContent = title;
}
const region = {x:0, y:0, limit:16000};
let followRegion, resetRegion, studyHome;
const launchCenter = {x:0,y:0};
const cellKm = scene.km || scene.spacingKm || 1;
let weatherCenter = scene.center ?? launchCenter, weatherStop;

let regionalBits,
  detail,
  followTerrain,
  followPhoto,
  aimPhoto,
  groundBits,
  groundOffset = 0,
  latched = false,
  spaceHeld = false;
let pilot,
  lastTap = null;
const flying = () => spaceHeld && !latched;
function flightMode() {
  if (!drone) return;
  drone.setAttribute("aria-pressed", String(latched || flying()));
  cv.classList.toggle("flying", flying());
  // Rebase an active drag so pressing or releasing Space never jumps.
  if (ptr.size === 1 && ["pan", "fly"].includes(gesture.mode)) {
    const [[x, y]] = ptr.values();
    gesture = {
      mode: flying() ? "fly" : "pan",
      x,
      y,
      travel: travelScale(),
      altitude,
      moved: true,
    };
  }
}
function moveEye(x, y, holdMSL = false) {
  // During sustained travel prioritise the current weather over downloading
  // every hour of a section we will leave in seconds.
  if (ready && scene.nextForecast && (x !== flight.x || y !== flight.y)) {
    clearTimeout(settle);
    settle = setTimeout(() => {
      settle = null;
      scheduleForecast();
    }, 3000);
  }
  weatherStop = null;
  if (ready && (scene.nextForecast || scene.km || scene.center) && (x !== flight.x || y !== flight.y)) {
    const pos = flightPosition(scene.patch,x,y,region);
    if (weatherDistance(pos,weatherCenter) > forecastRadius*1000)
      weatherStop = scene.nextForecast ? "forecast" : "Edge of saved forecast";
    else if (!surfaceCell(scene.locations,pos,cellKm))
      weatherStop = scene.model === "amps" ? "Edge of AMPS coverage" : scene.model === "hrrr" ? "Edge of HRRR coverage" : scene.model === "icon-au" ? "Edge of Australian ICON coverage" : scene.model === "icon-nz" ? "Edge of NZ ICON coverage" : !scene.km ? "Edge of ICON-CH1 coverage" : "Edge of WRF " + scene.km + " km coverage";
    if (weatherStop) {
      followWeather();
      return;
    }
  }
  const previous = groundOffset;
  flight = flightPosition(scene.patch, x, y, region);
  groundOffset = groundBits
    ? surfaceOffset(flight, scene.base, regionalBits, groundBits, detail, region)
    : 0;
  if (holdMSL) altitude = Math.max(2, altitude + previous - groundOffset);
  showAltitude();
  if (hosted) followSurface();
  followTerrain?.(flight);
  followRegion?.();
  if (ready && scene.nextForecast) followWeather();
}
function flyBy(right, forward) {
  const [dx, dy] = flightDelta((home - az) * deg, right, forward);
  moveEye(flight.x + dx, flight.y + dy);
  globalThis.viewerUI.feedback(
    weatherStop ? (weatherStop === "forecast" ? "Loading forecast…" : weatherStop) : flight.edge
      ? "Edge of regional terrain"
      : heightText(Math.hypot(flight.x, flight.y)) + " from start · " + heightText(altitude) + " AGL",
  );
  update(true);
}
const travelScale = () => 110 + altitude * 1.6;
if (drone) {
  $("reset").textContent = "↺ Reset view";
  drone.onclick = () => {
    if (busy || !ready) return;
    setPilot(!latched);
    drone.blur();
  };
  addEventListener("keydown", (e) => {
    if (
      latched ||
      e.code !== "Space" ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      !ready ||
      busy ||
      document.querySelector("dialog[open]") ||
      e.target.closest("input, select, textarea, button, a, [contenteditable]")
    )
      return;
    e.preventDefault();
    if (!e.repeat) {
      spaceHeld = true;
      flightMode();
    }
  });
  function releaseSpace() {
    spaceHeld = false;
    flightMode();
  }
  addEventListener("keyup", (e) => {
    if (e.code === "Space") releaseSpace();
  });
  addEventListener("blur", releaseSpace);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) releaseSpace();
  });
}
function cameraSettings() {
  return camera
    ? {
        height: Math.round(altitude),
        ...(drone
          ? { flyX: flight.x.toFixed(2), flyY: flight.y.toFixed(2) }
          : {}),
        photo: +photo,
        ...(city ? { buildings: +$("buildings").checked } : {}),
      }
    : {};
}
function cameraMSL() {
  return scene.eye - 4 + groundOffset + altitude;
}
// Expand between slider gestures, never underneath the pointer.
function showAltitude(rescale = true) {
  followPhoto?.();
  if (rescale) {
    $("height").max =
      1000 * 2 ** Math.max(0, Math.floor(Math.log2(altitude / 1000)) + 1);
  }
  $("height").value = altitude;
  $("heightReadout").textContent = heightText(altitude);
  $("height").setAttribute("aria-valuetext", heightText(altitude));
  if ($("eye")) $("eye").textContent = heightText(cameraMSL());
}
function showLinzCredit() {
  const badge = $("linzCredit");
  if (!badge) return;
  const photographs = photo && movieCredit.startsWith("© LINZ");
  badge.hidden = !photographs && !lakeCredit && !trees?.on;
  const source=badge.querySelector("#treeCredit");
  if(source)source.hidden=!trees?.on;
  badge.querySelector("span").hidden = !photographs;
  badge.querySelector("small").hidden = !lakeCredit;
}
if (camera) {
  $("trial").hidden = false;
  $("photo").checked = photo;
  if (!grindelwald) {
    $("villageView").textContent = "Elevated view";
    $("summitView").textContent = "Ground view";
  }
  $("photo").onchange = () => {
    photo = $("photo").checked;
    if ($("aerialCredit")) $("aerialCredit").hidden = !photo || !movieCredit;
    showLinzCredit();
    if (photo) loadPhoto?.();
    else controller?.abort();
    update();
  };
  $("height").oninput = () => {
    altitude = +$("height").value;
    showAltitude(false);
    update(true);
  };
  $("height").onchange = () => showAltitude();
  $("villageView").onclick = () => {
    if (busy) return;
    if (grindelwald) az = 278;
    pitch = -4;
    fov = 68;
    altitude = 260;
    showAltitude();
    update();
  };
  $("summitView").onclick = () => {
    if (busy) return;
    if (grindelwald) az = 208;
    pitch = grindelwald ? 22 : scene.pitch;
    fov = grindelwald ? 49 : scene.fov;
    altitude = 4;
    showAltitude();
    update();
  };
  showAltitude();
}

const intervalMinutes = scene.minutes || 60,
  stepMs = intervalMinutes * 60000;
const steps = scene.steps ?? Array.from({ length: 33 }, (_, i) => i + 1);
const timeline = document.createElement("select");
const header = document.querySelector("header .muted");
let runLabel = header.textContent;
const hourStatus = document.createElement("div");
hourStatus.setAttribute("role", "status");
hourStatus.style.cssText =
  "position:absolute;bottom:12px;right:12px;padding:6px 10px;border-radius:7px;background:#081922ed;color:#cef1ff;max-width:65%;pointer-events:none";
hourStatus.hidden = true;
const models = scene.models;
let activeModel = models?.find(m => m.model === scene.model);
for (const model of models || []) {
  model.frames = new Map();
  model.pending = new Map();
}
let frames = activeModel?.frames ?? new Map();
let loadingHour = false,
  makeWeatherGroup;
function updateDate() {
  header.textContent =
    runLabel +
    " · " +
    new Date(scene.times[0]).toLocaleDateString("en-GB", {
      dateStyle: "medium",
      timeZone: scene.zone,
    });
}
function controls() {
  timeline.disabled = !ready || loadingHour || busy;
  $("prev").disabled = timeline.disabled || !steps.includes(live.step - 1);
  $("next").disabled = timeline.disabled || !steps.includes(live.step + 1);
}

function viewLink(step, minute = 0) {
  const url = new URL(location.href);
  if (activeModel) {
    if (activeModel.model === "icon-eu") url.searchParams.set("icon", "eu");
    else url.searchParams.delete("icon");
  }
  if (showHaze) url.searchParams.delete("haze");
  else url.searchParams.set("haze", "0");
  if (minute) url.searchParams.set("minute", minute);
  else url.searchParams.delete("minute");
  for (const [key, value] of Object.entries({
    step,
    ...cameraSettings(),
    bearing: az.toFixed(4),
    pitch: pitch.toFixed(3),
    fov: fov.toFixed(2),
  }))
    url.searchParams.set(key, value);
  return url.href;
}
if (live) {
  $("hours").style.display = "none";
  timeline.setAttribute("aria-label", "Forecast hour");
  timeline.style.cssText = "flex:1;min-width:0;max-width:320px";
  for (const k of steps) {
    const date = new Date(Date.parse(scene.run) + stepMs * k);
    timeline.add(new Option(localOption(date), k));
  }
  timeline.value = live.step;
  timeline.onchange = () => hour(+timeline.value - live.step);
  $("hours").after(timeline);

  const returnKey=history.state?.mapKey;
  if(returnKey){
    $("back").title="Back to view setup";
    $("back").setAttribute("aria-label","Back to view setup");
    addEventListener("pagehide",()=>{
      try {
        const id="drone:"+returnKey;
        if(Math.hypot(flight.x,flight.y)<5){sessionStorage.removeItem(id);return}
        const {lat,lon}=cameraCoordinates(scene,flight);
        sessionStorage.setItem(id,JSON.stringify({lat,lon,bearing:(az+360)%360,pose:{height:Math.round(altitude),pitch,fov}}));
      }catch{}
    });
  }
  $("back").onclick = (event) => {
    if(returnKey&&!event.metaKey&&!event.ctrlKey&&history.length>1){event.preventDefault();history.back()}
    try {
      sessionStorage.setItem("viewpoint" + viewpointKey, JSON.stringify(live));
      sessionStorage.setItem("lastViewpointKey", viewpointKey);
    } catch {} // Storage can be disabled. The map link still works.
  };
  cv.parentElement.append(hourStatus);
  updateDate();
  controls();
}
const buttons = sun.map((_, i) => {
  const b = document.createElement("button");
  b.textContent = formatTime(scene.times[i]);
  if (weather[i][0] > 0) b.className = "wet";
  b.onclick = () => hour(i);
  $("hours").append(b);
  return b;
});
const clamp = (v, l, u) => Math.min(u, Math.max(l, v));
$("fall").onclick = event => {
  if (busy) return event.preventDefault();
  if (!busy) {
    air = !air;
    update();
  }
};
$("pause").onclick = event => {
  if (busy) return event.preventDefault();
  paused = !paused;
  update();
};
function snowText(n) {
  if (!Number.isFinite(n)) return "—";
  return n > 0 && n < 0.001 ? "&lt;0.001" : Math.max(0, n).toFixed(3);
}
function sync() {
  syncPlace();
  const [rate, temp, , , depth] = weather[h];
  const amount = (rate * intervalMinutes) / 60;
  const inches = globalThis.Units?.unit("mm") === "in";
  const snowDepth = Number.isFinite(depth) && Math.hypot(flight.x,flight.y)<1
    ? (inches ? depth/2.54 : depth).toFixed(1) : "0";
  globalThis.viewerUI?.setGround?.(heightText(cameraMSL()-altitude),
    +snowDepth>0 ? snowDepth+(inches?" in":" cm") : "");
  if (hosted) {
    $("fall").disabled = !show;
    cameraLabel();
  } else {
    $("fall").disabled = !show;
    $("pause").disabled = !show || !air || amount < 0.001;
    $("label").textContent = !show
      ? "Terrain only"
      : !air
        ? "Falling snow hidden"
        : amount >= 0.001
          ? "Illustrative flakes · past interval"
          : amount > 0
            ? "Trace of village snowfall"
            : "No local snowfall this interval";
    if (live)
      $("label").textContent = $("label").textContent.replace(
        "village",
        "local",
      );
  }
  animate();
  az = ((az % 360) + 360) % 360;
  pitch = clamp(pitch, camera ? -89 : -24, 77);
  pilot?.sync(pitch);
  fov = clamp(fov, 16, 95);
  playbackUI();
  if (!hosted && fraction() && show && air)
    $("label").textContent = "Interpolated weather";
  buttons.forEach((b, i) => b.setAttribute("aria-current", i === h));
  if (live) controls();
  else {
    $("prev").disabled = !h;
    $("next").disabled = h === sun.length - 1;
  }
  $("angle").textContent = headingText() + (latched ? "" : "  ·  " + tiltText());
  $("az").value = az;
  $("bearing").textContent = headingDegrees() + "°";
  $("zoom").value = fov;
  $("fov").textContent = Math.round(fov) + "°";
  globalThis.viewerUI?.sky(show, showHaze);
  if (!hosted) {
    $("fall").textContent = air ? "Hide falling snow" : "Show falling snow";
    $("pause").textContent = paused ? "Animate flakes" : "Pause flakes";
    $("amount").textContent =
      (amount > 0 ? (amount < 0.001 ? "<0.001" : amount.toFixed(3)) : "0") +
      " mm";
    $("period").textContent =
      formatTime(Date.parse(scene.times[h]) - stepMs) +
      "–" +
      formatTime(scene.times[h]) +
      " " +
      zoneAt(scene.times[h]);
    $("temp").textContent = tempText(temp) + " " + unit("°C");
    if (globalThis.Units?.unit("mm") === "in")
      $("amount").textContent = Units.convert(amount, "mm").toFixed(3) + " in";
    $("depth").textContent =
      globalThis.Units?.unit("mm") === "in"
        ? (depth / 2.54).toFixed(1) + " in"
        : depth.toFixed(1) + " cm";
    const offset = (Math.round(az * 10) % 3600) * 5;
    const ids = swath.cells.slice(offset, offset + 5);
    const row = (key, items) =>
      "<tr><th>" +
      key +
      "</th>" +
      items.map((v) => "<td>" + v + "</td>").join("") +
      "</tr>";
    $("summary").textContent =
      (hosted ? "Snowfall from start along " : "Snowfall along ") +
      headingDegrees() +
      "° · " +
      buttons[h].textContent +
      " " +
      zoneAt(scene.times[h]);
    $("transect").innerHTML =
      row("Distance", [
        hosted ? "Start" : live ? "Camera" : "Village",
        "2 km",
        "4 km",
        "6 km",
        "8.45 km",
      ]) +
      row(
        "Model height",
        ids.map((i) => heightText(swath.z[i])),
      ) +
      row(
        "Past interval",
        ids.map((i) => snowText(swath.amount[h + 1][i] - swath.amount[h][i])),
      ) +
      row(
        "Since " + formatTime(scene.run),
        ids.map((i) =>
          Number.isFinite(swath.amount[h + 1][i])
            ? swath.amount[h + 1][i].toFixed(2)
            : "—",
        ),
      );
    $("angle").textContent = headingText() + (latched ? "" : "  ·  " + tiltText());
    $("az").value = az;
    $("bearing").textContent = headingDegrees() + "°";
    $("zoom").value = fov;
    $("fov").textContent = Math.round(fov) + "°";
    globalThis.viewerUI?.sky(show, showHaze);
    $("clouds").textContent = show ? "Hide clouds" : "Show clouds";
    $("snow").textContent =
      "Nearest model cells · Snow cover and depth · " +
      scene.place +
      " (" +
      heightText(scene.modelHeights[0]) +
      ") " +
      snow[h][0] +
      " / " +
      (live ? "8.45 km along initial bearing" : scene.target) +
      " (" +
      heightText(scene.modelHeights[1]) +
      ") " +
      snow[h][1];
    return;
  }
  $("clouds").checked = show;
  $("fall").checked = air;
  $("pause").checked = !paused;
  $("rain").disabled = !show;
  $("rainbows").disabled = !show || !$("rain").checked;

}
const raf = () => new Promise((r) => requestAnimationFrame(r));
let times = [];
// Automatic quality. Landscape frames are 1440 or 720 px wide as before.
// Portrait frames get the pixel count of a 4:3 frame instead of growing
// taller, and no frame exceeds the display itself. Slow devices scale this
// down, and recover when frames become fast again.
let pausedDetail=false;
const quality = {
  full: { width: 1440, scale: 1, target: 50, slow: 0, fast: 0 },
  preview: { width: 720, scale: 1, target: 25, slow: 0, fast: 0 },
};
// Only smooth Adaptive playback uses this independent width budget.
const cruise={width:720,samples:[],last:0,fast:0,changed:0,target:20};
function cruiseWidth(){
 const aspect=cv.clientWidth/Math.max(1,cv.clientHeight);
 return Math.max(160,8*Math.floor(Math.min(cruise.width,cruise.width*Math.sqrt(.75*aspect),cv.clientWidth*devicePixelRatio)/8));
}
function steer(ms,now){
 const c=cruise,gap=now-c.last;c.last=now;
 if(gap>1000){c.samples=[];c.fast=0;return}
 if(now-c.changed<350)return;
 c.samples.push([ms,gap]);
 if(c.samples.length<7)return;
 const median=i=>c.samples.map(v=>v[i]).sort((a,b)=>a-b)[3];
 const cost=median(0),cadence=median(1),budget=1000/c.target;
 c.samples=[];
 // Leave room for scheduling. Ignore isolated stalls and buffering.
 const slow=cost>budget*.98 || (cadence>budget*1.12 && cost>budget*.65);
 c.fast=cost<budget*.68 && cadence<budget*1.02?c.fast+1:0;
 let next=c.width;
 if(slow)next=Math.max(320,Math.round(c.width*Math.max(.76,Math.min(.91,Math.sqrt(.82*budget/cost)))/16)*16);
 else if(c.fast>=3 && now-c.changed>1450){
   const factor=Math.min(1.25,Math.sqrt(.81*budget/Math.max(1,cost)));
   next=Math.min(1080,Math.round(c.width*factor/8)*8);
 }
 if(next!==c.width){c.width=next;c.changed=now;c.fast=0}
}
function autoWidth(preview) {
  const level = quality[preview ? "preview" : "full"],
    aspect = cv.clientWidth / Math.max(1, cv.clientHeight),
    widest = level.width * Math.sqrt(level.scale),
    budget = Math.sqrt(((widest * widest * 3) / 4) * aspect);
  const width = Math.min(widest, budget, cv.clientWidth * devicePixelRatio);
  return Math.max(160, Math.floor(width / 8) * 8);
}
function adapt(preview, ms) {
  const level = quality[preview ? "preview" : "full"];
  // Require consistent evidence before resizing the canvas.
  level.slow = ms > level.target * 1.3 ? level.slow + 1 : 0;
  level.fast = ms < level.target * 0.55 ? level.fast + 1 : 0;
  if (level.slow >= (preview ? 4 : 2) && level.scale > 0.3) {
    level.scale = Math.max(0.3, level.scale * 0.75);
    level.slow = 0;
  } else if (level.fast >= (preview ? 20 : 4) && level.scale < 1) {
    level.scale = Math.min(1, level.scale * 1.25);
    level.fast = 0;
  }
}
function update(moving = false) {
  if (busy) return;
  sync();
  drag = moving;
  clearTimeout(timer);
  if (moving) timer = setTimeout(() => update(false), 170);
  else aimPhoto?.();
  dirty = true;
  if (!running && ready) draw().catch(fail);
}
function invalidate(){
 if(busy)return;
 sync();
 dirty=true;
 if(!running && ready)draw().catch(fail);
}
async function draw(inFrame=false) {
  running = true;
  while (dirty && !busy && !failed) {
    if(!inFrame) await raf();
    inFrame=false;
    if (busy) break;
    dirty = false;
    const sustained = hosted && playing && $("smooth").checked &&
      $("quality").value === "auto" && !captureFrame && movieDelta == null;
    const motion = sustained || drag || (playing && (!!fraction() || (trees?.on && $("smooth").checked))),
      q = $("quality").value,
      preview = q === "auto" && motion;
    // Particle animation uses its own overlay. A stationary scene can
    // retain a single full-quality ray trace even while flakes move.
    const sharpen=pausedDetail && !playing && !motion && q==="auto" && !captureFrame && movieDelta==null && seeking===null;
    const width = sharpen ? 1920 : sustained ? cruiseWidth() : q === "auto" ? autoWidth(preview) : Number(q),
      height = Math.round((width * cv.clientHeight) / cv.clientWidth);
    const ms = await render(width, height, preview);
    if (sustained) {
      const target = Number($("playbackTarget")?.value) || 20;
      if (target !== cruise.target) {
        cruise.target = target;
        cruise.fast = cruise.last = cruise.changed = 0;
        cruise.samples = [];
      }
      if (playing && !drag) steer(ms, performance.now());
    } else if (q === "auto" && !sharpen) adapt(preview, ms);
    animate();
    const now = performance.now();
    times = times.filter((t) => now - t < 650);
    times.push(now);
    $("rate").textContent =
      width +
      " × " +
      height +
      " · " +
      (motion && times.length > 2
        ? Math.round(((times.length - 1) * 1000) / (now - times[0])) + " fps"
        : ms.toFixed(1) + " ms");
  }
  running = false;
}
function hourMessage(text) {
  hourStatus.hidden = !text;
  hourStatus.textContent = text;
}
async function localForecast(request) {
  const runs = await (await fetch("/runs")).json();
  if (
    !runs.some((r) => r.run === request.run && r.steps.includes(request.step))
  )
    throw Error("Hour unavailable for this run. Choose another run or time.");
  let job = await (
    await fetch("/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    })
  ).json();
  const key = job.key;
  while (job.state === "loading") {
    if (loadingHour || playing) hourMessage(job.message + "…");
    await new Promise((r) => setTimeout(r, 850));
    job = await (await fetch("/status/" + key)).json();
  }
  if (job.state !== "ready") throw Error(job.error || job.message);
  const path = "/v/" + key + "/";
  const [data, volume] = await Promise.all([
    fetch(path + "frame.json"),
    fetch(path + "h0.gz"),
  ]);
  if (!data.ok || !volume.ok) throw Error("Cannot load weather for this hour.");
  return {
    ...(await data.json()),
    path,
    raw: new Uint8Array(await inflate(await volume.blob())),
  };
}
function remember(step, data, group, path, cache = frames) {
  // Keep a bounded rolling window for WRF. Terrain lives in
  // the shared bindings. Never retain the decompressed source volume here.
  const frame = {
    thermal: data.thermal,
    sun: data.sun[0],
    weather: data.weather[0],
    snow: data.snow[0],
    swath: { ...data.swath },
    group,
    path,
  };
  if (!models && !hosted) chart.add([[steps.indexOf(step), pointValues(frame.weather)]]);
  cacheFrame(cache, step, frame);
  return frame;
}
function cacheFrame(cache, step, frame) {
  cache.set(step, frame);
  // Keep each comparison grid independent, including late prefetch replies.
  if (models) {
    for (const key of cache.keys()) {
      if (cache.size <= 6) break;
      if (key !== step && (key < live.step - 1 || key > live.step + 2))
        cache.delete(key);
    }
    return;
  }
  const lead = wrfBuffer ? aheadSteps() : iconBuffer ? 10 : 1;
  // Keep the same capacity. During a seek, protect the intervals on
  // screen and at the destination instead of ten speculative hours.
  const scrub = !wrfBuffer && cache === frames && rollingSeek() && !playing && !busy;
  const target = scrub && seeking !== null ? first + Math.floor(seeking / intervalMinutes) : null;
  const ahead = scrub ? 2 : Math.max(lead, 2);
  while (
    cache.size > (hosted && !scene.km && (scene.global || fullLoad?.checked) ? steps.length : Math.max(11, lead + 4))
  ) {
    const stale = [...cache.keys()].find(
      (k) => k !== step && (k < live.step - 1 || k > live.step + ahead) &&
        (target === null || k < target - 1 || k > target + 2),
    );
    if (stale === undefined) break;
    cache.delete(stale);
  }
}
// Only one playback task may commit an hour. Stale downloads still populate
// the cache when the user pauses or picks a different time during buffering.
let pendingFrames = new Map();
const chartTimes = live
  ? steps.map((step) => Date.parse(scene.run) + step * stepMs)
  : scene.times;
function chooseChart(i, preview = false) {
  if (!ready || busy || loadingHour) return;
  const interrupted = playing || elapsed || seeking !== null;
  if (interrupted) stopPlay(true);
  if (preview && live && !frames.has(steps[i])) {
    if (interrupted) update();
    return;
  }
  if (live && steps[i] === live.step) {
    if (interrupted) update();
    return;
  }
  hour(live ? steps[i] - live.step : i);
}
const chart = meteogram(
  chartTimes,
  scene.zone,
  (i) => chooseChart(i),
  (i) => chooseChart(i, true),
  zoneAt,
);
function pointValues([amount, temp, x, y, , rain]) {
  const a = Math.sin(home * deg),
    b = Math.cos(home * deg);
  return [temp, x * a - y * b, x * b + y * a, rain, amount];
}
let cell,
  series,
  surfaceReady,
  surfaceRequest = 0;
function followSurface() {
  if(scene.global)return;
  const next = surfaceCell(scene.locations, flight, scene.km || scene.spacingKm || 1);
  if (next === cell && (!cell || surfaceReady)) return;
  cell = next;
  const id = ++surfaceRequest;
  series = null;
  chart.replace(null);
  const strip = $("readings");
  strip.dataset.cell = cell ? cell.tile + "/" + cell.index : "";
  if (!cell) {
    surfaceReady = null;
    return;
  }
  surfaceReady = scene
    .surfaceAt(cell)
    .then((result) => {
      if (id !== surfaceRequest) return;
      series = result;
      chart.replace(result.rows);
      if (ready && !busy) invalidate();
    })
    .catch((error) => {
      if (id !== surfaceRequest) return;
      console.warn(error);
      surfaceReady = null;
      globalThis.viewerUI.feedback("Surface data unavailable");
    });
}
if (!live) chart.add(weather.map((row, i) => [i, pointValues(row)]));
else if (hosted) followSurface();
else {
  fetch("series.json")
    .then((r) => r.json())
    .then((rows) => chart.add(rows.map(([k, p]) => [steps.indexOf(k), p])))
    .catch(() => {});
}
$("metMarker").style.width = 100 / chartTimes.length + "%";
$("met").ontoggle = () => {
  if ($("met").open) showTime();
};
let playing = false,
  generation = 0,
  elapsed = 0,
  following = null;
const first = live ? steps[0] : 0,
  lastHour = live ? steps.at(-1) : sun.length - 1;
const current = () => (live ? live.step : h);
const fraction = () => (following && $("smooth").checked ? elapsed : 0);
const canPlay = first !== lastHour;
const bar = $("progress"),
  origin = new Date(chartTimes[0]).getTime();
const endMinute = (lastHour - first) * intervalMinutes;
let seeking = null,
  seekTimer;
$("seek").hidden = !canPlay;
bar.max = endMinute;
$("seekStart").textContent = formatTime(origin);
$("seekEnd").textContent = formatTime(origin + endMinute * 60000);
function positionBar(value) {
  const t = origin + value * 60000;
  if (scene.webcam) scene.webcam.time = t;
  const label = formatTime(t);
  bar.value = value;
  bar.setAttribute("aria-valuetext", label + " " + zoneAt(t));
  $("seekTime").textContent = label;
  if (seeking !== null && hosted)
    $("clock").textContent = label + " " + zoneAt(t);
}
const localWarning =
  live && !hosted
    ? " · Each uncached hour can download about 760 MB on this Mac."
    : "";
function mixed(values, next) {
  const f = fraction();
  return f ? values.map((v, i) => v + (next[i] - v) * f) : values;
}
function playbackSpeed() {
  const control = $("speed");
  const value = Number(control.value);
  if (Number.isFinite(value) && value > 0) return value;
  control.value = "3";
  return 3;
}
function showTime() {
  const f = fraction();
  const minutes = Math.floor(f * intervalMinutes + 1e-8);
  const t = Date.parse(scene.times[h]) + minutes * 60000;
  $("clock").textContent =
    (minutes ? formatTime(t) : buttons[h].textContent) + " " + zoneAt(t);
  $("playNote").textContent = scene.global ? "Sun and shadows · "+(lastHour-first)+" hours" :
    (f
      ? "Interpolated view · Readings at " + buttons[h].textContent
      : playbackSpeed() +
        " s per hour · " +
        ($("smooth").checked ? "Smooth transitions" : "Forecast steps")) +
    localWarning;
  globalThis.viewerUI?.time(t, heightText(altitude), heightText(cameraMSL()));
  chart.mark((live ? steps.indexOf(current()) : h) + f, true);
  bar.disabled = !ready || busy || loadingHour || failed;
  bar.step = $("smooth").checked ? 1 : intervalMinutes;
  positionBar(seeking ?? (current() - first) * intervalMinutes + minutes);
}
let wrfBuffer = hosted && scene.km && globalThis.wrfBuffer;
const iconBuffer = hosted && !scene.km && !scene.global && canPlay;
let settle, plan = "",
  revision = 0,
  fullLoad,
  showIconBuffer;
// Delay speculative work only for the rolling ICON forecasts over New Zealand and Australia.
function rollingSeek() {
  return iconBuffer && !models && !scene.study && !fullLoad?.checked &&
    (scene.model === "icon-nz" || scene.model === "icon-au");
}
let seekPrefetchTimer;
function deferSeekPrefetch(step) {
  clearTimeout(seekPrefetchTimer);
  seekPrefetchTimer = undefined;
  if (step === lastHour || step === first) return; // Have the beginning ready for replay.
  seekPrefetchTimer = setTimeout(() => {
    seekPrefetchTimer = undefined;
    scheduleForecast();
  }, 360);
}
function touchInterval(cache, step, minute) {
  // Promote the selected hour and its existing interpolation neighbours
  // without holding any second references to weather arrays.
  const keys = minute ? [...transitionSteps(step + 1), step + 1, step] : [step];
  for (const k of keys) {
    if (!cache.has(k)) continue;
    const frame = cache.get(k);
    cache.delete(k);
    cache.set(k, frame);
  }
}
const aheadSteps = () =>
  Math.ceil(60 / intervalMinutes) *
  Math.min(10, Math.max(6, Math.ceil(18 / playbackSpeed())));
if (iconBuffer || wrfBuffer)
  document.addEventListener("visibilitychange", scheduleForecast);
if (wrfBuffer || (iconBuffer && !models && !scene.study)) {
  const label = document.createElement("label");
  fullLoad = document.createElement("input");
  fullLoad.type = "checkbox";
  fullLoad.id = wrfBuffer ? "preloadWRF" : "preloadICON";
  // Keep the existing checkbox as the explicit override. Remember per model.
  fullLoad.defaultChecked = ["icon-nz","icon-au"].includes(scene.model)
    && !navigator.connection?.saveData
    && (navigator.deviceMemory ?? (navigator.maxTouchPoints > 0 ? 4 : 8)) > 4;
  globalThis.viewerUI.rememberSetting("preloadForecast."+scene.model+"."+(scene.km||0), fullLoad);
  label.append(fullLoad, " Preload entire forecast (uses more data)");
  $("speed").closest(".group").append(label);
  fullLoad.onchange = scheduleForecast;
  const strip = document.createElement("span");
  strip.id = "buffered";
  strip.setAttribute("aria-hidden", "true");
  const track = document.createElement("div");
  track.id = "wrfTrack";
  bar.before(track);
  track.append(bar, strip);
  $("seekHelp").append(" The thin blue line shows downloaded weather.");
  const showBuffer = () => {
    const width = wrfBuffer ? wrfBuffer.interval : 1;
    const loaded = wrfBuffer ? wrfBuffer.loaded : frames.keys();
    strip.replaceChildren(
      ...[...loaded].map((k) => {
        const part = document.createElement("i");
        part.style.left = (100 * (k * width - first)) / steps.length + "%";
        part.style.width = (100 * width) / steps.length + "%";
        return part;
      }),
    );
  };
  if (wrfBuffer) wrfBuffer.changed = showBuffer;
  else showIconBuffer = showBuffer;
  showBuffer();
}
async function downloadRange(start, end, active, progress) {
  const chunk = (k) => Math.floor(k / wrfBuffer.interval);
  let next = chunk(start),
    done = 0;
  const total = chunk(end) - next + 1;
  async function lane() {
    while (next <= chunk(end) && active()) {
      const k = next++;
      if (!wrfBuffer.loaded.has(k)) {
        try {
          await wrfBuffer.fetch(k);
        } catch (error) {
          if (!active()) return;
          // Retry once. A gap in background data must not block later times.
          try {
            await wrfBuffer.fetch(k);
          } catch (retryError) {
            if (progress) throw retryError;
          }
        }
      }
      if (active()) progress?.(++done, total);
    }
  }
  progress?.(0, total);
  await Promise.all([lane(), lane()]);
}
// Smooth playback from t to t+1 already consumes t-1 and t+2.
// Prepare through t+3 before Play so the next boundary needs no new data.
// Paired models each retain six frames, including the previous hour.
function prepareIcon(start, end, active) {
  const queue = new Set([start, start + 1, ...transitionSteps(start + 1)]);
  for (let k = start + 2; k <= end; k++) queue.add(k);
  if (fullLoad?.checked) for (const k of steps) queue.add(k);
  const jobs = queue.values();
  async function lane() {
    while (active()) {
      const { value: k, done } = jobs.next();
      if (done) return;
      if (frames.has(k)) continue;
      try {
        await getFrame(k);
      } catch {
        // A failed speculative hour is retried on demand.
      }
    }
  }
  return Promise.all([lane(), lane()]);
}
function scheduleForecast() {
  if (!wrfBuffer && !iconBuffer) return;
  const start = current() === lastHour ? first : current();
  // Reserve space for recent visits in the 14-hour window even at
  // fast playback speeds. Six hours ahead still covers three complete
  // smooth intervals plus the interpolation neighbours.
  const lead = iconBuffer && (!playing || models) ? 3 : rollingSeek() ? 6 : aheadSteps();
  const end = iconBuffer && fullLoad?.checked ? lastHour : Math.min(start + lead, lastHour);
  const pause =
    (!!settle && !playing) ||
    (seekPrefetchTimer !== undefined && !playing && rollingSeek()) ||
    !ready ||
    busy ||
    failed ||
    document.hidden ||
    seeking !== null ||
    loadingHour;
  const key = pause
    ? "paused"
    : [start, end, playing, fullLoad?.checked, $("smooth").checked, scene.model].join("/");
  if (key === plan) return;
  plan = key;
  const token = ++revision;
  if (pause) return;
  const active = () => token === revision;
  if (iconBuffer) return prepareIcon(start, end, active);
  // Two batches at a time, independently of GPU preparation. On a seek
  // abandon the old queue but reuse any downloads already in flight.
  (async () => {
    await downloadRange(
      start,
      fullLoad.checked ? lastHour : end,
      active,
    );
    if (fullLoad.checked && start > first)
      await downloadRange(first, start - 1, active);
  })().catch(() => {}); // Foreground requests retry failed tiles.
  (async () => {
    for (let k = start; k <= end && active(); k++) {
      if (!frames.has(k)) await getFrame(k);
    }
  })().catch(() => {});
}

function playbackUI() {
  scheduleForecast();
  $("play").hidden = $("playback").hidden = !canPlay;
  $("play").disabled =
    !ready || busy || loadingHour || failed || seeking !== null;
  $("record").hidden = !hosted || !canPlay;
  $("record").disabled = $("play").disabled;
  $("play").textContent = playing
    ? "Ⅱ Pause"
    : elapsed
      ? "▶ Resume"
      : current() === lastHour
        ? "↻ Replay"
        : "▶ Play";
  $("play").dataset.state = playing
    ? "pause"
    : !elapsed && current() === lastHour
      ? "replay"
      : "play";
  $("play").title = $("play").textContent;
  showTime();
}
function stopPlay(reset = false) {
  if(playing && hosted && !busy)pausedDetail=true;
  if (playing || seeking !== null) hourMessage("");
  seeking = null;
  clearTimeout(seekTimer);
  playing = false;
  generation++;
  if (reset) {
    elapsed = 0;
    following = null;
  }
  playbackUI();
}
// Keep the current frame, clock and flight running while another worker
// builds the next volume. Only commit complete, still relevant results.
let preparing, retryWeather = 0;
async function followWeather(destination) {
  if (!scene.nextForecast || busy || loadingHour || seeking !== null) return false;
  if (!destination && (preparing || performance.now() < retryWeather)) return false;
  const center = destination ? weatherTarget(destination,launchCenter) ?? launchCenter
                             : weatherTarget(flight,weatherCenter);
  if (!center || !weatherDistance(center,weatherCenter)) return true;
  preparing?.dispose();
  const load = preparing = scene.nextForecast(center);
  const area = {load,frames:new Map(),pending:new Map(),wind:point=>scene.forecastWind(point,center)};
  try {
    for (;;) {
      const step = current();
      const frame = await loadFrame(step,area);
      const next = (elapsed || playing) && step < lastHour
        ? await transition(step+1,k=>loadFrame(k,area)) : null;
      if (preparing !== load || busy || loadingHour || seeking !== null) return false;
      if (step !== current() || (elapsed && !next && step < lastHour)) continue;
      if (!destination && weatherDistance(flight,center) >= weatherDistance(flight,weatherCenter))
        return false;
      if (!surfaceCell(area.locations,destination ?? flight,cellKm)) return false;
      const resume = playing;
      generation++;
      playing = false;
      const refresh = wrfBuffer?.changed;
      if (wrfBuffer) wrfBuffer.changed = null;
      globalThis.loadForecast.dispose();
      wrfBuffer = load.activate();
      if (wrfBuffer) wrfBuffer.changed = refresh;
      refresh?.();
      preparing = null;
      weatherCenter = scene.center = center;
      frames = area.frames;
      showIconBuffer?.();
      pendingFrames = area.pending;
      scene.locations = area.locations;
      scene.windProfile = area.windProfile;
      scene.modelHeights = area.modelHeights;
      // Switching space must not reset the clock or URL minute.
      applyWeather(frame);
      following = next;
      plan = "";
      if (!destination || !ready) followSurface();
      if (ready) {
        if (resume) play();
        else update(true);
      }
      return true;
    }
  } catch (error) {
    if (preparing === load) {
      console.warn("Forecast area unavailable",error);
      retryWeather = performance.now()+3000;
    }
    return false;
  } finally {
    if (preparing === load) {
      preparing = null;
      load.dispose();
    }
  }
}
function getFrame(step) { return loadFrame(step, activeModel); }
function loadFrame(step, model) {
  const cache = model?.frames ?? frames;
  const pending = model?.pending ?? pendingFrames;
  if (!live) return Promise.resolve({ sun: sun[step], weather: weather[step] });
  if (cache.has(step)) return Promise.resolve(cache.get(step));
  if (!pending.has(step)) {
    const task = (async () => {
      const data = hosted
        ? await (model?.load ?? globalThis.loadForecast)(step, !!model && !model.locations)
        : await localForecast({ ...live, step });
      if (![254, 375].includes(data.raw.byteLength / 4096))
        throw Error("Incomplete weather volume.");
      if (model && !model.locations) {
        model.windProfile = await model.wind(data.point);
        model.locations = data.locations;
        model.modelHeights = data.modelHeights;
      }
      const frame = remember(step, data, makeWeatherGroup(data.raw.buffer,data.ice,data), data.path, cache);
      showIconBuffer?.();
      return frame;
    })().finally(() => pending.delete(step));
    pending.set(step, task);
  }
  return pending.get(step);
}
function showModel() {
  const { label, model } = activeModel;
  const eu = model === "icon-eu";
  runLabel = runLabel.replace(/ICON-(CH1|EU)/, label);
  $("model").textContent = label + " · " + scene.run.slice(0,13).replace("T"," ") + " UTC run";
  $("driftOption").hidden = !scene.windProfile;
  document.querySelector("#met summary b").textContent = label + " meteogram";
  document.querySelector("#met small").textContent =
    "Local time · Nearest " + label + " cell" +
    (eu ? " · Surface precipitation only" : "");
  for (const m of models)
    m.button.setAttribute("aria-pressed", String(m === activeModel));
}

async function changeModel(target) {
  if (!ready || busy || loadingHour || failed || seeking !== null || activeModel === target) return;
  const resume = playing, step = current(), part = elapsed;
  loadingHour = true;
  stopPlay();
  controls();
  hourMessage("Loading " + target.label + "…");
  try {
    // Keep displaying and flying in the old scene until both target hours exist.
    const frame = await loadFrame(step,target);
    const next = part && step < lastHour ? await transition(step + 1, k => loadFrame(k, target)) : null;
    const { locations, spacingKm, surfaceAt, windProfile, modelHeights, model } = target;
    if (!surfaceCell(locations,flight,spacingKm))
      throw Error("Outside " + target.label + " coverage at this position.");
    activeModel = target;
    frames = target.frames;
    Object.assign(scene,{locations,spacingKm,surfaceAt,windProfile,modelHeights,model});
    showModel();
    selectFrame(step,frame);
    following = next;
    elapsed = part;
    followSurface();
    history.replaceState(history.state,"",viewLink(step, Math.floor(fraction()*intervalMinutes+1e-8)));
    hourMessage("");
    scene.countVisit?.(scene);
  } catch (error) {
    hourMessage(error.message);
  } finally {
    loadingHour = false;
    update();
    if (resume && !document.hidden && !failed) play();
  }
}

function installComparison() {
  const chooser = document.createElement("div");
  chooser.id = "modelPair";
  chooser.setAttribute("role", "group");
  chooser.setAttribute("aria-label","Forecast model");
  for (const m of models) {
    const button = m.button = document.createElement("button");
    button.type = "button";
    button.textContent = m.label + " · " + m.spacingKm + " km";
    button.onclick = () => { button.blur(); changeModel(m); };
    chooser.append(button);
  }
  $("top").append(chooser);
  showModel();
}
// Attach the outer cloud samples to the interval, never to cached frames.
// A missing neighbour flattens just that endpoint's slope.
function transitionSteps(right) {
  if (!live || !$("smooth").checked) return [];
  const original=scene.study?.meta.manifest?.steps;
  return [right - 2, right + 1].filter(k => original ? original.includes(k) : k >= first && k <= lastHour);
}
async function transition(right, load = getFrame) {
  const outer = transitionSteps(right);
  if (!outer.length) return load(right);
  const [frame, ...extra] = await Promise.all([
    load(right),
    ...outer.map(k => load(k).catch(() => null)),
  ]);
  return {
    ...frame,
    get before(){return extra[outer.indexOf(right - 2)]?.group.vol},
    get after(){return extra[outer.indexOf(right + 1)]?.group.vol},
  };
}
function applyWeather(frame) {
  sun[0] = frame.sun;
  weather[0] = frame.weather;
  snow[0] = frame.snow;
  Object.assign(swath, frame.swath);
}
function selectFrame(step, frame) {
  elapsed = 0;
  following = null;
  if (!live) {
    h = step;
    return;
  }
  const url = hosted
    ? viewLink(step)
    : frame.path +
      "?" +
      new URLSearchParams({ bearing: az, pitch, fov, ...cameraSettings() });
  if (!captureFrame) history.replaceState(history.state, "", url);
  live.step = step;
  // A parallel neighbour or late prefetch can evict the selected frame
  // while the previous step is still on screen. Pin it before drawing.
  if (!frames.has(step)) {
    const { before, after, ...base } = frame;
    cacheFrame(frames, step, base);
  }
  timeline.value = step;
  scene.times[0] = new Date(Date.parse(scene.run) + stepMs * step)
    .toISOString()
    .replace(".000Z", "Z");
  applyWeather(frame);
  buttons[0].textContent = formatTime(scene.times[0]);
  if (captureFrame) return;
  updateDate();
  try {
    sessionStorage.setItem(
      "viewpoint" + viewpointKey,
      JSON.stringify(live),
    );
  } catch {}
}
async function stepView(n) {
  const step = live.step + n;
  if (!ready || loadingHour || busy || !steps.includes(step)) return;
  loadingHour = true;
  timeline.value = step;
  controls();
  playbackUI();
  try {
    if (!frames.has(step))
      hourMessage("Loading " + timeline.selectedOptions[0].textContent + "…");
    selectFrame(step, await getFrame(step));
    hourMessage("");
  } catch (e) {
    hourMessage(e.message);
  } finally {
    loadingHour = false;
    timeline.value = live.step;
    update();
  }
}
// Show cached pairs immediately. Avoid fetching every crossed hour while
// dragging, especially in the local viewer where a new hour can start a job.
function seekTime(value, commit = false) {
  if (!ready || busy || loadingHour || failed) return;
  const step = first + Math.floor(value / intervalMinutes),
    minute = value % intervalMinutes;
  const need = minute ? [step, step + 1] : [step];
  const cached = !live || [...need, ...(minute ? transitionSteps(step + 1) : [])].every(k => frames.has(k));
  const id = ++generation;
  playing = false;
  clearTimeout(seekTimer);
  seeking = value;
  playbackUI();
  hourMessage(cached ? "" : "Loading " + $("seekTime").textContent + "…");
  if(hosted && !models && !scene.study && !scene.global)
    globalThis.loadForecast?.prioritize?.([...need, ...transitionSteps(step+1),current(),current()+1]);
  async function applyTime() {
    try {
      const [frame, next] = await Promise.all(need.map((k,i) => i ? transition(k) : getFrame(k)));
      if (id !== generation) return;
      if (step !== current()) selectFrame(step, frame);
      following = next ?? null;
      if (rollingSeek()) {
        if (commit) touchInterval(frames, step, minute);
        deferSeekPrefetch(step);
      }
      elapsed = minute / intervalMinutes;
      seeking = null;
      hourMessage("");
      if (commit && hosted)
        history.replaceState(history.state, "", viewLink(step, minute));
      update(!commit);
    } catch (e) {
      if (id !== generation) return;
      stopPlay();
      hourMessage(e.message);
      update();
    }
  }
  if (commit && hosted) pausedDetail=true;
  if (commit || cached) applyTime();
  else if (hosted) seekTimer = setTimeout(applyTime, 130);
}
bar.oninput = () => seekTime(bar.valueAsNumber);
bar.onchange = () => seekTime(bar.valueAsNumber, true);
bar.onpointerdown = () => {
  if (playing) {
    stopPlay();
    update();
  }
};
bar.onpointerup = bar.onpointercancel = () => {
  // Releasing over the original minute sometimes fires no change event.
  if (seeking !== null) seekTime(bar.valueAsNumber, true);
};
// Keep WRF recording supplied with the next forecast hour.
async function bufferAhead(step, id, limit = lastHour) {
  const count = Math.ceil(60 / intervalMinutes);
  for (let i = 1; i <= count && id === generation && step + i <= limit; i++) {
    await getFrame(step + i);
  }
}
async function play() {
  pausedDetail=false;
  cruise.last = cruise.fast = 0;
  cruise.samples = [];
  const id = ++generation;
  const clock = playbackClock(intervalMinutes, elapsed);
  let started = false;
  playing = true;
  playbackUI();
  hourMessage("");
  try {
    while (id === generation && !failed) {
      const restart = current() === lastHour;
      const step = restart ? first : current() + 1;
      if (live && !steps.includes(step))
        throw Error("The next forecast hour is unavailable.");
      const buffering = live && (!frames.has(step) || (!restart && transitionSteps(step).some(k => !frames.has(k))));
      if (buffering)
        hourMessage(
          "Loading " + formatTime(Date.parse(scene.run) + step * stepMs) + "…",
        );
      const frame = await (restart ? getFrame(step) : transition(step));
      if (id !== generation) return;
      hourMessage("");
      if (!restart) {
        following = frame;
        // Exclude real stalls. Synchronous UI updates and frame rounding
        // are part of playback time and must not add a delay each step.
        if (!started || buffering) clock.start(performance.now());
        started = true;
        let minute = -1;
        while (id === generation && !failed) {
          const now = await raf();
          if (id !== generation) return;
          elapsed = clock.advance(now, playbackSpeed());
          if (elapsed >= 1) break;
          if (Math.floor(elapsed * intervalMinutes) !== minute) {
            minute = Math.floor(elapsed * intervalMinutes);
            showTime();
            if (hosted) cameraLabel();
            else {
              $("pause").disabled =
                !show ||
                !air ||
                mixed(weather[h], following.weather)[0] < 0.001;
              if (fraction() && show && air)
                $("label").textContent = "Interpolated weather";
            }
          }
          if (fraction()) {
            dirty = true;
            if (!running) draw(true).catch(fail);
          }
        }
      }
      if (id !== generation || failed) return;
      selectFrame(step, frame);
      if (step === lastHour) stopPlay(true);
      update();
    }
  } catch (e) {
    if (id !== generation) return;
    stopPlay(true);
    hourMessage(e.message);
    update();
  }
}
$("play").onclick = () => {
  if (playing) {
    stopPlay();
    update();
  } else if (ready && !loadingHour && !busy) play();
};
$("speed").onchange = playbackUI;
$("smooth").onchange = () => {
  if (seeking !== null || (!playing && !$("smooth").checked)) stopPlay(true);
  update();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && playing) {
    stopPlay();
    update();
  }
});
function hour(n) {
  if (busy || loadingHour) return;
  if (playing || elapsed || seeking !== null) {
    stopPlay(true);
    update();
  }
  if (live) return n ? stepView(n) : update();
  if (!busy) {
    h = clamp(n, 0, sun.length - 1);
    update();
  }
}
$("prev").onclick = () => hour(h - 1);
$("next").onclick = () => hour(h + 1);
$("reset").onclick = async () => {
  if (!busy) {
    if (scene.nextForecast) {
      pilot?.brake();
      preparing?.dispose();
      preparing = null;
      if (weatherDistance(weatherCenter,launchCenter) && !await followWeather(launchCenter)) {
        globalThis.viewerUI.feedback("Unable to restore the starting forecast");
        return;
      }
    }
    az = home;
    pitch = scene.pitch;
    fov = scene.fov;
    if (camera) {
      altitude = homeHeight;
      pilot?.brake();
      flightMode();
      resetRegion?.();
      const start = studyHome ?? launchCenter;
      moveEye(start.x, start.y);
    }
    update();
  }
};
if (hosted) {
  $("hazeSwitch").onclick = () => {
    if (busy || !ready) return;
    showHaze = !showHaze;
    update();
    $("hazeSwitch").blur();
    globalThis.viewerUI.feedback(showHaze ? "Haze on" : "Haze off");
    history.replaceState(history.state, "", viewLink(current(), Math.floor(fraction() * intervalMinutes + 1e-8)));
  };
  $("skySwitch").onclick = () => {
    if (busy || !ready) return;
    $("clouds").click();
    $("skySwitch").blur();
    globalThis.viewerUI.feedback(
      show ? "Forecast weather" : "Clear sky · Weather readings retained",
    );
  };
}
$("clouds").onclick = event => {
  if (busy) return event.preventDefault();
  if (!busy) {
    show = !show;
    update();
  }
};
$("quality").onchange = () => update();

$("driftOption").hidden = !scene.windProfile;
$("drift").onchange = $("spectral").onchange = () => update();
$("halos").checked = params.get("halos")!=="0";
$("haloOption").hidden = !!scene.global;
$("halos").onchange = () => update();
$("rainbows").checked = new URLSearchParams(location.search).get("rainbows")!=="0";
$("rainbows").onchange = $("rain").onchange = () => update();
$("az").oninput = (e) => {
  if (!busy) {
    az = +e.target.value;
    update(true);
  }
};
$("zoom").oninput = (e) => {
  if (!busy) {
    fov = +e.target.value;
    update(true);
  }
};
addEventListener("keydown", (e) => {
  if (e.key === "Escape") document.body.classList.remove("clearView");
  if (
    document.querySelector("dialog[open]") ||
    busy ||
    ["SELECT", "INPUT"].includes(e.target.tagName)
  )
    return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    hour(h + (e.key === "ArrowLeft" ? -1 : 1));
  }
  if (!latched && e.key.toLowerCase() === "r") $("reset").click();
});
const ptr = new Map();
let gesture;
function setPilot(on) {
  latched = on;
  spaceHeld = false;
  ptr.clear();
  lastTap = null;
  document.body.classList.remove("clearView");
  globalThis.viewerUI.graphForFlight(on);
  pilot.set(on, pitch);
  flightMode();
  drone.title = on ? "Exit drone mode and keep view" : "Drone mode";
  // Leaving flight is a hard stop, with no change to the camera or clock.
  update();
}
if (drone) {
  pilot = globalThis.viewerUI.pilotControls({
    blocked: () => busy || failed || !ready,
    home: () => $("reset").click(),
    exit: () => setPilot(false),
    feedback: (msg) => globalThis.viewerUI.feedback(msg),
    formatSpeed: (speed) => Math.round(Units.convert(speed, "m/s")) + " " + unit("m/s"),
    tilt: (value) => {
      pitch = value;
      update(true);
    },
    move: ({ turn, forward, right, up }, follow) => {
      const [dx, dy] = flightDelta(
        (home - az - turn / 2) * deg,
        right,
        forward,
      );
      az += turn;
      // Resolve the path at roughly metre intervals, including on slow frames.
      // Maintain MSL unless the ground rises to within two metres of the eye.
      if (dx || dy) {
        const steps = Math.ceil(Math.hypot(dx, dy)),
          x = flight.x,
          y = flight.y;
        altitude = Math.max(2, altitude);
        if (!follow) {
          for (let i = 1; i < steps; i++) {
            const pos = flightPosition(
              scene.patch,
              x + (dx * i) / steps,
              y + (dy * i) / steps,
              region,
            );
            const terrain = surfaceOffset(
              pos,
              scene.base,
              regionalBits,
              groundBits,
              detail,
              region,
            );
            altitude = Math.max(altitude, terrain - groundOffset + 2);
          }
        }
        moveEye(x + dx, y + dy, !follow);
      }
      if (up) {
        altitude = Math.max(2, altitude + up);
        showAltitude();
      }
      update(true);
      if ((dx || dy) && weatherStop) return weatherStop;
      if (!(dx || dy) || !flight.edge) return false;
      if (Math.max(Math.abs(flight.x),Math.abs(flight.y)) >= region.limit)
        return scene.global || scene.nextForecast ? "Edge of mapped area" : "Edge of forecast area";
      return "loading";
    },
  });
  // Never keep moving behind settings, the chart or the movie dialog.
  for (const id of ["gear", "book", "graph", "help"]) {
    $(id).addEventListener(
      "click",
      () => {
        if (latched) pilot.brake();
      },
      true,
    );
  }
}
function pair() {
  const [[x, y], [u, v]] = [...ptr.values()];
  return { x: (x + u) / 2, y: (y + v) / 2, d: Math.hypot(x - u, y - v) };
}
function draggedHeight(start, dy) {
  const direction = $("invertAltitude")?.checked ? -1 : 1;
  return Math.max(
    0,
    Math.round(start + (direction * dy * 500) / cv.clientHeight),
  );
}
function lift(start, dy) {
  altitude = draggedHeight(start, dy);
  showAltitude();
  globalThis.viewerUI?.feedback(heightText(altitude) + " above ground");
  update(true);
}
cv.onpointerdown = (e) => {
  if (busy || ptr.size >= 2) return;
  cv.setPointerCapture(e.pointerId);
  ptr.set(e.pointerId, [e.clientX, e.clientY]);
  gesture =
    ptr.size === 2
      ? {
          ...pair(),
          travel: travelScale(),
          altitude,
          fov,
          value: bar.valueAsNumber,
        }
      : {
          mode: flying()
            ? "fly"
            : !latched && camera && e.shiftKey
              ? "height"
              : "pan",
          travel: travelScale(),
          altitude,
          x: e.clientX,
          y: e.clientY,
        };
};
cv.onpointermove = (e) => {
  if (busy || !ptr.has(e.pointerId)) return;
  const [x, y] = ptr.get(e.pointerId),
    g = gesture;
  if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 5) g.moved = true;
  ptr.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptr.size === 1) {
    if (g.mode === "height") return lift(g.altitude, e.clientY - g.y);
    if (g.mode === "fly") {
      if (!g.moved) return;
      altitude = draggedHeight(g.altitude, e.clientY - g.y);
      const lastX = g.lastX ?? g.x;
      g.lastX = e.clientX;
      return flyBy(((lastX - e.clientX) * g.travel) / cv.clientWidth, 0);
    }
    if (g.mode !== "pan") return;
    az -= ((e.clientX - x) * fov) / cv.clientWidth;
    pitch += ((e.clientY - y) * fov) / cv.clientWidth;
  } else {
    const now = pair(),
      dx = now.x - g.x,
      dy = now.y - g.y,
      dist = Math.abs(now.d - g.d);
    if (!g.mode) {
      if (Math.max(Math.abs(dx), Math.abs(dy), dist / 2) < 7) return;
      g.mode =
        latched || !hosted || dist > 1.5 * Math.max(Math.abs(dx), Math.abs(dy))
          ? flying()
            ? "travel"
            : "zoom"
          : Math.abs(dx) > Math.abs(dy)
            ? "time"
            : "height";
    }
    if (g.mode === "height") return lift(g.altitude, dy);
    if (g.mode === "time") {
      const unit = $("smooth").checked ? 1 : intervalMinutes;
      const value = clamp(
        Math.round((g.value + (dx * endMinute) / cv.clientWidth) / unit) * unit,
        0,
        endMinute,
      );
      if (value !== g.target) {
        g.target = value;
        seekTime(value);
      }
      return;
    }
    if (g.mode === "travel") {
      const distance = Math.max(1, now.d);
      const change = Math.log(distance / Math.max(1, g.lastDistance ?? g.d));
      g.lastDistance = distance;
      return flyBy(0, change * g.travel);
    }
    fov = (g.fov * g.d) / Math.max(1, now.d);
  }
  update(true);
};
cv.onlostpointercapture =
  cv.onpointercancel =
  cv.onpointerup =
    (e) => {
      if (!ptr.delete(e.pointerId)) return;
      if (gesture.mode === "time" && gesture.target != null)
        seekTime(gesture.target, true);
      if (
        hosted &&
        (gesture.mode === "pan" || gesture.mode === "fly") &&
        !gesture.moved &&
        e.type === "pointerup" &&
        ready
      ) {
        if (latched) {
          const now = performance.now();
          if (
            lastTap &&
            now - lastTap.time < 360 &&
            Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30
          ) {
            pitch = 0;
            lastTap = null;
          } else lastTap = { time: now, x: e.clientX, y: e.clientY };
        } else document.body.classList.toggle("clearView");
      }
      gesture = { mode: "wait" };
      update();
    };
globalThis.viewerUI?.init(
  scene,
  () => ({
    params: new URLSearchParams(
      [...new URL(viewLink(current())).searchParams].filter(([key]) =>
        [
          "name",
          "lat",
          "lon",
          "nz",
          "global",
          "icon",
          "model","pair",
          "preview",
          "cycle",
          "axis",
          "bearing",
          "pitch",
          "height",
          "flyX",
          "flyY",
          "fov",
          "photo",
          "haze",
          "buildings",
        ].includes(key),
      ),
    ).toString(),
    offset:
      current() * intervalMinutes +
      Math.floor(fraction() * intervalMinutes + 1e-8),
  }),
  (dx, dy) => {
    if (!latched && !busy && !ptr.size && !captureFrame) {
      az += dx;
      pitch += dy;
      update(true);
    }
  },
);
cv.onwheel = (e) => {
  e.preventDefault();
  if (!busy) {
    if (flying()) {
      const delta =
        e.deltaY *
        (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cv.clientHeight : 1);
      return flyBy(
        0,
        -clamp(delta, -120, 120) * travelScale() * (e.ctrlKey ? 0.009 : 0.0018),
      );
    }
    fov *= Math.exp(clamp(e.deltaY, -90, 90) * 0.0018);
    update(true);
  }
};
addEventListener("unitschange", () => { showAltitude(false); update(); });
addEventListener("resize", () => update(true));
async function raw(name) {
  if (hosted && globalThis.localData[name]) return globalThis.localData[name];
  if (hosted && name === "noise") {
    // A truncated or empty HTTP 200 must never reach GPUQueue.writeTexture.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(
          attempt ? "./noise.gz?retry=" + Date.now() : "./noise.gz",
          {
            signal: AbortSignal.timeout(12000),
          },
        );
        if (response.ok) {
          const buffer = await inflate(await response.blob());
          if (buffer.byteLength === 64 ** 3) return buffer;
        }
      } catch {
        /* Retry with a fresh URL, including after gzip failures. */
      }
    }
    throw Error("The cloud texture did not load. Reload the view to retry.");
  }
  let bytes;
  if (typeof bundle === "undefined") {
    const prefix = hosted
      ? "./"
      : !live
        ? "examples/zermatt/"
        : name === "noise"
          ? "/"
          : name === "h0"
            ? ""
            : "/terrain/" + scene.mapId + "/";
    const response = await fetch(prefix + name + ".gz");
    if (!response.ok) throw Error("Cannot load " + name);
    bytes = await response.blob();
  } else
    bytes = new Blob([
      Uint8Array.from(atob(bundle[name]), (c) => c.charCodeAt(0)),
    ]);
  return inflate(bytes);
}
async function inflate(bytes) {
  const header = new Uint8Array(await bytes.slice(0, 2).arrayBuffer());
  if (header[0] !== 31 || header[1] !== 139) return bytes.arrayBuffer();
  return new Response(
    bytes.stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}
async function start() {
  try {
    ({ az, pitch, fov, h } = readView(location.href));
  } catch (err) {
    $("msg").textContent = err.message + " ";
    const link = document.createElement("a");
    link.href = location.pathname;
    link.textContent = "Open default view";
    $("msg").append(link);
    return;
  }
  $("share").hidden = !!scene.study || location.protocol === "file:";
  $("share").onclick = async () => {
    const link = new URL(
      hosted
        ? viewLink(live.step, Math.floor(fraction() * intervalMinutes + 1e-8))
        : shareURL(location.href, { az, pitch, fov, h }),
    );
    for (const [key, value] of Object.entries(cameraSettings()))
      link.searchParams.set(key, value);
    const url = link.href;
    try {
      await navigator.clipboard.writeText(url);
      $("stats").textContent = "View link copied.";
      if (hosted) {
        $("panel").close();
        globalThis.viewerUI.feedback("View link copied");
      }
    } catch {
      window.prompt("Copy this link", url);
    }
  };

  sync();
  if (!navigator.gpu)
    throw Error(
      "WebGPU is unavailable here. Open the saved HTML file in a current Chrome browser with hardware acceleration enabled.",
    );
  const a = globalThis.viewerAdapter ?? (await navigator.gpu.requestAdapter());
  delete globalThis.viewerAdapter;
  if (!a)
    throw Error(
      "No WebGPU adapter found. Try Chrome with hardware acceleration enabled.",
    );
  const dev = await a.requestDevice(),
    q = dev.queue,
    ctx = cv.getContext("webgpu"),
    fmt = navigator.gpu.getPreferredCanvasFormat();
  deviceName =
    [
      a.info?.vendor,
      a.info?.architecture,
      a.info?.description,
      a.info?.isFallbackAdapter ? "software fallback" : "",
    ]
      .filter((v,i,all)=>v && all.indexOf(v)===i)
      .join(" · ") || "GPU";
  $("device").textContent = "WebGPU · " + deviceName;
  dev.onuncapturederror = (e) => fail(e.error.message);
  dev.lost.then((i) =>
    fail("GPU connection lost. Reload the page. " + i.message),
  );
  ctx.configure({ device: dev, format: fmt, alphaMode: "opaque" });
  let treeModule,woodSource;
  if (drone && typeof bundle === "undefined" && scene.lat >= -47.5 && scene.lat <= -34 &&
      scene.lon >= 165 && scene.lon <= 179) {
    try {
      woodSource=(async()=>await (await fetch(globalThis.enhancedClouds ? "woods-storm.wgsl?v=2b0892cee3cb" : "woods-ray.wgsl?v=2b0892cee3cb")).text())().catch(()=>null);
      treeModule = await import("./nz-trees.js?v=2b0892cee3cb");
      trees = await treeModule.openTrees(dev,scene,()=>{showLinzCredit();invalidate()});
    } catch (e) { console.warn("Canopy unavailable",e); }
  }
  let code = trees
    ? (await woodSource || await (await fetch(globalThis.enhancedClouds ? "woods-storm.wgsl?v=2b0892cee3cb" : "woods-ray.wgsl?v=2b0892cee3cb")).text())
    : typeof bundle === "undefined"
      ? await (await fetch(globalThis.enhancedClouds ? "storm.wgsl?v=2b0892cee3cb" : "ray.wgsl?v=2b0892cee3cb")).text()
      : bundle.shader;
  const skyEngine=hosted ? await import("./night-sky.mjs?v=2b0892cee3cb") : null;
  const lightEngine=hosted ? await import("./night-lights.mjs?v=2b0892cee3cb") : null;
  if(skyEngine)code=lightEngine.withLights(skyEngine.withStars(code));
  if(hosted){
    const label=document.createElement('label');
    label.innerHTML='<input type="checkbox" id="nightSky" checked> Show stars, planets and Milky Way';
    const option=label.firstElementChild;
    $("spectral").closest('label').after(label);
    globalThis.viewerUI.rememberSetting("nightSky",option);
    skyEngine.nightControls(scene,option,()=>update());
  }
  // All three passes use the same sun projection. Coordinates are in km
  // along/across the launch bearing, with z above mean sea level.
  const parisView = hosted && scene.lat >= 48.838 && scene.lat <= 48.88 &&
    scene.lon >= 2.263 && scene.lon <= 2.326;
  const cityOrigin = parisView ? [(scene.lon - 2.2945) * 73.24, (scene.lat - 48.85826) * 111.16] : [0,0];
  const shadowCode = `
@group(0) @binding(18) var cityDepth:texture_depth_2d;
@group(0) @binding(19) var cityCompare:sampler_comparison;
fn sunClip(p:vec3f,detail:bool)->vec4f {
 let light=s.sun.xyz;
 let right=normalize(select(vec3f(-light.y,light.x,0.),vec3f(1.,0.,0.),length(light.xy)<.00001));
 let up=cross(light,right);
 // Snap the moving projection to whole texels so that flight does not
 // make fixed shadows shimmer. Narrow the vertical span for low sun.
 let h=max(0.,light.z);
 let span=select(vec2f(5.6,1.45+4.15*h),vec2f(.4,.068+.34*h),detail);
 let size=select(2048.,1536.,detail);
 let center=select(.34,${((scene.base+12)/1000).toFixed(7)},detail);
 // Anchor the near grid to launch, not a remote city datum. Otherwise
 // the moving sun rotates the entire street past the texel centres.
 let en=s.options.zw-select(vec2f(0.),vec2f(${cityOrigin.map(v=>v.toFixed(7)).join(",")}),detail);
 let origin=vec3f(dot(en,s.geo.xy),dot(en,vec2f(-s.geo.y,s.geo.x)),select(.34,0.,detail));
 let grid=vec2f(dot(origin,right),dot(origin,up))*size/span;
 let q=p-vec3f(0.,0.,center);
 let uv=vec2f(dot(q,right),dot(q,up))/span+(grid-round(grid))/size;
 return vec4f(2.*uv,.5-dot(q,light)/16.,1.);
}
// Collapse a five-texel [1,3,4,3,1] filter into three bilinear pairs per
// axis. The wider footprint follows subpixel motion of the rotating grid
// with the same nine comparisons as the original three-texel tent.
fn cityShadow(uv:vec2f,depth:f32,texelKm:f32,slope:f32)->f32 {
 let size=vec2f(2048.,3584.);
 let pixel=uv*size-.5;
 let f=fract(pixel);
 let centre=floor(pixel)+.5;
 let w0=4.-3.*f;
 let w2=1.+3.*f;
 let a=(centre-2.+(3.-2.*f)/w0)/size;
 let b=(centre+(3.+f)/7.)/size;
 let c=(centre+2.+f/w2)/size;
 let reference=depth-1.85*texelKm*slope/16.;
 let x=vec3f(a.x,b.x,c.x);
 let y=vec3f(a.y,b.y,c.y);
 let wx=vec3f(w0.x,7.,w2.x);
 let wy=vec3f(w0.y,7.,w2.y);
 var sum=0.;
 for(var j=0;j<3;j++){
  for(var i=0;i<3;i++){
   sum+=wx[i]*wy[j]*textureSampleCompareLevel(cityDepth,cityCompare,vec2f(x[i],y[j]),reference);
  }
 }
 return sum/144.;
}
fn citySun(p:vec3f,n:vec3f)->f32 {
 if(s.sun.z<=0. || textureDimensions(cityDepth).x==1u){return 1.;}
 // Offset the receiver along its normal, especially at grazing angles.
 let facing=clamp(dot(n,s.sun.xyz),0.,1.);
 let bias=.00055+.0017*(1.-facing);
 // Tangent of the angle between the receiver normal and the sun.
 let slope=min(6.,sqrt(1.-facing*facing)/max(facing,.1));
 let h=max(0.,s.sun.z);
 // Two viewports in one depth atlas. Blend before reaching either edge.
 let local=sunClip(p+n*bias*.095,true);
 let margin=max(abs(local.x),abs(local.y));
 var nearVis=1.;
 if(margin<.99){
   let uv=(vec2f(768.,2816.)+local.xy*vec2f(768.,-768.))/vec2f(2048.,3584.);
   nearVis=cityShadow(uv,local.z-.000002,max(.4,.068+.34*h)/1536.,slope);
   if(margin<=.74){return nearVis;}
 }
 let clip=sunClip(p+n*bias,false);
 let edge=max(abs(clip.x),abs(clip.y));
 var farVis=1.;
 if(edge<1. && clip.z>0. && clip.z<1.){
   let uv=(clip.xy*vec2f(.5,-.5)+.5)*vec2f(1.,2048./3584.);
   let visible=cityShadow(uv,clip.z-.00002,max(5.6,1.45+4.15*h)/2048.,slope);
   farVis=mix(visible,1.,smoothstep(.95,1.,edge));
 }
 return mix(nearVis,farVis,smoothstep(.74,.99,margin));
}
`;
  const module = dev.createShaderModule({ code: code + shadowCode });
  const errs = (await module.getCompilationInfo()).messages.filter(
    (m) => m.type === "error",
  );
  if (errs.length)
    throw Error(errs.map((m) => m.lineNum + " " + m.message).join("\n"));
  const terrainConstants = scene.patch
    ? {
        spacing: scene.patch.dx,
        originX: scene.patch.x,
        originY: scene.patch.y,
        baseHeight: scene.base / 1000,
        eyeHeight: scene.eye / 1000,
      }
    : {};
  const sampled = (viewDimension) => ({ texture: { viewDimension } });
  // The weather passes omit the building colour texture (13) to stay
  // within the 16 sampled texture limit when the NZ canopy is present.
  const makeLayout=air=>dev.createBindGroupLayout({
    entries: [
      [0, { buffer: {} }], [1, { sampler: {} }], [2, { sampler: {} }],
      [3, sampled("2d")], [4, sampled("2d")],
      [5, sampled("3d")], [6, sampled("3d")], [7, sampled("3d")],
      [8, sampled("2d-array")],
      [9, sampled("3d")], [10, sampled("3d")], [11, sampled("3d")], [12, sampled("3d")],
      [13, sampled("2d")], [14, sampled("2d")], [15, sampled("2d")],
      [18, { texture: { sampleType: "depth" } }],
      [19, { sampler: { type: "comparison" } }],
      [21, { buffer: { type: "read-only-storage" } }],
      ...(trees?[[22,sampled("2d")],[23,{buffer:{}}]]:[]),
    ].filter(([n])=>!air||n!==13).map(([binding, entry]) => ({ binding, visibility: GPUShaderStage.FRAGMENT, ...entry })),
  });
  const sceneLayout=makeLayout(false), airLayout=makeLayout(true);
  const splitLayout = dev.createBindGroupLayout({
    entries: [0, 1].map((binding) => ({
      binding, visibility: GPUShaderStage.FRAGMENT,
      texture: { sampleType: "uint" },
    })),
  });
  const pipeline = (entryPoint, formats, groups) => dev.createRenderPipelineAsync({
    layout: dev.createPipelineLayout({ bindGroupLayouts: groups }),
    vertex: { module, entryPoint: "vs" },
    fragment: {
      module,
      entryPoint,
      constants: {...terrainConstants},
      targets: formats.map((format) => ({ format })),
    },
  });
  const fullPipe = await pipeline("fs",[fmt],[sceneLayout]);
  let terrainRev=0;
  const groundCache=hosted && !scene.global && !scene.erebus && code.includes("fn backdropPass(")
    ? stationaryTerrain(dev,code+shadowCode,sceneLayout,terrainConstants,fmt) : null;
  // Keep the full pipeline available while the optional motion passes compile.
  let previewPipes;
  if (hosted && !scene.global && !scene.erebus && code.includes("fn backdropPass(")) {
    Promise.all([
      pipeline("backdropPass", ["rgba32uint"], [sceneLayout]),
      pipeline("airPass", ["rgba32uint"], [airLayout, splitLayout]),
      pipeline("compositePass", [fmt], [airLayout, splitLayout]),
    ]).then(pipes => { previewPipes = pipes; })
      .catch(error => console.warn("Using full cloud detail", error));
  }
  let airBound;
  let split;
  function splitTargets(w, h) {
    if (split?.w === w && split?.h === h) return split;
    split?.textures.forEach((t) => t.destroy());
    const make = (width, height, format) => dev.createTexture({
      size: [width, height],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    const textures = [
      make(w, h, "rgba32uint"), make(hw, hh, "rgba32uint"), make(1, 1, "rgba32uint"),
    ];
    const [backdrop, air, noAir] = textures.map((t) => t.createView());
    const group = (views) => dev.createBindGroup({
      layout: splitLayout,
      entries: views.map((resource, binding) => ({ binding, resource })),
    });
    return (split = {
      w, h, textures, backdrop, air,
      // The air pass renders into the half-resolution target, so bind a placeholder.
      airGroup: group([backdrop, noAir]),
      compositeGroup: group([backdrop, air]),
    });
  }
  let regionalTexture;
  const owner=new WeakMap(), resident=new Map();
  function texture(data, w, h, d = 1, fmt = "r16float") {
    const size = [w, h, d],
      t = dev.createTexture({
        size,
        format: fmt,
        dimension: d === 1 ? "2d" : "3d",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
    q.writeTexture(
      { texture: t },
      data,
      {
        bytesPerRow: w * data.BYTES_PER_ELEMENT * (fmt === "rg16float" ? 2 : 1),
        rowsPerImage: h,
      },
      size,
    );
    if (data === regionalBits) {
      regionalTexture = t;
      t.label = "Regional terrain";
    }
    const view=t.createView(); owner.set(view,t);return view;
  }
  const relative = Uint16Array.from({ length: 65536 }, (_, i) => {
    const v = (i << 16) >> 16;
    return half(Math.abs(v) / 1000) | (v < 0 ? 32768 : 0);
  });
  const heights = Uint16Array.from({ length: 9001 }, (_, i) => half(i / 1000));
  // Positive half-floats are ordered by their bit patterns. A high-water
  // mark also covers terrain still in use while streamed regions swap.
  let terrainCeiling = scene.patch && Number.isFinite(scene.base) ? 0.13 : 9;
  function includeTerrain(bits, offset = 0) {
    if (terrainCeiling >= 9) return;
    let top = 0;
    for (let i = 0; i < bits.length; ++i) {
      const v = bits[i];
      if (v < 32768 && v > top) top = v;
    }
    const exp = top >> 10;
    const z = exp ? (1 + (top & 1023) / 1024) * 2 ** (exp - 15) : top / 16777216;
    // 111 m maximum canopy plus interpolation and rounding headroom.
    terrainCeiling = Math.min(9, Math.max(terrainCeiling, offset + z + .13));
  }
  async function land(name, w, height) {
    const source = await raw(name);
    if (name === "peak" && source instanceof Float32Array) {
      groundBits = encodeDetail(source, scene.base);
      includeTerrain(groundBits, scene.base / 1000);
      if (drone) moveEye(flight.x, flight.y);
      return texture(groundBits, w, height);
    }
    const delta = new Int16Array(source),
      bits = new Uint16Array(delta.buffer);
    for (let i = 0; i < bits.length;) {
      let z = 0;
      for (let x = 0; x < w; x++, i++) {
        z += delta[i];
        bits[i] = name === "peak" ? relative[z & 65535] : heights[z];
      }
    }
    if (name === "peak" && !scene.patch) {
      for (let y = -240; y <= 240; y++)
        for (let x = -240; x <= 240; x++)
          if (x * x + y * y < 57600) {
            const i = (y + 2048) * w + x + 2048;
            // The extra three precision bits in the village are a factor of eight.
            const mag = bits[i] & 32767;
            if (mag) bits[i] = (bits[i] & 32768) | (mag - 3072);
          }
    }
    includeTerrain(bits, name === "peak" ? scene.base / 1000 : 0);
    if (drone && name === "alps") regionalBits = bits;
    if (drone && name === "peak") {
      groundBits = bits;
      moveEye(flight.x, flight.y);
    }
    return texture(bits, w, height);
  }
  const distant =
    hosted && globalThis.localData?.far
      ? await land("far", 1280, globalThis.localData.far.byteLength / 2560)
      : texture(new Uint16Array(1), 1, 1);
  const alps = await land("alps", 2048, 2048),
    peak = await land(
      "peak",
      scene.patch?.width ?? 6144,
      scene.patch?.height ?? 4096,
    ),
    noise = texture(new Uint8Array(await raw("noise")), 64, 64, 64, "r8unorm");
  const launchBits = regionalBits;
  if (drone && globalThis.localData?.far) {
    const { regionalLoader, nextRegion } = await import("./terrain.js?v=2b0892cee3cb");
    const load = regionalLoader(scene);
    // The DEM and live forecast volumes roll independently on the launch projection.
    region.limit = scene.global || scene.nextForecast || scene.center
      ? (globalThis.localData.far.byteLength > 1280*1280*2 ? 144000 : 54000)
      : forecastRadius * 1000;
    function install(center, samples, fallback = launchBits) {
      regionalBits = samples ? Uint16Array.from(samples, z => heights[z]) : fallback;
      if (samples) includeTerrain(regionalBits);
      terrainRev++;
      q.writeTexture({ texture: regionalTexture }, regionalBits, { bytesPerRow:4096 }, [2048,2048]);
      Object.assign(region, center);
    }
    resetRegion = () => {
      if (region.x || region.y) install({x:0,y:0});
    };
    const restored = {x:+params.get("flyX"), y:+params.get("flyY")};
    if (Math.max(Math.abs(restored.x), Math.abs(restored.y)) > 16000 &&
        Math.max(Math.abs(restored.x), Math.abs(restored.y)) <= region.limit) {
      const target = nextRegion(restored,region);
      try {
        install(target, await load(target));
        moveEye(restored.x,restored.y);
      } catch {
        moveEye(0,0);
        globalThis.viewerUI.feedback("Terrain unavailable at saved position · Returned to start");
      }
    }
    if (scene.study?.meta.center) {
      if (!surfaceCell(scene.locations,flight,cellKm))
        throw Error("Saved terrain unavailable for this forecast area.");
      studyHome = flight;
      const {x,y} = region, savedBits = regionalBits;
      resetRegion = () => install({x,y}, null, savedBits);
    }
    let loading = false, retryAt = 0;
    followRegion = async () => {
      if (loading || performance.now() < retryAt) return;
      const target = nextRegion(flight,region);
      if (!target) return;
      loading = true;
      try {
        const samples = target.x || target.y ? await load(target) : null;
        const distance = c => Math.max(Math.abs(flight.x-c.x), Math.abs(flight.y-c.y));
        if (distance(target) < distance(region) && distance(target) <= 16000) {
          install(target,samples);
          moveEye(flight.x,flight.y,latched && !pilot.follow());
          invalidate();
        }
      } catch (error) {
        console.warn(error);
        retryAt = performance.now()+3000;
        globalThis.viewerUI.feedback("Regional terrain unavailable · Retrying");
      } finally {
        loading = false;
      }
    };
    followRegion();
  }
  const moving = dev.createTexture({
    label: "Flight terrain",
    size: drone ? [1024, 1024] : [1, 1],
    format: "r16float",
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
  });
  const movingView = moving.createView();
  if (drone) {
    followTerrain = scene.streamTerrain(
      ({ patch, bits }) => {
        const encoded = encodeDetail(bits, scene.base);
        includeTerrain(encoded, scene.base / 1000);
        terrainRev++;
        q.writeTexture(
          { texture: moving },
          encoded,
          { bytesPerRow: 2048 },
          [1024, 1024],
        );
        detail = { patch, bits: encoded };
        moveEye(flight.x, flight.y, latched && !pilot.follow());
        update();
      },
      () =>
        globalThis.viewerUI.feedback(
          "Using regional terrain · Retrying detail",
        ),
    );
    followTerrain(flight);
  }
  let imagery;
  // The global summer mosaic ends here in a hard seam across the ice.
  if (camera && scene.model !== "amps") {
    try {
      const module = await import("./aerial.js?v=2b0892cee3cb");
      if (hosted && (scene.km || scene.model === "icon-nz" || (scene.global && scene.lat>=-48 && scene.lat<=-34 && scene.lon>=166 && scene.lon<=179))) {
        scene.imagery = "Basemaps";
        const credit = document.createElement("div");
        credit.id = "linzCredit";
        credit.hidden = true;
        credit.style.cssText =
          "position:absolute;bottom:4px;right:6px;background:#091923df;color:white;padding:3px 7px;font-size:12px;border-radius:5px;z-index:2";
        credit.innerHTML =
          '<a target="_blank" rel="noopener" href="https://www.linz.govt.nz/linz-copyright">© LINZ CC BY 4.0</a><small hidden> · Topo50 lakes (adapted)</small><span> © <a target="_blank" rel="noopener" href="https://www.linz.govt.nz/products-services/data/licensing-and-using-data/attributing-linz-basemaps-data">Imagery Basemap contributors</a></span>';
        if (trees) {
          const source=document.createElement("a");
          source.id="treeCredit";
          source.href="./about.html#tree-data";
          source.target="_blank";
          source.rel="noopener";
          source.textContent=" · Canopy · LINZ / ESA WorldCover";
          credit.append(source);
        }
        const satellite = document.createElement("a");
        [satellite.textContent, satellite.href] = module.credits.EOX;
        satellite.target = "_blank";
        satellite.rel = "noopener";
        satellite.id = "satelliteCredit";
        satellite.hidden = true;
        satellite.prepend(" · ");
        credit.querySelector("span").append(satellite);
        cv.parentElement.append(credit);
        showLinzCredit();
      } else if (hosted && module.inDunedin(scene)) scene.imagery = "LINZ";
      else if (hosted || module.inSwitzerland(scene)) {
        scene.imagery = "Europe";
        const badge = document.createElement("div");
        badge.id = "aerialCredit";
        badge.hidden = true;
        badge.style.cssText =
          "position:absolute;bottom:4px;right:6px;background:#091923df;color:white;padding:3px 7px;font-size:12px;border-radius:5px;z-index:2;max-width:65%;text-align:right";
        cv.parentElement.append(badge);
      }
      if (scene.imagery) imagery = module;
    } catch {
      $("photoNote").textContent = "Imagery service unavailable";
    }
  }
  if (!imagery) photo = false;
  $("photo").parentElement.hidden = !imagery;
  const size =
    scene.imagery === "Basemaps"
      ? 1024
      : grindelwald || scene.imagery === "LINZ"
        ? 2048
        : 1536;
  const nzLakes = scene.imagery === "Basemaps";
  const aerial = dev.createTexture({
    label: "Aerial imagery",
    size: imagery ? [size, size, nzLakes ? 6 : 3] : [1, 1, 1],
    format: "rgba8unorm",
    mipLevelCount: imagery ? 5 : 1,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT,
  });
  if (nzLakes) {
    import("./lakes.js?v=2b0892cee3cb")
      .then(({ loadLakes }) => loadLakes(dev, aerial, scene))
      .then(loaded => {
        if (!loaded) return;
        lakeCredit = "Lake outlines adapted from LINZ Topo50 CC BY 4.0";
        showLinzCredit();
        invalidate();
      })
      .catch(error => console.warn("Lake outlines unavailable", error));
  }
  const photoView = aerial.createView({ dimension: "2d-array" });
  const lin = dev.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
    }),
    rep = dev.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
      addressModeW: "repeat",
    });
  const pixels = lunarPixels();
  const moonBytes=pixels.byteLength+(skyEngine?128:0);
  const fullBytes=moonBytes+(skyEngine?8910420+lightEngine.lightBytes:0);
  function newAtlas(size){
    const buffer=dev.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    q.writeBuffer(buffer,0,pixels);
    return buffer;
  }
  let lunarBuffer=newAtlas(moonBytes);
  function ensureNight(){
    if(lunarBuffer.size===fullBytes)return;
    const old=lunarBuffer;
    lunarBuffer=newAtlas(fullBytes);
    left=right=bound=airBound=null;
    old.destroy();
  }
  // Pack lights after the lunar and stellar atlases to reuse the existing
  // read-only binding, including on devices at their binding limit.
  const illumination=lightEngine?.lights(dev,()=>lunarBuffer,pixels.byteLength+128+8910420,invalidate);
  scene.lightsOn=illumination?.on;
  let atlasStarted=false,atlasReady=false;
  function loadAtlas(){
    if(atlasStarted)return;
    atlasStarted=true;
    fetch('./night.bin').then(async r=>{
      if(!r.ok)throw Error('Missing sky atlas');
      const data=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      if(data.byteLength!==8910420)throw Error('Incomplete sky atlas');
      q.writeBuffer(lunarBuffer,pixels.byteLength+128,data);atlasReady=true;invalidate();
    }).catch(()=>{atlasStarted=false;globalThis.viewerUI.feedback('Star map unavailable')});
  }
  const buf = dev.createBuffer({
    size: (10 + 3 + 33 + 5 + 6 + 4 + 1) * 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const lut = Uint16Array.from({ length: 256 }, (_, i) =>
    half(Math.expm1(i / 20) / 1e4),
  );
  const noRain = texture(new Uint16Array(2), 1, 1, 2);
  // A plain loop is several times faster than a mapped Uint16Array.from.
  const decode = (bytes) => {
    const out = new Uint16Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) out[i] = lut[bytes[i]];
    return out;
  };
  const polarGround=scene.ampsSurface ? texture(Uint16Array.from(scene.ampsSurface,half),129,129,7) : null;
  let emptyShelf;
  function uploadWeather(r,ice,flags) {
    const size = 2 * 64 * 64 * 121,
      vol = texture(
        decode(new Uint8Array(r, 0, size)),
        64,
        64,
        121,
        "rg16float",
      ),
      // The zero texture has only two slices so coverage can return early.
      snowtex = polarGround ?? (flags?.bare ? noRain : texture(new Uint16Array(r, size, 4096 * 6), 64, 64, 6));
    const rain =
      r.byteLength === 4096 * 375 && !flags?.dry
        ? texture(
            decode(new Uint8Array(r, 4096 * 254)),
            64,
            64,
            121,
          )
        : noRain;
    return {
      vol,
      ice:ice?(ice.bytes.length?texture(ice.bytes,57,57,31*13,"r8unorm"):(emptyShelf??=texture(new Uint8Array(2),1,1,2,"r8unorm"))):null,
      axis:ice?.axis,
      snowtex,
      rain,
      particles: hosted && scene.global ? particleField(new Uint8Array(r)) : null,
    };
  };
  // CPU frames keep encoded bytes. Only upload when a frame is rendered.
  // Texture views never escape into future interpolation intervals.
  makeWeatherGroup=(r,ice,flags)=>{
    if(!hosted||scene.global)return uploadWeather(r,ice);
    const group={axis:ice?.axis,particles:particleView(new Uint8Array(r)),
      dry:flags?.rainPresent===false, bare:!polarGround && flags?.snowPresent===false};
    function use(){
      let gpu=resident.get(group);
      if(!gpu)gpu=uploadWeather(r,ice,group);
      resident.delete(group);resident.set(group,gpu);
      return gpu;
    }
    for(const key of ['vol','ice','rain','snowtex'])
      Object.defineProperty(group,key,{get:()=>use()[key]});
    return group;
  };
  function trimWeather(){
    if(resident.size<=8)return;
    // The current pair and its two neighbours have just been touched.
    // Retire only after submission, never while recording a pass.
    bound=left=right=blendGroup=null;blendInputs=[];blendKey=[];
    while(resident.size>8){
      const [group,gpu]=resident.entries().next().value;
      resident.delete(group);
      for(const view of [gpu.vol,gpu.ice,gpu.rain,gpu.snowtex])
        if(view && view!==emptyShelf && view!==noRain && view!==polarGround)owner.get(view)?.destroy();
    }
  }
  const noCity = dev
    .createTexture({
      size: [1, 1],
      format: "rgba16float",
      usage: GPUTextureUsage.TEXTURE_BINDING,
    })
    .createView();
  const noShadow = dev.createTexture({
    size: [1, 1], format: "depth24plus", usage: GPUTextureUsage.TEXTURE_BINDING,
  }).createView();
  const compare = dev.createSampler({
    compare: "less-equal", minFilter: "linear", magFilter: "linear",
  });
  let cityView = noCity, canopy;
  if (parisView) {
    $("cityOption").hidden = false;
    try {
      const { paris } = await import("./paris.js?v=2b0892cee3cb");
      city = await paris(dev, buf, scene.eye / 1000, shadowCode, compare);
      $("buildings").checked = params.get("buildings") !== "0";
      $("buildings").onchange = () => update();
      globalThis.viewerUI.bindLayer("buildingsSwitch",$("buildings"));
    } catch (e) {
      $("cityOption").textContent = "Paris buildings unavailable";
      console.warn(e);
    }
  }
  const sampleCams=hosted ? camsSampler(()=>invalidate(),scene.study,(runs,profiles)=>scene.camsIndex={runs,profiles}) : null;
  if(sampleCams){
    $("camsOption").hidden=$("camsNote").hidden=false;
    $("cams").onchange=()=>update();
  }
  let jet, sprayTimer, sprayTime=0, lastSpray=0;
  if (hosted && !city && drone) {
    // Keep the weather view usable even if the optional survey is offline.
    async function setupBuildings() {
      const [{ district, stream, attribution: defaultCredit }, response] = await Promise.all([
        import("./buildings.js?v=2b0892cee3cb"),
        fetch("./buildings-v1/index.json", { cache: "no-cache", signal: AbortSignal.timeout(9000) }).catch(e => { if (!trees) throw e; return null; }),
      ]);
      if (!response?.ok && !trees) throw Error("Building index unavailable");
      const areas = response?.ok ? await response.json() : [];
      // Keep city landmarks and distant skyline while replacing nearby tiles.
      if (trees?.national) {
        const national = {...trees.national, nationalTiles:treeModule.nationalTiles,
          nationalKey:(e,n)=>treeModule.nationalKey(scene,e,n)};
        for (const a of areas) if (a.lat < -33 && a.lat > -48 && a.lon > 165 && a.lon < 180)
          Object.assign(a,national);
        areas.push({...national,name:"national",lat:scene.lat,lon:scene.lon,radius:0});
      }
      const area = trees?.national ? district(areas.slice(0,-1),scene) || areas.at(-1) : district(areas,scene);
      if (!area && !trees) return;
      const attribution=area?.nationalTiles ? "LINZ Building Outlines & LiDAR CC BY 4.0 · "+defaultCredit : area?.name==="otakicamp" ? "Ōtaki Health Camp · adapted from LINZ CC BY 4.0" : area?.name==="ross" ? "© OpenStreetMap contributors · LINZ" : defaultCredit;
      const { renderer } = trees ? await import("./woods-city.js?v=2b0892cee3cb") : await import("./paris.js?v=2b0892cee3cb");
      const a = Math.sin(home*deg), b = Math.cos(home*deg);
      function ground(e, n) {
        if (trees) {
          const pos=flightPosition(scene.patch,e*a+n*b,-e*b+n*a,region);
          return scene.base+surfaceOffset(pos,scene.base,regionalBits,groundBits,detail,region);
        }
        const pos = flightPosition(scene.patch, e*a+n*b, -e*b+n*a);
        return scene.base + surfaceOffset(pos, scene.base, launchBits, groundBits, detail);
      }
      const badge = document.createElement("a");
      badge.href = "./about.html#building-data";
      badge.target = "_blank";
      badge.rel = "noopener";
      badge.textContent = attribution;
      badge.hidden = true;
      badge.id = "buildingCredit";
      badge.style.cssText = "position:absolute;left:var(--side);bottom:calc(142px + env(safe-area-inset-bottom));max-width:30%;font-size:10px;color:white;background:#091923df;padding:3px 6px;border-radius:4px;z-index:2";
      const label = $("cityOption");
      const toggle = $("buildings");
      const text = document.createTextNode("");
      const streamData = !area ? {loaded:new Map(),follow(){}} : stream(dev, area, scene, ground, () => invalidate(), (count, pending, failed) => {
        badge.hidden = !count || !toggle.checked;
        text.data = " 3D buildings · heights estimated where missing" +
          (!toggle.checked ? "" : failed ? " · Partial coverage" : pending ? " · Loading…" :
           !count ? (altitude > (area.skyline ? 10000 : 1800) ? " · Above trial height" : " · Outside coverage") : "");
      }, areas);
      if (trees) canopy = treeModule.regionalForest(dev,trees,ground,()=>invalidate());
      const combined = {
        has: key => streamData.loaded.has(key),
        *values(){
          if(toggle.checked) yield* streamData.loaded.values();
          if(trees?.on) yield* canopy.tiles.values();
        }
      };
      city = await renderer(dev, buf, scene.eye / 1000, trees ? combined : streamData.loaded, true, shadowCode, compare);
      blocks = streamData;
      if (area?.name === "geneva" || area?.name === "newplymouth") {
        const wand = area.name === "newplymouth";
        const e=((wand?174.0719117:6.15590)-scene.lon)*111320*Math.cos(scene.lat*deg);
        const n=((wand?-39.0560179:46.20739)-scene.lat)*111160;
        jet={wand,x:e*a+n*b,y:-e*b+n*a,a,b,base:()=>ground(e,n)};
      }
      cityCredit = attribution;
      cv.parentElement.append(badge);
      label.replaceChildren(toggle, text);
      label.hidden = !area;
      toggle.checked = params.get("buildings") !== "0";
      toggle.onchange = () => update();
      if(area) globalThis.viewerUI.bindLayer("buildingsSwitch",toggle);
      if(canopy) globalThis.viewerUI.bindLayer("treesSwitch",$("showTrees"));
      invalidate();
    }
    setupBuildings().catch(e => console.warn("Building trial unavailable",e));
  }
  let labels, loadingLabels = false, entries;
  let guide,guideLoading=false;
  const guideLayer=document.createElement("canvas");
  if(skyEngine){
    guideLayer.id="skyGuide";guideLayer.hidden=true;
    guideLayer.setAttribute("aria-hidden","true");
    cv.after(guideLayer);
    const option=document.createElement("input");
    option.type="checkbox";option.id="skyLabels";
    const skyLabel=document.createElement("label");
    skyLabel.append(option," Sky labels · constellations and planets");
    $("nightMode").closest("label").after(skyLabel);
    globalThis.viewerUI.bindLayer("guideSwitch",option);
    option.onchange=async()=>{
      if(!option.checked){guide?.(null);invalidate();return}
      if(!$("nightSky").checked)$("nightSky").click();
      if(!guide&&!guideLoading){
        guideLoading=true;
        try{
          const {createGuide}=await import("./sky-labels.mjs?v=2b0892cee3cb");
          guide=await createGuide(dev,code+shadowCode,terrainConstants,guideLayer);
        }catch(e){
          console.warn("Sky guide failed",e);
          if(option.checked)option.click();
          globalThis.viewerUI.feedback("Sky labels unavailable");
        }finally{guideLoading=false}
      }
      invalidate();
    };
    $("nightSky").addEventListener("change",()=>{if(!$("nightSky").checked&&option.checked)option.click()});
    if(params.get("skyLabels")==="1")option.click();
  }
  const names = $("names");
  async function toggleNames() {
    const layer = $("landmarks");
    layer.hidden = !names.checked;
    if (layer.hidden || loadingLabels) return;
    if (!labels) {
      loadingLabels = true;
      try {
        const { landmarks } = await import("./landmarks.js?v=2b0892cee3cb");
        labels = await landmarks(dev, scene, code + shadowCode, terrainConstants, error=>{
          console.warn("Label visibility unavailable",error);
          labels=null;
          if(names.checked)names.click();
          globalThis.viewerUI.feedback("Place names unavailable. Weather view still active.");
        });
      } catch (e) {
        console.warn(e);
        if (names.checked) names.click();
        globalThis.viewerUI.feedback("Place names unavailable");
      } finally {
        loadingLabels = false;
      }
    }
    update();
  }
  if (names) {
    names.onchange = toggleNames;
    toggleNames();
  }
  // Blend the cloud volume between forecast samples once per frame. The
  // ray march then reads one texture per lookup instead of four.
  const withIce=!!globalThis.enhancedClouds;
  const blendModule = dev.createShaderModule({ code: `
@group(0) @binding(0) var a:texture_3d<f32>;
@group(0) @binding(1) var b:texture_3d<f32>;
@group(0) @binding(2) var before:texture_3d<f32>;
@group(0) @binding(3) var after:texture_3d<f32>;
@group(0) @binding(4) var blended:texture_storage_3d<rgba16float,write>;
@group(0) @binding(5) var<uniform> time:vec4f;
${withIce?`
@group(0) @binding(6) var shelf:texture_3d<f32>;
@group(0) @binding(7) var shelfSampler:sampler;
@group(0) @binding(8) var<uniform> axis:vec4f;
fn anvil(p:vec3i,t:f32)->f32{
 if(all(axis.zw==vec2f(0.))){return 0.;}
 let xy=vec2f(p.xy)-32.;
 let en=axis.xy+vec2f(xy.x*axis.z-xy.y*axis.w,xy.x*axis.w+xy.y*axis.z);
 let h=f32(p.z)*.1+max(0.,f32(p.z)-80.)*.1;
 if(h<4. || any(abs(en)>=vec2f(56.))){return 0.;}
 let phase=clamp(t,0.,1.)*12.;
 let frame=min(11.,floor(phase));
 let uv=(en*.5+28.5)/57.;
 let z=(h-4.)*2.5+.5+frame*31.;
 let first=textureSampleLevel(shelf,shelfSampler,vec3f(uv,z/403.),0.).r;
 let last=textureSampleLevel(shelf,shelfSampler,vec3f(uv,(z+31.)/403.),0.).r;
 let density=mix(first,last,phase-frame);
 return .25*density*density;
}`:""}
// PCHIP on equally spaced fourth-root cloud densities. Thin cloud fades
// gradually, while sample times, local extrema and the snow channel are preserved.
fn cloudSlope(a:f32,b:f32)->f32{
 if(a*b<=0.){return 0.;}
 return 2.*a*b/(a+b);
}
@compute @workgroup_size(4,4,4) fn blend(@builtin(global_invocation_id) id:vec3u){
 if(any(id>=textureDimensions(blended))){return;}
 let p=vec3i(id);
 let x=textureLoad(a,p,0).xy;
 let y=textureLoad(b,p,0).xy;
 let t=time.x;
 var v=mix(x,y,t);
 if(x.x!=y.x){
   let r=sqrt(sqrt(max(vec4f(0.),vec4f(textureLoad(before,p,0).x,x.x,y.x,textureLoad(after,p,0).x))));
   let d=r.z-r.y;
   let m=cloudSlope(r.y-r.x,d);
   let n=cloudSlope(d,r.w-r.z);
   let h=mix(r.y,r.z,t*t*(3.-2.*t))+t*(1.-t)*((1.-t)*m-t*n);
   v.x=clamp(h*h*h*h,min(x.x,y.x),max(x.x,y.x));
 }
 ${withIce?"v.x=max(v.x,anvil(p,t));":""}
 textureStore(blended,id,vec4f(v,0.,0.));
}` });
  const blendPipe = dev.createComputePipeline({
    layout: "auto",
    compute: { module: blendModule, entryPoint: "blend" },
  });
  const blendTexture = dev.createTexture({
    size: [64, 64, 121],
    dimension: "3d",
    format: "rgba16float",
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const blendedView = blendTexture.createView();
  const blendTime = dev.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const iceAxis=withIce?dev.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}):null;
  let blendGroup, blendInputs = [], blendKey = [];
  function blendVolumes(cmd, inputs, f, frame) {
    // Skip repeated frames at the same blend, such as camera moves while paused mid-hour.
    const key = [...inputs, f];
    if (key.every((v, i) => v === blendKey[i])) return;
    blendKey = key;
    if (!inputs.every((v, i) => v === blendInputs[i])) {
      blendInputs = inputs;
      blendGroup = dev.createBindGroup({
        layout: blendPipe.getBindGroupLayout(0),
        entries: [
          ...inputs.map((resource, binding) => ({ binding, resource })),
          { binding: 4, resource: blendedView },
          { binding: 5, resource: { buffer: blendTime } },
          ...(withIce?[{binding:6,resource:frame.ice},{binding:7,resource:lin},{binding:8,resource:{buffer:iceAxis}}]:[]),
        ],
      });
    }
    if(withIce)q.writeBuffer(iceAxis,0,new Float32Array(frame.axis));
    q.writeBuffer(blendTime, 0, new Float32Array([f, 0, 0, 0]));
    const pass = cmd.beginComputePass();
    pass.setPipeline(blendPipe);
    pass.setBindGroup(0, blendGroup);
    pass.dispatchWorkgroups(16, 16, Math.ceil(121 / 4));
    pass.end();
  }
  let bound, left, right;
  function bind(a, b) {
    if (left === a && right === b) return bound;
    left = a;
    right = b;
    entries = [
      { buffer: buf },
      lin,
      rep,
      alps,
      peak,
      noise,
      withIce?blendedView:a.vol,
      a.snowtex,
      photoView,
      blendedView,
      b.snowtex,
      a.rain,
      b.rain,
      cityView,
      distant,
      movingView,
      null,
      null,
      cityView === noCity ? noShadow : city.shadow,
      compare,
    ]
      .map((resource, binding) => ({ binding, resource }))
      .filter((entry) => entry.resource);
    entries.push({ binding: 21, resource: { buffer: lunarBuffer } });
    if (trees) entries.push({binding:22,resource:trees.atlas.view},{binding:23,resource:{buffer:trees.atlas.params}});
    airBound=null;
    return (bound = dev.createBindGroup({layout:sceneLayout,entries}));
  }
  const groups = await Promise.all(
    sun.map(async (_, i) => makeWeatherGroup(await raw("h" + i),globalThis.localData?.ice,globalThis.localData)),
  );
  if (live) {
    remember(
      live.step,
      { sun, weather, snow, swath, thermal: scene.thermal },
      groups[0],
      location.pathname,
    );
    showIconBuffer?.();
    if(scene.global) {
      for(const step of steps) frames.set(step, {
        ...frames.get(live.step), sun:scene.light(step), group:{...groups[0]},
      });
      const toggle=$("ifsCover"), note=$("ifsNote");
      $("ifsOption").hidden=note.hidden=false;
      note.textContent="Loading IFS surface cover…";
      toggle.disabled=true;
      scene.coverReady=scene.cover.then(cover=>{
        if(!cover)throw Error("IFS cover unavailable for this timeline");
        const textures=steps.map(k=>texture(cover.at(k,half),cover.side,cover.side,7));
        scene.coverFrames={run:cover.run,at:k=>cover.at(k,half)};
        const run=cover.run;
        note.textContent="0.1° · "+run.slice(0,4)+"-"+run.slice(4,6)+"-"+run.slice(6,8)+" "+run.slice(8)+" UTC · © ECMWF CC BY 4.0";
        toggle.disabled=false;
        toggle.onchange=()=>{
          steps.forEach((k,i)=>{frames.get(k).group.snowtex=toggle.checked?textures[i]:groups[0].snowtex;});
          left=null;
          $("model").textContent=toggle.checked?"Global · IFS snow and sea ice":"Global · Sun and shadows";
          invalidate();
        };
        toggle.onchange();
      }).catch(error=>{
        note.textContent="IFS cover unavailable · terrain only";
        console.warn(error);
      });
    }
    if (scene.nextForecast && weatherTarget(flight,launchCenter) &&
        !await followWeather(flight)) {
      resetRegion?.();
      moveEye(0,0);
      globalThis.viewerUI.feedback("Forecast unavailable at saved position · Returned to start");
    }
    if (hosted) delete globalThis.localData;
  }
  // Canvas drawImage can return an empty WebGPU surface on iOS. For exports
  // render into an owned texture, then read back the completed frame.
  async function readFrame(target, pool) {
    const {width, height} = target;
    const stride = Math.ceil(width / 64) * 64;
    const buffer = pool.buffer ??= dev.createBuffer({
      size: stride * height * 4,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    try {
      const encoder = dev.createCommandEncoder();
      encoder.copyTextureToBuffer({texture:target}, {buffer,bytesPerRow:stride*4}, [width,height]);
      q.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const source = new Uint32Array(buffer.getMappedRange());
      const image = pool.image ??= new ImageData(width,height);
      const pixels = new Uint32Array(image.data.buffer);
      if (fmt === "bgra8unorm") {
        // Swizzle while stripping GPU row padding in the same pass.
        for(let y=0,k=0;y<height;y++){
          let j=y*stride;
          for(let x=0;x<width;x++){
            const c=source[j++];
            pixels[k++]=(c & 0xff00ff00) | ((c & 255)<<16) | ((c>>>16)&255);
          }
        }
      } else if(stride===width) pixels.set(source);
      else for(let y=0;y<height;y++)
        pixels.set(source.subarray(y*stride,y*stride+width),y*width);
      return image;
    } finally {
      buffer.unmap();
    }
  }
  // Share the camera column with the flight thermometer. No additional
  // forecast requests or GPU textures. 99 marks unavailable/disabled.
  const profile = new Float32Array(16);
  function haloTemperatures(f){
    if (!show || !$("halos").checked || !cell || scene.global) return profile.fill(99);
    const a=frames.get(current())?.thermal;
    for(let i=0;i<16;i++) {
      const t=flightTemperature(a,following?.thermal,f,cell,i*1000);
      if(!t)return profile.fill(99);
      profile[i]=t.value;
    }
    return profile;
  }
  let moonKey,moon,pendingFrame,lastSubmit;
  function cachedMoon(ms,pos,z,angle,capture){
    const key=[Math.floor(ms/60000),pos.lat,pos.lon,z,angle].join('/');
    if(!playing || capture || key!==moonKey){moon=lunarSky(ms,pos,z,angle);moonKey=key}
    return moon;
  }
  render = async (w, height, low, still) => {
    if(pendingFrame){await pendingFrame;pendingFrame=null}
    const start = performance.now();
    const capture = still || captureFrame;
    if (!capture && (cv.width !== w || cv.height !== height)) {
      cv.width = w;
      cv.height = height;
    }
    const f = fraction();
    const light = scene.global
      ? scene.light(current()+f,flight.x*Math.sin(home*deg)-flight.y*Math.cos(home*deg),
                         flight.x*Math.cos(home*deg)+flight.y*Math.sin(home*deg))
      : mixed(sun[h], following?.sun);
    const norm = f ? Math.hypot(...light) : 1;
    const mu = light[2] / norm;
    // Allocate once, including on direct seeks and export.
    if(mu<.08 || light[2]<.005)ensureNight();
    if(illumination){
      const a=Math.sin(home*deg), b=Math.cos(home*deg);
      illumination.follow(cameraCoordinates(scene,flight),mu,[(flight.x*a-flight.y*b)/1000,(flight.x*b+flight.y*a)/1000]);
    }
    let aerosol=null;
    if(sampleCams){
      const {lat,lon}=cameraCoordinates(scene,flight),origin=Date.parse(scene.run);
      const sample=$("cams").checked ? sampleCams(
        lat,lon,
        origin+(current()+f)*stepMs,origin
      ) : {status:"Fixed haze and sunlight"};
      if(sample.values)aerosol=aerosolProfile(sample.values,(scene.base+groundOffset)/1000,sample.levels);
      if($("camsNote").textContent!==sample.status)$("camsNote").textContent=sample.status;
    }
    let guideSky;
    if(skyEngine){
      const night=light[2]<.005 && scene.night();
      if(night)loadAtlas();
      const optical=night?skyEngine.optics(cameraMSL(),z=>flightTemperature(frames.get(current())?.thermal,following?.thermal,f,cell,z)?.value):null;
      const skyFrame=skyEngine.celestial(Date.parse(scene.times[h])+f*stepMs,cameraCoordinates(scene,flight),home,night,optical,
        night && scene.astroPhoto(),night && showHaze ? skyEngine.hazeColumn(cameraMSL(),aerosol) : 0);
      q.writeBuffer(lunarBuffer,pixels.byteLength,skyFrame);
      if(guide && $("skyLabels").checked && night && atlasReady)guideSky=skyFrame;
    }
    const spectral = $("spectral").checked && mu < 0.32 && mu > -0.07;
    const beam = new Float32Array(33 * 4);
    if (spectral)
      for (let j = 0; j <= 32; j++) beam.set(sunlight(j * 0.5, mu, aerosol), 4 * j);
    // The fourth beam component carries extinction at the same MSL heights.
    if (aerosol?.levels)
      aerosol.levels.forEach((value,j) => beam[4*j+3]=value);
    // Sample the fountain's own surface cell, independently of drone height and position.
    let wandWind=[0,0], spray=[0,0,0,0,0,0,0,0];
    clearTimeout(sprayTimer);
    // The Geneva fountain and the Erebus condensate share two uniform
    // vectors. Negative strength selects the plume in the AMPS shader.
    if(scene.erebus && show) {
      const dx=scene.erebus.x-flight.x/1000, dy=scene.erebus.y-flight.y/1000;
      const angle=(home-az)*deg;
      if(!paused) sprayTime+=movieDelta ?? Math.min(.25,(start-lastSpray)/1000);
      lastSpray=start;
      spray=scene.erebus.at(current(),f,sprayTime);
      if(!paused && !busy && !playing && !captureFrame && !document.hidden &&
         Math.hypot(dx,dy)<6 && dx*Math.cos(angle)+dy*Math.sin(angle)>-.5)
        sprayTimer=setTimeout(()=>{
          if(!busy && !failed && !document.hidden){dirty=true;if(!running) draw().catch(fail);}
        },100);
    }
    if(jet && $("buildings").checked && Math.hypot(flight.x-jet.x,flight.y-jet.y)<10000) {
      if(!scene.global && jet.source!==scene.surfaceAt) {
        const source=jet.source=scene.surfaceAt;
        jet.data=null;
        const c=surfaceCell(scene.locations,jet,scene.km || scene.spacingKm || 1);
        if(c) source(c).then(data=>{
          if(jet.source===source){jet.data=data;invalidate();}
        }).catch(error=>console.warn("Fountain wind unavailable",error));
      }
      const i=steps.indexOf(current());
      const wind=k=>particleWind(jet.data,k,0,0);
      const [u,v]=mixed(wind(i),f ? wind(i+1) : null);
      if(jet.wand) wandWind=[u,v];
      else {
      if(!paused) sprayTime+=movieDelta ?? Math.min(.25,(start-lastSpray)/1000);
      lastSpray=start;
      spray=[jet.x,jet.y,jet.base(),1,u*jet.a+v*jet.b,-u*jet.b+v*jet.a,sprayTime,0];
      const angle=(home-az)*deg, dx=jet.x-flight.x, dy=jet.y-flight.y;
      if(!paused && !busy && !playing && !captureFrame && !document.hidden &&
         Math.hypot(dx,dy)<3500 && dx*Math.cos(angle)+dy*Math.sin(angle)>-100)
        sprayTimer=setTimeout(()=>{
          if(!busy && !failed && !document.hidden){dirty=true;if(!running) draw().catch(fail);}
        },85);
      }
    }
    const drift = textureDrift(
      $("drift").checked ? scene.windProfile : null,
      home,
      steps.indexOf(current())+(scene.driftOffset||0),
      f,
      intervalMinutes / 60,
    );
    const a = live ? frames.get(live.step).group : groups[h];
    const b = f ? (live ? following.group : groups[h + 1]) : a;
    // A dry hour does not remove the model's rain controls.
    const unavailable = !a.dry && !b.dry && a.rain === noRain && b.rain === noRain;
    const dry = unavailable || (a.dry && b.dry);
    q.writeBuffer(
      buf,
      0,
      new Float32Array([
        ...light.map((v) => v / norm),
        +show,
        (home - az) * deg,
        pitch * deg,
        2 * Math.tan((fov * deg) / 2),
        +low,
        w,
        height,
        +air,
        // Leave a small clearance at ground level to avoid intersecting the surface.
        (Math.max(0.1, altitude) - 4 + groundOffset) / 1000,
        Math.sin(home * deg),
        Math.cos(home * deg),
        +(photo && !!maps),
        f,
        ...(maps ?? []), ...Array(20 - (maps?.length ?? 0)).fill(0),
        // Rain mode 0 off, 1 diffuse, 2 diffuse plus angular scattering.
        $("rain").checked && show && !dry ? ($("rainbows").checked ? 2 : 1) : 0,
        +spectral,
        // The Paris mesh uses east/north km relative to the Eiffel Tower.
        cityOrigin[0] +
          (flight.x * Math.sin(home * deg) - flight.y * Math.cos(home * deg)) /
            1000,
        cityOrigin[1] +
          (flight.x * Math.cos(home * deg) + flight.y * Math.sin(home * deg)) /
            1000,
        ...drift,
        ...beam,
        flight.x / 1000,
        flight.y / 1000,
        detail ? (512 - detail.patch.x) * 0.002 : 100,
        detail ? (512 - detail.patch.y) * 0.002 : 100,
        ...spray,
        ...(aerosol?.levels ? [0,0,0,1] : aerosol
          ? [aerosol.ground,aerosol.scale,aerosol.tau[1]/aerosol.scale,1] : [0,0,0,0]),
        ...(aerosol ? sunlight((scene.base+groundOffset+altitude)/1000,mu,aerosol) : [0,0,0]),
        +!showHaze,
        ...cachedMoon(Date.parse(scene.times[h]) + f * stepMs,
          cameraCoordinates(scene,flight), cameraMSL(), home, capture),
        region.x/1000, region.y/1000, +!!detail,
        illumination?.on() ? lightEngine.surfaceSpeed(series?.rows,steps.indexOf(current()),f) : 0,
        weatherCenter.x/1000, weatherCenter.y/1000, +!!illumination?.on(),
        // Local solar hours. Reduce occupancy after the evening peak.
        .62-.38*Math.cos(((Date.parse(scene.times[h])+f*stepMs)/3600000+scene.lon/15-2)*Math.PI/12),
        ...haloTemperatures(f),
        terrainCeiling, 0, 0, 0,
      ]),
    );
    const cmd = dev.createCommandEncoder();
    if (blocks) {
      const a = Math.sin(home*deg), b = Math.cos(home*deg);
      blocks.follow(flight.x*a-flight.y*b, flight.x*b+flight.y*a,
        altitude, $("buildings").checked, detail, wandWind,
        !!capture || movieDelta!=null || !(drag || playing),!!capture || movieDelta!=null);
      if(canopy)canopy.follow(flight.x*a-flight.y*b,flight.x*b+flight.y*a,detail,cameraMSL(),clamp(Math.tan(fov*deg/2)/.65*1200/Math.max(720,cv.clientWidth* Math.min(1.5,devicePixelRatio)),.58,1.4));
    }
    // Below civil twilight the city shader has constant ambient light.
    // During playback hold window occupancy for one simulated minute.
    const nightKey=low && playing && !capture && mu < -.106
      ? [w,height,az,pitch,fov,home,altitude,groundOffset,flight.x,flight.y,...cityOrigin,
         ...wandWind,$("buildings").checked,trees?.on,illumination?.on(),
         Math.floor((Date.parse(scene.times[h])+f*stepMs)/60000)].join('/')
      : null;
    // Extra samples for NZ drone flights only. Keep the weather pass and
    // its adaptive budget independent of the geometry buffer dimensions.
    const cityScale = trees?.national && low && (latched || flying()) &&
      !capture && movieDelta == null && w<=720 && w*height<=550000 &&
      $("buildings").checked ? 2 : 1;
    const surface =
      city && ((canopy && trees.on) || ((!blocks || blocks.loaded.size) && $("buildings").checked)) ? city(cmd, w*cityScale, height*cityScale, light[2] > 0,nightKey && nightKey+"/"+cityScale,
        light[2] > 0 ? [...light.map(v => v / norm), home, ...cityOrigin, flight.x, flight.y].join("/") : null) : noCity;
    if (surface !== cityView) {
      left = null;
      cityView = surface;
    }
    $("bowOption").hidden = $("rainOption").hidden = unavailable;
    if (f || withIce) {
      const before = f && live ? following.before : groups[h - 1]?.vol;
      const after = f && live ? following.after : groups[h + 2]?.vol;
      blendVolumes(cmd, [a.vol, b.vol, before || a.vol, after || b.vol], f,a);
    }
    // The encoder consumes the composed canvas before the next frame.
    const pool = still ? {} : captureFrame;
    const target = capture ? (pool.texture ??= dev.createTexture({
      size:[w,height],format:fmt,
      usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    })) : null;
    const sceneGroup=bind(a,b),image=(target||ctx.getCurrentTexture()).createView();
    // Terrain only. The regional DEM and streamed canopy can change
    // in place even when the camera is stationary.
    const stable=(!!captureFrame && !still || playing) && !drag && !flying() && !latched;
    const groundKey=stable ? [az,pitch,fov,home,altitude,groundOffset,flight.x,flight.y,
      +low,region.x,region.y,detail?.patch.x,detail?.patch.y,terrainRev,terrainCeiling,
      trees?.on,trees?.groundRevision].join("/") : null;
    const cachedGround=groundCache?.select(cmd,sceneGroup,w,height,groundKey);
    const run = (stage, views, group) => {
      const pass = cmd.beginRenderPass({
        colorAttachments: views.map((view) => ({
          view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1],
        })),
      });
      pass.setPipeline(stage);
      pass.setBindGroup(0,group?airBound:sceneGroup);
      if (group) pass.setBindGroup(1, group);
      else if(cachedGround)pass.setBindGroup(1,cachedGround.binding);
      pass.draw(3);
      pass.end();
    };
    const encode = () => {
      if (!previewPipes || !low || !show || capture || busy || movieDelta != null ||
          !(playing || drag) || w > 1080) return run(cachedGround?.full ?? fullPipe, [image]);
      const [backdropPipe, airPipe, compositePipe] = previewPipes;
      airBound??=dev.createBindGroup({layout:airLayout,entries:entries.filter(e=>e.binding!==13)});
      const t = splitTargets(w, height);
      run(cachedGround?.backdrop ?? backdropPipe, [t.backdrop]);
      run(airPipe, [t.air], t.airGroup);
      run(compositePipe, [image], t.compositeGroup);
    };
    encode();
    q.submit([cmd.finish()]);
    trimWeather();
    if(guide&&!busy&&!still)guide(guideSky,{x:0,y:0,z:0,turn:(home-az)*deg,pitch:pitch*deg,
      fov:fov*deg,w:cv.clientWidth,h:cv.clientHeight},entries);
    if (labels && names.checked && !busy && !still) {
      labels({
        x:flight.x/1000, y:flight.y/1000, z:(scene.eye-4+groundOffset+altitude)/1000,
        turn:(home-az)*deg, pitch:pitch*deg, fov:fov*deg,
        w:cv.clientWidth, h:cv.clientHeight,
      }, entries);
    }
    if (capture) {
      try {
        animate(true, target);
        if(!still && capture.slots){
          // readFrame queues the copy before its first await. This lets the
          // next draw use the same texture while the prior copy maps.
          const slot=capture.slots[capture.number%2];
          capture.reading=readFrame(target,slot).then(image=>({image}),error=>({error}));
        }else capture(await readFrame(target,pool));
      } finally {
        if(still){target.destroy();pool.buffer?.destroy()}
      }
    } else if(hosted && !busy && movieDelta == null && (playing||drag)){
      // Allow CPU work to overlap this submission. Drain before rendering again.
      pendingFrame=q.onSubmittedWorkDone();
      const now=performance.now(),delta=now-(lastSubmit||start);
      lastSubmit=now;
      return Math.min(300,delta);
    } else {lastSubmit=0;await q.onSubmittedWorkDone();}
    return performance.now() - start;
  };
  await render(960, 540, true);
  if (failed) return;
  $("msg").textContent = "";
  document.body.classList.add("rendered");
  if (scene.replaced) globalThis.viewerUI.feedback("The original forecast has expired. Showing the latest available run.", 6500);
  scene.countVisit?.(scene);
  animate = makeFlakes(dev, fmt);
  ready = true;
  if (hosted && live && !scene.study && !scene.global && scene.sources?.[scene.model]?.manifest) {
    if(params.has("haloSet")) {show=true;update();}
    if (params.has("bowSet")) {
      $("rain").checked = true;
      show = true;
      update();
    }
    import("./rainbow.js?v=2b0892cee3cb").then(({mount}) => mount(() => {
      const model = activeModel?.model || scene.model;
      const m = scene.sources[model].manifest;
      const url = new URL(viewLink(live.step,Math.floor(fraction()*intervalMinutes)));
      url.searchParams.set("cycle",m.run);
      url.searchParams.delete("bowSet");
      url.searchParams.delete("haloSet");
      if (playing) stopPlay();
      return {model,m,steps,origin:cameraCoordinates(scene,flight),run:scene.run,zone:scene.zone,start:url.href};
    }));
  }
  if (scene.nextForecast) followWeather();
  if ($("snapshot")) $("snapshot").disabled = false;
  if (models) installComparison();
  scene.refreshStudy?.();
  if (drone) {
    drone.disabled = false;
    if (scene.study) {
      const saved = scene.study.meta.settings;
      if (["agl","msl"].includes(saved.hold)) $("hold").value = saved.hold;
      const speed = saved.cruiseSpeed ?? ({cine:18,normal:72,explore:360})[saved.pace];
      if (Number.isFinite(speed)) {
        $("cruiseSpeed").value = speed;
        $("cruiseSpeed").dispatchEvent(new Event("input"));
      }
      if (saved.drone === true) setPilot(true);
    } else if (scene.global) setPilot(true);
  }
  update();
  const initialMinute = Number(params.get("minute"));
  if (
    hosted &&
    current() < lastHour &&
    Number.isInteger(initialMinute) &&
    initialMinute > 0 &&
    initialMinute < intervalMinutes
  ) {
    // An explicitly shared intermediate minute takes priority for this visit.
    $("smooth").checked = true;
    seekTime((current() - first) * intervalMinutes + initialMinute, true, true);
  }
  if (imagery) {
    const note = $("photoNote");
    const baseCredit =
      scene.imagery === "Basemaps"
        ? "© LINZ CC BY 4.0 © Imagery Basemap contributors"
        : scene.imagery === "Europe" ? "" : imagery.credits.EOX[0];
    let credit = baseCredit;
    if (scene.imagery === "EOX" || scene.imagery === "LINZ")
      $("eox").hidden = false;
    let complete = false,
      pending = false,
      photoTimer,
      usingFallback = false;
    function centre() {
      const a = home * deg;
      const target = {
        height: altitude,
        east: (flight.x * Math.sin(a) - flight.y * Math.cos(a)) / 1000,
        north: (flight.x * Math.cos(a) + flight.y * Math.sin(a)) / 1000,
      };
      if (hosted && scene.imagery === "Europe")
        target.revision = imagery.discoverSurveys(scene, target, followPhoto);
      if (groundBits && regionalBits && imagery.nearAerialSurvey(scene, target)) {
        const angle = (home - az) * deg;
        const distance = imagery.aerialFocus(cameraMSL(), pitch, fov, d => {
          const pos = flightPosition(scene.patch, flight.x + d * Math.cos(angle),
            flight.y + d * Math.sin(angle), region);
          return scene.base + surfaceOffset(pos, scene.base, regionalBits, groundBits, detail, region);
        });
        target.focus = {
          east: target.east + distance * Math.sin(az * deg) / 1000,
          north: target.north + distance * Math.cos(az * deg) / 1000,
        };
      }
      return target;
    }
    if (nzLakes || scene.imagery === "Europe") {
      let lastAim;
      aimPhoto = () => {
        const aim = [az, pitch, fov].join("/");
        if (aim === lastAim) return;
        lastAim = aim;
        followPhoto?.();
      };
    }
    followPhoto = () => {
      if (!photo || photoTimer) return;
      photoTimer = setTimeout(() => {
        photoTimer = null;
        if (controller) {
          pending = true;
          return;
        }
        loadPhoto(true);
      }, 180);
    };
    loadPhoto = async (refresh = false) => {
      if (controller || !photo) return;
      pending = false;
      const target = centre();
      if (
        refresh &&
        usingFallback &&
        !imagery.needsAerial({ imagery: "EOX" }, maps, target)
      )
        return;
      if (
        (complete || refresh) &&
        maps &&
        !imagery.needsAerial(scene, maps, target)
      )
        return;
      controller = new AbortController();
      const { signal } = controller;
      note.textContent = "Loading aerial imagery…";
      try {
        const missing = await imagery.loadAerial(
          dev,
          aerial,
          scene,
          grindelwald,
          (layers, i, survey) => {
            credit = survey
              ? "Otago 2023–24 aerial imagery © Otago Regional Council via LINZ · CC BY 4.0 · " +
                baseCredit
              : baseCredit;
            if (scene.imagery === "Europe") {
              const sources = [...new Set(layers.info.flatMap(layer => layer.sources))];
              const badge = $("aerialCredit");
              badge.replaceChildren();
              const labels = sources.map(source => {
                const [label, href] = imagery.credits[source];
                if (source.startsWith("ON") && badge.querySelector("a")) {
                  if ([...badge.querySelectorAll("a")].some(a => a.href === href)) return "";
                }
                const link = document.createElement("a");
                link.textContent = label;
                link.href = href;
                link.target = "_blank";
                link.rel = "noopener";
                if (badge.childNodes.length) badge.append(" · ");
                badge.append(link);
                if (source.startsWith("QC")) return label + " creativecommons.org/licenses/by/4.0/ · localweatherview.neilgordon.me/about.html#canada";
                if (source === "VAN" || source.startsWith("ON")) return label + " " + href;
                return source === "EOX" ? label + " https://cloudless.eox.at/" : label;
              });
              credit = labels.filter(Boolean).join(" · ");
              badge.hidden = !photo || !credit;
            }
            if (nzLakes) {
              const satellite = layers.satellite?.some(Boolean);
              $("satelliteCredit").hidden = !satellite;
              if (satellite) credit += " · " + imagery.credits.EOX.join(" ");
            }
            movieCredit = credit;
            if (scene.imagery === "Basemaps") {
              showLinzCredit();
              $("eox").hidden = true;
            }
            usingFallback = false;
            maps = layers;
            note.textContent =
              credit +
              " · Loading detail " +
              (i + 1) +
              (scene.imagery === "EOX" ? "/1…" : nzLakes ? "/5…" : "/3…");
            invalidate();
          },
          signal,
          target,
          usingFallback || !refresh ? null : maps,
        );
        complete = !missing;
        note.textContent =
          credit +
          (missing
            ? " · Partial coverage. Toggle imagery to retry."
            : " · Simulated lighting and snow. " +
              (trees ? "Tree shapes are illustrative." : blocks ? "3D building trial. Some heights are estimated." : city
                ? "Buildings from IGN BD TOPO® · Dec 2026 · Modelled Eiffel Tower."
                : "Buildings and trees are flat."));
      } catch (error) {
        if (signal.aborted) note.textContent = maps ? credit : "";
        else if (maps && refresh && !usingFallback) {
          note.textContent =
            credit + " · Partial coverage. Move or toggle imagery to retry.";
        } else if (scene.imagery === "Basemaps") {
          const dunedin = imagery.inDunedin(scene);
          const fallback = {
            ...scene,
            imagery: dunedin ? "LINZ" : "EOX",
            smallFallback: true,
          };
          try {
            await imagery.loadAerial(
              dev,
              aerial,
              fallback,
              false,
              (layers, i, survey) => {
                usingFallback = true;
                maps = layers;
                $("eox").hidden = false;
                credit = movieCredit =
                  (survey
                    ? "Otago 2023–24 aerial imagery © Otago Regional Council via LINZ · CC BY 4.0 · "
                    : "") +
                  "EOxCloudless by EOX IT Services GmbH · modified Copernicus Sentinel data 2016 · CC BY 4.0";
                showLinzCredit();
                invalidate();
              },
              signal,
              target,
            );
            note.textContent =
              "LINZ Basemaps unavailable. Showing " +
              credit +
              ". Toggle imagery to retry.";
          } catch {
            if (!signal.aborted)
              note.textContent =
                "Imagery unavailable. Toggle imagery to retry.";
          }
        } else {
          console.warn(error);
          photo = false;
          $("photo").checked = false;
          note.textContent =
            "Imagery unavailable. Showing model terrain. Select aerial imagery to retry.";
          invalidate();
        }
      } finally {
        controller = null;
        if (signal.aborted && photo) loadPhoto();
        else if (pending && photo) followPhoto();
      }
    };
    if (photo) loadPhoto();
  }
}
async function benchmark() {
  if (!ready || busy || loadingHour) return;
  stopPlay();
  busy = true;
  clearTimeout(timer);
  while (running) await raf();
  animate();
  const prev = az,
    mode = $("quality").value,
    results = [];
  try {
    for (const width of mode === "auto" ? [720, 1440] : [+mode]) {
      const low = width === 720,
        ht = Math.round((width * 9) / 16);
      $("stats").textContent = "Testing " + width + " × " + ht + "…";
      const ms = [];
      let begin;
      for (let i = -4; i < 60; i++) {
        await raf();
        az = home + 16 * Math.sin((2 * Math.PI * i) / 60);
        sync();
        if (i === 0) begin = performance.now();
        const elapsed = await render(width, ht, low);
        if (i >= 0) ms.push(elapsed);
      }
      const fps = 59000 / (performance.now() - begin);
      ms.sort((a, b) => a - b);
      results.push(
        width +
          " × " +
          ht +
          (low ? " preview" : " full") +
          " · " +
          fps.toFixed(1) +
          " fps · median " +
          ms[30].toFixed(1) +
          " ms · p95 " +
          ms[56].toFixed(1) +
          " ms",
      );
    }
    $("stats").textContent =
      buttons[h].textContent +
      " " +
      zoneAt(scene.times[h]) +
      " · " +
      (show ? "Clouds on" : "Terrain only") +
      " — " +
      results.join("   /   ");
  } finally {
    busy = false;
    az = prev;
    update();
  }
}
$("bench").onclick = benchmark;
start().catch(fail);

// Draw wind-advected snow in a local 3D volume. The distant snow stays in the ray marcher.
function cameraWeather() {
  if(scene.global)return {amount:0,rain:0,x:0,y:0,solid:0};
  if (!hosted) {
    const [amount, , x, y] = mixed(weather[h], following?.weather);
    return { amount, rain: 0, x, y };
  }
  const ground = scene.base + groundOffset,
    z = ground + altitude;
  const index = steps.indexOf(current()),
    f = fraction();
  // The detailed terrain sometimes lies below the model surface. Use
  // the first represented layer there, never a preceding surface total.
  const level = Math.max(z, Math.ceil((cell?.z ?? 0) / 100) * 100);
  const sample = (frame) =>
    sampleParticles(frame?.group?.particles, flight.x-weatherCenter.x, flight.y-weatherCenter.y, level);
  const [solid, water] = !cell
    ? [0, 0]
    : mixed(sample(frames.get(current())), f ? sample(following) : null);
  const wind = (i) => particleWind(series, i, z, ground);
  const [u, v] = mixed(wind(index), f ? wind(index + 1) : null);
  const a = Math.sin(home * deg),
    b = Math.cos(home * deg);
  // Illustrative particle density. The HUD keeps the model interval rates.
  const temperature = flightTemperature(
    frames.get(current())?.thermal,
    following?.thermal,
    f,
    cell,
    z,
  );
  return {
    temperature,
    amount: flakeAmount(solid, temperature?.value),
    rain: $("rain").checked ? water : 0,
    x: u * a + v * b,
    y: -u * b + v * a,
    solid,
    water,
    u,
    v,
  };
}
function cameraLabel() {
  if(scene.global)return;
  const { amount, rain, water, solid, u, v, temperature } = cameraWeather();
  $("pause").disabled = !show || !air || (amount < 0.001 && rain < 0.0003);
  const wind = windFrom(u, v);
  const available = series && (altitude <= 10 || series.windProfile);
  const speed = available
    ? wind.direction + " " + speedText(wind.speed) + " " + unit("m/s")
    : "unavailable";
  const inRange = cell && scene.base + groundOffset + altitude < 16000;
  const degrees = temperature ? tempText(temperature.value) + unit("°C") : "—";
  $("flightTemp").textContent =
    inRange && temperature ? (temperature.estimated ? "≈" : "") + degrees : "—";
  $("flightWind").textContent = inRange && available ? speed : "—";
  const mass = (n) => (n > 0 && n < 0.001 ? "<0.001" : n.toFixed(3));
  $("label").textContent =
    scene.base + groundOffset + altitude >= 16000
      ? "Camera above the precipitation data"
      : !cell
        ? "Camera outside forecast coverage"
        : "At camera · " +
          (temperature
            ? degrees +
              (temperature.estimated
                ? " (lapse-rate estimate)"
                : " (model profile)") +
              " · "
            : "") +
          (scene.km ? "Snow + graupel " : "Snow ") +
          mass(solid) +
          " g/m³ · Rain " +
          mass(water) +
          " g/m³ · Estimated wind " +
          speed;
}
function makeFlakes(dev, fmt) {
  const layer = $("flakes"),
    context = layer.getContext("webgpu");
  context.configure({ device: dev, format: fmt, alphaMode: "premultiplied" });
  const code = `
 struct Inputs{cam:vec4f,wind:vec4f,size:vec4f,shift:vec4f}
 @group(0) @binding(0) var<uniform> u:Inputs;
 struct Vertex{@builtin(position) clip:vec4f,@location(0) xy:vec2f,@location(1) alpha:f32}
 fn rand(a:u32)->f32{
   var x=a*1664525u+1013904223u;x^=x>>16u;x*=2246822519u;x^=x>>13u;
   return f32(x)/4294967296.;
 }
 @vertex fn vs(@builtin(vertex_index) j:u32,@builtin(instance_index) i:u32)->Vertex{
   // A second, compact volume keeps some particles within arm's reach.
   let drop=i>=u32(u.size.w);
   let nearLens=i>=u32(u.size.z) && !drop;
   let span=select(select(16.,3.,nearLens),7.,drop);
   let r=select(select(i,i-u32(u.size.z)+150000u,nearLens),i-u32(u.size.w)+160000u,drop)*31u;
   let seed=vec3f(rand(r),rand(r+1u),rand(r+2u));
   // Slow the foreground display while keeping the model wind bearing.
   let t=u.wind.z;
   let phase=6.283185*rand(r+3u);
   let spin=6.283185*rand(r+17u);
   let freq=.55+.61*rand(r+19u);
   let speed=select(.026+.035*rand(r+4u),.19,drop);
   let wind=u.wind.xy*speed;
   let fall=select(.085+.095*rand(r+5u),.94+.65*rand(r+5u),drop);
   let sweep=vec2f(sin(t*.42+seed.y*4.),cos(t*.53+seed.x*3.))*.084;
   let drift=vec2f(sin(freq*t+phase),cos(.87*freq*t+spin))*(.065+.075*rand(r+26u));
   let swirl=vec2f(cos(1.93*freq*t+spin),sin(1.57*freq*t+phase))*.025;
   let lift=.044*sin(t*freq+spin)+.016*cos(t*1.72*freq+phase);
   let wobble=select(1.,.06,drop);
   let p=(fract(seed+vec3f(u.shift.xy*speed+wobble*(sweep+drift+swirl),wobble*lift-select(u.cam.w,t,drop)*fall)/span)-.5)*span;
   let dir=vec2f(cos(u.cam.x),sin(u.cam.x));
   let forward=dot(dir,p.xy);
   let depth=forward*cos(u.cam.y)+p.z*sin(u.cam.y);
   let pos=vec2f(dot(p.xy,vec2f(dir.y,-dir.x)),p.z*cos(u.cam.y)-forward*sin(u.cam.y));
   let corner=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[j];
   let scale=2./(max(.15,depth)*u.cam.z);
   // Work in units of frame width, independent of the terrain render target.
   let focus=1.-smoothstep(.32,1.7,depth);
   let size=rand(r+6u);
   // Only the largest flakes get the dendritic aggregation boost.
   let factor=u.shift.z*(1.+u.shift.w*smoothstep(.90,1.,size));
   let physical=(.0012+.0053*size*size)*factor;
   let projected=physical*scale*.5;
   let blur=.0048*focus/max(.32,depth);
   let radius=select(min(.022,sqrt(projected*projected+blur*blur+.00000175*factor)),min(.0015,.00035+.00033*scale),drop);
   let angle=spin+t*freq;
   let axis=vec2f(cos(angle),sin(angle));
   let shape=vec2f(1.,mix(.63+.32*rand(r+8u),1.,focus));
   var offset=mat2x2f(axis,vec2f(-axis.y,axis.x))*(corner*shape);
   // A short virtual exposure stretches near flakes along their projected motion.
   if(drop){
     // Short camera exposure, projected along the drop's motion.
     let vf=dot(wind,dir);
     let vd=vf*cos(u.cam.y)-fall*sin(u.cam.y);
     let velocity=vec2f(dot(wind,vec2f(dir.y,-dir.x)),-fall*cos(u.cam.y)-vf*sin(u.cam.y));
     let travel=velocity-pos*(vd/max(.15,depth));
     let along=travel/max(.00001,length(travel));
     offset=corner+along*dot(corner,along)*min(14.,length(travel)*scale*.002/radius);
   }else if(depth>.16 && depth<2. && abs(pos.x)<depth*u.cam.z && abs(pos.y)<depth*u.cam.z){
     let driftSpeed=freq*(.065+.075*rand(r+26u))*vec2f(cos(freq*t+phase),-.87*sin(.87*freq*t+spin));
     let velocity=wind+driftSpeed+.084*vec2f(.42*cos(t*.42+seed.y*4.),-.53*sin(t*.53+seed.x*3.))
       +.025*freq*vec2f(-1.93*sin(1.93*freq*t+spin),1.57*cos(1.57*freq*t+phase));
     let vz=-fall*u.wind.w+freq*(.044*cos(t*freq+spin)-.02752*sin(t*1.72*freq+phase));
     let vf=dot(velocity,dir);
     let vdepth=vf*cos(u.cam.y)+vz*sin(u.cam.y);
     let vpos=vec2f(dot(velocity,vec2f(dir.y,-dir.x)),vz*cos(u.cam.y)-vf*sin(u.cam.y));
     let travel=(vpos-pos*(vdepth/depth))*scale*.005;
     let along=travel/max(length(travel),.000001);
     let stretch=min(.65,length(travel)/radius)*(1.-smoothstep(1.,2.,depth));
     offset+=along*dot(offset,along)*stretch;
   }
   let aspect=u.size.x/u.size.y;
   let clip=(pos*scale+offset*radius*2.)*vec2f(1.,aspect);
   let fade=1.-smoothstep(.25*span,.49*span,length(p));
   let alpha=select(min(1.,factor/(1.+.06*max(0.,depth)*(1.-min(1.,factor)))),.19,drop)*fade*smoothstep(.16,.45,depth)*(.56+.41*rand(r+9u))*(1.-.56*focus);
   return Vertex(vec4f(clip,0.,1.),corner,alpha);
 }
 @fragment fn fs(in:Vertex)->@location(0) vec4f {
   let a=in.alpha*(1.-smoothstep(.05,1.,length(in.xy)));
   return vec4f(vec3f(.89,.95,1.)*a,a);
 }`;
  const mod = dev.createShaderModule({ code });
  const blend = {
    srcFactor: "one",
    dstFactor: "one-minus-src-alpha",
    operation: "add",
  };
  const pipeline = dev.createRenderPipeline({
    layout: "auto",
    vertex: { module: mod, entryPoint: "vs" },
    fragment: {
      module: mod,
      entryPoint: "fs",
      targets: [{ format: fmt, blend: { color: blend, alpha: blend } }],
    },
  });
  const buffer = dev.createBuffer({
    size: 64,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const group = dev.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer } }],
  });
  let last = 0,
    time = 0,
    token = 0;
  let settling = 0;
  let shiftX = 0,
    shiftY = 0;
  function tick(now, target) {
    token = 0;
    const {
      amount,
      rain,
      x: east,
      y: north,
      solid,
      temperature,
    } = cameraWeather();
    const appearance = snowAppearance(temperature?.value, solid);
    if (
      !ready ||
      !show ||
      !air ||
      (amount < 0.001 && rain < 0.0003) ||
      scene.base + groundOffset + altitude >= 16000 ||
      (busy && !captureFrame) ||
      failed
    ) {
      layer.hidden = true;
      last = 0;
      return;
    }
    layer.hidden = false;
    // Adaptive varies the ray-traced width. Flakes stay at
    // display resolution throughout a gesture, including the final refinement.
    const w = target
      ? target.width
      : Math.min(
          2048,
          Math.max(1, Math.round(cv.clientWidth * devicePixelRatio)),
        );
    const height = target
      ? target.height
      : Math.max(
          1,
          Math.round((w * cv.clientHeight) / Math.max(1, cv.clientWidth)),
        );
    if (!target && (layer.width !== w || layer.height !== height)) {
      layer.width = w;
      layer.height = height;
    }
    if (!paused) {
      const dt = movieDelta ?? Math.min(0.08, (now - last) / 1000);
      time += dt;
      // Integrate speed so flying through a thermal gradient never moves
      // already visible flakes retroactively. Rain keeps its own clock.
      settling += dt * appearance.fall;
      shiftX += dt * east;
      shiftY += dt * north;
    }
    last = now;

    const distant = Math.min(
      120000,
      Math.round(390000 * amount * appearance.count),
    );
    const nearby = Math.round(3200 * Math.sqrt(distant / 120000));
    const drops = Math.min(30000, Math.round(rain * 95000));
    dev.queue.writeBuffer(
      buffer,
      0,
      new Float32Array([
        (home - az) * deg,
        pitch * deg,
        2 * Math.tan((fov * deg) / 2),
        settling,
        east,
        north,
        time,
        appearance.fall,
        w,
        height,
        distant,
        distant + nearby,
        shiftX,
        shiftY,
        appearance.scale,
        appearance.clusters,
      ]),
    );
    const cmd = dev.createCommandEncoder();
    const pass = cmd.beginRenderPass({
      colorAttachments: [
        {
          view: (target || context.getCurrentTexture()).createView(),
          loadOp: target ? "load" : "clear",
          clearValue: [0, 0, 0, 0],
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.draw(3, distant + nearby + drops);
    pass.end();
    dev.queue.submit([cmd.finish()]);
    if (!paused && !captureFrame) token = requestAnimationFrame(tick);
  }
  return (immediate = false, target) => {
    if (immediate === true) {
      if (token) cancelAnimationFrame(token);
      tick(performance.now(), target);
    } else if (!token) token = requestAnimationFrame(tick);
  };
}

function headingDegrees() {
  return Math.round(az) % 360;
}
function headingText() {
  const degrees = headingDegrees();
  const point = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ")[Math.round(az / 22.5) % 16];
  return degrees + "° " + point;
}
function tiltText() {
  const degrees = Math.round(pitch);
  return (degrees > 0 ? "+" : "") + degrees + "°";
}
function cameraCaption() {
  return (show || scene.global ? "" : "Terrain only · ") +
    headingText() + " · " + tiltText() +
    " · " + heightText(altitude) + " AGL · " + heightText(cameraMSL()) + " MSL";
}
function viewCredits(clip=false) {
  return (
      "Local Weather View by Neil Gordon  ·  " +
      (trees?.on ? "Canopy adapted from LINZ LiDAR CC BY 4.0 · WorldCover © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium · " : "") +
      (scene.global ? "Global · Clear sky" + ($("ifsCover").checked && !$("ifsCover").disabled ? " · Modified IFS © ECMWF 2026 CC BY 4.0" : "") : scene.km
        ? "WRF Neil Gordon · Modified ECMWF data © ECMWF 2026 CC BY 4.0"
        : scene.model === "amps" ? "NSF NCAR AMPS · Polar WRF · adapted" : scene.model === "hrrr" ? "NOAA · HRRR 3 km" : ["icon-nz", "icon-au"].includes(scene.model) ? "Modified DWD ICON · CC BY 4.0" : scene.model === "icon-eu" ? "Modified DWD ICON-EU" : "Source: MeteoSwiss · adapted ICON-CH1-EPS · CC BY 4.0") +
      (scene.preparedTerrain
        ? " · ©swisstopo / COP-DEM"
        : " · Terrain © Mapterhorn") +
      (lakeCredit ? " · " + lakeCredit : "") +
      (photo && movieCredit ? "  ·  " + movieCredit : "") +
      (city && (!blocks || blocks.loaded.size) && $("buildings").checked ? " · " + cityCredit : "") +
      ($("camsNote")?.textContent.startsWith("AOD") ? " · Modified Copernicus CAMS 2026 · CC BY 4.0" : "") +
      (scene.lightsOn?.() || (clip && $("artificialLights")?.checked)
        ? " · Lights adapted from NASA Earth Observatory Black Marble 2016 / VIIRS · Water © OpenStreetMap contributors / OpenMapTiles / OpenFreeMap" +
          (scene.lat< -33 && scene.lat> -48 && scene.lon>165 ? " · NZ streets © OpenStreetMap contributors" : "") : "") +
      (scene.night?.() ? " · Sky © NASA SVS / E. Wright · XHIP / D3 Celestial" : "") +
      " · localweatherview.neilgordon.me/about.html"
  );
}

if(scene.studyControls){
  $("book").addEventListener("click", () => {
    if (playing) stopPlay();
  });
  scene.camsPoint=camsPoint;
  scene.caseLabel=localOption;
  scene.studyControls(scene,()=>{
    if (!ready || busy || failed || loadingHour || seeking !== null)
      throw Error("Wait for the view to load.");
    return {show,drone:latched,url:viewLink(current(),Math.floor(fraction()*intervalMinutes+1e-8))};
  },async()=>{
    stopPlay();
    const canvas=document.createElement("canvas");
    canvas.width=480;
    canvas.height=Math.round(480*cv.clientHeight/cv.clientWidth);
    await render(canvas.width,canvas.height,false,image=>{
      canvas.getContext("2d").putImageData(image,0,0);
    });
    update();
    const image=await new Promise(ok=>canvas.toBlob(ok,"image/jpeg",0.8));
    if(!image)throw Error("Could not capture the view.");
    return image;
  });
}
const snapshot = $("snapshot");
if (snapshot) ($("savePhoto") || snapshot).onclick = async () => {
  if (!ready || busy || failed || loadingHour || seeking !== null)
    return globalThis.viewerUI.feedback("Wait for the view to load");
  snapshot.disabled = true;
  try {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = movieSize(cv.clientWidth, cv.clientHeight);
    const minutes = Math.floor(fraction() * intervalMinutes + 1e-8);
    const when = Date.parse(scene.times[h]) + minutes * 60000;
    const rows = scene.global ? [] : chart.readings();
    const photo = { ...scene, place: photoPlace(scene, flight) };
    const compose = movie(canvas, photo, rows, cameraCaption(), viewCredits(), true);
    const index = live ? steps.indexOf(current()) : h;
    const clock = $("clock").textContent;
    await render(canvas.width, canvas.height, false, image =>
      compose(image, null, index, when, clock));
    const blob = await encodePhoto(canvas, $("photoFormat")?.value);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = photo.place.replace(/[^a-z0-9._-]+/gi, "-") + "-" +
      new Date(when).toISOString().slice(0,16).replace(":", "") + (blob.type === "image/jpeg" ? "Z.jpg" : "Z.png");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    globalThis.viewerUI.feedback("Photo downloaded");
  } catch (error) {
    console.error(error);
    globalThis.viewerUI.feedback("Could not save photo");
  } finally {
    snapshot.disabled = false;
    update();
  }
};

// WRF uses a rolling cache to
// avoid keeping up to 163 weather volumes on the GPU at once.
$("record").onclick = async () => {
  if (!hosted || busy || !ready || loadingHour || seeking !== null) return;
  stopPlay();
  busy = true;
  scheduleForecast();
  const dialog = $("movieDialog"),
    status = $("movieStatus"),
    save = $("saveMovie"),
    cancel = $("cancelMovie"),
    canvas = $("movie");
  const originalLink = location.href;

  const originalFrame = frames.get(current());
  let wake, requesting=false, recording=false;
  async function stayAwake(){
    if(!recording || document.hidden || requesting || !navigator.wakeLock || (wake&&!wake.released))return;
    requesting=true;
    try {
      const lock=await navigator.wakeLock.request("screen");
      if(recording)wake=lock;
      else await lock.release();
    } catch {} finally {requesting=false}
  }
  const recordingId = generation;
  const old = [current(), elapsed, following];
  let cancelled = false,
    fixed,
    finish;
  cancel.onclick = () => {
    cancelled = true;
    dialog.close();
  };
  dialog.oncancel = () => {
    cancelled = true;
  };
  cancel.textContent = "Cancel";
  save.hidden = true;
  canvas.hidden = true;
  $("movieNote").textContent = "Keep this tab visible during recording.";
  $("shareMovie").hidden = true;
  $("shareNote").hidden = true;
  function check() {
    if (cancelled) throw Error("Cancelled");
    if (failed || document.hidden)
      throw Error("Recording interrupted. Keep this tab visible and retry.");
  }
  try {
    const {
      encoder,
      chooseRange,
      videoConfig,
      fixedEncoder,
      fps,
    } = await import("./movie.js?v=2b0892cee3cb");
    const supportsFixed = !!(await videoConfig(
      ...movieSize(cv.clientWidth, cv.clientHeight),
    ));
    if (!supportsFixed && (!window.MediaRecorder || !canvas.captureStream))
      throw Error("Recording unavailable. Try desktop Chrome.");
    const clip = await chooseRange(
      dialog,
      origin,
      intervalMinutes,
      endMinute,
      bar.valueAsNumber,
      $("smooth").checked,
      playbackSpeed(),
      { zone: scene.zone, time: formatTime, zoneAt },
      supportsFixed,
    );
    if (!clip) return;
    recording=true;
    document.addEventListener("visibilitychange",stayAwake);
    stayAwake();
    const requested = performance.now();
    const [from, to, speed = playbackSpeed(), high] = clip;
    if (!Number.isFinite(speed) || speed <= 0)
      throw Error("Choose a positive recording speed.");
    const seconds = (speed * intervalMinutes) / 60;
    const viewport = [cv.clientWidth, cv.clientHeight];
    const startIndex = Math.floor(from / intervalMinutes),
      endIndex = Math.ceil(to / intervalMinutes);
    $("movieNote").textContent = "Keep this tab visible during recording.";
    while (running) await raf();
    [canvas.width, canvas.height] = movieSize(...viewport);
    if (wrfBuffer) {
      await downloadRange(
        steps[startIndex],
        steps[endIndex],
        () => !cancelled && busy && recordingId === generation,
        (i, n) => {
          status.textContent = "Downloading weather " + i + " / " + n;
        },
      );
      check();
    }
    const preload = steps.slice(
      startIndex,
      Math.min(
        endIndex + 1,
        scene.km ? startIndex + aheadSteps() + 1 :
          iconBuffer && !fullLoad?.checked ? startIndex + (models ? 3 : 5) : steps.length,
      ),
    );
    for (const [i, k] of preload.entries()) {
      check();
      status.textContent =
        "Preparing forecast " + (i + 1) + " / " + preload.length;
      await getFrame(k);
    }
    status.textContent = "Preparing landscape…";
    while (controller) {
      check();
      await new Promise((r) => setTimeout(r, 100));
    }
    check();
    await surfaceReady;
    check();
    const rows = scene.global ? [] : chart.readings();
    if(scene.global) await scene.coverReady;
    const caption = cameraCaption(), credits = viewCredits(true);
    // The viewpoint stays fixed while the forecast plays through the clip.
    const coordinates = coordinateLabel(scene, flight);
    const label = photoPlace(scene, flight);
    const place = /^coordinates$/i.test(label.trim()) ? coordinates : label;
    const compose = movie(canvas, { ...scene, place, coordinates }, rows, caption, credits);
    canvas.hidden = false;
    let index = 0,
      when = origin,
      clock = "",
      loaded = -1;
    captureFrame = image => compose(image, null, index, when, clock);
    const drawMovie = () => render(canvas.width, canvas.height, false);
    // Keep the standard real-time recorder and still capture synchronous.
    let pendingCopy;
    if(high)captureFrame.slots=[{},{}];
    async function writeCopy(copy){
      const {image,error}=await copy.reading;
      if(error)throw error;
      check();
      compose(image,null,copy.index,copy.when,copy.clock);
      await fixed.add(copy.number,check);
    }
    const duration = ((to - from) * seconds) / intervalMinutes;
    const count = Math.max(2, Math.round(duration * fps));
    let frameIndex = 0;
    if (high) fixed = await fixedEncoder(canvas, count);
    const started = performance.now();
    let start;
    do {
      check();
      const t = high
        ? frameIndex === count - 1
          ? duration
          : (duration * frameIndex) / (count - 1)
        : start === undefined
          ? 0
          : Math.min(duration, (performance.now() - start) / 1000);
      const minute =
        t >= duration ? to : from + (t * intervalMinutes) / seconds;
      const i = Math.floor(minute / intervalMinutes);
      if (i !== loaded) {
        const next = i < endIndex ? steps[i + 1] : null;
        const buffering =
          !frames.has(steps[i]) || (next != null && (!frames.has(next) || transitionSteps(next).some(k => !frames.has(k))));
        const before = performance.now();
        if (buffering && finish) finish.pause();
        const frame = await getFrame(steps[i]);
        check();
        if (current() !== steps[i]) selectFrame(steps[i], frame);
        following = next == null ? null : await transition(next);
        check();
        if (buffering && finish) {
          start += performance.now() - before;
          finish.resume();
        }
        if (scene.km && next != null)
          bufferAhead(next, recordingId, steps[endIndex]).catch(() => {});
        else if (iconBuffer && next != null && !fullLoad?.checked) {
          // Keep one frame beyond the interpolation pair and its neighbours.
          const ahead = i + (models ? 2 : 3);
          if (ahead <= endIndex) getFrame(steps[ahead]).catch(()=>{});
        }
        loaded = i;
      }
      index = i;
      elapsed = following ? minute / intervalMinutes - i : 0;
      when =
        origin +
        ($("smooth").checked ? Math.floor(minute) : i * intervalMinutes) *
          60000;
      clock = formatTime(when) + " " + zoneAt(when);
      status.textContent =
        "Recording " + clock + " · " + Math.round((t / duration) * 100) + "%";
      if (high) {
        movieDelta = frameIndex ? 1 / fps : 0;
        status.textContent =
          "Rendering " +
          clock +
          " · " +
          Math.floor((100 * frameIndex) / count) +
          "%";
        if (frameIndex % fps === 0 && frameIndex > 0) {
          const remain = Math.ceil(
            (((performance.now() - started) / 1000) * (count - frameIndex)) /
              frameIndex,
          );
          $("movieNote").textContent =
            "30 fps · About " +
            (remain >= 60 ? Math.ceil(remain / 60) + " min" : remain + " sec") +
            " remaining. Keep this tab visible.";
        }
      }
      if(high)captureFrame.number=frameIndex;
      await drawMovie();
      if (high) {
        if(pendingCopy)await writeCopy(pendingCopy);
        pendingCopy={reading:captureFrame.reading,index,when,clock,number:frameIndex++};
        if (frameIndex === count) {await writeCopy(pendingCopy);break}
        if (frameIndex % 6 === 0) await new Promise((r) => setTimeout(r, 0));
        continue;
      }
      if (!finish) {
        finish = encoder(canvas);
        // captureStream starts on the first subsequent canvas update.
        await drawMovie();
        await new Promise((resolve) => setTimeout(resolve, 180));
        start = performance.now();
      }
      if (t >= duration) break;
      await new Promise((resolve) =>
        setTimeout(
          resolve,
          Math.max(0, 1000 / 24 - (performance.now() - start - t * 1000)),
        ),
      );
    } while (!cancelled);
    check();
    let blob;
    if (high) {
      status.textContent = "Finishing MP4…";
      blob = await fixed.finish();
    } else {
      // Submit a second copy so the last valid time remains visible in the file.
      await new Promise((r) => setTimeout(r, 350));
      await drawMovie();
      await new Promise((r) => setTimeout(r, 80));
      const done = finish;
      finish = null;
      blob = await done();
    }
    blob = await creditVideo(blob);
    check();
    const finished = performance.now();
    const previousURL = movieURL;
    movieURL = URL.createObjectURL(blob);
    if (previousURL) URL.revokeObjectURL(previousURL);
    save.href = movieURL;
    save.download =
      place.replace(/[^a-z0-9._-]+/gi, "-") +
      "-" +
      scene.run.slice(0, 10) +
      (blob.type.includes("mp4") ? ".mp4" : ".webm");
    const details =
      canvas.width +
      " × " +
      canvas.height +
      " · " +
      (blob.size / 1e6).toFixed(1) +
      " MB · " +
      blob.type.split("/")[1].toUpperCase() +
      (high ? " · 30 fps · " + count + " frames · " +
        ((started-requested)/1000).toFixed(1) + " s setup · " +
        ((finished-started)/1000).toFixed(1) + " s render and encode" : "");
    const share = $("shareMovie"),
      note = $("shareNote");
    // Test the actual encoded file. Some devices can share links but not videos.
    let payload;
    try {
      const files = [new File([blob], save.download, { type: blob.type })];
      if (navigator.share && navigator.canShare?.({ files }))
        payload = { files };
    } catch {
      // A direct download remains available without native file sharing.
    }
    share.onclick = async () => {
      note.hidden = true;
      try {
        await navigator.share(payload);
      } catch (error) {
        if (error.name !== "AbortError") {
          note.textContent =
            "Sharing unavailable. Tap Save video to download the file.";
          note.hidden = false;
        }
      }
    };
    function showResult() {
      save.hidden = false;
      share.hidden = !payload;
      note.hidden = true;
      status.textContent = "Video ready";
      $("movieNote").textContent = details;
      dialog.scrollTop = 0;
    }
    showResult();
    const last = $("lastMovie");
    last.hidden = false;
    last.onclick = () => {
      if (busy) return;
      // The canvas may have been reused by a cancelled recording.
      canvas.hidden = true;
      cancel.textContent = "Close";
      cancel.onclick = () => dialog.close();
      dialog.oncancel = null;
      showResult();
      dialog.showModal();
      dialog.scrollTop = 0;
    };
  } catch (e) {
    if (!cancelled && !dialog.open) dialog.showModal();
    status.textContent = e.message;
    $("movieNote").textContent = "Close to return to the viewer.";
  } finally {
    recording=false;
    document.removeEventListener("visibilitychange",stayAwake);
    wake?.release().catch(()=>{});
    captureFrame?.texture?.destroy();
    captureFrame?.buffer?.destroy();
    for(const slot of captureFrame?.slots||[])slot.buffer?.destroy();
    captureFrame = null;
    movieDelta = null;
    fixed?.close();
    if (finish) await finish().catch(() => {});
    cancel.textContent = "Close";
    generation++;
    frames.set(old[0], originalFrame);
    selectFrame(old[0], originalFrame);
    elapsed = old[1];
    following = old[2];
    history.replaceState(history.state, "", originalLink);
    busy = false;
    update();
  }
};
