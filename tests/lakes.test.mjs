import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { nearbyLakes } from "../pages/lakes.js";

const lakes = JSON.parse(gunzipSync(readFileSync("selector/nz-lakes.bin")));
// Even-odd fill at the launch point, including any interior rings.
function isLake(lat, lon, bearing) {
  return nearbyLakes({lat, lon, bearing}, lakes).some(({paths, edge}) => {
    if (edge > 0) return false;
    let inside = false;
    for (const ring of paths) {
      let [a,b] = ring.at(-1);
      for (const [x,y] of ring) {
        if ((b>0)!==(y>0) && a - b*(x-a)/(y-b)>0) inside = !inside;
        [a,b] = [x,y];
      }
    }
    return inside;
  });
}

test("Lake Wakatipu, nearby dry land and islands stay distinct when rotated", () => {
  for (const heading of [0, 100, 191.7]) {
    assert.ok(isLake(-45.05,168.66,heading));
    assert.ok(!isLake(-45.025,168.66,heading));
    assert.ok(!isLake(-44.945525,168.40866,heading));
  }
});
test("Taupō has water independently of aerial imagery", () => {
  assert.ok(isLake(-38.8,175.93,213));
});
