import test from "node:test";
import assert from "node:assert/strict";
import {
  flightDelta,
  flightGround,
  flightPosition,
  surfaceOffset,
} from "../web/view.mjs";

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
