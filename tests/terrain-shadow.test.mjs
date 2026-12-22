import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {half} from '../web/view.mjs';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const app=src("web/app.js");
test("terrain ceiling covers curved ground, relative peaks, the canopy and streamed high ground",()=>{
 const bound=new Function('scene', app.slice(app.indexOf('let terrainCeiling ='),app.indexOf('async function land('))+'return (bits,offset)=>{includeTerrain(bits,offset);return terrainCeiling}');
 const cap=bound({base:1500,patch:{}});
 assert.ok(cap([half(1.2),half(2.25),0x8001],1.5)>3.75+.111);
 const high=cap([half(4.25)]);
 assert.ok(high>4.25+.111);
 assert.equal(cap([half(0.05)]),high);
 assert.equal(cap([half(8.95)]),9);
 assert.equal(bound({})([half(0)]),9);
});
for(const f of ['paris','woods-city']){
 test(f+': atlas reuse changes with light, tile updates and replacement geometry',()=>{
  const s=src('pages/'+f+'.js');
  const tiles=new Map([['tile',{buffer:{},count:6,ranges:[{key:'next'}]}]]);
  const reuse=new Function('tiles',s.slice(s.indexOf('let previousSun'),s.indexOf('function render(cmd'))+'return unchangedAtlas;')(tiles);
  assert.equal(reuse('sun1'),false);assert.equal(reuse('sun1'),true);
  assert.equal(reuse('sun2'),false);
  tiles.get('tile').revision=1;assert.equal(reuse('sun2'),false);
  tiles.get('tile').buffer={};assert.equal(reuse('sun2'),false);
  tiles.get('tile').count=3;assert.equal(reuse('sun2'),false);
  tiles.set('next',{buffer:{},count:3});assert.equal(reuse('sun2'),false);
  assert.equal(reuse('sun2'),true);assert.equal(reuse(null),false);assert.equal(reuse('sun2'),false);
 });
}
