import test from 'node:test';
import assert from 'node:assert/strict';
import {celestial,optics,withStars} from '../web/night-sky.mjs';
test('Night sky fades with elevation-dependent air and tracks planetary magnitude',()=>{
 const low=optics(0,()=>null), high=optics(5000,()=>null);
 assert.ok(low[1]>high[1] && low[0]>high[0]);
 const sample=day=>celestial(Date.parse(day),{lat:-41,lon:175},45,true,low);
 const p=sample('2026-01-01');
 assert.equal(p.length,32);assert.ok(p.every(Number.isFinite));
 assert.notEqual(p[19],sample('2026-08-15')[19]);
 assert.ok(celestial(0,null,0,false).every(x=>!x));
 assert.equal(withStars('+moonDisc(d); +moonDisc(d);').match(/\+starlight\(d\)/g).length,2);
});
import {hazeColumn} from '../web/night-sky.mjs';
test('sky modes preserve alignment with the Pointers and Southern Cross at Ōtaki',()=>{
  const args=[Date.parse('2026-12-19T13:45Z'),{lat:-40.75,lon:175.14},172,true,[1,8]];
  const eye=celestial(...args,false,.12), photo=celestial(...args,true,.12);
  assert.ok(eye[3]>1 && photo[3]===-eye[3]);
  photo[3]=eye[3];
  assert.deepEqual(photo,eye);
  const rad=Math.PI/180;
  // Reference apparent azimuth and altitude from Astropy, 1010 hPa, 14°C.
  for (const [ra,dec,az,alt] of [[219.9021,-60.834,149.65,26.116],
      [210.9559,-60.373,146.404,29.461],[186.6496,-63.0991,144.349,41.083],
      [187.7915,-57.1132,136.943,39.071],[191.9303,-59.6888,140.908,37.778],
      [183.7863,-58.7489,138.301,41.543]]){
    const a=(172-az)*rad,h=(alt-1/60/Math.tan((alt+7.31/(alt+4.4))*rad))*rad;
    const eq=[0,4,8].map(i=>Math.cos(h)*(eye[i]*Math.cos(a)+eye[i+1]*Math.sin(a))+eye[i+2]*Math.sin(h));
    assert.ok(Math.abs((Math.atan2(eq[1],eq[0])/rad+360)%360-ra)<.03);
    assert.ok(Math.abs(Math.asin(eq[2])/rad-dec)<.03);
  }
});
test('haze affecting the night sky decreases above aerosol layers',()=>{
  const slab={levels:Array.from({length:33},(_,i)=>Math.max(0,4-i)*.05)};
  assert.ok(Math.abs(hazeColumn(0,slab)-.2)<1e-6);
  assert.ok(Math.abs(hazeColumn(250,slab)-.153125)<1e-6);
  assert.equal(hazeColumn(2000,slab),0);
  assert.ok(hazeColumn(2500,null)<hazeColumn(0,null));
});
