import test from 'node:test';
import assert from 'node:assert/strict';
import {mesh} from '../pages/buildings.js';
import {projectDecks,geometry,bridges,repair,fitRoadEnds} from '../web/nz-bridges.mjs';
import index from '../worker/bridge-index.json' with {type:'json'};

const origin={lat:-41,lon:175};
const deck=[123,4,0,2,0,0,1,[],0];
for(let i=0;i<12;i++)deck[7].push(i*1000,0,1200,i===0||i===11?0:50);
const decks=projectDecks(origin,[deck]);

test('bridge index covers exactly one pack with complete, contiguous byte ranges',()=>{
  assert.equal(index.packs.length,1);
  assert.match(index.packs[0],/^[0-9a-f]{32}$/);
  let end=0;
  for(const [id,[pack,offset,length]] of Object.entries(index.tiles)){
    assert.match(id,/^\d{4}_\d{3}$/);
    assert.equal(pack,0);assert.equal(offset,end);assert.ok(length>0);
    end+=length;
  }
  assert.equal(end,1237933);
  assert.equal(Object.keys(index.tiles).length,3844);
  for(const id of ['3494_737','3507_787','3502_815'])assert.ok(index.tiles[id]);
});

test('stream loads only nearby cells, deduplicates, releases buffers and reuses cached data',async t=>{
  const saved=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:32,COPY_DST:8};
  t.after(()=>{if(saved)globalThis.GPUBufferUsage=saved;else delete globalThis.GPUBufferUsage});
  let buffers=0;
  const dev={createBuffer(){buffers++;return {destroy(){buffers--}}},queue:{writeBuffer(){}}};
  const reads=[];
  const layer=bridges(dev,origin,()=>{},async key=>{
    reads.push(key);
    return key==='index'?['3500_820','3499_820','3350_915']:[deck];
  });
  layer.follow(0,0,false);assert.equal(reads.length,0);
  layer.follow(0,0,true);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(layer.decks.length,1);assert.equal(buffers,1);
  layer.follow(0,0,false);assert.equal(buffers,0);
  layer.follow(0,0,true);assert.equal(buffers,1);
  layer.follow(30000,0,true);assert.equal(buffers,0);
  assert.deepEqual(reads,['index','3499_820','3500_820']);
});

test('filtered road paint preserves encoded lane count, width and corner ordering',()=>{
  const vertices=geometry(decks);
  assert.ok(vertices.every(Number.isFinite));
  let painted=0;
  for(let i=3;i<vertices.length;i+=4){
    const k=vertices[i];
    if(k<128||k>=192)continue;
    const bits=(k-128)*65536;
    assert.equal((bits>>2)&3,2);
    assert.equal((bits>>13)*.02,4);
    assert.equal(bits&3,[0,1,3,0,3,2][painted++%6]);
  }
  assert.equal(painted,54);
});

test('aerial repair runs at elevated crossings and skips unrelated mosaics',t=>{
  const saved=globalThis.OffscreenCanvas;
  let copies=0;
  const ctx={save(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},clip(){},restore(){},drawImage(){copies++}};
  globalThis.OffscreenCanvas=class {getContext(){return ctx}};
  t.after(()=>{if(saved)globalThis.OffscreenCanvas=saved;else delete globalThis.OffscreenCanvas});
  const canvas={width:1024,height:1024,getContext:()=>ctx};
  assert.equal(repair(canvas,decks,18,0,0,4),false);
  assert.equal(copies,0);
  const p=decks[0].points.find(p=>p.gap>1.5);
  assert.ok(repair(canvas,decks,18,p.u*2**18-2,p.v*2**18-2,4));
  assert.ok(copies>1);
});

test('Rāhui correction is confined to known footprints and retains roof offsets',()=>{
  const old=[1,4,6,38,0,4,2815,5119,2898,5204,2856,5246,2772,5161,0,1,2,2,3,0];
  const nearby=old.slice();
  nearby[6]+=3;
  const tile={key:'b_1782_5485',x:0,y:0,scale:1,starts:new Map()};
  const ground=()=>14;
  const vertices=mesh([...old,...nearby],tile,ground);
  assert.equal(tile.starts.get(old.length),0);
  assert.equal(vertices.length,120);
  assert.equal(mesh(old,{...tile,key:'b_1782_5484'},ground).length,120);
});

