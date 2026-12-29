import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {terrainSource,stationaryTerrain} from '../web/stationary-terrain.mjs';
import {shader,variants} from '../tools/shaders.mjs';
import {withPreview} from '../tools/cloud-preview.mjs';
const wgsl=withPreview(shader("woods-ray.wgsl"),readFileSync('tools/cloud-preview.wgsl','utf8'));
test("terrain cache uses full float precision and fails closed on shader edits",()=>{
 const src=terrainSource(wgsl);
 assert.match(src,/bitcast<vec4u>\(vec4f\(t,n\)\)/);
 assert.equal(src.match(/textureLoad\(fixedGround/g).length,2);
 assert.throws(()=>terrainSource(wgsl.replace(' var t=entry+.003;','')));
});
test("cached terrain keeps the selective stride in the ground trace only",()=>{
 for(const file of Object.keys(variants)){
  const src=terrainSource(withPreview(shader(file),readFileSync('tools/cloud-preview.wgsl','utf8')));
  const [passes,trace]=src.split('fn traceGround(');
  assert.doesNotMatch(passes,/prevGap|t\+=stride/);
  assert.match(trace,/var prevGap=0\.;[\s\S]*let steep=prevGap-gap[\s\S]*s\.cam\.z<1\.15[\s\S]*prevGap=gap;\s*last=t;\s*t\+=stride;/);
 }
});
test("same camera reuses geometry, movement rebuilds, resize clears, large renders bypass",async()=>{
 globalThis.GPUShaderStage={FRAGMENT:1};
 globalThis.GPUTextureUsage={RENDER_ATTACHMENT:1,TEXTURE_BINDING:2};
 let created=0,freed=0,draws=0;
 const dev={createBindGroupLayout:()=>1,createShaderModule:()=>({getCompilationInfo:async()=>({messages:[]})}),
 createPipelineLayout:()=>2,createRenderPipelineAsync:async x=>x,createBindGroup:()=>3,
 createTexture(){created++;return {createView:()=>4,destroy:()=>freed++}}};
 const cmd={beginRenderPass(){return {setPipeline(){},setBindGroup(){},draw(){draws++},end(){}}}};
 const c=stationaryTerrain(dev,wgsl,{},{},"bgra8unorm");
 const use=(key,w=720,h=500)=>c.select(cmd,{},w,h,key);
 assert.equal(use("one"),undefined);
 await c.complete;
 assert.ok(use("one"));assert.ok(use("one"));assert.equal(draws,1);
 assert.ok(use("two"));assert.deepEqual([draws,freed,created],[2,0,1]);
 assert.ok(use("two",1440,900));assert.deepEqual([draws,freed,created],[3,1,2]);
 assert.equal(use(null),undefined);assert.equal(freed,2);
 assert.equal(use("large",2000,2000),undefined);assert.equal(created,2);
 c.clear();assert.equal(freed,2);
});
