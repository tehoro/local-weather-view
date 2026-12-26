import assert from 'node:assert/strict';
import {validChallenge} from '../api.mjs';
const origin='example.invalid',ok={success:true,hostname:origin,action:'new_day'};
let hits=0;
for(const [doc,expected] of [[ok,true],[{...ok,success:false},false],[{...ok,action:'other'},false],[{...ok,hostname:'different.invalid'},false]]){
 globalThis.fetch=async(u,r)=>{hits++;assert.equal(r.redirect,'manual');assert.equal(u,'https://challenges.cloudflare.com/turnstile/v0/siteverify');return Response.json(doc)};
 assert.equal(await validChallenge('proof','test',origin),expected)
}
for(const v of ['',null,'x'.repeat(2049)])assert(!await validChallenge(v,'test',origin));
assert.equal(hits,4);
globalThis.fetch=async()=>{throw Error('offline')};
assert(!await validChallenge('proof','test',origin));
console.log('Turnstile server validation passed');
