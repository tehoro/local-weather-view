import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { solar } from "../pages/weather.js";

// Load the same browser time zone data as tools/pages.mjs.
const code = readFileSync("pages/global.js","utf8")
.replace('"./civil.mjs"',JSON.stringify(new URL("../web/civil.mjs",import.meta.url).href))
.replace('"./weather.js"',JSON.stringify(new URL("../pages/weather.js",import.meta.url).href))
.replace('"./study.js"',JSON.stringify(new URL("../pages/study.js",import.meta.url).href))
.replace('"./time.mjs"',JSON.stringify(new URL("../web/time.mjs",import.meta.url).href))
.replace('"./terrain.js"',JSON.stringify(new URL("../pages/terrain.js",import.meta.url).href))
.replace(
  'import tzlookup from "./zones.js";',
  () => readFileSync("node_modules/tz-lookup/tz.js","utf8")
);
const { zone, midday, sunrise, duration, coverGrid, fillCover, globalCover } = await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));

test("Global midday uses the launch point and handles clock changes", () => {
  assert.equal(duration, 2160);
  const ny = zone(40.705, -74.013);
  assert.equal(ny, "America/New_York");
  assert.equal(midday(Date.parse("2026-03-08T05:00Z"), ny), 660);
  assert.equal(midday(Date.parse("2026-11-01T04:00Z"), ny), 780);
  assert.equal(midday(Date.parse("2026-12-15T03:05Z"), ny), 835);
  assert.equal(midday(Date.parse("2026-12-15T03:05Z"), zone(-40.75,175.14)),1195);
});

test("Sun moves within each minute and crosses the horizon", () => {
  const at = time => solar(new Date("2026-12-15T"+time+"Z"),40.705,-74.013,0,1);
  assert.ok(at("17:00:00")[2]>0.4);
  assert.ok(at("05:00:00")[2]<0);
  assert.notDeepEqual(at("17:00:00"),at("17:00:30"));
});

test("IFS mesh wraps zero longitude and rotates north with terrain",()=>{
  const grid=coverGrid({lat:0,lon:0,bearing:0});
  assert.deepEqual([...grid.keys()].sort(),["00-08.bin.gz","00-09.bin.gz","35-08.bin.gz","35-09.bin.gz"]);
  assert.equal([...grid.values()].flat().length,129*129);
  const centre=64*129+64;
  assert.ok(grid.get("00-08.bin.gz").some(([i])=>i===centre+1));
  assert.ok(grid.get("35-09.bin.gz").some(([i])=>i===centre+129));
  const east=coverGrid({lat:0,lon:180,bearing:90});
  assert.ok(east.get("18-09.bin.gz").some(([i])=>i===centre+1));
});

test("IFS snow and ice ignore missing neighbours and preserve snowline units",()=>{
  const data=new Uint16Array(7*10201), out=new Float32Array(7*129*129);
  data.set([65535,65534]); data.set([0,65534],10201);
  data.fill(12500,2*10201,3*10201);
  fillCover(out,data,[[0,0,[.5,.5,0,0]]]);
  assert.equal(out[0],1);
  assert.equal(out[129*129],2.5);
  assert.equal(out[6*129*129],.5);
  assert.throws(()=>fillCover(out,data.slice(1),[]));
});

test("Global interpolates fractional start and end times, and rejects uncovered dates",async t=>{
  const {gzipSync}=await import("node:zlib");
  const run="2026121412", base=Date.UTC(2026,11,14,12);
  const steps=Array.from({length:14},(_,i)=>3+i*3);
  const times=steps.map(h=>new Date(base+h*3600000).toISOString());
  t.mock.method(globalThis,"fetch",async url=>{
    if(url.endsWith("latest.json"))return Response.json({run});
    if(url.endsWith("manifest.json"))return Response.json({run,steps,times,surface_cover:{path:"surface-cover-v6",format:3}});
    const hour=Number(url.split("/").at(-2));
    return new Response(gzipSync(new Uint16Array(7*10201).fill(hour*1000)));
  });
  const p={lat:45,lon:5,bearing:210};
  const cover=await globalCover(p,base+4.5*3600000);
  for(const k of [0,2,36])assert.equal(cover.at(k,v=>Math.round(v*65534))[0],4500+k*1000);
  await assert.rejects(globalCover(p,base),/No IFS cover/);
});

