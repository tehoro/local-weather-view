import {compose as withSurf} from "../web/surf-water.mjs";
import {variants,shader} from "../tools/shaders.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {template} from "../tools/template.mjs";
import {sightEntries} from "../pages/landmarks.js";
import {withPreview} from "../tools/cloud-preview.mjs";

import {withStars} from "../web/night-sky.mjs";
import {withLights} from "../web/night-lights.mjs";
const read = name => readFileSync(new URL("../"+name,import.meta.url),"utf8");
test("required page edits detect both missing and duplicate anchors",()=>{
  for (const anchor of ["test", /test/]) {
    assert.throws(()=>template("missing","renamed").replace(anchor,"ok"),/found 0/);
    assert.throws(()=>template("duplicate","testtest").replace(anchor,"ok"),/found 2/);
  }
  assert.throws(()=>template("none","").replaceAll("x",""),/found 0/);
  assert.equal(template("ok","xx").replaceAll("x","y").result(),"yy");
});

const app = read("web/app.js");
const shadow = app.split("const shadowCode = `")[1].split("`;")[0];
const sight = read("pages/landmarks.js").split("const shader = `")[1].split("`;")[0];
const sorted = list => [...list].sort((a,b)=>a-b);
// Read the same descriptors the viewer hands to WebGPU. Stub resource
// objects, including the unused slots, without needing a GPU in Node.
const layouts = new Function("dev","trees","GPUShaderStage","shore",
  app.slice(app.indexOf("  const sampled ="),app.indexOf("  const pipeline = (entryPoint"))+
  "return [sceneLayout,airLayout,splitLayout].map(d=>d.entries.map(e=>e.binding))");
const resources = new Function("trees","shore",`
  const buf={},lin={},rep={},alps={},peak={},noise={},withIce=true,blendedView={},
    a={snowtex:{},rain:{}},b=a,photoView={},cityView={},noCity=cityView,
    noShadow={},distant={},movingView={},compare={},lunarBuffer={};
  let entries;
  ${app.slice(app.indexOf("    entries = [",app.indexOf("function bind(a, b)")),app.indexOf("    airBound=null;"))}
  return entries;
`);

