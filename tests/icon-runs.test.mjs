import { test } from "node:test";
import assert from "node:assert/strict";
import { archive, iconRun, iconRuns } from "../pages/icon.js";
import { thermalColumns } from "../pages/weather.js";
const sample = (run) => ({ run, steps: [1, 2], tiles: ["7_46"] });
test("CH1 keeps its demo separate from rolling runs and survives a missing feed", async (t) => {
  const current = "2026121412",
    previous = "2026121400";
  const files = {
    ["ch/" + archive + "/manifest.json"]: sample(archive),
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
  // The demo is read from the data root, with weather/ only for local builds.
  assert.equal(all.at(-1).base, "ch/" + archive + "/");
  assert.equal((await iconRun("ch", archive, "")).base, "weather/");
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

test("comparison picks the same UTC run and keeps native series strides", async () => {
  const { pairRuns } = await import("../pages/icon.js");
  const hours = (n) => Array.from({ length: n }, (_, i) => i + 1);
  const ch = { run: "2026121512", steps: hours(33) };
  const eu = { run: ch.run, steps: hours(36) };
  const next = { ...eu, run: "2026121600" };
  assert.equal(pairRuns([ch], [next]).length, 0);
  const [pair] = pairRuns([ch], [next, eu]);
  assert.equal(pair.run, ch.run);
  assert.deepEqual(pair.steps, hours(33));
  assert.equal(pair.eu.steps.length, 36);
  assert.equal(pair.ch.steps.length, 33);
  assert.deepEqual(pairRuns([sample(archive)], [sample(archive)]), []);
});

test("NZ ICON requires the complete global subset and never substitutes Swiss data", async (t) => {
  const run = "2026121600";
  const m = {run, model: "icon-nz", steps: Array.from({length:36}, (_, i) => i + 1),
    levels:74, spacingKm:13, tiles:["174_-42"]};
  t.mock.method(globalThis, "fetch", async url =>
    Response.json(url.endsWith("latest.json") ? {run} : m));
  assert.equal((await iconRuns("iconz", "nz/"))[0].steps.at(-1), 36);
  m.model = "icon-eu";
  await assert.rejects(iconRuns("iconz", "nz/"), /No complete/);
  m.model = "icon-nz";
  m.steps.pop();
  await assert.rejects(iconRuns("iconz", "nz/"), /No complete/);
});

test("Australia only offers complete 74-layer Australian runs", async t => {
  const run="2026121712", previous="2026121700";
  const m={run,model:"icon-au",steps:Array.from({length:36},(_,i)=>i+1),
    levels:74,spacingKm:13,tiles:["150_-34"]};
  t.mock.method(globalThis,"fetch",async url=>Response.json(
    url.endsWith("latest.json")?{run,previous}:
    url.includes(previous)?{...m,run:previous,model:"icon-nz"}:m));
  assert.deepEqual((await iconRuns("iconau","au/")).map(r=>r.run),[run]);
  m.levels=73;
  await assert.rejects(iconRuns("iconau","au/"),/No complete/);
  m.levels=74;
  m.steps.pop();
  await assert.rejects(iconRuns("iconau","au/"),/No complete/);
});
