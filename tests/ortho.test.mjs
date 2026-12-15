import test from "node:test";
import assert from "node:assert/strict";
import { detailZoom, needsAerial, tileURL } from "../web/aerial.js";

test("near photography changes on vertical flight without bouncing at thresholds", () => {
  assert.equal(detailZoom(60), 19);
  assert.equal(detailZoom(120, 19), 19);
  assert.equal(detailZoom(120, 18), 18);
  assert.equal(detailZoom(340, 18), 18);
  assert.equal(detailZoom(340, 16), 16);
  const maps = [0.5, 0.5, 0.05, 0.05, 0.5, 0.5, 0.4, 0.4, 0.5, 0.5, 3, 3];
  maps.info = [13, 16, 19].map((z) => ({ z }));
  const refresh = (height, east = 0) =>
    needsAerial({ imagery: "Europe" }, maps, { height, east, north: 0 });
  assert.equal(refresh(70), false);
  assert.equal(refresh(70, 0.1), true);
  assert.equal(refresh(500), true);
  assert.equal(
    needsAerial({ imagery: "Basemaps" }, [...maps], {
      height: 500,
      east: 0,
      north: 0,
    }),
    false,
  );
});

test("imagery addresses respect each grid and row order", () => {
  for (const [code, matrix] of [
    ["FRA", "PM"],
    ["ESP", "GoogleMapsCompatible"],
  ]) {
    const q = new URL(tileURL(code, 19, 123, 456)).searchParams;
    assert.equal(q.get("TILEMATRIXSET"), matrix);
    assert.equal(q.get("TILEMATRIX"), "19");
    assert.equal(q.get("TILEROW"), "456");
    assert.equal(q.get("TILECOL"), "123");
  }
  assert.match(tileURL("AUT", 19, 123, 456), /google3857\/19\/456\/123.jpeg$/);
  assert.match(tileURL("Swiss", 16, 123, 456), /3857\/16\/123\/456.jpeg$/);
  assert.match(tileURL("Basemaps", 18, 123, 456), /aerial\/18\/123\/456.webp$/);
});
