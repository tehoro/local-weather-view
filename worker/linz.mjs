// Only the public NZ viewer's imagery pyramid. Never accept an upstream URL.
const sites = new Map([
  ["https://localweatherview.neilgordon.me", [10, 12, 14, 16, 18]],
  ["https://weatherexplorer.neilgordon.me", [10, 12, 14, 16]],
]);
export function tilePath(url, includeChathams = true) {
  const { pathname, search } = new URL(url);
  const match = /^\/aerial\/(10|12|14|16|18)\/(\d{1,6})\/(\d{1,6})\.webp$/.exec(
    pathname,
  );
  if (!match || search) return null;
  const [, z, x, y] = match;
  const scale = 2 ** z;
  const lon = ((Number(x) + 0.5) * 360) / scale - 180;
  const lat =
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * (Number(y) + 0.5)) / scale))) *
      180) /
    Math.PI;
  const main = lon >= 164.8 && lon <= 180 && lat >= -49.2 && lat <= -32.8;
  const chathams = includeChathams && lon >= -177.5 && lon <= -175.4 && lat >= -44.8 && lat <= -43.3;
  if (!main && !chathams) return null;
  return "/v1/tiles/aerial/WebMercatorQuad/" + z + "/" + x + "/" + y + ".webp";
}

export default {
  async fetch(request, env) {
    const site = request.headers.get("Origin");
    if (request.method !== "GET" || !sites.has(site))
      return new Response(null, { status: 403 });
    const headers = {
      "Access-Control-Allow-Origin": site,
      Vary: "Origin",
      "Cache-Control": "no-store",
    };
    const fail = (status) => new Response(null, { status, headers });
    const path = tilePath(request.url, site === "https://localweatherview.neilgordon.me");
    if (!path || !sites.get(site).includes(Number(path.split("/")[5])))
      return fail(404);
    if (!env.LINZ_API_KEY) return fail(503);
    // The Origin check only stops browsers. Bound each client's use of the key.
    if (env.LIMIT) {
      const client = request.headers.get("CF-Connecting-IP") || "unknown";
      if (!(await env.LIMIT.limit({ key: client })).success) return fail(429);
    }
    const upstream = new URL(path, "https://basemaps.linz.govt.nz");
    upstream.searchParams.set("api", env.LINZ_API_KEY);
    try {
      const response = await fetch(upstream, {
        headers: { Origin: site, Referer: site + "/" },
        redirect: "manual",
        cf: { cacheTtl: -1 },
      });
      if (
        !response.ok ||
        !/^image\/webp\b/i.test(response.headers.get("content-type") || "")
      )
        return fail(
          [401, 403, 404, 429].includes(response.status)
            ? response.status
            : 502,
        );
      headers["Content-Type"] = "image/webp";
      headers["X-Content-Type-Options"] = "nosniff";
      // Honour upstream browser freshness. No edge storage or upstream debug headers.
      const control = response.headers.get("Cache-Control") || "";
      const age = control.match(/\bmax-age=(\d+)/i);
      if (age && !/no-store|no-cache/i.test(control))
        headers["Cache-Control"] =
          "private, max-age=" + Math.min(+age[1], 86400);
      return new Response(response.body, { headers });
    } catch {
      return fail(504);
    }
  },
};
