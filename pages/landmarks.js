// Invert the two projections used by terrain.js. All coordinates below are
// in km along and left of the launch bearing, with z above mean sea level.
const rad = Math.PI / 180;
export function position(scene, lat, lon) {
  const a = scene.lat * rad,
    b = lat * rad;
  const d = ((lon - scene.lon + 540) % 360) - 180;
  let e = d * 111.32 * Math.cos(a),
    n = (lat - scene.lat) * 111.16;
  const s = Math.sin(scene.bearing * rad),
    c = Math.cos(scene.bearing * rad);
  const edge = Math.max(Math.abs(e * s + n * c), Math.abs(n * s - e * c));
  if (edge > 16) {
    const x = Math.cos(b) * Math.sin(d * rad);
    const y =
      Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d * rad);
    const r = Math.hypot(x, y);
    const scale = (6371 * Math.asin(r)) / r;
    const t = Math.min(1, (edge - 16) / 2);
    e += (x * scale - e) * t;
    n += (y * scale - n) * t;
  }
  return { x: e * s + n * c, y: n * s - e * c };
}

// One sightline per candidate. Reuse the renderer's actual DEM, curvature,
// animated cloud field and interpolated forecast textures.
const shader = `
@group(0) @binding(20) var<storage, read_write> sites:array<vec4f>;
@compute @workgroup_size(64)
fn sight(@builtin(global_invocation_id) id:vec3u) {
 let i=id.x;
 if(i>=arrayLength(&sites)){return;}
 let xy=sites[i].xy;
 let allowance=select(.00018,.00045,sites[i].w<2.);
 let delta=xy-s.flight.xy;
 let range=length(delta);
 let z=height(xy)-dot(delta,delta)/12742.;
 sites[i]=vec4f(xy,z,100.);
 if(range>horizonRange() || range<.08){return;}
 let eye=vec3f(s.flight.xy,eyeHeight+s.screen.w);
 let ray=vec3f(delta,z-eye.z);
 let distance=length(ray);
 let dir=ray/distance;
 var depth=0.;
 var t=.004;
 for(var j=0;j<1200;j++){
   if(t>=distance){break;}
   let p=eye+t*dir;
   let gap=p.z+dot(p.xy-eye.xy,p.xy-eye.xy)/12742.-height(p.xy);
   // Allow for DEM rounding at the summit and subpixel ridgelines.
   if(gap < -.002-allowance*t){depth=100.;break;}
   let step=min(distance-t,min(.2,.008+t*.006));
   if(s.sun.w>0. && t<30. && p.z<16. && weatherEdge(p)<31.5){
     let samplePoint=p+.5*step*dir;
     let q=volume(samplePoint).x;
     if(q>.00001){
       depth+=step*cloudExtinction(samplePoint,q,cloudWarp(samplePoint),drift(samplePoint.z));
       if(depth>4.){break;}
     }
   }
   t+=step;
 }
 sites[i].w=depth;
}`;

// Fetch only the cells intersecting the flight area plus the distant horizon.
export function labelTiles({lat,lon}) {
  const reach = 1.7;
  const span = Math.asin(Math.sin(reach*rad)/Math.cos(lat*rad))/rad;
  const keys = [];
  for(let y=Math.floor((lat+90-reach)/5);y<=Math.floor((lat+90+reach)/5);y++)
    for(let x=Math.floor((lon+180-span)/5);x<=Math.floor((lon+180+span)/5);x++)
      keys.push(y+"_"+((x+72)%72));
  return keys;
}

async function world(scene) {
  const root="world-labels/";
  const index=new Set(await (await fetch(root+"index.json")).json());
  const tiles=await Promise.all(labelTiles(scene).filter(k=>index.has(k)).map(async key=>{
    const res=await fetch(root+key+".bin");
    if(!res.ok) throw Error("Missing label tile "+key);
    return new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).json();
  }));
  const points=[];
  for(const rows of tiles) for(const [name,lat,lon,kind,score] of rows){
    const {x,y}=position(scene,lat,lon);
    const d=Math.hypot(x,y), peak=!!kind;
    if(d<=(peak?183:85)) points.push({name,x,y,d,peak,score});
  }
  return [true,false].flatMap(peak=>{
    const sorted=points.filter(p=>p.peak===peak).sort((a,b)=>b.score-a.score);
    return shortlist(sorted.map((p,rank)=>({...p,rank:rank+7})),peak);
  });
}

