import test from "node:test";
import assert from "node:assert/strict";
import { restoreHeights, surfaceBytes } from "../pages/wrf.js";
test("WRF height deltas wrap and reset at tile rows, levels and times", () => {
  const bytes = new Uint8Array(294 * 4 * 3).fill(171);
  for (let t = 0; t < 3; t++)
    for (let l = 0; l < 49; l++)
      bytes.set([255, 2, 3, 255], t * 245 * 4 + l * 4);
  restoreHeights(bytes.buffer, 2, 4, 3);
  for (let t = 0; t < 3; t++) {
    assert.deepEqual(
      [...bytes.slice(t * 245 * 4, t * 245 * 4 + 8)],
      [255, 1, 3, 2, 255, 1, 3, 2],
    );
    assert.equal(bytes[t * 245 * 4 + 98 * 4], 171);
  }
  assert.equal(bytes.at(-1), 171);
});
test("older windows read a prefix of the shared WRF surface tile", () => {
  const src = Uint8Array.from({ length: 240 }, (_, i) => i);
  const result = new Uint8Array(surfaceBytes(src.buffer, 2, 2, 3));
  assert.equal(result.length, 160);
  assert.deepEqual([...result.slice(80, 88)], [2, 8, 3, 9, 14, 20, 15, 21]);
  assert.throws(() => surfaceBytes(src.buffer, 2, 4, 3));
});
