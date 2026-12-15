const hosted = document.body.hasAttribute("data-hosted");
const $ = (id) => document.getElementById(id);
const world = hosted && new URLSearchParams(location.search).get("global")==="1";
let refreshGlobal, clockTools;
const requested = +new URL(location.href).searchParams.get("nz");
const nz = !world && hosted && [1, 5].includes(requested) ? requested : 0;
const paired = hosted && !nz && new URLSearchParams(location.search).get("pair")==="1";
const eu = hosted && !nz && !paired && new URLSearchParams(location.search).get("icon") === "eu";
const modelKey = nz || (paired ? "pair" : eu ? "eu" : "");
const sources = hosted ? import("./icon.js") : null;
const iconData = !world && hosted && !nz ? sources.then(({iconRuns,pairedRuns})=>paired ? pairedRuns() : iconRuns(eu ? "eu" : "ch")) : null;
const nzRoot = nz
  ? import("./nz.js").then((m) => m.dataset()).then((d) => d.base + nz + "/")
  : null;
const inside = (lat, lon) =>
  world ? Math.abs(lat)<=85 && Math.abs(lon)<=180 :
  nz
    ? lat >= -49 && lat <= -33 && lon >= 165 && lon <= 180
    : eu ? lat >= 24 && lat <= 72 && lon >= -26 && lon <= 65
    : lat >= 42 && lat <= 51 && lon >= -1 && lon <= 18;
const sites =
  nz === 1
    ? [
        ["Ōtaki", -40.756, 175.15, 95],
        ["Wellington", -41.29, 174.78, 48],
        ["Paraparaumu", -40.917, 175.006, 305],
        ["Masterton", -40.95, 175.66, 285],
      ]
    : nz === 5
      ? [
          ["Aoraki · valley view", -43.735, 170.096, 12],
          ["Auckland", -36.85, 174.764, 8],
          ["Queenstown", -45.033, 168.66, 100],
          ["Christchurch", -43.53, 172.63, 158],
          ["Dunedin", -45.87416, 170.50362, 107],
        ]
      : [
          ["Grindelwald", 46.624, 8.041, 208],
          ["Zermatt", 46.0195, 7.7484, 235],
          ["Chamonix", 45.92375, 6.86933, 180],
        ];
