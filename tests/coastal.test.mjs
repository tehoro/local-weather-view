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
  globalThis.fetch=async url=>{calls++;checkMarine(url);return {ok:true,json:async()=>fixture({latitude:1,longitude:2,
    hourly:{time:[0,3600],swh1:[1,2],mwp1:[7,9],mwd1:[359,1]}})}};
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

test('Time Machine uses combined ERA5 only and clears the overlap mask on gaps',async t=>{
  const old=globalThis.fetch;
  t.after(()=>globalThis.fetch=old);
  let url,ready;
  const loaded=new Promise(resolve=>ready=resolve);
  globalThis.fetch=async u=>{
    url=u;
    return {ok:true,json:async()=>({latitude:-41.5,longitude:171.5,hourly:{
      time:[0,3600,7200],wave_height:[5,6,null],wave_period:[7,8,null],wave_direction:[359,1,null]}})};
  };
  const out=new Float32Array(4*sea);
  const frame=mount(0,7200000,ready,'archive');
  const tick=time=>frame(out,{lat:-41.766,lon:171.445},time,0,{x:0,y:0},0,{prepare:()=>[0,0,1,'Estimated']},{ocean:()=>true});
  tick(0);await loaded;
  const q=new URL(url).searchParams;
  assert.equal(q.get('models'),'era5_ocean');
  assert.equal(q.get('hourly'),'wave_height,wave_direction,wave_period');
  assert.equal(tick(1800000).B,0);assert.equal(out[6],1);assert.equal(out.at(-1),5.5);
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

test('terrain anchors the shoreline and a change of swell bearing cannot flip the phase gradient',t=>{
  t.after(()=>delete globalThis.GPUBufferUsage);
  globalThis.GPUBufferUsage={STORAGE:1,COPY_DST:2};
  const N=224,L=N*N,writes=new Map();
  const m=coast({createBuffer:()=>({}),queue:{writeBuffer(_,offset,a){writes.set(offset,a.slice())}}},()=>{});
  m.ground=(x,y)=>x<50+20*Math.sin(y/90)?2:0;
  const update=from=>m.prepare({wet:()=>true},{lat:1,lon:10},0,{x:0,y:0},null,1,from,5);
  update(271);
  const centre=4*(112*N+112),bed=writes.get(0),path=writes.get(16*L);
  assert(bed[centre+1]<0 && bed[centre+41]>0);
  for(let i=0;i<L-N;i++)if(i%N<N-1){
    for(const step of [1,N])assert(Math.abs(path[i*4]-path[(i+step)*4])<=4.601);
  }
  update(276);
  const next=writes.get(16*L);
  for(let i=0;i<L;i++)assert.equal(next[i*4],path[i*4]);
});

test('accelerated two-hour Pukerua swell keeps advancing at 600 m',async t=>{
  const prior=globalThis.fetch;
  t.after(()=>{globalThis.fetch=prior});
  globalThis.fetch=async()=>({ok:true,json:async()=>fixture({latitude:-41.026,longitude:174.902,hourly:{
    time:[0,3600,7200],swh1:[.5,.52,.58],mwd1:[271,269,276],mwp1:[4.65,4.8,4.65]}})});
  const out=new Float32Array(1600);
  let done;
  const loaded=new Promise(resolve=>{done=resolve});
  const frame=mount(0,7200000,done);
  const tick=i=>frame(out,{lat:-41.026,lon:174.902},24000*i,243,{x:0,y:0},i/30,{prepare:()=>[0,0,1,'Estimated depths']},{ocean:()=>true},null,0);
  tick(0);await loaded;
  let last;
  for(let i=0;i<=300;i++){
    tick(i);
    const now=out.slice(-24,-4);
    if(last)for(let n=0;n<20;n+=4){
      const drift=600*Math.hypot(now[n]-last[n],now[n+1]-last[n+1]);
      const d=now[n+2]-last[n+2];
      assert(Math.atan2(Math.sin(d),Math.cos(d))+drift<0);
    }
    last=now;
  }
});

test('the offshore wave band completes one cycle per model period at a fixed forecast time',async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original});
  for(const archive of [false,true]){

    const start=archive?1688385600000:0;
    const hourly={time:[start/1000,start/1000+3600],swh1:[1,1],mwp1:[8,8],mwd1:[270,270]};
    globalThis.fetch=async()=>({ok:true,json:async()=>fixture({latitude:-42,longitude:171.5,hourly})});
    let ready;
    const loaded=new Promise(resolve=>ready=resolve);
    const render=mount(start,start+3600000,ready,archive?'archive':null);
    const out=new Float32Array(4*sea);
    const tick=seconds=>render(out,{lat:-42,lon:171.5},start,0,{x:0,y:0},seconds,
      {prepare:()=>[0,0,1,'Estimated']},{ocean:()=>true});
    tick(0);await loaded;
    for(let j=0;j<=20;j++){
      tick(j*.4);
      const angle=out.at(-22)+2*Math.PI*j/20;
      assert(Math.abs(Math.sin(angle))<1e-5&&Math.cos(angle)>0);
      assert(Math.abs(2*Math.PI/Math.hypot(out.at(-24),out.at(-23))-99.924)<.01);
    }
  }
});

