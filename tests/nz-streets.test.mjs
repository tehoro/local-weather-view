import test from "node:test";
import assert from "node:assert/strict";
import { fineSide, detailAim, needsAerial } from "../web/aerial.js";
import { decode, keys } from "../web/street-engine.mjs";
import { tilePath } from "../worker/linz.mjs";
import streets from "../worker/streets-index.json" with { type: "json" };

test("NZ foreground follows the view with a 105 m limit and changes footprint at 170 m", () => {
  assert.deepEqual(detailAim({east:1,north:2}), {east:1,north:2});
  assert.deepEqual(detailAim({east:0,north:0,focus:{east:-.25,north:0}}), {east:-.2,north:0});
  assert.deepEqual(detailAim({east:0,north:0,focus:{east:0,north:1}}), {east:0,north:.895});
  assert.equal(fineSide({height:169}),5);
  assert.equal(fineSide({height:170}),6);
  const maps = Object.assign(Array(5).fill([.5,.5,1,1]).flat(), {fineSide:5});
  const target = {east:0,north:0,height:150};
  assert.equal(needsAerial({imagery:"Basemaps"},maps,target),false);
  assert.equal(needsAerial({imagery:"Basemaps"},maps,{...target,height:170}),true);
});

test("Street tiles preserve negative deltas and cross boundaries without adding empty neighbours", () => {
  assert.deepEqual(keys(8191,8191,1),["0_0"]);
  assert.deepEqual(keys(8191,8191,2),["0_0","0_1","1_0","1_1"]);
  const [p] = decode(Uint8Array.of(3,15,0,2,1,2,6,3),"1_2");
  assert.equal(p.kind,"path");
  assert.equal(p.width,1.5);
  assert.deepEqual([...p.xy],[8191,16385,8194,16383]);
  assert.throws(()=>decode(Uint8Array.of(1,60,0,2,1),"1_2"));
});

test("Street coverage includes both main islands and the Chathams", () => {
  for (const [lat,lon] of [[-41.227979,174.888013],[-40.7504,175.1387],[-45.878,170.5],[-43.5989,172.31385],[-43.95,-176.55]]) {
    const x=(.5+lon/360)*2**26, y=(.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI))*2**26;
    assert.ok(streets.tiles[keys(x,y,1)[0]]);
    const url="https://example.org/aerial/18/"+Math.floor(x/256)+"/"+Math.floor(y/256)+".webp";
    assert.ok(tilePath(url));
    if(lon<0)assert.equal(tilePath(url,false),null);
  }
});
