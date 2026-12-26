import test from "node:test";
import assert from "node:assert/strict";
import { aerialCurve, aerialNorth, needsAerial } from "../web/aerial.js";

const rad = Math.PI / 180;
// Exact displacement in km at the scale of the launch mosaic.
function expected(lat, north) {
  const y = degrees => Math.asinh(Math.tan(degrees * rad));
  return (y(lat + north / 111.16) - y(lat)) * Math.cos(lat * rad) * 111.16 / rad;
}

test("Transmission Gully deck keeps its photograph when approached from the north", () => {
  const scene = { imagery: "Basemaps", lat: -41.044 };
  const north = (-41.15545 - scene.lat) * 111.16;
  const projected = aerialNorth(north, Float32Array.from(aerialCurve(scene)));
  assert.ok(Math.abs(projected - expected(scene.lat, north)) < .0001);
  assert.ok(Math.abs(north * (1 + north * .000083) - projected) > .023);
});

test("NZ mosaic selection follows the same projection on long flights", () => {
  for (const lat of [-34, -41.044, -47.5]) {
    const scene = { imagery: "Basemaps", lat };
    for (const north of [-160, -80, 0, 80, 160]) {
      const y = expected(lat, north);
      assert.ok(Math.abs(aerialNorth(north, aerialCurve(scene)) - y) < .00005);
      const maps = Array(5).fill([.5, .5 + y, 1, 1]).flat();
      assert.equal(needsAerial(scene, maps, {east:0, north, height:78}), false);
      assert.equal(needsAerial(scene, maps, {east:0, north:north+.4, height:78}), true);
    }
  }
  assert.deepEqual(aerialCurve({imagery:"Europe",lat:46}), [.000083, 0, 0]);
});

test("Oriental Bay keeps the foreground beach instead of targeting the port", async () => {
  const {aerialFocus} = await import("../web/aerial.js");
  const coast = d => d < 90 ? 8 : d >= 1550 ? 4 : 0;
  assert.equal(aerialFocus(81,-13,82,coast,true),190);
  assert.equal(aerialFocus(81,-13,82,coast,false),1550);
  assert.equal(aerialFocus(81,-13,29,coast,true),1550);
  assert.equal(aerialFocus(81,-13,82,d=>d>=1550?4:0,true),1550);
});
