// The same URL contract works from a GitHub project path or an Explore tab.
export const scene =
  typeof bundle === "undefined"
    ? (globalThis.localPack ?? archive())
    : bundle.scene;
function archive() {
  return {
    place: "Zermatt",
    target: "Matterhorn",
    modelHeights: [1737, 3670],
    defaultHour: 1,
    id: "zermatt",
    lat: 46.0195,
    lon: 7.7484,
    bearing: 235.37672,
    pitch: 14.324,
    fov: 43,
    model: "icon-ch1",
    run: "2026-12-13T00:00:00Z",
    zone: "Europe/Zurich",
    times: Array.from({ length: 11 }, (_, i) =>
      new Date(Date.UTC(2026, 11, 13, 7 + i)).toISOString().replace(".000", ""),
    ),
  };
}
export function readView(url, pack = scene) {
  const p = new URL(url).searchParams;
  function num(k, f, min, max) {
    if (!p.has(k)) return f;
    const v = Number(p.get(k));
    if (!p.get(k).trim() || !Number.isFinite(v) || v < min || v > max)
      throw Error("Invalid " + k);
    return v;
  }
  if (
    p.has("lat") !== p.has("lon") ||
    Math.abs(num("lat", pack.lat, -90, 90) - pack.lat) > 0.00001 ||
    Math.abs(num("lon", pack.lon, -180, 180) - pack.lon) > 0.00001
  )
    throw Error("This file covers only " + pack.place + ".");
  if (p.has("model") && ![pack.model, "auto"].includes(p.get("model")))
    throw Error("This example uses ICON-CH1.");
  if (p.has("run") && p.get("run") !== pack.run)
    throw Error("Requested run is unavailable in this archived example.");
  const i = p.has("time")
    ? pack.times.indexOf(p.get("time"))
    : pack.defaultHour;
  if (i < 0) throw Error("That forecast hour is unavailable in this view.");
  return {
    h: i,
    az: num("bearing", pack.bearing, 0, 360) % 360,
    pitch: num("pitch", pack.pitch, -89, 77),
    fov: num("fov", pack.fov, 16, 95),
  };
}
export function shareURL(url, { az, pitch, fov, h }, pack = scene) {
  const link = new URL(url);
  link.hash = "";
  link.search = new URLSearchParams({
    lat: pack.lat,
    lon: pack.lon,
    model: pack.model,
    run: pack.run,
    time: pack.times[h],
    bearing: az.toFixed(4),
    pitch: pitch.toFixed(3),
    fov: fov.toFixed(2),
  });
  return link.href;
}