import {dispersionTable} from '../web/shore.mjs';
test('finite-depth table matches linear wave theory, including the spatial phase gradient',()=>{
  const table=dispersionTable();
  for(const [period,depth,speed] of [[8,2,4.34],[8,5,6.64],[8,10,8.86],[4,2,4.06],[2,1,2.61]]){
    const k0=(2*Math.PI/period)**2/9.81;
    const u=512*Math.sqrt(k0*depth),i=Math.floor(u);
    const ratio=table[4*i]*(1-u+i)+table[4*i+4]*(u-i);
    assert(Math.abs(9.81*period/(2*Math.PI*ratio)-speed)<.01);
    const slope=(table[4*i+5]-table[4*i-3])/(4*i/512**2);
    assert(Math.abs(1-slope-table[4*i])<.002);
  }
});

import {shortSea} from '../web/swell.mjs';
test('period proxy smoothly broadens short seas only',()=>{
  assert.equal(shortSea(4.5),1);
  assert.equal(shortSea(6.25),.5);
  assert.equal(shortSea(8.6),0);
});

function fixture({latitude:lat,longitude:lon,hourly:{time,...fields}}){
 return {time,cells:[{lat,lon,...fields}],latitude:lat,longitude:lon,hourly:{time,wave_height:fields.swh1,wave_period:fields.mwp1,wave_direction:fields.mwd1,swell_wave_height:fields.swh1,swell_wave_period:fields.mwp1,swell_wave_direction:fields.mwd1}};
}
test('live forecasts have no substitution of secondary swell or combined waves if primary is absent',async t=>{
 const old=globalThis.fetch;
 t.after(()=>{globalThis.fetch=old});
 let done;
 const loaded=new Promise(resolve=>done=resolve);
 globalThis.fetch=async()=>({ok:true,json:async()=>({latitude:1,longitude:2,hourly:{time:[0],wave_height:[4],wave_direction:[210],wave_period:[8],secondary_swell_wave_height:[3],secondary_swell_wave_period:[9],secondary_swell_wave_direction:[210]}})});
 const frame=mount(0,0,done),out=new Float32Array(4*sea).fill(1);
 const tick=()=>frame(out,{lat:1,lon:2},0,0,{x:0,y:0},0,null,{ocean:()=>true});
 tick();await new Promise(resolve=>setImmediate(resolve));assert.equal(tick(),null);assert(out.slice(-24).every(x=>x===0));assert.equal(out[6],0);
});

function checkMarine(url){
 const p=new URL(url).searchParams;
 assert.equal(p.get('models'),'meteofrance_wave');
 assert.equal(p.get('hourly'),'swell_wave_height,swell_wave_direction,swell_wave_period');
}
test('nearby sea behind a camera does not start a marine download',async t=>{
 const old=globalThis.fetch;
 t.after(()=>{globalThis.fetch=old});
 let calls=0;
 globalThis.fetch=async()=>{calls++;return {ok:false}};
 const frame=mount(0,3600000,()=>{}),out=new Float32Array(4*sea);
 const tick=visible=>frame(out,{lat:1,lon:2},0,0,{x:0,y:0},0,null,{ocean:()=>true},null,0,()=>visible);
 tick(false);assert.equal(calls,0);tick(true);tick(true);assert.equal(calls,1);
});

test('compressed playback keeps the offshore phase advancing across both shore grids', async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original});
  for(const historical of [false,true]){
    const fields=historical?['wave_height','wave_period','wave_direction']:
      ['swell_wave_height','swell_wave_period','swell_wave_direction'];
    const hourly={time:[0,3600],[fields[0]]:[.64,.7],[fields[1]]:[10.25,8.55],[fields[2]]:[280,309]};
    globalThis.fetch=async()=>({ok:true,json:async()=>({latitude:1,longitude:2,hourly})});
    let ready;
    const loaded=new Promise(resolve=>ready=resolve);
    const frame=mount(0,3600000,ready,historical?'archive':null);
    const out=new Float32Array(4*sea);
    const draw=seconds=>frame(out,{lat:1,lon:2},seconds*360000,216,{x:0,y:0},seconds,
      {prepare:()=>[0,0,1,'LINZ']},{ocean:()=>true},null,1);
    draw(0);
    await loaded;
    assert(draw(0));
    let last=out.slice(-24);
    for(let i=1;i<=300;i++){
      assert(draw(i/30));
      const next=out.slice(-24);
      for(let j=0;j<20;j+=4){
        const change=next[j+2]-last[j+2];
        const advance=-Math.atan2(Math.sin(change),Math.cos(change));
        const drift=4600*Math.hypot(next[j]-last[j],next[j+1]-last[j+1]);
        assert(advance>0 && drift<advance*.35);
      }
      last=next;
    }
  }
});
