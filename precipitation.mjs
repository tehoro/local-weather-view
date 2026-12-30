// Scott's distribution of actual snowflake diameters, Zhang et al. (2013),
// Table 2 and Appendix A, https://doi.org/10.5194/acp-13-10005-2013.
// Mass in g/m³, rate in mm/h water equivalent, diameter in mm.
// Camera weighting, optical spread and local extinction are display estimates.
export function estimateSnow(solid, temperature, altitude, rows, index, fraction, weight=1) {
  const mass = Number.isFinite(solid) ? Math.max(0, solid) : 0;
  const airborne = (mass / 0.37) ** (1 / 0.94);
  const a = rows?.[index]?.[4], b = rows?.[index + 1]?.[4];
  const surface = Number.isFinite(a)
    ? Math.max(0, a + snowUnit(fraction) * ((Number.isFinite(b) ? b : a) - a))
    : 0;
  // A surface interval may include a shower that has already passed.
  // Require airborne snow and taper the adjustment with height and warmth.
  const known = Number.isFinite(temperature);
  const phase = known ? 1 - snowFade((temperature - 1) / 3) : 1;
  const nearGround = known ? 1 - snowFade((altitude - 75) / 325) : 0;
  const support = snowFade(mass / 0.008);
  const rate = phase * (airborne + 0.85 * weight * nearGround * support * Math.max(0, surface - airborne));
  if (rate < 0.001)
    return {rate: 0, far: 0, near: 0, extra: 0, beta: 1, gain: 1, cut: 1, nearTail: 1};

  const beta = 2.072 * (0.37 * rate ** 0.94) ** -0.33;
  const n = 50000 / beta;
  // Integrate projected diameters >= 1 px from 0.5 to 5 m in an 82°,
  // 1920 × 936 reference view. Keep this independent of adaptive resolution.
  // Each metre of depth adds 0.906 mm per pixel and area scales with depth².
  const c = 0.905507 * beta;
  const integral = z => Math.exp(-c*z) * (2 + 2*c*z + (c*z)**2) / c**3;
  const count = 1.47354 * n * (integral(0.5) - integral(5));
  // About 4% of each cube falls within the visible part of its sphere.
  // Split the size distribution between the 16 m and 3 m particle volumes.
  const far = Math.round(120000 * Math.tanh(count / 0.04 / 120000));
  const cut = Math.max(0.96, Math.log(4096 * n / Math.max(1, far)) / beta);
  const nearTail = Math.exp(-beta * (cut - 0.95));
  const small = n * Math.exp(-0.95 * beta) * (1 - nearTail);
  const near = Math.round(3200 * Math.tanh(27 * small / 3200));
  const gain = Math.min(1.5, 1 + 0.15 * Math.log1p(count / 4800));
  // Extra local extinction in km⁻¹ after subtracting the existing snow term.
  const extra = Math.min(3, Math.max(0, 1.65 * rate ** 0.85 - 3 * mass));
  return {rate, far, near, extra, beta, cut, nearTail, gain};
}

function snowUnit(x) { return Math.max(0, Math.min(1, x)); }
function snowFade(x) {
  const t = snowUnit(x);
  return t*t*(3 - 2*t);
}

