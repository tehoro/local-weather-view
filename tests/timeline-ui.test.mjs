import assert from 'node:assert/strict';
import {timelineLabels,todayRange} from '../web/timeline.mjs';
import test from 'node:test';
function ticks(zone,initial,count,study=false){
 const elt=()=>({style:{},children:[],classList:{toggle(){},contains(){return false}},append(x){this.children.push(x)},prepend(){},setAttribute(){},addEventListener(){},getBoundingClientRect(){return {top:0,left:0,height:44}}});
 const seek=elt(),doc={createElement:elt,addEventListener(){}};
 const observer=class {constructor(cb){this.cb=cb}observe(){this.cb()}};
 timelineLabels({scene:{zone,study},endMinute:count,origin:initial,$:()=>seek,bar:{...elt(),clientWidth:800}},{document:doc,ResizeObserver:observer,setInterval(){}});
 return seek.children[0].children;
}
test("timeline marks local midnight on both Auckland clock changes and fractional offsets",()=>{
 for(const [zone,utc,hours] of [
  ['Pacific/Auckland','2026-04-04T10:00Z',25],
  ['Pacific/Auckland','2026-09-26T11:00Z',23],
  ['Asia/Kathmandu','2026-12-10T17:15Z',24]
 ]){
  const start=Date.parse(utc);
  assert.deepEqual(todayRange(zone,start,1800,1,start+7200000),[60,60+hours*60]);
  const data=ticks(zone,Date.parse(utc),1800);
  assert.deepEqual(data.slice(0,-1).map(x=>Math.round(parseFloat(x.style.left)*18)),[60,60+hours*60]);
 }
});
test("Now stays off short saved studies and expired timelines",()=>{
 const live=Date.now()-60000;
 assert.equal(ticks('Pacific/Auckland',live,20,true).at(-1).hidden,true);
 assert.equal(ticks('UTC',live,20).at(-1).hidden,false);
 assert.equal(ticks('UTC',live-3600000,20).at(-1).hidden,true);
});

test("Today stays inside forecast coverage and aligns to available steps",()=>{
  const start=Date.parse("2026-12-10T17:20Z");
  assert.deepEqual(todayRange("Asia/Kathmandu",start,2000,20,start+3600000),[60,1480]);
  assert.deepEqual(todayRange("UTC",start,100,1,start),[0,100]);
  assert.equal(todayRange("UTC",start,100,1,start+86400000),null);
});
