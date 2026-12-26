import assert from 'node:assert/strict';
import fs from 'node:fs';
import {localSurface} from '../pages/local-surface.mjs';
for (const name of ['wahine','nyc','omaha','smoke','gabrielle']){
 const d=JSON.parse(fs.readFileSync(new URL('./examples/'+name+'.json',import.meta.url)));
 const a=localSurface(d);
 d.surfaces.forEach((g,i)=>a.addSurface(i,g));
 let t=performance.now();
 for(let i=0;i<1000;i++)a.locate({lat:d.lat+i*.0001,lon:d.lon});
 console.log(name,'ms per flight update',(performance.now()-t)/1000);
 for (const {lat,lon} of [d,{lat:-41.322,lon:174.836},{lat:d.lat+.12,lon:d.lon-.16}]) {
  if(name!=='wahine'&&lat===-41.322)continue;
  a.locate({lat,lon});
  d.surfaces.forEach((g,i)=>{
   const raw=Buffer.from(g.data,'base64');
   for(let k=0;k<8;k++){
    let sum=0;
    for(let r=0;r<g.h;r++)for(let c=0;c<g.w;c++)sum+=raw.readFloatLE(4*((r*g.w+c)*8+k))*Math.max(0,1-Math.abs(4*lat-g.y+r))*Math.max(0,1-Math.abs(4*lon-g.x-c));
    assert(Math.abs(sum-a.records[i][k>5?k+2:k])<1e-8)
   }
  })
  if(name==='wahine')console.log(lat,lon,d.records[10].slice(0,5))
 }
}
