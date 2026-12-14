import { test } from "node:test";
import assert from "node:assert/strict";
import { archive, iconRun, iconRuns } from "../pages/icon.js";
import { thermalColumns } from "../pages/weather.js";
const sample = (run) => ({ run, steps: [1, 2], tiles: ["7_46"] });
test("CH1 keeps its demo separate from rolling runs and survives a missing feed", async (t) => {
  const current = "2026121412",
    previous = "2026121400";
  const files = {
    "weather/manifest.json": sample(archive),
    "ch/latest.json": { run: current, previous },
    ["ch/" + current + "/manifest.json"]: sample(current),
    ["ch/" + previous + "/manifest.json"]: sample(previous),
  };
  t.mock.method(globalThis, "fetch", async (p) =>
    files[p] ? Response.json(files[p]) : new Response(null, { status: 404 }),
  );
  const all = await iconRuns("ch", "ch/");
  assert.deepEqual(
    all.map((r) => r.run),
    [current, previous, archive],
  );
  assert.equal(all.at(-1).base, "weather/");
  delete files["ch/latest.json"];
  assert.deepEqual(
    (await iconRuns("ch", "ch/")).map((r) => r.run),
    [archive],
  );
  await assert.rejects(iconRun("ch", "../", "ch/"));
  await assert.rejects(iconRuns("eu", "eu/"));
});
test("EU cycle and vertical grid are validated independently of the Swiss grid", async (t) => {
  const run = "2026121412";
  const file = {
    ...sample(run),
    levels: 74,
    spacingKm: 6.5,
    model: "icon-eu",
    tileDegrees: 2,
  };
  t.mock.method(globalThis, "fetch", async () => Response.json(file));
  assert.equal((await iconRun("eu", run, "eu/")).base, "eu/" + run + "/");
  await assert.rejects(iconRun("eu", "2026121400", "eu/"));
  const thermal = thermalColumns(
    [
      {
        n: 1,
        i: 0,
        s: [5],
        levels: Uint16Array.from({ length: 74 }, (_, i) => 7400 - i * 100),
        temperature: new Uint8Array(74).fill(140),
      },
    ],
    false,
    74,
  );
  assert.deepEqual(
    [thermal.count, thermal.heights[0], thermal.heights.at(-1)],
    [74, 100, 7400],
  );
});
