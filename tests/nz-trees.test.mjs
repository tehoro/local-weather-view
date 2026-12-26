import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const data = file => JSON.parse(readFileSync(new URL("../"+file,import.meta.url)));
const {fine,coarse,sheets,total}=data("pages/canopy-nz.json");
const index=data("worker/trees-index.json");
test("NZ tree atlas covers every fine tile and has unique fixed-width service keys",()=>{
  assert.equal(sheets,total);
  const available=new Set(coarse);
  for (const key of fine){
    const [x,y]=key.split("_").map(Number);
    assert.ok(available.has(Math.floor(x/3)+"_"+(1000+Math.floor(y/3))));
  }
  const keys=[...fine,...coarse].map(k=>k.slice(-8));
  assert.equal(new Set(keys).size,keys.length);
  assert.equal(Object.keys(index).length,keys.length);
  for (const k of keys){
    const [pack,start,len]=index[k];
    assert.match(pack,/^[a-f0-9]{18}\.bin$/);
    assert.ok(Number.isInteger(start)&&start>=0&&Number.isInteger(len)&&len>0&&len<170000);
  }
});

test("Reject sea-level canopy returns but keep elevated shore and inland depressions",async()=>{
  const {seaRoot}=await import("../pages/nz-trees.js");
  for(const z of [0,-.004,.15,.39])assert.ok(seaRoot(z));
  for(const z of [-2,.66,10])assert.ok(!seaRoot(z));
});
