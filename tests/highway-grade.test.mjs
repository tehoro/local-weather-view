import {test} from 'node:test';
import assert from 'node:assert/strict';
import {needed,applyGrades,profiles} from '../pages/highway-grade.mjs';
import {sizes} from '../pages/scenery-index.mjs';

const key=Array.from(sizes.keys())[0];
const p={lon:(Math.floor(key/10000)+.5)/16,lat:(.5-key%10000)/24,bearing:90};
const patch={width:128,height:128,x:64,y:64,dx:.002};
const lane=new Int16Array([-38,0,1200,-15,-10,100,38,0,1220,-15,-10,100,40]);
const grid=()=>new Float32Array(128*128).fill(20);
const sample=(a,col=64,row=64)=>a[row*128+col];
test('only fine, enabled patches can request a road profile',()=>{
 assert.ok(needed(p,patch).includes(key));
 assert.deepEqual(needed({...p,roadGrade:false},patch),[]);
 assert.deepEqual(needed(p,{...patch,dx:.018}),[]);
 assert.deepEqual(needed({lat:46.2,lon:6.14,bearing:220},patch),[]);
});
test('a local grade retains its slope and feathers into both shoulders',()=>{
 const a=grid();
 assert.ok(applyGrades(a,p,patch,[[key,lane]])>0);
 assert.ok(Math.abs(sample(a)-24.2)<.01);
 assert.ok(sample(a,63)<sample(a,65));
 assert.ok(sample(a,64,68)>20 && sample(a,64,68)<sample(a));
 assert.ok(sample(a,64,68)>sample(a,64,60));
 assert.equal(sample(a,64,71),20);
 assert.ok(a.every(Number.isFinite));
});
test('water, other levels, no-data and disabled profiles leave the DEM alone',()=>{
 for(const h of [0,70]){
  const a=grid().fill(h);
  assert.equal(applyGrades(a,p,patch,[[key,lane]]),0);
  assert.ok(a.every(z=>z===h));
 }
 assert.equal(applyGrades(grid(),p,patch,[]),0);
 assert.equal(applyGrades(grid(),{...p,roadGrade:false},patch,[[key,lane]]),0);
});
test('road samples agree after moving and rotating flight patches and do not stack',()=>{
 const a=grid(),b=grid(),c=grid();
 applyGrades(a,p,patch,[[key,lane]]);
 applyGrades(b,p,{...patch,x:20,y:100},[[key,lane],[key,lane]]);
 applyGrades(c,{...p,bearing:0},patch,[[key,lane]]);
 for(let j=-8;j<=8;j++)for(let i=-8;i<=8;i++){
  assert.ok(Math.abs(sample(a,64+i,64+j)-sample(b,20+i,100+j))<.001);
  assert.ok(Math.abs(sample(a,64+i,64+j)-sample(c,64+j,64-i))<.001);
 }
});
test('the road loader rejects incomplete cells and retries on the next request',async t=>{
 const orig=globalThis.fetch;
 t.after(()=>{globalThis.fetch=orig});
 const {gzipSync}=await import('node:zlib');
 const size=sizes.get(key);
 sizes.set(key,gzipSync(new Uint8Array(lane.buffer)).length);
 t.after(()=>sizes.set(key,size));
 let calls=0;
 globalThis.fetch=async()=>new Response(gzipSync(++calls===1?Buffer.from([5,2]):new Uint8Array(lane.buffer)));
 await assert.rejects(profiles(p,patch),/Incomplete/);
 assert.deepEqual([...await profiles(p,patch)],[[key,lane]]);
 assert.deepEqual([...await profiles(p,patch)],[[key,lane]]);
 assert.equal(calls,2);
});
test('high passes decode unsigned two-centimetre heights',()=>{
  const high=lane.slice();high[2]=55000;high[8]=55004;
  const a=grid().fill(1098);
  applyGrades(a,p,patch,[[key,high]]);
  assert.ok(Math.abs(sample(a)-1100.04)<.001);
});

import gradeIndex from '../worker/grade-index.json' with {type:'json'};
import worker from '../worker/residential.mjs';
test('grade ranges cover the uploaded pack and match the viewer index',()=>{
  assert.equal(gradeIndex.packs.length,1);
  assert.equal(sizes.size,7179);
  assert.equal(Object.keys(gradeIndex.tiles).length,sizes.size);
  let end=0;
  for(const [id,length] of sizes){
    assert.deepEqual(gradeIndex.tiles[id],[0,end,length]);
    end+=length;
  }
  assert.equal(end,110903359);
});

test('only indexed grade requests can read a range from R2',async t=>{
  const read=path=>worker.fetch(new Request('https://example.org/'+path),env,{waitUntil(){}});
  const env={LIMIT:{limit:async()=>({success:true})},DATA:{get:async(path,{range})=>{
    assert.equal(path,'trials/residential-v1/'+gradeIndex.packs[0]+'.bin');
    assert.deepEqual(range,{offset:0,length:sizes.get(key)});
    return {body:new Uint8Array(range.length)};
  }}};
  assert.equal((await read('grades-v1/00000000')).status,404);
  assert.equal((await read('grades-v1/'+key+'/')).status,404);
  const saved=globalThis.caches;
  t.after(()=>{if(saved)globalThis.caches=saved;else delete globalThis.caches});
  globalThis.caches={default:{match:async()=>null,put:async()=>{}}};
  const r=await read('grades-v1/'+key);
  assert.equal(r.status,200);
  assert.equal((await r.arrayBuffer()).byteLength,sizes.get(key));
});
