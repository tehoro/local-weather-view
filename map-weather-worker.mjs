// One worker per expanded map, tied to one immutable model and run.
// Only reduced fields survive a pan. Never send 3-D fields to the UI thread.
import { halves } from "./weather.js?v=e825e61a36d3";
import { surfaceRoot, volumeRoot } from "./fields.js?v=e825e61a36d3";
import { restoreHeights } from "./wrf.js?v=e825e61a36d3";

const rad=Math.PI/180;
const mercator=lat=>Math.asinh(Math.tan(lat*rad))/rad;
const near=(x,c)=>x+360*Math.round((c-x)/360);
// The packed density is in g/m³ at scale 10^4. Convert to kg/m³ before integrating metres.
const water=Float32Array.from({length:256},(_,i)=>Math.expm1(i/20)/1e7);

// Integrate the same ice-weighted condensate as the viewer. This is an
// opacity proxy for cloud overhead, not a model fractional-cover field.
export function cloudColumn(n,layers,codes,height,ground) {
  const cover=new Float32Array(n);
  for(let i=0;i<n;i++) {
    let last=ground[i], path=0;
    for(let k=0;k<layers;k++){
      const j=k*n+i, z=height(j);
      const top=k+1<layers ? (z+height(j+n))/2 : 2*z-last;
      path+=water[codes(j)]*Math.max(0,top-last);
      last=Math.max(last,top);
    }
    cover[i]=-Math.expm1(-35*path);
  }
  return cover;
}

export function surfaceSlice(data,m,n,step) {
  const j=m.steps.indexOf(step), width=m.km?20:5;
  const count=m.surfaceHours ? 1+60*m.surfaceHours/m.minutes : m.steps.length;
  if(j<0 || j>=count || data.byteLength!==2*width*n*count)throw Error("Bad surface pack");
  if(!m.surfaceHours)return new Uint16Array(data,j*width*n*2,5*n).slice();
  // WRF packs separate high and low bytes over the whole timeline.
  const b=new Uint8Array(data),out=new Uint16Array(n*5);
  for(let field=0;field<5;field++){
    const start=(2*field*count+j)*n;
    for(let i=0;i<n;i++)out[field*n+i]=b[start+i]+256*b[start+count*n+i];
  }
  return out;
}

function wrfTiles(m,grid) {
  const tiles=new Map(),total=m.nx*m.ny;
  if(grid.length!==3*total)throw Error("Bad grid");
  for(let y=0;y<m.ny;y+=m.size)for(let x=0;x<m.nx;x+=m.size){
    const w=Math.min(m.size,m.nx-x), n=w*Math.min(m.size,m.ny-y);
    const coords=new Float32Array(3*n);
    for(let i=0;i<n;i+=w)for(let plane=0;plane<3;plane++){
      const j=plane*total+(y+i/w)*m.nx+x;
      coords.set(grid.subarray(j,j+w),plane*n+i);
    }
    tiles.set(x+"_"+y,{n,w,coords});
  }
  return tiles;
}

export function visible(m,grid,{west,east,south,north},km) {
  const mid=(west+east)/2,dy=1.65*km/111;
  const dx=dy/Math.cos(Math.max(Math.abs(north),Math.abs(south))*rad);
  if(!m.km){
    const d=m.tileDegrees||1;
    return m.tiles.filter(key=>{
      const [x,y]=key.split("_").map(Number),c=near(x+d/2,mid);
      return c+d/2>=west-dx && c-d/2<=east+dx && y+d>=south-dy && y<=north+dy;
    });
  }
  const keys=[];
  for(const [key,{coords,n}] of grid){
    for(let i=0;i<n;i++){
      if(coords[i]<south-dy || coords[i]>north+dy)continue;
      const lon=near(coords[n+i],mid);
      if(lon>=west-dx && lon<=east+dx){keys.push(key);break;}
    }
  }
  return keys;
}

// Keep a bounded collection of compact time series and cloud fractions.
// Entries never reference the original multi-hour WRF backing buffer.
export function fieldCache(limit){
  const data=new Map();
  let bytes=0;
  return {
    get bytes(){return bytes;},
    get(key){
      const value=data.get(key);
      if(value){data.delete(key);data.set(key,value);}
      return value;
    },
    put(key,value){
      if(value.byteLength>limit)return;
      if(data.has(key)){bytes-=data.get(key).byteLength;data.delete(key);}
      while(bytes+value.byteLength>limit){
        const oldest=data.keys().next().value;
        bytes-=data.get(oldest).byteLength;data.delete(oldest);
      }
      data.set(key,value);
      bytes+=value.byteLength;
    }
  };
}
export function compactSeries(data,m,n){
  if(!m.km && data.byteLength===10*n*m.steps.length)return new Uint16Array(data);
  const rows=new Uint16Array(5*n*m.steps.length);
  m.steps.forEach((step,j)=>rows.set(surfaceSlice(data,m,n,step),5*n*j));
  return rows;
}

