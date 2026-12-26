// The same URL contract works from a GitHub project path or an Explore tab.
export const scene =
  typeof bundle === "undefined"
    ? (globalThis.localPack ?? archive())
    : bundle.scene;
function archive() {
  return {
    place: "Zermatt",
    target: "Matterhorn",
    modelHeights: [1737, 3670],
    defaultHour: 1,
    id: "zermatt",
    base: 1605,
    eye: 1609,
    lat: 46.0195,
    lon: 7.7484,
    bearing: 235.37672,
    pitch: 14.324,
    fov: 43,
    model: "icon-ch1",
    run: "2026-12-13T00:00:00Z",
    zone: "Europe/Zurich",
    times: Array.from({ length: 11 }, (_, i) =>
      new Date(Date.UTC(2026, 11, 13, 7 + i)).toISOString().replace(".000", ""),
    ),
  };
}
export function readView(url, pack = scene) {
  const p = new URL(url).searchParams;
  function num(k, f, min, max) {
    if (!p.has(k)) return f;
    const v = Number(p.get(k));
    if (!p.get(k).trim() || !Number.isFinite(v) || v < min || v > max)
      throw Error("Invalid " + k);
    return v;
  }
  if (
    p.has("lat") !== p.has("lon") ||
    Math.abs(num("lat", pack.lat, -90, 90) - pack.lat) > 0.00001 ||
    Math.abs(num("lon", pack.lon, -180, 180) - pack.lon) > 0.00001
  )
    throw Error("This file covers only " + pack.place + ".");
  if (p.has("model") && ![pack.model, "auto"].includes(p.get("model")))
    throw Error("This example uses ICON-CH1.");
  if (p.has("run") && p.get("run") !== pack.run)
    throw Error("Requested run is unavailable in this archived example.");
  const i = p.has("time")
    ? pack.times.indexOf(p.get("time"))
    : pack.defaultHour;
  if (i < 0) throw Error("That forecast hour is unavailable in this view.");
  return {
    h: i,
    az: num("bearing", pack.bearing, 0, 360) % 360,
    pitch: num("pitch", pack.pitch, -89, pack.global&&p.has("eclipse")?90:77),
    fov: num("fov", pack.fov, pack.global&&p.has("eclipse")?1:16, 95),
  };
}
export function shareURL(url, { az, pitch, fov, h }, pack = scene) {
  const link = new URL(url);
  link.hash = "";
  link.search = new URLSearchParams({
    lat: pack.lat,
    lon: pack.lon,
    model: pack.model,
    run: pack.run,
    time: pack.times[h],
    bearing: az.toFixed(4),
    pitch: pitch.toFixed(3),
    fov: fov.toFixed(2),
  });
  return link.href;
}

// Direct beam at cloud height. Integrate along a straight ray through spherical
// exponential layers, once per height per frame. All distances are km.
export function sunlight(z, mu, aerosol=null) {
  const radius = 6371,
    r = radius + z;
  const limb = Math.sqrt(z * (2 * radius + z)) / r;
  const visible = Math.max(0, Math.min(1, 0.5 + (mu + limb) / 0.0093));
  if (!visible) return [0, 0, 0];
  const projection = r * mu;
  const ds =
    (Math.sqrt(projection ** 2 + (70 - z) * (2 * radius + 70 + z)) -
      projection) /
    48;
  let airColumn = 0,
    aerosolColumn = 0;
  for (let i = 0; i < 48; i++) {
    // Shorter intervals near the observer resolve shallow aerosol layers.
    const width = aerosol?.levels ? ds * (2*i+1) / 48 : ds;
    const t = aerosol?.levels ? ds * (i*i+i+.5)/48 : (i + 0.5) * ds;
    const height = Math.max(
      0,
      Math.sqrt(r * r + t * (2 * projection + t)) - radius,
    );
    airColumn += Math.exp(-height / 8) * width;
    aerosolColumn += aerosol?.levels
      ? profileExtinction(aerosol.levels, height) * width / Math.max(.0001, aerosol.tau[1])
      : aerosol
      ? Math.exp(-Math.max(0,height-aerosol.ground)/aerosol.scale)*ds/aerosol.scale
      : Math.exp(-height / 1.3) * ds;
  }
  // Approximate Rayleigh and a fixed, clear aerosol profile. Preserve
  // overhead white balance by referencing a vertical sea-level path.
  return [650, 550, 450].map((nm, i) => {
    const ratio = 550 / nm;
    return (
      visible *
      [1, 0.976, 0.92][i] *
      Math.exp(
        -0.012 * ratio ** 4 * (airColumn - 8) -
          (aerosol ? aerosol.tau[i]*aerosolColumn : 0.018 * ratio ** 1.3 * (aerosolColumn - 1.3)),
      )
    );
  });
}

