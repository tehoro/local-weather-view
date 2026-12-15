// Read-only public forecast tiles. Only the publisher can write to this dedicated bucket.
export default {
 async fetch(request, env) {
  const key=new URL(request.url).pathname.slice(1);
  const fail=(status=404)=>new Response(null,{status,headers:{"Access-Control-Allow-Origin":"*"}});
  const nz=/^nz\/(latest\.json|\d{10}\/m20\/(chunks|h\d+)\/[15]\/(manifest\.json|[\w-]+\.(bin|pack)))$/.test(key);
  if(!nz && !/^(ch1|cams)\/(latest\.json|\d{10}\/(manifest\.json|(?:\d+|grid|wind|series|tiles)\/[\w-]+\.(?:bin|pack)))$/.test(key))return fail();
  const store=env.DATA;
  if(request.method==="PUT" || request.method==="DELETE"){
   if(!env.WRITE || request.headers.get("Authorization")!=="Bearer "+env.WRITE)return fail(403);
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
  const part=nz?tile.split(/[.-]/)[0]:Math.abs(Number(match[1]))%8;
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
