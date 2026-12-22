import { raster } from "./terrain.js?v=07424c091912";
import { solar, halves } from "./weather.js?v=07424c091912";
import { surfaceBytes, restoreHeights } from "./wrf.js?v=07424c091912";
import { surfaceRoot, volumeRoot } from "./fields.js?v=07424c091912";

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
  const R = 41.2 * rad,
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
      const rain = 2.24 * q.rain ** 0.75;
      const extinction = 0.03 + rain + 9 * q.cloud + 3 * q.snow;
      const opacity = -Math.expm1(-extinction * length);
      if (rain > 0.0005) {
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
export function chooseView(view, measure, offshore) {
  const trials = heightsAGL.map((height) => ({
    height,
    signal: measure(height),
  }));
  const threshold = Math.max(
    minimumSignal,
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
export async function search({
  m,
  origin,
  run,
  steps,
  radius = 50,
  prior = [],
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
      return alt > 0 && alt < 43;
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
  // Screen every native forecast time. Prefer a wet/dry boundary to widespread rain.
  await pool(
    [...tiles.values()],
    async (tile) => {
      const { key, n, cells } = tile;
      const data = await read(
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
      if (s.length !== stride * n * m.steps.length)
        throw Error("Incomplete rain series");
      const chunks = new Map();
      for (const t of times) {
        let wet = 0,
          peak = 0;
        for (const p of cells) {
          const r = halves[s[(stride * t.j + 3) * n + p.i]];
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
  const shortlist = jobs.slice(0, wrf ? 36 : 14);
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
        wrf || inline
          ? null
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
        const rain =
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
    "Checking sunlight and falling rain",
  );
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