test("distant terrain follows the Geneva bearing to Mont Blanc and wraps the dateline continuously",async()=>{
  const {destination}=await import("../pages/terrain.js");
  const az=128.586586*Math.PI/180,km=70.4341;
  const [lat,lon]=destination(46.23028,6.15337,km*Math.sin(az),km*Math.cos(az));
  assert.ok(Math.abs(lat-45.833)<.00001 && Math.abs(lon-6.864)<.00001);
  assert.ok(destination(0,179.9,100,0)[1]>180);
  assert.ok(destination(0,-179.9,-100,0)[1]<-180);
  assert.deepEqual(destination(44,5,0,0),[44,5]);
});

import { localClock } from "../web/time.mjs";
test("viewpoint time labels distinguish Arizona, Nevada and seasonal local time", () => {
  for (const [lat, lon, winter, summer] of [
    [36.057, -112.14, "05:00 MST", "05:00 MST"],
    [36.197, -112.05, "05:00 MST", "05:00 MST"],
    [36.17, -115.14, "04:00 PST", "05:00 PDT"],
    [39.74, -104.99, "05:00 MST", "06:00 MDT"],
    [40.71, -74.01, "07:00 EST", "08:00 EDT"],
    [51.51, -0.1, "12:00 GMT", "13:00 BST"],
    [46.2, 6.15, "13:00 CET", "14:00 CEST"],
    [-36.85, 174.764, "01:00 NZDT", "00:00 NZST"],
    [-43.95, -176.55, "01:45 CHADT", "00:45 CHAST"],
    [-33.86, 151.21, "23:00 AEDT", "22:00 AEST"],
    [27.72, 85.32, "17:45 NPT", "17:45 NPT"],
    [35.68, 139.7, "21:00 JST", "21:00 JST"],
  ]) {
    const clock = localClock(zone(lat, lon));
    for (const [month, expected] of [[0, winter], [6, summer]]) {
      const label = clock.option(Date.UTC(2026, month, 15, 12));
      assert.ok(label.endsWith(expected), label + " should end in " + expected);
    }
  }
});

test("the repeated hour retains its separate daylight and standard names", () => {
  const london = localClock("Europe/London");
  assert.match(london.option("2026-10-25T00:30Z"), /01:30 BST$/);
  assert.match(london.option("2026-10-25T01:30Z"), /01:30 GMT$/);
  assert.match(london.option("2026-03-29T00:59Z"), /00:59 GMT$/);
  assert.match(london.option("2026-03-29T01:00Z"), /02:00 BST$/);
  const {option} = localClock("America/New_York");
  assert.match(option("2026-11-01T05:30Z"), /01:30 EDT$/);
  assert.match(option("2026-11-01T06:30Z"), /01:30 EST$/);
  assert.match(option("2026-11-01T05:30Z"), /01:30 EDT$/);
});

test("fixed offsets use UTC and never append an offset to local abbreviations", () => {
  const instant = Date.UTC(2026, 0, 15, 12);
  assert.equal(localClock("Etc/GMT+7").zoneAt(instant), "UTC-7");
  assert.equal(localClock("UTC").zoneAt(instant), "UTC");
  assert.equal(localClock("Etc/GMT").zoneAt(instant), "UTC");
  assert.equal(localClock("Europe/Dublin").zoneAt(instant), "GMT");
  assert.equal(localClock("America/Phoenix").zoneAt(instant), "MST");
});

test("Global arrival follows the next rising sun, including across the date line",()=>{
  const start=Date.parse("2026-12-15T08:00Z");
  for (const [lat,lon] of [[40.37721,-105.52167],[29.975,31.137],[-17.7,179.97]]) {
    const minute=sunrise(start,lat,lon);
    const elevation=i=>solar(new Date(start+i*60000),lat,lon,0,1)[2];
    assert.ok(minute>0&&minute<duration);
    assert.ok(elevation(minute-1)<0&&elevation(minute)>=0);
  }
  for(const lat of [-83,83]) assert.equal(sunrise(start,lat,0),null);
});
