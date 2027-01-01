import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {targetCoast} from '../web/depths.mjs';
import {shelf} from '../web/shelf.mjs';
import {regionalChoice} from '../pages/roof-regions.mjs';
test('all regional depth assets decode and have valid transform and coverage',()=>{
 const files=JSON.parse(read('pages/depth/international.json'));
 assert.equal(files.length,156);
 for(const [name,lat,lon,w,h,a,b,c,d] of files){
  assert.ok(targetCoast({lat,lon}),name);
  assert.ok(Math.abs(a*d-b*c)>0);
  const raw=gunzipSync(read('pages/depth/'+name+'.bin'));
  assert.equal(raw.length,w*h*2);
  assert.ok(raw.some(x=>x),name)
 }
 assert.equal(targetCoast({lat:-41,lon:175}),false)
});
test('missing satellite data preserves local depth and valid cells blend gradually',()=>{
 const point={lat:50,lon:1};
 const original=globalThis.Worker;
 try{
  const s=shelf(()=>{});
  assert.equal(s.sampler(point,1,0)(0,0,150,9),9);
  globalThis.Worker=class {postMessage(key){this.onmessage({data:{key,z:new Uint16Array(1024**2).fill(30)}})}};
  s.follow(point);
  const f=s.sampler(point,1,0);
  assert.equal(f(0,0,4,9),9);assert.equal(f(0,0,2100,9),9);
  assert.ok(f(0,0,150,9)<5&&f(0,0,150,9)>=3);
 }finally{globalThis.Worker=original}
});
test('streamed footprints defer to an existing detailed city',()=>{
 for(const [lat,lon] of [[50.464,4.867],[49.195,16.61],[53.96,-1.086],[41.142,-8.61]]){
  assert.equal(regionalChoice({lat,lon}),'osm');
  assert.equal(regionalChoice({lat,lon},{lat,lon,radius:10}),undefined)
 }
 assert.equal(regionalChoice({lat:52.37,lon:4.889}),'nl')
});
test('optics screening excludes darkness, ice, overcast and missing temperatures',()=>{
 const src=read('pages/rainbow-worker.js','utf8');
 const probe=Function('aim','rad',src.slice(src.indexOf('function probeMist'),src.indexOf('function closest(',src.indexOf('function probeMist')))+';return probeMist')((date,{alt})=>({alt,north:1,east:0,bearing:180}),Math.PI/180);
 function trial(alt,temp,cloud){
  const p={ground:0,dist:0,i:0};
  return probe({...p,alt},2,0,'glory',10,j=>j*100,j=>cloud[j]||0,()=>temp,()=>p)
 }
 assert.ok(trial(20,6,[0,0,.2]));
 for(const args of [[0,6,[0,.2]],[20,-25,[0,.2]],[20,6,[]],[20,NaN,[0,.2]],[20,6,[0,.2,0,0,0,4,4,4,4,4]]])assert.equal(trial(...args),undefined)
});
