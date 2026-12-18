import test from "node:test";
import assert from "node:assert/strict";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import worker from "../worker/fields.mjs";
import {viewpoints,erebus} from "../pages/ross.js";
import {available} from "../selector/regions.js";
import areas from "../selector/coverage.json" with {type:"json"};
import {planFields} from "../pages/study.js";

test("all eight Ross Island views are inside AMPS with a renderable station mesh",()=>{
  assert.equal(viewpoints.length,8);
  for(const [name,,lat,lon] of viewpoints) assert.deepEqual(available(areas,lat,lon),["amps"],name);
  assert.deepEqual(available(areas,-80,166),[]);
  const groups=JSON.parse(gunzipSync(readFileSync(new URL("../pages/stations.bin",import.meta.url))));
  assert.ok(groups.length>350 && groups.every(([x,y,v])=>v.length%12===0 && v.every(Number.isFinite)));
});
test("AMPS case studies keep the ground layer and southern hemisphere tiles",()=>{
  const jobs=planFields({model:"amps",spacingKm:.89,steps:[38,39],base:"https://example.com/"},{"39/166_-78.bin":123},[38,39]);
  assert.deepEqual(jobs.map(j=>j.key).sort(),["38/166_-78.bin","39/166_-78.bin","ground.bin","series/166_-78.bin","wind/166_-78.bin"]);
});
test("AMPS packs separate hour 39, series and wind",async()=>{
  const offsets=Array.from({length:42},(_,i)=>2048+i);
  const env={DATA:{get:async(k,{range})=>{
    assert.equal(k,"amps/2026121800/166_-78.pack");
    return range.offset?{body:String(range.offset-2048)}:{size:offsets.at(-1),text:async()=>JSON.stringify({offsets})};
  }}};
  for(const [step,i] of [["1",0],["39",38],["series",39],["wind",40],["40",null]]) {
    const res=await worker.fetch(new Request("https://fields.test/amps/2026121800/"+step+"/166_-78.bin"),env);
    if(i===null) assert.equal(res.status,404);
    else assert.equal(await res.text(),String(i));
  }
});
test("AMPS pruning requires authentication and keeps the two published runs",async()=>{
  const deleted=[];
  const env={FORECAST:"test",DATA:{
    get:async key=>{assert.equal(key,"amps/latest.json");return Response.json({run:"2026121800",runs:["2026121800","2026121712"]})},
    head:async()=>({size:99}),
    list:async({prefix})=>prefix==="amps/"?{delimitedPrefixes:["amps/2026121700/","amps/2026121712/","amps/2026121800/","amps/2026121812/","hrrr/2026121700/"]}:{objects:[{key:prefix+"manifest.json"}]},
    delete:async keys=>deleted.push(...keys)
  }};
  const prune=token=>worker.fetch(new Request("https://fields.test/amps/prune",{method:"POST",headers:{Authorization:"Bearer "+token}}),env);
  assert.equal((await prune("wrong")).status,403);
  assert.equal((await prune("test")).status,200);
  assert.deepEqual(deleted,["amps/2026121700/manifest.json"]);
});
test("Erebus follows summit wind in the terrain frame, including direction changes",()=>{
  const p={lat:-77.545,lon:167.16,bearing:0};
  const manifest={steps:[1,2],erebus600:[[5,0,-25,70,3810],[-5,2,-25,70,3800]]};
  const plume=erebus(p,manifest);
  assert.ok(Math.abs(plume.x-2.002)<.01 && Math.abs(plume.y)<.001);
  assert.deepEqual(plume.at(1,.5,8).slice(4,7),[1,0,8]);
  assert.deepEqual(plume.at(2,0,8).slice(4,6),[2,5]);
  const rotated=erebus({...p,bearing:90},manifest);
  assert.ok(Math.abs(rotated.y-plume.x)<.001);
  assert.equal(rotated.at(1,0,0)[4],5);
  assert.equal(erebus(p,{steps:[1]}),null);
});
test("cold, humid air prolongs the condensate and high wind dilutes it",()=>{
  const effect=(t,rh,u=2)=>erebus({lat:-77.527,lon:167.16,bearing:0},
    {steps:[1],erebus600:[[u,0,t,rh,3800]]}).at(1,0,0);
  // At 6 m/s in dry summit air the tail should extend roughly 1.4 km.
  const travel=6*(effect(-24,32,6)[7]-15);
  assert.ok(travel>1200 && travel<1600);
  assert.ok(effect(-26,80)[7]>effect(-26,30)[7]);
  assert.ok(effect(-26,80)[7]>effect(-10,80)[7]);
  assert.ok(Math.abs(effect(-26,80)[3])>Math.abs(effect(-26,80,18)[3]));
});
