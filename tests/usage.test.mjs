import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/counts.mjs";
import { countVisit, countPhoton } from "../pages/usage.js";
const origin = "https://localweatherview.neilgordon.me";
function send(value, DATA, from=origin) {
  const body = JSON.stringify(value);
  return worker.fetch(new Request("https://example.org/count", {
    method:"POST", body, headers:{Origin:from,"Content-Length":String(body.length),
    "CF-Connecting-IP":"192.0.2.1","User-Agent":"test-agent"}
  }), {DATA});
}

test("only counters survive a concurrent update, with no public reads",async()=>{
  let attempts = 0;
  const store = {
    get: async () => attempts ? {etag:"a",json:async()=>({visits:1,views:{}})} : null,
    put: async (key, body, {onlyIf}) => {
      assert.match(key,/^\d{4}-\d\d-\d\d\.json$/);
      if (!attempts++) {
        assert.deepEqual(onlyIf,{etagDoesNotMatch:"*"});
        return null;
      }
      assert.deepEqual(onlyIf,{etagMatches:"a"});
      assert.deepEqual(JSON.parse(body),{visits:2,views:{wrf5:{"-763,3525":1}}});
      return {};
    }
  };
  assert.equal((await send([1,"wrf5",-763,3525],store)).status,204);
  assert.equal(attempts,2);
  for (const value of [[0],[1,"global",34.56,12],[0,"unknown",1,2],[1,"wrf1",0,0,"name"],[1,"global",0,3601]])
    assert.equal((await send(value)).status,400);
  assert.equal((await send([1],null,"https://example.org")).status,403);
  assert.equal((await worker.fetch(new Request("https://example.org/count"))).status,403);
});

test("one tab visit and coarse selected destinations, with opt-out",t=>{
  const sent = [];
  const data = new Map();
  const mocks = {location:{origin,search:""},navigator:{},
    sessionStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},
    fetch:async (url,options)=>{
      assert.equal(options.referrerPolicy,"no-referrer");
      assert.equal(options.credentials,"omit");
      sent.push(JSON.parse(options.body));
    }};
  for (const [key,value] of Object.entries(mocks)) {
    const old = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>old ? Object.defineProperty(globalThis,key,old) : delete globalThis[key]);
  }
  countVisit(); countVisit(); countPhoton("private"); countPhoton("throttled");
  const scene = {km:5,lat:-38.13874,lon:176.24516,place:"Private"};
  countVisit(scene);
  countVisit({...scene,km:0,model:"icon-eu"});
  location.search="?study=private"; countVisit(scene);
  location.search=""; navigator.globalPrivacyControl=true; countVisit(scene); countPhoton();
  assert.deepEqual(sent,[[1],["photon"],["photon.throttled"],[0,"wrf5",-763,3525],[0,"icon-eu",-763,3525]]);
});

test("Photon counts contain no address or visit and accept existing UTC totals",async()=>{
  let totals = {visits:3,views:{global:{"1,2":1}}};
  const store = {
    get: async () => ({etag:"a",json:async()=>structuredClone(totals)}),
    put: async (_,body) => (totals = JSON.parse(body)),
  };
  for (const value of [["photon.street"],["photon","street"],["photon","wrf1",0,0]])
    assert.equal((await send(value,store)).status,400);
  for (let i=0;i<2;i++) assert.equal((await send(["photon"],store)).status,204);
  for (const outcome of ["ok","cancelled","throttled","failed","failed"])
    assert.equal((await send(["photon."+outcome],store)).status,204);
  assert.deepEqual(totals,{visits:3,views:{global:{"1,2":1}},photon:7,
    photonOutcomes:{ok:1,cancelled:1,throttled:1,failed:2}});
});

test("history uses the selected local month, including repeated and saved opens, never the global model", async t => {
  const sent = [];
  const mocks = {location:{origin, search:""}, navigator:{},
    sessionStorage:{getItem:()=>new Date().toISOString().slice(0,10)},
    fetch:async(url,opts)=>sent.push([url,opts.credentials,opts.referrerPolicy,JSON.parse(opts.body)])};
  for (const [key,value] of Object.entries(mocks)) {
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>old ? Object.defineProperty(globalThis,key,old) : delete globalThis[key]);
  }
  const scene={lat:42.3751,lon:-71.10561,model:"global",day:{day:"1951-08-05"},era:{archive:true,complete:Promise.resolve(true)}};
  countVisit(scene);
  countVisit({...scene,era:{archive:true,complete:Promise.resolve(false)}});
  await Promise.resolve();
  countVisit({...scene,day:{day:"1951-12-01"},era:{}});
  countVisit(scene);
  await Promise.resolve();
  navigator.doNotTrack="1";
  countVisit(scene);
  assert.deepEqual(sent,["1951-08","1951-12","1951-08"].map(month=>
    ["https://lwv-counts.neilgordon.workers.dev/history","omit","no-referrer",[month,848,-1422]]));
});

test("historical reports only accept a month and rounded grid and never write into forecast totals",async()=>{
  let totals;
  const DATA={get:async()=>totals && {etag:"b",json:async()=>structuredClone(totals)},
    put:async(key,body)=>{assert.match(key,/^time-machine\/\d{4}-\d\d-\d\d\.json$/);return totals=JSON.parse(body)}};
  const post=(data,headers={})=>{
    const body=JSON.stringify(data);
    return worker.fetch(new Request("https://example.org/history",{method:"POST",body,
      headers:{Origin:origin,"Content-Length":String(body.length),...headers}}),{DATA});
  };
  const event=["1951-08",848,-1422];
  for(const month of ["1951-08-05","1951-00","1951-13","1939-12",null,["1951-08"]])
    assert.equal((await post([month,848,-1422])).status,400);
  for(const invalid of [[...event,5],["1951-08",42.3751,-71.10561],["1951-08",1701,42]])
    assert.equal((await post(invalid)).status,400);
  assert.equal((await post(event,{Origin:"https://example.org"})).status,403);
  await post(event,{"Sec-GPC":"1"});await post(event,{DNT:"1"});
  assert.equal(totals,undefined);
  for(const month of ["1951-08","1951-12","1951-08"])
    assert.equal((await post([month,848,-1422])).status,204);
  assert.deepEqual(totals,{months:{"1951-08":{"848,-1422":2},"1951-12":{"848,-1422":1}}});
});