if (hosted) {
  if (!nz) sites.push(["Paris · Trocadéro", 48.86255, 2.288, 135]);
  document.querySelector('[data-site="3"]').hidden = false;
}
if (hosted) {
  const nav = document.createElement("p");
  for (const [km, label] of [
    [0, "ICON-CH1"],
    [1, "Cook Strait 1 km"],
    [5, "NZ 5 km"],
  ]) {
    const item = document.createElement(km === nz && !eu && !paired ? "strong" : "a");
    if (km !== nz || eu || paired) item.href = km ? "?nz=" + km : "./";
    item.textContent = label;
    if (nav.childNodes.length) nav.append("  ·  ");
    nav.append(item);
  }
  sources.then(({roots})=>{
    if (!roots.eu) return;
    const item = document.createElement(eu ? "strong" : "a");
    if (!eu) item.href = "?icon=eu";
    item.textContent = "ICON-EU";
    nav.firstChild.after(" · ", item);
    if (roots.ch) {
      const link = document.createElement(paired ? "strong" : "a");
      if (!paired) link.href="?pair=1";
      link.textContent="Compare ICON models";
      item.after(" · ", link);
    }
  });
  if(world) {
    sites.splice(0,sites.length,
      ["New York City",40.705,-74.013,25],["Geneva",46.2053,6.147,199],
      ["Wellington",-41.284,174.782,250],["Auckland",-36.842,174.765,188],
      ["London",51.5068,-.078,320],["Canary Wharf",51.506,-.034,110],
      ["Singapore",1.2901,103.857,219],["Rome",41.890,12.493,305],
      ["Harbour Bridge",-36.8357,174.760,298],["Sky Tower",-36.8413,174.7654,201],["Jet d’Eau",46.204,6.152,39],
      ["Giza pyramids",29.9747,31.1445,281],["Great Sphinx",29.97572,31.13824,230],["Cairo",30.0444,31.2357,281]);
    while ($("shortcuts").children.length < sites.length) {
      const button=document.createElement("button");
      button.dataset.site=String($("shortcuts").children.length);
      $("shortcuts").append(button);
    }
    for(const b of document.querySelectorAll("[data-site]")) b.textContent=sites[b.dataset.site][0];
    const first=document.createElement("a");
    first.href="./";first.textContent=nav.firstChild.textContent;nav.firstChild.replaceWith(first);
  }
  const globalLink=document.createElement(world?"strong":"a");
  globalLink.textContent="Global";
  if(!world) globalLink.href="?global=1";
  nav.append(" · ",globalLink);
  document.querySelector("h1").before(nav);
  if (paired) {
    document.querySelector("h1").textContent="Compare ICON models";
    document.querySelector("h1+p").textContent="Choose a viewpoint inside ICON-CH1 coverage. Switch between 1 km and 6.5 km during flight.";
    document.querySelector("footer").prepend("Modified DWD ICON-EU · ");
  }
  if (eu) {
    $("extent").textContent = "ICON-EU coverage ↗";
    document.querySelector("section small").textContent = "DWD ICON-EU · 6.5 km · Hourly forecasts. Rain and snow rates are for the surface only.";
    document.querySelector("footer").textContent = "Modified DWD ICON-EU · Terrain © Mapterhorn · Place search by Open-Meteo / GeoNames and geo.admin.ch";
  }
}
if (nz === 5) {
  const button = document.createElement("button");
  button.dataset.site = "4";
  $("shortcuts").append(button);
}
if (nz) {
  document.querySelector("h1+p").textContent =
    "Click inside the outline or search for a place. LINZ aerial imagery loads automatically where available.";
  $("extent").textContent = "WRF coverage ↗";
  $("query").placeholder = nz === 1 ? "Ōtaki or −40.756, 175.15" : "Queenstown";
  document.querySelector('label[for="step"]').textContent =
    "Forecast · New Zealand time";
  document.querySelector("section small").textContent =
    "WRF · up to 54 hours · 20-minute steps · WebGPU required. Terrain and forecast load on demand.";
  document.querySelector("footer").innerHTML =
    "WRF by Neil Gordon · Modified ECMWF data © ECMWF 2026 · CC BY 4.0 · Terrain © Mapterhorn · Place search by Open-Meteo / GeoNames";
  for (const b of document.querySelectorAll("[data-site]"))
    b.textContent = sites[b.dataset.site][0];
}
const map = L.map("map", {
  worldCopyJump:world,
  minZoom: world ? 1 : eu ? 2 : 5,
  maxZoom: 17,
  maxBounds: world ? undefined : nz
    ? [
        [-51, 161],
        [-30, 185],
      ]
    : eu ? [[15,-40],[80,80]] : [
        [36, -10],
        [57, 27],
      ],
});
const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution:
    '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
tiles.on("tileerror", () => {
  $("hint").textContent = "Map unavailable · use search or coordinates";
});
const dot = L.circleMarker([0, 0], {
  radius: 8,
  weight: 3,
  color: "white",
  fillColor: "#10293d",
  fillOpacity: 1,
  interactive: false,
}).addTo(map);
const cone = L.polygon([], {
  color: "#007289",
  fillOpacity: 0.22,
  weight: 2,
  className: "viewCone",
}).addTo(map);
let pin,
  aiming = false,
  area,
  runs = [],
  loading = false;
