import test from 'node:test';
import assert from 'node:assert/strict';
import {mesh} from '../pages/buildings.js';
import {fitOtakiExit} from '../pages/terrain.js';
import {roadFootprints} from '../pages/road-footprints.mjs';

test('NZ road corrections match whole records and spare measured heights and changed shapes',()=>{
  const tile={key:'b_1759_5906',x:0,y:0,scale:1};
  const old=new Int16Array([1,4,6,26,0,4,3185,7086,3200,7109,3252,7076,3238,7053,2,3,0,2,0,1]);
  const ground=()=>20;
  assert.equal(mesh(old,tile,ground).length,0);
  const changed=old.slice(), measured=old.slice();
  changed[13]++;measured[4]=1;
  for(const item of [changed,measured]){
    const ref=mesh(item,{...tile,key:'b_1759_5907'},ground);
    assert.ok(ref.length>0);
    assert.deepEqual(mesh(new Int16Array([...old,...item]),tile,ground),ref);
  }
  for(const [key,entries] of roadFootprints){
    for(const entry of entries){
      const [rings,n,t,,m,...points]=entry.split(',').map(Number);
      assert.equal(m,0,key);
      assert.equal(points.length,rings+2*n);
      assert.ok(t>0);
    }
  }
});

const site={lat:-40.775,lon:175.145,bearing:90};
test('Ōtaki exit keeps the uphill grade and leaves motorway and distant terrain alone',()=>{
  const patch={dx:.002,width:512,height:512,x:256,y:256};
  const grid=new Float32Array(512*512).fill(15);
  fitOtakiExit(grid,site,patch);
  const at=(e,n)=>grid[(256+n/2)*512+256+e/2];
  assert.ok(Math.abs(at(-128,-26)-22.5)<.1);
  assert.ok(Math.abs(at(-80,52)-26)<.1);
  assert.equal(at(-42,24),15);
  assert.equal(at(0,0),15);
  assert.ok(grid.every(Number.isFinite));
  for(const [p,q] of [[{...site,lat:-36.8},patch],[site,{...patch,dx:.018}],[site,{...patch,x:-600}]]){
    grid.fill(17);fitOtakiExit(grid,p,q);
    assert.ok(grid.every(v=>v===17));
  }
});
test('flight tile overlap and camera rotation keep the same exit surface',()=>{
  const grids=[];
  for(const [bearing,x,y] of [[90,256,256],[90,350,140],[0,250,115]]){
    const grid=new Float32Array(512*512).fill(18);
    fitOtakiExit(grid,{...site,bearing},{dx:.002,width:512,height:512,x,y});
    grids.push(Array.from({length:80},(_,i)=>{
      const e=-150+i,n=-64+1.7*i;
      const u=Math.round(e/2),v=Math.round(n/2);
      return bearing===90?grid[(y+v)*512+x+u]:grid[(y-u)*512+x+v];
    }));
  }
  assert.deepEqual(grids[0],grids[1]);
  assert.deepEqual(grids[0],grids[2]);
});
