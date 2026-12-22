import test from "node:test";
import assert from "node:assert/strict";
import {cloudColumn,raster,surfaceSlice,visible} from "../pages/map-weather-worker.mjs";
import {surfaceBytes} from "../pages/wrf.js";

test("map surface slice matches the WRF reader, including rolling prefixes",()=>{
  const m={km:1,steps:[0,1,2],minutes:20,surfaceHours:1},n=3;
  const bytes=Uint8Array.from({length:40*4*n},(_,i)=>(i*79+11)%255);
  const all=surfaceBytes(bytes.buffer,n,3,4);
  for(const step of m.steps){
    assert.deepEqual(surfaceSlice(bytes.buffer,m,n,step),
      new Uint16Array(all,step*40*n,5*n));
  }
  assert.throws(()=>surfaceSlice(bytes.buffer,m,n,3));
});

test("ICON and HRRR use the index in the active run, including nonzero starts",()=>{
  const bytes=Uint16Array.from({length:30},(_,i)=>i);
  const m={steps:[1,2,3]};
  assert.deepEqual(surfaceSlice(bytes.buffer,m,2,2),bytes.slice(10,20));
  assert.throws(()=>surfaceSlice(bytes.buffer.slice(2),m,2,2));
});

test("column estimate uses metres above the model terrain and converts g to kg",()=>{
  const q=cloudColumn(3,2,i=>[0,80,80,0,0,0][i],i=>i<3?1050:1150,[1000,1000,1100]);
  assert.equal(q[0],0);
  assert.ok(Math.abs(q[1]+Math.expm1(-35*100*Math.expm1(4)/1e7))<1e-7);
  assert.equal(q[2],0);
});

test("view bounds allow a grid halo, longitude wrap and WRF edge tiles",()=>{
  const b={west:179.9,east:180.2,south:-42,north:-41.8};
  assert.deepEqual(visible({tiles:["-180_-42","179_-42","20_20"]},null,b,1),
    ["-180_-42","179_-42"]);
  const grid=new Map([["0_0",{n:1,coords:[-42.005,-179.9,400]}],
    ["24_0",{n:1,coords:[-44,-179.9,50]}]]);
  assert.deepEqual(visible({km:1},grid,b,1),["0_0"]);
});

test("rain, snow and cloud remain separate, missing data stays distinct from dry",()=>{
  const b={west:-.02,east:.02,south:-.02,north:.02};
  const t={n:1,coords:[0,0,120],surface:[0,0,0,0x3c00,0x4000],cloud:[.5]};
  const {width,height,sums,samples}=raster([t],b,1);
  const i=3*(Math.floor(height/2)*width+Math.floor(width/2));
  assert.deepEqual([...sums.slice(i,i+3)],[1,2,.5]);
  assert.ok(Number.isNaN(sums[0]));
  assert.deepEqual([...samples],[0,0,0,1,2,.5,0,0]);
  const dry=raster([{...t,surface:[0,0,0,0,0],cloud:null}],b,1);
  assert.equal(dry.sums[i],0);
  assert.ok(Number.isNaN(dry.sums[i+2]));
});

import {compactSeries,fieldCache} from "../pages/map-weather-worker.mjs";

test("scrubbing keeps five surface fields per cell in visible forecast order",()=>{
  const m={km:1,steps:[0,1,2],minutes:20,surfaceHours:1},n=3;
  const data=Uint8Array.from({length:40*4*n},(_,i)=>(i*37+31)%251).buffer;
  const rows=compactSeries(data,m,n);
  assert.equal(rows.byteLength,10*n*m.steps.length);
  for(const step of [2,0,1,2]){
    assert.deepEqual(rows.slice(step*5*n,(step+1)*5*n),surfaceSlice(data,m,n,step));
  }
  const hourly={steps:[1,2,3]},icon=data.slice(0,10*n*3);
  assert.deepEqual(compactSeries(icon,hourly,n).slice(10*n),surfaceSlice(icon,hourly,n,3));
  assert.throws(()=>compactSeries(icon.slice(2),hourly,n));
});

test("timeline cache bounds decoded bytes, promotes revisits and handles replacements",()=>{
  const cache=fieldCache(16);
  const a=new Float32Array(2),b=new Uint8Array(8);
  cache.put("a",a);
  cache.put("b",b);
  assert.equal(cache.get("a"),a);
  cache.put("c",b);
  assert.equal(cache.get("b"),undefined);
  assert.equal(cache.get("a"),a);
  cache.put("c",new Uint8Array(4));
  assert.equal(cache.bytes,12);
  cache.put("oversize",new Uint8Array(17));
  assert.equal(cache.get("oversize"),undefined);
  assert.equal(cache.bytes,12);
});
