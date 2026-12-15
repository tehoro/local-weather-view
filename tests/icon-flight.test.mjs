import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { atmosphere } from "../pages/weather.js";
import { surfaceCell } from "../web/view.mjs";

test("ICON-CH1 fetches the next tile and keeps surface cells relative to launch", async t => {
  const center = { x: 80000, y: 8000 };
  const p = { lat: 46.4, lon: 7.5, bearing: 90, step: 3, center, indexSurface: true };
  const m = { tiles: ["7_46", "8_46"], base: "https://example.org/ch1/" };
  const grid = Buffer.alloc(171);
  grid.writeFloatLE(p.lat + 8 / 111.16);
  grid.writeFloatLE(p.lon + 80 / (111.32 * Math.cos(p.lat * Math.PI / 180)), 4);
  t.mock.method(globalThis, "fetch", async url => {
    assert.match(url, /8_46[.]bin$/);
    const bytes = url.includes("/grid/") ? grid : Buffer.alloc(url.includes("rain-") ? 80 : 176);
    return new Response(gzipSync(bytes));
  });
  const result = await atmosphere(p, m, new Date());
  assert.equal(result.point.tile, "8_46");
  assert.equal(surfaceCell(result.locations, center, 1).tile, "8_46");
  assert.ok(!surfaceCell(result.locations, {x:0,y:0}, 1));
  await assert.rejects(atmosphere(p, {...m, tiles:["7_46"]}, new Date()), /coverage/);
});