// Reserve candidates around the full compass even when most high peaks
// or populous places lie in just one direction.
export function shortlist(points,peak) {
  const counts=new Uint32Array(24);
  return points.filter(p=>{
    const sector=Math.floor((Math.atan2(p.y,p.x)/Math.PI+1)*12)%24;
    return counts[sector]++ < (peak?46:15) || p.d<25;
  });
}

async function candidates(scene) {
  const region =
    scene.lat >= -49 && scene.lat <= -33 && scene.lon >= 165
      ? "nz"
      : scene.lat >= 42 && scene.lat <= 50.52 && scene.lon >= -.84 && scene.lon <= 17.72
        ? "eu"
        : null;
  if(!region) {
    try { return await world(scene); }
    catch(error) { console.warn("Using town catalogue", error); }
  }
  async function nearby(file, peak) {
    const response = await fetch(file);
    if (!response.ok) throw Error("Cannot load " + file);
    const points = [];
    for (const [order, [name, lat, lon, rank=order]] of (await response.json()).entries()) {
      if (
        Math.abs(lat - scene.lat) > 1.7 ||
        Math.abs(((lon - scene.lon + 540) % 360) - 180) > 25
      )
        continue;
      const { x, y } = position(scene, lat, lon);
      const d = Math.hypot(x, y);
      if (d > (peak ? 183 : 85)) continue;
      points.push({ name, x, y, peak, rank, d });
    }
    return shortlist(points,peak);
  }
  const [peaks, towns] = await Promise.all([
    region ? nearby("peaks-" + region + ".json", true) : [],
    region ? nearby("towns-"+region+".json", false).catch(() => nearby("towns.json", false)) : nearby("towns.json", false),
  ]);
  const local=[];
  if(Math.abs(scene.lat-46.49)<.11 && Math.abs(scene.lon-6.24)<.15){
    try{
      const r=await fetch("./marchissy-names.json");
      if(r.ok)for(const [name,lat,lon] of await r.json())
        local.push({...position(scene,lat,lon),name,rank:3,local:true});
    }catch{ /* Normal place names still work offline. */ }
  }
  return [...peaks, ...towns, ...local];
}

export function project(point, view) {
  const { x, y, z, turn, pitch, fov, w, h } = view;
  const dx = point.x - x,
    dy = point.y - y,
    dz = point.z - z;
  const forward = dx * Math.cos(turn) + dy * Math.sin(turn);
  const depth = forward * Math.cos(pitch) + dz * Math.sin(pitch);
  if (depth <= 0) return null;
  const scale = w / (2 * Math.tan(fov / 2) * depth);
  return {
    x: w / 2 + scale * (dx * Math.sin(turn) - dy * Math.cos(turn)),
    y: h / 2 + scale * (forward * Math.sin(pitch) - dz * Math.cos(pitch)),
  };
}

export function layout(points, view, previous, exclusions) {
  const { w, h } = view;
  const limit = Math.min(6, Math.max(2, Math.floor(w / 175)));
  const choices = [];
  for (const p of points) {
    if (!p.visible) continue;
    const screen = project(p, view);
    if (!screen) continue;
    const { x, y } = screen,
      half = p.width / 2;
    const retained = previous.has(p);
    const margin = retained ? 4 : 18;
    if (
      x < half + margin ||
      x > w - half - margin ||
      y < margin + 32 ||
      y > h - margin
    )
      continue;
    const d = Math.hypot(p.x - view.x, p.y - view.y);
    if(p.local && d>1.4)continue;
    const priority =
      (p.peak ? 1.3 : 0) +
      (p.rank < 7 ? 5 : 0) -
      Math.log1p(p.rank) * 0.38 -
      Math.log1p(d) * 1.2 +
      (retained ? 2.5 : 0);
    choices.push({ p, x, y, priority, half, retained });
  }
  choices.sort((a, b) => b.priority - a.priority);
  // Give one visible settlement a chance in mountain country. Keep the
  // collision, occlusion and retention rules for both kinds of label.
  const town = choices.find(item=>!item.p.peak);
  if (town && town.p.score !== undefined) {
    town.priority += 2.8;
    choices.sort((a,b)=>b.priority-a.priority);
  }
  const result = new Map();
  for (const item of choices) {
    const { x, y, p, half, retained } = item;
    const gap = retained ? 8 : 20;
    if (
      exclusions.some(
        (r) =>
          x + half > r.left - gap &&
          x - half < r.right + gap &&
          y > r.top - gap &&
          y - 35 < r.bottom + gap,
      )
    )
      continue;
    if (
      [...result.values()].some(
        (l) =>
          p.name === l.p.name ||
          (Math.abs(y - l.y) < 36 + gap &&
            Math.abs(x - l.x) < half + l.half + gap),
      )
    )
      continue;
    result.set(p, item);
    if (result.size === limit) break;
  }
  return result;
}

