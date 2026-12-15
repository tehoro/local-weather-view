import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { speedText, tempText, heightText, weatherText } from "../web/meteogram.js";

function preferences(timeZone) {
  const window = {};
  runInNewContext(readFileSync(new URL("../pages/display.js", import.meta.url), "utf8"), {
    window, Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone }) }) },
  });
  return window.Units;
}

test("UK defaults and independent height, wind and temperature preferences", t => {
  const prefs = globalThis.Units = preferences("Europe/London");
  t.after(() => delete globalThis.Units);
  assert.equal(heightText(30), "98 ft");
  assert.equal(tempText(-0.3), "0");
  assert.equal(tempText(-6.8), "-7");
  assert.equal(weatherText([1.3, 4, 0, 0, 0]).wind, "W 10 mph");
  prefs.setChoice("height","m");
  assert.equal(heightText(30), "30 m");
  assert.equal(prefs.unit("m/s"), "mph");
  prefs.setChoice("temperature","F");
  assert.equal(tempText(0.4), "33");
  assert.equal(preferences("America/New_York").unit("m"), "ft");
  assert.equal(preferences("Pacific/Auckland").unit("m"), "m");
});

test("wind rounding happens after conversion, keeping light winds to one unit", t => {
  const prefs = globalThis.Units = preferences("Pacific/Auckland");
  t.after(() => delete globalThis.Units);
  assert.deepEqual([0,1.2,3.7,4.9,5,7.4,7.5,12.6].map(speedText), [0,1,4,5,5,5,10,15]);
  prefs.setChoice("wind","mph");
  assert.equal(speedText(6),4);
  assert.equal(speedText(12),5);
  assert.equal(speedText(13),10);
});