const saved = JSON.parse(
  sessionStorage.getItem("viewpoint" + (world ? "global" : modelKey)) || "null",
);
async function api(path, init) {
  const r = await fetch(path, init);
  if (!r.headers.get("content-type")?.includes("application/json"))
    throw Error("Local server unavailable");
  const x = await r.json();
  if (!r.ok || x.error) throw Error(x.error || "Request failed");
  return x;
}
const message = (s) => ($("status").textContent = s);
function aim(flag) {
  aiming = flag;
  $("aim").setAttribute("aria-pressed", flag);
  $("aim").textContent = flag ? "Cancel" : "Aim on map";
  $("hint").textContent = flag
    ? "Click the direction to look"
    : matchMedia("(pointer: coarse)").matches
      ? "Tap to place · Hold and drag cone to aim"
      : "Click to place · Drag cone to aim";
}
function draw() {
  const br = +$("bearing").value,
    angle = (br * Math.PI) / 180;
  $("angle").textContent =
    br +
    "° " +
    "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ")[Math.round(br / 22.5) % 16];
  // Keep a usable grab area even at country and world zoom.
  const centre = map.latLngToLayerPoint(pin);
  const metresPerPixel = map.distance(pin, map.layerPointToLatLng(centre.add([100, 0]))) / 100;
  const radius = Math.max(56, Math.min(map.getSize().x * .22, 8000 / metresPerPixel));
  const arc = [pin];
  for (let i = -33; i <= 33; i += 3) {
    const a = angle + (i * Math.PI) / 180;
    arc.push(map.layerPointToLatLng(centre.add([radius * Math.sin(a), -radius * Math.cos(a)])));
  }
  cone.setLatLngs(arc);
  dot.bringToFront();
}
const queryBox = $("query"),
  list = $("results"),
  note = $("search-note");
let delay,
  pending,
  active = -1;