// sight() uses height(), which also reads canopyMap and grove on the
// NZ terrain pipelines. Only those pipelines supply bindings 22 and 23.
const sightBindings = new Set([0, 1, 2, 3, 4, 5, 6, 9, 14, 15, 22, 23]);
export function sightEntries(entries, data) {
  return [
    ...entries.filter(({ binding }) => sightBindings.has(binding)),
    { binding: 20, resource: { buffer: data } },
  ];
}

export async function landmarks(dev, scene, source, constants, onFailure) {
  const points = await candidates(scene);
  if (!points.length) return () => {};
  const pipeline = await dev.createComputePipelineAsync({
    layout: "auto",
    compute: {
      module: dev.createShaderModule({ code: source + shader }),
      entryPoint: "sight",
      constants,
    },
  });
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = "600 12px system-ui";
  const input = new Float32Array(points.length * 4);
  points.forEach((p, i) => {
    input.set([p.x, p.y], 4 * i);
    p.width = Math.ceil(measure.measureText(p.name).width) + 20;
  });
  const size = input.byteLength;
  const data = dev.createBuffer({
    size,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_SRC |
      GPUBufferUsage.COPY_DST,
  });
  dev.queue.writeBuffer(data, 0, input);
  const read = dev.createBuffer({
    size,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  const layer = document.getElementById("landmarks");
  let active = new Map(),
    latest,
    checking = false,
    last = -Infinity,
    timer;
  let avoid,until=0;
  const refresh=()=>{until=0};
  for(const key of ["resize","pointerup","toggle","orientationchange"])addEventListener(key,refresh,true);
  function paint() {
    if (layer.hidden) return;
    if(performance.now()>=until){
      until=performance.now()+180;
      avoid = [
      ...document.querySelectorAll(
        "#top .orb,#titleBlock,.flightBar,.flightDeck,#strip,#transport,#met[open],#buildingCredit,#aerialCredit,#linzCredit",
      ),
    ]
      .filter((el) => el.getClientRects().length)
      .map((el) => el.getBoundingClientRect());
    }
    const next = layout(points, latest.view, active, avoid);
    for (const [p, item] of active) if (!next.has(p)) item.el.remove();
    for (const [p, item] of next) {
      const el = (item.el =
        active.get(p)?.el || document.createElement("span"));
      if (!el.isConnected) {
        el.textContent = p.name;
        el.className = p.peak ? "summit" : "town";
        layer.append(el);
      }
      el.style.transform =
        "translate(" +
        Math.round(item.x) +
        "px," +
        Math.round(item.y) +
        "px) translate(-50%,-100%)";
    }
    active = next;
  }
  async function check() {
    timer = null;
    if (checking || layer.hidden) return;
    checking = true;
    last = performance.now();
    let scope=false;
    try {
      dev.pushErrorScope("validation");
      scope=true;
      const entries = sightEntries(latest.entries, data);
      const group = dev.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries,
      });
      const cmd = dev.createCommandEncoder();
      const pass = cmd.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil(points.length / 64));
      pass.end();
      cmd.copyBufferToBuffer(data, 0, read, 0, size);
      dev.queue.submit([cmd.finish()]);
      scope=false;
      const invalid=await dev.popErrorScope();
      if(invalid)throw invalid;
      await read.mapAsync(GPUMapMode.READ);
      const values = new Float32Array(read.getMappedRange());
      points.forEach((p, i) => {
        p.z = values[4 * i + 2];
        // Separate thresholds stop a thin cloud edge toggling a name.
        // Distant ridges already have less contrast through atmospheric haze.
        const distance = Math.hypot(p.x - latest.view.x, p.y - latest.view.y);
        const limit = Math.max(0.42, 1.15 - distance * 0.013);
        p.visible = values[4 * i + 3] < limit * (p.visible ? 1.5 : 1);
      });
      read.unmap();
      paint();
    } catch(error) {
      if(scope)await dev.popErrorScope();
      if(read.mapState==="mapped")read.unmap();
      latest.pending=false;
      layer.replaceChildren();
      data.destroy();read.destroy();
      onFailure(error);
    } finally {
      checking = false;
      if (latest.pending) schedule();
    }
  }
  function schedule() {
    if (!checking && !timer)
      timer = setTimeout(
        () => {
          latest.pending = false;
          check().catch(console.warn);
        },
        Math.max(0, 180 - (performance.now() - last)),
      );
  }
  return (view, entries) => {
    latest = { view, entries, pending: true };
    paint();
    schedule();
  };
}
