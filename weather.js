import { estimatedRain, rainInputs } from "./icon-rain.js?v=ab29780c875c";
import { field } from "./fields.js?v=ab29780c875c";
import { wrf, readings } from "./wrf.js?v=ab29780c875c";
// Native ICON columns are grouped in geographic tiles. Download only those
// touching a rotated 64 km square around this observer.
const rad = Math.PI / 180;
// One camera per page. Its native grid is shared across all forecast hours.
const gridTiles = new Map();
// One bounded plan per worker. Keep only numeric positions, slots and
// double-precision weights. Never keep a frame, its columns or profiles.
let lastPlan;
function interpolationPlan(bins, km, nearest){
  const sorted=[...bins.values()].flat().sort((a,b)=>a.x-b.x || a.y-b.y);
  const old=lastPlan;
  if(old && old.km===km && old.xy.length===2*sorted.length &&
      sorted.every((c,i)=>old.xy[2*i]===c.x && old.xy[2*i+1]===c.y))
    return {plan:old,sorted,hit:true};
  const xy=new Float64Array(sorted.length*2);
  const slots=new Map();
  sorted.forEach((c,i)=>{xy[2*i]=c.x;xy[2*i+1]=c.y;slots.set(c,i)});
  const indices=new Int32Array(4096*3).fill(-1),coeff=new Float64Array(indices.length);
  for(let i=0;i<4096;i++){
    const near=nearest(i%64-32,(i>>6)-32,true);
    if(!near.length || near[0][1]>1.45)continue;
    for(let j=0;j<near.length;j++){
      const [other,r]=near[j];
      indices[3*i+j]=slots.get(other);
      coeff[3*i+j]=1/(r+.002);
    }
  }
  const plan={km,xy,indices,coeff,bytes:xy.byteLength+indices.byteLength+coeff.byteLength};
  lastPlan=plan;
  return {plan,sorted,hit:false};
}
async function gridTile(base, name) {
  if (!gridTiles.has(base + name))
    gridTiles.set(base + name, unpack(base + "grid/" + name).catch(e=>{
      gridTiles.delete(base+name);throw e;
    }));
  return gridTiles.get(base + name);
}
async function unpack(file, signal) {
  const response = await field(file + ".bin",false,{signal});
  if (!response.ok) throw Error("Forecast tile unavailable. Please reload.");
  return new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}
