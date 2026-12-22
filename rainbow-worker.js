import { optics } from "./optics.mjs?v=e55042a7fbd7";
import { estimatedRain, rainInputs } from "./icon-rain.js?v=e55042a7fbd7";
import { raster } from "./terrain.js?v=e55042a7fbd7";
import { solar, halves } from "./weather.js?v=e55042a7fbd7";
import { surfaceBytes, restoreHeights } from "./wrf.js?v=e55042a7fbd7";
import { surfaceRoot, volumeRoot } from "./fields.js?v=e55042a7fbd7";

const rad = Math.PI / 180,
  wrap = (x) => ((x + 540) % 360) - 180;
export function distance(a, b) {
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
          Math.cos(a.lat * rad) *
            Math.cos(b.lat * rad) *
            Math.sin(((a.lon - b.lon) * rad) / 2) ** 2,
      ),
    )
  );
}
async function read(path) {
  const res = await fetch(path, { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw Error("Forecast unavailable");
  return new Response(
    res.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}
export function aim(date, p) {
  const [east, north, z] = solar(date, p.lat, p.lon, 1, 0);
  return {
    east,
    north,
    alt: Math.asin(z) / rad,
    bearing: (Math.atan2(-east, -north) / rad + 360) % 360,
  };
}
// A sparse sky preview. Integrate the primary bow's contribution only, in km,
// along the 41.2 degree cone, with a second ray from each drop towards the sun.
export function arcSignal({ east, north, alt }, eye, air, land) {
  const a = alt * rad,
    c = Math.cos(a),
    s = Math.sin(a);
  const R = optics.primaryGreen * rad,
    ca = Math.cos(R),
    sa = Math.sin(R);
  const signals = [];
  for (let j = -12; j <= 12; j++) {
    const u = j * 7 * rad,
      v = sa * Math.cos(u),
      side = sa * Math.sin(u);
    const forward = ca * c + v * s;
    const dx = (-east * forward + north * side) / c,
      dy = (-north * forward - east * side) / c;
    const dz = v * c - ca * s;
    // Only the portion in the sky, inside a 95 degree view.
    if (dz < 0 || Math.abs(side) > forward * 1.09) continue;
    let transmission = 1,
      signal = 0,
      last = 0;
    for (let r = 0.12; r < 12 && transmission > 0.025; r = r * 1.21 + 0.115) {
      const x = r * dx,
        y = r * dy,
        h = eye + r * dz * 1000;
      if (h <= land(x, y)) break;
      const q = air(x, y, h);
      if (!q) break;
      const length = r - last;
      last = r;
      const rain = optics.rainScale * q.rain ** optics.rainExponent;
      const extinction = 0.03 + rain + 9 * q.cloud + 3 * q.snow;
      const opacity = -Math.expm1(-extinction * length);
      if (rain > optics.rainThreshold) {
        let depth = 0,
          prev = 0;
        for (let k = 0.12; k < 22 && depth < 6; k = k * 1.44 + 0.14) {
          const bx = x + k * east,
            by = y + k * north,
            z = h + k * s * 1000;
          if (z <= land(bx, by)) {
            depth = 99;
            break;
          }
          const beam = air(bx, by, z);
          if (!beam) break;
          depth += (beam.cloud + 0.11 * beam.snow) * 9 * (k - prev);
          prev = k;
        }
        signal +=
          ((transmission * opacity * rain) / extinction) * Math.exp(-depth);
      }
      transmission *= 1 - opacity;
    }
    signals.push(signal);
  }
  // Require adjacent illuminated samples so one glint cannot win.
  let best = 0,
    total = 0;
  for (let i = 1; i < signals.length; i++) {
    const part = Math.min(signals[i - 1], signals[i]);
    best = Math.max(best, part);
    total += part;
  }
  return 0.35 * best + (0.65 * total) / Math.max(1, signals.length - 1);
}

const mass = Float32Array.from(
  { length: 256 },
  (_, i) => Math.expm1(i / 20) / 1e4,
);
const heightsAGL = [5, 50, 150];
const minimumSignal = 0.012;

// Keep the lowest view retaining at least 75% of the strongest arc.
export function chooseView(view, measure, offshore, elevated = false) {
  const trials = (elevated ? heightsAGL.slice(1) : heightsAGL).map((height) => ({
    height,
    signal: measure(height),
  }));
  const threshold = Math.max(
    elevated ? 0.018 : minimumSignal,
    0.75 * Math.max(...trials.map((t) => t.signal)),
  );
  const best = trials.find((t) => t.signal >= threshold);
  if (!best) return null;
  const preference = best.height === 5 ? 1 : best.height === 50 ? 0.88 : 0.72;
  const score =
    (best.signal *
      (0.45 + 0.55 * view.score) *
      preference *
      (offshore ? 0.32 : 1)) /
    (1 + view.dist / 160);
  return { ...view, ...best, score };
}

async function preview(row) {
  const { probe, ...view } = row;
  const { p, km, bins, id, levels, z, sample, cloud, rain, snow, sun } = probe;
  // A small height patch only. No imagery, vector layers or scene creation.
  const patch = await raster(
    { ...view, bearing: 90, global: true },
    11,
    { width: 32, height: 32, x: 16, y: 16, dx: 0.375 },
    () => {},
  );
  const land = (x, y) => {
    const i = 16 + Math.round(x / 0.375),
      j = 16 + Math.round(y / 0.375);
    return i >= 0 && i < 32 && j >= 0 && j < 32 ? patch[j * 32 + i] : 0;
  };
  function air(x, y, h) {
    const xx = x + p.x,
      yy = y + p.y;
    let cell = bins.get(id(xx, yy));
    if (!cell || Math.hypot(cell.x - xx, cell.y - yy) > km * 0.85) {
      let d = km * 1.25;
      cell = null;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const q = bins.get(id(xx + a * km, yy + b * km));
          if (!q) continue;
          const r = Math.hypot(q.x - xx, q.y - yy);
          if (r < d) {
            cell = q;
            d = r;
          }
        }
    }
    if (!cell) return null;
    // A low camera may start below the model's smoothed terrain. Continue
    // through the unsampled layer until the ray reaches a forecast level.
    if (h < cell.ground) return { cloud: 0, snow: 0, rain: 0 };
    const i = cell.i;
    let k = 0;
    while (k < levels - 1 && z(k, i) < h) k++;
    const lo = Math.max(0, k - 1);
    const f = Math.max(
      0,
      Math.min(1, (h - z(lo, i)) / Math.max(1, z(k, i) - z(lo, i))),
    );
    const value = (a) =>
      mass[sample(a, lo, i)] * (1 - f) + mass[sample(a, k, i)] * f;
    return { rain: value(rain), cloud: value(cloud), snow: value(snow) };
  }
  // A sea-level neighbourhood is a proxy for open water. Keep coastal
  // viewpoints with nearby raised land at full weight.
  const offsets = [-0.375, 0, 0.375];
  const offshore = offsets.every((x) => offsets.every((y) => land(x, y) === 0));
  return chooseView(
    view,
    (height) => arcSignal(sun, land(0, 0) + height, air, land),
    offshore,
    probe.estimated,
  );
}

export function select(rows, minutes, limit = 8) {
  const picks = [];
  for (const p of rows.sort((a, b) => b.score - a.score)) {
    if (
      picks.filter((q) => p.step === q.step).length >= (limit > 8 ? 5 : 2) ||
      picks.some(
        (q) =>
          Math.abs(p.step - q.step) * minutes <= 40 &&
          distance(p, q) < (limit > 8 ? 6 : 13),
      )
    )
      continue;
    picks.push(p);
    if (picks.length === limit) break;
  }
  return picks;
}
// Reward a continuous, translucent ice veil. The squared sum divided by
// sum of squares estimates the number of equally bright sectors. Empty
// or obscured directions reduce coverage even if one patch is very bright.
export function lunarSheetScore(sum, squares, sectors) {
  if (!squares || !sectors) return 0;
  const coverage = Math.min(1, sum * sum / (sectors * squares));
  return (8 * sum / sectors) * coverage * coverage;
}

export async function search({
  m,
  origin,
  run,
  steps,
  radius = 50,
  prior = [],
  halos = false,
}) {
  const wrf = !!m.km,
    inline = ["hrrr", "amps"].includes(m.model);
  const km = m.km || m.spacingKm || 1,
    levels = wrf ? 49 : m.levels || 80;
  const minutes = m.minutes || 60,
    scale = 111.2 * Math.cos(origin.lat * rad);
  const times = steps
    .map((step) => ({
      step,
      date: new Date(Date.parse(run) + step * minutes * 60000),
      j: m.steps.indexOf(step),
    }))
    .filter((t) => {
      const { alt } = aim(t.date, origin);
      return halos || alt > 0 && alt < 43;
    });
  const tiles = new Map(),
    jobs = [],
    rows = [];
  let missed = 0;
  async function pool(list, task, label) {
    let next = 0,
      done = 0;
    await Promise.all(
      Array.from({ length: Math.min(list.length, 4) }, async () => {
        while (next < list.length) {
          const item = list[next++];
          try {
            await task(item);
          } catch (err) {
            console.warn(item.key, err);
            missed++;
          }
          postMessage({
            progress: label + " · " + ++done + " / " + list.length,
          });
        }
      }),
    );
  }
  function add(key, n, width, i, lat, lon, ground) {
    lon = wrap(lon);
    const dist = distance(origin, { lat, lon });
    if (dist > radius) return;
    if (!tiles.has(key)) tiles.set(key, { key, n, width, cells: [] });
    tiles.get(key).cells.push({
      lat,
      lon,
      ground,
      dist,
      i,
      x: wrap(lon - origin.lon) * scale,
      y: (lat - origin.lat) * 111.2,
    });
  }
  if (!times.length) return { results: [], missed };
  if (wrf) {
    const g = new Float32Array(await read(m.base + "grid.bin")),
      n = m.nx * m.ny;
    if (g.length !== 3 * n) throw Error("Incomplete grid");
    for (let i = 0; i < n; i++) {
      const x = i % m.nx,
        y = Math.floor(i / m.nx),
        left = x - (x % m.size),
        top = y - (y % m.size);
      const w = Math.min(m.size, m.nx - left);
      add(
        left + "_" + top,
        w * Math.min(m.size, m.ny - top),
        w,
        (y - top) * w + x - left,
        g[i],
        g[n + i],
        g[2 * n + i],
      );
    }
  } else {
    const d = m.tileDegrees || 1;
    const keys = m.tiles.filter((key) => {
      const [x, y] = key.split("_").map(Number);
      return (
        Math.abs(wrap(x + d / 2 - origin.lon)) <=
          d / 2 + (radius + 1) / scale &&
        Math.abs(y + d / 2 - origin.lat) <= d / 2 + (radius + 1) / 111
      );
    });
    await pool(
      keys,
      async (key) => {
        const g = await read(
          m.base + (inline ? m.steps[0] : "grid") + "/" + key + ".bin",
        );
        const n = g.byteLength / (inline ? 27 + 6 * levels : 11 + 2 * levels);
        if (!Number.isInteger(n)) throw Error("Invalid grid");
        const c = new Float32Array(g, 0, 2 * n),
          h = new Int16Array(g, 8 * n, n);
        for (let i = 0; i < n; i++) add(key, n, 0, i, c[i], c[n + i], h[i]);
        if (!inline && tiles.has(key)) tiles.get(key).grid = g;
      },
      "Locating forecast cells",
    );
  }
  if (!tiles.size) throw Error("No nearby forecast cells available");
  // Halo candidates need cold cloud, including dry surface periods.
  // Sample the nearest tiles first and spread the budget across the timeline.
  let lunarSky;
  if (halos) {
    ({lunarSky}=await import("./moon.mjs?v=e55042a7fbd7"));
    for (const tile of tiles.values()) {
      const chunks=new Map();
      const near=tile.cells.reduce((d,c)=>Math.min(c.dist,d),Infinity);
      for (const t of times) {
        const chunk=wrf?Math.floor(t.step/m.interval):t.step;
        if (!chunks.has(chunk)) chunks.set(chunk,{tile,key:tile.key,chunk,frames:[],rank:-near});
        chunks.get(chunk).frames.push(t);
      }
      jobs.push(...chunks.values());
    }
  } else
  // Screen every native forecast time. Prefer a wet/dry boundary to widespread rain.
  await pool(
    [...tiles.values()],
    async (tile) => {
      const { key, n, cells } = tile;
      if (m.rainColumns) tile.columns = await rainInputs(m,key,n,path=>read(path+".bin"));
      const data = tile.columns ? null : await read(
        wrf
          ? surfaceRoot(m) + "s-" + key + ".bin"
          : m.base + "series/" + key + ".bin?hours=" + m.steps.join("-"),
      );
      const s = new Uint16Array(
        m.surfaceHours
          ? surfaceBytes(
              data,
              n,
              m.steps.length,
              1 + (m.surfaceHours * 60) / minutes,
            )
          : data,
      );
      const stride = wrf ? 20 : 5;
      if (!tile.columns && s.length !== stride * n * m.steps.length)
        throw Error("Incomplete rain series");
      const chunks = new Map();
      for (const t of times) {
        let wet = 0,
          peak = 0;
        for (const p of cells) {
          const r = tile.columns ?
            Math.max(halves[tile.columns[3*t.j*n+p.i]] * 5, halves[tile.columns[(3*t.j+2)*n+p.i]] * .35)
            : halves[s[(stride * t.j + 3) * n + p.i]];
          if (r > 0.001) {
            wet++;
            peak = Math.max(peak, r);
          }
        }
        if (!wet) continue;
        const chunk = wrf ? Math.floor(t.step / m.interval) : t.step;
        if (!chunks.has(chunk))
          chunks.set(chunk, { key, tile, chunk, frames: [], rank: 0 });
        const job = chunks.get(chunk);
        job.frames.push(t);
        job.rank = Math.max(
          job.rank,
          Math.min(1, Math.sqrt(peak)) *
            Math.min(1, (wet * km * km) / 12) *
            (1.2 - wet / cells.length) *
            Math.min(1, (43 - aim(t.date, origin).alt) / 14),
        );
      }
      jobs.push(...chunks.values());
    },
    "Scanning the timeline",
  );
  // Bound downloads on mobile. Reuse each 3-D tile for every candidate inside it.
  const lined = new Set();
  jobs.sort((a, b) => b.rank - a.rank);
  for (const j of jobs) {
    j.first = !lined.has(j.chunk);
    lined.add(j.chunk);
  }
  jobs.sort((a, b) => Number(b.first) - Number(a.first));
  const shortlist = jobs.slice(0, halos ? (wrf ? 28 : 36) : wrf ? 36 : 14);
  await pool(
    shortlist,
    async ({ tile, chunk, frames, key }) => {
      const { n, cells, width } = tile;
      const buf = await read(
        (wrf ? volumeRoot(m, chunk) : m.base) +
          chunk +
          (wrf ? "-" : "/") +
          key +
          ".bin",
      );
      const count = wrf
        ? Math.min(m.interval, m.steps.length - chunk * m.interval)
        : 1;
      if (wrf && m.deltaHeight) restoreHeights(buf, width, n, count);
      const separate =
        halos || wrf || inline
          ? null
          : tile.columns ? estimatedRain(tile.grid,buf,tile.columns,m.steps.indexOf(chunk),n,levels,halves)
          : new Uint8Array(
              await read(m.base + chunk + "/rain-" + key + ".bin"),
            );
      if (separate && separate.length !== n * levels)
        throw Error("Incomplete rain profiles");
      // Local spatial hash for a coarse sun ray through the cloud above each wet column.
      const bins = new Map(),
        id = (x, y) => Math.round(x / km) * 1000 + Math.round(y / km);
      for (const p of cells) bins.set(id(p.x, p.y), p);
      for (const { step, date } of frames) {
        const base = wrf ? (step % m.interval) * 245 * n : 0;
        const cloud = new Uint8Array(
          buf,
          base + (wrf ? 98 : inline ? 27 + 2 * levels : 16) * n,
          levels * n,
        );
        const snow = new Uint8Array(
          buf,
          cloud.byteOffset + levels * n,
          levels * n,
        );
        const rain = halos ? null :
          separate ||
          new Uint8Array(
            buf,
            base + (wrf ? 196 : 27 + 5 * levels) * n,
            levels * n,
          );
        const low = new Uint8Array(buf, base, 98 * n * +wrf);
        const heights = wrf
          ? null
          : new Uint16Array(
              (inline ? buf : tile.grid).slice(11 * n, (11 + levels * 2) * n),
            );
        const z = (k, i) =>
          wrf
            ? low[k * n + i] + 256 * low[(k + 49) * n + i]
            : heights[(levels - 1 - k) * n + i];
        const sample = (a, k, i) => a[(wrf ? k : levels - 1 - k) * n + i];
        if (halos) {
          const offset=wrf?(245*count+49*(step%m.interval))*n:snow.byteOffset+levels*n;
          if (buf.byteLength<offset+levels*n) throw Error("Temperature profile missing");
          const temp=new Uint8Array(buf,offset,levels*n);
          const sun=aim(date,origin);
          const night=sun.alt < -8;
          const moon=night?lunarSky(+date,origin,0,0):null;
          const alt=night?Math.asin(moon[2])/rad:sun.alt;
          if(alt<9 || (night && moon[7]<.55))continue;
          const bearing=night?(360+Math.atan2(-moon[1],moon[0])/rad)%360:(sun.bearing+180)%360;
          const a=alt*rad;
          // Integrate slant optical depth at the source and around its ring.
          const sectors=night?12:8;
          const rays=Array.from({length:sectors+1},(_,j)=>{
            const r=j?optics.haloRadius*rad:0,u=j*Math.PI/(sectors/2);
            const forward=Math.cos(r)*Math.cos(a)-Math.sin(r)*Math.sin(a)*Math.cos(u);
            const side=Math.sin(r)*Math.sin(u);
            const b=bearing*rad;
            return [forward*Math.sin(b)+side*Math.cos(b),forward*Math.cos(b)-side*Math.sin(b),
              Math.cos(r)*Math.sin(a)+Math.sin(r)*Math.cos(a)];
          });
          let best;
          for(const p of cells){
            if(!Number.isFinite(p.ground))continue;
            let score=0,clear=0,arcs=0,squares=0;
            for(const [j,[dx,dy,dz]] of rays.entries()){
              if(dz<.08)continue;
              let depth=0,signal=0,k=0;
              for(let r=.3;r<30 && depth<4;r+=.6){
                const q=bins.get(id(p.x+dx*r,p.y+dy*r));
                if(!q)continue;
                const h=p.ground+80+1000*r*dz;
                if(h<q.ground){depth=9;break}
                while(k<levels-1 && z(k,q.i)<h)k++;
                while(k>0 && z(k-1,q.i)>h)k--;
                if(h>z(k,q.i))break;
                const tau=5.4*mass[sample(cloud,k,q.i)];
                const code=sample(temp,k,q.i);
                if(h>1000 && code!==255 && code<136)
                  signal+=tau*Math.min(1,(136-code)/36);
                depth+=tau;
              }
              if(!j){clear=Math.exp(-depth);if(clear<.04)break;continue}
              if(signal>.015)arcs++;
              if(night){
                // A thick deck obscures the Moon even when it contains ice.
                const part=(1-Math.exp(-3*signal))*Math.exp(-1.5*depth);
                score+=part;
                squares+=part*part;
              }else score+=signal*Math.exp(-depth);
            }
            if(night){
              if(arcs<sectors/2)continue;
              score=lunarSheetScore(score,squares,sectors);
            }
            score*=clear*(night?moon[7]**4:1);
            if(arcs>=2 && score>.045 && (!best || score>best.score))
              best={step,lat:p.lat,lon:p.lon,dist:p.dist,height:80,score,
                bearing:Math.round(bearing)%360,pitch:Math.min(80,Math.round(alt)),night};
          }
          if(best)rows.push(best);
          continue;
        }
        for (const p of cells) {
          const { i, lat, lon, ground, dist } = p;
          let drops = 0;
          for (let k = 0; k < levels && z(k, i) < ground + 1600; k++)
            drops = Math.max(drops, sample(rain, k, i));
          if (drops < 40) continue;
          const { east, north, alt, bearing } = aim(date, p);
          if (alt < 1.5 || alt > 41.5) continue;
          // Screen the sun path near the middle camera height.
          let depth = 0;
          for (let r = 0.3; r < 21; r = r * 1.42 + 0.4) {
            const q = bins.get(id(p.x + r * east, p.y + r * north)) || p;
            const h = ground + 50 + 100 + r * 1000 * Math.sin(alt * rad);
            if (h < q.ground) {
              depth = 99;
              break;
            }
            let k = 0;
            while (k < levels - 1 && z(k, q.i) < h) k++;
            depth +=
              (Math.expm1(sample(cloud, k, q.i) / 20) * (0.4 + r * 0.35)) /
              1000;
          }
          if (depth > 4) continue;
          const score =
            (Math.min(1, Math.sqrt(Math.expm1(drops / 20) / 1800)) *
              Math.exp(-depth) *
              Math.min(1, alt / 9, (43 - alt) / 15)) /
            (1 + dist / 100);
          rows.push({
            probe: {
              estimated: !!m.rainColumns,
              p,
              km,
              bins,
              id,
              levels,
              z,
              sample,
              cloud,
              rain,
              snow,
              sun: { east, north, alt },
            },
            step,
            lat,
            lon,
            dist,
            score,
            bearing: Math.round(bearing) % 360,
            pitch: Math.round((42 - alt) * 0.46),
          });
        }
      }
    },
    halos?"Checking cold cloud around the Sun and Moon":"Checking sunlight and falling rain",
  );
  if(halos)return {results:select([...prior,...rows],minutes),missed,limited:jobs.length>shortlist.length};
  const checked = prior.filter(
    (p) => heightsAGL.includes(p.height) && p.signal >= minimumSignal,
  );
  await pool(
    select(rows, minutes, 24),
    async (row) => {
      const result = await preview(row);
      if (result) checked.push(result);
    },
    "Checking the visible rainbow arc",
  );
  return {
    results: select(checked, minutes),
    missed,
    limited: jobs.length > shortlist.length,
  };
}
if (typeof self !== "undefined" && typeof document === "undefined")
  self.onmessage = async (e) => {
    try {
      postMessage(await search(e.data));
    } catch (err) {
      postMessage({ error: err.message });
    }
  };