export function makeFlakes(dev, fmt, layer, cv, cameraWeather, snowAppearance, state) {
  const context = layer.getContext("webgpu");
  context.configure({ device: dev, format: fmt, alphaMode: "premultiplied" });
  const code = `
 struct Inputs{cam:vec4f,wind:vec4f,size:vec4f,shift:vec4f,snow:vec4f,rain:vec4f}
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
   let id=i-u32(u.size.w);
   let bin=id/262144u;
   let slot=id%262144u;
   let rainSeed=select(bin*65536u+slot,524288u+id,slot>=65536u);
   let r=select(select(i,i-u32(u.size.z)+150000u,nearLens),rainSeed+160000u,drop)*31u;
   let seed=vec3f(rand(r),rand(r+1u),rand(r+2u));
   // Slow the foreground display while keeping the model wind bearing.
   let t=u.wind.z;
   let phase=6.283185*rand(r+3u);
   let spin=6.283185*rand(r+17u);
   let freq=.55+.61*rand(r+19u);
   let speed=select(.026+.035*rand(r+4u),.62,drop);
   let wind=u.wind.xy*speed;
   var diameter=1.;
   var fall=.085+.095*rand(r+5u);
   if(drop){
     let edges=array<f32,8>(.55,.75,1.,1.35,1.8,2.5,3.5,6.);
     let k=min(6u,(i-u32(u.size.w))/262144u);
     diameter=mix(edges[k],edges[k+1u],rand(r+6u));
     // Atlas terminal velocity, slowed with the wind for the preview.
     fall=.62*(9.65-10.3*exp(-.6*diameter));
   }
   let sweep=vec2f(sin(t*.42+seed.y*4.),cos(t*.53+seed.x*3.))*.084;
   let drift=vec2f(sin(freq*t+phase),cos(.87*freq*t+spin))*(.065+.075*rand(r+26u));
   let swirl=vec2f(cos(1.93*freq*t+spin),sin(1.57*freq*t+phase))*.025;
   let lift=.044*sin(t*freq+spin)+.016*cos(t*1.72*freq+phase);
   let wobble=select(1.,.06,drop);
   let p=(fract(seed+vec3f(u.shift.xy*speed+wobble*(sweep+drift+swirl),wobble*lift-select(u.cam.w,t,drop)*fall)/span)-.5)*span;
   let dir=vec2f(cos(u.cam.x),sin(u.cam.x));
   let forward=dot(dir,p.xy);
   let depth=forward*cos(u.cam.y)+p.z*sin(u.cam.y);
   if(drop && (depth<=.16 || dot(p,p)>=.2401*span*span)){
     return Vertex(vec4f(2.,2.,0.,1.),vec2f(0.),0.);
   }
   let pos=vec2f(dot(p.xy,vec2f(dir.y,-dir.x)),p.z*cos(u.cam.y)-forward*sin(u.cam.y));
   let corner=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[j];
   let scale=2./(max(.15,depth)*u.cam.z);
   // Work in units of frame width, independent of the terrain render target.
   let focus=1.-smoothstep(.32,1.7,depth);
   let size=select(rand(r+6u),smoothstep(.5,2.,diameter),drop);
   // Only the largest flakes get the dendritic aggregation boost.
   let factor=u.shift.z*(1.+u.shift.w*smoothstep(.90,1.,size));
   var physical=(.0012+.0053*size*size)*factor;
   let balanced=u.snow.x>0. && !drop;
   if(balanced){
     // Conditional exponential diameter, bounded in the foreground to
     // avoid sampling the same size class twice. Keep flake identities.
     let lower=select(u.snow.y,.95,nearLens);
     let tail=select(0.,u.snow.w,nearLens);
     let diameter=lower-log(max(.0001,1.-size*(1.-tail)))/u.snow.x;
     physical=.001*min(10.,diameter*(1.+u.shift.w*smoothstep(.9,1.,size)));
   }
   let projected=physical*scale*.5;
   let blur=.0048*focus/max(.32,depth);
   var radius=select(min(.022,sqrt(projected*projected+blur*blur+.00000175*factor)),min(.0015,.00035+.00033*scale),drop);
   let closeGain=select(0.,(1.-smoothstep(.65,2.45,depth))*(.14+.86*smoothstep(.65,1.65,diameter)),drop);
   if(drop){radius=min(.004,.00051+.00044*diameter*scale+.0011*focus);radius=min(.0062,radius*(1.+.83*closeGain));}
   if(balanced){
     // Slight optical spread for the fine core, without inflating its mass.
     radius=min(.022,sqrt(projected*projected+blur*blur+.00000064)*u.snow.z);
   }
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
     offset=corner+along*dot(corner,along)*min(21.,length(travel)*scale*(.00115+.0011*size)/radius);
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
   var alpha=select(min(1.,factor/(1.+.06*max(0.,depth)*(1.-min(1.,factor)))),.19,drop)*fade*smoothstep(.16,.45,depth)*(.56+.41*rand(r+9u))*(1.-.56*focus);
   if(balanced){
      let resolved=smoothstep(.00012,.00060,projected);
      alpha=fade*smoothstep(.16,.45,depth)*(.58+.39*rand(r+9u))*(1.-.60*focus)*mix(.33,1.,resolved);
   }
   if(drop){alpha*=1.04+.60*size+.22*u.rain.x;}
   if(closeGain>0.){alpha=min(.64,alpha*(1.+1.35*closeGain));}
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
    size: 96,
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
      spectrum,amount,
      rain, rate,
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

    const distant = spectrum?.far ?? Math.min(
      120000,
      Math.round(390000 * amount * appearance.count),
    );
    const nearby = spectrum?.near ?? Math.round(3200 * Math.sqrt(distant / 120000));
    const bins = rainBins(rain, rate, altitude);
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
        spectrum?.beta ?? 0, spectrum?.cut ?? 0, spectrum?.gain ?? 1, spectrum?.nearTail ?? 0,
        Math.min(1, Math.sqrt(rain * 3.6)), 0, 0, 0,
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
    if (distant + nearby) pass.draw(3, distant + nearby);
    // Fixed instance ranges keep the drops in each size band stable.
    for (let k = 0; k < bins.length; k++) {
      if (bins[k]) pass.draw(3, bins[k], 0, distant + nearby + k * 262144);
    }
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

// Marshall–Palmer, D in mm and R in mm/h. Infer equivalent rate from
// airborne mass where the surface interval is unrepresentative.
export function rainBins(mass,surface,agl) {
 if(!Number.isFinite(mass) || mass<.0003)return [];
 const airborne=4.1*(mass/(8*Math.PI))**.25;
 const w=Number.isFinite(surface) && surface>0 ? .75*(1-snowFade((agl-60)/300)):0;
 const slope=4.1/(airborne**(1-w)*(w ? Math.min(150,surface) : 1)**(.21*w));
 // Illustrative subset in 7 m cube, with soft GPU budget for downpours.
 const edges=[.55,.75,1,1.35,1.8,2.5,3.5,6];
 const n=8000/slope;
 const total=n*(Math.exp(-slope*.55)-Math.exp(-slope*6));
 const scale=60000*Math.tanh(82*total/60000)/total*snowFade(mass/.025);
 return edges.slice(1).map((d,i)=>3*Math.round(scale*n*(Math.exp(-slope*edges[i])-Math.exp(-slope*d))));
}

// Visual lower bound only. A fraction of the liquid mass flux at 5 m/s.
// Hour totals are not instantaneous measurements. Preserve stronger samples.
export function nearRain(raw,rate,agl,temp,snow,solid){
  if(![raw,rate,agl,temp,snow,solid].every(Number.isFinite) ||
     raw<0 || rate<=0 || agl<0 || agl>=500 || temp<=0) return raw;
  const fade=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
  const fraction=fade((rate-.03)/.17)*fade(temp/3)*
    (1-fade((agl-100)/400))*(1-fade(snow/Math.max(.05,rate)))*
    (1-fade(solid/.01));
  const minimum=Math.min(.3,rate/18*.60);
  return raw+fraction*Math.max(0,minimum-raw);
}