export const halves = Float32Array.from({ length: 65536 }, (_, i) => {
  const e = (i >> 10) & 31;
  return (
    (i & 32768 ? -1 : 1) *
    (e ? 1 + (i & 1023) / 1024 : (i & 1023) / 512) *
    2 ** (e - 15)
  );
});
export function solar(t, lat, lon, a, b) {
  const g =
    ((2 * Math.PI) / 365) *
    ((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 - 0.5);
  const { sin, cos } = Math;
  const eq =
    229.18 *
    (0.000075 +
      0.001868 * cos(g) -
      0.032077 * sin(g) -
      0.014615 * cos(2 * g) -
      0.040849 * sin(2 * g));
  const d =
    0.006918 -
    0.399912 * cos(g) +
    0.070257 * sin(g) -
    0.006758 * cos(2 * g) +
    0.000907 * sin(2 * g) -
    0.002697 * cos(3 * g) +
    0.00148 * sin(3 * g);
  const h =
      ((t.getUTCHours() * 60 + t.getUTCMinutes() + t.getUTCSeconds()/60 + t.getUTCMilliseconds()/60000 + eq) / 4 + lon - 180) * rad,
    l = lat * rad;
  const east = -cos(d) * sin(h),
    north = sin(d) * cos(l) - cos(d) * cos(h) * sin(l);
  return [
    east * a + north * b,
    -east * b + north * a,
    sin(l) * sin(d) + cos(l) * cos(d) * cos(h),
  ];
}
export async function atmosphere(p, manifest, time, signal) {
  const { lat, lon, step, bearing } = p;
  const a = Math.sin(bearing * rad),
    b = Math.cos(bearing * rad),
    scale = 111.32 * Math.cos(lat * rad);
  const base = manifest.base || "weather/",
    levelsPerCell = manifest.levels || 80;
  const extent = Math.max(35, 32 + 1.5 * (manifest.spacingKm || 1));
  const reach = extent * (Math.abs(a) + Math.abs(b));
  const km = manifest.km || manifest.spacingKm || 1,
    nz = !!manifest.km;
  const degrees = manifest.tileDegrees ?? 1;
  // Select tiles around the moving volume, keeping the launch projection
  // fixed so that overlapping samples stay on the same lattice.
  const dx = (p.center?.x ?? 0) / 1000, dy = (p.center?.y ?? 0) / 1000;
  const tileLon = lon + (dx * a - dy * b) / scale;
  const tileLat = lat + (dx * b + dy * a) / 111.16;
  const tiles = (manifest.tiles || []).filter((name) => {
    const [x, y] = name.split("_").map(Number);
    return (
      x <= tileLon + reach / scale &&
      x + degrees >= tileLon - reach / scale &&
      y <= tileLat + reach / 111 &&
      y + degrees >= tileLat - reach / 111
    );
  });
  const bins = new Map();
  if (nz) await wrf(p, manifest, a, b, bins, halves);
  else
    await Promise.all(
      tiles.map(async (name) => {
        // One gzip stream per native HRRR or AMPS hour contains the moving vertical
        // grid, the thermodynamic/cloud fields, then the rain profile.
        const [g, f, rainBytes] = ["amps","hrrr"].includes(manifest.model) ? await (async () => {
          const frame = await unpack(base + step + "/" + name,signal);
          const grid=11+2*levelsPerCell, end=grid+16+3*levelsPerCell;
          const n = frame.byteLength / (end+levelsPerCell);
          if (!Number.isInteger(n) || !n) throw Error("Invalid forecast frame");
          return [frame.slice(0, n*grid), frame.slice(n*grid, n*end), frame.slice(n*end)];
        })() : await Promise.all([
          gridTile(base, name),
          unpack(base + step + "/" + name,signal),
          manifest.precipitationProfiles === false
            ? null
            : unpack(base + step + "/rain-" + name,signal),
        ]);
        const n = g.byteLength / (11 + 2 * levelsPerCell);
        const frameSize = 16 + 2 * levelsPerCell;
        if (
          !Number.isInteger(n) ||
          ![frameSize, frameSize + levelsPerCell].includes(f.byteLength / n) ||
          (rainBytes && rainBytes.byteLength !== n * levelsPerCell)
        )
          throw Error("Unexpected weather tile size");
        const coords = new Float32Array(g, 0, 2 * n),
          heights = new Int16Array(g, 8 * n, n),
          land = new Uint8Array(g, 10 * n, n),
          levels = new Uint16Array(g.slice(11 * n)),
          surface = new Uint16Array(f, 0, n * 8),
          rain = manifest.rainColumns ?
            estimatedRain(g, f, await rainInputs(manifest,name,n,unpack),
              manifest.steps.indexOf(Number(step)),n,levelsPerCell,halves) :
            new Uint8Array(rainBytes ?? n * levelsPerCell),
          temperature =
            f.byteLength === n * (frameSize + levelsPerCell)
              ? new Uint8Array(f, frameSize * n, levelsPerCell * n)
              : null,
          cloud = new Uint8Array(f, 16 * n, 2 * levelsPerCell * n);
        for (let i = 0; i < n; i++) {
          const e = (coords[i + n] - lon) * scale,
            v = (coords[i] - lat) * 111.16,
            x = e * a + v * b - dx,
            y = -e * b + v * a - dy;
          if (Math.abs(x) > extent || Math.abs(y) > extent) continue;
          const key = Math.floor(x / km) * 100 + Math.floor(y / km);
          if (!bins.has(key)) bins.set(key, []);
          bins.get(key).push({
            x,
            y,
            i,
            n,
            z: heights[i],
            land: land[i],
            name,
            levels,
            temperature,
            cloud,
            rain,
            s: Array.from({ length: 8 }, (_, j) => halves[surface[j * n + i]]),
          });
        }
      }),
    );
  function nearest(x, y, all = false) {
    let best = null,
      d = 1.5,
      points = [];
    for (let X = Math.floor(x / km) - 1; X <= Math.floor(x / km) + 1; X++)
      for (let Y = Math.floor(y / km) - 1; Y <= Math.floor(y / km) + 1; Y++) {
        const group = bins.get(X * 100 + Y);
        if (!group) continue;
        for (const c of group) {
          const r = ((x - c.x) ** 2 + (y - c.y) ** 2) / (km * km);
          if (r < d) {
            best = c;
            d = r;
          }
          if (all && r < 2.25) points.push([c, r]);
        }
      }
    return all ? points.sort((u, v) => u[1] - v[1]).slice(0, 3) : best;
  }
  const center = nearest(0, 0);
  if (!center || Math.hypot(center.x, center.y) > 0.94 * km)
    throw Error("Choose a camera inside the model coverage outline.");
  const target = nearest(8.45, 0) || center;
  const size = 4096,
    raw = new Uint8Array(size * (242 + 12 + 121)),
    ground = new DataView(raw.buffer, 242 * size);
  let rainPresent = false;
  function plane(j, i, value) {
    const v = Math.fround(Math.max(0, value));
    const bits =
      v < 0.00006103515625
        ? Math.round(v * 16777216)
        : ((new Uint32Array(new Float32Array([v]).buffer)[0] + 4096) >>> 13) -
          114688;
    ground.setUint16((j * size + i) * 2, bits, true);
  }
  const decoded = Float32Array.from({ length: 256 }, (_, i) =>
    Math.expm1(i / 20),
  );
  function column(c) {
    if (c.profile) return c.profile;
    const { n, i, levels, cloud } = c;
    const q = new Float32Array(363);
    const count = nz ? 49 : levelsPerCell;
    let k = nz ? 1 : count - 1;
    for (let l = 0; l < 121; l++) {
      const z = l <= 80 ? l * 100 : 8000 + (l - 80) * 200;
      if (z < c.z) continue;
      if (nz) {
        while (k < 48 && levels[k * n + i] < z) k++;
      } else while (k > 0 && levels[k * n + i] < z) k--;
      const lo = nz ? k - 1 : Math.min(count - 1, k + 1),
        h = levels[lo * n + i],
        w = Math.max(
          0,
          Math.min(1, (z - h) / Math.max(1, levels[k * n + i] - h)),
        );
      q[242 + l] =
        (1 - w) * decoded[c.rain[lo * n + i]] + w * decoded[c.rain[k * n + i]];
      for (let j = 0; j < 2; j++)
        q[2 * l + j] =
          (1 - w) * decoded[cloud[(lo + count * j) * n + i]] +
          w * decoded[cloud[(k + count * j) * n + i]];
    }
    return (c.profile = q);
  }
  const diagnostics=manifest.enhancedClouds ? await import("./cloud-diagnostics.js?v=ab29780c875c").then(m=>m.diagnostics({
    base,estimatedRain:!!manifest.rainColumns,eu:manifest.model==="icon-eu",step:Number(step),gridTile,field,unpack,halves,tileLat,tileLon,scale,a,b,
    tiles:manifest.tiles.filter(name=>{
      const [x,y]=name.split("_").map(Number);
      return x<=tileLon+95/scale && x+2>=tileLon-95/scale &&
        y<=tileLat+95/111 && y+2>=tileLat-95/111;
    })
  })).catch(error=>{
    console.warn("Using standard ICON clouds",error);
    return null;
  }):null;
  const ice=diagnostics?.ice ?? (manifest.enhancedClouds ? {bytes:new Uint8Array(0),axis:[0,0,0,0]} : null);
  const {plan,sorted,hit}=interpolationPlan(bins,km,nearest);
  const profile=new Float32Array(363);
  const cells = [],
    weights = [];
  let partial = false;
  for (let i = 0; i < size; i++) {
    const x = (i % 64) - 32,
      y = (i >> 6) - 32;
    const start=3*i;
    if(plan.indices[start]<0){partial=true;continue}
    const c=(cells[i]=sorted[plan.indices[start]]);
    profile.fill(0);
    let sum = 0,
      line = 0,
      confidence = 0,
      cover = 0;
    for(let j=start;j<start+3 && plan.indices[j]>=0;j++){
      const other=sorted[plan.indices[j]], w=plan.coeff[j];
      sum += w;
      if (nz) {
        line += other.val(7) * w;
        confidence += other.val(8) * w;
      }
      cover += other.s[4] * w;
      const q = column(other);
      for (let j = 0; j < 363; j++) profile[j] += w * q[j];
    }
    if(diagnostics)diagnostics.add(x,y,profile,sum);
    for (let j = 0; j < 242; j++)
      raw[(j >> 1) * 8192 + i * 2 + (j & 1)] = Math.min(
        255,
        Math.round(Math.log1p(profile[j] / sum) * 20),
      );
    for (let l = 0; l < 121; l++) {
      const rainCode = raw[(254 + l) * size + i] = Math.min(
        255,
        Math.round(Math.log1p(profile[242 + l] / sum) * 20),
      );
      if (rainCode) rainPresent=true;
    }
    plane(0, i, cover / sum / 100);
    if (nz) {
      plane(1, i, line / sum);
      plane(2, i, confidence / sum);
    }
    plane(5, i, c.z / 1000);
  }
  // Infer a snow transition only with separated snow-covered and clear terrain.
  for (let i = 0; i < size; i++) {
    if (!cells[i]?.land) continue;
    let s = 0,
      ns = 0,
      d = 0,
      nd = 0;
    for (
      let y = Math.max(0, (i >> 6) - 4);
      y <= Math.min(63, (i >> 6) + 4);
      y++
    )
      for (
        let x = Math.max(0, (i % 64) - 4);
        x <= Math.min(63, (i % 64) + 4);
        x++
      ) {
        const c = cells[y * 64 + x];
        if (!c?.land) continue;
        if (c.s[5] >= 5) {
          s += c.z;
          ns++;
        } else if (c.s[5] <= 0.5) {
          d += c.z;
          nd++;
        }
      }
    if (ns >= 7 && nd >= 7 && s / ns - d / nd > 300)
      weights[i] = (s / ns + d / nd) / 2000;
  }
  for (let i = 0; i < size; i++) {
    if (!cells[i]?.land) continue;
    let sum = 0,
      n = 0;
    for (
      let y = Math.max(0, (i >> 6) - 4);
      y <= Math.min(63, (i >> 6) + 4);
      y++
    )
      for (
        let x = Math.max(0, (i % 64) - 4);
        x <= Math.min(63, (i % 64) + 4);
        x++
      ) {
        const h = weights[y * 64 + x];
        if (h) {
          sum += h;
          n++;
        }
      }
    if (n) {
      const w = Math.min(1, n / 40);
      plane(1, i, (w * sum) / n);
      plane(2, i, w);
    }
  }
  const swath = { cells: [], z: [], amount: [[], []] },
    indices = new Map();
  if (!p.skipSwath) for (let j = 0; j < 3600; j++)
    for (const r of [0, 2, 4, 6, 8.45]) {
      const angle = (bearing - j * 0.1) * rad,
        c = nearest(r * Math.cos(angle), r * Math.sin(angle));
      if (!indices.has(c)) {
        indices.set(c, indices.size);
        swath.z.push(c?.z ?? "—");
        swath.amount[0].push(c?.s[6] ?? NaN);
        swath.amount[1].push(c?.s[7] ?? NaN);
      }
      swath.cells.push(indices.get(c));
    }
  const [temp, u, v, depth, , , before, after] = center.s;
  // Sort independently of tile arrival order so each cell keeps the same
  // column across frames, even when a different set of requests wins a race.
  const local=sorted.filter(c=>Math.max(Math.abs(c.x),Math.abs(c.y))<=28+km);
  return {
    raw,ice,rainPresent,
    // Ground elevation lives in plane 5. Any nonzero cover, line, or
    // confidence in planes 0..4 retains the ordinary coverage path.
    snowPresent: new Uint16Array(raw.buffer,242*size,5*size).some(Boolean),
    thermal: thermalColumns(local, nz, levelsPerCell),
    locations: p.indexSurface
      ? local.map((c, slot) => ({
          slot,
          x: c.x + dx,
          y: c.y + dy,
          z: c.z,
          tile: nz ? c.key : c.name,
          index: c.i,
          count: c.n,
        }))
      : null,
    point: nz
      ? readings(center, manifest)
      : { tile: center.name, index: center.i, count: center.n },
    partial,
    modelHeights: [center.z, target.z],
    sun: [solar(time, lat, lon, a, b)],
    swath,
    weather: [
      [
        nz ? center.val(4) : Math.max(0, after - before),
        temp,
        u * a + v * b,
        -u * b + v * a,
        depth,
      ],
    ],
    snow: [
      [center, target].map(
        (c) => manifest.model==="amps" ? "Snow depth unavailable" : c.s[4].toFixed(0) + "% · " + c.s[3].toFixed(1) + " cm",
      ),
    ],
  };
}

// Keep just the flight area and normalize both grids to bottom-up order.
export function thermalColumns(cells, nz, levelsPerCell = 80) {
  const count = cells.some((c) => c.temperature)
    ? nz
      ? 49
      : levelsPerCell
    : 0;
  const heights = new Uint16Array(cells.length * count);
  const codes = new Uint8Array(heights.length).fill(255);
  const surface = new Float32Array(cells.length);
  cells.forEach((c, slot) => {
    surface[slot] = c.s[0];
    if (!c.temperature) return;
    for (let j = 0; j < count; j++) {
      const ix = (nz ? j : count - 1 - j) * c.n + c.i;
      heights[slot * count + j] = c.levels[ix];
      codes[slot * count + j] = c.temperature[ix];
    }
  });
  return { count, heights, codes, surface };
}
