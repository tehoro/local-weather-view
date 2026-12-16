import test from "node:test";
import assert from "node:assert/strict";
import { aerialFocus, nearAerialSurvey, detailZoom, needsAerial, tileURL } from "../web/aerial.js";

test("near photography changes on vertical flight without bouncing at thresholds", () => {
  assert.equal(detailZoom(60), 19);
  assert.equal(detailZoom(120, 19), 19);
  assert.equal(detailZoom(120, 18), 18);
  assert.equal(detailZoom(340, 18), 18);
  assert.equal(detailZoom(340, 16), 16);
  const maps = [0.5, 0.5, 0.05, 0.05, 0.5, 0.5, 0.4, 0.4, 0.5, 0.5, 3, 3];
  maps.info = [13, 16, 19].map((z) => ({ z }));
  const refresh = (height, east = 0) =>
    needsAerial({ imagery: "Europe" }, maps, { height, east, north: 0 });
  assert.equal(refresh(70), false);
  assert.equal(refresh(70, 0.1), true);
  assert.equal(refresh(500), true);
  assert.equal(
    needsAerial({ imagery: "Basemaps" }, [...maps, ...maps.slice(0,8)], {
      height: 500,
      east: 0,
      north: 0,
    }),
    false,
  );
});

test("NZ loads two distant mosaics and refreshes when detail moves out of range", () => {
  const scene = { imagery:"Basemaps" };
  const maps = [10,12,14,16,18].flatMap(z => {
    const scale = 2**z / (4*360*111.32*Math.cos(41*Math.PI/180));
    return [.5,.5,scale,scale];
  });
  const target = {east:0,north:0};
  assert.equal(needsAerial(scene,maps.slice(0,12),target),true);
  assert.equal(needsAerial(scene,maps,target),false);
  assert.equal(needsAerial(scene,maps,{...target,east:.2}),true);
  assert.ok(1/maps[2]>115 && 1/maps[6]>29);
});

test("imagery addresses respect each grid and row order", () => {
  for (const [code, matrix] of [
    ["FRA", "PM"],
    ["ESP", "GoogleMapsCompatible"],
  ]) {
    const q = new URL(tileURL(code, 19, 123, 456)).searchParams;
    assert.equal(q.get("TILEMATRIXSET"), matrix);
    assert.equal(q.get("TILEMATRIX"), "19");
    assert.equal(q.get("TILEROW"), "456");
    assert.equal(q.get("TILECOL"), "123");
  }
  assert.equal(tileURL("USA", 16, 123, 456),
    "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/16/456/123");
  assert.match(tileURL("AUT", 19, 123, 456), /google3857\/19\/456\/123.jpeg$/);
  assert.match(tileURL("Swiss", 16, 123, 456), /3857\/16\/123\/456.jpeg$/);
  assert.match(tileURL("Basemaps", 18, 123, 456), /aerial\/18\/123\/456.webp$/);
});

test("LINZ detail follows the hillside across water and recentres when turning", () => {
  const shore = d => d < 580 ? 0 : (d - 580) * 0.5;
  const range = aerialFocus(222, -15, 29, shore);
  assert.ok(range >= 660 && range <= 680);
  assert.equal(aerialFocus(30, 3, 66, d => d < 1500 ? 0 : 5), 1500);
  assert.equal(aerialFocus(222, -15, 29, () => 0), 830);
  assert.equal(aerialFocus(222, 0, 66, () => 0), 0);
  assert.equal(aerialFocus(100, -45, 60, () => 10), 90);
  const scene = {imagery:"Basemaps"};
  const maps = [.5,.5,.01,.01, .5,.5,.03,.03, .5,.5,.14,.14,
                .5,.15,.5,.5, .5,-.9,2,2];
  const target = {east:0,north:0,focus:{east:0,north:-.7}};
  assert.equal(needsAerial(scene,maps,target),false);
  assert.equal(needsAerial(scene,maps,{...target,focus:{east:.7,north:0}}),true);
});

