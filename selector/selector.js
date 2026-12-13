const hosted = document.body.hasAttribute("data-hosted");
const $ = (id) => document.getElementById(id);
const sites = [
  ["Grindelwald", 46.624, 8.041, 208],
  ["Zermatt", 46.0195, 7.7484, 235],
  ["Chamonix", 45.92375, 6.86933, 180],
];
if (hosted) {
  sites.push(["Paris · Trocadéro", 48.86255, 2.288, 135]);
  document.querySelector('[data-site="3"]').hidden = false;
}
const map = L.map("map", {
  minZoom: 5,
  maxZoom: 17,
  maxBounds: [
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
  interactive: false,
}).addTo(map);
let pin,
  aiming = false,
  area,
  runs = [],
  loading = false;
const saved = JSON.parse(sessionStorage.getItem("viewpoint") || "null");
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
    : "Click to place the camera";
}
function draw() {
  const br = +$("bearing").value,
    angle = (br * Math.PI) / 180;
  $("angle").textContent =
    br +
    "° " +
    ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(br / 45) % 8];
  const distance = Math.min(
    8,
    map.distance(
      map.getCenter(),
      map.containerPointToLatLng([
        map.getSize().x * 0.72,
        map.getSize().y * 0.5,
      ]),
    ) / 1000,
  );
  const arc = [pin];
  for (let i = -33; i <= 33; i += 3) {
    const a = angle + (i * Math.PI) / 180;
    arc.push([
      pin.lat + (distance * Math.cos(a)) / 111.16,
      pin.lng +
        (distance * Math.sin(a)) /
          (111.32 * Math.cos((pin.lat * Math.PI) / 180)),
    ]);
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
function choose(name, lat, lon, br, zoom = true) {
  closeSuggestions();
  if (lat < 42 || lat > 51 || lon < -1 || lon > 18)
    return message("Outside ICON-CH1. See the coverage outline.");
  pin = L.latLng(+lat.toFixed(5), +lon.toFixed(5));
  if (br !== undefined) $("bearing").value = br;
  $("place").textContent = name;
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
  $("fine").checked = saved.fine;
} else choose(...sites[0]);
map.on("zoomend resize", draw);
$("bearing").oninput = draw;
$("aim").onclick = () => aim(!aiming);
map.on("click", ({ latlng: t }) => {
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
$("extent").onclick = () =>
  map.fitBounds(
    area?.getBounds() || [
      [42, -1],
      [51, 18],
    ],
  );
api("area.json").then((a) => {
  area = L.polygon(a, {
    interactive: false,
    fill: false,
    color: "#125671",
    weight: 3,
    dashArray: "6 5",
  }).addTo(map);
});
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
function offer(row) {
  const option = document.createElement("button");
  option.type = "button";
  option.id = "place-" + list.children.length;
  option.tabIndex = -1;
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", "false");
  option.textContent = row[0].replace(/,(?=\S)/g, ", ");
  option.onmousedown = (e) => e.preventDefault();
  option.onclick = () => choose(...row);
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
  for (const row of sites) if (fold(row[0]).startsWith(prefix)) offer(row);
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
          note.textContent = "No match in the model area.";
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
    +run.slice(8) + k,
  );
}
const formatter = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Zurich",
  timeZoneName: "short",
});
function hours() {
  const r = runs.find((r) => r.run === $("run").value);
  $("step").replaceChildren();
  for (const k of r.steps)
    $("step").add(new Option(formatter.format(time(r.run, k)), k));
  const day = new Date(time(r.run));
  day.setUTCHours(10);
  const target = hosted ? time(r.run, 8) : Math.max(Date.now(), day.getTime());
  $("step").value = r.steps.find((k) => time(r.run, k) >= target) ?? r.steps[0];
  if (saved?.run === r.run && r.steps.includes(saved.step))
    $("step").value = saved.step;
}
$("run").onchange = hours;
async function refresh() {
  try {
    runs = hosted ? [await api("weather/manifest.json")] : await api("/runs");
    if (!runs.length) throw Error("No complete run found. Reload to retry.");
    $("run").replaceChildren();
    runs.forEach(({ run }, i) =>
      $("run").add(
        new Option(
          new Date(time(run)).toISOString().slice(0, 13).replace("T", " ") +
            ":00" +
            (hosted ? " · archived" : i ? "" : " · latest"),
          run,
        ),
      ),
    );
    hours();
    $("go").disabled = false;
  } catch (e) {
    message(e.message);
    $("run").replaceChildren(new Option("Unavailable"));
  }
}
refresh();
$("go").onclick = async () => {
  if (loading) return;
  const p = {
    lat: pin.lat,
    lon: pin.lng,
    bearing: +$("bearing").value,
    name: $("place").textContent,
    fine: $("fine").checked,
    run: $("run").value,
    step: +$("step").value,
  };
  sessionStorage.setItem("viewpoint", JSON.stringify(p));
  if (hosted) {
    const url = new URL("view.html", location.href);
    url.search = new URLSearchParams({
      lat: p.lat,
      lon: p.lon,
      axis: p.bearing,
      step: p.step,
      name: p.name,
      fine: +p.fine,
    });
    if (pin.lat === 48.86255 && pin.lng === 2.288) {
      url.searchParams.set("pitch", "8");
      url.searchParams.set("height", "32");
      url.searchParams.set("fov", "72");
    }
    // A new map release should also open a fresh viewer document.
    const build = new URL(
      document.querySelector('script[src*="selector.js"]').src,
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
    (r.value || [])
      .filter(([, y, x]) => y >= 42 && y <= 51 && x >= -1 && x <= 18)
      .slice(0, 6),
  );
}
