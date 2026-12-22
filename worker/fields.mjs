// Read only Weather Explorer's public IFS surface layers. Its packed
// forecast host permits browser requests from Weather Explorer alone.
async function surface(key) {
 const root="https://weatherdata.neilgordon.me/global-data/";
 const headers={"Access-Control-Allow-Origin":"*","Cache-Control":"no-store"};
 const fail=()=>new Response(null,{status:503,headers});
 try {
  if(/^(latest|\d{10}\/manifest)\.json$/.test(key)){
   const r=await fetch(root+key);
   if(!r.ok)return fail();
   const fixed=key!=="latest.json";
   return Response.json(await r.json(),{headers:{...headers,"Cache-Control":fixed?"public, max-age=86400, immutable":"no-store"}});
  }
  const match=/^(\d{10}\/surface-cover-v6\/0\d\d)\/([0-3]\d-[01]\d\.bin\.gz)$/.exec(key);
  if(!match)return new Response(null,{status:404,headers});
  const dir=root+match[1];
  // Each run directory is immutable, so its tile index can be cached at the edge.
  const index=await fetch(dir+"/tiles.json",{cf:{cacheTtl:86400,cacheEverything:true}});
  if(!index.ok)return fail();
  const [offset,length]=(await index.json())[match[2]]??[];
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<=0)return fail();
  const range=offset+"-"+(offset+length-1);
  const r=await fetch(dir+"/tiles.bin",{headers:{Range:"bytes="+range}});
  if(r.status!==206 || r.headers.get("Content-Range")?.split("/")[0]!=="bytes "+range)return fail();
  return new Response(r.body,{headers:{...headers,"Cache-Control":"public, max-age=86400, immutable","Content-Type":"application/octet-stream"}});
 }catch{return fail();}
}

// Only prune cycles older than both verified runs. Never touch a newer
// in-progress upload or another model, even if a publication is interrupted.
export async function pruneHRRR(store){return pruneRuns(store,"hrrr");}
async function pruneRuns(store,model){
 const root=model+"/";
 const current=await store.get(root+"latest.json");
 if(!current)throw Error("Missing forecast pointer");
 const {run,runs}=await current.json();
 if(runs.length!==2)return 0;
 if(run!==runs[0] || !runs.every(r=>/^\d{10}$/.test(r)) || runs[0]<=runs[1])throw Error("Invalid forecast retention order");
 for(const r of runs)if(!await store.head(root+r+"/manifest.json"))throw Error("Missing retained forecast run");
 const {delimitedPrefixes}=await store.list({prefix:root,delimiter:"/"});
 let removed=0;
 for(const prefix of delimitedPrefixes){
  if(!prefix.startsWith(root)||!/^\d{10}\/$/.test(prefix.slice(root.length))||prefix.slice(root.length,-1)>=runs[1])continue;
  for(;;){
   const page=await store.list({prefix,limit:500});
   if(!page.objects.length)break;
   await store.delete(page.objects.map(item=>item.key));
   removed+=page.objects.length;
   if(!page.truncated)break;
  }
 }
 return removed;
}

// Compare bearer tokens in constant time.
function same(a,b){
 if(!a||!b)return false;
 const [x,y]=[a,b].map(v=>new TextEncoder().encode(v));
 if(x.length!==y.length)return false;
 let diff=0;
 for(let i=0;i<x.length;i++)diff|=x[i]^y[i];
 return diff===0;
}

