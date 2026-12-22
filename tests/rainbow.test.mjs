import test from "node:test";
import assert from "node:assert/strict";
import {
  aim, lunarSheetScore,
  distance,
  select,
  arcSignal,
  chooseView,
} from "../pages/rainbow-worker.js";

test("Wellington morning search looks away from the sun", () => {
  const p = aim(new Date("2026-12-21T19:40Z"), { lat: -41.34, lon: 174.764 });
  assert.ok(Math.abs(p.bearing - 276) < 1);
  assert.ok(p.alt > 25 && p.alt < 35);
});
test("search radius handles the date line", () => {
  assert.ok(distance({ lat: 0, lon: 179.8 }, { lat: 0, lon: -179.8 }) < 50);
  assert.ok(distance({ lat: 0, lon: 179.75 }, { lat: 0, lon: -179.75 }) > 50);
});
test("group nearby showers by elapsed minutes, not model step count", () => {
  const rows = [1, 2, 3, 4].map((step) => ({
    step,
    score: 5 - step,
    lat: 46,
    lon: 7,
  }));
  assert.deepEqual(
    select(rows, 20).map((p) => p.step),
    [1, 4],
  );
  assert.equal(select(rows, 60).length, 4);
});

test("sky check excludes rain below an elevated camera and obscured drops", () => {
  const sun = aim(new Date("2026-12-21T19:00Z"), {
    lat: -39.295,
    lon: 174.068,
  });
  const rain = (_, __, z) => ({ rain: z < 1750 ? 0.05 : 0, cloud: 0, snow: 0 });
  const flat = () => 0;
  assert.equal(arcSignal(sun, 2702, rain, flat), 0);
  assert.ok(arcSignal(sun, 500, rain, flat) > 0.012);
  assert.equal(
    arcSignal(sun, 500, rain, (x, y) => (Math.hypot(x, y) > 0.05 ? 3000 : 0)),
    0,
  );
  const fog = () => ({ cloud: 2, rain: 0.05, snow: 0 });
  assert.ok(arcSignal(sun, 500, fog, flat) < 0.012);
  assert.equal(
    arcSignal(sun, 500, () => ({ snow: 0.1, cloud: 0, rain: 0 }), flat),
    0,
  );
});

test("prefer the lowest clear arc and cap automatic views at 150 m", () => {
  const view = { dist: 14, score: 0.7 };
  const tried = [];
  const low = chooseView(
    view,
    (h) => {
      tried.push(h);
      return h === 5 ? 0.075 : 0.095;
    },
    false,
  );
  assert.deepEqual(tried, [5, 50, 150]);
  assert.equal(low.height, 5);
  assert.equal(
    chooseView(view, (h) => (h === 5 ? 0.025 : 0.1), false).height,
    50,
  );
  assert.equal(
    chooseView(view, (h) => (h === 150 ? 0.1 : 0), false).height,
    150,
  );
  assert.equal(
    chooseView(view, () => 0.001, false),
    null,
  );
});
test("prefer nearby land when signals are otherwise equal", () => {
  const rank = (dist, offshore) =>
    chooseView({ dist, score: 0.6 }, () => 0.09, offshore).score;
  assert.ok(rank(7, false) > rank(60, false));
  assert.ok(rank(7, false) > rank(7, true));
});

test("lunar finder favours an even veil over bright isolated patches", () => {
  const score = (xs) => lunarSheetScore(xs.reduce((a,x)=>a+x,0),
    xs.reduce((a,x)=>a+x*x,0),xs.length);
  assert.equal(score([0,0,0,0]),0);
  assert.ok(score([.2,.2,.2,.2]) > score([.4,0,.4,0]));
  assert.ok(score([.2,.2,.2,.2]) > score([.1,.1,.1,.1]));
});
