import test from 'node:test';
import assert from 'node:assert/strict';
import {mesh,roofLevels} from '../pages/buildings.js';

test('roof bands follow the camera in projected metres and restore detail at rest',()=>{
  const footprint=[1,4,6,40,1,4,0,0,100,0,100,100,0,100,0,1,2,0,2,3];
  const data=new Int16Array([...footprint,...footprint,...footprint]);
  const a=[0,0,300],b=[1000,0,300],c=[1000,1000,300],d=[0,1000,300],r=[500,500,520];
  const xyz=new Int16Array([a,b,r,b,c,r,c,d,r,d,a,r,a,b,b,c,c,d,d,a].flat());
  const tile={x:1500,y:-200,basis:[0,1,-1,0],hipped:false,
    roofs:new Map([[footprint.length,{cx:0,cy:0,n:12,w:8,xyz}]])};
  const ground=()=>12;
  const lod=roofLevels(data,tile,ground);
  const vertices=()=>lod.vertices.subarray(0,lod.length);
  const full=mesh(data,tile,ground),far=mesh(data,{...tile,roofs:null},ground);
  const move=(d,still=false)=>lod.pick(1500+d,-200,still);
  assert.ok(move(290));
  assert.deepEqual(vertices(),full);
  assert.equal(move(310),false);
  assert.ok(move(370));
  assert.equal(lod.length,far.length);
  assert.notDeepEqual(vertices(),far);
  assert.equal(move(820),false);
  assert.ok(move(860));
  assert.deepEqual(vertices(),far);
  assert.ok(move(860,true));
  assert.deepEqual(vertices(),full);
});
