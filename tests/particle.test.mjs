import test from "node:test";
import assert from "node:assert/strict";
import {
  particleField, particleView,
  sampleParticles,
  particleWind,
  surfaceCell,
} from "../web/view.mjs";

test("sample snow and rain in physical units across both altitude spacings", () => {
  const raw = new Uint8Array(375 * 4096);
  const i = 80 * 4096 + 32 * 64 + 32;
  raw[2 * i + 1] = 120;
  raw[254 * 4096 + i] = 80;
  const f = particleField(raw);
  const check = (x, y, z, w) => {
    const [s, r] = sampleParticles(f, x, y, z);
    assert(Math.abs(s - (w * Math.expm1(6)) / 1e4) < 1e-7);
    assert(Math.abs(r - (w * Math.expm1(4)) / 1e4) < 1e-7);
  };
  check(0, 0, 8000, 1);
  check(500, -500, 7950, 1 / 8);
  check(0, 0, 8100, 1 / 2);
  check(16000, 16000, 15999, 0);
  check(0, 0, 16000, 0);
});
test("wind uses components and time-dependent heights, then holds the top level", () => {
  const series = {
    rows: [[0, 2, -5]],
    windProfile: [1, 3, 6, -2, -5, 2, 7, 4, 9],
  };
  assert.deepEqual(particleWind(series, 0, 500, 500), [2, -5]);
  assert.deepEqual(particleWind(series, 0, 755, 500), [0, -5]);
  assert.deepEqual(particleWind(series, 0, 2000, 500), [0, 1]);
  series.heights = [[1, 5, 8]];
  assert.deepEqual(particleWind(series, 0, 3000, 500), [0, 1]);
  assert.deepEqual(particleWind(series, 0, 9000, 500), [4, 9]);
});
test("surface station follows the nearest covered native cell", () => {
  const cells = [
    { x: 0, y: 0 },
    { x: -5, y: 0 },
  ];
  assert.equal(surfaceCell(cells, { x: -2400, y: 0 }, 5), cells[0]);
  assert.equal(surfaceCell(cells, { x: -2600, y: 0 }, 5), cells[1]);
  assert.equal(surfaceCell(cells, { x: -2600, y: 0 }, 1), null);
});

test("the extended forecast grid retains precipitation at its far corners", () => {
  const raw = new Uint8Array(375*4096);
  raw[2*(4*64+60)+1]=120;
  const field=particleField(raw);
  assert(sampleParticles(field,28000,-28000,0)[0]>0);
  assert.deepEqual(sampleParticles(field,28001,-28000,0),[0,0]);
});

test("direct hosted particle samples match compact fields through flight and interpolation",()=>{
  const frames=[13,79].map(seed=>{
    const raw=Uint8Array.from({length:375*4096},(_,i)=>(i*seed+(i>>11))%256);
    const view=particleView(raw);
    assert.equal(view.volume,raw);
    return [particleField(raw),view];
  });
  for(const z of [-1,0,42,7950,8000,8001,8100,15999,16000])
    for(const x of [-28001,-28000,-22745,0,523,27999,28000,28001]){
      const at=i=>frames.map(f=>sampleParticles(f[i],x,-x*.7,z));
      const old=at(0),direct=at(1);
      assert.deepEqual(direct,old);
      const blend=pair=>pair[0].map((v,i)=>v*.33+pair[1][i]*.67);
      assert.deepEqual(blend(direct),blend(old));
    }
  const legacy=new Uint8Array(254*4096);
  assert.deepEqual(particleView(legacy),particleField(legacy));
});
