import test from "node:test";
import assert from "node:assert/strict";
import { available, nearest, validTime } from "../selector/regions.js";
import areas from "../selector/coverage.json" with { type: "json" };

test("regional options are ordered by resolution and wrap the NZ grid", () => {
  assert.deepEqual(available(areas, 46.624, 8.041), ["ch", "eu"]);
  assert.deepEqual(available(areas, 51.5068, -0.078), ["eu"]);
  assert.deepEqual(available(areas, -41.29, 174.78), ["cook", "nz", "iconz"]);
  assert.deepEqual(available(areas, -45.033, 168.66), ["nz", "iconz"]);
  assert.deepEqual(available(areas, -47, -179), ["nz"]);
  assert.deepEqual(available(areas, 1.29, 103.85), []);
});
test("switching cycles uses valid time, including 20 minute WRF steps", () => {
  const run = { run: "2026121518", minutes: 20, steps: [0, 1, 2, 3] };
  const t = validTime({ run: "2026121512" }, 7);
  assert.equal(nearest(run, t), 3);
  assert.equal(nearest(run, t - 21 * 60000), 2);
  assert.equal(nearest(run, t + 3600000), 3);
});

test("Australian ICON includes all capitals, Tasmania and the far north", () => {
  for (const [lat,lon] of [[-33.87,151.21],[-37.81,144.96],[-27.47,153.03],
    [-34.93,138.6],[-31.95,115.86],[-42.89,147.33],[-12.46,130.84],
    [-35.28,149.13],[-10.69,142.53],[-43.64,146.82],[-26,113.16]]) {
    assert.deepEqual(available(areas,lat,lon),["iconau"]);
  }
  assert.deepEqual(available(areas,-25,109),[]);
});