// Integrate the two hourly wind components continuously in forecast time.
// Use only a small fraction of the true displacement and limit fast winds.
export function textureDrift(profile, bearing, index, f, hours = 1) {
  const offsets = [];
  const a = Math.sin((bearing * Math.PI) / 180),
    b = Math.cos((bearing * Math.PI) / 180);
  for (let layer = 0; layer < 3; layer++) {
    let x = 0,
      y = 0;
    if (profile) {
      let previous;
      for (let j = 0; j <= index + (f > 0 ? 1 : 0); j++) {
        const n = 3 + 6 * j + 2 * layer,
          u = profile[n],
          v = profile[n + 1];
        const factor = (0.028 * hours) / Math.hypot(1, u / 14, v / 14);
        const velocity = [(u * a + v * b) * factor, (-u * b + v * a) * factor];
        if (j) {
          const dt = j <= index ? 1 : f;
          x += dt * (previous[0] + 0.5 * dt * (velocity[0] - previous[0]));
          y += dt * (previous[1] + 0.5 * dt * (velocity[1] - previous[1]));
        }
        previous = velocity;
      }
    }
    offsets.push(x, y, profile?.[layer] ?? [2, 5, 9][layer], 0);
  }
  // The shader interpolates offsets vertically, so independent accumulated
  // translations shear a single noise field indefinitely. Keep the mid-level
  // motion and smoothly bound the differential displacement by layer spacing.
  // smoothstep has a maximum slope of 1.5, giving at most 0.18 km/km.
  for (const i of [0, 8]) {
    const limit = 0.12 * Math.abs(offsets[i + 2] - offsets[6]);
    const dx = offsets[i] - offsets[4], dy = offsets[i + 1] - offsets[5];
    const factor = limit ? limit / Math.hypot(limit, dx, dy) : 0;
    offsets[i] = offsets[4] + dx * factor;
    offsets[i + 1] = offsets[5] + dy * factor;
  }
  return offsets;
}

// Accumulate forecast minutes continuously across model samples. Carry the
// final animation frame's overshoot into the next interval.
export function playbackClock(minutes, fraction = 0) {
  let last,
    progress = minutes * fraction;
  return {
    start(now) {
      last = now;
    },
    advance(now, secondsPerHour) {
      progress += (Math.max(0, now - last) * 60) / (1000 * secondsPerHour);
      last = Math.max(now, last);
      if (progress < minutes) return progress / minutes;
      progress -= minutes;
      return 1;
    },
  };
}

// Flight offsets stay relative to the launch bearing even after turning.
export function cameraCoordinates({ lat, lon, bearing }, { x, y }) {
  const rad = Math.PI / 180;
  const a = Math.sin(bearing * rad), b = Math.cos(bearing * rad);
  const longitude = lon + (x * a - y * b) / (111320 * Math.cos(lat * rad));
  return {
    lat: lat + (x * b + y * a) / 111160,
    lon: longitude > 180 ? longitude - 360 : longitude < -180 ? longitude + 360 : longitude,
  };
}

export function photoPlace(scene, flight) {
  if (Math.hypot(flight.x, flight.y) < 1 && scene.place.trim() &&
      !/^map point$/i.test(scene.place.trim())) return scene.place;
  return coordinateLabel(scene, flight);
}

export function coordinateLabel(scene, flight) {
  const { lat, lon } = cameraCoordinates(scene, flight);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return scene.place;
  return Math.abs(lat).toFixed(3) + "° " + (lat < 0 ? "S" : "N") + ", " +
    Math.abs(lon).toFixed(3) + "° " + (lon < 0 ? "W" : "E");
}

