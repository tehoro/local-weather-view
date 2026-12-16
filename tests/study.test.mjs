import test from "node:test";
import assert from "node:assert/strict";
import {
  windowFor,
  planFields,
  encodeStudy,
  decodeStudy,
  studyURL,
} from "../pages/study.js";
import { field, mountFields } from "../pages/fields.js";

test("case windows preserve forecast indices and bracket the saved minute", () => {
  const steps = Array.from({ length: 33 }, (_, i) => i + 1);
  assert.deepEqual(windowFor(steps, 12, 0, 60, "now"), {
    visible: [12],
    support: [12],
  });
  assert.deepEqual(windowFor(steps, 12, 37, 60, "now"), {
    visible: [12, 13],
    support: [11, 12, 13, 14],
  });
  assert.deepEqual(
    windowFor(steps, 32, 17, 60, "six").visible,
    [27, 28, 29, 30, 31, 32, 33],
  );
  assert.equal(windowFor(steps, 3, 1, 20, "six").visible.length, 19);
  assert.deepEqual(windowFor(steps, 22, 0, 60, "all").support, steps);
});

test("rolling WRF includes each shared chunk once and the local tail", () => {
  const m = {
    km: 1,
    rolling: true,
    interval: 3,
    steps: [0, 1, 2, 3, 4, 5, 6],
    size: 24,
    nx: 145,
    ny: 180,
    base: "https://example.org/run/m20/h54/1/",
    surfaceHours: 36,
  };
  const jobs = planFields(
    m,
    { "grid.bin": 300, "s-0_0.bin": 400, "1-0_0.bin": 150 },
    [3, 4, 5, 6],
  );
  assert.deepEqual(
    jobs.map((j) => j.url),
    [
      m.base + "grid.bin",
      "https://example.org/run/m20/h36/1/s-0_0.bin",
      "https://example.org/run/m20/chunks/1/1-0_0.bin",
      m.base + "2-0_0.bin",
    ],
  );
});

test("portable ICON case round trip, corruption checks and isolated replay", async (t) => {
  const m = {
    run: "2026121300",
    base: "https://example.org/live/",
    steps: [5, 6, 7],
    tiles: ["6_46"],
  };
  const jobs = planFields(m, { "grid/6_46.bin": 100 }, [6]);
  const meta = {
    manifest: m,
    mode: "now",
    settings: {},
    title: "Genève & lake",
    model: "icon-ch1",
    visible: [6],
    start: Date.UTC(2026, 11, 13),
    camera: { lat: 46.2, lon: 6.15, axis: 208, step: 6, flyX: 20, flyY: -45 },
    cams: [],
  };
  const files = new Map(jobs.map(({ key }) => [key, new Blob([key])]));
  files.set("preview.jpg", new Blob(["image"]));
  const blob = await encodeStudy(meta, files);
  const replay = await decodeStudy(blob);
  assert.equal(
    replay.meta.manifest.base,
    "https://archive.invalid/run/grid/icon/",
  );
  const url = studyURL(replay.meta, "local", "https://example.org/");
  assert.equal(url.searchParams.get("name"), meta.title);
  assert.equal(url.searchParams.get("flyY"), "-45");
  assert.equal(url.searchParams.get("cycle"), m.run);
  await assert.rejects(decodeStudy(blob.slice(0, -1)));
  await assert.rejects(decodeStudy(new Blob([blob.slice(0, -1), "!"])));
  files.delete("6/rain-6_46.bin");
  const tiles = Array.from({length:1080}, (_, i) =>
    (2 * (i % 45) - 26) + "_" + (24 + 2 * Math.floor(i / 45)));
  const eu = await decodeStudy(await encodeStudy({
    ...meta, model: "icon-eu",
    manifest: {...m, tiles, precipitationProfiles:false, tileDegrees:2, spacingKm:6.5, levels:74},
  }, files));
  assert.equal(studyURL(eu.meta, "local", "https://example.org/").searchParams.get("icon"), "eu");
  await assert.rejects(decodeStudy(await encodeStudy(meta, files)));
  t.mock.method(globalThis, "fetch", () =>
    assert.fail("unexpected live request"),
  );
  mountFields(replay.files);
  t.after(() => mountFields(undefined));
  assert.equal(
    await (await field("weather/series/6_46.bin?hours=5-6-7")).text(),
    "series/6_46.bin",
  );
  await assert.rejects(field("weather/7/6_46.bin"), /Missing/);
});