function closeSuggestions() {
  clearTimeout(delay);
  pending?.abort();
  pending = null;
  active = -1;
  queryBox.removeAttribute("aria-activedescendant");
  queryBox.setAttribute("aria-expanded", "false");
  list.replaceChildren();
  list.hidden = note.hidden = true;
}
let webcam, archiveRequest = 0;
if (hosted && !world && !nz && !eu && !paired) {
  $("shortcuts").insertAdjacentHTML("afterend",
    '<label for="webcam">Swiss webcams</label><select id="webcam"><option value="">Choose a camera…</option></select>');
  $("step").insertAdjacentHTML("afterend",
    '<div id="archivePicker" hidden><label for="archiveFrame">Webcam archive · sets exact local time</label><select id="archiveFrame"></select></div>');
  const catalog = import("./webcam.js");
  catalog.then(({cameras})=>{
    for (const camera of cameras) $("webcam").add(new Option(camera.title,camera.id));
  });
  $("webcam").onchange = async () => {
    if (!$("webcam").value) return clearCamera();
    const module = await catalog;
    if (!$("webcam").value) return;
    const c = module.cameras.find(item=>item.id===$("webcam").value);
    choose(c.title,c.lat,c.lon,c.bearing);
    webcam = {...module,camera:c};
    $("webcam").value = c.id;
    $("bearing").step = "0.1";
    $("bearing").value = c.bearing;
    $("coords").textContent += " · " + (c.estimated ? "≈" : "") + c.msl + " m MSL";
    draw();
    loadArchive();
  };
  $("archiveFrame").onchange = () => {
    const t = +$("archiveFrame").value;
    if (t) $("step").value = Math.floor((t-time($("run").value))/3600000);
  };
  $("step").onchange = () => { $("archiveFrame").value = ""; };
}
function clearCamera() {
  if (!$("webcam")) return;
  archiveRequest++;
  webcam = null;
  $("webcam").value = "";
  $("bearing").step = "1";
  $("archivePicker").hidden = true;
  $("coords").textContent = $("coords").textContent.split(" · ")[0];
  draw();
}
async function loadArchive() {
  const r = runs.find(r=>r.run===$("run").value);
  if (!webcam || !r) return;
  const id = ++archiveRequest, select = $("archiveFrame");
  $("archivePicker").hidden = false;
  select.replaceChildren(new Option("Checking Roundshot…",""));
  const step = $("step").value;
  try {
    const frames = await webcam.archive(time(r.run,r.steps[0]),time(r.run,r.steps.at(-1)),webcam.camera);
    if (id!==archiveRequest) return;
    webcam.fillFrames(select,frames);
    select.prepend(new Option(frames.length ? "Follow forecast time" : "No images during this run",""));
    const light = frames.filter(f=>new Date(f.t).getUTCHours()>=8 && new Date(f.t).getUTCHours()<15);
    select.value = step===$("step").value ? (light.at(-1) ?? frames.at(-1))?.t ?? "" : "";
    select.onchange();
  } catch {
    if (id===archiveRequest) select.replaceChildren(new Option("Archive unavailable",""));
  }
}
function choose(name, lat, lon, br, zoom = true) {
  closeSuggestions();
  if (!inside(lat, lon))
    return message(world ? "Choose a point between 85°S and 85°N." : "Outside model coverage. See the coverage outline.");
  if ($("webcam")?.value) clearCamera();
  pin = L.latLng(+lat.toFixed(5), +lon.toFixed(5));
  if (br !== undefined) $("bearing").value = br;
  $("place").textContent = name;
  refreshGlobal?.();
  if (clockTools && runs.length) {
    const selected = $("step").value;
    hours();
    $("step").value = selected;
  }
  $("coords").textContent = pin.lat.toFixed(5) + ", " + pin.lng.toFixed(5);
  $("query").value = "";
  dot.setLatLng(pin);
  if (zoom) map.setView(pin, 11, { animate: false });
  aim(false);
  draw();
  if (!loading) message("");
}
if (saved) {
  choose(saved.name, saved.lat, saved.lon, saved.bearing);
} else { choose(...sites[0]); if(world) map.fitWorld(); }
// Keep the grab offset so picking up either edge doesn't snap the cone.
const wedge = cone.getElement();
let grab, suppressClick = false;
function pointerBearing(e) {
  const d = map.mouseEventToLayerPoint(e).subtract(map.latLngToLayerPoint(pin));
  return Math.hypot(d.x,d.y) < 10 ? null : Math.atan2(d.x,-d.y) * 180 / Math.PI;
}
function releaseCone() {
  if (!grab) return;
  clearTimeout(grab.timer);
  if (grab.restorePan) map.dragging.enable();
  wedge.classList.remove("turning");
  if (wedge.hasPointerCapture(grab.id)) wedge.releasePointerCapture(grab.id);
  grab = null;
}
$("map").addEventListener("pointerdown", e => {
  suppressClick = false;
  if (grab) { releaseCone(); return; }
  if (e.target !== wedge || !e.isPrimary || e.button !== 0 || aiming) return;
  const start = pointerBearing(e);
  if (start === null) return;
  grab = {id:e.pointerId, x:e.clientX, y:e.clientY, offset:+$("bearing").value-start};
  function engage() {
    grab.restorePan = map.dragging.enabled();
    map.dragging.disable();
    wedge.setPointerCapture(grab.id);
    wedge.classList.add("turning");
    grab.active = true;
  }
  if (e.pointerType === "touch") grab.timer = setTimeout(engage, 280);
  else engage();
}, true);
window.addEventListener("pointermove", e => {
  if (grab?.id !== e.pointerId) return;
  const distance = Math.hypot(e.clientX-grab.x, e.clientY-grab.y);
  if (!grab.active) {
    if (distance > 4) releaseCone(); // an ordinary one-finger pan
    return;
  }
  if (!suppressClick && distance < 3) return;
  suppressClick = true;
  const angle = pointerBearing(e);
  if (angle === null) return;
  $("bearing").value = (Math.round(angle + grab.offset) + 360) % 360;
  draw();
});
for (const type of ["pointerup","pointercancel","lostpointercapture"])
  window.addEventListener(type, e => {
    if (grab?.id === e.pointerId) releaseCone();
  });
