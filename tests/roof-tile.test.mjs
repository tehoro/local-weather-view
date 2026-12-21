import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mesh,roofTile} from '../pages/buildings.js';
const house=[1,4,6,38,1,4,0,0,100,0,100,80,0,80,0,1,2,2,3,0];
const a=[0,0,300],b=[1000,0,300],c=[1000,800,500],d=[0,800,500];
const buffer=new Int16Array([house.length*2,0,...house,0,0,0,0,6,8,
 ...a,...b,...c,...a,...c,...d,...a,...b,...b,...c,...c,...d,...d,...a]).buffer;
test('roof tile keeps fallback footprint and projects the measured slope',()=>{
 const {data,models}=roofTile(buffer);
 assert.deepEqual(Array.from(data),house);
 const tile={basis:[0,1,-1,0],x:10,y:15,hipped:true};
 const before=mesh(data,tile,()=>4);
 const after=mesh(data,{...tile,roofs:models},()=>4);
 assert.equal(before.length,42*4);
 assert.equal(after.length,30*4);
 assert.deepEqual(Array.from(after.slice(8,11)),[2,25,9]);
 assert.deepEqual(Array.from(after.slice(0,3)),[10,15,7]);
 assert.deepEqual(mesh(data,tile,()=>4),before);
});
test('truncated roof supplement is rejected',()=>assert.throws(()=>roofTile(buffer.slice(0,-2))));
