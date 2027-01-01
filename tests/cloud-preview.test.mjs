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
    // Full and motion marches must each apply the nearby snow term just once.
    assert.equal(result.split("snowExt+=s.localSnow.x*falloff*falloff").length,3);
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
test("generated shaders match the reviewed twilight and NZ flight sources byte for byte",()=>{
  assert.deepEqual(Object.keys(variants).sort(),Object.keys(expected).sort());
  for(const [file,hash] of Object.entries(expected))
    assert.equal(createHash("sha256").update(shader(file)).digest("hex"),hash,file);
  assert.throws(()=>shader("ray.wgsl","// #if WOODS"),/Unclosed/);
  assert.throws(()=>shader("ray.wgsl","// #if TYPO"),/Invalid/);
});

test("NZ flight resolves the enlarged geometry buffer in both rendering paths",()=>{
  for(const file of Object.keys(variants)){
    const full=shader(file);
    const generated=withPreview(full,passes);
    const copies=file.startsWith("woods-") ? 2 : 0;
    for(const snippet of ["textureDimensions(buildings).x>u32(s.screen.x)",
      "coverage=hits*.25", "roofShare=roofs/hits", "bg=mix(behind,bg,coverage)"])
      assert.equal(generated.split(snippet).length-1,copies,file);
  }
});

test("rainbows use sunlit liquid rain in both still and motion passes",()=>{
  for (const file of Object.keys(variants)) {
    const result=withPreview(shader(file),passes);
    for (const line of ["let bow=rainbowPhase(d,sun)", "if(bowActive && rainExt>.0005)",
      "beamVisibility=bowSun(p,sun)", "snowExt*snowLight+rainExt*dropLight"]) {
      assert.equal(result.split(line).length-1,2,file+" "+line);
    }
    assert.match(result,/let ca=-dot\(d,sun\)/);
    assert.match(result,/\(s.options.x%4.\)<1.5 \|\| sun.z<=0./);
    for(const line of ['humanShade(p-eye,sun)','haloFog=mistPhase(caFog)','ext=mix(ext,176.47*q,fraction)'])
      assert.equal(result.split(line).length-1,2);
    const [primary,secondary]=Array.from(result.matchAll(/bowSpectrum\(angle,vec3f\(([^)]+)\)/g),
      match=>match[1].split(",").map(Number));
    const [r,g,b]=primary, [r2,g2,b2]=secondary;
    assert.ok(39<b && b<g && g<r && r<43 && 50<r2 && r2<g2 && g2<b2 && b2<55,file);
  }
});

test("solar and lunar rings use ice prism angles and cloud shading in still and motion passes",()=>{
  const minimum = n => 360 / Math.PI * Math.asin(n / 2) - 60;
  for (const file of Object.keys(variants)) {
    const result=withPreview(shader(file),passes);
    for(const line of ["let iceOptics=icePhase(d)", "iceScatter(iceOptics,p,depth,direct)"])
      assert.equal(result.split(line).length-1,2,file);
    const [r,g,b]=result.match(/let inner=vec3f\(([^)]+)\)/)[1].split(",").map(Number);
    assert.ok(r<g && g<b && Math.abs(g-22)<.1);
    assert.ok(Math.abs(r-minimum(1.306))<.1 && Math.abs(b-minimum(1.317))<.1);
    assert.match(result,/p\+s\.moon\.xyz\*r/);
    assert.match(result,/s\.thermal\[0\]\.x>90\./);
  }
});

test("Milford Sound ridge occludes the lunar glow, including during motion",()=>{
  for (const file of Object.keys(variants)) {
    const source = shader(file);
    const result = withPreview(source, passes);
    assert.match(source,/skyShare=select\(1\.,0\.,hitTerrain \|\| surface>0\.\)/);
    assert.match(source, file.startsWith("woods") ? /skyShare\*=1\.-blendTree\*coverage/ : /skyShare=0\.;disc=0\.;bg=city/);
    assert.equal(result.split("aureole*veil*skyShare*tr").length-1,2);
    const march = result.slice(result.indexOf("fn march("),result.indexOf("fn finish("));
    assert.doesNotMatch(march,/aureole|skyShare/);
    assert.match(result,/bitcast<u32>\(b.skyShare\)/);
    assert.match(result,/finish\(pix.xy,a,bg,bd.y,bitcast<f32>\(packed.w\)\)/);
  }
});
