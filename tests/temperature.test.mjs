import test from "node:test";
import assert from "node:assert/strict";
import { thermalColumns } from "../pages/weather.js";
import {
  airTemperature,
  flightTemperature,
  snowAppearance,
  flakeAmount,
} from "../web/view.mjs";

test("both grids interpolate an inversion, in the correct cell and level order", () => {
  for (const nz of [true, false]) {
    const n = nz ? 49 : 80;
    const levels = new Uint16Array(2 * n),
      temperature = new Uint8Array(2 * n).fill(255);
    for (let i = 0; i < n; i++) {
      const k = 2 * (nz ? i : n - 1 - i) + 1;
      levels[k] = 1100 + 200 * i;
      temperature[k] = [146, 154, 255, 138][i] ?? 255;
    }
    const cell = { slot: 1, z: 998 };
    const profile = thermalColumns(
      [{ s: [8] }, { s: [0], levels, temperature, n: 2, i: 1 }],
      nz,
    );
    assert.deepEqual(airTemperature(profile, cell, 1050), {
      value: -1,
      estimated: false,
    });
    assert.equal(airTemperature(profile, cell, 1200).value, 0);
    assert.equal(airTemperature(profile, cell, 1300).value, 2);
    assert.equal(airTemperature(profile, cell, 1500).value, -2);
    assert.equal(airTemperature(profile, cell, 1700).value, -6);
    assert.equal(airTemperature(profile, cell, 2000).estimated, true);
    const archive = thermalColumns([{ s: [8] }, { s: [5] }], nz);
    assert.deepEqual(flightTemperature(profile, archive, 0.25, cell, 1000), {
      value: 1.25,
      estimated: true,
    });
    assert.deepEqual(flightTemperature(profile, profile, 0.5, cell, 1300), {
      value: 2,
      estimated: false,
    });
  }
});

test("archives start at model ground, with a 6.5 C/km lapse to 11 km MSL", () => {
  const profile = thermalColumns([{ s: [4] }], false);
  const sample = (z) => airTemperature(profile, { z: 998, slot: 0 }, z);
  assert.deepEqual(sample(800), { value: 4, estimated: true });
  assert.equal(sample(2000).value, -2.5);
  assert.equal(sample(14500).value, -61);
});

test("cold flakes are finer and slower, with a dendritic tail and no phase cutoff", () => {
  const base = snowAppearance(0, 0.2),
    cold = snowAppearance(-30, 0.2);
  assert.deepEqual(snowAppearance(4, 0.2).scale, base.scale);
  assert.equal(base.scale, 1);
  assert(Math.abs(cold.scale - 0.407) < 0.001);
  assert(cold.count > base.count && cold.fall < base.fall);
  assert(snowAppearance(-15, 0.2).clusters > 0.39);
  assert(snowAppearance(-15, 0.4).scale > snowAppearance(-15, 0.2).scale);
  assert.equal(snowAppearance(-60, 0.2).scale, snowAppearance(-40, 0.2).scale);
});

test("warm rain cannot activate flakes from residual solid mass", () => {
  assert.equal(flakeAmount(0.00011375, 14.68), 0);
  assert.equal(flakeAmount(0.04, 5), 0);
  assert.equal(flakeAmount(0.04, 3), 0.04 * 3.6 / 2);
  for (const t of [-15, 0, 1, undefined]) {
    assert.equal(flakeAmount(0.04, t), 0.04 * 3.6);
  }
  assert.equal(flakeAmount(0, -10), 0);
});
