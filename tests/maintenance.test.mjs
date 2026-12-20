import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {template} from "../tools/template.mjs";
import {sightEntries} from "../pages/landmarks.js";
import {withPreview} from "../tools/cloud-preview.mjs";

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
const layouts = new Function("dev","trees","GPUShaderStage",
  app.slice(app.indexOf("  const sampled ="),app.indexOf("  const pipeline = (entryPoint"))+
  "return [sceneLayout,airLayout,splitLayout].map(d=>d.entries.map(e=>e.binding))");
const resources = new Function("trees",`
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
function check(source,woods){
  const trees=woods?{atlas:{view:{},params:{}}}:null;
  const [scene,air,split]=layouts({createBindGroupLayout:d=>d},trees,{FRAGMENT:2});
  const code=(withPreview(source,read("tools/cloud-preview.wgsl"))+shadow+sight).replace(/\/\/[^\n]*/g,"");
  const vars=[...code.matchAll(/@group\((\d+)\)\s*@binding\((\d+)\)\s*var(?:<[^>]+>)?\s+(\w+)/g)];
  const slots=g=>vars.filter(m=>+m[1]===g).map(m=>+m[2]);
  const entries=resources(trees);
  assert.deepEqual(sorted(slots(0)),sorted([...scene,20]));
  assert.deepEqual(sorted(slots(1)),sorted(split));
  assert.deepEqual(sorted(entries.map(e=>e.binding)),sorted(scene));
  assert.deepEqual(sorted(air),sorted(scene.filter(n=>n!==13)));
  const uses=sightUses(code,new Map(vars.map(m=>[m[3],+m[2]])));
  assert.deepEqual(uses,sorted(sightEntries(entries,{}).map(e=>e.binding)));
}
for(const file of ["web/ray.wgsl","pages/storm.wgsl","pages/woods-ray.wgsl","pages/woods-storm.wgsl"]){
  test("WebGPU layout, frame resources and label shader agree for "+file,()=>{
    const source=read(file), woods=file.includes("woods");
    check(source,woods);
    assert.throws(()=>check(source+"\n@group(0) @binding(29) var extra:sampler;",woods),assert.AssertionError);
  });
}
