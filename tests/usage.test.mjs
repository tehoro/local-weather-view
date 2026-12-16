import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/counts.mjs";
import { countVisit } from "../pages/usage.js";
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
  countVisit(); countVisit();
  const scene = {km:5,lat:-38.13874,lon:176.24516,place:"Private"};
  countVisit(scene);
  countVisit({...scene,km:0,model:"icon-eu"});
  location.search="?study=private"; countVisit(scene);
  location.search=""; navigator.globalPrivacyControl=true; countVisit(scene);
  assert.deepEqual(sent,[[1],[0,"wrf5",-763,3525],[0,"icon-eu",-763,3525]]);
});
