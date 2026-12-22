import test from "node:test";
import assert from "node:assert/strict";
import { aim, distance, select } from "../pages/rainbow-worker.js";

test("Wellington morning search looks away from the sun", () => {
  const p = aim(new Date("2026-12-21T19:40Z"), { lat: -41.34, lon: 174.764 });
  assert.ok(Math.abs(p.bearing - 276) < 1);
  assert.ok(p.alt > 25 && p.alt < 35);
});
test("search radius handles the date line", () => {
  assert.ok(distance({ lat: 0, lon: 179.8 }, { lat: 0, lon: -179.8 }) < 50);
  assert.ok(distance({ lat: 0, lon: 179.75 }, { lat: 0, lon: -179.75 }) > 50);
});
test("group nearby showers by elapsed minutes, not model step count", () => {
  const rows = [1, 2, 3, 4].map((step) => ({
    step,
    score: 5 - step,
    lat: 46,
    lon: 7,
  }));
  assert.deepEqual(
    select(rows, 20).map((p) => p.step),
    [1, 4],
  );
  assert.equal(select(rows, 60).length, 4);
});
