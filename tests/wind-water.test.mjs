import assert from 'node:assert/strict';
import {windSea,history,trace,compose,vectors} from '../web/wind-water.mjs';

const rows=Array.from({length:14},()=>[0,12,0]);
const h=history(rows,12,20,90);
assert.ok(Math.abs(h.dir)<1e-6);
assert.ok(history(rows,0,20,90).reach<h.reach);
const shift=rows.map((r,k)=>k<12?[0,-12,0]:r);
assert.ok(history(shift,12,20,90).reach<h.reach*.3);
assert.deepEqual(history(shift,12,20,90),history(shift.slice(0,13),12,20,90));
assert.equal(history([],0,20,0),null);
assert.ok(trace(x=>x>-600,0,0,0)<700);
assert.ok(trace(x=>x>-600,0,0,Math.PI)>29000);
const s=windSea(),pos={x:0,y:0},dem=new Uint16Array(2048*2048);
const sample=(rev=0,t=0)=>s.frame(rows,12,20,90,pos,pos,dem,rev,t);
const state=sample().slice();
assert.equal(state.length,4*vectors);
assert.ok(state.every(Number.isFinite));
assert.ok(state[128+528]>15000);
assert.notEqual(sample(0,1)[10],state[10]);
assert.deepEqual(state,sample());
assert.ok(s.nearby());
dem.fill(15000);
// Far-off water seen from inland uses a short fallback fetch without tracing rays.
assert.equal(sample(1)[128+528],1200);
assert.equal(s.visible(pos,0,82),false);
assert.ok(!s.nearby());
s.lakes(new Uint8Array(128*128*4).fill(255),128);
assert.ok(sample(1)[128+528]>29000);
assert.ok(s.nearby());
import {variants,shader} from "../tools/shaders.mjs";
for(const name of Object.keys(variants)){
 const code=compose(shader(name));
 assert.ok(code.includes('localWaves(water,pos'));
 assert.ok(code.includes('localWaves(bg,x'));
}
