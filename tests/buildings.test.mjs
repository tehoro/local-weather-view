import test from "node:test";
import assert from "node:assert/strict";
import { giza, district, nearby, mesh, skylineMesh, skyTower, harbourBridge, stream } from "../pages/buildings.js";
import { gzipSync } from "node:zlib";
const area = {
  lat: -40.755,
  lon: 175.14,
  radius: 4,
  name: "otaki",
  tiles: ["0_0", "1_0", "3_0"],
};
const house = new Int16Array([
  1, 4, 6, 38, 0, 4, 0, 0, 100, 0, 100, 80, 0, 80, 0, 1, 2, 2, 3, 0,
]);
test("load the nearest available survey and release tiles at altitude", () => {
  assert.equal(district([area], area), area);
  assert.equal(district([area], { lat: 46, lon: 6 }), undefined);
  assert.deepEqual(
    nearby(area, area, 0, 0, 125).map((t) => t.key),
    ["0_0", "1_0"],
  );
  assert.equal(nearby(area, area, 0, 0, 1900).length, 0);
  assert.equal(nearby(area, area, 3500, 0, 100)[0].key, "3_0");
});
test("single-storey footprint follows sloping terrain with level roof", () => {
  const tile = nearby(area, area, 0, 0, 60)[0];
  const data = mesh(house, tile, (x) => 9 + x / 5);
  assert.equal(data.length, 30 * 4);
  assert.equal(data[2], 6);
  for (let i = 24 * 4; i < data.length; i += 4) {
    assert.ok(Math.abs(data[i + 2] - 13.8) < 0.001);
    assert.ok(data[i + 3] >= 10);
  }
  assert.throws(() => mesh(house.slice(0, 9), tile, () => 0));
});
test("stream unloads GPU buffers on travel and toggle", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(gzipSync(house)));
  globalThis.GPUBufferUsage = { VERTEX: 1, COPY_DST: 2 };
  let freed = 0;
  const dev = {
    createBuffer: () => ({ destroy: () => freed++ }),
    queue: { writeBuffer() {} },
  };
  const layer = stream(
    dev,
    area,
    area,
    () => 10,
    () => {},
    () => {},
  );
  layer.follow(0, 0, 80, true);
  await t.waitFor(() => assert.equal(layer.loaded.size,2));
  layer.follow(3500, 0, 80, true);
  await t.waitFor(() => assert.ok(layer.loaded.has("3_0")));
  assert.equal(freed, 1);
  layer.follow(3500, 0, 80, false);
  assert.equal(freed, 3);
  assert.equal(layer.loaded.size, 0);
  delete globalThis.GPUBufferUsage;
});

test("New York skyline and close tiles share geometry and façade codes", () => {
  const tile = { x: 12, y: 44, scale: 0.98 };
  const tower = house.slice();
  tower[3] = 1350;
  tower[4] = 0xabc0 | (3 << 2) | 1;
  const data = Int16Array.of(-1, 2, tower.length, 0, ...tower, 3, -2, house.length, 0, ...house);
  const { vertices, ranges } = skylineMesh(data, tile, () => 2);
  assert.deepEqual(ranges, [
    {key: "-1_2", first: 0, count: 30},
    {key: "3_-2", first: 30, count: 30},
  ]);
  assert.deepEqual(vertices.slice(0, 120), mesh(tower, { x: -968, y: 2044, scale: .98 }, () => 2));
  const bits = -vertices[3] - 1;
  assert.equal(bits >>> 11, 0xabc);
  assert.equal((bits >>> 9) & 3, 3);
  assert.equal((bits >>> 7) & 3, 3);
  assert.throws(() => skylineMesh(data.slice(0, -1), tile, () => 0));
});

for (const name of ["nyc", "geneva", "auckland", "wellington", "london", "reading", "exeter", "bonn", "bologna", "rome", "singapore"])
test(name+" retains the skyline above the near building ceiling", async (t) => {
  const pack = Int16Array.of(0, 0, house.length, 0, ...house);
  t.mock.method(globalThis, "fetch", async url => new Response(gzipSync(url.endsWith("skyline.bin") ? pack : house)));
  globalThis.GPUBufferUsage = { VERTEX: 1, COPY_DST: 2 };
  t.after(() => { delete globalThis.GPUBufferUsage; });
  const dev = { createBuffer: () => ({ destroy() {} }), queue: { writeBuffer() {} } };
  const layer = stream(dev, {...area, name, skyline: true}, area, () => 0, () => {}, () => {});
  layer.follow(0, 0, 400, true);
  await t.waitFor(() => assert.equal(layer.loaded.size, ["geneva","auckland","london","reading","exeter","bonn","bologna","wellington"].includes(name) ? 4 : 3));
  layer.follow(0, 0, 2500, true);
  assert.deepEqual([...layer.loaded.keys()].sort(), name==="geneva" ? ["skyline","wmo"] : name==="auckland" ? ["bridge","skyline"] : ["london","reading","exeter","bonn","bologna","wellington"].includes(name) ? ["east","skyline"] : ["skyline"]);
  layer.follow(0, 0, 2500, false);
  assert.equal(layer.loaded.size, 0);
});

