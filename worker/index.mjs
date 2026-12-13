// Optional service boundary. No upstream URL is supplied by the caller.
export function keyFor(path) {
  const match =
    /^\/v1\/icon-ch1\/(\d{8})(\d{2})\/(\d{2})\/(\d{4})-(\d{4})\.bin$/.exec(
      path,
    );
  if (!match) return null;
  const [, date, cycle, step, x, y] = match;
  const iso =
    date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6, 8);
  const d = new Date(iso + "T00:00:00Z");
  // Swiss LV95 coordinates of the south-west corner, in km.
  if (
    !Number.isFinite(+d) ||
    d.toISOString().slice(0, 10) !== iso ||
    +cycle > 21 ||
    +cycle % 3 ||
    +step > 33 ||
    +x % 16 ||
    +y % 16 ||
    +x < 2464 ||
    +x > 2848 ||
    +y < 1056 ||
    +y > 1312
  )
    return null;
  return path.slice(1);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url),
      key = keyFor(url.pathname);
    if (!key || url.search)
      return new Response("Unknown tile", { status: 404 });
    if (request.method !== "GET")
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    const headers = {
      "Content-Type": "application/octet-stream",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=86400, immutable",
    };
    const existing = await env.TILES.get(key);
    if (existing) return new Response(existing.body, { headers });
    // Production would use a private service binding. Until one exists, fail closed.
    const unavailable = () =>
      new Response("Tile unavailable", {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        },
      });
    if (!env.PACKER) return unavailable();
    const packed = await env.PACKER.fetch("https://packer.internal/" + key);
    if (
      packed.status !== 200 ||
      packed.headers.get("X-Tile-Key") !== key ||
      packed.headers.get("Content-Type") !== "application/octet-stream"
    )
      return unavailable();
    const length = Number(packed.headers.get("Content-Length"));
    if (!Number.isInteger(length) || length <= 0 || length > 2097152)
      return unavailable();
    const data = await packed.arrayBuffer();
    if (data.byteLength !== length) return unavailable();
    await env.TILES.put(key, data);
    return new Response(data, { headers });
  },
};
