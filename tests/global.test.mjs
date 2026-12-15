import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { solar } from "../pages/weather.js";

// Load the same browser time zone data as tools/pages.mjs.
const code = readFileSync("pages/global.js","utf8").replace(
  'import tzlookup from "./zones.js";',
  () => readFileSync("node_modules/tz-lookup/tz.js","utf8")
);
const { zone, midday, duration } = await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));

test("Global midday uses the launch point and handles clock changes", () => {
  assert.equal(duration, 2160);
  const ny = zone(40.705, -74.013);
  assert.equal(ny, "America/New_York");
  assert.equal(midday(Date.parse("2026-03-08T05:00Z"), ny), 660);
  assert.equal(midday(Date.parse("2026-11-01T04:00Z"), ny), 780);
  assert.equal(midday(Date.parse("2026-12-15T03:05Z"), ny), 835);
  assert.equal(midday(Date.parse("2026-12-15T03:05Z"), zone(-40.75,175.14)),1195);
});

test("Sun moves within each minute and crosses the horizon", () => {
  const at = time => solar(new Date("2026-12-15T"+time+"Z"),40.705,-74.013,0,1);
  assert.ok(at("17:00:00")[2]>0.4);
  assert.ok(at("05:00:00")[2]<0);
  assert.notDeepEqual(at("17:00:00"),at("17:00:30"));
});
