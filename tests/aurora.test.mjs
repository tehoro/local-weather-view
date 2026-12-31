import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepare,size} from '../web/aurora.mjs';

async function load(file) {
  const bytes=await readFile(new URL('../time-machine/aurora/data/'+file+'.bin',import.meta.url));
  return Uint8Array.from(bytes).buffer;
}
for (const [date,latitude,expected] of [
  ['1940-01-02T00:00Z',65,'kp'],
  ['2024-02-11T08:45Z',64.91,'wind'],
  ['2024-05-11T08:58Z',-45.912,'storm'],
  ['1971-12-31T23:45Z',67,'wind']
]) test('Historical aurora '+date,async()=>{
  const time=Date.parse(date), data=await prepare(time,latitude,load);
  const {source,kp,edge}=data.conditions(time);
  const {row,weight}=data.oval(time);
  assert.equal(data.mag.byteLength+2*row.byteLength+64,size);
  assert.ok(row.some(v=>v&255));
  assert.ok(kp>=0&&kp<=9);
  if(expected==='wind') assert.ok(source && weight>0);
  if(expected==='storm') assert.ok(edge>0 && weight===0);
  if(expected==='kp') assert.equal(source,0);
  const next=data.conditions(time+86400000);
  assert.ok(next.mlt>=0 && next.mlt<24);
});
test('Missing wind archive falls back to Kp', async()=>{
  const time=Date.parse('2024-02-11T08:45Z');
  const data=await prepare(time,65,name=>{if(name.startsWith('wind'))throw Error('Unavailable');return load(name)});
  assert.equal(data.oval(time).weight,0);
});
