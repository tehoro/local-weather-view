import test from "node:test";
import assert from "node:assert/strict";
import {estimateSnow} from "../web/precipitation.mjs";

const rows = [[-2,0,0,0,0.93],[-3,0,0,0,0.38]];
const at = (mass, temp, height, f=0) => estimateSnow(mass,temp,height,rows,0,f);

test("surface rates require snow at camera height and respect melting", () => {
  for (const s of [at(0,-2,5),at(NaN,-2,5),at(0.2,5,10)]) {
    assert.equal(s.rate + s.near + s.far + s.extra, 0);
  }
  assert.ok(at(0.001,-2,10).rate < 0.05);
  assert.ok(at(0.1,3,10).rate < at(0.1,0,10).rate);
});

test("surface influence fades with height and cannot suppress snow aloft", () => {
  const air = estimateSnow(0.012,-2,0,null,0,0);
  assert.deepEqual(at(0.012,-2,400),air);
  assert.deepEqual(at(0.012,undefined,20),air);
  assert.deepEqual(at(0.012,-2,75),at(0.012,-2,0));
  const middle = at(0.012,-2,250).rate;
  assert.ok(middle > air.rate && middle < at(0.012,-2,75).rate);
  assert.deepEqual(estimateSnow(0.012,-2,0,[[3,0,0,2,0]],0,0),air);
});

test("snow blends interval rates at the correct row without changing forecast values", () => {
  const snapshot = structuredClone(rows);
  const left = at(0.012,-2,60), right = at(0.012,-2,60,1);
  assert.ok(left.rate > 0.75 && left.rate < rows[0][4]);
  assert.ok(left.far > right.far && left.extra > right.extra);
  assert.ok(Math.abs(right.rate - estimateSnow(0.012,-2,60,rows,1,0).rate) < 1e-12);
  assert.deepEqual(estimateSnow(0.012,-2,60,rows.slice(0,1),0,0.5),left);
  assert.deepEqual(snapshot,rows);
});

test("particle budgets remain finite and bounded from trace to intense snow", () => {
  let previous = 0;
  for (let r=0.001; r<50; r*=1.035) {
    const s=estimateSnow(0.37*r**0.94,-2,50,null,0,0);
    assert.ok(Object.values(s).every(Number.isFinite));
    assert.ok(s.far + s.near >= previous);
    assert.ok(s.far <= 120000 && s.near <= 3200 && s.extra <= 3);
    assert.ok(s.nearTail >= 0 && s.nearTail <= 1);
    previous=s.far + s.near;
  }
});
