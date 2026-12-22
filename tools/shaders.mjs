import {readFileSync} from "node:fs";

// web/ray.wgsl remains a valid standalone shader. Lines beginning //| are
// active only in the selected variant. No nested or free-form expressions.
export const variants = {
  "ray.wgsl": [],
  "storm.wgsl": ["ENHANCED"],
  "woods-ray.wgsl": ["WOODS"],
  "woods-storm.wgsl": ["WOODS","ENHANCED"],
};
const master = readFileSync(new URL("../web/ray.wgsl", import.meta.url),"utf8");
export function shader(name, source=master) {
  const flags=variants[name];
  if (!Array.isArray(flags)) throw Error("Unknown shader "+name);
  const output=[];
  let block=null, fallback=false;
  for (const line of source.split("\n")) {
    const start=line.match(/^\/\/ #if (WOODS|ENHANCED)$/);
    if(start && !block) {
      block=start[1];
      fallback=false;
    } else if(line==="// #else" && block && !fallback) {
      fallback=true;
    } else if(line==="// #endif" && block) {
      block=null;
    } else {
      if(line.startsWith("// #") || line.startsWith("//|") !== Boolean(block && !fallback))
        throw Error("Invalid shader conditional near "+line);
      if (!block || flags.includes(block)!==fallback)
        output.push(block && !fallback ? line.slice(3) : line);
    }
  }
  if(block)throw Error("Unclosed shader block "+block);
  return output.join("\n");
}

import {optics} from "../pages/optics.mjs";

// Keep the standalone shader usable as-is. A changed renderer or finder
// must also update its counterpart before the site build can succeed.
export function verifyOptics(source) {
  const decimal = value => String(value).replace(/^0\./, ".");
  for (const token of [
    "vec3f(42.0," + optics.primaryGreen + ",40.38)",
    "(angle-" + optics.haloRadius + ".)",
    "rainExt>" + decimal(optics.rainThreshold) + ")",
    ...["mass", "max(0.,mass)"].map(mass =>
      optics.rainScale + "*pow(" + mass + "," + decimal(optics.rainExponent) + ")"),
  ]) {
    if (source.split(token).length !== 2)
      throw Error("Optics mismatch in ray.wgsl near " + token);
  }
}
verifyOptics(master);
