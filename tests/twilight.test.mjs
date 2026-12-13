import test from "node:test";
import assert from "node:assert/strict";
import { sunlight, textureDrift } from "../web/view.mjs";

test("earth shadow rises through cloud layers and the grazing beam reddens", () => {
  const mu = Math.sin((-1.5 * Math.PI) / 180);
  assert.deepEqual(sunlight(1, mu), [0, 0, 0]);
  const [red, green, blue] = sunlight(9, mu);
  assert.ok(red > green && green > blue && blue > 0);
  assert.ok(sunlight(9, 0)[0] > red);
  assert.deepEqual(sunlight(16, -0.09), [0, 0, 0]);
});

test("local winds move fine detail continuously and slowly across hour boundaries", () => {
  const profile = [
    2, 5, 9, 5, 0, 0, 10, 80, 0, 0, 5, 0, 10, 80, 0, -5, 0, 0, 10, 80, 0,
  ];
  const result = textureDrift(profile, 90, 0, 1);
  assert.deepEqual(result, textureDrift(profile, 90, 1, 0));
  assert.ok(result[0] > 0 && result[1] > 0 && result[5] > 0);
  assert.ok(result[8] > 0 && result[8] < 0.4);
  assert.deepEqual(
    textureDrift(null, 90, 1, 0.5),
    [0, 0, 2, 0, 0, 0, 5, 0, 0, 0, 9, 0],
  );
});
