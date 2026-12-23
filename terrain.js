// Mapterhorn Terrarium WebP. Sample only tiles intersecting the visible DEMs.
const rad = Math.PI / 180;
// Only the flight worker retains decoded tiles (1 MiB each).
let firstBuild=false;
const recent = new Map(), offshore=new Set();
async function tile(z, x, y) {
  const count=2**z;
  x=((x%count)+count)%count;
  if(y<0 || y>=count) return new Float32Array(512*512);
  const key = z + "/" + x + "/" + y;
  if(offshore.has(key))return new Float32Array(512*512);
  if (recent.has(key)) {
    const value = recent.get(key);
    recent.delete(key);
    recent.set(key, value);
    return value;
  }
  const r = await fetch(
    "https://tiles.mapterhorn.com/" + z + "/" + x + "/" + y + ".webp",
    { signal: AbortSignal.timeout(10000) },
  );
  // Offshore Mapterhorn tiles may be absent. Keep the rest of the horizon.
  if (r.status === 404 && z<=11){offshore.add(key);return new Float32Array(512*512)}
  if (!r.ok) throw Object.assign(Error("Elevation unavailable"), {status:r.status});
  const img = await createImageBitmap(await r.blob(), {
    colorSpaceConversion: "none",
  });
  const canvas = new OffscreenCanvas(512, 512),
    ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  img.close();
  const pixels = ctx.getImageData(0, 0, 512, 512).data;
  const values = new Float32Array(512 * 512);
  for (let i = 0; i < values.length; i++)
    values[i] =
      pixels[i * 4] * 256 + pixels[i * 4 + 1] + pixels[i * 4 + 2] / 256 - 32768;
  if (typeof document === "undefined" && !firstBuild) {
    recent.set(key, values);
    if (recent.size > 24) recent.delete(recent.keys().next().value);
  }
  return values;
}
// Follow great-circle bearings beyond the near terrain. Leave longitude
// unwrapped so interpolation through the antimeridian remains continuous.
export function destination(lat,lon,east,north) {
  const d=Math.hypot(east,north)/6371;
  if(!d)return [lat,lon];
  const a=lat*rad, scale=Math.sin(d)/(6371*d);
  const y=Math.sin(a)*Math.cos(d)+Math.cos(a)*north*scale;
  const x=Math.atan2(east*scale,Math.cos(a)*Math.cos(d)-Math.sin(a)*north*scale);
  return [Math.asin(y)/rad,lon+x/rad];
}