test("Harbour Bridge spans the channel and stays fixed across launches", () => {
  const anchor = {lat:-36.835646,lon:174.74235};
  const a = harbourBridge(anchor, () => 6);
  const b = harbourBridge({...anchor,lon:anchor.lon+.01}, () => 6);
  assert.equal(a.length % 12,0);
  assert.ok(a.every(Number.isFinite));
  const shift = 1113.2*Math.cos(anchor.lat*Math.PI/180);
  let peak=0, north=0;
  for(let i=0;i<a.length;i+=4){
    assert.ok(Math.abs(a[i]-b[i]-shift)<.001);
    peak=Math.max(peak,a[i+2]);
    north=Math.max(north,a[i+1]);
    assert.ok(a[i+3]>=30 && a[i+3]<=33);
  }
  assert.ok(peak>80 && peak<90);
  assert.ok(north>1400 && north<1450);
});

test("Auckland Sky Tower replaces the same footprint in both detail levels", () => {
  const tall = house.slice();
  tall[3] = 3280;
  const tile = { x: 0, y: 0, scale: 1, tower: { x: 0, y: 0 } };
  const ground = () => 10;
  const model = skyTower(0, 0, 10);
  assert.equal(model.length % 12, 0);
  assert.ok(model.every(Number.isFinite));
  let top = 0, radius = 0;
  const materials = new Set();
  for (let i = 0; i < model.length; i += 4) {
    top = Math.max(top, model[i+2]);
    radius = Math.max(radius, Math.hypot(model[i], model[i+1]));
    materials.add(model[i+3]);
  }
  assert.equal(top, 338);
  assert.ok(Math.abs(radius - 20.1) < 0.01);
  assert.deepEqual(materials, new Set([40, 41, 42, 43, 44, 45]));
  assert.deepEqual(mesh(tall, tile, ground), model);
  const packed = Int16Array.of(0, 0, tall.length, 0, ...tall);
  assert.deepEqual(skylineMesh(packed, tile, ground).vertices, model);
  assert.equal(mesh(tall, { ...tile, x: 100 }, ground).length, 30 * 4);
  assert.equal(mesh(tall, { ...tile, tower: undefined }, ground).length, 30 * 4);
});

test("Giza uses surrounding ground and the Sphinx faces east",()=>{
  const v=giza({lat:29.97528,lon:31.1376},()=>25);
  assert.equal(v.length%12,0);
  assert.ok(v.every(Number.isFinite));
  let summit=-Infinity, face=-Infinity;
  for(let i=0;i<v.length;i+=4){
    summit=Math.max(summit,v[i+2]);
    if(v[i+3]===54)face=Math.max(face,v[i]);
  }
  assert.equal(summit,165.5);
  assert.ok(face>17&&face<20);
});

test("Colorado landmarks use the closest survey regardless of index order", async () => {
  const { colorado } = await import("../pages/buildings.js");
  const boulder = {name:"boulder", lat:40.015, lon:-105.2705, radius:8};
  const denver = {name:"denver", lat:39.744, lon:-104.994, radius:12};
  for (const [city,other,lat,lon] of [
    [boulder,denver,39.978,-105.275], [denver,boulder,39.7424,-104.99665]
  ]) {
    const scene = {lat,lon};
    assert.equal(district([other,city],scene),city);
    const vertices = colorado(city.name,scene,()=>1600);
    assert.equal(vertices.length%12,0);
    assert.ok(vertices.length>1000 && vertices.every(Number.isFinite));
    const zs = vertices.filter((_,i)=>i%4===2);
    assert.ok(Math.min(...zs)<1600 && Math.max(...zs)>1620);
    const moved = colorado(city.name,{lat:lat+.001,lon},()=>1603);
    assert.ok(Math.abs(moved[1]-vertices[1]+111.16)<.001);
    assert.equal(moved[2]-vertices[2],3);
  }
});

