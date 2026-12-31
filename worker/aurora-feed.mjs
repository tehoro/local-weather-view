export async function space(request,ctx,kind){
 const key=new Request(new URL('/lights/cache-v2/'+kind,request.url)),cache=caches.default;
 const old=await cache.match(key);
 if(old)return old;

 try{
  const oval=kind==='oval';
  const r=await fetch('https://services.swpc.noaa.gov/'+(oval?'json/ovation_aurora_latest.json':'products/noaa-planetary-k-index-forecast.json'),{headers:{Accept:'application/json','User-Agent':'LocalWeatherView/1.0 (+https://localweatherview.neilgordon.me/)'},redirect:'follow'});

  if(!r.ok)throw Error();
  const data=await r.json();
  let out;
  if(oval){
   const obs=Date.parse(data['Observation Time']),valid=Date.parse(data['Forecast Time']);

   if(!(valid>=obs&&valid-obs<7200000&&obs>Date.now()-5400000&&obs<Date.now()+300000&&valid>Date.now()-900000&&data.coordinates.length===65160))throw Error();
   const grid=new Uint8Array(65160),seen=new Uint8Array(65160);
   for(const [x,y,v] of data.coordinates){
    if(!Number.isInteger(x)||!Number.isInteger(y)||seen[x*181+y+90]++||!Number.isFinite(v)||!(x>=0&&x<360&&y>=-90&&y<=90))throw Error();
    grid[x*181+y+90]=Math.min(100,Math.max(0,Math.round(v)));
   }
   out=new Response(grid,{headers:{'Content-Type':'application/octet-stream','X-Observation':String(obs),'X-Valid':String(valid)}});
  }else{
   const rows=data.filter(d=>['predicted','estimated','observed'].includes(d.observed)&&Number.isFinite(d.kp)&&d.kp>=0&&d.kp<=9).map(d=>[Date.parse(d.time_tag.replace(/Z?$/,'Z')),d.kp,d.observed]).filter(([ms])=>ms>=Date.now()-10800000&&ms<=Date.now()+259200000);

   if(!rows.length||!rows.some(r=>r[0]>Date.now()))throw Error();
   out=Response.json({rows,checked:Date.now()})
  }
  out.headers.set('Cache-Control','public, max-age='+(oval?300:900));
  ctx.waitUntil(cache.put(key,out.clone()).catch(()=>{}));return out;
 }catch{return new Response('No fresh space weather',{status:503})}
}

export default {
 async fetch(request,env,ctx){
  const {pathname,search}=new URL(request.url);
  if(search||!['/kp','/oval'].includes(pathname))return new Response(null,{status:404});
  if(request.method!=='GET')return new Response(null,{status:405});
  const data=await space(request,ctx,pathname.slice(1));
  const result=new Response(data.body,data);
  result.headers.set('Access-Control-Allow-Origin','https://localweatherview.neilgordon.me');
  result.headers.set('Access-Control-Expose-Headers','X-Valid, X-Observation');
  result.headers.set('X-Content-Type-Options','nosniff');
  result.headers.set('Cache-Control','no-store');
  return result;
 }
};