// Interpolate the projection across 16-cell blocks. Both fetching and
// sampling use the same projected bounds, including at high latitudes.
function projection(p,m,patch,a,b,keys) {
  const {width,height,x,y,dx}=patch, stride=width/16+1;
  const nodes=[];
  for(let i=0;i<=height;i+=16)for(let j=0;j<=width;j+=16){
    const u=(j-x)*dx,v=(i-y)*dx;
    const [lat,lon]=destination(p.lat,p.lon,u*a-v*b,u*b+v*a);
    const px=m*(.5+lon/360)-.5, py=m*(.5-Math.asinh(Math.tan(lat*rad))/(2*Math.PI))-.5;
    nodes.push([px,py]);
    if(i && j){
      const n=nodes.length-1;
      const corners=[nodes[n],nodes[n-1],nodes[n-stride],nodes[n-stride-1]];
      const xs=corners.map(q=>q[0]),ys=corners.map(q=>q[1]);
      for(let tx=Math.min(...xs)>>9;tx<=((Math.max(...xs)+1)>>9);tx++)
        for(let ty=Math.min(...ys)>>9;ty<=((Math.max(...ys)+1)>>9);ty++)
          keys.add(tx*65536+ty);
    }
  }
  return (j,i,c)=>{
    const n=(i>>4)*stride+(j>>4),u=(j&15)/16,v=(i&15)/16;
    return (1-v)*((1-u)*nodes[n][c]+u*nodes[n+1][c])
      +v*((1-u)*nodes[n+stride][c]+u*nodes[n+stride+1][c]);
  };
}
export async function raster(p, z, patch, progress) {
  // Bound projected tile counts at high latitudes.
  if (p.global) z += Math.min(0,Math.ceil(Math.log2(Math.cos(p.lat*rad)/0.72)));
  const { width, height, dx, x, y } = patch;
  const angle = p.bearing * rad,
    a = Math.sin(angle),
    b = Math.cos(angle),
    m = 512 * 2 ** z;
  const scale = m / (360 * 111.32 * Math.cos(p.lat * rad));
  const ox = m * (0.5 + p.lon / 360) - 0.5;
  // Interpolate Mercator northing at 100 m intervals.
  const centre =
    Math.ceil(
      Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) * dx * 10,
    ) + 2;
  const table = Float64Array.from(
    { length: 2 * centre + 1 },
    (_, i) =>
      m *
        (0.5 -
          Math.asinh(Math.tan((p.lat + (i - centre) / 1111.6) * rad)) /
            (2 * Math.PI)) -
      0.5,
  );
  const north = (h) => {
    const v = centre + h * 10,
      k = Math.floor(v);
    return table[k] + (table[k + 1] - table[k]) * (v - k);
  };
  const keys = new Set(),
    data = new Map();
  const project=dx>=.12 ? projection(p,m,patch,a,b,keys) : null;
  if(!project)for (let i = 0; i <= height; i += 32)
    for (let j = 0; j <= width; j += 32) {
      const u = (j - x) * dx,
        v = (i - y) * dx;
      const px = ox + (u * a - v * b) * scale,
        py = project ? project(j,i,1) : north(u * b + v * a);
      for (const s of [-1, 1])
        for (const t of [-1, 1])
          keys.add(
            (Math.floor(px + s * 36 * dx * scale) >> 9) * 65536 +
              (Math.floor(py + t * 36 * dx * scale) >> 9),
          );
    }
  const tasks = Array.from(keys);
  let error;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (tasks.length && !error) {
        const key = tasks.pop();
        try {
          data.set(key, await tile(z, Math.floor(key / 65536), ((key % 65536)+65536)%65536));
          progress(
            (z > 11 ? "Detailed" : "Regional") +
              " terrain · " +
              data.size +
              " of " +
              keys.size,
          );
        } catch (e) {
          error = e;
        }
      }
    }),
  );
  // Some regions (including Rome) end at zoom 13. Retain the same
  // patch coordinates for the initial terrain and subsequent flight tiles.
  if (error?.status === 404 && z > 13) return raster(p, 13, patch, progress);
  if (error) throw error;
  const sample = (xx, yy) =>
    data.get((xx >> 9) * 65536 + (yy >> 9))[(yy & 511) * 512 + (xx & 511)];
  // Whole metres create false contour lines on the two-metre grid.
  // Keep these samples fractional until conversion to camera-relative GPU heights.
  const out = dx < .01 ? new Float32Array(width * height) : new Int16Array(width * height);
  for (let i = 0; i < height; i++) {
    const v = (i - y) * dx;
    for (let j = 0; j < width; j++) {
      const u = (j - x) * dx,
        px = project ? project(j,i,0) : ox + (u * a - v * b) * scale,
        py = project ? project(j,i,1) : north(u * b + v * a);
      const ix = Math.floor(px),
        iy = Math.floor(py),
        fx = px - ix,
        fy = py - iy;
      const h =
        (1 - fy) * ((1 - fx) * sample(ix, iy) + fx * sample(ix + 1, iy)) +
        fy * ((1 - fx) * sample(ix, iy + 1) + fx * sample(ix + 1, iy + 1));
      const metres = Math.min(9000, Math.max(0, h));
      out[i * width + j] = dx < .01 ? metres : Math.round(metres);
    }
  }
  return out;
}
function deltas(data, width, base = 0) {
  for (let i = data.length - 1; i >= 0; i--)
    data[i] -= i % width ? data[i - 1] : base;
  return data.buffer;
}
// Stack the two distance bands in one GPU texture. Keep a margin for
// 16 km of flight on either axis and keep the nearer band if zoom 8 fails.
export async function terrain(p, progress) {
  const band = (zoom,dx) => raster(p,zoom,
    { width:1280, height:1280, x:640, y:640, dx },()=>{}).catch(error=>{
      console.warn("Terrain band unavailable",zoom,error);
      return null;
    });
  const [land,near,outer]=await Promise.all([nearby(p,progress),band(9,.12),band(8,.288)]);
  if(near && outer){
    const stack=new Int16Array(near.length+outer.length);
    stack.set(near);
    stack.set(outer,near.length);
    land.far=deltas(stack,1280);
  }else if(near){
    land.far=deltas(near,1280);
  }else if(outer){
    // Supply both bands from the coarser source if the inner one failed.
    const stack=new Int16Array(outer.length*2);
    for(let i=0;i<1280;i++)for(let j=0;j<1280;j++){
      const x=640+(j-640)*.12/.288,y=640+(i-640)*.12/.288;
      const k=Math.floor(y)*1280+Math.floor(x),u=x%1,v=y%1;
      stack[i*1280+j]=Math.round((1-v)*((1-u)*outer[k]+u*outer[k+1])+v*((1-u)*outer[k+1280]+u*outer[k+1281]));
    }
    stack.set(outer,outer.length);
    land.far=deltas(stack,1280);
  }
  return land;
}
async function nearby(p, progress) {
  if (p.fine) {
    const z = p.lat === 46.0195 && p.lon === 7.7484 && p.bearing === 235;
    const g = p.lat === 46.624 && p.lon === 8.041 && p.bearing === 208;
    if (z || g) {
      const load = async (name) => {
        const r = await fetch(
          (z ? "zermatt/" : "grindelwald/") + name + ".bin",
        );
        if (!r.ok) throw Error("Preset unavailable");
        return new Response(
          r.body.pipeThrough(new DecompressionStream("gzip")),
        ).arrayBuffer();
      };
      try {
        const [alps, peak] = await Promise.all([load("alps"), load("peak")]);
        return {
          alps,
          peak,
          base: z ? 1605 : 1048,
          patch: z
            ? null
            : { width: 4096, height: 2048, x: 500, y: 1024, dx: 0.002 },
          pitch: z ? 14.324 : 22,
          detail: true,
          preset: true,
        };
      } catch {
        progress("Loading terrain tiles…");
      }
    }
  }
  const region = { width: 2048, height: 2048, x: 1024, y: 1024, dx: 0.018 };
  const coarse = await raster(p, 11, region, progress);
  let patch = { width: 4096, height: 2048, x: 500, y: 1024, dx: 0.002 };
  let fine;
  if (p.fine) {
    progress("Loading detailed terrain…");
    try {
      fine = await raster(p, 15, patch, progress);
    } catch {
      progress("Using regional terrain…");
    }
  }
  const detail = !!fine;
  if (!fine) {
    patch = region;
    fine = coarse.slice();
  }
  const base = fine[patch.y * patch.width + patch.x];
  let horizon = -90;
  for (let i = 5; i < 970; i++)
    horizon = Math.max(
      horizon,
      Math.atan2(coarse[1024 * 2048 + 1024 + i] - base - 4, i * 18) / rad,
    );
  const pitch = Math.max(3, Math.min(48, horizon - 5));
  return {
    alps: deltas(coarse, 2048),
    peak: detail ? fine : deltas(fine, patch.width, base),
    patch,
    base,
    pitch,
    detail,
  };
}

