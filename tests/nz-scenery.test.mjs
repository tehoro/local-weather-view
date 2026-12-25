import test from 'node:test';
import assert from 'node:assert/strict';
import {connect,overpassIndex,projectDecks,geometry} from '../web/nz-bridges.mjs';
import {applyGrades} from '../pages/highway-grade.mjs';
import {mesh} from '../pages/buildings.js';
import {removals} from '../pages/scenery-fixes.mjs';


test('crossings shelter low vegetation and suppress crowns reaching the slab',()=>{
 const crossing=overpassIndex([{half:5,offset:1,points:[{x:-50,y:0,z:12,nx:0,ny:-1},{x:70,y:0,z:15,nx:0,ny:-1}]}]);
 assert(!crossing(0,-2,1,6,3));
 assert(crossing(-1,0,2,13,3));
 assert(crossing(65,-1,5,10,1));
 assert(!crossing(-7,11,5,20,2));
 assert(!crossing(99,-1,5,30,2));
});
test('Ōtaki cell order and duplicate refreshes preserve the verified join',()=>{
 const loc={lon:175.16,lat:-40.758,refine:true};
 const row=(id,x)=>[id,5.9,1,2,0,0,0,[x,2416000,2610,0,x+400,2416100,2615,82,x+1400,2416300,2630,80,x+1800,2416400,2620,0],0];
 const [a,b]=projectDecks(loc,[row(462276036,1604348),row(462276039,1608428)]);
 const alone=connect(new Map([[a.id,a]]));
 assert.equal(alone.get(a.id),a);
 const joined=connect(new Map([[b.id,b],[a.id,a]]));
 assert.equal(joined.size,1);
 assert.equal(joined.get(a.id).revision,b.id);
 assert.equal(a.points.length,4);
 assert(geometry([...joined.values()]).every(Number.isFinite));
});
test('rail grade is narrow, masked at the centre and leaves the banks alone',()=>{
 const key=28000980;
 const p={lon:(2800+.5)/16,lat:(.5-980)/24,bearing:90,refine:true};
 const patch={width:128,height:128,x:64,y:64,dx:.002};
 const rail=new Int16Array([-45,0,1200,0,0,100,45,0,1200,0,0,100,-21]);
 const grid=new Float32Array(128*128).fill(23);
 applyGrades(grid,p,patch,[[key,rail]]);
 assert.equal(grid[64*128+64],24);
 assert.equal(grid[68*128+64],23);
 assert.equal(patch.corridors.length,2048);
 assert(patch.corridors[8+64*16]&1);
 assert(!(patch.corridors[8+66*16]&1));
});
test('new removals require exact coordinates, no measurement, and an NZ tile',()=>{
 const [key,items]=[...removals].find(([k])=>k==='b_1782_5485');
 const header=items[0].split(',').map(Number);
 const data=new Int16Array([...header,...Array(header[2]).fill(0)]);
 const tile={key,x:0,y:0,scale:1}, ground=()=>5;
 assert(mesh(data,tile,ground).length>0);
 tile.refine=true;
 assert.equal(mesh(data,tile,ground).length,0);
 data[4]=1;
 assert(mesh(data,tile,ground).length>0);
 data[4]=0;data[7]++;
 assert(mesh(data,tile,ground).length>0);
});
test('conflicting elevations and taper ends leave vegetation intact',()=>{
 const p={lon:(2800+.5)/16,lat:(.5-980)/24,bearing:90,refine:true};
 for(const [height,confidence] of [[0,100],[10,100],[24,10]]){
  const patch={width:128,height:128,x:64,y:64,dx:.002};
  const segment=new Int16Array([-45,0,1200,0,0,confidence,45,0,1200,0,0,confidence,38]);
  const grid=new Float32Array(128*128).fill(height);
  applyGrades(grid,p,patch,[[28000980,segment]]);
  assert(!patch.corridors.some(Boolean));
 }
});
