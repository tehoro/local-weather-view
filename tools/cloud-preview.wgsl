// Interactive frames march the volume at half resolution. The backdrop pass
// writes full-resolution colour and march distance, the air pass marches one
// full-resolution ray per 2×2 block, and the composite upsamples by distance.
// Each intermediate packs half floats and an exact distance into one texture
// to stay within the sampled-texture limit of a shader stage.
@group(1) @binding(0) var backdropTarget:texture_2d<u32>;
@group(1) @binding(1) var airTarget:texture_2d<u32>;
@fragment fn backdropPass(@builtin(position) pix:vec4f)->@location(0) vec4u{
 let b=backdrop(pix.xy);
 return vec4u(pack2x16float(b.bg.rg),pack2x16float(vec2f(b.bg.b,b.disc)),bitcast<u32>(b.stop),bitcast<u32>(b.skyShare));
}
fn backdropStop(p:vec2i)->f32{return bitcast<f32>(textureLoad(backdropTarget,p,0).z);}
@fragment fn airPass(@builtin(position) pix:vec4f)->@location(0) vec4u{
 // Alternate the nearest and farthest surface in a checkerboard so that
 // both sides of a silhouette appear among every pixel's neighbours.
 let block=vec2i(pix.xy);
 let size=vec2i(textureDimensions(backdropTarget));
 let far=((block.x+block.y)&1)==1;
 var pick=block*2;
 var best=backdropStop(pick);
 for(var k=1;k<4;k++){
  let q=block*2+vec2i(k&1,k>>1);
  if(any(q>=size)){continue;}
  let v=backdropStop(q);
  if(select((v<best),(v>best),far)){best=v;pick=q;}
 }
 let disc=unpack2x16float(textureLoad(backdropTarget,pick,0).y).y;
 let a=march(vec2f(pick)+.5,best,disc);
 return vec4u(pack2x16float(a.col.rg),pack2x16float(vec2f(a.col.b,a.tr)),bitcast<u32>(a.path),bitcast<u32>(best));
}
@fragment fn compositePass(@builtin(position) pix:vec4f)->@location(0) vec4f{
 let p=vec2i(pix.xy);
 let packed=textureLoad(backdropTarget,p,0);
 let rg=unpack2x16float(packed.x);
 let bd=unpack2x16float(packed.y);
 let bg=vec3f(rg,bd.x);
 let stop=bitcast<f32>(packed.z);
 let corner=vec2i(textureDimensions(airTarget))-1;
 let h=pix.xy*.5-.5;
 let base=vec2i(floor(h));
 let f=h-floor(h);
 var sum=vec4f(0.);var path=0.;var weight=0.;
 for(var k=0;k<4;k++){
  let o=vec2i(k&1,k>>1);
  let air=textureLoad(airTarget,clamp(base+o,vec2i(0),corner),0);
  // Only blend rays that end at about the same distance.
  let w=mix(1.-f.x,f.x,f32(o.x))*mix(1.-f.y,f.y,f32(o.y))*
    (1.-smoothstep(.015,.04,abs(bitcast<f32>(air.w)-stop)/max(stop,.03)));
  sum+=w*vec4f(unpack2x16float(air.x),unpack2x16float(air.y));
  path+=w*bitcast<f32>(air.z);
  weight+=w;
 }
 var a=Air(sum.rgb/max(weight,1e-6),sum.a/max(weight,1e-6),path/max(weight,1e-6));
 // Silhouettes with no matching neighbour march at full resolution.
 if(weight<.02){a=march(pix.xy,stop,bd.y);}
 return finish(pix.xy,a,bg,bd.y,bitcast<f32>(packed.w));
}
