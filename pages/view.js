// Decode the next forecast off the UI thread while the GPU draws the current pair.
function forecastLoader(p, manifest, run) {
  const worker = new Worker("./forecast-worker.js", { type: "module" });
  const pending = new Map();
  let failure;
  worker.onmessage = ({ data: { step, result, error } }) => {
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
  return (step) =>
    new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      pending.set(step, { resolve, reject });
      worker.postMessage({
        request: { ...p, step },
        manifest,
        time: new Date(+run + step * 3600000),
      });
    });
}
import { terrain } from "./terrain.js";
const status = (text) => (document.querySelector("#msg").textContent = text);
async function pointSeries({ tile, index, count }, steps) {
  const r = await fetch(
    "weather/series/" + tile + ".bin?hours=" + steps.join("-"),
  );
  if (!r.ok) throw Error("Meteogram unavailable");
  const bytes = await new Response(
    r.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  if (bytes.byteLength !== 10 * count * steps.length)
    throw Error("Incomplete meteogram");
  const view = new DataView(bytes);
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
async function cloudWind({ tile }, p, steps) {
  const response = await fetch(
    "weather/wind/" + tile + ".bin?hours=" + steps.join("-"),
  );
  if (!response.ok) throw Error("Cloud winds unavailable");
  const data = new Float32Array(await response.arrayBuffer());
  const stride = 4 + steps.length * 6;
  if (!data.length || data.length % stride)
    throw Error("Incomplete cloud winds");
  const [lon, lat] = tile.split("_").map(Number);
  let best = Infinity,
    profile;
  for (let i = 0; i < data.length; i += stride) {
    const cell = data[i];
    const distance = Math.hypot(
      (lon + ((cell % 10) + 0.5) / 10 - p.lon) *
        Math.cos((p.lat * Math.PI) / 180),
      lat + (Math.floor(cell / 10) + 0.5) / 10 - p.lat,
    );
    if (distance < best) {
      profile = data.slice(i + 1, i + stride);
      best = distance;
    }
  }
  return profile;
}
async function start() {
  if (!navigator.gpu || !(await navigator.gpu.requestAdapter()))
    throw Error(
      "WebGPU is unavailable. Use a browser with hardware acceleration, such as Chrome.",
    );
  const url = new URL(location.href),
    q = url.searchParams;
  const manifest = await (await fetch("weather/manifest.json")).json();
  const p = {
    name: (q.get("name") || "Map point").slice(0, 76),
    lat: Number(q.get("lat")),
    lon: Number(q.get("lon")),
    bearing: Number(q.get("axis")),
    fine: q.get("fine") !== "0",
    step: Number(q.get("step")),
    run: manifest.run,
  };
  if (!(
    p.lat >= 42 &&
    p.lat <= 51 &&
    p.lon >= -1 &&
    p.lon <= 18 &&
    p.bearing >= 0 &&
    p.bearing <= 360 &&
    manifest.steps.includes(p.step)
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
  const time = new Date(+run + p.step * 3600000);
  const stamp = (d) => d.toISOString().replace(".000Z", "Z");
  document.title = "Local Weather View · " + p.name;
  document.querySelector("h1").textContent = document.title;
  status("Reading nearby ICON-CH1 columns…");
  globalThis.loadForecast = forecastLoader(p, manifest, run);
  const air = await globalThis.loadForecast(p.step);
  globalThis.seriesReady = pointSeries(air.point, manifest.steps)
    .then((rows) => {
      globalThis.hasSeries = true;
      return rows;
    })
    .catch(() => null);
  status("Building the terrain…");
  const [land, windProfile] = await Promise.all([
    terrain(p, status),
    cloudWind(air.point, p, manifest.steps).catch(() => null),
  ]);
  globalThis.localPack = {
    id: "pages",
    windProfile,
    request: p,
    place: p.name,
    target: "Initial view",
    lat: p.lat,
    lon: p.lon,
    model: "icon-ch1",
    zone: "Europe/Zurich",
    run: stamp(run),
    times: [stamp(time)],
    defaultHour: 0,
    steps: manifest.steps,
    bearing: p.bearing,
    pitch: land.pitch,
    fov: land.preset ? (land.patch ? 49 : 43) : 66,
    base: land.base,
    eye: land.base + 4,
    modelHeights: air.modelHeights,
    patch: land.patch,
    preparedTerrain: !!land.preset,
  };
  document.querySelector("header .muted").textContent =
    "Archived ICON-CH1 · " +
    stamp(run).slice(0, 13).replace("T", " ") +
    " UTC run · " +
    (land.preset
      ? "Swiss terrain · 2 m source"
      : land.detail
        ? "Detailed terrain"
        : p.fine
          ? "Regional terrain (detail unavailable)"
          : "Regional terrain") +
    (air.partial ? " · Partial model coverage" : "");
  document.getElementById("eye").textContent = land.base + 4 + " m";
  Object.assign(globalThis, {
    sun: air.sun,
    swath: air.swath,
    weather: air.weather,
    snow: air.snow,
    localData: { peak: land.peak, alps: land.alps, h0: air.raw.buffer },
  });
  status("Drawing the view…");
  await import("./app.js");
}
start().catch((e) =>
  status(e.message + " Return to the map to try another view."),
);
