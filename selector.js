const hosted = document.body.hasAttribute("data-hosted");
const $ = (id) => document.getElementById(id);
const inside = (lat, lon) =>
  hosted
    ? Math.abs(lat) <= 85 && Math.abs(lon) <= 180
    : lat >= 42 && lat <= 51 && lon >= -1 && lon <= 18;
const sites = [
  ["Grindelwald", 46.624, 8.041, 208],
  ["Zermatt", 46.0195, 7.7484, 235],
  ["Chamonix", 45.92375, 6.86933, 180],
];
if (hosted)
  sites.push(
    ["Paris · Trocadéro", 48.86255, 2.288, 135],
    ["Ōtaki", -40.756, 175.15, 95],
    ["Wellington", -41.29, 174.78, 48],
    ["Paraparaumu", -40.917, 175.006, 305],
    ["Masterton", -40.95, 175.66, 285],
    ["Aoraki · valley view", -43.735, 170.096, 12],
    ["Auckland", -36.85, 174.764, 8],
    ["Queenstown", -45.033, 168.66, 100],
    ["Christchurch", -43.53, 172.63, 158],
    ["Dunedin", -45.87416, 170.50362, 107],
    ["New York City", 40.705, -74.013, 25],
    ["Geneva", 46.2053, 6.147, 199],
    ["London", 51.5068, -0.078, 320],
    ["Canary Wharf", 51.506, -0.034, 110],
    ["Singapore", 1.2901, 103.857, 219],
    ["Rome", 41.89, 12.493, 305],
    ["Harbour Bridge", -36.8357, 174.76, 298],
    ["Sky Tower", -36.8413, 174.7654, 201],
    ["Jet d’Eau", 46.204, 6.152, 39],
    ["Giza pyramids", 29.9747, 31.1445, 281],
    ["Great Sphinx", 29.97572, 31.13824, 230],
    ["Cairo", 30.0444, 31.2357, 281],
    ["Boulder · NCAR Mesa Lab", 39.97753, -105.27275, 291],
    ["Boulder · Looking out from NCAR", 39.97843, -105.27438, 24],
    ["Denver · Colorado Convention Center", 39.74300, -104.99412, 300],
    ["Denver · West from the convention terrace", 39.74316, -104.99764, 274],
    ["Hollywood sign", 34.1308, -118.3213, 356],
    ["Downtown LA", 34.058, -118.244, 222],
    ["Golden Gate Bridge", 37.8274, -122.489, 127],
    ["Bay Bridge", 37.799, -122.392, 98],
    ["Transamerica Pyramid", 37.8, -122.402, 187],

  );
const map = L.map("map", {
  worldCopyJump: hosted,
  zoomSnap: hosted ? 0.01 : 1,
  minZoom: hosted ? 0 : 5,
  maxZoom: 17,
  maxBounds: hosted
    ? undefined
    : [
        [36, -10],
        [57, 27],
      ],
});
if (hosted) map.setView([18, 68], 2);
const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  referrerPolicy: "strict-origin",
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
const saved =
  !hosted && JSON.parse(sessionStorage.getItem("viewpoint") || "null");
