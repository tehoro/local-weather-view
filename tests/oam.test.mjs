import test from "node:test";
import assert from "node:assert/strict";
import { searchBox, photograph, catalogue } from "../worker/oam.mjs";
import { discover, surveyTiles } from "../web/surveys.js";

const id = "5c8928cc225fc20007ab4e2f/0/5c8928cc225fc20007ab4e30";
const photo = {
  title: "Park",
  bbox: [-1, -1, 1, 1],
  properties: { tms: "https://tiles.openaerialmap.org/" + id + "/{z}/{x}/{y}" },
};

test("catalogue restricts paths, imagery and licence overrides", async (t) => {
  assert.equal(searchBox("/v2/1024/0"), undefined);
  assert.ok(searchBox("/v2/0/0").startsWith("-180.000000"));
  assert.equal(photograph(photo)[4], id);
  for (const properties of [
    { license: "CC BY-NC 4.0" },
    { license: "CC BY-SA 4.0" },
    { colorinterp: ["gray"] },
    { dtype: "float32" },
    { tms: "https://example.com" },
  ])
    assert.equal(
      photograph({
        ...photo,
        properties: { ...photo.properties, ...properties },
      }),
      undefined,
    );
  assert.equal(photograph({ ...photo, title: "City_DSM" }), undefined);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ meta: { license: "unknown" }, results: [photo] }),
  );
  await assert.rejects(catalogue("0,0,1,1"), /licence/);
});

test("only current discovery refreshes imagery, overlaps and cache are bounded", async (t) => {
  const requests = [];
  t.mock.method(
    globalThis,
    "fetch",
    () => new Promise((resolve) => requests.push(resolve)),
  );
  let refreshes = 0;
  const change = () => refreshes++;
  discover(0.4, 0.5, change);
  discover(0.5, 0.5, change);
  discover(0.5, 0.5, change);
  assert.equal(requests.length, 2);
  requests[1](
    Response.json(
      ["new", "old", "older", "oldest"].map((id) => [-1, -1, 1, 1, id]),
    ),
  );
  await new Promise(setImmediate);
  requests[0](Response.json([]));
  await new Promise(setImmediate);
  assert.equal(refreshes, 1);
  const tiles = surveyTiles(17, 65536, 65536);
  assert.equal(tiles.length, 3);
  assert.match(tiles[0].url, /\.webp\?url=.*\/new\.tif$/);
  assert.equal(discover(0.5, 0.5, change), 1);
  assert.equal(requests.length, 2);
});

test("survey details use acquisition dates and ground sample distance, including absent values", async () => {
  const { surveyDetails } = await import("../selector/survey-details.js");
  const row = photograph({
    ...photo,
    acquisition_start: "2025-05-06T00:00:00Z",
    acquisition_end: "2025-05-07T17:10:00Z",
    gsd: 0.03243,
  });
  assert.match(surveyDetails(row).date, /6.*7.*May.*2025/);
  assert.equal(surveyDetails(row).resolution, "3.2 cm/pixel");
  assert.equal(
    surveyDetails(
      photograph({
        ...photo,
        properties: { ...photo.properties, resolution_in_meters: 1.5 },
      }),
    ).resolution,
    "1.5 m/pixel",
  );
  assert.deepEqual(surveyDetails(photograph(photo)), {
    title: "Park",
    date: "Not reported",
    resolution: "Not reported",
  });
  assert.ok(searchBox("/v3/493/327"));
});
