import test from 'node:test';
import assert from 'node:assert/strict';
import {intensity,rainBins} from '../web/precipitation.mjs';

test('surface guidance needs local liquid rain and fades with height',()=>{
  assert.equal(intensity(0,21.7,30),0);
  assert.equal(intensity(.028,1,30),0);
  assert.ok(intensity(.028,21.7,30)>.99);
  assert.ok(intensity(.028,21.7,200)<intensity(.028,21.7,30));
  assert.equal(intensity(.028,21.7,400),0);
  assert.equal(intensity(.6,NaN,500),intensity(.6,0,500));
  assert.deepEqual(rainBins(0,21.7,30),[]);
});