async function loadTile(state,key,options,read) {
  const {m,step,grid,cache,local,f,model}=state;
  const wrf=!!m.km, inline=["hrrr","amps"].includes(model);
  const levels=wrf?49:m.levels||80;
  // A cancelled request must never overwrite a newer time's tile.
  const tile={...(cache.get(key)||grid?.get(key))};
  if(tile.step!==step)tile.surface=null;
  if(tile.step!==step || tile.f!==f)tile.cloud=null;
  tile.step=step;tile.f=f;
  const cloudKey=k=>key+"/"+k;
  if(!f && options.cloud)tile.cloud??=state.clouds.get(cloudKey(step));
  cache.delete(key);
  cache.set(key,tile);
  const needCloud=options.cloud && !tile.cloud;
  const getFrame=k=>read(m.base+k+"/"+key+".bin");
  let g,frame;
  if(!wrf && (!tile.coords || (needCloud && !m.enhancedClouds && !tile.z))){
    if(inline)frame=await getFrame(step);
    g=inline?frame:await getFrame("grid");
    const n=g.byteLength/(inline?27+6*levels:11+2*levels);
    if(!Number.isInteger(n)||!n)throw Error("Bad grid size");
    if(!tile.coords){
      tile.n=n;
      tile.coords=new Float32Array(3*n);
      tile.coords.set(new Float32Array(g,0,2*n));
      tile.coords.set(new Int16Array(g,8*n,n),2*n);
      // Keep elevations for adding Cloud without fetching the same grid again.
      if(!m.enhancedClouds)tile.z=new Uint16Array(g.slice(11*n,(11+2*levels)*n));
    }
  }
  const {n,w,coords}=tile;
  if(options.rain && !tile.surface){
    tile.surface=local?.tiles.get(key);
    if(!tile.surface){
      let rows=state.series.get(key);
      if(!rows){
        const data=await read(wrf ? surfaceRoot(m)+"s-"+key+".bin"
          :m.base+"series/"+key+".bin?hours="+m.steps.join("-"));
        rows=compactSeries(data,m,n);
        state.series.put(key,rows);
      }
      const offset=5*n*m.steps.indexOf(step);
      tile.surface=rows.slice(offset,offset+5*n);
    }
  }
  if(!needCloud)return;
  const ground=coords.subarray(2*n);
  async function compute(k){
    if(wrf){
      const chunk=Math.floor(k/m.interval), count=Math.min(m.interval,m.steps.length-chunk*m.interval);
      const buf=await read(volumeRoot(m,chunk)+chunk+"-"+key+".bin");
      if(buf.byteLength!==n*count*(m.temperature?294:245))throw Error("Bad column size");
      if(m.deltaHeight)restoreHeights(buf,w,n,count);
      // All frames of this hour have arrived. Reduce them now and discard the volume.
      let result;
      for(let i=0;i<count;i++){
        const b=new Uint8Array(buf,i*245*n,245*n);
        const cover=cloudColumn(n,49,j=>b[98*n+j],j=>b[j]+256*b[49*n+j],ground);
        const t=chunk*m.interval+i;
        state.clouds.put(cloudKey(t),cover);
        if(t===k)result=cover;
      }
      return result;
    }
    if(m.enhancedClouds){
      // Native low/middle/high fractions with approximate random overlap.
      const d=new Uint8Array(await getFrame(100+k));
      if(d.length!==32*n)throw Error("Bad cloud diagnostics");
      const result=new Float32Array(n);
      for(let i=0;i<n;i++){
        const a=d[i],b=d[n+i],h=d[2*n+i];
        result[i]=Math.max(a,b,h)<=100?1-(1-a/100)*(1-b/100)*(1-h/100):NaN;
      }
      return result;
    }
    const data=k===step && frame ? frame : await getFrame(k);
    const start=inline?(27+2*levels)*n:16*n;
    const c=new Uint8Array(data,start,n*levels);
    const z=tile.z || new Uint16Array(g.slice(11*n,(11+2*levels)*n));
    const flip=j=>(levels-1-Math.floor(j/n))*n+j%n;
    return cloudColumn(n,levels,j=>c[flip(j)],j=>z[flip(j)],ground);
  }
  async function column(k){
    const cached=state.clouds.get(cloudKey(k));
    if(cached)return cached;
    const result=await compute(k);
    if(!wrf)state.clouds.put(cloudKey(k),result);
    return result;
  }
  let cloud=await column(step);
  if(f>0 && m.steps.includes(step+1)){
    const next=await column(step+1);
    cloud=cloud.slice();
    for(let i=0;i<n;i++)cloud[i]+=f*(next[i]-cloud[i]);
  }
  tile.cloud=cloud;
  if(inline)delete tile.z;
}

