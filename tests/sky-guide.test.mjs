import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {celestial} from '../web/night-sky.mjs';
import {project} from '../pages/landmarks.js';
const source=readFileSync('web/sky-labels.mjs','utf8').replace("'./landmarks.js'",JSON.stringify(new URL('../pages/landmarks.js',import.meta.url).href));
const {direction,candidates,createGuide}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const figures=JSON.parse(readFileSync('web/sky-figures.json'));
test('Atlas linework covers all 88 constellations, with valid star pairs',()=>{
 assert.equal(new Set(figures.map(f=>f[0])).size,88);
 for(const [,stars,edges] of figures)for(const [a,b] of edges)assert.ok(stars[a]&&stars[b]&&a!==b);
});
test('Ōtaki at 03 NZDT places the Southern Cross south and Mars and Jupiter northeast',()=>{
 const sky=celestial(Date.UTC(2026,11,20,14),{lat:-40.75,lon:175.14},0,true,[1,8]);
 const looking=bearing=>({x:0,y:0,z:0,turn:-bearing*Math.PI/180,pitch:Math.PI/6,fov:1.55,w:1150,h:820});
 const north=candidates(figures,sky,looking(45));
 assert.deepEqual(north.groups.filter(g=>g.planet).map(g=>g.name),['Mars','Jupiter']);
 const south=candidates(figures,sky,looking(160));
 assert.equal(south.groups.find(g=>g.name==='Southern Cross').lines.length,2);
 for(const star of figures.find(f=>f[0]==='Southern Cross')[1]){
  const [x,y,z]=direction(star,sky);
  assert.ok(project({x,y,z},looking(160)));
  const h=Math.asin(z)*180/Math.PI;
  const bend=.000290888*sky[7]/Math.tan(Math.PI/180*(h+7.31/(h+4.4)));
  const v=[x,y,z-bend/Math.hypot(x,y)];
  const eq=[0,4,8].map(i=>(sky[i]*v[0]+sky[i+1]*v[1]+sky[i+2]*v[2])/Math.hypot(...v));
  assert.ok(Math.abs(Math.atan2(eq[1],eq[0])*180/Math.PI-star[0])<.001);
  assert.ok(Math.abs(Math.asin(eq[2])*180/Math.PI-star[1])<.001);
 }
});

test('sky markers and lines use the current frame even while visibility is pending',async t=>{
 const mock=(name,value)=>{
  const old=globalThis[name];globalThis[name]=value;
  t.after(()=>{if(old===undefined)delete globalThis[name];else globalThis[name]=old});
 };
 mock('fetch',async()=>({json:async()=>figures}));
 mock('GPUBufferUsage',{STORAGE:1,COPY_DST:2,COPY_SRC:4,MAP_READ:8});
 mock('GPUMapMode',{READ:1});
 mock('document',{querySelectorAll:()=>[]});mock('devicePixelRatio',1);
 const noop=()=>{},rings=[],lines=[];
 const ctx={setTransform:noop,setLineDash:noop,beginPath:noop,stroke:noop,fillText:noop,strokeText:noop,
   measureText:()=>({width:50}),clearRect(){rings.length=lines.length=0},moveTo:noop,
   lineTo(x,y){lines.push([x,y])},arc(x,y){rings.push([x,y])}};
 const layer={getContext:()=>ctx,getBoundingClientRect:()=>({left:0,top:0}),dataset:{}};
 const dev={createShaderModule:noop,createComputePipelineAsync:()=>({getBindGroupLayout:noop}),
   createBuffer:()=>({mapAsync:async()=>{},getMappedRange:(_,size)=>new Float32Array(size/4).fill(1).buffer}),
   createBindGroup:noop,pushErrorScope:noop,popErrorScope:async()=>null,queue:{submit:noop,writeBuffer:noop},
   createCommandEncoder:()=>({beginComputePass:()=>({setPipeline:noop,setBindGroup:noop,dispatchWorkgroups:noop,end:noop}),copyBufferToBuffer:noop,finish:noop})};
 const guide=await createGuide(dev,'',{},layer);
 const view={x:0,y:0,z:0,turn:-Math.PI/4,pitch:.5,fov:1.5,w:1150,h:820};
 const frame=m=>celestial(Date.UTC(2026,11,20,14,m),{lat:-40.75,lon:175.14},0,true,[1,8]);
 guide(frame(0),view,[]);
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.ok(rings.length&&lines.length);
 const before=JSON.stringify(lines);
 for(const [time,turn] of [[0,-.69],[20,-.69]]){
   const sky=frame(time),camera={...view,turn};
   guide(sky,camera,[]);
   const [x,y,z]=sky.slice(24,27),jupiter=project({x,y,z},camera);
   assert.ok(rings.some(([u,v])=>Math.hypot(u-jupiter.x,v-jupiter.y)<.001));
   assert.notEqual(JSON.stringify(lines),before);
 }
 guide(null);
 assert.ok(layer.hidden);
});
