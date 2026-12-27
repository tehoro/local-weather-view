import test from 'node:test';
import assert from 'node:assert/strict';
import {coast} from '../web/shore.mjs';
import {mount} from '../web/swell.mjs';
import {vectors as wind} from '../web/wind-water.mjs';
import {vectors as sea} from '../web/surf-water.mjs';

test('incoming swell turns towards a straight beach and land screens outgoing waves',t=>{
  t.after(()=>delete globalThis.GPUBufferUsage);
  globalThis.GPUBufferUsage={STORAGE:1,COPY_DST:2};
  let path,writes=0;
  const dev={createBuffer:()=>({}),queue:{writeBuffer(_,offset,a){
    assert(a.every(Number.isFinite));
    if(offset===16*224*224)path=a.slice();
    writes++;
  }}};
  const model=coast(dev,()=>{});
  const update=from=>model.prepare({wet:x=>x>=0},{lat:1,lon:10},0,{x:0,y:0},null,1,from,8);
  update(75);
  const i=(112*224+115)*4,angle=75*Math.PI/180;
  const turned=Math.atan2(Math.abs(Math.sin(angle)+path[i+2]),Math.cos(angle)-path[i+1]);
  assert(turned<55*Math.PI/180);
  const before=writes;
  update(75);
  assert.equal(writes,before);
  update(0);
  assert(path[i+3]<.01);
  update(180);
  assert(path[i+3]>.5);
});

test('swell skips inland views, interpolates across north and clears stale hours',async t=>{
  assert.equal(sea,wind+6);
  const out=new Float32Array(4*sea);
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original});
  let calls=0,ready,direction;
  const loaded=new Promise(resolve=>ready=resolve);
  globalThis.fetch=async()=>{calls++;return {ok:true,json:async()=>({latitude:1,longitude:2,
    hourly:{time:[0,3600],swell_wave_height:[1,2],swell_wave_period:[7,9],swell_wave_direction:[359,1]}})}};
  const swell=mount(0,3600000,ready);
  const shore={prepare(...args){direction=args[6];return [0,0,1,'LINZ + estimated']}};
  const update=(time,ocean)=>swell(out,{lat:1,lon:2},time,0,{x:0,y:0},0,shore,{ocean:()=>ocean},null,1);
  update(0,false);
  assert.equal(calls,0);
  update(0,true);
  await loaded;
  assert(update(1800000,true).linz);
  assert.equal(out.at(-1),1.5);
  assert.equal(direction,0);
  update(7200000,true);
  assert(out.slice(-24).every(n=>n===0));
  assert.equal(calls,1);
});
