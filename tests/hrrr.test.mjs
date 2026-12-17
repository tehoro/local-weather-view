import test from "node:test";
import assert from "node:assert/strict";
import areas from "../selector/coverage.json" with {type:"json"};
import {available} from "../selector/regions.js";
import {hasSnowRate} from "../web/meteogram.js";
import {planFields} from "../pages/study.js";
import worker, {pruneHRRR} from "../worker/fields.mjs";

test("HRRR follows the projected grid through southern Canada and Nova Scotia",()=>{
  for(const [lat,lon] of [[34.13,-118.32],[37.8,-122.4],[39.98,-105.27],[44.65,-63.57],[49.29,-123.12]])
    assert.deepEqual(available(areas,lat,lon),["hrrr"]);
  assert.deepEqual(available(areas,46.136,-60.194),[]);
});
test("a single measurable interval shows snow throughout the selected timeline",t=>{
  const row=n=>[2,0,0,1,n];
  assert.equal(hasSnowRate([null,row(-1),row(NaN),row(null),row(.049)]),false);
  assert.equal(hasSnowRate([row(0),row(.05),row(0)]),true);
  const saved=globalThis.Units;
  t.after(()=>{if(saved===undefined)delete globalThis.Units;else globalThis.Units=saved});
  globalThis.Units={unit:()=>"in/h"};
  assert.equal(hasSnowRate([row(.012)]),false);
  assert.equal(hasSnowRate([row(0),row(.013)]),true);
});
test("HRRR case studies use one frame per tile per hour with surface and wind",()=>{
  const m={model:"hrrr",base:"https://example.org/",steps:[1,2],spacingKm:3};
  const jobs=planFields(m,{"1/-123_37.bin":15,"2/-123_37.bin":17},[1,2]);
  assert.deepEqual(jobs.map(j=>j.key).sort(),["1/-123_37.bin","2/-123_37.bin","series/-123_37.bin","wind/-123_37.bin"]);
});
test("HRRR reads only requested ranges. Raw packs and private data remain restricted",async()=>{
  const offsets=Array.from({length:39},(_,i)=>2048+2*i);
  const env={DATA:{get:async(key,{range})=>{
    assert.equal(key,"hrrr/2026121718/-123_37.pack");
    if(range.offset===0)return {size:offsets.at(-1),text:async()=>JSON.stringify({offsets})};
    assert.equal(range.length,2);
    return {body:String(range.offset)};
  }}};
  const read=(path,method="GET")=>worker.fetch(new Request("https://fields.test/"+path,{method}),env);
  for(const [step,i] of [["1",0],["36",35],["series",36],["wind",37]]){
    const response=await read("hrrr/2026121718/"+step+"/-123_37.bin");
    assert.equal(await response.text(),String(offsets[i]));
  }
  for(const key of ["hrrr/2026121718/37/-123_37.bin","hrrr/2026121718/-123_37.pack","private/hrrr/2026121712/manifest.json"])
    assert.equal((await read(key)).status,404);
  assert.equal((await read("hrrr/prune","POST")).status,403);
});
test("cleanup keeps two complete HRRR runs and any newer upload",async()=>{
  const runs=["2026121718","2026121712"];
  const deleted=[];
  const store={
    get:async()=>Response.json({run:runs[0],runs}),
    head:async()=>({size:100}),
    list:async({prefix})=>prefix==="hrrr/"?{delimitedPrefixes:["hrrr/2026121706/","hrrr/2026121712/","hrrr/2026121718/","hrrr/2026121800/","ch1/2026121700/"]}:{objects:[{key:prefix+"manifest.json"}]},
    delete:async keys=>deleted.push(...keys),
  };
  assert.equal(await pruneHRRR(store),1);
  assert.deepEqual(deleted,["hrrr/2026121706/manifest.json"]);
  store.head=async()=>null;
  await assert.rejects(pruneHRRR(store),/Missing retained/);
  runs.pop();
  assert.equal(await pruneHRRR(store),0);
  assert.equal(deleted.length,1);
});
