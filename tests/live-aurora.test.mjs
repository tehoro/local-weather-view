import {readFileSync} from 'node:fs';
import {prepare,samplePoints,assess} from '../web/live-aurora.mjs';
import assert from 'node:assert/strict';
for(const p of [{lat:64.91,lon:-147.78},{lat:-45.912,lon:170.504},{lat:-36.83,lon:174.76}]){
 const t=Date.UTC(2027,0,1)-p.lon/15*3600000;
 const model=await prepare(t,p.lat,f=>Uint8Array.from(readFileSync('time-machine/aurora/data/'+f+'.bin')).buffer);
 const points=samplePoints(model,p);
 const vals=[0,2,4,5,6,7,8,9].map(k=>assess(model,p,points,t,k)?.score||0);
 assert(vals.at(-1)>.115);
 assert.equal(assess(model,p,points,t,NaN),null);
 assert.equal(assess(model,p,samplePoints(model,p,()=>91),t,9),null);
 if(p.lat<0){assert.equal(assess(model,p,points,t+43200000,9),null);assert(vals[0]<.115)}
}
import {geoRow} from '../web/live-aurora.mjs';
for(const sign of [-1,1]){
 const a=new Uint8Array(65160);
 for(let i=0;i<360;i++)for(let j=55;j<75;j++)a[i*181+90+j*sign]=70;
 const l=geoRow(a,sign),opposite=geoRow(a,-sign);
 assert.equal(l[66]&255,255);
 assert.equal(opposite[66]&255,0);
 assert.equal(l[66],l[9566]);
}
console.log("OVATION mapping passed for both hemispheres");
import {sightline} from '../web/live-aurora.mjs';
const a=new Uint8Array(242*4096),b=a.slice();
for(let k=10;k<=20;k++)for(let x=33;x<40;x++) b[(k*4096+32*64+x)*2]=180;
const path={a,b,x:0,y:0,z:0,angle:0,f:0};
assert.equal(sightline(path,45).trans,1);
const mid=sightline({...path,f:.5},45).trans;
assert(mid<1&&mid>sightline({...path,f:1},45).trans);
assert.equal(sightline({...path,f:1,angle:Math.PI},45).trans,1);
assert.equal(sightline({...path,f:1,z:3000},45).trans,1);
