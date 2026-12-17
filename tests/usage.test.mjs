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
