import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {withPreview} from "../tools/cloud-preview.mjs";

const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");
const passes = read("tools/cloud-preview.wgsl");
for (const file of ["web/ray.wgsl","pages/woods-ray.wgsl","pages/storm.wgsl","pages/woods-storm.wgsl"]) {
  test(file+" keeps the original full shader and adds three motion passes",()=>{
    const source = read(file), result = withPreview(source,passes);
    assert.ok(result.startsWith(source));
    for(const name of ["backdropPass","airPass","compositePass"])
      assert.equal(result.split("@fragment fn "+name+"(").length,2);
    assert.doesNotMatch(result.slice(result.indexOf("fn march(")),/plumeDist/);
    assert.throws(()=>withPreview(source.replace(" // Lift midtones",""),passes), /shader section/);
  });
}
