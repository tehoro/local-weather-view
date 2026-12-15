// IGN BD TOPO, December 2026. Rasterize the nearest city surface into
// linear colour and ray distance. The weather pass integrates up to it.
export async function paris(device, uniforms, eye) {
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
    false,
  );
}

// The original Paris pack is in eighths of metres. Streamed meshes use
// floating point metres relative to the launch with the same camera axes.
export async function renderer(device, uniforms, eye, tiles, streamed) {
  const module = device.createShaderModule({
    code: `
struct Camera {sun:vec4f,cam:vec4f,screen:vec4f,geo:vec4f,maps:array<vec4f,3>,options:vec4f}
@group(0) @binding(0) var<uniform> s:Camera;
struct V { @builtin(position) pos:vec4f,@location(0) delta:vec3f,@location(1) @interpolate(flat) kind:f32 }
@vertex fn vs(@location(0) point:${streamed ? "vec4f" : "vec4i"})->V{
 let world=vec3f(point.xyz)*${streamed ? ".001" : ".000125"};
 let en=world.xy-s.options.zw;
 let p=vec3f(dot(en,s.geo.xy),dot(en,vec2f(-s.geo.y,s.geo.x)),world.z-(${eye.toFixed(7)})-s.screen.w);
 let dir=vec2f(cos(s.cam.x),sin(s.cam.x));
 let a=dot(p.xy,dir);
 let z=a*cos(s.cam.y)+p.z*sin(s.cam.y);
 let lateral=dot(p.xy,vec2f(dir.y,-dir.x));
 let up=p.z*cos(s.cam.y)-a*sin(s.cam.y);
 let clip=vec4f(lateral*2./s.cam.z,up*2./s.cam.z*s.screen.x/s.screen.y,z-.0008,z);
 return V(clip,p,f32(point.w));
}
@fragment fn fs(v:V)->@location(0) vec4f {
 var n=normalize(cross(dpdx(v.delta),dpdy(v.delta)));
 if(dot(n,v.delta)>0.){n=-n;}
 let day=.065+.935*smoothstep(-.105,.135,s.sun.z);
 let sun=max(0.,dot(n,s.sun.xyz))*smoothstep(0.,.16,s.sun.z);
 let k=v.kind;
 let shade=fract(k*.618);
 var color=mix(vec3f(.43,.35,.26),vec3f(.82,.72,.58),shade);
 if(k>=20.){
  color=select(vec3f(.13,.086,.052),vec3f(.24,.17,.10),k>20.);
 }else if(k>=10.){
  color=mix(vec3f(.13,.16,.19),vec3f(.39,.40,.42),shade);
 }else{
  let z=v.delta.z+${eye.toFixed(7)}+s.screen.w;
  let axis=normalize(vec2f(n.y,-n.x));
  let line=dot(axis,v.delta.xy+vec2f(dot(s.options.zw,s.geo.xy),dot(s.options.zw,vec2f(-s.geo.y,s.geo.x))));
  let win=abs(fract(vec2f(line,z)*vec2f(305.,310.))-.5);
  let window=(1.-smoothstep(.16,.24,win.x))*(1.-smoothstep(.21,.33,win.y));
  color*=1.-mix(.74*window,.19,smoothstep(.38,1.1,length(v.delta)));
 }
 return vec4f(color*(day*vec3f(.24,.28,.36)*(.66+.34*n.z)+sun*vec3f(.8,.68,.5)),length(v.delta)*select(1.,-1.,${streamed} && k>=10. && k<20.));
}`,
  });
  const pipe = await device.createRenderPipelineAsync({
    layout: "auto",
    vertex: {
      module,
      entryPoint: "vs",
      buffers: [
        {
          arrayStride: streamed ? 16 : 8,
          attributes: [
            {
              shaderLocation: 0,
              offset: 0,
              format: streamed ? "float32x4" : "sint16x4",
            },
          ],
        },
      ],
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
    entries: [{ binding: 0, resource: { buffer: uniforms } }],
  });
  let depth, texture, view;
  return (cmd, w, h) => {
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
    pass.setPipeline(pipe);
    pass.setBindGroup(0, group);
    for (const { buffer, count } of tiles.values()) {
      pass.setVertexBuffer(0, buffer);
      pass.draw(count);
    }
    pass.end();
    return view;
  };
}