test("Global follows local surveys in Europe, the US and NZ, leaving EOX-only areas alone", () => {
  const check = (lat, lon, east = 0) =>
    nearAerialSurvey({ imagery: "Europe", global: true, lat, lon }, { east, north: 0 });
  for (const [lat, lon] of [[40.377,-105.522], [36.057,-112.135], [46.624,8.041], [48.86,2.29], [41.38,2.17], [47.27,11.4]])
    assert.ok(check(lat, lon));
  assert.ok(!check(1.29, 103.85));
  assert.ok(check(46.6, 13.5, -450));
  assert.ok(nearAerialSurvey({ imagery:"Basemaps", global:true }, {}));
});

test("European detail moves with a turn even at high altitude, with satellite base under the drone", () => {
  const scene = { imagery: "Europe" };
  for (const [height, levels] of [[30,[13,16,19]], [220,[13,16,18]], [500,[13,15,16]]]) {
    const target = {height, east:0, north:0, focus:{east:1.5,north:0}};
    const maps = levels.flatMap((z,i) => {
      const scale = 2 ** z / (6 * 360 * 111.32 * Math.cos(46 * Math.PI / 180));
      return [0.5 - (i ? target.focus.east * scale : 0),0.5,scale,scale];
    });
    maps.info = levels.map(z => ({z}));
    assert.equal(needsAerial(scene,maps,target),false);
    assert.equal(needsAerial(scene,maps,{...target,focus:{east:-1.5,north:0}}),true);
    maps[4] = 1;
    assert.equal(needsAerial(scene,maps,target),true);
  }
});

test("local British and Irish surveys use only indexed small tiles", async t => {
  const { surveyTile, discover } = await import("../web/surveys.js");
  t.mock.method(globalThis,"fetch",async()=>Response.json([
    [-6.345,54.169,-6.331,54.181,"newry"],
    [-6.933,52.850,-6.898,52.871,"oak"],
    [-5.978,57.211,-5.941,57.228,"skye"],
    [-4.462,53.193,-4.437,53.202,"anglesey"]
  ]));
  await new Promise(resolve=>discover(.48,.32,resolve));
  for (const [lat,lon,source] of [
    [51.49915,-0.10694,"EA2008"], [53.78652,-0.35464,"EA2018"],
    [51.5767,-2.759,"EA2022"], [54.175,-6.338,"OAM"],
    [52.863,-6.918,"OAM"], [57.22,-5.96,"OAM"], [53.198,-4.45,"OAM"],
  ]) {
    const scene={imagery:"Europe",lat,lon};
    const target={height:30,east:0,north:0};
    assert.ok(nearAerialSurvey(scene,target));
    const maps=[13,16,17].flatMap(()=>[.5,.5,1,1]);
    maps.info=[13,16,17].map(z=>({z}));
    assert.equal(needsAerial(scene,maps,target),false);
    for (const z of [15,16,17]) {
      const x=Math.floor((lon/360+.5)*2**z);
      const y=Math.floor((.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI))*2**z);
      assert.equal(surveyTile(z,x,y)?.source,source);
      assert.match(tileURL(source,z,x,y),source==="OAM" ? /^https:\/\/titiler\.hotosm\.org\// : /^\.\/ea-v1\/.*\.webp$/);
    }
  }
  assert.equal(surveyTile(17,0,0),undefined);
  assert.equal(surveyTile(13,4093,5448),undefined);
  assert.equal(nearAerialSurvey({imagery:"Europe",lat:53.35,lon:-6.26},{east:0,north:0}),false);
});

test("Lake Geneva detects both blank IGN tiles and cut-off shores", async () => {
  const { overlapsLeman, blankMargin } = await import("../web/aerial.js");
  assert.ok(overlapsLeman(13,4239,2901));
  assert.ok(overlapsLeman(16,33913,23211));
  assert.ok(!overlapsLeman(13,4240,2800));
  const data = new Uint8ClampedArray(32*32*4);
  assert.ok(!blankMargin(data));
  data.fill(255, 400, 440); // interior highlight
  assert.ok(!blankMargin(data));
  for (let i=0; i<4; i++) data.fill(255,(i*32+31)*4,(i*32+32)*4);
  assert.ok(blankMargin(data));
  assert.ok(blankMargin(data.fill(255)));
});
