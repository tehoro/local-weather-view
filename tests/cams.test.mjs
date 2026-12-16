import test from "node:test";
import assert from "node:assert/strict";
import {camsPoint,camsValues,aerosolProfile,sunlight,camsSampler} from "../web/view.mjs";
import {gzipSync} from "node:zlib";

const encode=x=>Math.round(Math.log1p(x)*8192);
test("CAMS grid wraps longitudes and includes the south edge",()=>{
  assert.deepEqual(camsPoint(45,-1),camsPoint(45,359));
  assert.equal(camsPoint(-90,180).tile,"18_17");
  assert.equal(camsPoint(90,0).tile,"0_0");
});
test("Interpolate physical aerosol values over space and time",()=>{
  const a=new Uint16Array(21*26*26*4);
  for(let t=0;t<=20;t++)for(let y=0;y<26;y++)for(let x=0;x<26;x++)
    a.fill(encode((t+x+y)/100),((t*26+y)*26+x)*4,((t*26+y)*26+x+1)*4);
  const p={x:24.5,y:24.5};
  assert.ok(Math.abs(camsValues(a,p,1.5)[0]-.495)<.0001);
  assert.ok(Math.abs(camsValues(a,p,60)[0]-.69)<.0001);
  assert.equal(camsValues(a,p,63),null);
});
test("Haze preferentially attenuates blue light and thins with altitude",()=>{
  const haze=aerosolProfile([.16,.25,.42,.18],0);
  const low=sunlight(0,.06,haze),high=sunlight(5,.06,haze),clear=sunlight(0,.06);
  assert.ok(low[0]<clear[0] && low[0]/low[2]>clear[0]/clear[2]);
  assert.ok(high[2]>low[2]);
});
test("CAMS sampler uses valid data for archived dates and declines uncovered dates",async t=>{
  const origin=Date.UTC(2026,11,13);
  const buffer=new Uint16Array(21*26*26*4).fill(encode(.15));
  const urls=[];
  t.mock.method(globalThis,"fetch",async url=>{
    urls.push(url);
    return url.endsWith(".json")?Response.json({version:1,runs:["2026121500","2026121300"]}):new Response(gzipSync(buffer));
  });
  let ready;
  const sample=camsSampler(()=>ready());
  for(let i=0;i<2;i++)await new Promise(resolve=>{ready=resolve;sample(46,6,origin,origin)});
  assert.ok(Math.abs(sample(46,6,origin,origin).values[1]-.15)<.001);
  assert.ok(urls[1].includes("/2026121300/"));
  assert.equal(sample(46,6,origin+61*3600000,origin).values,undefined);
});
test("zero initial CAMS extinction uses hour three without shifting optical depths",()=>{
  const a=new Uint16Array(21*26*26*4);
  a.fill(encode(.2),26*26*4);
  const v=camsValues(a,{x:1,y:1},1.5);
  assert.ok(Math.abs(v[3]-.2)<.001);
  assert.ok(Math.abs(v[1]-.1)<.001);
});

test("CAMS profiles preserve elevated layers at fixed sea-level heights in saved studies",async()=>{
  const run="2026121412", origin=Date.UTC(2026,11,14,12);
  const fields=new Uint16Array(21*26*26*4).fill(encode(.1));
  const profiles=new Uint8Array(21*26*26*33);
  const code=x=>Math.round(Math.log1p(1000*x)*20);
  for(let i=0;i<profiles.length;i+=33){
    profiles[i]=code(.2);
    profiles[i+8]=code(i<26*26*33 ? .05 : .15);
  }
  const replay={meta:{cams:[run],camsProfiles:[run]},files:new Map([
    [run+"/tiles/0_4.bin",gzipSync(fields)],
    [run+"/2/0_4.bin",gzipSync(profiles)],
  ])};
  const {profileExtinction}=await import("../web/view.mjs");
  let refresh;
  const sample=camsSampler(()=>refresh(),replay);
  const get=()=>sample(46,7,origin+5400000,origin);
  for(let i=0;i<3 && !get().levels;i++)await new Promise(resolve=>{refresh=resolve});
  const {levels,values}=get();
  assert.equal(levels.length,33);
  assert.ok(Math.abs(profileExtinction(levels,4)-.1)<.003);
  assert.ok(Math.abs(profileExtinction(levels,3.75)-.05)<.002);
  assert.equal(profileExtinction(levels,3),0);
  const a=aerosolProfile(values,0,levels), b=aerosolProfile(values,3,levels);
  assert.deepEqual(sunlight(3,.2,a),sunlight(3,.2,b));
  assert.ok(sunlight(5,.2,b)[1]>sunlight(3,.2,b)[1]);
});

test("Birg uses an older valid CAMS profile until the new one arrives", async t=>{
  const recent="2026121600", previous="2026121512", origin=Date.UTC(2026,11,16,12);
  const fields=gzipSync(new Uint16Array(21*26*26*4).fill(encode(.065)));
  const profile=gzipSync(new Uint8Array(21*26*26*33).fill(50));
  t.mock.method(globalThis,"fetch",async url=>url.endsWith(".json")
    ? Response.json({version:1,runs:[recent,previous],profiles:[previous]})
    : new Response(url.includes("/2/") ? profile : fields));
  let refresh;
  const sample=camsSampler(()=>refresh());
  async function get(hours){
    for(let n=0;n<5;n++){
      const ready=new Promise(resolve=>{refresh=resolve});
      const a=sample(46.56235,7.85823,origin+hours*3600000,origin);
      if(a.values)return a;
      await ready;
    }
    assert.fail("No CAMS values");
  }
  const birg=await get(4);
  assert.ok(birg.levels);
  assert.match(birg.status,/12-15 12 UTC/);
  // T+37 is outside the previous run's 60 hours.
  const late=await get(37);
  assert.match(late.status,/estimated profile.*12-16 00 UTC/);
});