let explorer, earlyChoice;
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
  if (!pin || (hosted && !map.hasLayer(dot))) return;
  const br = +$("bearing").value,
    angle = (br * Math.PI) / 180;
  $("angle").textContent =
    br +
    "° " +
    "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ")[
      Math.round(br / 22.5) % 16
    ];
  // Keep a usable grab area even at country and world zoom.
  const centre = map.latLngToLayerPoint(pin);
  const metresPerPixel =
    map.distance(pin, map.layerPointToLatLng(centre.add([100, 0]))) / 100;
  const radius = Math.max(
    56,
    Math.min(map.getSize().x * 0.22, 8000 / metresPerPixel),
  );
  const arc = [pin];
  for (let i = -33; i <= 33; i += 3) {
    const a = angle + (i * Math.PI) / 180;
    arc.push(
      map.layerPointToLatLng(
        centre.add([radius * Math.sin(a), -radius * Math.cos(a)]),
      ),
    );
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
  cancelPolarSound();
  pending?.abort();
  pending = null;
  active = -1;
  queryBox.removeAttribute("aria-activedescendant");
  queryBox.setAttribute("aria-expanded", "false");
  list.replaceChildren();
  list.hidden = note.hidden = true;
}
function choose(name, lat, lon, br, zoom = true, options = {}) {
  closeSuggestions();
  if (!inside(lat, lon))
    return searchError(
      hosted
        ? "Choose a latitude from −85 to 85 and longitude from −180 to 180."
        : "Outside model coverage. See the coverage outline.",
    );
  pin = options.camera
    ? L.latLng(lat, lon)
    : L.latLng(+lat.toFixed(5), +lon.toFixed(5));
  $("bearing").step = options.camera ? "0.1" : "1";
  if (br !== undefined) $("bearing").value = br;
  $("place").textContent = name;
  $("coords").textContent = pin.lat.toFixed(5) + ", " + pin.lng.toFixed(5);
  $("query").value = "";
  if (hosted) queryBox.blur();
  if (!loading) message("");
  if (hosted && !explorer) earlyChoice = [pin, options];
  explorer?.select(pin, options);
  dot.setLatLng(pin).addTo(map);
  if (zoom) map.setView(pin, options.address ? 17 : options.pose ? Math.max(11,map.getZoom()) : 11, { animate: false });
  else if (hosted && matchMedia("(max-width: 830px)").matches) map.panTo(pin, {animate:false});
  aim(false);
  draw();
}
if (!hosted) {
  if (saved) choose(saved.name, saved.lat, saved.lon, saved.bearing);
  else choose(...sites[0]);
} else dot.remove();
// Keep the grab offset so picking up either edge doesn't snap the cone.
const wedge = cone.getElement();
let grab,
  suppressClick = false;
