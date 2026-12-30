// Only canonical sheet IDs can reach the public-data origins. Keep the edge
// cache independent of query strings and do not store city datasets in R2.
const enc=new TextEncoder();
const denied=()=>new Response('Unavailable',{status:404});
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  if(origin!=='https://localweatherview.neilgordon.me'||url.search)return denied();
  let response;
  try{response=await survey(request,env,ctx,url.pathname)}
  catch{return new Response('Survey unavailable',{status:502})}
  const out=new Response(response.body,response);
  out.headers.set('Access-Control-Allow-Origin',origin);
  out.headers.set('X-Content-Type-Options','nosniff');
  return out;
 }
};
async function survey(r,e,ctx,p){
 const m=/^\/survey\/(by|li|lx|wi)\/(\d{1,3})_(\d{1,4})$/.exec(p);
 if(!m||r.method!=='GET')return denied();
 const [,kind]=m,x=+m[2],y=+m[3];
 if(p!=='/survey/'+kind+'/'+x+'_'+y)return denied();
 let url;
 if(kind==='wi'&&x>=65&&x<=145&&y>=48&&y<=115){
  const sheet=String(x).padStart(3,'0')+String(y).padStart(3,'0');
  url='https://www.wien.gv.at/ma41datenviewer/downloads/geodaten/lod2_gml/'+sheet+'_lod2_gml.zip'
 }
 if((kind==='li'||kind==='lx')&&x<=17&&y<=22)url='https://data.linz.gv.at/katalog/geodata/3d_geo_daten_lod2/2018/'+(kind==='li'?'a_':'x_')+String(x).padStart(2,'0')+'_'+String(y).padStart(2,'0')+'_Lod2.gml'
 if(kind==='by'&&x>=530&&x<=870&&y>=5220&&y<=5630&&!(x%2||y%2))url='https://download1.bayernwolke.de/a/lod2/citygml/'+x+'_'+y+'.gml'
 if(!url)return denied();
 const key=new Request(new URL('/compressed-v2'+p,r.url)),cache=caches.default;
 const hit=await cache.match(key);
 if(hit)return hit;
 if(!(await e.STARTS.limit({key:r.headers.get('cf-connecting-ip')||'unknown'})).success)return new Response('Please wait',{status:429});
 const src=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(140000)});
 if(src.status!==200)return new Response('No survey',{status:404});
 const zip=kind==='wi',max=zip?18000000:360000000;
 if(+src.headers.get('content-length')>max)return denied();
 if(zip){
   const reader=src.body.getReader(),chunks=[];
   let length=0;
   for(;;){
     const {value,done}=await reader.read();
     if(done)break;
     length+=value.length;
     if(length>max){await reader.cancel();return denied()}
     chunks.push(value);
   }
   const bytes=await new Blob(chunks).arrayBuffer();
   if(bytes.byteLength>max||bytes.byteLength<22||new DataView(bytes).getUint32(bytes.byteLength-22,true)!==0x06054b50)return new Response('Incomplete survey',{status:502});
   const response=new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'public, max-age=604800'}});
   ctx.waitUntil(cache.put(key,response.clone()).catch(()=>{}));return response
 }
 let size=0,tail='',count=0;
 const decoder=new TextDecoder();
 function compact(text,controller){
  const groups=text.split('</bldg:Building>');tail=groups.pop();
  if(tail.length>12000000)throw Error('Too large');
  let out='';
  for(const group of groups){
   for(const part of group.split(/<bldg:BuildingPart\b/)){
    let record='';
    for(const poly of part.matchAll(/<gml:Polygon\b[^>]*>([\s\S]*?)<\/gml:Polygon>/g)){
     const rings=Array.from(poly[1].matchAll(/<gml:posList[^>]*>([^<]+)</g),v=>v[1].trim().replace(/\s+/g,' '));
     if(rings.length)record+=rings.join('|')+';';
    }
    if(record){out+=record+'\n';count++}
   }
  }
  if(out)controller.enqueue(enc.encode(out));
 }
 let body=src.body.pipeThrough(new TransformStream({
  transform(bytes,c){
   if((size+=bytes.byteLength)>max)throw Error('Oversize');
   compact(tail+decoder.decode(bytes,{stream:true}),c);
  },
  flush(){if((!count||!tail.includes('</core:CityModel>')&&!tail.includes('</CityModel>')))throw Error('Incomplete survey')}
 }));
 body=body.pipeThrough(new CompressionStream('gzip'));
 const res=new Response(body,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'public, max-age=604800'}});
 ctx.waitUntil(cache.put(key,res.clone()).catch(()=>{}));return res;
}
