import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { pack, wrf, wrfSurface } from "../pages/wrf.js";

test("WRF preloading shares downloads, retries failures and reuses compressed data", async (t) => {
  const m = {
    nx: 1,
    ny: 1,
    km: 1,
    size: 24,
    interval: 3,
    steps: Array.from({ length: 10 }, (_, i) => i),
    base: "https://example.org/run/h54/1/",
    rolling: true,
  };
  const loaded = [];
  globalThis.self = { postMessage: ({ packed }) => loaded.push(packed) };
  t.after(() => delete globalThis.self);
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(url);
    if (
      url.endsWith("/1-0_0.bin") &&
      requests.filter((r) => r === url).length === 1
    )
      return new Response("", { status: 503 });
    const bytes = url.endsWith("/grid.bin")
      ? 12
      : url.endsWith("s-0_0.bin")
        ? 400
        : 735;
    return new Response(gzipSync(Buffer.alloc(bytes)));
  });
  const read = (step) =>
    wrf({ lat: 0, lon: 0, step }, m, 1, 0, new Map(), new Float32Array(65536));
  await read(0);
  const halves = new Float32Array(65536);
  halves[0] = 12;
  const local = wrfSurface({ tile: "0_0", index: 0, count: 1 }, m, halves);
  assert.deepEqual(local.rows[3], [12, 12, 12, 12, 12]);
  assert.deepEqual(local.heights[3], [12, 12, 12]);
  await pack(m, 1);
  assert.deepEqual(loaded.at(-1), [0, 1]);
  await Promise.all([pack(m, 1), read(3), read(4)]);
  await read(6);
  await read(0);
  await pack(m, 3);
  assert.equal(requests.length, 7);
  assert.equal(requests[2], "https://example.org/run/chunks/1/0-0_0.bin");
  assert.equal(requests.at(-1), m.base + "3-0_0.bin");
});

test("regional peak catalogues include landmark summits", () => {
  for (const [region, name, y, x] of [
    ["nz", "Taranaki Maunga", -39.296, 174.064],
    ["nz", "Aoraki / Mount Cook", -43.595, 170.142],
    ["eu", "Matterhorn", 45.976, 7.659],
  ]) {
    const peaks = JSON.parse(
      readFileSync(
        new URL("../selector/peaks-" + region + ".json", import.meta.url),
      ),
    );
    assert(
      peaks.some(
        ([title, lat, lon]) =>
          name === title &&
          Math.abs(y - lat) < 0.002 &&
          Math.abs(x - lon) < 0.002,
      ),
    );
  }
});

test("a distant seek restores its left frame after smoothing neighbours evict it", async () => {
  const src = readFileSync(new URL("../web/app.js", import.meta.url), "utf8");
  const frames = new Map(), live = { step: 0 };
  const exercise = new Function("frames", "live", `
    const hosted=true, models=null, scene={km:5}, wrfBuffer=true, aheadSteps=()=>7;
    const history={replaceState(){}}, captureFrame=true, timeline={}, viewLink=()=>"",
          sun=[], weather=[], snow=[], swath={}, buttons=[{}], formatTime=()=>"",
          stepMs=1200000, first=0, lastHour=129, $=()=>({checked:true});
    scene.run="2026-12-14T18:00Z"; scene.times=[];
    let following, elapsed;
    ${src.slice(src.indexOf("function remember("),src.indexOf("// Only one playback task"))}
    ${src.slice(src.indexOf("function transitionSteps("),src.indexOf("async function stepView("))}
    async function getFrame(k) {
      return frames.get(k) ?? remember(k,{sun:[k],weather:[k],snow:[k]}, {vol:k});
    }
    return async () => {
      for(let k=0;k<11;k++) await getFrame(k);
      const [left,right]=await Promise.all([getFrame(57),transition(58)]);
      selectFrame(57,left);
      return [right.before,right.after];
    };
  `)(frames,live);
  assert.deepEqual(await exercise(),[56,59]);
  assert.equal(frames.get(live.step)?.group.vol,57);
  assert.ok(frames.size<=11);
});

test("ICON prepares both smooth intervals before play and can preload the whole run", async () => {
  const src = readFileSync(new URL("../web/app.js", import.meta.url), "utf8");
  const frames = new Map([[9, true]]);
  const fullLoad = { checked: false };
  const prepare = new Function("frames", "fullLoad", `
    const steps = Array.from({length:15}, (_, i) => i+5);
    const first=5, lastHour=19, live=true, scene={}, $=()=>({checked:true});
    const getFrame = async k => frames.set(k,true);
    ${src.slice(src.indexOf("function transitionSteps("),src.indexOf("async function transition("))}
    ${src.slice(src.indexOf("function prepareIcon("),src.indexOf("function scheduleForecast("))}
    return prepareIcon;
  `)(frames, fullLoad);
  await prepare(9, 12, () => true);
  assert.deepEqual([...frames.keys()].sort((a,b)=>a-b), [8,9,10,11,12]);
  await prepare(13, 16, () => false);
  assert.equal(frames.size, 5);
  fullLoad.checked = true;
  await prepare(17, 19, () => true);
  assert.equal(frames.size, 15);
  assert.ok(frames.has(5) && frames.has(19));
});

test("a shifted WRF volume reads new tiles in the original flight projection", async t => {
  const { wrf } = await import("../pages/wrf.js?shifted");
  const m = { nx:2, ny:1, size:1, km:1, interval:1, steps:[0], base:"https://example.org/" };
  globalThis.self = { postMessage() {} };
  t.after(() => delete globalThis.self);
  const requests = [];
  t.mock.method(globalThis, "fetch", async url => {
    requests.push(url);
    const bytes = url.endsWith("grid.bin")
      ? new Float32Array([-41, -41 + 42/111.16, 175, 175, 10, 450])
      : Buffer.alloc(url.includes("s-") ? 40 : 245);
    return new Response(gzipSync(bytes));
  });
  const bins = new Map();
  await wrf({lat:-41,lon:175,step:0,center:{x:42000,y:0}},m,0,1,bins,new Float32Array(65536));
  const [point] = [...bins.values()].flat();
  assert.equal(point.key,"1_0");
  assert.ok(Math.abs(point.x)<.001);
  assert.equal(point.y,0);
  assert.equal(point.z,450);
  assert.deepEqual(requests.map(url=>new URL(url).pathname),["/grid.bin","/s-1_0.bin","/0-1_0.bin"]);
});
