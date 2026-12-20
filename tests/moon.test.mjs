import test from "node:test";
import assert from "node:assert/strict";
import { lunarSky, lunarPixels } from "../web/moon.mjs";

const dot = (a,b) => a.reduce((s,x,i) => s+x*b[i],0);
const deg = 180 / Math.PI;
function close(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + " vs " + expected);
}

test("lunar phase, diameter and orientation match NASA SVS 5587 geocentric samples", () => {
  // https://svs.gsfc.nasa.gov/vis/a000000/a005500/a005587/mooninfo_2026.json
  for (const [hour, percent, arcsec, lon, lat] of [
    [0,91.40,1985.1,-1.279,-6.556], [1500,98.83,1853.2,4.686,2.063],
    [3000,84.11,1768.4,-2.568,5.931], [6000,12.41,1943.5,2.274,-2.894],
    [8312,15.67,1771.1,-3.536,1.724], [8572,99.87,2009.4,-0.226,-4.949],
  ]) {
    // Place the observer at Earth's centre for comparison with NASA.
    const a = lunarSky(Date.UTC(2026,0,1,hour), {lat:0,lon:0}, -6378137, 0);
    close(a[7]*100, percent, .01);
    close(2*Math.asin(a[3])*deg*3600, arcsec, .5);
    const center = a.slice(0,3), pole = a.slice(8,11), prime = a.slice(12,15);
    const [x,y,z] = pole, [u,v,w] = prime;
    const east = [y*w-z*v,z*u-x*w,x*v-y*u];
    close(Math.asin(-dot(center,pole))*deg, lat, .01);
    close(Math.atan2(-dot(center,east),-dot(center,prime))*deg, lon, .01);
  }
});

test("observer position and terrain axes determine apparent lunar direction", () => {
  const ms = Date.UTC(2026,11,24,4);
  const swiss = {lat:46.0195,lon:7.7484};
  const a = lunarSky(ms,swiss,3000,0);
  const b = lunarSky(ms,swiss,3000,90);
  close(b[0],-a[1],1e-9);
  close(b[1],a[0],1e-9);
  close(b[2],a[2],1e-9);
  assert.ok(a[2] > .5 && a[7] > .99);
  assert.ok(lunarSky(ms,{lat:-swiss.lat,lon:swiss.lon-180},0,0)[2] < -.5);
  assert.ok(lunarSky(ms,swiss,0,0)[2] > a[2]);
  assert.ok(lunarSky(ms+60000,swiss,3000,0)[2] < a[2]);
  assert.equal(lunarPixels().length,512*256);
});

test("solar angular diameter varies with Earth–Sun distance on the same scale as the Moon",()=>{
  const at=month=>lunarSky(Date.UTC(2026,month,4),{lat:-41.288,lon:174.787},65,275);
  const diameter=r=>2*Math.asin(r)*deg;
  close(diameter(at(0)[15]),.542,.002);
  close(diameter(at(6)[15]),.524,.002);
  for(const month of [0,6])assert.ok(Math.abs(diameter(at(month)[15])-diameter(at(month)[3]))<.06);
});
