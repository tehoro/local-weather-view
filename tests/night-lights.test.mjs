import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {skyBins,withLights} from '../web/night-lights.mjs';
import {withStars} from '../web/night-sky.mjs';
test('an isolated eastern settlement preferentially brightens the eastern sky',()=>{
  const pixels=new Uint8Array(960*960);
  const sample=()=>skyBins(pixels,480,482,.75);
  assert.ok(sample().sky.every(n=>n===0));
  pixels[482*960+520]=255;
  const {ambient,sky}=sample();
  assert.ok(ambient>0 && sky[18]>10*sky[54]);
  pixels.fill(0);
  pixels[482*960+600]=255;
  assert.ok(sample().sky[18]<sky[18]);
});
test('artificial lighting reaches the backdrop, terrain, haze and stellar contrast',()=>{
  const shader=withLights(withStars(readFileSync('web/ray.wgsl','utf8')));
  for(const token of ['+starlight(d)+cityGlow(d);','nightGround(hit.xy','+cityGlow(d)*.6','6.4-pollution-','6.4-1.4*pollution-'])
    assert.ok(shader.includes(token),token);
});

test('distant glow wraps north and retains sources beyond 60 km',()=>{
  const field=new Uint8Array(960*960);
  field[340*960+482]=255;
  const {sky}=skyBins(field,482,482,.75);
  assert.equal(sky.length,144);
  assert.ok(sky[72]>0 && sky[72]>sky[73] && sky[73]===sky[143]);
  assert.ok(sky[108]<sky[72]*.01);
  field.fill(0);
  field[480*960+482]=255;
  assert.ok(skyBins(field,482,482,.75).sky.slice(72).every(n=>!n));
});

test('upward light combines complete neighbourhoods without leaking across rows',async()=>{
  const {upward}=await import('../web/night-lights.mjs');
  const pixels=new Uint8Array(960*960);
  pixels[959]=255;
  pixels[960]=128;
  const flux=upward(pixels);
  assert.equal(flux[239],64);
  assert.equal(flux[0],32);
  assert.equal(flux[240],0);
});

test('weather, street and city passes share the lighting switch',()=>{
  const shader=withLights(withStars(readFileSync('web/ray.wgsl','utf8')));
  for(const token of ['bounce=cloudBounce(p,cloudPath,localFlux)','water+=nightWater(','lake*nightWater(','road=litMap('])
    assert.ok(shader.includes(token),token);
  for(const file of ['pages/woods-city.js','pages/paris.js']){
    const code=readFileSync(file,'utf8');
    assert.ok(code.includes('reflection+=rooms('));
    assert.ok(code.includes('reflection+=landmarkLight('));
    assert.ok(code.includes('${windowShader}'));
  }
});

test('reflection roughness follows the interpolated surface wind in m/s',async()=>{
  const {surfaceSpeed}=await import('../web/night-lights.mjs');
  const rows=[[14,3,4],[14,-3,-4]];
  assert.equal(surfaceSpeed(rows,0,0),5);
  assert.equal(surfaceSpeed(rows,0,.5),0);
  assert.equal(surfaceSpeed(rows,1,.7),5);
  assert.equal(surfaceSpeed(null,0,0),3);
});

test('night water reflects visible facade pixels with height compensation and wind breakup',()=>{
  const shader=withLights(withStars(readFileSync('web/ray.wgsl','utf8')));
  const mirror=shader.slice(shader.indexOf('fn wallAt'),shader.indexOf('fn townDetail'));
  assert.match(mirror,/textureLoad\(buildings/);
  assert.match(mirror,/down\*\(1\.-2\.\*range\/wall.w\)/);
  assert.match(mirror,/chop=smoothstep\(.+s.region.w\)/);
  assert.match(mirror,/mirror=reflectedCity\(/);
});

test('night city reuse requires the same view and streamed geometry',async()=>{
  const {nightSurfaceCache}=await import('../web/night-lights.mjs');
  const reuse=nightSurfaceCache();
  const tiles=new Map([['a',{buffer:{},count:3}],['b',{buffer:{},count:6}]]);
  assert.equal(reuse('minute1',tiles),false);
  assert.equal(reuse('minute1',tiles),true);
  tiles.get('a').buffer={};
  assert.equal(reuse('minute1',tiles),false);
  tiles.get('b').count=9;
  assert.equal(reuse('minute1',tiles),false);
  tiles.delete('a');
  assert.equal(reuse('minute1',tiles),false);
  assert.equal(reuse('minute2',tiles),false);
  assert.equal(reuse('minute2',tiles),true);
  assert.equal(reuse(null,tiles),false);
  assert.equal(reuse('minute2',tiles),false);
});

test('lighting shortcuts apply only to motion quality',()=>{
  const code=withStars(readFileSync('web/ray.wgsl','utf8'));
  assert.match(withLights(code),/select\(\.38,1\.55,low\)/);
  assert.match(withLights(code),/select\(1,0,true && s.cam.w>0\.\)/);
  assert.match(withLights(code,false),/select\(\.38,\.82,low\)/);
});
