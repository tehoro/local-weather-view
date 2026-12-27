// Authenticated operator report. Never copy these totals to the Pages build.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const day = process.argv[2] ?? new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d\d-\d\d$/.test(day) || new Date(day).toISOString().slice(0,10) !== day)
  throw Error("Expected a UTC date YYYY-MM-DD");
const preview = process.argv.includes("--preview");
const history = preview || process.argv.includes("--history");
const prefix = preview ? "preview-time-machine/" : history ? "time-machine/" : "";
const raw = process.argv.includes("--stdin") ? readFileSync(0) : execFileSync("npx", ["wrangler","r2","object","get",
  "lwv-private-counts/" + prefix + day + ".json", "--remote", "--pipe"], {maxBuffer: 32*1024*1024});
const {visits, views, photon, months} = JSON.parse(raw);
// GeoNames towns are ordered by population. Prefer the largest within
// the rounding uncertainty. Farther afield report the nearest with distance.
const towns = JSON.parse(readFileSync(new URL("../selector/towns.json",import.meta.url)));
function nearby(lat,lon) {
  const scale = 111.32 * Math.cos(lat * Math.PI / 180);
  let closest = 15, label = "—";
  for (const [name,y,x] of towns) {
    if (Math.abs(lat-y) > 0.14) continue;
    const dx = Math.abs(lon-x);
    const km = Math.hypot((lat-y)*111.32, Math.min(dx,360-dx)*scale);
    if (km < 3) return name;
    if (km < closest) {
      closest = km;
      label = name + " (~" + Math.round(km) + " km)";
    }
  }
  return label;
}
const rows = Object.entries(history ? months : views).flatMap(([model, places]) =>
  Object.entries(places).map(([area, opens]) => {
    const [lat,lon] = area.split(",").map(n => Number(n)/20);
    return {...(history ? {month:model} : {model}), nearby:nearby(lat,lon), lat, lon, opens};
  }));
if (history) {
  console.log(day, "UTC", preview ? "Private preview" : "Public", "Time Machine", rows.reduce((n,r)=>n+r.opens,0), "opens");
  console.table(rows.sort((a,b)=>b.opens-a.opens || a.month.localeCompare(b.month)));
} else {
console.log(day, "UTC", visits, "tab visits", rows.reduce((n,r)=>n+r.opens,0), "view opens", photon ?? (day >= "2026-12-17" ? 0 : "—"), "Photon requests");
console.table(Object.fromEntries(Object.entries(views).map(([model, places]) =>
  [model, Object.values(places).reduce((a,b)=>a+b,0)])));
console.table(rows.sort((a,b)=>b.opens-a.opens));
}
