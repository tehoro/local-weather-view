import grades from './grade-index.json' with {type:'json'};
// The release index fixes both the object and byte range for every public ID.
import bridges from './bridge-index.json' with {type:'json'};
import streets from './streets-index.json' with {type:'json'};
import roofs from './roof-index.json' with {type:'json'};
import release from './residential-index.json' with {type:'json'};
export default {
  async fetch(request,env,ctx) {
    const {origin,pathname}=new URL(request.url);
    const headers={'Access-Control-Allow-Origin':'*'};
    const fail=status=>new Response(null,{status,headers});
    const roof=/^\/roofs-v1\/(b_\d{3,4}_\d{4})$/.exec(pathname)?.[1];
    const street=/^\/streets-v1\/(\d{1,4}_\d{4})$/.exec(pathname)?.[1];
    const bridge=/^\/bridges-v1\/(\d{4}_\d{3})$/.exec(pathname)?.[1];
    const grade=/^\/grades-v1\/(\d{8})$/.exec(pathname)?.[1];
    const source=grade?grades:bridge?bridges:street?streets:roof?roofs:release;
    const id=grade||bridge||street||roof||/^\/v1\/([bg]_\d{3,4}_\d{4})$/.exec(pathname)?.[1];
    const entry=id && source.tiles[id];
    if(request.method!=='GET'||!entry)return fail(404);
    if(!(await env.LIMIT.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'})).success)return fail(429);
    const key=new Request(origin+pathname);
    const hit=await caches.default.match(key);
    if(hit)return hit;
    const [pack,offset,length]=entry;
    const tile=await env.DATA.get('trials/residential-v1/'+source.packs[pack]+'.bin',{range:{offset,length}});
    if(!tile)return fail(503);
    const result=new Response(tile.body,{headers:{...headers,'Content-Type':'application/octet-stream',
      'Content-Length':String(length),'Cache-Control':'public, max-age=604800, immutable'}});
    ctx.waitUntil(caches.default.put(key,result.clone()));
    return result;
  }
};
