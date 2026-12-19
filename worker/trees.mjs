// Public, versioned tile identifiers only. Never accept object names or ranges.
import index from "./trees-index.json";
export default {
  async fetch(request, env, ctx) {
    const { pathname, origin } = new URL(request.url);
    const match = /^\/v1\/(\d{3}_\d{4})$/.exec(pathname);
    const entry = match && index[match[1]];
    const cors = {"Access-Control-Allow-Origin":"*"};
    const fail = status => new Response(null, {status, headers:cors});
    if (request.method !== "GET" || !entry) return fail(404);
    const client = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!(await env.LIMIT.limit({key:client})).success) return fail(429);
    const key = new Request(origin + pathname);
    const cached = await caches.default.match(key);
    if (cached) return cached;
    const [pack, offset, length] = entry;
    const tile = await env.DATA.get("trials/trees5/" + pack, {range:{offset,length}});
    if (!tile) return fail(503);
    const result = new Response(tile.body, {headers:{
      ...cors, "Content-Type":"application/octet-stream", "Content-Length":String(length),
      "Cache-Control":"public, max-age=604800, immutable"
    }});
    ctx.waitUntil(caches.default.put(key,result.clone()));
    return result;
  }
};