// Grid axes point along and left of the starting bearing. Keep the eye
// inside the full-resolution part of the regional fallback on every flight.
export function flightPosition(patch, x, y, region = {x:0, y:0, limit:16000}) {
  const bound = (v,c) => Number.isFinite(v)
    ? Math.max(-region.limit, c-16000, Math.min(region.limit, c+16000, v)) : 0;
  const a = bound(x,region.x), b = bound(y,region.y);
  const grid = gridPoint(patch, a, b);
  if (patch?.dx > 0.01) grid.margin = -1;
  return { x: a, y: b, edge: a !== x || b !== y, ...grid };
}
function gridPoint(patch, x, y) {
  const {
    width,
    height,
    dx,
    x: ox,
    y: oy,
  } = patch ?? { width: 6144, height: 4096, dx: 0.0025, x: 2048, y: 2048 };
  const cell = dx * 1000,
    col = ox + x / cell,
    row = oy + y / cell;
  return {
    col,
    row,
    width,
    margin: Math.min(col, row, width - 1 - col, height - 1 - row) * cell,
  };
}

// Match the order and 150 m smoothstep in ray.wgsl to keep the eye above
// the same surface during a download, at seams and after a texture swap.
export function surfaceOffset(pos, base, regional, original, detail, center = {x:0,y:0}) {
  if (!pos.x && !pos.y && pos.margin > 0) return 0;
  if (pos.margin >= 150) return flightGround(original, pos);
  const blend = (grid, bits, below, offset = 0) => {
    if (grid.margin <= 0) return below;
    const t = Math.min(1, grid.margin / 150);
    return below + (flightGround(bits, grid) + offset - below) * t * t * (3 - 2 * t);
  };
  let z =
    flightGround(regional, {
      width: 2048,
      col: 1024 + (pos.x-center.x) / 18,
      row: 1024 + (pos.y-center.y) / 18,
    }) - base;
  if (detail) z = blend(gridPoint(detail.patch, pos.x, pos.y), detail.bits, z, detail.base - base);
  return blend(pos, original, z);
}

// A centred cosine window preserves constant grades without lag on climbs.
// Sample the existing DEM along the travel vector. Only the camera path is
// filtered; the height readout and clearance still use the actual ground.
const taps = 32;
const weights = Array.from({length:taps}, (_,i) => (1+Math.cos(i*Math.PI/taps))/2);
export function followProfile(ground, x, y, dx, dy, eye, target) {
  const distance = Math.hypot(dx,dy);
  if (!distance) return eye;
  const radius = Math.min(64, Math.max(10, target * .65));
  const scale = radius / (distance*taps);
  const sx = dx*scale, sy = dy*scale;
  function mean(a,b) {
    let sum = ground(a,b);
    for (let i=1; i<taps; i++) {
      sum += weights[i]*(ground(a+i*sx,b+i*sy) + ground(a-i*sx,b-i*sy));
    }
    return sum/taps;
  }
  // Carry any initial offset through a turn or a DEM change, then ease it
  // out by distance, independently of frame rate. Never feed it into target.
  const residual = eye - mean(x,y) - target;
  let next = target + mean(x+dx,y+dy) + residual*Math.exp(-distance/(radius*.36));
  // Retain the existing two-metre ground floor even on long frames.
  const steps = Math.ceil(distance);
  for (let i=1; i<=steps; i++)
    next = Math.max(next, ground(x+dx*i/steps,y+dy*i/steps)+2);
  return next;
}

export function flightDelta(angle, right, forward) {
  return [
    forward * Math.cos(angle) + right * Math.sin(angle),
    forward * Math.sin(angle) - right * Math.cos(angle),
  ];
}

// Convert metres and cloud samples to positive IEEE half floats.
const halfFloat = new Float32Array(1),
  halfWord = new Uint32Array(halfFloat.buffer);
export function half(v) {
  if (v < 0.00006103515625) return Math.round(v * 16777216);
  halfFloat[0] = v;
  return ((halfWord[0] + 4096) >>> 13) - 114688;
}

// Signed half-float kilometres keep the most precision near zero. Centre
// each streamed patch on its own terrain, even after a long climb or descent.
export function encodeFlightDetail(patch, samples) {
  const base = samples[(patch.height >> 1) * patch.width + (patch.width >> 1)];
  return { patch, base, bits: encodeDetail(samples, base) };
}

