// VanMap's April 2018 cache has no CORS headers. Restrict the relay to
// tiles that intersect the survey and zoom levels the viewer actually uses.
export function vanTile(url) {
  const { pathname, search } = new URL(url);
  const match = /^\/tile\/(13|15|16|17|18|19)\/(\d{1,6})\/(\d{1,6})$/.exec(pathname);
  if (!match || search) return null;
  const [, z, y, x] = match.map(Number);
  const size = 40075016.68557849 / 2**z;
  const left = x*size-20037508.342789244, top = 20037508.342789244-y*size;
  if (left > -13693667 || left+size < -13721855 || top < 6308065 || top-size > 6328829) return null;
  return "https://maps.vancouver.ca/server/rest/services/Basemap/april_2018/MapServer" + pathname;
}

export default {
  async fetch(request) {
    const origin = "https://localweatherview.neilgordon.me";
    if (request.method !== "GET" || request.headers.get("Origin") !== origin)
      return new Response(null,{status:403});
    const tile = vanTile(request.url);
    if (!tile) return new Response(null,{status:404});
    const res = await fetch(tile,{redirect:"manual",cf:{cacheEverything:true,cacheTtlByStatus:{"200-299":86400,"400-599":0}}});
    const type = res.headers.get("content-type") || "";
    const headers = {"Access-Control-Allow-Origin":origin};
    if (!res.ok || !/^image\/(png|jpeg)\b/i.test(type)) return new Response(null,{status:404,headers});
    return new Response(res.body,{headers:{...headers,"Content-Type":type,"Cache-Control":"public,max-age=86400"}});
  }
};
