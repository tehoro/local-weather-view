import {variants,shader} from "../tools/shaders.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {withPreview} from "../tools/cloud-preview.mjs";

const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");
const passes = read("tools/cloud-preview.wgsl");
for (const file of Object.keys(variants)) {
  test(file+" keeps the original full shader and adds three motion passes",()=>{
    const source = shader(file), result = withPreview(source,passes);
    assert.ok(result.startsWith(source));
    // Both stills and motion need the twilight adjustment, including
    // variants that omit the Erebus plume in the motion pass.
    assert.equal(result.split("if(lowOpacity>.08)").length,3);
    for(const name of ["backdropPass","airPass","compositePass"])
      assert.equal(result.split("@fragment fn "+name+"(").length,2);
    assert.doesNotMatch(result.slice(result.indexOf("fn march(")),/plumeDist/);
    assert.throws(()=>withPreview(source.replace(" // Lift midtones",""),passes), /shader section/);
  });
}

import {createHash} from "node:crypto";
const expected = JSON.parse(read("tests/shader-hashes.json"));
test("generated shaders match the reviewed v0.6.1 twilight sources byte for byte",()=>{
  assert.deepEqual(Object.keys(variants).sort(),Object.keys(expected).sort());
  for(const [file,hash] of Object.entries(expected))
    assert.equal(createHash("sha256").update(shader(file)).digest("hex"),hash,file);
  assert.throws(()=>shader("ray.wgsl","// #if WOODS"),/Unclosed/);
  assert.throws(()=>shader("ray.wgsl","// #if TYPO"),/Invalid/);
});
