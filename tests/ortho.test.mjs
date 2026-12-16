import test from "node:test";
import assert from "node:assert/strict";
import { linzFocus, detailZoom, needsAerial, tileURL } from "../web/aerial.js";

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
    needsAerial({ imagery: "Basemaps" }, [...maps, ...maps.slice(0,8)], {
      height: 500,
      east: 0,
      north: 0,
    }),
    false,
  );
});

test("NZ loads two distant mosaics and refreshes when detail moves out of range", () => {
  const scene = { imagery:"Basemaps" };
  const maps = [10,12,14,16,18].flatMap(z => {
    const scale = 2**z / (4*360*111.32*Math.cos(41*Math.PI/180));
    return [.5,.5,scale,scale];
  });
  const target = {east:0,north:0};
  assert.equal(needsAerial(scene,maps.slice(0,12),target),true);
  assert.equal(needsAerial(scene,maps,target),false);
  assert.equal(needsAerial(scene,maps,{...target,east:.2}),true);
  assert.ok(1/maps[2]>115 && 1/maps[6]>29);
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

test("LINZ detail follows the hillside across water and recentres when turning", () => {
  const shore = d => d < 580 ? 0 : (d - 580) * 0.5;
  const range = linzFocus(222, -15, 29, shore);
  assert.ok(range >= 660 && range <= 680);
  assert.equal(linzFocus(30, 3, 66, d => d < 1500 ? 0 : 5), 1500);
  assert.equal(linzFocus(222, -15, 29, () => 0), 830);
  assert.equal(linzFocus(222, 0, 66, () => 0), 0);
  assert.equal(linzFocus(100, -45, 60, () => 10), 90);
  const scene = {imagery:"Basemaps"};
  const maps = [.5,.5,.01,.01, .5,.5,.03,.03, .5,.5,.14,.14,
                .5,.15,.5,.5, .5,-.9,2,2];
  const target = {east:0,north:0,focus:{east:0,north:-.7}};
  assert.equal(needsAerial(scene,maps,target),false);
  assert.equal(needsAerial(scene,maps,{...target,focus:{east:.7,north:0}}),true);
});
