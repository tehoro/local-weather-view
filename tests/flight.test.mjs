import test from "node:test";
import assert from "node:assert/strict";
import { flightDelta, flightGround, flightPosition } from "../web/view.mjs";

test("flight axes follow heading and ignore pitch", () => {
  assert.deepEqual(flightDelta(0, 20, 100), [100, -20]);
  const [x, y] = flightDelta(-Math.PI / 2, 20, 100);
  assert(Math.abs(x + 20) < 1e-6 && Math.abs(y + 100) < 1e-6);
});
test("flight stays inside the loaded height field and clear of its blend", () => {
  const patch = { width: 4096, height: 2048, x: 500, y: 1024, dx: 0.002 };
  const p = flightPosition(patch, -99999, 99999);
  assert(p.edge);
  assert.equal(p.x, -840);
  assert.equal(p.y, 1886);
  assert.equal(flightPosition(null, 0, 0).col, 2048);
  assert.equal(flightPosition(patch, NaN, Infinity).x, 0);
});
test("camera follows interpolated signed half-float terrain in metres", () => {
  const h = new Uint16Array([0x3800, 0xbc00, 0, 0x3c00]);
  assert.equal(flightGround(h, { col: 0.5, row: 0.5, width: 2 }), 125);
});
