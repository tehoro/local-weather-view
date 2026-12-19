import test from "node:test";
import assert from "node:assert/strict";
import { sightEntries, position, project, layout, shortlist, labelTiles } from "../pages/landmarks.js";

const view = {
  x: 0,
  y: 0,
  z: 1,
  w: 1400,
  h: 800,
  fov: Math.PI / 2,
  pitch: 0,
  turn: 0,
};
test("Geneva to Mont Blanc projects at the southeast skyline", () => {
  const p = position(
    { lat: 46.23028, lon: 6.15337, bearing: 128.6 },
    45.833,
    6.864,
  );
  assert(p.x > 69 && p.x < 72 && Math.abs(p.y) < 1);
  const pixel = project({ ...p, z: 4.8 - p.x ** 2 / 12742 }, view);
  assert(Math.abs(pixel.x - 700) < 12 && pixel.y < 370);
  assert.equal(project({ ...p, z: 4.8 }, { ...view, turn: Math.PI }), null);
});
test("names share six slots, avoid controls and keep existing labels on small turns", () => {
  const points = Array.from({ length: 10 }, (_, i) => ({
    name: String(i),
    rank: i,
    peak: i % 2 === 0,
    x: 10,
    y: i * 1.8 - 8,
    z: 1,
    width: 70,
    visible: true,
  }));
  const first = layout(points, view, new Map(), []);
  assert.equal(first.size, 6);
  const next = layout(points, { ...view, turn: 0.001 }, first, []);
  assert.deepEqual([...next.keys()], [...first.keys()]);
  const blocked = [{ top: 300, bottom: 430, left: 0, right: 700 }];
  points[0].visible = false;
  const rest = layout(points, view, next, blocked);
  assert(!rest.has(points[0]));
  assert([...rest.values()].every((p) => p.x > 735));
  assert(layout(points, { ...view, w: 390 }, first, []).size <= 2);
});

test("Global names load nearby tiles across boundaries and the date line",()=>{
  const keys=labelTiles({lat:40.37721,lon:-105.52167});
  for(const id of ["25_14","26_14","25_15","26_15"])assert.ok(keys.includes(id));
  const seam=labelTiles({lat:1,lon:179.9});
  assert.ok(seam.includes("18_0")&&seam.includes("18_71"));
});
test("a crowded eastern skyline cannot exhaust western candidates",()=>{
  const points=Array.from({length:1200},()=>({x:0,y:-40,d:40}));
  const west={x:0,y:40,d:40,z:1,width:50,visible:true,name:"West",peak:true,rank:1200};
  const selected=shortlist([...points,west],true);
  assert.ok(selected.includes(west));
  const turn=Math.PI/2;
  const first=layout(selected,{...view,turn},new Map(),[]);
  assert.ok(first.has(west));
  assert.equal(layout(selected,{...view,turn:-turn},first,[]).size,0);
});

test("sight lines bind canopy resources only when supplied by the terrain renderer", () => {
  const buffer = {};
  for (const canopy of [[], [22, 23]]) {
    const frame = [...Array.from({length: 20}, (_, i) => i), 21, ...canopy]
      .map(binding => ({binding, resource: {}}));
    const entries = sightEntries(frame, buffer);
    assert.deepEqual(entries.map(e => e.binding), [0,1,2,3,4,5,6,9,14,15,...canopy,20]);
    assert.equal(entries.at(-1).resource.buffer, buffer);
    for (const e of entries.slice(0,-1)) assert.ok(frame.includes(e));
  }
});