window.addEventListener("blur", releaseCone);
wedge.addEventListener("contextmenu", e => e.preventDefault());
$("map").addEventListener("click", e => {
  if (suppressClick) {
    e.stopImmediatePropagation();
    suppressClick = false;
  }
}, true);
map.on("zoomend resize", draw);
$("bearing").oninput = draw;
$("aim").onclick = () => aim(!aiming);
map.on("click", ({ latlng: t }) => {
  if (world) t=t.wrap();
  if (!aiming) return choose("Map point", t.lat, t.lng, undefined, false);
  $("bearing").value =
    (Math.round(
      (Math.atan2(
        (t.lng - pin.lng) * Math.cos((pin.lat * Math.PI) / 180),
        t.lat - pin.lat,
      ) *
        180) /
        Math.PI,
    ) +
      360) %
    360;
  aim(false);
  draw();
});
$("extent").onclick = () => world ? map.fitWorld() :
  map.fitBounds(
    area?.getBounds() || [
      [42, -1],
      [51, 18],
    ],
  );
async function outline() {
  if (eu) return api((await iconData)[0].base + "area.json");
  if (!nz) return api("area.json");
  const base = await nzRoot;
  const { nx, ny } = await api(base + "manifest.json");
  const response = await fetch(base + "grid.bin");
  const data = new Float32Array(
    await new Response(
      response.body.pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer(),
  );
  const pt = (x, y) => [
    data[x + y * nx],
    (data[nx * ny + x + y * nx] + 360) % 360,
  ];
  const xs = Array.from({ length: nx }, (_, x) => x),
    ys = Array.from({ length: ny }, (_, y) => y);
  return [
    ...xs.map((x) => pt(x, 0)),
    ...ys.map((y) => pt(nx - 1, y)),
    ...xs.reverse().map((x) => pt(x, ny - 1)),
    ...ys.reverse().map((y) => pt(0, y)),
  ];
}
if(!world) outline().then((a) => {
  area = L.polygon(a, {
    interactive: false,
    fill: false,
    color: "#125671",
    weight: 3,
    dashArray: "6 5",
  }).addTo(map);
  if (eu && !saved) map.fitBounds(area.getBounds());
}).catch(()=>message("Coverage outline unavailable."));
for (const b of document.querySelectorAll("[data-site]"))
  b.onclick = () => choose(...sites[b.dataset.site]);
function highlight(index) {
  const options = list.children;
  if (!options.length) return;
  if (active >= 0) options[active].setAttribute("aria-selected", "false");
  active = (index + options.length) % options.length;
  const option = options[active];
  option.setAttribute("aria-selected", "true");
  queryBox.setAttribute("aria-activedescendant", option.id);
  option.scrollIntoView({ block: "nearest" });
}
const fold = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
// The base map omits many summits. The catalogues are sorted by landmark
// priority then elevation, so less prominent names yield space as we zoom out.
let peaks = [];
const peakKey = (s) =>
  fold(s)
    .replace(/\bmt\.?\s+/g, "mount ")
    .replace(/\s*\/\s*/g, " ");
if (hosted) {
  const labels = L.layerGroup();
  const pane = map.createPane("summits");
  pane.style.zIndex = 390;
  pane.style.pointerEvents = "none";
  const pen = document.createElement("canvas").getContext("2d");
  pen.font = "bold 12px system-ui";
  function drawPeaks() {
    labels.clearLayers();
    if (!map.hasLayer(labels)) return;
    const z = map.getZoom(),
      bounds = map.getBounds(),
      size = map.getSize();
    const boxes = [];
    const gap = z < 9 ? 65 : z < 12 ? 36 : 16;
    for (const [name, lat, lon] of peaks) {
      if (!bounds.contains([lat, lon])) continue;
      const { x, y } = map.latLngToContainerPoint([lat, lon]);
      const half = pen.measureText(name).width / 2 + 5;
      if (x < half || x > size.x - half || y < 10 || y > size.y - 30) continue;
      if (
        boxes.some(
          (b) =>
            Math.abs(x - b.x) < half + b.half + gap / 2 &&
            Math.abs(y - b.y) < 30 + gap,
        )
      )
        continue;
      boxes.push({ x, y, half });
      const title = document.createElement("span");
      title.textContent = name;
      L.marker([lat, lon], {
        pane: "summits",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "summit",
          html: title,
          iconSize: [2 * half, 30],
          iconAnchor: [half, 6],
        }),
      }).addTo(labels);
    }
  }
  api(nz ? "peaks-nz.json" : "peaks-eu.json")
    .then((rows) => {
      peaks = rows.map(([name, y, x]) => [
        name,
        y,
        x,
        peakKey(name) +
          (name === "Taranaki Maunga"
            ? " mount taranaki mount egmont"
            : name === "Matterhorn"
              ? " cervino cervin"
              : ""),
      ]);
      labels.addTo(map);
      map.attributionControl.addAttribution(
        'Peaks © <a href="https://www.geonames.org/">GeoNames</a>',
      );
      map.on("moveend resize", drawPeaks);
      drawPeaks();
      if (queryBox.value.trim() && document.activeElement === queryBox)
        searchPlaces();
    })
    .catch(() => {}); // Catalogue failure leaves the base map and online search available.
}

