import test from "node:test";
import assert from "node:assert/strict";
import {
  flightDelta, weatherTarget, weatherDistance, forecastRadius, surfaceCell,
  encodeDetail, encodeFlightDetail,
  flightGround,
  flightPosition,
  coordinateLabel, photoPlace,
  surfaceOffset,
} from "../web/view.mjs";

test("rolling WRF leaves overlap in both directions and respects native coverage", () => {
  const home = {x:0,y:0};
  assert.equal(weatherTarget({x:13999,y:0},home),null);
  const north = weatherTarget({x:14050,y:-350},home);
  assert.deepEqual(north,{x:14000,y:0});
  const edge = {x:forecastRadius*1000,y:0};
  assert.equal(weatherDistance(edge,north),14000);
  const next = weatherTarget(edge,north);
  assert.deepEqual(weatherTarget(north,next),north);
  assert.deepEqual(weatherTarget(home,north),home);
  const beyond = {x:31000,y:-500};
  for (const km of [1,5]) {
    const cell = {x:next.x/1000+3,y:0};
    assert.equal(surfaceCell([cell],beyond,km),cell);
    assert.equal(surfaceCell([cell],{...beyond,x:40000},km),null);
  }
});

test("flight axes follow heading and ignore pitch", () => {
  assert.deepEqual(flightDelta(0, 20, 100), [100, -20]);
  const [x, y] = flightDelta(-Math.PI / 2, 20, 100);
  assert(Math.abs(x + 20) < 1e-6 && Math.abs(y + 100) < 1e-6);
});
test("flight can leave the initial patch but stays on the regional grid", () => {
  const patch = { width: 4096, height: 2048, x: 500, y: 1024, dx: 0.002 };
  const p = flightPosition(patch, -99999, 99999);
  assert(p.edge);
  assert.equal(p.x, -16000);
  assert.equal(p.y, 16000);
  assert.equal(flightPosition(patch, -2000, 0).edge, false);
  assert.equal(flightPosition(null, 0, 0).col, 2048);
  assert.equal(flightPosition(patch, NaN, Infinity).x, 0);
});
test("camera follows interpolated signed half-float terrain in metres", () => {
  const h = new Uint16Array([0x3800, 0xbc00, 0, 0x3c00]);
  assert.equal(flightGround(h, { col: 0.5, row: 0.5, width: 2 }), 125);
});

test("terrain fallback, streamed ground, and the original patch follow the same blend as the GPU", () => {
  const patch = { width: 4096, height: 2048, x: 500, y: 1024, dx: 0.002 };
  const region = new Uint16Array(2048 ** 2).fill(0x3c00); // 1000 m ASL
  const local = new Uint16Array(4096 * 2048).fill(0x3400); // +250 m
  const extra = {
    base: 900,
    patch: { width: 1024, height: 1024, x: 1024, y: 512, dx: 0.002 },
    bits: new Uint16Array(1024 ** 2).fill(0x3800),
  }; // +500 m
  const z = (x, detail) =>
    surfaceOffset(flightPosition(patch, x, 0), 900, region, local, detail);
  assert.equal(z(-1400), 100);
  assert.equal(z(-1400, extra), 500);
  assert.equal(z(-925, extra), 375);
  assert.equal(z(-700, extra), 250);
  assert.equal(z(-4000, extra), 100);
});

test("Grand Canyon slopes retain fractions on both sides of launch altitude", () => {
  // Four neighbouring Mapterhorn samples at the South Rim.
  const samples = new Float32Array([2097.8125, 2097.875, 2097.9375, 2098]);
  const base = 2097.86767578125;
  const bits = encodeDetail(samples, base);
  for (const col of [0, 0.5, 0.99]) {
    const actual = base + flightGround(bits, { col, row: 0.5, width: 2 });
    assert.ok(Math.abs(actual - (2097.875 + col / 16)) < 0.0001);
  }
});

test("camera labels use current coordinates after flying and restore named locations at home", () => {
  const point = { place: "Map point", lat: -45.03123, lon: 168.66123, bearing: 90 };
  assert.equal(photoPlace(point, { x: 0, y: 0 }), "45.031° S, 168.661° E");
  const moved = { x: 1113.2, y: 1111.6 };
  assert.equal(photoPlace({ ...point, lat: 0, lon: 179.995 }, moved), "0.010° N, 179.995° W");
  const named = { ...point, place: "Queenstown" };
  assert.equal(coordinateLabel(named, {x:0,y:0}), "45.031° S, 168.661° E");
  assert.equal(coordinateLabel(named, moved), "45.021° S, 168.675° E");
  assert.equal(photoPlace(named, moved), "45.021° S, 168.675° E");
  assert.equal(photoPlace(named, {x:0,y:0}), "Queenstown");
});

test("regional handoffs preserve grid alignment, return travel and forecast bounds", async () => {
  const { nextRegion } = await import("../pages/terrain.js");
  const region = {x:0,y:0,limit:28000};
  assert.equal(nextRegion({x:7999,y:-7000},region),null);
  const next = nextRegion({x:8000,y:-8100},region);
  assert.deepEqual(next,{x:9000,y:-9000});
  Object.assign(region,next);
  assert.equal(flightPosition(null,18000,-18000,region).edge,false);
  assert.equal(flightPosition(null,26000,0,region).x,25000);
  Object.assign(region,nextRegion({x:17000,y:0},region));
  assert.equal(flightPosition(null,30000,0,region).x,28000);
  assert.deepEqual(nextRegion({x:10000,y:0},region),{x:9000,y:0});
  const bits = new Uint16Array(2048**2);
  bits[1024*2048+1024] = 0x3c00;
  const pos = flightPosition(null,18000,0,region);
  assert.equal(surfaceOffset(pos,100,bits,null,null,region),900);
});

test("streamed terrain preserves a fractional ridge after a climb and a descent to sea level", () => {
  const launch = {width:4096, height:2048, x:500, y:1024, dx:.002};
  const patch = {width:1024, height:1024, x:1536, y:512, dx:.002};
  const region = new Uint16Array(2048 ** 2).fill(0x3c00); // 1000 m MSL
  const centre = 512 * patch.width + 512;
  for (const [base, local] of [[474,1559.125], [2600,0]]) {
    const samples = new Float32Array(1024 ** 2).fill(local);
    samples[centre + 1] += .125;
    const tile = encodeFlightDetail(patch, samples);
    assert.equal(tile.base, local);
    assert.equal(tile.bits.byteLength, 2 * samples.length);
    const ground = x => base + surfaceOffset(flightPosition(launch,x,0),base,region,null,tile);
    assert.ok(Math.abs(ground(-2047) - (local + .0625)) < .0001);
    assert.equal(ground(-3072), 1000);
    assert.equal(ground(-2997), (local + 1000) / 2);
  }
});