// The original patch uses its launch elevation.
export function encodeDetail(samples, base) {
  const bits = new Uint16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] - base;
    bits[i] = half(Math.abs(v) / 1000) | (v < 0 ? 32768 : 0);
  }
  return bits;
}

// Match the GPU's filtered r16float elevation, including Zermatt's finer centre.
export function flightGround(bits, { col, row, width }) {
  const i = Math.floor(row) * width + Math.floor(col);
  const metres = (j) => {
    const h = bits[j],
      exp = (h >> 10) & 31;
    return (
      (h & 32768 ? -1000 : 1000) *
      ((h & 1023) + (exp ? 1024 : 0)) *
      2 ** (Math.max(1, exp) - 25)
    );
  };
  const u = col % 1,
    v = row % 1;
  const line = (j) => metres(j) * (1 - u) + metres(j + 1) * u;
  return line(i) * (1 - v) + line(i + width) * v;
}

// Use native model cells for the surface series, independent of the 1 km
// resampling used for the volume. Do not extrapolate beyond model coverage.
export function surfaceCell(cells, flight, km) {
  let best = null,
    limit = (0.94 * km) ** 2;
  for (const c of cells) {
    const d = (flight.x / 1000 - c.x) ** 2 + (flight.y / 1000 - c.y) ** 2;
    if (d < limit) {
      best = c;
      limit = d;
    }
  }
  return best;
}

// Keep the two precipitation channels across the forecast flight area.
export const forecastRadius = 28;
// Distances in metres on the same axes as the launch DEM. Integer km
// translations preserve the 1 km sample lattice across overlapping volumes.
export function weatherDistance(pos, center) {
  return Math.max(Math.abs(pos.x-center.x), Math.abs(pos.y-center.y));
}
export function weatherTarget(pos, center) {
  if (weatherDistance(pos,center) < 14000) return null;
  const snap = n => Math.round(n/1000)*1000 || 0;
  return {x:snap(pos.x), y:snap(pos.y)};
}
const side = 2 * forecastRadius + 1;
// The same log encoding and vertical coordinates are used by ray.wgsl.
const densityTable = Float32Array.from(
  { length: 256 },
  (_, n) => Math.expm1(n / 20) / 1e4,
);
export function particleField(raw) {
  const data = new Uint8Array(side * side * 121 * 2);
  let j = 0;
  for (let z = 0; z <= 120; z++)
    for (let y = 32 - forecastRadius; y <= 32 + forecastRadius; y++) {
      let i = (z * 64 + y) * 64 + 32 - forecastRadius;
      for (let x = 0; x < side; x++, i++) {
        data[j++] = raw[i * 2 + 1];
        data[j++] = raw[254 * 4096 + i];
      }
    }
  return data;
}

// The hosted rolling cache already owns these encoded planes. Keep the
// compact legacy representation for stand-alone and alternate layouts.
export function particleView(raw) {
  return raw.length===375*4096 ? {volume:raw} : particleField(raw);
}

export function sampleParticles(field, x, y, z) {
  if (
    !field ||
    z < 0 ||
    z >= 16000 ||
    Math.max(Math.abs(x), Math.abs(y)) > forecastRadius * 1000
  )
    return [0, 0];
  const u = forecastRadius + x / 1000,
    v = forecastRadius + y / 1000,
    w = z <= 8000 ? z / 100 : 80 + (z - 8000) / 200;
  const a = Math.min(side-2, Math.floor(u)),
    b = Math.min(side-2, Math.floor(v)),
    c = Math.floor(w);
  const result = [0, 0];
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const idx = 2 * ((c + k) * side * side + (b + j) * side + a + i);
        const weight =
          (i ? u - a : 1 - u + a) *
          (j ? v - b : 1 - v + b) *
          (k ? w - c : 1 - w + c);
        const raw = field.volume;
        const offset = 32 - forecastRadius;
        const cell = (c+k)*4096 + (offset+b+j)*64 + offset+a+i;
        result[0] += weight * densityTable[raw ? raw[2*cell+1] : field[idx]];
        result[1] += weight * densityTable[raw ? raw[254*4096+cell] : field[idx+1]];
      }
  return result;
}