function offer(row) {
  const option = document.createElement("button");
  option.type = "button";
  option.id = "place-" + list.children.length;
  option.tabIndex = -1;
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", "false");
  option.textContent = row[0].replace(/,(?=\S)/g, ", ");
  option.onmousedown = (e) => e.preventDefault();
  option.onclick = () => choose(row[0].replace(/^▲ /, ""), ...row.slice(1));
  list.append(option);
  note.hidden = true;
  list.hidden = false;
  queryBox.setAttribute("aria-expanded", "true");
}
function searchPlaces(submit = false) {
  closeSuggestions();
  const q = queryBox.value.trim();
  const coords = q.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (coords) {
    if (submit) choose("Coordinates", +coords[1], +coords[2]);
    return;
  }
  if (q.length < 2 || /^[\d.,+\s-]+$/.test(q)) {
    if (submit)
      message("Enter at least two letters or a latitude and longitude.");
    return;
  }
  const prefix = fold(q);
  const presets = sites.filter((row) => fold(row[0]).startsWith(prefix));
  const summitFirst = nz === 5 && presets.includes(sites[0]);
  if (!summitFirst) for (const row of presets) offer(row);
  const key = peakKey(q);
  if (key.length >= 3) {
    let n = 0;
    for (const [name, y, x, search] of peaks) {
      if (
        !search.includes(key) ||
        (nz === 1 && area && !area.getBounds().contains([y, x]))
      )
        continue;
      offer(["▲ " + name, y, x]);
      if (++n === 3) break;
    }
  }
  if (summitFirst) for (const row of presets) offer(row);
  const controller = (pending = new AbortController());
  const { signal } = controller;
  delay = setTimeout(
    async () => {
      note.hidden = !!list.children.length;
      note.textContent = "Searching…";
      try {
        const rows = await (hosted
          ? publicSearch(q, signal)
          : api("/search?q=" + encodeURIComponent(q), { signal }));
        if (signal.aborted) return;
        const rank = ([name]) =>
          fold(name).startsWith(prefix)
            ? 0
            : fold(name).includes(prefix)
              ? 1
              : 2;
        for (const row of rows.sort((a, b) => rank(a) - rank(b))) offer(row);
        if (!list.children.length)
          note.textContent = "No matching place found.";
      } catch (e) {
        if (!signal.aborted) note.textContent = e.message;
      }
    },
    submit ? 0 : 260,
  );
}
queryBox.onfocus = () => {
  if (queryBox.value.trim()) searchPlaces();
};
queryBox.oninput = (e) => {
  if (e.isComposing) closeSuggestions();
  else searchPlaces();
};
queryBox.onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    e.preventDefault();
    closeSuggestions();
  } else if (["ArrowUp", "ArrowDown"].includes(e.key) && list.children.length) {
    e.preventDefault();
    highlight(
      e.key === "ArrowDown" ? active + 1 : active < 0 ? -1 : active - 1,
    );
  } else if (e.key === "Enter" && active >= 0) {
    e.preventDefault();
    list.children[active].click();
  }
};
$("lookup").onsubmit = (e) => {
  e.preventDefault();
  searchPlaces(true);
};
document.addEventListener("pointerdown", (e) => {
  if (!$("lookup").contains(e.target)) closeSuggestions();
});
$("lookup").onfocusout = (e) => {
  if (!$("lookup").contains(e.relatedTarget)) closeSuggestions();
};
function time(run, k = 0) {
  return Date.UTC(
    +run.slice(0, 4),
    +run.slice(4, 6) - 1,
    +run.slice(6, 8),
    +run.slice(8),
    k * (runs.find(r=>r.run===run)?.minutes || 60),
  );
}
function hourLabel() {
  if (clockTools) return clockTools.localClock(clockTools.zone(pin.lat, pin.lng)).option;
  return new Intl.DateTimeFormat("en-GB", {
    weekday:"short", day:"numeric", month:"short", hour:"2-digit", minute:"2-digit",
    timeZone:"Europe/Zurich", timeZoneName:"short",
  }).format;
}
function hours() {
  const format = hourLabel();
  const r = runs.find((r) => r.run === $("run").value);
  $("step").replaceChildren();
  for (const k of r.steps)
    $("step").add(new Option(format(time(r.run, k)), k));
  const day = new Date(time(r.run));
  day.setUTCHours(10);
  const target = hosted
    ? paired && r.preview ? time(r.run, r.steps[0]) : nz || r.run !== "2026121300"
      ? Math.min(Date.now(), time(r.run, r.steps.at(-1)))
      : time(r.run, 8)
    : Math.max(Date.now(), day.getTime());
  $("step").value = r.steps.find((k) => time(r.run, k) >= target) ?? r.steps[0];
  if (saved?.run === r.run) {
    const step=Math.floor(saved.step*(saved.spacing || (nz===1?20:60))/(r.minutes || 60));
    if(r.steps.includes(step)) $("step").value=step;
  }
  loadArchive();
}
$("run").onchange = hours;
async function refresh() {
  try {
    if (hosted) {
      clockTools = await import("./global.js");
      document.querySelector('label[for="step"]').textContent = "Forecast · Local time at viewpoint";
    }
    runs = hosted
      ? nz ? [await api((await nzRoot) + "manifest.json")] : await iconData
      : await api("/runs");
    if (!runs.length) throw Error("No complete run found. Reload to retry.");
    $("run").replaceChildren();
    runs.forEach(({ run }, i) =>
      $("run").add(
        new Option(
          new Date(time(run)).toISOString().slice(0, 13).replace("T", " ") +
            ":00" +
            (paired && runs[i].preview ? " · preview" : hosted && !nz && !eu && run === "2026121300" ? " · demo archive" : i ? "" : " · latest"),
          run,
        ),
      ),
    );
    if (hosted && !nz) {
      const requested = new URLSearchParams(location.search).get("cycle");
      if (runs.some(m=>m.run===requested)) $("run").value=requested;
      if (paired) {
        document.querySelector("section small").textContent = runs[0].preview
          ? "Preview while the full runs load. Reopen this map later for the full comparison."
          : "Only shared forecast hours are shown. Times are local to the viewpoint.";
      } else if (!eu && (await sources).roots.ch) {
        document.querySelector("section small").textContent = runs[0].run === "2026121300"
          ? "Showing the demonstration archive. No recent run is available."
          : "Choose a recent forecast or the 13 December 2026 demonstration archive.";
      }
    }
    hours();
    $("go").disabled = false;
  } catch (e) {
    message(e.message);
    $("run").replaceChildren(new Option("Unavailable"));
  }
}
if(world) {
  const build=new URL(document.querySelector('script[src*="selector"]').src).searchParams.get("v");
  import("./global.js").then(({picker})=>{
    refreshGlobal=picker(()=>({lat:pin.lat,lon:pin.lng,bearing:+$("bearing").value,name:$("place").textContent}),saved,build);
  }).catch(e=>message(e.message));
} else refresh();
if(!world) $("go").onclick = async () => {
  if (loading) return;
  const p = {
    lat: pin.lat,
    lon: pin.lng,
    bearing: +$("bearing").value,
    name: $("place").textContent,
    fine: true,
    run: $("run").value,
    step: +$("step").value,
    spacing:runs.find(r=>r.run===$("run").value)?.minutes || 60,
  };
  sessionStorage.setItem("viewpoint" + (world ? "global" : modelKey), JSON.stringify(p));
  if (hosted) {
    const url = new URL("view.html", location.href);
    url.search = new URLSearchParams({
      ...(nz ? { nz, cycle: p.run, spacing:p.spacing } : {cycle:p.run, ...(eu ? {icon:"eu"} : {}), ...(paired ? {pair:1, ...(runs.find(r=>r.run===p.run)?.preview ? {preview:1} : {})} : {})}),
      lat: p.lat,
      lon: p.lon,
      axis: p.bearing,
      step: p.step,
      name: p.name,
    });
    if (webcam) {
      url.searchParams.set("webcam",webcam.camera.id);
      // Keep full precision even though map pins round to five decimals.
      url.searchParams.set("lat",webcam.camera.lat);
      url.searchParams.set("lon",webcam.camera.lon);
      const t = +$("archiveFrame").value;
      if (t) url.searchParams.set("minute",(t-time(p.run,p.step))/60000);
    }
    if (nz === 5 && pin.lat === -45.87416 && pin.lng === 170.50362) {
      url.searchParams.set("pitch", "-10");
      url.searchParams.set("height", "120");
    }
    if (pin.lat === 48.86255 && pin.lng === 2.288) {
      url.searchParams.set("pitch", "8");
      url.searchParams.set("height", "32");
      url.searchParams.set("fov", "72");
    }
    // A new map release should also open a fresh viewer document.
    const build = new URL(
      document.querySelector('script[src*="selector"]').src,
    ).searchParams.get("v");
    if (build) url.searchParams.set("v", build);
    location.href = url;
    return;
  }
  loading = true;
  $("go").disabled = true;
  $("go").textContent = "Preparing view…";
  message("Checking coverage…");
  try {
    let job = await api("/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(p),
    });
    const key = job.key;
    while (job.state === "loading") {
      message(job.message + "…");
      await new Promise((r) => setTimeout(r, 900));
      job = await api("/status/" + key);
    }
    if (job.state !== "ready") throw Error(job.message);
    location.href = "/v/" + key + "/";
  } catch (e) {
    message(e.message);
    loading = false;
    $("go").disabled = false;
    $("go").textContent = "Retry →";
  }
};
window.onpageshow = (e) => {
  if (e.persisted) location.reload();
};

async function publicSearch(q, signal) {
  const query = encodeURIComponent(q);
  const results = await Promise.allSettled([
    api(
      "https://geocoding-api.open-meteo.com/v1/search?count=30&language=en&name=" +
        query,
      { signal },
    ).then((x) =>
      (x.results || []).map((c) => [
        [c.name, c.admin1, c.country_code].filter(Boolean).join(", "),
        c.latitude,
        c.longitude,
      ]),
    ),
    nz || world
      ? Promise.resolve([])
      : api(
          "https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&sr=4326&limit=8&origins=zipcode,gazetteer,gg25&searchText=" +
            query,
          { signal },
        ).then((x) =>
          (x.results || []).map(({ attrs: c }) => [
            c.label.replace(/<[^>]+>/g, ""),
            c.lat,
            c.lon,
          ]),
        ),
  ]);
  if (results.every((r) => r.status === "rejected"))
    throw Error("Search unavailable. Enter coordinates or use the map.");
  return results.flatMap((r) =>
    (r.value || []).filter(([, y, x]) => inside(y, x)).slice(0, 6),
  );
}
