import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { readView, shareURL, scene } from "../web/view.mjs";
const base = "https://example.org/local/";
test("all valid hours round trip across site mounts", () => {
  scene.times.forEach((_, h) => {
    const v = { az: 123.5, pitch: 21, fov: 54, h };
    assert.deepEqual(readView(shareURL(base, v)), v);
    const b = gunzipSync(readFileSync("web/examples/zermatt/h" + h + ".gz"));
    assert.equal(b.length, 64 * 64 * (121 * 2 + 6 * 2));
  });
});
test("unsupported requests cannot silently open a wrong scene", () => {
  for (const q of [
    "lat=45&lon=7",
    "lon=0",
    "fov=1",
    "bearing=NaN",
    "run=latest",
    "time=00",
    "model=ifs",
  ])
    assert.throws(() => readView(base + "?" + q));
});
test("a single-hour pack restores its own viewpoint and valid time", () => {
  const pack = {
    ...scene,
    place: "Grindelwald",
    lat: 46.624,
    lon: 8.041,
    bearing: 207.6363,
    pitch: 22,
    fov: 49,
    defaultHour: 0,
    times: [scene.times[3]],
  };
  const v = readView(base, pack);
  assert.deepEqual(v, { h: 0, az: pack.bearing, pitch: 22, fov: 49 });
  const link = shareURL(base, v, pack);
  assert.deepEqual(readView(link, pack), v);
  assert.throws(() => readView(link));
});
