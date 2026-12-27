import {normal,batches,reserve,ReplayDays,limits} from './control.mjs';
import assert from 'node:assert/strict';
const q={lat:-41.302,lon:174.899,axis:180,minutes:60,start:Date.parse('1968-04-09T12:00Z'),first:12,count:24};
const [p,k]=await normal(q);assert.equal(k.slice(0,10),'67cd9a702c');
assert.equal((await normal({...q,first:0}))[1],k);
for(const x of [{minutes:31},{count:26},{first:-1},{axis:361},{lat:86},{lon:NaN},{start:Date.now()}])await assert.rejects(normal({...q,...x}));
for(const n of [24,25,26,48,50]){
  const a=batches(n,12);assert.deepEqual(a[0],[12]);assert(a.every(h=>h.length<=6));
  assert.deepEqual(a.flat().sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i));
}
const entries=new Map();const jobs=[];let invocations=0;
const ctx={storage:{getAlarm:async()=>null,setAlarm:async()=>{},kv:{get:k=>structuredClone(entries.get(k)),put:(k,v)=>entries.set(k,structuredClone(v))},sync:async()=>{}},waitUntil:p=>jobs.push(p)};
let cache=null;
const env={KEY:'fake',INVOKE:JSON.stringify({name:'example',id:'sample',secret:'test'}),REPLAYS:{get:async()=>cache,head:async()=>null,put:async(key,json)=>{cache={uploaded:new Date(),json:async()=>JSON.parse(json)}}}};
const days=new ReplayDays(ctx,env);
const meter=days.meter('test');for(let i=0;i<limits.perDay;i++)assert.equal(reserve(meter,'today',5),'ok');
assert.equal(reserve(meter,'today',5),'limit');meter.GBs=limits.monthGBs-500;assert.equal(reserve(meter,'tomorrow',5),'monthly');
globalThis.fetch=async (url,request)=>{
  invocations++;
  const {part,hours}=JSON.parse(request.body);
  assert(request.headers.authorization.includes('AWS4-HMAC-SHA256'));
  return Response.json({part,hours,state:'ready'},{headers:{'x-amz-log-result':btoa('Billed Duration: 20235 ms')}});
};
const submit=async (d,q,ok=true)=>d.fetch(new Request('https://internal/control/day',{method:'POST',headers:ok?{'x-day-verified':'1'}:{},body:JSON.stringify(q)})).then(r=>r.json());
await submit(days,q,false);await Promise.all(jobs);
assert.equal(invocations,0);assert.equal(days.jobs.get(k).state,'verify');
const [a,b]=await Promise.all([submit(days,q),submit(days,q)]);assert.equal(a.key,b.key);
await Promise.all(jobs);
assert.equal(invocations,5);assert.equal(days.meter(days.month()).GBs,205);
const cached=new ReplayDays(ctx,env);await submit(cached,q,false);await Promise.all(jobs);
assert.equal(invocations,5);
const state=await (await cached.fetch(new Request('https://internal/control/'+k+'/0'))).json();assert.equal(state.state,'cached');assert.equal(state.parts.length,5);
console.log('Passed validation, legacy key, day lengths, duplicate, daily/monthly caps, metering, restart and zero-invocation cache replay.');

assert.notEqual((await normal({...q,surface:1}))[1],k);
assert.equal((await normal({...q,surface:1,first:4}))[1],(await normal({...q,surface:1}))[1]);