// Scatter native model cells into a small Web Mercator raster. Keep a
// native coordinates for pin readings, separate from the smoothed colour wash.
export function raster(tiles,bounds,km) {
  const {west,east,south,north}=bounds,mid=(west+east)/2;
  const top=mercator(north),dy=top-mercator(south),dx=east-west;
  const span=km/(111.2*Math.cos((south+north)*rad/2));
  const size=length=>Math.max(48,Math.min(480,Math.ceil(5*length/span)));
  const width=size(dx), height=size(dy), nPix=width*height;
  const sums=new Float32Array(nPix*3),weights=new Float32Array(nPix);
  const dist=new Float32Array(nPix).fill(.94**2),index=new Int32Array(nPix).fill(-1);
  const samples=[];
  for(const {n,coords,surface,cloud} of tiles){
    if(!coords)continue;
    for(let i=0;i<n;i++){
      const lat=coords[i],lon=near(coords[n+i],mid);
      const cell=km/(111.2*Math.cos(lat*rad));
      const x=(lon-west)*width/dx-.5,y=(top-mercator(lat))*height/dy-.5;
      const sx=cell*width/dx,sy=cell*height/dy;
      const x0=Math.max(0,Math.ceil(x-1.5*sx)),x1=Math.min(width-1,Math.floor(x+1.5*sx));
      const y0=Math.max(0,Math.ceil(y-1.5*sy)),y1=Math.min(height-1,Math.floor(y+1.5*sy));
      if(x0>x1 || y0>y1)continue;
      const sample=samples.length;
      const rain=surface?halves[surface[3*n+i]]:NaN,snow=surface?halves[surface[4*n+i]]:NaN;
      const cover=cloud?.[i]??NaN;
      samples.push(surface?halves[surface[i]]:NaN,surface?halves[surface[n+i]]:NaN,
        surface?halves[surface[2*n+i]]:NaN,rain,snow,cover,lat,lon);
      for(let b=y0;b<=y1;b++)for(let a=x0;a<=x1;a++){
        const d=((x-a)/sx)**2+((y-b)/sy)**2;
        if(d>=2.25)continue;
        const p=b*width+a;
        if(d<dist[p]){dist[p]=d;index[p]=sample;}
        const w=(1-d/2.25)**2/(d+.24);
        weights[p]+=w;
        sums[3*p]+=w*(rain||0);
        sums[3*p+1]+=w*(snow||0);
        sums[3*p+2]+=w*(cover||0);
      }
    }
  }
  for(let p=0;p<nPix;p++){
    const j=index[p];
    for(let c=0;c<3;c++){
      sums[3*p+c]=j<0 || !Number.isFinite(samples[j+3+c]) ? NaN : sums[3*p+c]/weights[p];
    }
  }
  return {width,height,sums,samples:new Float32Array(samples)};
}

let state,controller;
async function draw({id,options,bounds,initial,step,f,local},signal) {
  if(initial)state={...initial,cache:new Map(),series:fieldCache(12*1024**2),clouds:fieldCache(3*1024**2)};
  if(!state.m.steps.includes(step))throw Error("Step outside this run");
  if(state.step!==step || local)state.local=local;
  state.step=step;state.f=f;
  const {m,cache}=state,km=m.km||m.spacingKm||1;
  let bytes=0,requests=0,missed=0,done=0;
  const start=performance.now();
  async function read(url){
    const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
    if(!r.ok)throw Error("Unavailable tile");
    const blob=await r.blob();
    bytes+=blob.size;requests++;
    const bytesOut=await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    signal.throwIfAborted();
    return bytesOut;
  }
  if(m.km && !state.grid){
    state.grid=wrfTiles(m,state.local?.grid||new Float32Array(await read(m.base+"grid.bin")));
  }
  const keys=visible(m,state.grid,bounds,km);
  if(keys.length>(m.km?32:km>=6?30:12))return postMessage({id,message:"Zoom in to see weather"});
  if(!keys.length)return postMessage({id,message:"Outside forecast coverage"});
  let next=0;
  await Promise.all(Array.from({length:3},async()=>{
    while(next<keys.length && !signal.aborted){
      const key=keys[next++];
      try{await loadTile(state,key,options,read);}
      catch(e){if(signal.aborted)return;missed++;}
      if(!signal.aborted)postMessage({id,progress:++done,total:keys.length});
    }
  }));
  if(signal.aborted)return;
  const image=raster(keys.map(k=>cache.get(k)),bounds,km);
  let retained=0;
  for(const [key,t] of [...cache].reverse()){
    const size=(m.km?0:t.coords?.byteLength||0)+(t.surface?.byteLength||0)+(t.cloud?.byteLength||0);
    if(retained+size>5000000){cache.delete(key);continue;}
    retained+=size;
  }
  while(cache.size>64)cache.delete(cache.keys().next().value);
  for(const t of [...cache.values()].reverse()){
    if(!t.z)continue;
    if(retained+t.z.byteLength>5000000)delete t.z;
    else retained+=t.z.byteLength;
  }
  const stats={step,requests,bytes,retained:retained+state.series.bytes+state.clouds.bytes,ms:Math.round(performance.now()-start),tiles:keys.length};
  postMessage({id,image,missed,stats},[image.sums.buffer,image.samples.buffer]);
}
if(typeof WorkerGlobalScope!=="undefined")self.onmessage=({data})=>{
  controller?.abort();
  if(data.cancel)return;
  controller=new AbortController();
  const {signal}=controller;
  draw(data,signal).catch(()=>{if(!signal.aborted)postMessage({id:data.id,message:"Weather unavailable"});});
};
