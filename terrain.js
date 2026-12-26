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
  // Start the optional profiles in parallel with the terrain requests.
  // An unavailable tile must never prevent a flight or discard the base DEM.
  const roads = dx===.002 && p.roadGrade!==false && p.lat>-49 && p.lat< -33 && p.lon>164 && p.lon<181
    ? import("./highway-grade.mjs?v=72f41a4133dc").then(async m=>[m,await m.profiles(p,patch)])
      .catch(error=>{console.warn("Using unmodified roads",error);return null})
    : null;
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
  if(roads){
    const grade=await roads;
    if(grade)grade[0].applyGrades(out,p,patch,grade[1]);
  }
  fitOtakiExit(out,p,patch);
  return out;
}

// Ōtaki northbound exit to Ōtaki Gorge Road. East/north metres from
// 175.145 E, 40.775 S and heights in metres. Median across the centre
// 4 m of the LINZ 1 m surface, smoothed along the mapped OSM centreline.
// Last two columns sample bare ground 12 m to the right and left.
// Stops at the T intersection. No span across the railway or motorway.
const exitGrade = [
  [-272.07,-288.21,18.73,19.02,16.98],[-267.64,-279.25,18.62,18.96,17.03],
  [-262.87,-270.46,18.53,18.87,17.04],[-258.1,-261.67,18.44,18.79,17.1],
  [-253.33,-252.88,18.35,18.7,17.12],[-248.56,-244.09,18.26,18.61,17.04],
  [-243.79,-235.3,18.17,18.52,16.9],[-239.03,-226.51,18.07,18.43,16.7],
  [-234.16,-217.77,17.99,18.35,16.68],[-229.19,-209.1,17.9,18.26,16.65],
  [-224.24,-200.41,17.83,18.18,16.53],[-219.47,-191.62,17.74,18.1,16.71],
  [-214.78,-182.79,17.63,18.0,16.82],[-210.09,-173.96,17.53,17.91,16.81],
  [-205.41,-165.12,17.45,17.8,16.86],[-200.72,-156.29,17.41,17.7,17.02],
  [-196.03,-147.46,17.42,17.59,16.92],[-191.34,-138.62,17.48,17.37,16.77],
  [-186.66,-129.79,17.6,17.02,16.69],[-181.89,-121.0,17.77,16.71,16.59],
  [-177.09,-112.23,17.99,16.54,16.41],[-172.29,-103.45,18.27,16.22,16.29],
  [-167.49,-94.68,18.59,15.99,16.52],[-162.7,-85.9,18.97,16.24,16.99],
  [-157.77,-77.2,19.37,16.28,17.18],[-152.81,-68.52,19.81,16.49,17.25],
  [-147.84,-59.84,20.32,16.94,17.54],[-142.88,-51.16,20.86,17.16,17.98],
  [-137.91,-42.48,21.4,17.52,18.32],[-132.95,-33.8,21.96,17.83,19.01],
  [-127.94,-25.15,22.51,18.2,20.15],[-122.84,-16.55,23.03,18.55,20.38],
  [-117.73,-7.95,23.53,18.84,20.45],[-112.43,0.52,23.98,19.0,20.77],
  [-107.08,8.97,24.4,19.26,21.23],[-101.74,17.43,24.79,19.41,21.65],
  [-96.37,25.86,25.14,19.47,22.02],[-90.98,34.28,25.46,20.07,22.38],
  [-85.59,42.7,25.75,20.5,22.68],[-80.16,51.1,25.99,20.55,22.94],
  [-74.7,59.48,26.22,20.67,23.15],[-69.25,67.85,26.43,21.84,23.4],
  [-63.76,76.21,26.66,24.45,24.3],[-54.99,88.37,26.82,24.74,25.43],
];
export function fitOtakiExit(out, p, patch) {
  const {dx,width,height,x,y}=patch;
  if(dx!==.002 || Math.abs(p.lat+40.775)>.6 || Math.abs(p.lon-175.145)>.8) return;
  const angle=p.bearing*rad, a=Math.sin(angle), b=Math.cos(angle);
  const scale=Math.cos(p.lat*rad), east=(175.145-p.lon)*111320*scale;
  const north=(-40.775-p.lat)*111160, step=dx*1000;
  const x0=x+(east*a+north*b)/step, y0=y+(north*a-east*b)/step;
  if(x0 < -185 || x0 > width+185 || y0 < -185 || y0 > height+185)return;
  const ratio=scale/Math.cos(-40.775*rad);
  const pts=exitGrade.map(([e,n,z,right,left])=>[x0+(e*ratio*a+n*b)/step,y0+(n*a-e*ratio*b)/step,z,right,left]);
  // Each sample gets a single grade even where segments overlap.
  const nearest=new Map();
  for(let k=1;k<pts.length;k++){
    const [u,v,h,r0,l0]=pts[k-1], [r,s,g,r1,l1]=pts[k];
    const du=r-u,dv=s-v,len2=du*du+dv*dv;
    const i0=Math.max(0,Math.ceil(Math.min(u,r)-8)),i1=Math.min(width-1,Math.floor(Math.max(u,r)+8));
    const j0=Math.max(0,Math.ceil(Math.min(v,s)-8)),j1=Math.min(height-1,Math.floor(Math.max(v,s)+8));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const t=Math.max(0,Math.min(1,((i-u)*du+(j-v)*dv)/len2));
      const dist=step*Math.hypot(i-u-t*du,j-v-t*dv), index=j*width+i;
      if(dist>=16 || nearest.get(index)?.dist<=dist)continue;
      // Taper over the shoulders, and into the original road at the start.
      const lateral=step*((j-v)*du-(i-u)*dv)/Math.sqrt(len2);
      const bank=lateral>0 ? l0+t*(l1-l0) : r0+t*(r1-r0);
      const centre=h+t*(g-h);
      const z=centre+(bank-centre)*Math.min(1,Math.max(0,(Math.abs(lateral)-4.5)/7.5));
      const w=Math.min(1,(16-dist)/10,(k-1+t)/4);
      nearest.set(index,{dist,z,weight:w*w*(3-2*w)});
    }
  }
  for(const [i,{weight,z}] of nearest)out[i]+=weight*(z-out[i]);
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
      if (!worker) worker = new Worker("./terrain.js?v=72f41a4133dc", { type: "module" });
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
    worker ??= new Worker("./terrain.js?v=72f41a4133dc", { type: "module" });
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
        const transfers=[land.alps,land.peak,land.far,land.patch?.corridors].filter(Boolean).map(a=>a.buffer||a);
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
      self.postMessage({ patch, bits }, patch.corridors?[bits.buffer,patch.corridors.buffer]:[bits.buffer]);
    } catch {
      self.postMessage({ error: true });
    }
  };
}
