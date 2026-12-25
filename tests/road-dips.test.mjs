import test from 'node:test';
import assert from 'node:assert/strict';
import {applyGrades} from '../pages/highway-grade.mjs';
import {dips} from '../pages/road-dips.mjs';

const patch={x:32,y:32,width:64,height:64,dx:.002};
test('all surveyed strips lift a central notch, leaving distant ground intact',()=>{
 for(const row of dips){
  const [lon,lat,angle,z,grade,start,end,left,right]=row;
  assert(row.every(Number.isFinite) && start<0 && end>0 && Math.abs(grade)<.12);
  const p={lon,lat,bearing:angle*180/Math.PI};
  const grid=new Float32Array(4096).fill(Math.max(.1,z-4));
  const original=grid[0];
  applyGrades(grid,p,{...patch},Object.assign([],{dips:[row]}));
  assert(Math.abs(grid[32*64+32]-z)<.001);
  assert.equal(grid[0],original);
  assert(grid.every(n=>Number.isFinite(n)&&n>=original));
 }
});
test('rotated and streamed patches use the same ground location and preserve real rises',()=>{
 const [lon,lat,a,z,g]=dips[0],profile=Object.assign([],{dips:[[lon,lat,0,z,.03,-5,5,3,4]]});
 const p={lon,lat,bearing:90};
 const grid=new Float32Array(4096).fill(z-1);
 const rotated={...patch,x:10,y:12};
 const centre=12*64+10;
 grid[centre+1]=z+1;
 applyGrades(grid,p,rotated,profile);
 assert(Math.abs(grid[centre+128]-z-.12)<.001);
 assert(Math.abs(grid[centre+1]-z-1)<.001);
 assert(Math.abs(grid[centre+5]-z+1)<.001);
 for(const params of [{...p,roadGrade:false}]){
  const old=grid.slice();assert.equal(applyGrades(grid,params,{...patch},profile),0);assert.deepEqual(grid,old);
 }
});
