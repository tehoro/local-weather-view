import test from "node:test";
import assert from "node:assert/strict";
import {atMinute,continuationURL} from "../pages/flight-models.mjs";
import {solarEvents,labelPositions} from "../web/timeline.mjs";
import {solar} from "../pages/weather.js";

const start=Date.parse("2026-12-22T06:00Z");
const time=start+887*60000;
const state={lat:-40.918,lon:174.43,az:-90,pitch:-14,fov:85,height:100,
  hold:"agl",speed:475,time,settings:new URLSearchParams("photo=1&flyX=21&pair=1&nz=1")};
const base="https://example.test/private/view.html?study=old&flyX=32";
const run={run:"2026122206",minutes:20,steps:[43,44,45]};

test("only offer forecasts bracketing the original UTC minute",()=>{
  assert.deepEqual(atMinute(run,time),{cycle:run.run,step:44,minute:7,spacing:20});
  assert.equal(atMinute({...run,steps:[44,46]},time),null);
  assert.equal(atMinute(run,start+901*60000),null);
  assert.equal(atMinute(run,start+900*60000).step,45);
  assert.equal(atMinute(run,start+859*60000),null);
  assert.equal(atMinute({...run,minutes:60,steps:[14,15]},time).minute,47);
});
test("switching clears previous grid coordinates while retaining the view and private path",()=>{
  for(const [key,parameter,value] of [["cook","nz","1"],["nz","nz","5"],["iconz","icon","nz"],
    ["iconau","icon","au"],["eu","icon","eu"],["ch","icon",null],["amps","model","amps"],["hrrr","model","hrrr"]]){
    const url=new URL(continuationURL(base,key,atMinute(run,time),state));
    assert.equal(url.pathname,"/private/view.html");
    const q=url.searchParams;
    for(const name of ["study","flyX","flyY","pair","global"])assert.equal(q.has(name),false);
    assert.equal(q.get(parameter),value);
    assert.equal(q.get("bearing"),"270");
    assert.equal(q.get("hold"),"agl");
    assert.equal(q.get("travel"),"475");
    assert.equal(q.get("minute"),"7");
    assert.equal(q.get("photo"),"1");
  }
});
test("clear sky retains the absolute minute without a forecast reference",()=>{
  const q=new URL(continuationURL(base,"global",null,state)).searchParams;
  assert.equal(q.get("global"),"1");
  assert.equal(q.has("cycle")||q.has("nz"),false);
  assert.equal(+q.get("start")+q.get("step")*3600000+q.get("minute")*60000,time);
});
test("timeline crossings use the apparent upper solar limb and include endpoints",()=>{
  const normal=solarEvents(start,651,-40.917,175.008,solar);
  assert.deepEqual(normal,[{minute:113,rise:false},{minute:645,rise:true}]);
  assert.deepEqual(solarEvents(start+645*60000,10,-40.917,175.008,solar),[{minute:0,rise:true}]);
  for(const lat of [-80,80])assert.deepEqual(solarEvents(start,2160,lat,45,solar),[]);
});
test("touch labels fit when the Sun barely sets",()=>{
  const x=labelPositions([0,145,150,299,300],300,60);
  assert.ok(x[0]>=30&&x.at(-1)<=270);
  for(let i=1;i<x.length;i++)assert.ok(x[i]-x[i-1]>=60);
});
