import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { atmosphere } from "../pages/weather.js";
import { surfaceCell } from "../web/view.mjs";

test("ICON-CH1 fetches the next tile and keeps surface cells relative to launch", async t => {
  const center = { x: 80000, y: 8000 };
  const p = { lat: 46.4, lon: 7.5, bearing: 90, step: 3, center, indexSurface: true };
  const m = { tiles: ["7_46", "8_46"], base: "https://example.org/ch1/" };
  const grid = Buffer.alloc(171);
  grid.writeFloatLE(p.lat + 8 / 111.16);
  grid.writeFloatLE(p.lon + 80 / (111.32 * Math.cos(p.lat * Math.PI / 180)), 4);
  t.mock.method(globalThis, "fetch", async url => {
    assert.match(url, /8_46[.]bin$/);
    const bytes = url.includes("/grid/") ? grid : Buffer.alloc(url.includes("rain-") ? 80 : 176);
    return new Response(gzipSync(bytes));
  });
  const result = await atmosphere(p, m, new Date());
  assert.equal(result.point.tile, "8_46");
  assert.equal(surfaceCell(result.locations, center, 1).tile, "8_46");
  assert.ok(!surfaceCell(result.locations, {x:0,y:0}, 1));
  await assert.rejects(atmosphere(p, {...m, tiles:["7_46"]}, new Date()), /coverage/);
});

test("whole-volume dry flags include distant virga and ignore elevation alone", async t=>{
  const p={lat:46.4,lon:7.5,bearing:90,step:1,skipSwath:true};
  const m={tiles:["7_46"],base:"https://example.org/dry/",levels:80};
  const grid=Buffer.alloc(342);
  for(let i=0;i<2;i++){
    grid.writeFloatLE(p.lat,4*i);
    grid.writeFloatLE(p.lon+.15*i,8+4*i);
    grid.writeInt16LE(210,16+2*i);
    grid[20+i]=1;
    for(let j=0;j<80;j++)grid.writeUInt16LE(200*(79-j),22+4*j+2*i);
  }
  t.mock.method(globalThis,"fetch",async url=>{
    const rain=url.includes("/rain-");
    const out=Buffer.alloc(rain?160:352);
    if(url.includes("/2/") && rain)out[2*59+1]=150; // isolated drops at 4 km
    if(url.includes("/3/") && !rain)out.writeUInt16LE(0x5640,16); // 100% snow cover
    return new Response(gzipSync(url.includes("/grid/")?grid:out));
  });
  for(const step of [1,2,3]){
    const result=await atmosphere({...p,step},m,new Date());
    assert.equal(result.rainPresent,step===2);
    assert.equal(result.snowPresent,step===3);
    assert.equal(result.rainPresent,result.raw.subarray(254*4096).some(Boolean));
    assert.equal(result.swath.cells.length,0);
    assert.equal(result.raw[254*4096+32*64+32],0);
    if(step===2){
      const offline=await atmosphere({...p,step,skipSwath:false},m,new Date());
      assert.equal(offline.swath.cells.length,18000);
      assert.deepEqual(offline.raw,result.raw);
    }
  }
});
