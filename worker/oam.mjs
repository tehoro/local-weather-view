// Read-only discovery for a fixed Web Mercator cell and a surrounding
// buffer. Return only public survey details, never contacts.
const origin = "https://localweatherview.neilgordon.me";
const size = 1024;
const lon = (x) => (x / size) * 360 - 180;
const lat = (y) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI;
export function searchBox(path) {
  const match = /^\/v[23]\/(\d{1,4})\/(\d{1,4})$/.exec(path);
  if (!match) return;
  const x = +match[1],
    y = +match[2];
  if (x >= size || y >= size) return;
  return [
    lon(Math.max(0, x - 0.4)),
    lat(Math.min(size, y + 1.4)),
    lon(Math.min(size, x + 1.4)),
    lat(Math.max(0, y - 0.4)),
  ]
    .map((v) => v.toFixed(6))
    .join(",");
}

export function photograph(row) {
  // Earlier OIN records rely on the catalogue licence. Newer individual
  // records can override it, including NC and SA restrictions.
  const { license, colorinterp, dtype } = row.properties ?? {};
  if (license != null && !/^CC[ -]BY 4\.0$/i.test(license)) return;
  if (row.platform === "satellite" && !license) return;
  if (dtype && dtype !== "uint8") return;
  if (
    colorinterp &&
    (!Array.isArray(colorinterp) ||
      colorinterp.slice(0, 3).join(",") !== "red,green,blue")
  )
    return;
  // OAM includes scientific rasters, height models and diagnostic products.
  if (
    /\b(dsm|dtm|dem|ndvi|nir|thermal|infrared|lidar|contours?|hillshade|elevation|multispectral|false.colou?r|point.cloud|land.use|land.cover|classification|flood.extent|slope.map)\b/i.test(
      (row.title || "").replaceAll("_", " "),
    )
  )
    return;
  const box = row.bbox;
  if (
    box?.length !== 4 ||
    !box.every(Number.isFinite) ||
    box[0] >= box[2] ||
    box[1] >= box[3] ||
    box[0] < -180 ||
    box[1] < -90 ||
    box[2] > 180 ||
    box[3] > 90 ||
    row.gsd > 3
  )
    return;
  const match =
    /^https?:\/\/tiles\.openaerialmap\.org\/([a-f0-9-]{24,36}\/\d{1,5}\/[a-f0-9-]{24,36})\/\{z\}\/\{x\}\/\{y\}/i.exec(
      row.properties?.tms,
    );
  if (!match) return;
  const resolution = [row.gsd, row.properties.resolution_in_meters].find(
    (value) => Number.isFinite(value) && value > 0,
  );
  return [
    ...box,
    match[1],
    Date.parse(row.acquisition_end || row.acquisition_start) || 0,
    Date.parse(row.acquisition_start) || 0,
    resolution ?? null,
    typeof row.title === "string" ? row.title.trim().slice(0, 140) : "",
  ];
}

export async function catalogue(box) {
  const flights = new Map();
  for (let page = 1; page <= 8; page++) {
    const r = await fetch(
      "https://api.openaerialmap.org/meta?bbox=" +
        box +
        "&limit=100&page=" +
        page,
      { redirect: "manual", signal: AbortSignal.timeout(7000) },
    );
    if (!r.ok) throw Error("Catalogue unavailable " + r.status);
    const { meta, results } = await r.json();
    if (meta.license !== "CC-BY 4.0") throw Error("Unknown licence");
    for (const row of results) {
      const f = photograph(row);
      if (f) flights.set(f[4], f);
    }
    if (results.length < 100 || page * 100 >= meta.found) break;
  }
  return [...flights.values()].sort((a, b) => b[5] - a[5]);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const box = searchBox(url.pathname);
    if (
      request.method !== "GET" ||
      request.headers.get("Origin") !== origin ||
      url.search ||
      !box
    )
      return new Response(null, { status: 403 });
    const key = new Request(url.href);
    const cached = await caches.default.match(key);
    if (cached) return cached;
    const headers = { "Access-Control-Allow-Origin": origin };
    try {
      const rows = await catalogue(box);
      headers["Cache-Control"] = "public, max-age=86400";
      const response = Response.json(
        url.pathname.startsWith("/v2/")
          ? rows.map((row) => row.slice(0, 6))
          : rows,
        { headers },
      );
      ctx.waitUntil(caches.default.put(key, response.clone()));
      return response;
    } catch {
      return new Response(null, { status: 502, headers });
    }
  },
};
