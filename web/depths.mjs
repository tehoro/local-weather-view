// NZVD2016, decimetres below zero. Each 10 m tile has a local inverse
// projection around its own centre, so crossing an NZTM sheet is seamless.
export function depthTiles(refresh,international=false){
 const cache=new Map();
 let index,version=0,loading=false,pending=0,previous;
 async function get(tile){
   const [name,,,width,height]=tile;
   pending++;
   try{
     const r=await fetch('./depth/'+name+'.bin',{signal:AbortSignal.timeout(12000)});
     if(!r.ok)throw Error();
     const data=new Uint16Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
     if(data.length!==width*height)throw Error();
     if(cache.has(name))cache.set(name,data);
   }catch{cache.delete(name)}
   finally{if(--pending===0){version++;refresh()}}
 }
 function follow({lat,lon}){
   if(previous&&Math.abs(lat-previous.lat)<.003&&Math.abs(lon-previous.lon)<.004)return;
   previous={lat,lon};
   if(international?!targetCoast({lat,lon}):lat < -48 || lat > -33 || lon<165 || lon>180)return;
   if(!index&&!loading){
     loading=true;
     fetch(international?'./depth/international.json':'./depth/nz.json',{signal:AbortSignal.timeout(8000)}).then(r=>r.json()).then(a=>{
       index=a;previous=null;version++;
     }).catch(()=>{index=[]}).finally(()=>{loading=false;refresh()});
     return;
   }
   if(!index)return;
   const selected=index.filter(([,y,x,w,h,a,b,c,d])=>{
     const dx=lon-x,dy=lat-y;
     return Math.abs(dx*a+dy*b)<w/2+510 && Math.abs(dx*c+dy*d)<h/2+510;
   }).sort((a,b)=>Math.hypot(a[1]-lat,(a[2]-lon)*.75)-Math.hypot(b[1]-lat,(b[2]-lon)*.75)).slice(0,14);
   for(const tile of selected){
     const key=tile[0];
     if(!cache.has(key)){cache.set(key,null);get(tile)}
     else{const old=cache.get(key);cache.delete(key);cache.set(key,old)}
   }
   while(cache.size>18)cache.delete(cache.keys().next().value);
 }
 function sampler({lat,lon},sn,cs){
   const list=[];
   const east=1/(111195*Math.cos(lat*Math.PI/180)),north=1/111195;
   for(const [key,y,x,w,h,a,b,c,d] of index||[]){
     const data=cache.get(key);
     if(!data)continue;
     const u=w/2+(lon-x)*a+(lat-y)*b,v=h/2+(lon-x)*c+(lat-y)*d;
     if(u< -490||v< -490||u>w+490||v>h+490)continue;
     list.push({data,w,h,u,v,ux:a*sn*east+b*cs*north,uy:-a*cs*east+b*sn*north,vx:c*sn*east+d*cs*north,vy:-c*cs*east+d*sn*north});
   }
   return list.length?(x,y)=>{
     for(const t of list){
       const u=Math.floor(t.u+x*t.ux+y*t.uy),v=Math.floor(t.v+x*t.vx+y*t.vy);
       if(u>=0&&v>=0&&u<t.w&&v<t.h){
         const depth=t.data[v*t.w+u];
         if(depth)return depth*.1;
       }
     }
     return -1;
   }:null;
 }
 return {follow,sampler,get version(){return version},get loading(){return loading||pending>0}};
}

export function targetCoast({lat:y,lon:x}){
 return (y>=24&&y<=84&&x>=-169&&x<=-52) || (y>=50&&y<=72&&(x<=-169||x>=172)) ||
   (y>=18&&y<=23&&x>=-161&&x<=-154) || (y>=-45&&y<=-10&&x>=112&&x<=154) ||
   (y>=35&&y<=72&&x>=-25&&x<=42);
}