function pointerBearing(e) {
  const d = map.mouseEventToLayerPoint(e).subtract(map.latLngToLayerPoint(pin));
  return Math.hypot(d.x, d.y) < 10
    ? null
    : (Math.atan2(d.x, -d.y) * 180) / Math.PI;
}
function releaseCone() {
  if (!grab) return;
  clearTimeout(grab.timer);
  if (grab.restorePan) map.dragging.enable();
  wedge.classList.remove("turning");
  if (wedge.hasPointerCapture(grab.id)) wedge.releasePointerCapture(grab.id);
  grab = null;
}
$("map").addEventListener(
  "pointerdown",
  (e) => {
    suppressClick = false;
    if (grab) {
      releaseCone();
      return;
    }
    if (e.target !== wedge || !e.isPrimary || e.button !== 0 || aiming) return;
    const start = pointerBearing(e);
    if (start === null) return;
    grab = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      offset: +$("bearing").value - start,
    };
    function engage() {
      grab.restorePan = map.dragging.enabled();
      map.dragging.disable();
      wedge.setPointerCapture(grab.id);
      wedge.classList.add("turning");
      grab.active = true;
    }
    if (e.pointerType === "touch") grab.timer = setTimeout(engage, 280);
    else engage();
  },
  true,
);
window.addEventListener("pointermove", (e) => {
  if (grab?.id !== e.pointerId) return;
  const distance = Math.hypot(e.clientX - grab.x, e.clientY - grab.y);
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
for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
  window.addEventListener(type, (e) => {
    if (grab?.id === e.pointerId) releaseCone();
  });
window.addEventListener("blur", releaseCone);
wedge.addEventListener("contextmenu", (e) => e.preventDefault());
$("map").addEventListener(
  "click",
  (e) => {
    if (suppressClick) {
      e.stopImmediatePropagation();
      suppressClick = false;
    }
  },
  true,
);
map.on("zoomend resize", draw);
$("bearing").oninput = draw;
$("aim").onclick = () => aim(!aiming);
map.on("click", ({ latlng: t, containerPoint }) => {
  if (!aiming && explorer?.inspectSurvey(containerPoint)) return;
  if (hosted) t = t.wrap();
  if (!aiming)
    return choose(
      "Map point",
      t.lat,
      t.lng,
      undefined,
      hosted && map.getZoom() < 8,
    );
  $("bearing").value =
    (Math.round(
      (Math.atan2(
        (((t.lng - pin.lng + 540) % 360) - 180) *
          Math.cos((pin.lat * Math.PI) / 180),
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
if (!hosted) {
  $("extent").onclick = () =>
    map.fitBounds(
      area?.getBounds() || [
        [42, -1],
        [51, 18],
      ],
    );
  api("area.json")
    .then((a) => {
      area = L.polygon(a, {
        interactive: false,
        fill: false,
        color: "#125671",
        weight: 3,
        dashArray: "6 5",
      }).addTo(map);
    })
    .catch(() => message("Coverage outline unavailable."));
}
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
    if (z < 8) return;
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
  Promise.all(
    ["peaks-nz.json", "peaks-eu.json"].map((url) => api(url).catch(() => [])),
  )
    .then((parts) => parts.flat())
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
      if (!pending && queryBox.value.trim() && !/^santa$/i.test(queryBox.value.trim()) && document.activeElement === queryBox)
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
function searchError(text) {
  note.textContent = text;
  note.hidden = false;
}
// Never supply a missing number
// from the user's query when the provider only found a street.
const addressEndpoint = "https://photon.komoot.io/api/";
function addressRows(features, query) {
  const numbers = fold(query).match(/\p{N}+\p{L}?(?:[-/]\p{N}+\p{L}?)?/gu) || [];
  const seen = new Set(), matches = [];
  const parts = fold(query).split(/\s*,\s*/);
  const priority = new Map();
  for (const {properties: p, geometry} of features) {
    if (!p || geometry?.type !== "Point") continue;
    const [x, y] = geometry.coordinates;
    if (!Number.isFinite(y) || !Number.isFinite(x) || !inside(y, x)) continue;
    const number = String(p.housenumber || "").trim();
    if (number && numbers.length && !numbers.includes(fold(number))) continue;
    const line = [number, p.street].filter(Boolean).join(" ");
    const label = [...new Set([line || p.name, p.city || p.locality || p.district,
      p.state || p.county, p.postcode, p.countrycode || p.country].filter(Boolean))].join(", ");
    if (!label || seen.has(label)) continue;
    seen.add(label);
    const house = !!(number && p.street);
    const prefix = house ? "" : p.type === "street" ? "Street only · " : "Approximate · ";
    const city = fold(p.city || p.locality || "");
    priority.set(prefix + label, (house ? 2 : 0) + Number(!!city && parts.includes(city)));
    matches.push([prefix + label, y, x, undefined, true, {address: house}]);
  }
  return matches.sort(([a], [b]) => priority.get(b) - priority.get(a));
}
// Bound the cache to this page. Keep addresses out of persistent storage.
const addressCache = new Map();
let retryPhoton = 0;
async function addressSearch(q, signal) {
  const key = q.toLowerCase().replace(/\s+/g, " ");
  if (addressCache.has(key)) return addressCache.get(key);
  if (Date.now() < retryPhoton) throw Error("Cooling down");
  const url = new URL(addressEndpoint);
  // Some US street names are indexed only in their numeric form.
  const avenues = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
  const lookup = /\bnew york\b|\bNYC?\b/i.test(q)
    ? q.replace(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)(?=\s+ave(?:nue)?\b)/i, word => {
        const n = avenues.indexOf(word.toLowerCase()) + 1;
        return n + (["", "st", "nd", "rd"][n] || "th");
      })
    : q;
  url.searchParams.set("q", lookup);
  url.searchParams.set("limit", "6");
  signal.throwIfAborted();
  const combined = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  let outcome = "failed", rows;
  try {
    const response = await fetch(url, {signal: combined, cache: "no-store",
      credentials: "omit", referrerPolicy: "no-referrer"});
    if (response.status === 429 || response.status === 503) {
      if (response.status === 429) outcome = "throttled";
      const wait = response.headers.get("Retry-After");
      const until = /^\d+$/.test(wait) ? Date.now() + Number(wait) * 1000 : Date.parse(wait);
      retryPhoton = Math.max(Date.now() + 60000, until || 0);
    }
    if (!response.ok) throw Error("Address service unavailable");
    const data = await response.json();
    if (!Array.isArray(data?.features)) throw Error("Invalid address response");
    rows = addressRows(data.features, q);
    outcome = "ok";
  } catch (error) {
    if (combined.aborted && combined.reason?.name === "AbortError" && outcome === "failed")
      outcome = "cancelled";
    throw error;
  } finally {
    // Exactly one anonymous event for a dispatched lookup. Never send the URL.
    import("./usage.js?v=040d2e1f6db8").then(m => m.countPhoton(outcome)).catch(() => {});
  }
  if (addressCache.size >= 40) addressCache.delete(addressCache.keys().next().value);
  addressCache.set(key, rows);
  return rows;
}
// Decimal degrees, latitude first. A compass letter can precede or follow
// its number. Require a separator unless the first suffix splits the pair.
function parseCoordinates(input) {
  const q = input.trim().replace(/−/g, "-").replace(/\s+/g, " ");
  const pair = q.match(/^([NS])?\s*([+-]?\d+(?:\.\d+)?)\s*[°º]?\s*([NS])?(?:\s*,\s*|\s+|(?<=[NS]))([EW])?\s*([+-]?\d+(?:\.\d+)?)\s*[°º]?\s*([EW])?$/i);
  if (!pair) return null;
  const [, preLat, lat, postLat, preLon, lon, postLon] = pair;
  function degrees(value, hemisphere) {
    if (!hemisphere) return Number(value);
    const negative = /[SW]/i.test(hemisphere);
    if (value.startsWith(negative ? "+" : "-")) return NaN;
    return (negative ? -1 : 1) * Math.abs(Number(value));
  }
  if ((preLat && postLat) || (preLon && postLon)) return [];
  return [degrees(lat, preLat || postLat), degrees(lon, preLon || postLon)];
}

let inFlightAddress = null;
// A short pause lets people keep typing Santa Fe, Santa Cruz, etc.
// Unlock sound in the keyboard event while Safari still permits it.
let polarAudio, polarVisit = false;
function cancelPolarSound() {
  polarAudio?.close().catch(() => {});
  polarAudio = null;
}
async function northPole() {
  if (polarVisit) return;
  polarVisit = true;
  const sound = polarAudio;
  polarAudio = null;
  const previous = queryBox.value;
  queryBox.value = "";
  queryBox.blur();
  try {
    const {visit} = await import("./north-pole.mjs?v=040d2e1f6db8");
    if (!queryBox.value) await visit(sound);
  } catch {
    if (!queryBox.value) {
      queryBox.value = previous;
      searchError("The North Pole is out of reach. Try again shortly.");
    }
  } finally {
    polarVisit = false;
    sound?.close().catch(() => {});
  }
}
function searchPlaces(submit = false, typed = false) {
  const q = queryBox.value.trim();
  if (submit && inFlightAddress?.q === q && !inFlightAddress.signal.aborted) return;
  closeSuggestions();
  if (hosted && /^santa$/i.test(q) && (submit || !/\s$/.test(queryBox.value))) {
    if (typed || submit) {
      try {
        polarAudio = new AudioContext();
        polarAudio.resume().catch(() => {});
      } catch {} // Animation also works silently.
      if (submit) northPole();
      else delay = setTimeout(northPole, 600);
    }
    return;
  }
  const coords = parseCoordinates(q);
  if (coords?.length === 2 && coords.every(Number.isFinite)) {
    if (submit) choose("Coordinates", ...coords);
    return;
  }
  // Keep incomplete coordinates out of the address lookup as the user types.
  if (coords || (/(?:[°º]|\d\s*[NS]\b|\d\.\d+|\d\s*,)/i.test(q) && /^[NSEW\d.,+°º−\s-]+$/i.test(q))) {
    if (submit) searchError("Enter latitude then longitude, e.g. 42.24° N, 18.35° E or -41.29, 174.78.");
    return;
  }
  if (q.length < 2 || /^[\d.,+\s-]+$/.test(q)) {
    if (submit)
      searchError("Enter at least two letters or a latitude and longitude.");
    return;
  }
  const numbered = hosted && /\p{N}/u.test(q);
  if (numbered && !submit && q.length < 6) {
    searchError("Press Search or Return to look up an address.");
    return;
  }
  const prefix = fold(q);
  const presets = sites.filter((row) => fold(row[0]).startsWith(prefix) ||
    (row[0].includes(" · ") && fold(row[0].split(" · ")[1]).startsWith(prefix)));
  const summitFirst = hosted && prefix === "aoraki";
  if (!summitFirst) for (const row of presets) offer(row);
  const key = peakKey(q);
  if (key.length >= 3) {
    let n = 0;
    for (const [name, y, x, search] of peaks) {
      if (!search.includes(key)) continue;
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
        if (numbered) {
          inFlightAddress = {q, signal};
          const addresses = await addressSearch(q, signal);
          if (signal.aborted) return;
          for (const row of addresses) offer(row);
          if (!addresses.length)
            searchError("No address found. Check the street, town and country, or use the map.");
          return;
        }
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
        if (submit && hosted && !list.children.length) {
          inFlightAddress = {q, signal};
          const addresses = await addressSearch(q, signal);
          if (signal.aborted) return;
          for (const row of addresses) offer(row);
        }
        if (!list.children.length)
          note.textContent = "No matching place found.";
      } catch (e) {
        if (!signal.aborted && inFlightAddress?.signal === signal && Date.now() < retryPhoton)
          searchError("Address lookup is busy. Try later or use the map.");
        else if (!signal.aborted) searchError(numbered
          ? "Address lookup unavailable. Try again or use the map."
          : "Search unavailable. Enter coordinates or use the map.");
      } finally {
        if (inFlightAddress?.signal === signal) inFlightAddress = null;
      }
    },
    submit ? 0 : numbered ? 750 : 260,
  );
}
queryBox.onfocus = () => {
  if (queryBox.value.trim()) searchPlaces();
};
queryBox.oninput = (e) => {
  if (e.isComposing) closeSuggestions();
  else searchPlaces(false, true);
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
    k * (runs.find((r) => r.run === run)?.minutes || 60),
  );
}
function hours() {
  const format = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Zurich",
    timeZoneName: "short",
  }).format;
  const r = runs.find((r) => r.run === $("run").value);
  $("step").replaceChildren();
  for (const k of r.steps) $("step").add(new Option(format(time(r.run, k)), k));
  const day = new Date(time(r.run));
  day.setUTCHours(10);
  const target = Math.max(Date.now(), day.getTime());
  $("step").value = r.steps.find((k) => time(r.run, k) >= target) ?? r.steps[0];
  if (saved?.run === r.run) {
    const step = Math.floor(
      (saved.step * (saved.spacing || 60)) / (r.minutes || 60),
    );
    if (r.steps.includes(step)) $("step").value = step;
  }
}
if (hosted) {
  import("./explore.js?v=040d2e1f6db8")
    .then(({ init }) => {
      explorer = init({
        map,
        choose,
        sites,
        api,
        message,
        draw,
        dot,
        cone,
        aim,
      });
      explorer.start(earlyChoice);
    })
    .catch((e) => message(e.message));
} else {
  $("run").onchange = hours;
  api("/runs")
    .then((data) => {
      runs = data;
      if (!runs.length) throw Error("No complete run found. Reload to retry.");
      $("run").replaceChildren(
        ...runs.map(
          ({ run }, i) =>
            new Option(
              new Date(time(run)).toISOString().slice(0, 13).replace("T", " ") +
                ":00" +
                (i ? "" : " · latest"),
              run,
            ),
        ),
      );
      hours();
      $("go").disabled = false;
    })
    .catch((e) => message(e.message));
  $("go").onclick = async () => {
    if (loading) return;
    const p = {
      lat: pin.lat,
      lon: pin.lng,
      bearing: +$("bearing").value,
      name: $("place").textContent,
      fine: true,
      run: $("run").value,
      step: +$("step").value,
      spacing: runs.find((r) => r.run === $("run").value)?.minutes || 60,
    };
    sessionStorage.setItem("viewpoint", JSON.stringify(p));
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
}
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
    api(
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
