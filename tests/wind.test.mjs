import test from "node:test";
import assert from "node:assert/strict";
import { windFrom } from "../web/meteogram.js";
test("meteorological winds use direction of origin and km/h", () => {
  for (const [u, v, d] of [
    [0, 0, "Calm"],
    [0, -1, "N"],
    [-1, 0, "E"],
    [0, 1, "S"],
    [1, 0, "W"],
    [1, 1, "SW"],
  ])
    assert.equal(windFrom(u, v).direction, d);
  assert.equal(windFrom(3, 4).speed, 18);
});