// One sliding 2 km square. Reuse the initial projection, even after turning.
// The worker processes one request at a time and coalesces rapid camera moves.
export function streamTerrain(p, publish, unavailable) {
  let worker,
    wanted,
    active,
    current,
    timer,
    retry,
    attempts = 0;
  function pump() {
    if (active || !wanted || wanted.key === current) return;
    const target = (active = wanted);
    const failed = () => {
      worker?.terminate();
      worker = null;
      active = null;
      if (wanted?.key !== target.key) {
        pump();
        return;
      }
      unavailable();
      clearTimeout(retry);
      if (++attempts <= 2) retry = setTimeout(pump, 15000 * attempts);
    };
    try {
      if (!worker) worker = new Worker("./terrain.js?v=b923e5e91a42", { type: "module" });
      worker.onerror = failed;
      worker.onmessage = ({ data }) => {
        if (!data.bits) return failed();
        active = null;
        if (wanted?.key === target.key) {
          current = target.key;
          publish(data);
        }
        pump();
      };
      worker.postMessage({ p, x: target.x, y: target.y });
    } catch {
      failed();
    }
  }
  return (pos) => {
    // For coarse-only starting views try for detail once the camera moves.
    const x = Math.round(pos.x / 512) * 512,
      y = Math.round(pos.y / 512) * 512;
    const next =
      (pos.margin > 650 && p.detail) || (!pos.x && !pos.y)
        ? null
        : { key: x + "," + y, x, y };
    if (next?.key === wanted?.key) return;
    wanted = next;
    attempts = 0;
    clearTimeout(timer);
    clearTimeout(retry);
    timer = setTimeout(pump, 120);
  };
}

// 9 km steps align with the 18 m DEM. Request at 8 km, leaving at
// least 16 seconds of download time at the fastest cruise speed.
export function nextRegion(pos, center) {
  const snap = (v, c) => Math.abs(v - c) < 8000 ? c : 9000 * Math.round(v / 9000);
  const x = snap(pos.x, center.x), y = snap(pos.y, center.y);
  return x === center.x && y === center.y ? null : { x, y };
}

// Independent of the much more frequent 2 m detail requests. Keep one
// download in flight and discard obsolete replies after a turn or Home.
export function regionalLoader({lat, lon, bearing, global}) {
  let worker, pending;
  return (center) => {
    if (pending) return pending;
    worker ??= new Worker("./terrain.js?v=b923e5e91a42", { type: "module" });
    pending = new Promise((resolve, reject) => {
      worker.onerror = () => {
        worker.terminate();
        worker = null;
        reject(Error("Regional terrain worker failed"));
      };
      worker.onmessage = ({data}) => data.bits ? resolve(data.bits) : reject(Error("Regional terrain unavailable"));
      worker.postMessage({p:{lat,lon,bearing,global}, ...center, regional:true});
    }).finally(() => { pending = null; });
    return pending;
  };
}

if (typeof document === "undefined" && typeof self !== "undefined") {
  self.onmessage = async ({ data: { p, x, y, regional, initial } }) => {
    if(initial){
      try{
        firstBuild=true;
        const land=await terrain(p,progress=>self.postMessage({progress}));
        const transfers=[land.alps,land.peak,land.far].filter(Boolean).map(a=>a.buffer||a);
        self.postMessage({land},transfers);
      }catch{self.postMessage({error:true})}
      return;
    }
    const patch = regional ? {
      width: 2048, height: 2048, x: 1024 - x / 18, y: 1024 - y / 18, dx: .018,
    } : {
      width: 1024,
      height: 1024,
      x: 512 - x / 2,
      y: 512 - y / 2,
      dx: 0.002,
    };
    try {
      const bits = await raster(p, regional ? 11 : 15, patch, () => {});
      self.postMessage({ patch, bits }, [bits.buffer]);
    } catch {
      self.postMessage({ error: true });
    }
  };
}
