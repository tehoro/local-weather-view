import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {coverage,pack,region} from '../pages/water.mjs';
import {withLights} from '../web/night-lights.mjs';

test('Geneva mask includes the lake, with north increasing up the local grid',()=>{
  const {tiles,project}=region(46.206,6.143);
  assert.ok(tiles.some(t=>t.path==='10/529/363'));
  const xy=(lat,lon)=>project((lon+180)*1024/360,
    (1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*512);
  const [x,y]=xy(46.206,6.143);
  assert.ok(Math.hypot(x-1024,y-1024)<1e-6);
  const [east,north]=xy(46.20739,6.15590);
  assert.ok(east>1074 && east<1076 && north>1031 && north<1033);
});
test('water requests wrap at the date line without shifting the local grid',()=>{
  for(const lon of [-179.99,179.99]){
    const {tiles}=region(-40,lon);
    assert.ok(tiles.some(t=>t.path.startsWith('10/0/')));
    assert.ok(tiles.some(t=>t.path.startsWith('10/1023/')));
  }
});
test('alpha coverage packs into unsigned shader words across boundaries',()=>{
  const pixels=new Uint8Array(64*4);
  for(const i of [0,31,32,34])pixels[4*i+3]=128;
  pixels[7]=127;
  assert.deepEqual([...pack(pixels)],[0x80000001,5]);
});
test('mapped water substitutes reflections for ground lights and retains sea reflections',()=>{
  const shader=withLights(readFileSync('web/ray.wgsl','utf8'));
  assert.ok(shader.includes('let wet=max(lake,mappedWater(hit.xy))'));
  assert.ok(shader.includes('nightGround(hit.xy,stop,false)*(1.-wet)'));
  assert.ok(shader.includes('bg+=wet*nightWater(hit.xy,d,stop)'));
  assert.ok(shader.includes('water+=nightWater(pos,d,stop)'));
});
test('close shoreline keeps fractional coverage and uses detailed Geneva tiles',()=>{
  const pixels=new Uint8Array(16);
  for(const [i,value] of [0,63,128,255].entries())pixels[4*i+3]=value;
  assert.deepEqual([...new Uint8Array(coverage(pixels).buffer)],[0,63,128,255]);
  const {tiles,size,project}=region(46.206,6.143,true);
  assert.equal(size,1024);
  assert.ok(tiles.length>0 && tiles.length<=9);
  assert.ok(tiles.every(t=>t.path.startsWith('14/')));
  const n=2**14;
  const [east,north]=project((6.15590+180)*n/360,
    (1-Math.asinh(Math.tan(46.20739*Math.PI/180))/Math.PI)*n/2);
  assert.ok(east>917 && east<922 && north>574 && north<577);
});
