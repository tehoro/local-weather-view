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

test('ERA5 uses combined waves, clears the wind adjustment on gaps and covers UTC boundaries',async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original});
  let url,resolve;
  const ready=new Promise(r=>resolve=r);
  globalThis.fetch=async u=>{
    url=new URL(u);
    return {ok:true,json:async()=>({latitude:1,longitude:2,hourly:{
      time:[0,3600,7200],wave_height:[5,6,null],wave_period:[7,8,null],wave_direction:[359,1,null]}})};
  };
  const frame=mount(1800000,5400000,resolve,'archive'),out=new Float32Array(4*sea);
  const tick=t=>frame(out,{lat:1,lon:2},t,0,{x:0,y:0},0,{prepare:()=>[0,0,1,'Estimated']},{ocean:()=>true});
  tick(1800000);await ready;
  assert.equal(url.searchParams.get('models'),'era5_ocean');
  assert.equal(url.searchParams.get('start_hour'),'1970-01-01T00:00');
  assert.equal(url.searchParams.get('end_hour'),'1970-01-01T02:00');
  tick(1800000);assert.equal(out[6],1);assert.equal(out.at(-1),5.5);
  tick(5400000);assert.equal(out[6],0);assert.equal(out.at(-1),0);
});

test('an inland camera cannot see offshore swell through a land barrier',t=>{
  t.after(()=>delete globalThis.GPUBufferUsage);
  globalThis.GPUBufferUsage={STORAGE:1,COPY_DST:2};
  const grid=coast({createBuffer:()=>({}),queue:{writeBuffer(){}}},()=>{});
  const sea={wet:x=>x< -120||x>4000};
  const exposure=b=>grid.prepare(sea,{lat:0,lon:0},0,{x:0,y:0},sea,1,b,8)[2];
  assert.equal(exposure(0),0);
  assert(exposure(180)>.95);
});
