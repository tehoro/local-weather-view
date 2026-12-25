import test from 'node:test';
import assert from 'node:assert/strict';
import {geometry,overpassIndex,projectDecks,bridges} from '../web/nz-bridges.mjs';
import {records,ramps} from '../pages/crossing-data.mjs';
import {mesh} from '../pages/buildings.js';

test('reviewed records require exact coordinates, height, flags and offset',()=>{
 let count=0;
 for(const [key,rows] of Object.entries(records))for(const signature of Object.values(rows)){
  const head=signature.split(',').map(Number);
  const data=Int16Array.from([...head,...Array(head[2]).fill(0)]);
  const tile={key,x:0,y:0,scale:1,refine:true};
  assert(mesh(data,tile,()=>1).length);
  tile.crossingRecords={0:signature};
  assert.equal(mesh(data,tile,()=>1).length,0);
  for(const k of [3,4,head.length-1]){
   data[k]++;
   assert(mesh(data,tile,()=>1).length);
   data[k]--;
  }
  count++;
 }
 assert.equal(count,175);
});
test('added roads and paths build finite meshes in their local coordinates',()=>{
 const unique=new Set();
 for(const [key,items] of Object.entries(ramps)){
  const [i,j]=key.split('_').map(Number);
  const projected=projectDecks({lon:(i+.5)/20,lat:-(j+.5)/20,refine:true},items);
  for(const d of projected){
   unique.add(d.id);
   assert(d.half>0 && d.points.length>=4);
   assert(d.points.every(p=>Math.hypot(p.x,p.y)<12000));
   const g=geometry([d]);
   assert(g.length>0 && g.every(Number.isFinite));
  }
 }
 assert.equal(unique.size,66);
 assert(unique.has(372291684) && unique.has(1098188827));
});
test('crown reaches across a spatial cell boundary but short plants and trees on higher banks remain',()=>{
 const decks=[{half:4,offset:0,points:[{x:-20,y:57,z:15,nx:0,ny:-1},{x:20,y:57,z:15,nx:0,ny:-1}]}];
 const a=overpassIndex(decks),b=overpassIndex(decks,true);
 assert(!a(0,65,0,20,5));
 assert(b(0,65,0,20,5));
 assert(!b(0,65,0,5,5));
 assert(!b(0,65,18,20,5));
 assert(!b(0,69,1,20,5));
});
test('a new crossing cell works without a base cell fetch',async t=>{
 const before=globalThis.GPUBufferUsage;
 globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2};
 t.after(()=>{if(before)globalThis.GPUBufferUsage=before;else delete globalThis.GPUBufferUsage});
 const [key,rows]=Object.entries(ramps)[0];
 const [i,j]=key.split('_').map(Number);
 const loc={lat:-(j+.5)/20,lon:(i+.5)/20,refine:true,crossings:{ramps:{[key]:rows}}};
 const reads=[];
 const layer=bridges({createBuffer:()=>({destroy(){}}),queue:{writeBuffer(){}}},loc,()=>{},async k=>{reads.push(k);return []});
 layer.follow(0,0,true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(reads,['index']);
 assert(layer.ready);
 assert.equal(layer.decks.length,rows.length);
});
