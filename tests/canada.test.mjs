import test from "node:test";
import assert from "node:assert/strict";
import {vanTile} from "../worker/vanmap.mjs";
import {credits,tileURL} from "../web/aerial.js";
import canada from "../web/canada.js";
test("Vancouver proxy only serves VanMap tiles in the April survey",()=>{
  const url=tileURL("VAN",16,10354,22428);
  assert.ok(vanTile(url).endsWith("/Basemap/april_2018/MapServer/tile/16/22428/10354"));
  assert.equal(vanTile(url+"?url=elsewhere"),null);
  assert.equal(vanTile(tileURL("VAN",16,20,20)),null);
});
test("Canadian aerial tiles use named surveys and carry attribution",()=>{
  for(const [key,[layer,,,rings]] of Object.entries(canada)){
    assert.ok(rings.length && credits[key][0].length);
    if(key==="VAN")continue;
    const url=new URL(tileURL(key,16,19000,22000));
    assert.ok(url.href.includes(layer));
    const [w,s,e,n]=(url.searchParams.get("bbox")||url.searchParams.get("BBOX")).split(",").map(Number);
    assert.ok(w<e && s<n && Math.abs(e-w-(n-s))<.001);
  }
});
