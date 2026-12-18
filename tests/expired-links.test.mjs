import {test} from "node:test";
import assert from "node:assert/strict";
import {linkedRun,retimeLink,roots,archive} from "../pages/icon.js";

const hours = Array.from({length:36},(_,i)=>i+1);
test("Ottawa bookmark keeps 16:20 local and the exact camera across runs",()=>{
  const q=new URLSearchParams("cycle=2026121318&step=27&minute=20&height=48&bearing=12.6526&fov=95.00");
  retimeLink(q,"2026121812",hours,60,60,"America/Toronto",Date.UTC(2026,11,18,19));
  assert.equal(String(q),"cycle=2026121812&step=9&minute=20&height=48&bearing=12.6526&fov=95.00");
  retimeLink(q,"2026070112",hours,60,60,"America/Toronto",Date.UTC(2026,6,1,22));
  assert.equal(q.get("step"),"32"); // 16:20 EDT tomorrow
  assert.equal(q.get("minute"),"20");
});
test("historic hourly WRF links convert to 20 minute steps only once",()=>{
  const q=new URLSearchParams("cycle=2026121318&step=27&minute=25");
  retimeLink(q,"2026121812",Array.from({length:108},(_,i)=>i+1),20,60,"Pacific/Auckland",Date.UTC(2026,11,18,19));
  assert.equal(String(q),"cycle=2026121812&step=28&minute=5");
});
test("only retired links switch to a newer live run",async t=>{
  roots.hrrr="h/";
  const current="2026121812", previous="2026121806";
  const manifest = run=>({run,model:"hrrr",levels:50,spacingKm:3,steps:hours,tiles:["a"]});
  let status=404;
  t.mock.method(globalThis,"fetch",async path=>{
    if(path==="h/latest.json")return Response.json({run:current,previous});
    for(const run of [current,previous])
      if(path==="h/"+run+"/manifest.json")return Response.json(manifest(run));
    return new Response(null,{status});
  });
  assert.equal((await linkedRun("hrrr",previous)).run,previous);
  assert.equal((await linkedRun("hrrr","2026121318")).run,current);
  await assert.rejects(linkedRun("ch",archive),{status:404});
  status=503;
  await assert.rejects(linkedRun("hrrr","2026121318"),{status:503});
});
