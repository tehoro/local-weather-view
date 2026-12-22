export function makeFlakes(dev, fmt, layer, cv, cameraWeather, snowAppearance, state) {
  const context = layer.getContext("webgpu");
  context.configure({ device: dev, format: fmt, alphaMode: "premultiplied" });
  const code = `
 struct Inputs{cam:vec4f,wind:vec4f,size:vec4f,shift:vec4f}
 @group(0) @binding(0) var<uniform> u:Inputs;
 struct Vertex{@builtin(position) clip:vec4f,@location(0) xy:vec2f,@location(1) alpha:f32}
 fn rand(a:u32)->f32{
   var x=a*1664525u+1013904223u;x^=x>>16u;x*=2246822519u;x^=x>>13u;
   return f32(x)/4294967296.;
 }
 @vertex fn vs(@builtin(vertex_index) j:u32,@builtin(instance_index) i:u32)->Vertex{
   // A second, compact volume keeps some particles within arm's reach.
   let drop=i>=u32(u.size.w);
   let nearLens=i>=u32(u.size.z) && !drop;
   let span=select(select(16.,3.,nearLens),7.,drop);
   let r=select(select(i,i-u32(u.size.z)+150000u,nearLens),i-u32(u.size.w)+160000u,drop)*31u;
   let seed=vec3f(rand(r),rand(r+1u),rand(r+2u));
   // Slow the foreground display while keeping the model wind bearing.
   let t=u.wind.z;
   let phase=6.283185*rand(r+3u);
   let spin=6.283185*rand(r+17u);
   let freq=.55+.61*rand(r+19u);
   let speed=select(.026+.035*rand(r+4u),.19,drop);
   let wind=u.wind.xy*speed;
   let fall=select(.085+.095*rand(r+5u),.94+.65*rand(r+5u),drop);
   let sweep=vec2f(sin(t*.42+seed.y*4.),cos(t*.53+seed.x*3.))*.084;
   let drift=vec2f(sin(freq*t+phase),cos(.87*freq*t+spin))*(.065+.075*rand(r+26u));
   let swirl=vec2f(cos(1.93*freq*t+spin),sin(1.57*freq*t+phase))*.025;
   let lift=.044*sin(t*freq+spin)+.016*cos(t*1.72*freq+phase);
   let wobble=select(1.,.06,drop);
   let p=(fract(seed+vec3f(u.shift.xy*speed+wobble*(sweep+drift+swirl),wobble*lift-select(u.cam.w,t,drop)*fall)/span)-.5)*span;
   let dir=vec2f(cos(u.cam.x),sin(u.cam.x));
   let forward=dot(dir,p.xy);
   let depth=forward*cos(u.cam.y)+p.z*sin(u.cam.y);
   let pos=vec2f(dot(p.xy,vec2f(dir.y,-dir.x)),p.z*cos(u.cam.y)-forward*sin(u.cam.y));
   let corner=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[j];
   let scale=2./(max(.15,depth)*u.cam.z);
   // Work in units of frame width, independent of the terrain render target.
   let focus=1.-smoothstep(.32,1.7,depth);
   let size=rand(r+6u);
   // Only the largest flakes get the dendritic aggregation boost.
   let factor=u.shift.z*(1.+u.shift.w*smoothstep(.90,1.,size));
   let physical=(.0012+.0053*size*size)*factor;
   let projected=physical*scale*.5;
   let blur=.0048*focus/max(.32,depth);
   let radius=select(min(.022,sqrt(projected*projected+blur*blur+.00000175*factor)),min(.0015,.00035+.00033*scale),drop);
   let angle=spin+t*freq;
   let axis=vec2f(cos(angle),sin(angle));
   let shape=vec2f(1.,mix(.63+.32*rand(r+8u),1.,focus));
   var offset=mat2x2f(axis,vec2f(-axis.y,axis.x))*(corner*shape);
   // A short virtual exposure stretches near flakes along their projected motion.
   if(drop){
     // Short camera exposure, projected along the drop's motion.
     let vf=dot(wind,dir);
     let vd=vf*cos(u.cam.y)-fall*sin(u.cam.y);
     let velocity=vec2f(dot(wind,vec2f(dir.y,-dir.x)),-fall*cos(u.cam.y)-vf*sin(u.cam.y));
     let travel=velocity-pos*(vd/max(.15,depth));
     let along=travel/max(.00001,length(travel));
     offset=corner+along*dot(corner,along)*min(14.,length(travel)*scale*.002/radius);
   }else if(depth>.16 && depth<2. && abs(pos.x)<depth*u.cam.z && abs(pos.y)<depth*u.cam.z){
     let driftSpeed=freq*(.065+.075*rand(r+26u))*vec2f(cos(freq*t+phase),-.87*sin(.87*freq*t+spin));
     let velocity=wind+driftSpeed+.084*vec2f(.42*cos(t*.42+seed.y*4.),-.53*sin(t*.53+seed.x*3.))
       +.025*freq*vec2f(-1.93*sin(1.93*freq*t+spin),1.57*cos(1.57*freq*t+phase));
     let vz=-fall*u.wind.w+freq*(.044*cos(t*freq+spin)-.02752*sin(t*1.72*freq+phase));
     let vf=dot(velocity,dir);
     let vdepth=vf*cos(u.cam.y)+vz*sin(u.cam.y);
     let vpos=vec2f(dot(velocity,vec2f(dir.y,-dir.x)),vz*cos(u.cam.y)-vf*sin(u.cam.y));
     let travel=(vpos-pos*(vdepth/depth))*scale*.005;
     let along=travel/max(length(travel),.000001);
     let stretch=min(.65,length(travel)/radius)*(1.-smoothstep(1.,2.,depth));
     offset+=along*dot(offset,along)*stretch;
   }
   let aspect=u.size.x/u.size.y;
   let clip=(pos*scale+offset*radius*2.)*vec2f(1.,aspect);
   let fade=1.-smoothstep(.25*span,.49*span,length(p));
   let alpha=select(min(1.,factor/(1.+.06*max(0.,depth)*(1.-min(1.,factor)))),.19,drop)*fade*smoothstep(.16,.45,depth)*(.56+.41*rand(r+9u))*(1.-.56*focus);
   return Vertex(vec4f(clip,0.,1.),corner,alpha);
 }
 @fragment fn fs(in:Vertex)->@location(0) vec4f {
   let a=in.alpha*(1.-smoothstep(.05,1.,length(in.xy)));
   return vec4f(vec3f(.89,.95,1.)*a,a);
 }`;
  const mod = dev.createShaderModule({ code });
  const blend = {
    srcFactor: "one",
    dstFactor: "one-minus-src-alpha",
    operation: "add",
  };
  const pipeline = dev.createRenderPipeline({
    layout: "auto",
    vertex: { module: mod, entryPoint: "vs" },
    fragment: {
      module: mod,
      entryPoint: "fs",
      targets: [{ format: fmt, blend: { color: blend, alpha: blend } }],
    },
  });
  const buffer = dev.createBuffer({
    size: 64,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const group = dev.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer } }],
  });
  let last = 0,
    time = 0,
    token = 0;
  let settling = 0;
  let shiftX = 0,
    shiftY = 0;
  function tick(now, target) {
    const {ready,show,air,scene,groundOffset,altitude,busy,captureFrame,failed,paused,movieDelta,home,az,deg,pitch,fov} = state();
    token = 0;
    const {
      amount,
      rain,
      x: east,
      y: north,
      solid,
      temperature,
    } = cameraWeather();
    const appearance = snowAppearance(temperature?.value, solid);
    if (
      !ready ||
      !show ||
      !air ||
      (amount < 0.001 && rain < 0.0003) ||
      scene.base + groundOffset + altitude >= 16000 ||
      (busy && !captureFrame) ||
      failed
    ) {
      layer.hidden = true;
      last = 0;
      return;
    }
    layer.hidden = false;
    // Adaptive varies the ray-traced width. Flakes stay at
    // display resolution throughout a gesture, including the final refinement.
    const w = target
      ? target.width
      : Math.min(
          2048,
          Math.max(1, Math.round(cv.clientWidth * devicePixelRatio)),
        );
    const height = target
      ? target.height
      : Math.max(
          1,
          Math.round((w * cv.clientHeight) / Math.max(1, cv.clientWidth)),
        );
    if (!target && (layer.width !== w || layer.height !== height)) {
      layer.width = w;
      layer.height = height;
    }
    if (!paused) {
      const dt = movieDelta ?? Math.min(0.08, (now - last) / 1000);
      time += dt;
      // Integrate speed so flying through a thermal gradient never moves
      // already visible flakes retroactively. Rain keeps its own clock.
      settling += dt * appearance.fall;
      shiftX += dt * east;
      shiftY += dt * north;
    }
    last = now;

    const distant = Math.min(
      120000,
      Math.round(390000 * amount * appearance.count),
    );
    const nearby = Math.round(3200 * Math.sqrt(distant / 120000));
    const drops = Math.min(30000, Math.round(rain * 95000));
    dev.queue.writeBuffer(
      buffer,
      0,
      new Float32Array([
        (home - az) * deg,
        pitch * deg,
        2 * Math.tan((fov * deg) / 2),
        settling,
        east,
        north,
        time,
        appearance.fall,
        w,
        height,
        distant,
        distant + nearby,
        shiftX,
        shiftY,
        appearance.scale,
        appearance.clusters,
      ]),
    );
    const cmd = dev.createCommandEncoder();
    const pass = cmd.beginRenderPass({
      colorAttachments: [
        {
          view: (target || context.getCurrentTexture()).createView(),
          loadOp: target ? "load" : "clear",
          clearValue: [0, 0, 0, 0],
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.draw(3, distant + nearby + drops);
    pass.end();
    dev.queue.submit([cmd.finish()]);
    if (!paused && !captureFrame) token = requestAnimationFrame(tick);
  }
  return (immediate = false, target) => {
    if (immediate === true) {
      if (token) cancelAnimationFrame(token);
      tick(performance.now(), target);
    } else if (!token) token = requestAnimationFrame(tick);
  };
}
