import {windowShader,nightSurfaceCache} from "./night-lights.mjs?v=1e3b83b6a825";
// IGN BD TOPO, December 2026. Rasterize the nearest city surface into
// linear colour and ray distance. The weather pass integrates up to it.
export async function paris(device, uniforms, eye, shadowCode, compare) {
  const res = await fetch("./paris.bin");
  if (!res.ok) throw Error("Paris buildings unavailable");
  const bytes = await new Response(
    res.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  const vertices = device.createBuffer({
    size: bytes.byteLength,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(vertices, 0, bytes);
  return renderer(
    device,
    uniforms,
    eye,
    [{ buffer: vertices, count: bytes.byteLength / 8 }],
    false, shadowCode, compare,
  );
}

// The original Paris pack is in eighths of metres. Streamed meshes use
// floating point metres relative to the launch with the same camera axes.
export async function renderer(device, uniforms, eye, tiles, streamed, shadowCode, compare, bridgePaint=false, deckPhoto=null) {
  const module = device.createShaderModule({
    code: `
struct Camera {sun:vec4f,cam:vec4f,screen:vec4f,geo:vec4f,maps:array<vec4f,5>,options:vec4f,weather:array<vec4f,46>,forecast:vec4f,thermal:array<vec4f,4>,ceiling:vec4f}
@group(0) @binding(0) var<uniform> s:Camera;
${deckPhoto ? `@group(0) @binding(20) var deckImage:texture_2d<f32>;
@group(0) @binding(21) var deckSampler:sampler;` : ""}
${shadowCode}
${windowShader}
@vertex fn shadowVS(@builtin(instance_index) cascade:u32,@location(0) point:${streamed ? "vec4f" : "vec4i"})->@builtin(position) vec4f {
 // Fine crowns alias badly on the rotating 2.73 m shadow grid.
 // Keep the street-scale pass and leave buildings in both cascades.
 let kind=f32(point.w);
 if(cascade==0u && ((kind>=100. && kind<=102.) || (kind>=104. && kind<120.))){return vec4f(0.,0.,2.,1.);}
 let world=vec3f(point.xyz)*${streamed ? ".001" : ".000125"};
 let en=world.xy-s.options.zw;
 return sunClip(vec3f(dot(en,s.geo.xy),dot(en,vec2f(-s.geo.y,s.geo.x)),world.z),cascade==1u);
}
struct V { @builtin(position) pos:vec4f,@location(0) delta:vec3f,@location(1) @interpolate(flat) kind:f32,@location(2) crown:vec3f }
@vertex fn vs(@location(0) point:${streamed ? "vec4f" : "vec4i"})->V{
 var world=vec3f(point.xyz)*${streamed ? ".001" : ".000125"};
 var material=f32(point.w);
 ${streamed ? `// Keep the Wind Wand legible at reduced playback resolutions.
 if(material>=60. && material<72.){
   let angle=(material-60.)*.523598776;
   let pixel=length(world.xy-s.options.zw)*s.cam.z/s.screen.x;
   world+=vec3f(vec2f(cos(angle),sin(angle))*clamp(.95*pixel-.0001,0.,.00065),0.);
   material=47.;
 }` : ""}
 let en=world.xy-s.options.zw;
 let p=vec3f(dot(en,s.geo.xy),dot(en,vec2f(-s.geo.y,s.geo.x)),world.z-(${eye.toFixed(7)})-s.screen.w);
 let dir=vec2f(cos(s.cam.x),sin(s.cam.x));
 let a=dot(p.xy,dir);
 let z=a*cos(s.cam.y)+p.z*sin(s.cam.y);
 let lateral=dot(p.xy,vec2f(dir.y,-dir.x));
 let up=p.z*cos(s.cam.y)-a*sin(s.cam.y);
 let clip=vec4f(lateral*2./s.cam.z,up*2./s.cam.z*s.screen.x/s.screen.y,z-.0008,z);
 var crown=vec3f(0.);
 if(material>=104. && material<120.){
  let bits=u32((material-104.)*131072.);
  let enu=vec3f(vec3u(bits,bits>>5u,bits>>10u)&vec3u(31u))/15.5-1.;
  crown=vec3f(dot(enu.xy,s.geo.xy),dot(enu.xy,vec2f(-s.geo.y,s.geo.x)),enu.z);
  material=100.+f32(bits>>15u)/63.;
 }
 ${bridgePaint ? `// Interpolate transverse metres and longitudinal dash phase on
 // the existing triangles. Flat material carries the lane count.
 if(material>=128. && material<256.){
   // Approach faces use a negative longitudinal coordinate. The last
   // dash and edge paint taper into the lower-resolution aerial image.
   let approach=material>=192.;
   let bits=u32((material-select(128.,192.,approach))*65536.);
   let side=select(-1.,1.,(bits&1u)!=0u);
   crown=vec3f(side*f32(bits>>13u)*.02,select(1.,-1.,approach)*f32((bits>>1u)&1u),f32((bits>>4u)&511u)*.02);
   material=120.+f32((bits>>2u)&3u);
 }` : ""}
 return V(clip,p,material,crown);
}
fn foliageHash(v:vec3f)->f32{
 var p=fract(v*.1031);
 p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
fn leaves(p:vec3f)->f32{
 let i=floor(p);let f=fract(p);let t=f*f*(3.-2.*f);
 let a=mix(foliageHash(i),foliageHash(i+vec3f(1,0,0)),t.x);
 let b=mix(foliageHash(i+vec3f(0,1,0)),foliageHash(i+vec3f(1,1,0)),t.x);
 let c=mix(foliageHash(i+vec3f(0,0,1)),foliageHash(i+vec3f(1,0,1)),t.x);
 let d=mix(foliageHash(i+vec3f(0,1,1)),foliageHash(i+vec3f(1,1,1)),t.x);
 return mix(mix(a,b,t.y),mix(c,d,t.y),t.z);
}
${bridgePaint ? `// Box-filter the paint over the pixel footprint in road space.
fn paintCoverage(distance:f32,width:f32)->f32{
 let r=.5*width;
 return clamp((min(distance+r,.055)-max(distance-r,-.055))/width,0.,1.);
}` : ""}
@fragment fn fs(v:V)->@location(0) vec4f {
 var n=normalize(cross(dpdx(v.delta),dpdy(v.delta)));
 if(dot(n,v.delta)>0.){n=-n;}
 let day=.065+.935*smoothstep(-.105,.135,s.sun.z);
 let pos=vec3f(v.delta.xy,v.delta.z+${eye.toFixed(7)}+s.screen.w);
 if(v.kind>=100. && v.kind<102.){n=normalize(v.crown+vec3f(0.,0.,.00001));}

 let k=v.kind;
 let courseWidth=fwidth(pos.z*1389.);
 ${bridgePaint ? "let roadPixel=max(fwidth(v.crown.xy),vec2f(.0001));" : ""}
 ${deckPhoto ? `// Same east/north projection as the ground photograph. Compute
 // derivatives before branching so neighbouring materials cannot break LOD.
 let enDeck=s.options.zw+vec2f(dot(v.delta.xy,vec2f(s.geo.x,-s.geo.y)),dot(v.delta.xy,s.geo.yx));
 let deckMap=s.maps[4];
 let curve=s.ceiling.yzw;
 let north=enDeck.y;
 let deckUV=deckMap.xy+vec2f(enDeck.x,-north*(1.+north*(curve.x+north*(curve.y+north*curve.z))))*deckMap.zw;
 let deckDx=dpdx(deckUV);
 let deckDy=dpdy(deckUV);` : ""}
 let shade=fract(k*.618);
 var color=mix(vec3f(.43,.39,.34),vec3f(.82,.78,.69),shade);
 var reflection=vec3f(0.);
 if(k>=100. && k<=102.){
   let metres=(pos.xy+vec2f(dot(s.options.zw,s.geo.xy),dot(s.options.zw,vec2f(-s.geo.y,s.geo.x))))*1000.;
   let a=vec3f(metres,pos.z*1000.);
   let range=length(v.delta);
   let fine=1.-smoothstep(.07,.46,range);
   let clusters=leaves(a*.68)-.5;
   let sprigs=leaves(a*1.95)-.5;
   let fleck=foliageHash(floor(a*5.))-.5;
   let mottling=clusters+.72*sprigs+(.16+.23*fine)*fleck;
   let rim=1.-smoothstep(.02,.67,-dot(n,normalize(v.delta)));
   // Thin the edges more than the core. Keep the pattern fixed in the landscape.
   if(k<102. && mottling<-.42+.49*rim){discard;}
 let sun=max(0.,dot(n,s.sun.xyz))*smoothstep(0.,.16,s.sun.z)*citySun(pos,n);
   let detail=.68+.32*fine;
   let hue=fract(k);
   let leaf=select(mix(vec3f(.035,.09,.035),vec3f(.19,.28,.066),hue),mix(vec3f(.02,.061,.041),vec3f(.091,.167,.055),hue),k>=101.);
   color=select(leaf*clamp(1.+1.47*mottling*detail+.13*n.z,.25,2.),vec3f(.105,.059,.038),k==102.);
   // Allow diffuse light through the foliage instead of treating
   // overlapping solid crown meshes as fully opaque to the sun.
   let skySun=max(0.,dot(n,s.sun.xyz))*smoothstep(0.,.16,s.sun.z);
   let leafSun=mix(sun,skySun*(.71+.19*n.z),.88);
   // Defer tree lighting to the weather pass. Use normal half-float
   // bit patterns 0x0400..0x43ff for two 7-bit channels.
   let blue=round(clamp(color.b*4.,0.,1.)*127.);
   let direct=round(clamp(leafSun,0.,1.)*127.);
   return vec4f(-color.r-.001,color.g,-unpack2x16float(1024u+u32(blue)+128u*u32(direct)).x,length(v.delta));
 }
 let sun=max(0.,dot(n,s.sun.xyz))*smoothstep(0.,.16,s.sun.z)*citySun(pos,n);
 if(k==72. || k==73.){
   color=select(vec3f(.38,.44,.49),vec3f(.92),k==73.);
 ${bridgePaint ? `}else if(k>=121. && k<=123.){
   let x=abs(v.crown.x);
   let edge=v.crown.z-.0525;
   let lanes=k-120.;
   let centre=select(0.,v.crown.z/3.,lanes==3.);
   let fade=1.-smoothstep(.12,.82,-v.crown.y);
   let dash=clamp((.42-max(v.crown.y,-2.*v.crown.y))/roadPixel.y+.5,0.,1.);
   let edgeInk=paintCoverage(x-edge,roadPixel.x);
   let centreInk=select(0.,paintCoverage(x-centre,roadPixel.x)*dash,lanes>1.);
   let ink=fade*max(edgeInk,centreInk)*(1.-smoothstep(.55,1.75,roadPixel.x));
   color=mix(vec3f(.160,.170,.183),vec3f(.68,.67,.60),ink);
 ` : ""}
 }else if(k>=256.){
   let rgb=u32(k);
   let tint=vec3f(f32(rgb>>16u),f32((rgb>>8u)&255u),f32(rgb&255u))/255.;
   color=tint*tint;
 } else if(k>=49.){
  let course=pos.z*1389.;
  let seams=1.-smoothstep(.015,.11,fract(course));
  color=vec3f(.75,.52,.29)*(1.-.18*seams*(1.-smoothstep(.15,.65,courseWidth)));
  if(k==51.){color=vec3f(.96,.85,.65);}
  if(k==52.){color=vec3f(.36,.17,.09);}
  if(k>=53.){color=vec3f(.69,.46,.24)*(1.+.055*sin(pos.z*7300.));}
 }else if(k>=40.){
  // Sky Tower concrete, anodised aluminium, glazing and mast.
  color=vec3f(.67,.65,.60);
  if(k==41. || k==42.){
   let view=normalize(v.delta);
   let reflected=reflect(view,n);
   let sky=mix(vec3f(.035,.074,.086),vec3f(.39,.62,.83),smoothstep(-.16,.28,reflected.z));
   let glint=pow(clamp(dot(reflected,s.sun.xyz),0.,1.),64.)*sun;
   let glazing=k==42.;
   color=select(vec3f(.62,.66,.69),vec3f(.026,.085,.105),glazing);
   reflection=day*sky*select(.14,.57,glazing)+glint*vec3f(.85,.77,.63);
  }
  if(k==43.){color=vec3f(.073,.085,.098);}
  if(k==47.){color=vec3f(.84,.145,.068);}
  if(k==46.){color=vec3f(.72,.39,.27);}
  if(k==44.){color=vec3f(.92);}
  if(k==45.){color=vec3f(.88,.01,.008);reflection=vec3f(.7,.005,.002);}
 }else if(k>=30.){
  color=vec3f(.13,.14,.15);
  if(k==31.){color=vec3f(.38,.44,.49);}
  if(k==32.){color=vec3f(.52,.51,.47);}
  if(k==33.){color=vec3f(.88);}
 }else if(k>=20.){
  color=select(vec3f(.13,.086,.052),vec3f(.24,.17,.10),k>20.);
 }else if(k>=10.){
  color=mix(vec3f(.13,.16,.19),vec3f(.39,.40,.42),shade);
 }else{
  let z=v.delta.z+${eye.toFixed(7)}+s.screen.w;
  let axis=normalize(vec2f(n.y,-n.x));
  let line=dot(axis,v.delta.xy+vec2f(dot(s.options.zw,s.geo.xy),dot(s.options.zw,vec2f(-s.geo.y,s.geo.x))));
  // Paris uses its own nonnegative material codes.
  let bits=u32(max(0.,-1.-k));
  let seed=f32(bits&127u);
  let tier=f32((bits>>7u)&3u);
  let finish=(bits>>9u)&3u;
  let rgb=bits>>11u;
  let roll=fract(seed*.618034);
  let tone=fract(seed*.39173);
  let glass=finish==3u || (k<0. && finish==0u && rgb==0u && roll<.055+.18*tier);
  let brick=finish==2u || (k<0. && finish==0u && rgb==0u && roll>.68+.075*tier);
  if(k<0.){
   color=mix(vec3f(.21,.215,.23),vec3f(.82,.81,.76),tone);
   if(roll>.55){color*=vec3f(1.,.87,.69);}
   if(brick){color=mix(vec3f(.21,.072,.053),vec3f(.58,.29,.17),tone);}
   if(glass){color=mix(vec3f(.038,.068,.096),vec3f(.26,.44,.53),tone);}
   if(rgb!=0u){
    let srgb=vec3f(f32(rgb>>8u),f32((rgb>>4u)&15u),f32(rgb&15u))/15.;
    color=clamp(srgb*srgb,vec3f(.028),vec3f(.88));
   }
  }
  let grid=vec2f(line,z)*vec2f(280.+100.*roll,258.+58.*tone);
  let win=abs(fract(grid)-.5);
  let fade=smoothstep(.35,1.25,length(v.delta));
  if(glass){
   let pane=(1.-smoothstep(.40,.49,win.x))*(1.-smoothstep(.34,.47,win.y));
   let facing=clamp(dot(n,-normalize(v.delta)),0.,1.);
   let reflected=reflect(normalize(v.delta),n);
   let sky=mix(vec3f(.061,.085,.12),vec3f(.34,.52,.74),smoothstep(-.25,.32,reflected.z));
   let glint=pow(max(0.,dot(reflected,s.sun.xyz)),80.)*sun;
   reflection=(day*sky*(.33+.54*pow(1.-facing,3.))+vec3f(.72,.62,.46)*glint)*mix(pane,.68,fade);
   color*=mix(.48,1.,mix(pane,.68,fade));
  }else{
   let window=(1.-smoothstep(.14,.22,win.x))*(1.-smoothstep(.19,.31,win.y));
   color*=1.-mix(.74*window,.17,fade);
  }
  reflection+=rooms(grid,seed,glass,length(v.delta));
 }
   ${deckPhoto ? `// Include the unmarked asphalt end strips (road = 0x66696d).
   if(s.geo.z>1.5 && deckMap.z>0. && ((k>=121. && k<=123.) || k==6711661.)){
     let margin=.5-max(abs(deckUV.x-.5),abs(deckUV.y-.5));
     if(margin>0.){
       let tile=textureSampleGrad(deckImage,deckSampler,deckUV,deckDx,deckDy);
       let asphalt=vec3f(.004)+.72*pow(tile.rgb,vec3f(1.65));
       let weight=tile.a*smoothstep(.01,.14,margin);
       color=mix(color,asphalt,weight);
       // Negative red and green mark a deck for the same weather
       // lighting as the road. Reuse the leaf packing for blue and sun.
       let blue=round(clamp(color.b,0.,1.)*127.);
       let direct=round(clamp(sun,0.,1.)*127.);
       return vec4f(-color.r-.001,-color.g-.001,-unpack2x16float(1024u+u32(blue)+128u*u32(direct)).x,length(v.delta));
     }
   }` : ""}
 if((k>=40. && k<54.) || k==72. || k==73.){
   reflection+=landmarkLight(k,pos,n,color,length(v.delta));
 }
 return vec4f(reflection+color*(day*vec3f(.24,.28,.36)*(.66+.34*n.z)+sun*vec3f(.8,.68,.5)),length(v.delta)*select(1.,-1.,${streamed} && k>=10. && k<20.));
}`,
  });
  const buffers = [{
    arrayStride: streamed ? 16 : 8,
    attributes: [{
      shaderLocation: 0,
      offset: 0,
      format: streamed ? "float32x4" : "sint16x4",
    }],
  }];
  const shadowPipe = await device.createRenderPipelineAsync({
    layout: "auto",
    vertex: { module, entryPoint: "shadowVS", buffers },
    depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
  });
  const shadowGroup = device.createBindGroup({
    layout: shadowPipe.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniforms } }],
  });
  const shadow = device.createTexture({
    size: [2048, 3584], format: "depth24plus",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  }).createView();
  const pipe = await device.createRenderPipelineAsync({
    layout: "auto",
    vertex: {
      module,
      entryPoint: "vs",
      buffers,
    },
    fragment: {
      module,
      entryPoint: "fs",
      targets: [{ format: "rgba16float" }],
    },
    depthStencil: {
      format: "depth24plus",
      depthWriteEnabled: true,
      depthCompare: "less",
    },
  });
  const group = device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniforms } },
      { binding: 18, resource: shadow },
      { binding: 19, resource: compare },
      ...(deckPhoto ? [{binding:20,resource:deckPhoto.view},{binding:21,resource:deckPhoto.sampler}] : []),
    ],
  });
  let depth, texture, view;
  function draw(pass, pipe, bindings, cascade=0) {
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bindings);
    for (const { buffer, count, ranges } of tiles.values()) {
      if(!count)continue;
      pass.setVertexBuffer(0, buffer);
      let start = 0;
      if (ranges) {
        for (const part of ranges) {
          if (!tiles.has(part.key)) continue;
          if (part.first > start) pass.draw(part.first-start, 1, start, cascade);
          start = part.first + part.count;
        }
      }
      if (start < count) pass.draw(count-start, 1, start, cascade);
    }
  }
  const reuse=nightSurfaceCache();
  // The atlas is projected from the sun. Camera yaw, pitch, zoom and
  // output dimensions only affect the colour pass.
  let previousSun = null;
  const atlasTiles = [];
  function unchangedAtlas(key) {
    if (!key) { previousSun = null; atlasTiles.length = 0; return false; }
    let same = key === previousSun, i = 0;
    function check(value) {
      if (atlasTiles[i] !== value) same = false;
      atlasTiles[i++] = value;
    }
    for (const tile of tiles.values()) {
      check(tile.buffer); check(tile.count); check(tile.revision); check(tile.ranges);
      if (tile.ranges) for (const part of tile.ranges) check(tiles.has(part.key));
    }
    if (i !== atlasTiles.length) same = false;
    atlasTiles.length = i;
    previousSun = key;
    return same;
  }
  function render(cmd, w, h, daylight, nightKey, sunKey) {
    if(reuse(nightKey,tiles))return view;
    const reused = unchangedAtlas(daylight ? sunKey : null);
    if (daylight && !reused) {
      const pass = cmd.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: shadow, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store",
        },
      });
      // firstInstance selects the matching projection in shadowVS.
      pass.setViewport(0,0,2048,2048,0,1);
      draw(pass, shadowPipe, shadowGroup);
      pass.setViewport(0,2048,1536,1536,0,1);
      draw(pass, shadowPipe, shadowGroup, 1);
      pass.end();
    }
    if (texture?.width !== w || texture?.height !== h) {
      texture?.destroy();
      depth?.destroy();
      const size = [w, h];
      depth = device.createTexture({
        format: "depth24plus",
        size,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
      texture = device.createTexture({
        format: "rgba16float",
        size,
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      view = texture.createView();
    }
    const pass = cmd.beginRenderPass({
      colorAttachments: [
        { view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
      ],
      depthStencilAttachment: {
        view: depth.createView(),
        depthClearValue: 1,
        depthLoadOp: "clear",
        depthStoreOp: "discard",
      },
    });
    draw(pass, pipe, group);
    pass.end();
    return view;
  }
  return Object.assign(render, { shadow });
}
