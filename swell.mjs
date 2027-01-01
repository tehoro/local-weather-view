// Visual proxy only. Period alone cannot establish where a wave originated.
export function shortSea(period){
 const x=Math.max(0,Math.min(1,(8-period)/3.5));
 return x*x*(3-2*x);
}
const tau=2*Math.PI;
// One narrow directional band. Sum of component variances = (Hs/4)^2.
const band=[[1,0,1,0],[.94,-9,.62,2],[1.075,7,.59,4],[.88,13,.32,1],[1.14,-15,.31,5]];
const norm=Math.sqrt(8*band.reduce((v,b)=>v+b[2]**2,0));
const hour=(t)=>new Date(t).toISOString().slice(0,13)+':00';
export function mount(start,end,refresh,historyId=null){
 const historical=!!historyId;
 const bundled=['wahine','gabrielle','smoke'].includes(historyId);
 const missing=['omaha','nyc'].includes(historyId);
 const km=(a,b)=>111*Math.hypot(a.lat-b.lat,((a.lon-b.lon+540)%360-180)*Math.cos(a.lat*tau/360));
 let initial=true;
 let centre,data,next=0,request=0;
 async function load(pos){
   centre={...pos};data=null;const id=++request;next=performance.now()+15000;
   const saved=initial&&bundled;
   initial=false;
   // These case studies have no valid wave series at their starting point.
   if(missing&&id===1)return;
   const q=new URLSearchParams({latitude:pos.lat.toFixed(3),longitude:(((pos.lon+540)%360)-180).toFixed(3),cell_selection:'sea',hourly:'swell_wave_height,swell_wave_direction,swell_wave_period',timeformat:'unixtime',start_hour:hour(Math.floor(start/36e5)*36e5),end_hour:hour(Math.ceil(end/36e5)*36e5)});
   q.set('models','meteofrance_wave');
   if(historical){
     q.set('models','era5_ocean');
     q.set('hourly','wave_height,wave_direction,wave_period');
   }
   try{
     const url=saved?'./era-trial/'+historyId+'.sea.json':'https://marine-api.open-meteo.com/v1/marine?'+q;
     const r=await fetch(url,{signal:AbortSignal.timeout(12000)});
     if(!r.ok)throw Error(r.status);
     const response=await r.json();
     if(!(km(pos,{lat:response.latitude,lon:response.longitude})<=(historical?40:20))){
       if(saved&&id===request)return load(pos);
       throw Error();
     }
     const h=response.hourly;
     const fields=historical?[h.wave_height,h.wave_period,h.wave_direction]:
         [h.swell_wave_height,h.swell_wave_period,h.swell_wave_direction];
     if(!h.time?.length||!h.time.every((v,i)=>v===h.time[0]+i*3600)||!fields.every(a=>Array.isArray(a)&&a.length===h.time.length))throw Error('No hours');
     if(id===request){data={time:h.time,fields};fadeAt=undefined;refresh()}
   }catch(e){if(id===request){data=null;centre=null;next=performance.now()+60000}}
 }
 const phases=band.map(b=>b[3]),prev=[];
 let before=0,lastTime,fadeAt;
 return (out,pos,time,home,flight,clock,shore,sea,bits,rev,inView=true)=>{
   out.fill(0,-24);
   out[6]=out[1155]=0;
   if(!sea.ocean(flight))return null;
   const distance=centre?km(pos,centre):Infinity;
   if(distance>10 && performance.now()>=next && (typeof inView==="function"?inView():inView))load(pos);
   if(distance>15)return null;
   if(!data)return null;
   const h=(time/1000-data.time[0])/3600,i=Math.floor(h),j=Math.ceil(h),f=h-i;
   const get=(a,dir=false)=>Number.isFinite(a[i])&&Number.isFinite(a[j])?a[i]+f*(dir?((a[j]-a[i]+540)%360-180):a[j]-a[i]):NaN;
   const H=get(data.fields[0]),T=get(data.fields[1]),B=(get(data.fields[2],true)+360)%360;
   if(!(H>0&&T>=2&&Number.isFinite(B)))return null;
   const [x0,y0,exposure,source]=shore.prepare(sea,pos,home,flight,bits,rev,B,T);
   // Only ERA5 already includes the wind sea. Keep local short chop and spray.
   if(historical&&exposure>.002)out[6]=Math.min(1,H*exposure/.55);
   const short=shortSea(T);
   out[1155]=1+short;
   if(fadeAt===undefined)fadeAt=clock>0?clock:-2;
   const ramp=clock>0&&clock>=fadeAt?Math.min(1,.1+(clock-fadeAt)/1.2):1;
   if(ramp===1)fadeAt=-2;
   out.set([x0,y0,exposure,ramp*H],out.length-4);
   const dt=clock-before,advance=dt>=0&&dt<=1&&(dt>0||time===lastTime)&&Math.abs(time-lastTime)<900000;
   lastTime=time;
   band.forEach(([ratio,angle,weight],n)=>{
     const omega=tau/(T*ratio),k=omega*omega/9.81,r=(B+angle*(1+1.2*short)-home)*tau/360;
     let x=-k*Math.cos(r),y=k*Math.sin(r);
     // Changes in direction and spacing shift distant crests during fast playback.
     // Bound this drift to 36% of the phase advance at 4.9 km, beyond
     // the corners of the outer shore grid. A time jump starts a new view.
     if(advance&&prev[n]){
       const [px,py]=prev[n],dx=x-px,dy=y-py;
       const f=Math.min(1,.36*omega*dt/(4900*Math.max(1e-12,Math.hypot(dx,dy))));
       x=px+f*dx;y=py+f*dy;
     }
     // Preserve phase at the eye when the forecast changes.
     if(prev[n])phases[n]=(phases[n]+(prev[n][0]-x)*flight.x+(prev[n][1]-y)*flight.y-omega*(clock-before))%tau;
     prev[n]=[x,y];
     out.set([x,y,phases[n],ramp*H*weight/norm],out.length-24+n*4);
   });
   before=clock;
   return {source,linz:source.startsWith("LINZ"),H,T,B,exposure};
 };

}
