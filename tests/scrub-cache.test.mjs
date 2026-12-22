import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../web/app.js", import.meta.url), "utf8");
function setup(model = "icon-nz", preload = false) {
  return new Function("scene", "fullLoad", `
    const live = {step: 30}, steps = Array.from({length: 36}, (_, i) => i + 1);
    const first = 1, lastHour = 36, intervalMinutes = 60, hosted = true;
    const models = null, iconBuffer = true, wrfBuffer = false, frames = new Map();
    const playing = false, busy = false, $ = () => ({checked: true});
    let seeking = null;
    ${src.slice(src.indexOf("function cacheFrame("),src.indexOf("// Only one playback task"))}
    ${src.slice(src.indexOf("function rollingSeek("),src.indexOf("const aheadSteps ="))}
    ${src.slice(src.indexOf("function transitionSteps("),src.indexOf("async function transition("))}
    return {frames, rollingSeek, seek: k => seeking = (k-first)*60,
      add: k => cacheFrame(frames, k, {k}), use: (k,m) => touchInterval(frames,k,m)};
  `)({model}, {checked:preload});
}

test("rolling ICON promotes a selected interval without extending the weather cache", () => {
  const {frames, add, use} = setup();
  for(let i=1;i<=14;i++) add(i);
  const original = frames.get(2);
  use(2, 15);
  for(let i=15;i<=24;i++) add(i);
  assert.equal(frames.size,14);
  assert.equal(frames.get(2), original);
  for(const k of [1,2,3,4]) assert.ok(frames.has(k));
  use(1,0);
  add(25);
  assert.ok(frames.has(1));
});

test("a late prefetch cannot evict either side of a distant seek", () => {
  const {frames, add, seek} = setup("icon-au");
  seek(8);
  for(const i of [29,30,31,32,7,8,9,10]) add(i);
  for(let i=11;i<=28;i++) add(i);
  for(const k of [29,30,31,32,7,8,9,10]) assert.ok(frames.has(k));
  assert.equal(frames.size,14);
});

test("full preload and other models retain the previous policy", () => {
  const {frames, rollingSeek, add} = setup("icon-au", true);
  assert.equal(rollingSeek(), false);
  for(let i=1;i<=36;i++) add(i);
  assert.equal(frames.size,36);
  for(const model of ["icon-ch1", "icon-eu", "hrrr"]) assert.equal(setup(model).rollingSeek(), false);
});
