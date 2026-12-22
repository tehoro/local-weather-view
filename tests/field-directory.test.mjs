import worker from '../worker/fields.mjs';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
test('a cached directory serves distinct HRRR ranges and never leaks a pack or stale run',async t=>{
 const cache=new Map(),saved=globalThis.caches;
 globalThis.caches={default:{async match(url){return cache.get(url)?.clone()},async put(url,r){cache.set(url,r)}}};
 t.after(()=>{if(saved)globalThis.caches=saved;else delete globalThis.caches});
 const offsets=Array.from({length:39},(_,i)=>2048+i*2);
 let index=0,tiles=0;const waits=[];
 const store={async get(key,{range}){
   if(range.offset===0){index++;return {size:offsets.at(-1),text:async()=>JSON.stringify({offsets})}}
   tiles++;return {body:String(range.offset)};
 }};
 const fetch=async path=>{
   const r=await worker.fetch(new Request('https://fields.test/'+path),{DATA:store},{waitUntil:p=>waits.push(p)});
   await Promise.all(waits);return r;
 };
 for(let i=1;i<=4;i++)assert.equal(await (await fetch('hrrr/2026122200/'+i+'/-124_37.bin')).text(),String(offsets[i-1]));
 assert.deepEqual([index,tiles],[1,4]);
 assert.equal((await fetch('__field-index/v1/2048/hrrr/2026122200/-124_37.pack')).status,404);
 assert.equal((await fetch('hrrr/2026122200/-124_37.pack')).status,404);
 await fetch('hrrr/2026122212/1/-124_37.bin');
 assert.deepEqual([index,tiles],[2,5]);
});
test('plan reuses geometry across different tile order but never retains the previous hour',()=>{
 const s=readFileSync(new URL('../pages/weather.js',import.meta.url),'utf8');
 const plan=new Function(s.slice(s.indexOf('let lastPlan;'),s.indexOf('async function gridTile'))+'return interpolationPlan')();
 const cells=[{x:0,y:0},{x:0,y:1}];
 const one=plan(new Map([[0,cells]]),1,()=>[[cells[1],0],[cells[0],1]]);
 const two=plan(new Map([[0,cells.map(c=>({...c,step:2})).reverse()]]),1,()=>assert.fail('rebuilt'));
 assert.equal(two.hit,true);assert.equal(one.plan,two.plan);
 assert.equal(two.sorted[two.plan.indices[0]].step,2);
 assert.equal(two.plan.coeff[1],1/1.002);
 cells[1].x+=.001;
 assert.equal(plan(new Map([[0,cells]]),1,()=>[]).hit,false);
 assert.equal(plan(new Map([[0,cells]]),5,()=>[]).hit,false);
});
test('NZ tiles reuse the selected pack directory, including the legacy surface pack',async t=>{
 const cache=new Map(),saved=globalThis.caches;
 globalThis.caches={default:{async match(url){return cache.get(url)?.clone()},async put(url,r){cache.set(url,r)}}};
 t.after(()=>{if(saved)globalThis.caches=saved;else delete globalThis.caches});
 const base='nz/2026122200/m20/chunks/1/';
 const files={'s-14.bin':[8192,3],'s-27.bin':[8195,4]};
 const waits=[];let reads=0;
 const store={async get(key,{range}){
   if(key!==base+'s.pack')return null;
   if(range.offset===0){reads++;return {size:8199,text:async()=>JSON.stringify(files)}}
   return {body:range.offset+':'+range.length};
 }};
 for(const [file,range] of Object.entries(files)){
   const response=await worker.fetch(new Request('https://fields.test/'+base+file),{DATA:store},{waitUntil:p=>waits.push(p)});
   await Promise.all(waits);
   assert.equal(await response.text(),range.join(':'));
 }
 assert.equal(reads,1);
});
