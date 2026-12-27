// Write only. Forecast and history aggregates have distinct private keys.
const origin = "https://localweatherview.neilgordon.me";
const models = new Set(["amps", "hrrr", "wrf1", "wrf5", "icon-eu", "icon-nz", "icon-au", "icon-ch1", "global"]);
const reply = status => new Response(null, {status, headers: {
  "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store"
}});

// The preview calls this after its own authentication and origin check.
export async function countHistory(request, bucket, prefix = "time-machine") {
  if (request.method !== "POST" || new URL(request.url).search) return reply(403);
  if (request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1") return reply(204);
  const length = Number(request.headers.get("Content-Length"));
  if (!Number.isInteger(length) || length < 3 || length > 32) return reply(400);
  const data = await request.json().catch(() => null);
  if (!Array.isArray(data) || data.length !== 3) return reply(400);
  const [month, lat, lon] = data;
  if (typeof month !== "string" || !/^(19[4-9]\d|20\d\d)-(0[1-9]|1[0-2])$/.test(month) ||
      month > new Date(Date.now()+86400000).toISOString().slice(0,7) ||
      !Number.isInteger(lat) || Math.abs(lat) > 1700 ||
      !Number.isInteger(lon) || Math.abs(lon) > 3600) return reply(400);
  const key = prefix + "/" + new Date().toISOString().slice(0,10) + ".json";
  for (let attempt = 0; attempt < 5; attempt++) {
    const old = await bucket.get(key);
    const totals = old ? await old.json() : {months:{}};
    const places = totals.months[month] ??= {};
    const area = lat + "," + lon;
    places[area] = (places[area] ?? 0) + 1;
    const onlyIf = old ? {etagMatches:old.etag} : {etagDoesNotMatch:"*"};
    if (await bucket.put(key, JSON.stringify(totals), {onlyIf})) return reply(204);
  }
  return reply(503);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/history" && request.headers.get("Origin") === origin)
      return countHistory(request, env.DATA);
    if (request.method !== "POST" || path !== "/count" ||
        request.headers.get("Origin") !== origin) return reply(403);
    if (request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1") return reply(204);
    const size = Number(request.headers.get("Content-Length"));
    if (size < 3 || size > 48 || !Number.isInteger(size)) return reply(400);
    const data = await request.json().catch(() => null);
    if (!Array.isArray(data)) return reply(400);
    const [visit, model, lat, lon] = data;
    const photon = data.length === 1 &&
      ["photon", "photon.ok", "photon.cancelled", "photon.throttled", "photon.failed"].includes(visit);
    if (!photon && !(data.length === 1 && visit === 1) &&
        !(data.length === 4 && (visit === 0 || visit === 1) && models.has(model) &&
          Number.isInteger(lat) && Math.abs(lat) <= 1800 &&
          Number.isInteger(lon) && Math.abs(lon) <= 3600)) return reply(400);
    const key = new Date().toISOString().slice(0,10) + ".json";
    // Conditional writes prevent two visits overwriting each other.
    for (let attempt = 0; attempt < 5; attempt++) {
      const old = await env.DATA.get(key);
      const totals = old ? await old.json() : {visits:0, views:{}};
      if (photon) {
        totals.photon = (totals.photon ?? 0) + 1;
        // Older viewers report only the total. Keep them out of the rate.
        if (visit !== "photon") {
          const outcomes = totals.photonOutcomes ??= {};
          const key = visit.slice(7);
          outcomes[key] = (outcomes[key] ?? 0) + 1;
        }
      }
      else totals.visits += visit;
      if (model) {
        const area = lat + "," + lon;
        const counts = totals.views[model] ??= {};
        counts[area] = (counts[area] ?? 0) + 1;
      }
      const onlyIf = old ? {etagMatches:old.etag} : {etagDoesNotMatch:"*"};
      if (await env.DATA.put(key, JSON.stringify(totals), {onlyIf})) return reply(204);
    }
    return reply(503);
  }
};