// Read-only public forecast tiles. Only the publisher can write to this dedicated bucket.
async function handle(request, env, ctx, key, fail){
  if(request.method==="GET" && key.startsWith("ifs/"))return surface(key.slice(4));
  const nz=/^nz\/(latest\.json|\d{10}\/m20\/(chunks|h\d+)\/[15]\/(manifest\.json|[\w-]+\.(bin|pack)))$/.test(key);
  const hrrr=/^hrrr\/(latest\.json|\d{10}\/(manifest\.json|-\d{2,3}_\d{2}\.pack|(?:series|wind|[1-9]|[12]\d|3[0-6])\/-\d{2,3}_\d{2}\.bin))$/.test(key);
  const amps=/^amps\/(latest\.json|\d{8}(?:00|12)\/(manifest\.json|ground\.bin|1[67]\d_-7[6789]\.pack|(?:series|wind|[1-9]|[12]\d|3[0-9])\/1[67]\d_-7[6789]\.bin))$/.test(key);
  if((key==="amps/prune" || key==="hrrr/prune") && request.method==="POST"){
   if(!same(request.headers.get("Authorization"),env.FORECAST && "Bearer "+env.FORECAST))return fail(403);
   return Response.json(await pruneRuns(env.DATA,key.split("/")[0]));
  }
  if(!nz && !hrrr && !amps && !/^(ch1|cams|eu|iconz|iconau)\/(latest\.json|\d{10}\/(area\.json|manifest\.json|(?:\d+|grid|wind|series|tiles)\/[\w-]+\.(?:bin|pack)))$/.test(key))return fail();
  const store=env.DATA;
  const cache=globalThis.caches?.default;
  if((amps || hrrr) && request.method==="HEAD" && key.endsWith(".pack")){
   if(!same(request.headers.get("Authorization"),env.FORECAST && "Bearer "+env.FORECAST))return fail(403);
   const info=await store.head(key);
   return info ? new Response(null,{headers:{"Content-Length":String(info.size),"ETag":info.httpEtag}}) : fail();
  }
  if(request.method==="PUT" || request.method==="DELETE"){
   const auth=request.headers.get("Authorization");
   if(!(same(auth,env.WRITE && "Bearer "+env.WRITE)) &&
      !(!nz && same(auth,env.FORECAST && "Bearer "+env.FORECAST)))return fail(403);
   if(request.method==="DELETE"){
    if(key.endsWith("latest.json"))return fail(403);
    await store.delete(key);
   }else{
    const checksum=request.headers.get("X-Checksum");
    if(!/^[0-9a-f]{64}$/.test(checksum ?? ""))return fail(400);
    let object;
    // R2 rejects a body that does not match the declared checksum.
    try{object=await store.put(key,request.body,{sha256:checksum});}
    catch{return fail(400);}
    return new Response(String(object.size));
   }
   return new Response("ok");
  }
  if(request.method!=="GET" || key.endsWith(".pack"))return fail();
  const json=key.endsWith(".json");
  const latest=key.endsWith("latest.json");
  const headers={"Access-Control-Allow-Origin":"*","Content-Type":json?"application/json":"application/octet-stream",
    "Cache-Control":latest?"no-store":"public, max-age=86400, immutable"};
  // Run files never change once published. Serve repeats from the edge
  // cache instead of two R2 range reads.
  if(cache && !latest){
   const hit=await cache.match(request.url);
   if(hit)return hit;
  }
  // One internal cache entry per immutable run and pack. The public
  // request validator rejects this namespace. Never store an entire pack.
  async function directory(pack,length){
    const url=new URL("/__field-index/v1/"+length+"/"+pack,request.url).href;
    if(cache && ctx)try{
      const hit=await cache.match(url);
      if(hit)return await hit.json();
    }catch{}
    const head=await store.get(pack,{range:{offset:0,length}});
    if(!head)return null;
    const value={size:head.size,table:JSON.parse(await head.text())};
    if(cache && ctx)ctx.waitUntil(Promise.resolve().then(()=>cache.put(url,
      Response.json(value,{headers:{"Cache-Control":"public, max-age=86400"}}))).catch(()=>{}));
    return value;
  }
  let response;
  if(json){
   const item=await store.get(key);
   response=item?new Response(item.body,{headers}):null;
  }else if(amps && key.endsWith("/ground.bin")){
   const item=await store.get(key);
   response=item?new Response(item.body,{headers}):null;
  }else if(hrrr || amps){
   const [,run,step,file]=key.split("/");
   const pack=(amps?"amps/":"hrrr/")+run+"/"+file.slice(0,-4)+".pack";
   const head=await directory(pack,2048);
   if(!head)return fail();
   const {offsets}=head.table;
   const hours=amps?39:36;
   const i=step==="series"?hours:step==="wind"?hours+1:Number(step)-1;
   const offset=offsets[i],length=offsets[i+1]-offset;
   if(!(Number.isSafeInteger(offset)&&offset>=2048&&Number.isSafeInteger(length)&&length>0&&offset+length<=head.size))return fail(500);
   const part=await store.get(pack,{range:{offset,length}});
   if(!part)return fail();
   response=new Response(part.body,{headers});
  }else{
   const tile=key.split("/").pop();
   const match=/^(?:rain-)?(-?\d+)_-?\d+\.bin$/.exec(tile);
   if(!nz && !match)return fail();
   const part=nz?tile.split(/[.-]/)[0]:Math.floor(Math.abs(Number(match[1]))/((key.startsWith("eu/")||key.startsWith("iconz/")||key.startsWith("iconau/"))?2:1))%8;
   let pack=key.slice(0,-tile.length)+(nz && part==="s" ? "s"+(parseInt(tile.split("-")[1])%13) : part)+".pack";
   let index=await directory(pack,8192);
   if(!index && nz && part==="s"){
     pack=key.slice(0,-tile.length)+"s.pack";
     index=await directory(pack,8192);
   }
   if(!index)return fail();
   const entry=index.table[tile];
   if(!entry)return fail();
   const body=await store.get(pack,{range:{offset:entry[0],length:entry[1]}});
   response=body?new Response(body.body,{headers}):null;
  }
  if(!response)return fail();
  if(cache && !latest && ctx)ctx.waitUntil(cache.put(request.url,response.clone()));
  return response;
}

export default {
 async fetch(request, env, ctx) {
  const key=new URL(request.url).pathname.slice(1);
  const fail=(status=404)=>new Response(null,{status,headers:{"Access-Control-Allow-Origin":"*"}});
  // Keep CORS on unexpected failures so browsers report the real status.
  try{return await handle(request, env, ctx, key, fail);}
  catch(error){
   console.error(key, error);
   return fail(500);
  }
 }
};
