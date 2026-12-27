import test from "node:test";
import assert from "node:assert/strict";
import api from "../time-machine/api.mjs";
import {ReplayDays, normal, limits} from "../time-machine/coordinator/control.mjs";
import {validate} from "../pages/library.mjs";
import {civilDay} from "../web/civil.mjs";
import {windSea} from "../web/wind-water.mjs";
const q={surface:1,lat:-41.296,lon:174.836,axis:199,minutes:60,start:Date.parse("1968-04-09T12:00Z"),first:10,count:24};
const origin="https://viewer.test",prefix="/time-machine/api3/";
function fixture(){
 const entries=new Map(),calls=[];
 const ctx={storage:{kv:{get:k=>structuredClone(entries.get(k)),put:(k,v)=>entries.set(k,structuredClone(v))},sync:async()=>{}},waitUntil:p=>calls.push(p)};
 const d=new ReplayDays(ctx,{KEY:'local fixture',INVOKE:'{}'});
 d.cache.lookup=async()=>null;
 // Never allow a network call. Only record the owner of the admitted job.
 d.load=async job=>{assert.equal(job.state,'loading')};
 return {entries,calls,d};
}
test("a shared cache lookup can be claimed by a verified reader without sharing refusals",async()=>{
 const {entries,calls,d}=fixture();
 const [,key]=await normal(q);
 const a='a'.repeat(32),b='b'.repeat(32),net='c'.repeat(32);
 const submit=(reader,verified)=>d.fetch(new Request('https://internal/control/day',{method:'POST',body:JSON.stringify(q),headers:{'x-reader':reader,'x-network':net,'x-day-verified':verified?'1':'0'}})).then(r=>r.json());
 const started=Promise.withResolvers(),lookup=Promise.withResolvers();
 d.cache.lookup=()=>{started.resolve();return lookup.promise};
 const waiting=submit(a,false);await started.promise;
 const verified=submit(b,true);lookup.resolve(null);
 await waiting;assert.equal((await verified).state,'loading');
 assert.equal(d.jobs.get(key).reader,b);
 assert.equal(calls.length,1);
 d.jobs.clear();d.cache.lookup=async()=>null;
 entries.set('visitors',{day:new Date().toISOString().slice(0,10),readers:{[a]:limits.browser},nets:{[net]:limits.browser}});
 assert.equal((await submit(a,true)).state,'personal');
 assert.equal((await submit(b,false)).state,'verify');
 assert.equal((await submit(b,true)).state,'loading');
 assert.equal(entries.get('visitors').nets[net],limits.browser+1);
});
test("Pages API issues separate browser cookies, only passes allowed routes and never serves operational data",async()=>{
 const seen=[];
 const e={READER_SECRET:'test-only',STARTS:{limit:async()=>({success:true})},METER:{idFromName:x=>x,get:()=>({fetch:async(path,opt)=>{seen.push(opt.headers);return Response.json({state:'verify'})}})}};
 const send=(path,init)=>api.fetch(new Request(origin+path,init),e);
 for(const p of ['/','/unlock','/view.html','/app.js',prefix+'usage',prefix+'preflight',prefix+'day','/replay/'+'0'.repeat(64)+'/index'])assert.equal((await send(p)).status,403);
 const body=JSON.stringify(q),post=(cookie='',from=origin)=>send(prefix+'day',{method:'POST',body,headers:{'content-length':String(body.length),'content-type':'application/json','x-replay':'3',origin:from,'cf-connecting-ip':'192.0.2.2','x-day-verified':'1',cookie}});
 assert.equal((await post('','https://other.invalid')).status,403);
 const first=(await post()).headers.get('set-cookie');
 assert.match(first,/^__Host-reader=.*Secure; HttpOnly; SameSite=Lax/);
 await post();await post(first.split(';')[0]);
 assert.equal(seen[0].get('x-reader'),seen[2].get('x-reader'));
 assert.notEqual(seen[0].get('x-reader'),seen[1].get('x-reader'));
 assert.equal(seen[0].get('x-network'),seen[1].get('x-network'));
 assert.ok(seen.every(h=>!h.has('x-day-verified')));
});
test("historical bookmarks survive library validation including pre-1970 dates",()=>{
 const params='global=1&day=1968-04-10&lat=-41.296&lon=174.836&axis=199&step=10&minute=54&era=';
 for(const era of ['archive','wahine','unknown']){
   const data={format:'LWV1',views:[{name:'Test',offset:654,params:params+era}]};
   if(era==='unknown')assert.throws(()=>validate(data));else assert.equal(validate(data),data);
 }
 assert.equal(civilDay('1968-04-10','Pacific/Auckland').start,q.start);
});
test("changing camera weather at a paused hour updates the shared water field",()=>{
 const era={surfaceRevision:1},sea=windSea({era}),rows=[[12,8,0]],bits=new Uint16Array(2048*2048).fill(15000);
 const sample=()=>sea.frame(rows,0,60,0,{x:0,y:0},{x:0,y:0},bits,1,0).slice(1156,1158);
 const a=sample();rows[0][1]=-8;era.surfaceRevision++;
 assert.notDeepEqual(sample(),a);
});
test('API host only allows the configured viewer and required preflights',async()=>{
 const e={VIEWER_ORIGIN:origin};
 const pre=(path,method='POST',site=origin)=>api.fetch(new Request('https://history-api.example'+path,{method:'OPTIONS',headers:{Origin:site,'Access-Control-Request-Method':method}}),e);
 const r=await pre(prefix+'day');
 assert.equal(r.status,204);
 assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
 assert.equal(r.headers.get('Access-Control-Allow-Credentials'),'true');
 assert.equal((await pre('/replay/'+'a'.repeat(64)+'/legacy','GET')).status,204);
 assert.equal((await pre(prefix+'day','POST','https://example.org')).status,403);
 assert.equal((await pre(prefix+'usage')).status,403);
});
for(const verified of [false,true])test('pause precedes verification and quota use, verified='+verified,async()=>{
 const {d,calls,entries}=fixture();
 d.env.PAUSE_NEW='1';
 const result=await d.fetch(new Request('https://internal/control/day',{method:'POST',body:JSON.stringify(q),headers:{...(verified?{'x-day-verified':'1'}:{}),'x-reader':'1'.repeat(32),'x-network':'2'.repeat(32)}}));
 assert.equal((await result.json()).state,'paused');
 assert.equal(calls.length,0);
 assert.equal(entries.has('visitors'),false);
});
test('cross-origin Pages day requests keep the browser identity and replay access limited to the viewer',async()=>{
 const host='https://history-api.neilgordon.me',site='https://localweatherview.neilgordon.me';
 const ids=[];
 const env={VIEWER_ORIGIN:site,READER_SECRET:'fixture',STARTS:{limit:async()=>({success:true})},METER:{idFromName:x=>x,get:()=>({fetch:async(path,opt)=>{ids.push(opt.headers.get('x-reader'));return Response.json({state:'verify'})}})}};
 const body=JSON.stringify(q);
 const post=(cookie='')=>api.fetch(new Request(host+prefix+'day',{method:'POST',headers:{origin:site,'content-length':String(body.length),'content-type':'application/json','x-replay':'3',cookie},body}),env);
 const first=await post();
 assert.equal(first.status,200);
 assert.equal(first.headers.get('Access-Control-Allow-Origin'),site);
 assert.equal(first.headers.get('Access-Control-Allow-Credentials'),'true');
 const cookie=first.headers.get('set-cookie').split(';')[0];
 assert.equal((await post(cookie)).headers.get('set-cookie'),null);
 assert.ok(ids[0]&&ids[0]===ids[1]);
 assert.equal((await api.fetch(new Request(host+prefix+'a'.repeat(64)+'/0',{headers:{origin:site}}),env)).status,200);
 assert.equal((await api.fetch(new Request(host+prefix+'a'.repeat(64)+'/0',{headers:{origin:'https://wrong.example'}}),env)).status,403);
});
