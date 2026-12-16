import test from "node:test";
import assert from "node:assert/strict";
import {cameras,openingFov,gorn,cameraURL,closestImage} from "../pages/webcam.js";
import {forecastFor,frameAge,archiveFrame,matchFrame,project} from "../pages/webcam-comparison.js";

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

test("Swiss cameras accept only their own Roundshot archive",()=>{
  const date="2026-12-15";
  assert.equal(new Set(cameras.map(c=>c.id)).size,cameras.length);
  for (const camera of cameras) {
    const frame=item(date);
    const path=frame.structure.archiveprev;
    path.url_full=path.url_full.replace(gorn.folder,camera.folder);
    for (const other of cameras)
      assert.equal(!!archiveFrame(frame,date,other),other===camera);
  }
});
test("opening views stay inside each panorama on tablets and widescreens",()=>{
  for (const camera of cameras) for (const aspect of [.75,4/3,1.6,2]) {
    const fov=openingFov(camera,aspect);
    assert.ok(fov>=16 && fov<=camera.fov);
    const half=Math.atan(Math.tan(fov*Math.PI/360)/aspect);
    for (const edge of [-half,half]) {
      const row=camera.horizon-camera.width/(2*Math.PI)*Math.tan(camera.pitch*Math.PI/180+edge);
      assert.ok(row>Math.abs(camera.roll) && row<1024-Math.abs(camera.roll));
    }
  }
});

test("Live selects a run covering the complete interpolation interval",()=>{
  const runs=[{run:"2026121512",steps:[1,2,3]},{run:"2026121500",steps:[12,13,14]}];
  const at=time=>forecastFor(runs,Date.parse("2026-12-15T"+time+"Z"));
  assert.deepEqual(at("12:50"),{cycle:"2026121500",step:12,minute:50});
  assert.deepEqual(at("13:10"),{cycle:"2026121512",step:1,minute:10});
  assert.deepEqual(at("15:00"),{cycle:"2026121512",step:3,minute:0});
  assert.equal(at("15:01"),null);
});
test("Live reports elapsed time even across midnight and daylight saving",()=>{
  assert.equal(frameAge(0,55000),"Just now");
  assert.equal(frameAge(0,60000),"1 min ago");
  assert.equal(frameAge(Date.parse("2026-10-25T00:45Z"),Date.parse("2026-10-25T02:05Z")),"1 h 20 min ago");
});

test("official webcam links centre the calibrated panorama in a new window", () => {
  for (const camera of cameras) {
    for (const aspect of [393/690, 1000/700, 16/9]) {
      const url = new URL(cameraURL(camera, aspect));
      assert.equal(url.origin + url.pathname, camera.site);
      const query = new URLSearchParams(url.hash.slice(3));
      assert.equal(query.get("zoom"), "0");
      const centre = aspect * 512 / camera.width - Number(query.get("x")) / 1000;
      assert.ok(Math.abs(centre - camera.centre) <= 0.00051);
    }
  }
});

test("official archive links use Swiss capture times and a bounded nearest match", () => {
  const frame = (wall,id=1) => ({datetime:Date.parse(wall+"Z")/1000,id,status:"finished"});
  const winter = Date.parse("2026-12-13T10:34Z");
  const image = closestImage([frame("2026-12-13T11:40"),frame("2026-12-13T11:30",242992429)],winter);
  assert.equal(image.id,242992429);
  assert.match(cameraURL(gorn,1.5,image.id), /&imgid=242992429$/);
  assert.equal(closestImage([frame("2026-12-13T11:50")],winter),undefined);
  assert.equal(closestImage([frame("2026-07-01T12:00")],Date.parse("2026-07-01T10:00Z")).diff,0);
  assert.equal(closestImage([frame("2026-10-25T02:30")],Date.parse("2026-10-25T00:30Z")),undefined);
});
