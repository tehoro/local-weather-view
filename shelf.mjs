// Coordinates in the static Copernicus composite are cell centres, south to north.
export function shelf(refresh){
 const cache=new Map(),pending=new Set();
 let worker,px,py,version=0,now=0;
 function finish(key,z){
   pending.delete(key);cache.set(key,{z,at:Date.now()});
   while(cache.size>4)cache.delete(cache.keys().next().value);
   version++;refresh()
 }
 function load(key){
   const item=cache.get(key);
   if(item&&(item.z||Date.now()-item.at<90000)||pending.has(key)||pending.size>=4)return;
   try{
    if(!worker){
     worker=new Worker('./decode.js?v=75c0c1cf55ab');
     worker.onmessage=({data})=>finish(data.key,data.z);
     worker.onerror=()=>{worker?.terminate();worker=null;for(const k of pending)finish(k,null)};
    }
    pending.add(key);worker.postMessage(key);
   }catch{finish(key,null)}
 }
 function follow({lat,lon}){
   const x=(lon+180)*960,y=(lat+90)*960;
   if(Math.abs(x-px)<3&&Math.abs(y-py)<3&&performance.now()<now)return;
   px=x;py=y;now=performance.now()+15000;
   const pad=Math.min(450,55/Math.max(.1,Math.cos(lat*Math.PI/180)));
   for(const j of new Set([Math.floor((y-55)/1024),Math.floor((y+55)/1024)]))
   for(const i of new Set([Math.floor((x-pad)/1024),Math.floor((x+pad)/1024)]))
     if(i>=0&&i<338&&j>=0&&j<169)load(j+'.'+i);
 }
 function sampler({lat,lon},sn,cs){
   const east=960/(111195*Math.cos(lat*Math.PI/180)),north=960/111195;
   const x0=(lon+180)*960-.5,y0=(lat+90)*960-.5;
   const local=new Map([...cache].map(([k,v])=>{const [j,i]=k.split('.').map(Number);return [j*338+i,v.z]}));
   return (x,y,d,estimated)=>{
    if(d<8||d>1900||!local.size)return estimated;
    const u=x0+(x*sn-y*cs)*east,v=y0+(x*cs+y*sn)*north;
    const a=Math.floor(u),b=Math.floor(v);
    let wt=0,sum=0;
    for(let j=b;j<=b+1;j++)for(let i=a;i<=a+1;i++){
      if(i<0||i>=345600||j<0||j>=172800)continue;
      const z=local.get((j>>10)*338+(i>>10))?.[(j&1023)*1024+(i&1023)];
      if(!z)continue;
      const w=(1-Math.abs(i-u))*(1-Math.abs(j-v))*(.85-.2*(z>>10));
      sum+=w*(z&1023)*.1;wt+=w;
    }
    if(wt<.01)return estimated;
    const blend=Math.min(1,(d-8)/110,(1900-d)/300)*wt;
    return estimated+blend*(Math.min(sum/wt,Math.max(4,d*.18))-estimated)
   }
 }
 return {follow,sampler,get version(){return version},get loading(){return pending.size>0}}
}
