import test from "node:test";
import assert from "node:assert/strict";
import { motionController as controller } from "../web/adaptive.mjs";

test("adaptive playback ignores stalls, backs off under load and restores detail", () => {
  const { cruise, steer } = controller();
  assert.equal(cruise.target, 20);
  let now = 10000;
  function sample(n, cost, gap) {
    for (let i = 0; i < n; i++) steer(cost, now += gap);
  }
  sample(15, 20, 100);
  sample(1, 240, 250);
  sample(10, 20, 33);
  assert.equal(cruise.width, 720);
  sample(50, 81, 89);
  assert.equal(cruise.width, 320);
  sample(16, 15, 19);
  assert.equal(cruise.width, 320);
  sample(1000, 12, 17);
  assert.equal(cruise.width, 1080);
});

test("the same sustained workload gives Detailed the largest width", () => {
  const widths = [30, 24, 20].map(target => {
    const { cruise, steer } = controller();
    cruise.target = target;
    let now = 10000;
    for (let i = 0; i < 300; i++) {
      const cost = 65 * (cruise.width / 720) ** 2;
      steer(cost, now += cost + 7);
    }
    return cruise.width;
  });
  assert.ok(widths[0] < widths[1] && widths[1] < widths[2]);
});

import {frameTimer, motionWidth} from "../web/adaptive.mjs";
test("no timer is required, and a slow GPU vetoes growth on a fast CPU",()=>{
  assert.equal(frameTimer({features:new Set()}),null);
  const c=controller(30,960,392);
  let t=10000;
  for(let i=0;i<220;i++)c.steer(9,t+=17,31);
  assert.equal(c.cruise.width,720);
  for(let i=0;i<220;i++)c.steer(9,t+=17);
  assert.equal(c.cruise.width,960);
  c.reset();
  assert.equal(c.cruise.samples.length,0);
  for(let i=0;i<220;i++)c.steer(58,t+=65);
  assert.equal(c.cruise.width,392);
  assert.ok(motionWidth(960,390,844,2)<720);
  assert.equal(motionWidth(960,412,250,2),824);
});

test("alternating near-budget samples hold resolution steady",()=>{
  const c=controller();
  for(let i=0;i<400;i++)c.steer(i%2?39.5:49.8,10000+50*i);
  assert.equal(c.cruise.width,720);
});

test("extended detail needs sustained spare time and respects the target",()=>{
  for(const [target,cost,expected] of [[20,14,1280],[20,30,1080],[24,14,1080],[30,14,1080]]){
    const c=controller(target,1280);
    for(let i=0;i<1000;i++)c.steer(cost,10000+i*(cost+3));
    assert.equal(c.cruise.width,expected);
  }
});

import {waterStride} from '../web/adaptive.mjs';
test('paused water adapts to sustained cost without bouncing on a single stall',()=>{
  const samples=[];
  let stride=1;
  function step(times){
    for(const ms of times)stride=waterStride(stride,samples,ms);
    return stride;
  }
  assert.equal(step([30,31,197,30,32]),1);
  assert.equal(step(Array(5).fill(198)),2);
  assert.equal(step(Array(5).fill(48)),2);
  assert.equal(step(Array(10).fill(75)),3);
  assert.equal(step(Array(5).fill(16)),2);
  assert.equal(step(Array(10).fill(9)),1);
});
