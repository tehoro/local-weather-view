import test from "node:test";
import assert from "node:assert/strict";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import worker from "../worker/fields.mjs";
import {viewpoints} from "../pages/ross.js";
import {available} from "../selector/regions.js";
import areas from "../selector/coverage.json" with {type:"json"};
import {planFields} from "../pages/study.js";

test("all seven Ross Island views are inside AMPS with a renderable station mesh",()=>{
  assert.equal(viewpoints.length,7);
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