// Walk the functions called by sight(), not every variable in the renderer.
function sightUses(code, bindings) {
  const functions = new Map([...code.matchAll(/\bfn\s+(\w+)\s*\(/g)].map(m=>{
    const start=code.indexOf("{",m.index);
    let i=start+1, depth=1;
    while(depth && i<code.length){
      if(code[i]==="{") depth++;
      if(code[i++]==="}") depth--;
    }
    return [m[1],code.slice(start,i)];
  }));
  const seen = new Set(), needed = new Set();
  function visit(name) {
    if(seen.has(name))return;
    seen.add(name);
    for (const id of functions.get(name).match(/\b\w+\b/g)||[]) {
      if(bindings.has(id)) needed.add(bindings.get(id));
      if(functions.has(id))visit(id);
    }
  }
  visit("sight");
  return sorted(needed);
}
function finalSky(preview,fast){
  function expected(source,anchor,count){
    assert.equal(source.split(anchor).length-1,count,"Missing or duplicated "+anchor);
  }
  expected(preview,"+moonDisc(d);",2);
  const stars=withStars(preview);
  for(const [marker,count] of [
    ["+starlight(d);",2],["+moonlight(hit,n));",2],
    ["if(city.w<0. && s.geo.z>0.){",2],["let haze=sky(d,day,warm,true,.055,eye.z);",3],
    ["let pos=eye.xy+d.xy*stop;",2],["var dist=entry+.03;",2],
    ["col+=tr*op*(fog*haze+",2],["let limit=6.4-",1],["let diffuseLimit=6.4-",1]
  ])expected(stars,marker,count);
  const lit=withLights(stars,fast);
  for(const [marker,count] of [
    ["+starlight(d)+cityGlow(d);",2],["bg+=nightGround(hit.xy",2],
    ["bg+=nightGround(eye.xy",2],["cityGlow(d)*.6",3],["water+=nightWater",2],
    ["let lightStep=",2],["col+=tr*op*(bounce",2],
    ["let pollution=cityPenalty(d)",1],["let diffuseLimit=6.4-1.4*pollution",1]
  ])expected(lit,marker,count);
  return lit;
}
function check(source,woods,fast=true,shore=null){
  const trees=woods?{atlas:{view:{},params:{}}}:null;
  const [scene,air,split]=layouts({createBindGroupLayout:d=>d},trees,{FRAGMENT:2},shore);
  const sky=finalSky(withPreview(source,read("tools/cloud-preview.wgsl")),fast);
  const code=((shore?withSurf(sky):sky)+shadow+sight).replace(/\/\/[^\n]*/g,"");
  const vars=[...code.matchAll(/@group\((\d+)\)\s*@binding\((\d+)\)\s*var(?:<[^>]+>)?\s+(\w+)/g)];
  const slots=g=>vars.filter(m=>+m[1]===g).map(m=>+m[2]);
  const entries=resources(trees,shore);
  assert.deepEqual(sorted(slots(0)),sorted([...scene,20]));
  assert.deepEqual(sorted(slots(1)),sorted(split));
  assert.deepEqual(sorted(entries.map(e=>e.binding)),sorted(scene));
  assert.deepEqual(sorted(air),sorted(scene.filter(n=>n!==13)));
  const uses=sightUses(code,new Map(vars.map(m=>[m[3],+m[2]])));
  assert.deepEqual(uses,sorted(sightEntries(entries,{}).map(e=>e.binding)));
}
for (const file of Object.keys(variants)){
  test("WebGPU layout, frame resources and label shader agree for "+file,()=>{
    const source = shader(file), woods=file.includes("woods");
    check(source,woods);
    check(source,woods,false);
    check(source,woods,true,{buffer:{}});
    check(source,woods,false,{buffer:{}});
    const preview=withPreview(source,read("tools/cloud-preview.wgsl"));
    for(const marker of ["+moonDisc(d);","var dist=entry+.03;"]){
      assert.throws(()=>finalSky(preview.replace(marker,"")),/Missing or duplicated/);
      assert.throws(()=>finalSky(preview+marker),/Missing or duplicated/);
    }
    assert.throws(()=>check(source+"\n@group(0) @binding(29) var extra:sampler;",woods),assert.AssertionError);
  });
}

import {composeSky} from "../web/night-lights.mjs";
import {verifyOptics} from "../tools/shaders.mjs";
test("hosted shader assembly detects partial or duplicate replacements",()=>{
  for(const variant of Object.keys(variants)){
    const src=withPreview(shader(variant),readFileSync("tools/cloud-preview.wgsl","utf8"));
    assert.equal(composeSky(src,withStars),withLights(withStars(src)));
    assert.throws(()=>composeSky(src.replace("+moonDisc(d);",";"),withStars),/sky shader/);
    assert.throws(()=>composeSky(src+"+moonDisc(d);",withStars),/sky shader/);
    assert.throws(()=>composeSky(src,s=>s),/sky shader/);
  }
  const master=readFileSync("web/ray.wgsl","utf8");
  assert.throws(()=>verifyOptics(master.replace("41.22","40.22")),/Optics mismatch/);
});

import {compose as withWaves} from "../web/wind-water.mjs";
test("sea and lake reflections use the current wave sample in both render passes",()=>{
  for(const variant of Object.keys(variants)){
    const src=withPreview(shader(variant),readFileSync("tools/cloud-preview.wgsl","utf8"));
    const code=withWaves(composeSky(src,withStars));
    assert.equal(code.split("var<private> waveMirror:").length-1,1);
    assert.equal(code.split("waveMirror=vec4f(0.,0.,-1.,0.);").length-1,4);
    for(const [sample,lighting] of [["water=localWaves","water+=nightWater"],["localWaves(bg","bg+=wet*nightWater"]]){
      const passes=code.split(sample).slice(1);
      assert.equal(passes.length,2);
      for(const pass of passes)assert.ok(pass.slice(0,560).includes(lighting));
    }
  }
});
