import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraCoordinates, followProfile } from '../web/view.mjs';
import { localPoint, flightZoom, flightBox, insideBox, modelKey } from '../pages/drone-map.mjs';

test('moving a map pin inverts the flight projection, including across the date line', () => {
  for (const scene of [
    {lat:-40.917,lon:175.008,bearing:245},
    {lat:40.75,lon:-73.98,bearing:0},
    {lat:-17,lon:179.999,bearing:90},
    {lat:52,lon:-179.999,bearing:315},
  ]) {
    for (const point of [{x:0,y:0}, {x:6000,y:-280}, {x:-4500,y:3900}]) {
      const {lat,lon} = cameraCoordinates(scene,point);
      const local = localPoint(scene,{lat,lng:lon});
      assert.ok(Math.abs(local.x-point.x)<1e-6);
      assert.ok(Math.abs(local.y-point.y)<1e-6);
    }
  }
});

test('inset zoom widens with height and accounts for latitude', () => {
  assert.ok(flightZoom(-41,1200)<flightZoom(-41,100));
  assert.ok(flightZoom(70,100)<flightZoom(0,100));
  assert.equal(flightZoom(0,0),15);
  assert.equal(flightZoom(85,1e6),4);
});

test('small height changes near a zoom boundary do not flicker', () => {
  const threshold = (156543.03 * 150 / 2**14.5 - 180) / 5;
  assert.equal(flightZoom(0,threshold+1),14);
  assert.equal(flightZoom(0,threshold-1),15);
  assert.equal(flightZoom(0,threshold+1,15),15);
  assert.equal(flightZoom(0,threshold-1,14),14);
});

test('mapping follows the selected forecast and respects fixed saved volumes', () => {
  for(const [model,km,key] of [['wrf',1,'cook'],['wrf',5,'nz'],['icon-eu',0,'eu'],
    ['icon-ch1',0,'ch'],['icon-au',0,'iconau'],['icon-nz',0,'iconz'],
    ['amps',0,'amps'],['hrrr',0,'hrrr']]) {
    assert.equal(modelKey({model,km}),key);
  }
  assert.equal(modelKey({global:true}),null);
  const rolling=flightBox(54000);
  assert.ok(insideBox(rolling,{x:-54000,y:54000}));
  assert.ok(!insideBox(rolling,{x:0,y:54001}));
  const fixed=flightBox(54000,{x:40000,y:-3000,radius:28000});
  assert.deepEqual(fixed,{left:12000,right:54000,bottom:-31000,top:25000});
});

test('terrain following preserves a linear grade and clearance through turns', () => {
  const ground=(x,y)=>40+0.45*x-0.18*y;
  let x=0,y=0,eye=140;
  for(const [dx,dy] of [[1,1],[0,2],[0,0],[3,-1],[-12,2],[45,8]]) {
    eye=followProfile(ground,x,y,dx,dy,eye,100);
    x+=dx;y+=dy;
    assert.ok(Math.abs(eye-ground(x,y)-100)<1e-8);
  }
});

test('small ripples are suppressed with no accumulating altitude bias', () => {
  const ground=x=>12*Math.sin(Math.PI*x/10);
  for(const step of [1,4]) {
    let eye=100,total=0;
    for(let x=0;x<1000;x+=step) {
      eye=followProfile(ground,x,0,step,0,eye,100);
      total+=(eye-ground(x+step))*step;
      assert.ok(Math.abs(eye-100)<.1);
    }
    assert.ok(Math.abs(total/1000-100)<.01);
  }
});

test('clear a narrow crest between frames and recover the chosen height', () => {
  const ground=x=>x===6 ? 19 : 0;
  let eye=followProfile(ground,0,0,10,0,4,4);
  assert.ok(eye>=21);
  for(let x=10;x<120;x++) eye=followProfile(ground,x,0,1,0,eye,4);
  assert.ok(Math.abs(eye-4)<.001);
});
