import test from "node:test";
import assert from "node:assert/strict";
import { rate } from "../web/meteogram.js";

test("hourly rates round to tenths of a millimetre and preserve missing values", () => {
  for (const [n, text] of [
    [0, "0.0"],
    [0.049, "0.0"],
    [0.05, "0.1"],
    [0.38, "0.4"],
    [1.73, "1.7"],
    [1.95, "2.0"],
    [null, "—"],
    [undefined, "—"],
    [NaN, "—"],
  ])
    assert.equal(rate(n), text);
});
