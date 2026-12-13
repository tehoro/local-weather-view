import test from "node:test";
import assert from "node:assert/strict";
import { inSwitzerland } from "../web/aerial.js";

test("Swiss imagery coverage includes border regions and excludes foreign enclaves", () => {
  for (const [lat, lon] of [
    [46.624, 8.041],
    [46.0195, 7.7484],
    [46.2044, 6.1432],
    [47.56, 7.59],
    [45.87, 8.98],
    [46.8, 10.3],
    [47.7, 8.63],
  ]) {
    assert.ok(inSwitzerland({ lat, lon }), String([lat, lon]));
  }
  for (const [lat, lon] of [
    [45.92381, 6.89769],
    [45.969, 8.97],
    [47.697, 8.69],
    [47.14, 9.52],
    [48.85, 2.35],
  ]) {
    assert.ok(!inSwitzerland({ lat, lon }), String([lat, lon]));
  }
});