// Interpolate earth-relative components, not compass angles. The three
// archived wind levels are in km MSL. WRF supplies heights for each step.
export function particleWind(series, index, z, ground) {
  const row = series?.rows[index];
  if (!row) return [0, 0];
  let u = row[1],
    v = row[2],
    h = ground + 10;
  const profile = series.windProfile;
  if (!profile) return z <= h ? [u, v] : [0, 0];
  for (let j = 0; j < 3; j++) {
    const top = 1000 * (series.heights?.[index]?.[j] ?? profile[j]);
    const n = 3 + index * 6 + j * 2;
    if (top <= h || !Number.isFinite(top + profile[n] + profile[n + 1]))
      continue;
    const f = Math.max(0, Math.min(1, (z - h) / (top - h)));
    u += f * (profile[n] - u);
    v += f * (profile[n + 1] - v);
    if (z <= top) break;
    h = top;
  }
  return [u, v];
}

// Heights are metres MSL. Anchor the 2 m field to the model's own terrain,
// including where the detailed DEM places the camera below model ground.
export function airTemperature(profile, cell, z) {
  if (!cell || !profile) return null;
  const { slot } = cell;
  let h = cell.z + 2,
    t = profile.surface[slot];
  if (!Number.isFinite(t)) return null;
  const start = slot * profile.count;
  for (let i = start; i < start + profile.count; i++) {
    const top = profile.heights[i],
      code = profile.codes[i];
    if (top <= h || code === 255) continue;
    const value = code * 0.5 - 75;
    if (z <= top)
      return {
        value: t + (value - t) * Math.max(0, (z - h) / (top - h)),
        estimated: false,
      };
    h = top;
    t = value;
  }
  // Stop extending the archive lapse rate at the standard tropopause.
  return {
    value: t - 0.0065 * Math.max(0, Math.min(z, 11000) - h),
    estimated: true,
  };
}

export function flightTemperature(a, b, f, cell, z) {
  const t = airTemperature(a, cell, z);
  if (!f || !t) return t;
  const next = airTemperature(b, cell, z);
  if (!next) return null;
  return {
    value: t.value + f * (next.value - t.value),
    estimated: t.estimated || next.estimated,
  };
}

// Display heuristic only. The solid field can include graupel and traces
// of melting precipitation. Keep the raw mass available in the diagnostics.
export function flakeAmount(solid, temperature) {
  const amount = solid * 3.6;
  if (!Number.isFinite(temperature) || temperature <= 1) return amount;
  if (temperature >= 5) return 0;
  const t = (5 - temperature) / 4;
  return amount * t * t * (3 - 2 * t);
}

// WSM-style size scaling at fixed mass density. Reference content and the
// optional large-aggregate tail around -15 C are appearance heuristics.
export function snowAppearance(t, solid) {
  if (!Number.isFinite(t) || !(solid > 0))
    return { scale: 1, clusters: 0, fall: 1, count: 1 };
  const scale =
    Math.exp(0.03 * Math.max(-40, Math.min(0, t))) *
    Math.max(0.55, Math.min(1.35, (solid / 0.2) ** 0.25));
  return {
    scale,
    clusters: 0.4 * Math.exp(-(((t + 15) / 3) ** 2)),
    fall: 0.65 + 0.35 * scale,
    count: 1 / Math.max(0.35, scale),
  };
}

