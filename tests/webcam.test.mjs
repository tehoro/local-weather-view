import test from "node:test";
import assert from "node:assert/strict";
import {archiveFrame,matchFrame,gorn,project} from "../pages/webcam.js";

function item(date,hm="09-20") {
  const base="https://storage2.roundshot.com/654a1a9541a1f0.15183569/";
  const url_full=base+date+"/"+hm+"-00/"+date+"-"+hm+"-00_archiveprev.jpg";
  return {status:"finished",structure:{archiveprev:{url_full}}};
}
test("Swiss camera filenames follow local winter and summer time",()=>{
  for (const [date,h] of [["2026-12-15","08"],["2026-06-15","07"]]) {
    const f=archiveFrame(item(date),date);
    assert.equal(f.t,Date.parse(date+"T"+h+":20Z"));
    assert.ok(f.url.endsWith("_half.jpg"));
  }
  for (const date of ["2026-10-25","2026-03-29"])
    assert.equal(archiveFrame(item(date,"02-20"),date),null);
});
test("reject unexpected image origins and unfinished frames",()=>{
  const date="2026-12-15", i=item(date);
  assert.equal(archiveFrame({...i,status:"waiting"},date),null);
  const path=i.structure.archiveprev;
  path.url_full=path.url_full.replace("roundshot.com","example.org");
  assert.equal(archiveFrame(i,date),null);
});
test("prefer the earlier frame on ties and hide stale observations",()=>{
  const m=60000, a={t:20*m}, b={t:30*m};
  assert.equal(matchFrame([a,b],25*m),a);
  assert.equal(matchFrame([a,b],26*m),b);
  assert.equal(matchFrame([a,b],46*m),null);
  assert.equal(matchFrame([],26*m),null);
});
test("Matterhorn centre ray maps to calibrated panorama column and horizon",()=>{
  let pixel;
  const ctx={createImageData:()=>({data:[]}),putImageData:out=>pixel=out.data};
  const canvas={clientWidth:1,getContext:()=>ctx};
  const width=4877;
  const data=new Proxy({}, {get:(_,i)=>+i%4===0 ? Math.floor(+i/4)%width : Math.floor(+i/4/width)});
  project({width,height:1024,data},canvas,{az:gorn.bearing,pitch:0,fov:66},1);
  assert.ok(Math.abs(pixel[0]-2269.3)<.01);
  assert.ok(Math.abs(pixel[1]-426.1)<.01);
});