test('rail, path, boardwalk and suspended decks have finite distinct meshes without road paint',()=>{
  const variants=[1,2,3,4].map(kind=>{
    const row=[...deck.slice(0,8),kind];row[1]=kind===1?1.95:.85;
    const out=geometry(projectDecks(origin,[row]));
    assert.ok(out.every(Number.isFinite));
    for(let i=3;i<out.length;i+=4)assert.ok(out[i]>=256);
    return out;
  });
  for(let i=1;i<variants.length;i++)assert.notDeepEqual(variants[i-1],variants[i]);
});

test('late cell responses cannot put a deck back after switching off',async()=>{
  let release;
  const layer=bridges({},origin,()=>{},key=>key==='index'?['3500_820']:new Promise(r=>{release=r}));
  layer.follow(0,0,true);
  await new Promise(resolve=>setImmediate(resolve));
  layer.follow(0,0,false);release([deck]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(layer.loaded.size,0);assert.equal(layer.decks.length,0);
});

test('long flat tidal spans get supports while inland roads and suspension spans stay unchanged',()=>{
  const row=[1,4,0,2,0,0,0,[],0];
  for(let i=0;i<20;i++)row[7].push(i*1000,0,800,97);
  assert.equal(projectDecks(origin,[row])[0].piers,2);
  row[8]=4;
  assert.equal(projectDecks(origin,[row])[0].piers,0);
  row[8]=0;
  for(let i=2;i<row[7].length;i+=4)row[7][i]+=1000;
  assert.equal(projectDecks(origin,[row])[0].piers,0);
});

test('Ōtaki south approach excludes only the reviewed footprints in their own tiles',()=>{
  const ground=()=>14;
  const nearby=[1,6,12,46,1,6,414,636,467,592,566,714,493,774,427,694,448,678,5,0,1,5,1,2,5,2,3,5,3,4];
  for(const [key,old] of [
    ['b_1780_5484',[1,4,6,38,0,4,10099,901,10120,1053,9826,1093,9805,941,2,3,0,2,0,1]],
    ['b_1781_5484',[1,4,6,26,0,4,560,969,527,935,545,918,578,951,2,3,0,2,0,1]],
    ['b_1780_5483',[1,6,12,38,0,6,8137,8670,8126,8651,8188,8616,8229,8689,8190,8711,8160,8657,5,0,1,5,1,2,5,2,3,5,3,4]]
  ]){
    const tile={key,x:0,y:0,scale:1};
    const expected=mesh(nearby,tile,ground);
    assert.ok(expected.length>0);
    assert.deepEqual(mesh([...old,...nearby],tile,ground),expected);
    assert.deepEqual(mesh([...nearby,...old],tile,ground),expected);
    assert.ok(mesh(old,{...tile,key:'b_1781_5483'},ground).length>0);
  }
});

test('a terrain swap refits once without changing the photo repair source',async t=>{
  const saved=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:32,COPY_DST:8};
  t.after(()=>{if(saved)globalThis.GPUBufferUsage=saved;else delete globalThis.GPUBufferUsage});
  let writes=0,samples=0;
  const dev={createBuffer:()=>({destroy(){}}),queue:{writeBuffer(){writes++}}};
  const layer=bridges(dev,origin,()=>{},async key=>key==="index"?["3500_820"]:[deck]);
  layer.ground=()=>{samples++;return 0};
  layer.follow(0,0,true,1);
  await new Promise(resolve=>setImmediate(resolve));
  const initial=writes,checks=samples,photo=layer.decks;
  assert.ok(initial && checks);
  layer.follow(0,0,true,1);
  assert.equal(samples,checks);
  layer.follow(0,0,true,2);
  assert.equal(writes,2*initial);
  assert.equal(samples,2*checks);
  assert.equal(layer.decks,photo);
  layer.follow(0,0,false,2);
});

import {needsAerial} from '../web/aerial.js';

test('deck photo switches refresh detail once and leave the normal aerial cache alone',()=>{
  const scene={imagery:'Basemaps'},a={east:0,north:0,height:23,bridgeRevision:3};
  const b={...a,deckPhoto:{uploads:1}},maps=Object.assign(Array(5).fill([.5,.5,1,1]).flat(),{bridgeRevision:3,fineSide:5});
  assert.equal(needsAerial(scene,maps,a),false);
  assert.equal(needsAerial(scene,maps,b),true);
  maps.deckRequested=true;
  assert.equal(needsAerial(scene,maps,b),false);
  assert.equal(needsAerial(scene,maps,a),true);
  assert.equal(needsAerial(scene,maps,{...b,east:.4}),true);
  assert.equal(needsAerial(scene,maps,{...b,bridgeRevision:4}),true);
});