test("California landmarks keep the sign on terrain and span both sides of the bay", async () => {
  const {california} = await import("../pages/buildings.js");
  const sign = california("la", {lat:34.1341,lon:-118.32155}, () => 450);
  const bay = california("sf", {lat:37.795166,lon:-122.402786}, () => 10);
  for (const shape of [sign,bay]) {
    assert.ok(shape.length > 0 && shape.length % 12 === 0);
    assert.ok(shape.every(Number.isFinite));
  }
  const vertices = (shape,k) => Array.from(shape.filter((_,i)=> i%4===2 && shape[i+1]===k));
  assert.ok(Math.abs(Math.max(...vertices(sign,44))-466.12) < .01);
  assert.equal(Math.max(...vertices(bay,73)),270);
  assert.ok(Math.max(...vertices(bay,47)) >= 227);
  assert.equal(vertices(bay,72).length,46*4*36);
  assert.ok(vertices(bay,31).length>0);
});

test("Wind Wand bends downwind and stays upright in calm conditions", async()=>{
  const {windWand}=await import("../pages/buildings.js");
  const origin={lat:-39.0560179,lon:174.0719117};
  for(const [u,v] of [[0,0],[15,0],[-12,0],[0,18],[0,-20]]){
    const mesh=windWand(origin,()=>10,u,v);
    assert.ok(mesh.every(Number.isFinite));
    const tip=mesh.filter((_,j)=>mesh[j-j%4+3]===45);
    const mean=k=>tip.filter((_,j)=>j%4===k).reduce((a,b)=>a+b)/(tip.length/4);
    assert.ok(Math.abs(mean(0))<24 && Math.abs(mean(1))<24);
    if(u||v) assert.ok(u*mean(0)+v*mean(1)>0 && mean(2)<55.625);
    else assert.ok(Math.abs(mean(2)-55.625)<.01);
  }
});
test("custom landmark meshes use complete, finite triangles",async()=>{
  const {easternLandmarks}=await import("../pages/buildings.js");
  for(const name of ["sydney","melbourne","canberra","newcastle","brisbane","perth","adelaide","goldcoast","darwin","hobart","london","reading","exeter","bonn","bologna","wellington","boston","toronto","ottawa","halifax","dc","newplymouth","santamonica","seattle","berlin","stlouis"]){
    const verts=easternLandmarks(name,{lat:40,lon:-85},()=>5,[40,-85]);
    assert.ok(verts.length>0 && verts.length%12===0 && verts.every(Number.isFinite),name);
  }
});

test("Wind Wand tube sections share their entire rim", async () => {
  const {windWand}=await import("../pages/buildings.js");
  const mesh=windWand({lat:-39.056018,lon:174.071912},()=>0,11,-9);
  const stride=12*6*4;
  for(let i=0;i<47;i++) for(let j=0;j<12;j++){
    const a=i*stride+j*24;
    assert.deepEqual(mesh.slice(a+20,a+24),mesh.slice(a+stride,a+stride+4));
  }
});

import { camp } from "../tools/otaki.mjs";
test("Ōtaki camp keeps the rotunda, lantern and wings in a bounded local mesh", () => {
  const groups = camp();
  assert.ok(groups.length >= 20);
  const [x,y,rotunda] = groups[0];
  assert.deepEqual([x,y], [0,0]);
  const eaves = new Set();
  for (let i=0;i<rotunda.length;i+=4) {
    if (rotunda[i+2] === 395 && rotunda[i+3] === 0x999c9f)
      eaves.add(rotunda.slice(i,i+2).join(","));
  }
  assert.equal(eaves.size,8);
  assert.equal(Math.max(...rotunda.filter((_,i)=>i%4===2)),1019);
  for(const [cx,cy,vertices] of groups){
    assert.ok(Math.hypot(cx,cy)<12000);
    assert.equal(vertices.length%12,0);
    assert.ok(vertices.every(Number.isSafeInteger));
  }
});
test("NZ residential roofs have a raised ridge and preserve the wall footprint", () => {
  const tile = {...nearby(area,area,0,0,60)[0],hipped:true};
  const data = mesh(house,tile,()=>0);
  assert.equal(data.length,42*4);
  assert.ok(data.every(Number.isFinite));
  assert.ok(Math.max(...data.filter((_,i)=>i%4===2))>3.8);
  assert.ok(data.filter((_,i)=>i%4===0).every(x=>x>=0&&x<=10));
});

test("NZ skyline ranges use the corresponding national detail key",()=>{
  const data=Int16Array.from([0,0,house.length,0,...house]);
  const tile={x:0,y:0,scale:1,nationalKey:(x,y)=>{assert.equal(x,5);assert.equal(y,4);return 'b_1757_5920'}};
  const {vertices,ranges}=skylineMesh(data,tile,()=>0);
  assert.deepEqual(ranges,[{key:'b_1757_5920',first:0,count:vertices.length/4}]);
  assert.deepEqual(vertices,mesh(house,tile,()=>0));
});
