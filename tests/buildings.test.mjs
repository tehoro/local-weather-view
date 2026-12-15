import test from "node:test";
import assert from "node:assert/strict";
import { district, nearby, mesh, stream } from "../pages/buildings.js";
import { gzipSync } from "node:zlib";
const area = {
  lat: -40.755,
  lon: 175.14,
  radius: 4,
  name: "otaki",
  tiles: ["0_0", "1_0", "3_0"],
};
const house = new Int16Array([
  1, 4, 6, 38, 0, 4, 0, 0, 100, 0, 100, 80, 0, 80, 0, 1, 2, 2, 3, 0,
]);
test("load the nearest available survey and release tiles at altitude", () => {
  assert.equal(district([area], area), area);
  assert.equal(district([area], { lat: 46, lon: 6 }), undefined);
  assert.deepEqual(
    nearby(area, area, 0, 0, 125).map((t) => t.key),
    ["0_0", "1_0"],
  );
  assert.equal(nearby(area, area, 0, 0, 1900).length, 0);
  assert.equal(nearby(area, area, 3500, 0, 100)[0].key, "3_0");
});
test("single-storey footprint follows sloping terrain with level roof", () => {
  const tile = nearby(area, area, 0, 0, 60)[0];
  const data = mesh(house, tile, (x) => 9 + x / 5);
  assert.equal(data.length, 30 * 4);
  assert.equal(data[2], 6);
  for (let i = 24 * 4; i < data.length; i += 4) {
    assert.ok(Math.abs(data[i + 2] - 13.8) < 0.001);
    assert.ok(data[i + 3] >= 10);
  }
  assert.throws(() => mesh(house.slice(0, 9), tile, () => 0));
});
test("stream unloads GPU buffers on travel and toggle", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(gzipSync(house)));
  globalThis.GPUBufferUsage = { VERTEX: 1, COPY_DST: 2 };
  let freed = 0;
  const dev = {
    createBuffer: () => ({ destroy: () => freed++ }),
    queue: { writeBuffer() {} },
  };
  const layer = stream(
    dev,
    area,
    area,
    () => 10,
    () => {},
    () => {},
  );
  layer.follow(0, 0, 80, true);
  await t.waitFor(() => assert.equal(layer.loaded.size,2));
  layer.follow(3500, 0, 80, true);
  await t.waitFor(() => assert.ok(layer.loaded.has("3_0")));
  assert.equal(freed, 1);
  layer.follow(3500, 0, 80, false);
  assert.equal(freed, 3);
  assert.equal(layer.loaded.size, 0);
  delete globalThis.GPUBufferUsage;
});
