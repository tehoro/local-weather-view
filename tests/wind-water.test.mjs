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

const inland=windSea(),land=new Uint16Array(2048*2048).fill(15000);
inland.frame(rows,12,20,90,pos,pos,land,1,0);
assert.equal(inland.distantWater(),false);
land[(1024+800)*2048+1024]=0;
inland.frame(rows,12,20,90,pos,pos,land,2,0);
assert.equal(inland.nearby(),false);
assert.equal(inland.distantWater(),true);
const waterShader=compose(shader(Object.keys(variants)[0]));
assert.doesNotMatch(waterShader.match(/let flecks=[^;]+;/)[0],/ridge/);
assert.match(waterShader,/foamCrest\*gain/);
const {groundOnly}=await import('../web/wind-water.mjs');
assert.equal(groundOnly(350,-52,64,.75),true);
assert.equal(groundOnly(350,-12,64,.75),false);
assert.equal(groundOnly(350,-52,64,2),false);
assert.equal(groundOnly(5000,-52,64,.75),false);

// At a fixed wind each train advances by sqrt(g k) radians per second.
const initial=sample(1,0).slice(),later=sample(1,.4);
for(let j=8;j<128;j+=4){
  const omega=Math.sqrt(9.81*Math.hypot(initial[j],initial[j+1]));
  assert(Math.abs(initial[j+2]-later[j+2]-.4*omega)<1e-5);
}

// Inland viewpoint with a coast just ahead. The ocean request should follow
// the view, including after a turn without a terrain or position change.
const coastalView=windSea(),shoreDEM=new Uint16Array(2048*2048).fill(15000);
for(let row=0;row<2048;row++)shoreDEM.fill(0,row*2048+1064,(row+1)*2048);
coastalView.frame(rows,12,20,90,pos,pos,shoreDEM,0,0);
assert.equal(coastalView.oceanAhead(pos,0,-12,82,130),true);
assert.equal(coastalView.oceanAhead(pos,Math.PI,-12,82,130),false);
assert.equal(coastalView.oceanAhead(pos,0,72,48,130),false);
assert.equal(s.oceanAhead(pos,0,-15,82,120),false);
