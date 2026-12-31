import {midnight,display,score} from '../web/fireworks.mjs';
import assert from 'node:assert/strict';
globalThis.GPUBufferUsage={VERTEX:1,UNIFORM:2,COPY_DST:4};
let data;
const draw=display({createBuffer(){},createShaderModule(){},createRenderPipeline(){return {getBindGroupLayout(){}}},createBindGroup(){},queue:{writeBuffer(b,o,p,x,n){if(n)data=p.slice(0,n)}}},'rgba8unorm');
const cmd={beginRenderPass(){return {setPipeline(){},setBindGroup(){},setVertexBuffer(){},draw(){},end(){}}}};
function sample(t,u,v){
 data=undefined;draw(cmd,{}, {},2000,1400,t,0,1500,-196,0,0,Math.PI/2,()=>[u,v]);return data;
}
assert.equal(sample(-.001,0,0),undefined);
assert.equal(sample(300,0,0),undefined);
assert.ok(sample(0,0,0).length);
assert.ok(sample(299.999,0,0).length);
const a=sample(15,0,0),b=sample(15,5,0);
assert.ok(a[7]<0);
assert.ok(Math.abs((b[0]-a[0])*(1500+score()[0].y)-75)<.001);
console.log('15s, 5 m/s east:',(b[0]-a[0])*(1500+score()[0].y),'m. Show boundaries passed.');
const plume=sample(20,5,0);
assert.ok(Math.abs((plume[0]-b[0])*(1500+score()[0].y)-25)<.001);
assert.deepEqual(plume,sample(20,5,0));
console.log('Smoke moves 25 m further over next five seconds and repeats at the same time');

for(let year=2025;year<=2030;year++){
 const utc=Date.UTC(year,11,31,11);
 assert.equal(midnight(utc-86400000),utc);
 assert.equal(midnight(utc+300000),utc);
}

import test from 'node:test';
import {prepareFireworks as prepare} from '../web/fireworks.mjs';
test('fireworks prepare once before buildings load and skip ordinary forecasts',async()=>{
  const calls=[],toggle=async on=>calls.push(on),button={setAttribute(){}};
  assert.equal(await prepare(true,true,toggle,button,console),true);
  assert.equal(await prepare(true,false,toggle,button,console),false);
  assert.equal(await prepare(false,true,toggle,button,console),false);
  assert.deepEqual(calls,[true]);
});
test('failed reflection setup leaves adaptive playback available',async()=>{
  const failed=async()=>{throw Error('shader unavailable')};
  assert.equal(await prepare(true,true,failed,{}, {warn(){}}),false);
});
import {fireworksStep,harbourPitch} from '../web/fireworks.mjs';
test('Auckland countdown follows forecast changes and needs both sides of midnight',()=>{
  const steps=Array.from({length:100},(_,i)=>i);
  assert.equal(fireworksStep({run:'2026123006',minutes:20,steps}),87);
  assert.equal(fireworksStep({run:'2026123018',minutes:20,steps}),51);
  assert.equal(fireworksStep({run:'2026123006',minutes:20,steps:steps.slice(0,88)}),null);
  assert.equal(fireworksStep({run:'2027010106',minutes:20,steps}),null);
  assert.equal(harbourPitch(442,775),-11);
  assert.equal(harbourPitch(844,390),3.5);
  assert.equal(harbourPitch(820,1180),3.5);
});
