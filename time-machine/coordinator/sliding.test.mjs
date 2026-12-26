import assert from 'node:assert/strict';
import {SlidingDays} from './cache.mjs';
const day=86400000,base='day/test',start=Date.now(),kv=new Map(),objects=new Map();
let now=start,alarm=null,writes=0;
Date.now=()=>now;
const ctx={storage:{kv:{get:k=>structuredClone(kv.get(k)),put:(k,v)=>kv.set(k,structuredClone(v))},getAlarm:async()=>alarm,setAlarm:async t=>alarm=t}};
const bucket={
 async get(k){const v=objects.get(k);return v&&now-v.uploaded<7*day?v:null},
 async head(k){return this.get(k)},
 async put(k,body,opts){writes++;objects.set(k,{uploaded:new Date(now),body,json:()=>JSON.parse(body),customMetadata:opts?.customMetadata})}
};
const cache=new SlidingDays(ctx,bucket),open=()=>cache.lookup('test',2);
const seed=async()=>{
 objects.clear();kv.clear();alarm=null;now=start;
 await bucket.put(base+'/index',JSON.stringify({run:'abc',parts:[['0',[0]],['1',[1]]],created:start/1000}));
 for(const i of [0,1])await bucket.put(base+'/abc/'+i,'data'+i);
 writes=0;
};
await seed();
now+=4*day;assert(await open());assert.equal(writes,0);assert.equal(alarm,start+6*day);
now=alarm;alarm=null;await cache.alarm();assert.equal(writes,3);
now=start+9*day;assert(await new SlidingDays(ctx,bucket).lookup('test',2));
assert.equal((await bucket.get(base+'/abc/1')).body,'data1');
now=alarm;alarm=null;await cache.alarm();
now=start+16*day;assert(!await open());assert(await bucket.get(base+'/index'));
await seed();now+=7*day-10000;assert(await open());assert.equal(writes,3);
now+=day;assert(await open());assert.equal(writes,3);
await seed();now+=6.5*day;objects.delete(base+'/abc/0');assert(!await open());
await seed();objects.clear();await bucket.put(base,'legacy');now+=2*day;assert(await open());
now=alarm;alarm=null;await cache.alarm();now=start+8*day;assert(await open());
await seed();now+=7*day;assert(!await open());assert.equal(writes,0);
console.log('Rolling window, renewed parts, restart, near-expiry, missing part, legacy and unused expiry passed');
