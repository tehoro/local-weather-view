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
   return Response.json(await r.json(),{headers});
  }
  const match=/^(\d{10}\/surface-cover-v6\/0\d\d)\/([0-3]\d-[01]\d\.bin\.gz)$/.exec(key);
  if(!match)return new Response(null,{status:404,headers});
  const dir=root+match[1];
  const index=await fetch(dir+"/tiles.json");
  if(!index.ok)return fail();
  const [offset,length]=(await index.json())[match[2]]??[];
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<=0)return fail();
  const range=offset+"-"+(offset+length-1);
  const r=await fetch(dir+"/tiles.bin",{headers:{Range:"bytes="+range}});
  if(r.status!==206 || r.headers.get("Content-Range")?.split("/")[0]!=="bytes "+range)return fail();
  return new Response(r.body,{headers:{...headers,"Cache-Control":"public, max-age=86400, immutable","Content-Type":"application/octet-stream"}});
 }catch{return fail();}
}

// Read-only public forecast tiles. Only the publisher can write to this dedicated bucket.
export default {
 async fetch(request, env) {
  const key=new URL(request.url).pathname.slice(1);
  const fail=(status=404)=>new Response(null,{status,headers:{"Access-Control-Allow-Origin":"*"}});
  if(request.method==="GET" && key.startsWith("ifs/"))return surface(key.slice(4));
  const nz=/^nz\/(latest\.json|\d{10}\/m20\/(chunks|h\d+)\/[15]\/(manifest\.json|[\w-]+\.(bin|pack)))$/.test(key);
  if(!nz && !/^(ch1|cams|eu)\/(latest\.json|\d{10}\/(area\.json|manifest\.json|(?:\d+|grid|wind|series|tiles)\/[\w-]+\.(?:bin|pack)))$/.test(key))return fail();
  const store=env.DATA;
  if(request.method==="PUT" || request.method==="DELETE"){
   const auth=request.headers.get("Authorization");
   if(!(env.WRITE && auth==="Bearer "+env.WRITE) && !(env.FORECAST && !nz && auth==="Bearer "+env.FORECAST))return fail(403);
   if(request.method==="DELETE"){
    if(key.endsWith("latest.json"))return fail(403);
    await store.delete(key);
   }else{
    const object=await store.put(key,request.body,{sha256:request.headers.get("X-Checksum")});
    return new Response(String(object.size));
   }
   return new Response("ok");
  }
  if(request.method!=="GET" || key.endsWith(".pack"))return fail();
  const json=key.endsWith(".json");
  const headers={"Access-Control-Allow-Origin":"*","Content-Type":json?"application/json":"application/octet-stream",
    "Cache-Control":key.endsWith("latest.json")?"no-store":"public, max-age=86400, immutable"};
  if(json){
   const item=await store.get(key);
   return item?new Response(item.body,{headers}):fail();
  }
  const tile=key.split("/").pop();
  const match=/^(?:rain-)?(-?\d+)_\d+\.bin$/.exec(tile);
  if(!nz && !match)return fail();
  const part=nz?tile.split(/[.-]/)[0]:Math.floor(Math.abs(Number(match[1]))/(key.startsWith("eu/")?2:1))%8;
  const pack=key.slice(0,-tile.length)+(nz && part==="s" ? "s"+(parseInt(tile.split("-")[1])%13) : part)+".pack";
  let index=await store.get(pack,{range:{offset:0,length:8192}});
  if(!index && nz && part==="s")index=await store.get(key.slice(0,-tile.length)+"s.pack",{range:{offset:0,length:8192}});
  if(!index)return fail();
  const entry=JSON.parse(await index.text())[tile];
  if(!entry)return fail();
  const body=await store.get(pack,{range:{offset:entry[0],length:entry[1]}});
  return body?new Response(body.body,{headers}):fail();
 }
};
