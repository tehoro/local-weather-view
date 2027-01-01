import {localSurface} from './local-surface.mjs?v=c3af044889a1';
// Sample the local ERA5 pressure-level temperatures on the particle grid.
// The outermost interval spans 7 km because the last cell is at +31 km.
export function profileTemperature(data, hour, x, y, z) {
  const coordinate = m => {
    const km = Math.min(63, Math.max(0, 32 + m / 1000));
    return km < 56 ? km / 8 : 7 + (km - 56) / 7;
  };
  const u = coordinate(x), v = coordinate(y);
  const w = Math.max(0, Math.min(120, z <= 8000 ? z/100 : 80+(z-8000)/200));
  const mix = (a,b,f) => a+(b-a)*f;
  function sample(i) {
    const grid = data.profiles?.[i];
    if (!grid) return data.records[i][0] - 0.0065 * Math.max(0,z-data.height);
    const line = (j,k) => {
      const start = k*81+j*9;
      return mix(grid[start+Math.floor(u)], grid[start+Math.ceil(u)], u%1);
    };
    const layer = k => mix(line(Math.floor(v),k),line(Math.ceil(v),k),v%1);
    return mix(layer(Math.floor(w)),layer(Math.ceil(w)),w%1)/10;
  }
  const i = Math.floor(hour);
  return hour === i ? sample(i) : mix(sample(i),sample(i+1),hour-i);
}
const size=4096*375;
export async function replay(q){
  const id=q.get('era');
  if(!['wahine','nyc','omaha','smoke','gabrielle','dunedin','fairbanks'].includes(id))throw Error('Unknown historical example');
  const path='./era-trial/'+id;
  const [meta,r]=await Promise.all([fetch(path+'.json'),fetch(path+'.bin')]);
  if(!meta.ok||!r.ok)throw Error('Historical sample unavailable. Return to the map.');
  const data=await meta.json();
  const raw=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if(raw.byteLength!==25*size || data.records.length!==25)throw Error('Incomplete historical sample');
  for(const key of ['day','lat','lon','axis','name'])q.set(key,data[key]);
  const preset={wahine:{pitch:-10,step:9},omaha:{pitch:-16,step:8},nyc:{pitch:-23,height:28,step:10}}[id]||{};
  for(const [key,v] of Object.entries({height:data.height,pitch:6,fov:82,step:12,...preset}))if(!q.has(key))q.set(key,v);
  q.set('global',1);
  localSurface(data);
  if(data.surfaces?.length!==25)throw Error('Incomplete historical surface grid');
  data.surfaces.forEach((grid,i)=>data.addSurface(i,grid));
  delete data.surfaces;
  data.locate(data);
  data.temperature=(...args)=>profileTemperature(data,...args);
  data.hour=i=>raw.slice(size*i,size*(i+1));
  data.at=x=>{
    const i=Math.floor(x),f=x-i;
    return data.records[i].map((v,k)=>f?v*(1-f)+data.records[i+1][k]*f:v);
  };
  return data;
}
