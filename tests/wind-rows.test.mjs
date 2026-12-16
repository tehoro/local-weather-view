import test from "node:test";
import assert from "node:assert/strict";
import { windRows } from "../pages/fields.js";
import { planFields } from "../pages/study.js";

// Two squares, one hour: [cell, three heights in km, U/V for three layers].
const rows = [
  [399, 11.827, 5.5, 0.21, 12.34375, -7.5, 0.01000213623046875,
    -0.004001617431640625, 45.1875, -63.90625],
  [3, 1, 0.5, 0.25, 0, 0, 0, 0, 0, 0],
];
// The same rows as written by tools/wind_tiles.py encode().
const f16 = Buffer.from(
  "jwEzLnwV0gAsSoDHHyEZnKZR/dMDAOgD9AH6AAAAAAAAAAAAAAAAAA==",
  "base64",
);
const buffer = (bytes) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

test("published float32 cloud winds decode unchanged", () => {
  const old = new Float32Array(rows.flat());
  const out = windRows(buffer(Buffer.from(old.buffer)), 1, undefined);
  assert.deepEqual([...out], [...old]);
  assert.throws(() => windRows(new ArrayBuffer(44), 1, undefined));
});

test("f16 cloud winds round trip from the Python writer at half size", () => {
  assert.equal(f16.length * 2, rows.flat().length * 4);
  const out = windRows(buffer(f16), 1, "f16");
  assert.equal(out.length, 20);
  rows.flat().forEach((v, i) =>
    assert.ok(Math.abs(out[i] - v) < 1e-6, `${i}: ${out[i]} vs ${v}`),
  );
  assert.throws(() => windRows(new ArrayBuffer(22), 1, "f16"));
  assert.throws(() => windRows(buffer(f16), 1, "f8"));
});

test("every float16 bit pattern matches a reference conversion", () => {
  if (typeof Float16Array !== "function") return;
  const hours = 1,
    stride = 4 + 6 * hours,
    bits = new Uint16Array(Math.ceil(65536 / 6) * stride);
  let k = 0;
  for (let i = 0; i < bits.length; i++)
    bits[i] = i % stride < 4 ? 0 : k++ & 65535;
  const out = windRows(bits.buffer, hours, "f16"),
    ref = new Float16Array(bits.buffer);
  for (let i = 0; i < bits.length; i++)
    if (i % stride >= 4 && !(isNaN(out[i]) && isNaN(ref[i])))
      assert.ok(Object.is(out[i], ref[i]), `bits ${bits[i]}`);
});

test("case study estimates follow the wind format", () => {
  const m = { base: "x/", steps: [1, 2], tiles: ["8_46"] };
  const size = (m) =>
    planFields(m, { "grid/8_46.bin": 1, "1/8_46.bin": 1 }, [1]).find(
      (j) => j.key === "wind/8_46.bin",
    ).estimate;
  assert.equal(size({ ...m, wind: "f16" }) * 2, size(m));
});
