// Keep the original single-pass shader intact for stills, exports and Erebus.
// Generate the motion passes from the same source for all four variants.
export function withPreview(source, passes) {
  const fs = source.slice(source.indexOf("@fragment fn fs("));
  const at = marker => {
    const i = fs.indexOf(marker);
    if (i < 0 || fs.lastIndexOf(marker) !== i)
      throw Error("Expected one shader section matching " + marker);
    return i;
  };
  const setup = fs.slice(at(" let uv="), at(" // Above the boundary"));
  const start = at(" var col=vec3f(0.);var tr=1.;");
  const finish = at(" // Diffuse lunar aureole");
  at(" // Lift midtones");
  const march = fs.slice(start, finish).split("\n if(plume.w>0.)")[0]
    .replace(/  if\(plume.w>0. && dist>=plumeDist\)\{[\s\S]*?\n  }/, "");
  return source + `
struct Backdrop{bg:vec3f,disc:f32,stop:f32,skyShare:f32}
fn backdrop(pix:vec2f)->Backdrop{
${fs.slice(at(" let uv="), start)} return Backdrop(bg,disc,stop,skyShare);
}
struct Air{col:vec3f,tr:f32,path:f32}
fn march(pix:vec2f,stop:f32,disc:f32)->Air{
${setup}${fs.slice(at(" var cloudPath="),at(" let airEnd="))}${fs.slice(at(" let haze=sky(d,day,warm,true,.055"),at(" // Keep the forecast march"))}${march}
 return Air(col,tr,cloudPath);
}
fn finish(pix:vec2f,a:Air,bg:vec3f,disc:f32,skyShare:f32)->vec4f{
${setup} var col=a.col;
 let tr=a.tr;let cloudPath=a.path;
${fs.slice(finish,fs.indexOf("\n}",finish)+2)}
${passes}`;
}
