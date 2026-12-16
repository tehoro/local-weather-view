// Open Imagery Network contributors via OpenAerialMap. CC BY 4.0.
import ea from "./ea-index.js?v=c6013dbfdb72";
const mercator = (lat) =>
  0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI);
const project = ([w, s, e, n, id]) => ({
  left: w / 360 + 0.5,
  top: mercator(n),
  right: e / 360 + 0.5,
  bottom: mercator(s),
  id,
});
let flights = [];
const cells = new Map();
let active,
  revision = 0;

// Keep the last surveys visible while crossing a cell boundary. A late
// response may warm the cache, but cannot replace the current cell.
export function discover(x, y, changed) {
  const col = ((Math.floor(x * 1024) % 1024) + 1024) % 1024;
  const row = Math.floor(y * 1024);
  if (!Number.isFinite(col) || !(row >= 0 && row < 1024)) return revision;
  const key = col + "/" + row;
  const now = Date.now();
  let record = cells.get(key);
  if (!record || record.until < now) {
    record = { until: now + 86400000 };
    cells.delete(key);
    cells.set(key, record);
    if (cells.size > 12) cells.delete(cells.keys().next().value);
    record.promise = fetch("https://lwv-oam.neilgordon.workers.dev/v2/" + key, {
      signal: AbortSignal.timeout(12000),
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => data.map(project))
      .catch(() => {
        record.until = Date.now() + 60000;
        return [];
      });
  }
  if (active !== record) {
    active = record;
    record.promise.then((next) => {
      if (active !== record) return;
      if (
        next.length === flights.length &&
        next.every((f, i) => f.id === flights[i].id)
      )
        return;
      flights = next;
      revision++;
      changed();
    });
  }
  return revision;
}

export function nearSurvey(x, y, margin) {
  x -= Math.floor(x);
  if (
    flights.some(
      (f) =>
        x >= f.left - margin &&
        x <= f.right + margin &&
        y >= f.top - margin &&
        y <= f.bottom + margin,
    )
  )
    return true;
  if (!(x > 0.46 && x < 0.51 && y > 0.28 && y < 0.35)) return false;
  const n = 2 ** 15;
  for (let i = Math.floor((x - margin) * n); i <= (x + margin) * n; i++)
    for (let j = Math.floor((y - margin) * n); j <= (y + margin) * n; j++)
      if (ea[`15-${i}-${j}`]) return true;
  return false;
}

export function surveyTiles(z, x, y) {
  if (z < 15 || z > 17) return [];
  const n = 2 ** z;
  x = ((x % n) + n) % n;
  const key = [z, x, y].join("-");
  if (ea[key])
    return [{ source: "EA" + ea[key], url: "./ea-v1/" + key + ".webp" }];
  // Limit overlap requests in frequently flown areas.
  return flights
    .filter(
      (f) =>
        f.left * n < x + 1 &&
        f.right * n > x &&
        f.top * n < y + 1 &&
        f.bottom * n > y,
    )
    .slice(0, 3)
    .map((f) => {
      const url =
        "https://oin-hotosm-temp.s3.us-east-1.amazonaws.com/" + f.id + ".tif";
      return {
        source: "OAM",
        url: `https://titiler.hotosm.org/cog/tiles/WebMercatorQuad/${z}/${x}/${y}@1x.webp?url=${url}`,
      };
    });
}
export const surveyTile = (z, x, y) => surveyTiles(z, x, y)[0];
