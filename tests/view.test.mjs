import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { readView, shareURL, scene } from "../web/view.mjs";
import worker, { keyFor } from "../worker/index.mjs";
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
const path = "/v1/icon-ch1/2026121300/08/2608-1088.bin";
test("reject unbounded and misaligned tile requests", () => {
  assert.equal(keyFor(path), path.slice(1));
  for (const bad of [
    "/",
    path.replace("2608", "2609"),
    path.replace("08/", "40/"),
    path.replace("1300", "1301"),
    path.replace("1213", "0230"),
  ])
    assert.equal(keyFor(bad), null);
});
test("serve cached bytes and never store failed responses", async () => {
  const store = new Map(),
    req = new Request("https://example.org" + path);
  const env = {
    TILES: {
      async get(k) {
        if (store.has(k)) return { body: store.get(k) };
      },
      async put(k, v) {
        store.set(k, v);
      },
    },
  };
  assert.equal((await worker.fetch(req, env)).status, 503);
  env.PACKER = { fetch: async () => new Response("wrong") };
  assert.equal((await worker.fetch(req, env)).status, 503);
  assert.equal(store.size, 0);
  env.PACKER = {
    fetch: async () =>
      new Response("abc", {
        headers: {
          "Content-Length": "3",
          "X-Tile-Key": path.slice(1),
          "Content-Type": "application/octet-stream",
        },
      }),
  };
  assert.equal(await (await worker.fetch(req, env)).text(), "abc");
  delete env.PACKER;
  assert.equal(await (await worker.fetch(req, env)).text(), "abc");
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
