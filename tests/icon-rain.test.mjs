import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profile,rainInputs} from '../pages/icon-rain.js';
import {chooseView} from '../pages/rainbow-worker.js';
function example(mass,rate,conv=0,temp=[125,150,157,162],cloud=[120,105,0,0]) {
  const out=new Uint8Array(4);
  profile([1750,1250,750,250],temp,cloud,0,1,0,mass,rate,conv,out,new Float64Array(4));
  return Array.from(out,x=>Math.expm1(x/20)/1e4);
}
test('grid rain conserves column mass and reduces near-surface virga',()=>{
  const wet=example(.2,3),dry=example(.2,0);
  for(const a of [wet,dry]){
    assert.equal(a[0],0);
    assert.ok(Math.abs(.5*a.reduce((s,x)=>s+x)-.2)<.006);
  }
  assert.ok(dry.at(-1)<wet.at(-1));
});
test('no grid rain from hourly accumulation alone, no convection without supporting cloud or warmth',()=>{
  for(const a of [example(0,6),example(.1,1,1,[120,130,135,140]),example(0,0,2,undefined,[0,0,0,0])])
    assert.deepEqual(a,[0,0,0,0]);
  assert.ok(example(0,0,1).at(-1)>0);
});
test('rain input cache shares loads and retries invalid tiles',async()=>{
  const m={steps:[1,2],base:'https://example.org/eu/run/',rainColumns:1};
  await assert.rejects(rainInputs(m,'tile',2,async()=>new ArrayBuffer(2)));
  let count=0;
  const load=async()=>{count++;return new ArrayBuffer(24)};
  await Promise.all([1,2].map(()=>rainInputs(m,'tile',2,load)));
  assert.equal(count,1);
});
test('coarse finder avoids treetop occlusion while keeping existing native heights',()=>{
  const view={dist:0,score:1};
  assert.equal(chooseView(view,()=>.014,false,true),null);
  assert.equal(chooseView(view,()=>1,false,true).height,50);
  assert.equal(chooseView(view,()=>1,false).height,5);
});