// CAMS 0.4 degree grid. Tiles include their east and south interpolation edges.
export function camsPoint(lat,lon){
  const x=((lon%360+360)%360)/.4, y=Math.max(0,Math.min(449.999999,(90-lat)/.4));
  return {tile:Math.floor(x/25)+"_"+Math.floor(y/25),x:x%25,y:y%25};
}
// Profiles use 33 half-kilometre samples from sea level through 16 km.
export function profileExtinction(levels, height) {
  const h = Math.max(0,height*2);
  if (h>=32) return levels[32]*Math.exp((32-h)*.5);
  const i = Math.floor(h);
  return levels[i]+(levels[i+1]-levels[i])*(h-i);
}
export function camsValues(data,{x,y},hour,profile=false){
  const count=profile ? 33 : 4;
  if(data.length!==21*26*26*count || !(hour>=0 && hour<=60))return null;
  const t=hour/3,k=Math.min(19,Math.floor(t)),i=Math.floor(x),j=Math.floor(y);
  const mix=(a,b,f)=>a+(b-a)*f;
  return Array.from({length:count},(_,c)=>{
    const point=(h,r,col)=>{
      const v=data[((h*26+r)*26+col)*count+c];
      return profile ? Math.expm1(v/20)*.001 : Math.expm1(v/8192);
    };
    const row=(h,r)=>mix(point(h,r,i),point(h,r,i+1),x-i);
    const plane=h=>mix(row(h,j),row(h,j+1),y-j);
    // Some CAMS runs initialise extinction to zero across the whole globe.
    // Hold the first valid estimate for those first three hours only.
    const left=plane(k),right=plane(k+1);
    if(!profile && c===3 && k===0 && left===0)return right;
    return mix(left,right,t-k);
  });
}
export function aerosolProfile([red,green,blue,ext],ground,levels){
  if(levels) return {tau:[red,green,blue], levels};
  // A single exponential conserves column optical depth. Bound the inferred
  // depth where smoke aloft or sharp inversions make the ratio extreme.
  const scale=Math.min(4,Math.max(.15,green/Math.max(.0001,ext)));
  return {tau:[red,green,blue],ground,scale};
}
export function camsSampler(refresh, replay, remember){
  const root="https://lwv-fields.neilgordon.workers.dev/cams/";
  const cache=new Map();
  function read(path){
    let entry=cache.get(path);
    if(entry && entry.expires>Date.now())return entry;
    entry={expires:Infinity,status:"Loading CAMS…"};
    cache.set(path,entry);
    if(cache.size>12)cache.delete([...cache.keys()].find(k=>k!=="latest.json"));
    const response=replay ? Promise.resolve(path==="latest.json" ?
      Response.json({version:1,runs:replay.meta.cams,profiles:replay.meta.camsProfiles}) :
      replay.files.has(path)?new Response(replay.files.get(path)):Response.error()) :
      fetch(root+path,{signal:AbortSignal.timeout(15000)});
    response.then(async r=>{
      if(!r.ok)throw Error("CAMS unavailable");
      if(path==="latest.json"){
        const meta=await r.json();
        if(meta.version!==1 || !Array.isArray(meta.runs))throw Error("CAMS version");
        entry.profiles=meta.profiles ?? [];
        // Totals arrive first. Prefer a complete forecast valid at this
        // time, keeping extinction and optical depth from the same run.
        const complete=run=>entry.profiles.includes(run);
        entry.value=[...meta.runs].sort((a,b)=>complete(b)-complete(a));
        remember?.(entry.value,entry.profiles);
        entry.expires=Date.now()+(complete(meta.runs[0]) ? 1800000 : 300000);
      }else{
        const bytes=await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
        const profile=path.includes("/2/");
        const data=profile ? new Uint8Array(bytes) : new Uint16Array(bytes);
        if(data.length!==21*26*26*(profile ? 33 : 4))throw Error("CAMS tile length");
        entry.value=data;
      }
    }).catch(()=>{entry.expires=Date.now()+60000;entry.status="CAMS unavailable · fixed haze";}).finally(refresh);
    return entry;
  }
  return (lat,lon,when,origin)=>{
    const index=read("latest.json");
    if(!index.value)return index;
    const point=camsPoint(lat,lon);
    let fallback;
    for(const run of index.value){
      const start=Date.UTC(+run.slice(0,4),+run.slice(4,6)-1,+run.slice(6,8),+run.slice(8));
      const hour=(when-start)/3600000;
      if(start>origin || hour<0 || hour>60)continue;
      const entry=read(run+"/tiles/"+point.tile+".bin");
      const profile=index.profiles.includes(run) ? read(run+"/2/"+point.tile+".bin") : null;
      if(!entry.value){
        if(entry.status.startsWith("Loading"))return entry;
        fallback ??= entry;
        continue;
      }
      // Do not flash a dense surface estimate while the profile is loading.
      if(profile && !profile.value && profile.status.startsWith("Loading"))return profile;
      const levels=profile?.value ? camsValues(profile.value,point,hour,true) : null;
      const values=camsValues(entry.value,point,hour);
      const result={values,levels,status:"AOD 550 nm "+values[1].toFixed(3)+(levels?" · vertical profile":" · estimated profile")+" · "+new Date(start).toISOString().slice(5,13).replace("T"," ")+" UTC"};
      if(levels || !profile)return result;
      fallback=result;
    }
    return fallback ?? {status:"Outside CAMS forecast · fixed haze"};
  };
}
