import {optics} from "../pages/optics.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {shader,variants} from "../tools/shaders.mjs";
const read=name=>readFileSync(new URL("../pages/"+name,import.meta.url),"utf8");
test("finder cone samples the green primary band and uses the renderer rain extinction law",()=>{
  const finder=read("rainbow-worker.js");
  const cone=optics.primaryGreen;
  assert.ok(finder.includes("optics.primaryGreen * rad"));
  assert.ok(finder.includes("optics.rainScale * q.rain ** optics.rainExponent"));
  assert.ok(finder.includes("rain > optics.rainThreshold"));
  for(const name of Object.keys(variants)){
    const code=shader(name);
    assert.ok(code.includes("2.24*pow(mass,.75)") || code.includes("2.24*pow(max(0.,mass),.75)"));
    assert.ok(code.includes("rainExt>.0005"));
    const [red,green,blue]=code.split("primary=bowSpectrum(angle,vec3f(")[1].split(")")[0].split(",").map(Number);
    assert.ok(red>green && green>blue && Math.abs(green-cone)<.03 && Math.abs(red-42)<.01);
  }
  for(const file of ["rainbow-worker.js","weather.js"]){
    assert.ok(read(file).includes('from "./icon-rain.js"'));
    assert.ok(read(file).includes("estimatedRain("));
  }
});
