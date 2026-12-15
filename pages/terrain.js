// Mapterhorn Terrarium WebP. Sample only tiles intersecting the visible DEMs.
const rad = Math.PI / 180;
// Only the flight worker retains decoded tiles (1 MiB each).
const recent = new Map();
async function tile(z, x, y) {
  const count=2**z;
  x=((x%count)+count)%count;
  if(y<0 || y>=count) return new Float32Array(512*512);
  const key = z + "/" + x + "/" + y;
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
  if (r.status === 404 && z<=11) return new Float32Array(512 * 512);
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
  if (typeof document === "undefined") {
    recent.set(key, values);
    if (recent.size > 24) recent.delete(recent.keys().next().value);
  }
  return values;
}
async function raster(p, z, patch, progress) {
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
  for (let i = 0; i <= height; i += 32)
    for (let j = 0; j <= width; j += 32) {
      const u = (j - x) * dx,
        v = (i - y) * dx;
      const px = ox + (u * a - v * b) * scale,
        py = north(u * b + v * a);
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
  const out = new Int16Array(width * height);
  for (let i = 0; i < height; i++) {
    const v = (i - y) * dx;
    for (let j = 0; j < width; j++) {
      const u = (j - x) * dx,
        px = ox + (u * a - v * b) * scale,
        py = north(u * b + v * a);
      const ix = Math.floor(px),
        iy = Math.floor(py),
        fx = px - ix,
        fy = py - iy;
      const h =
        (1 - fy) * ((1 - fx) * sample(ix, iy) + fx * sample(ix + 1, iy)) +
        fy * ((1 - fx) * sample(ix, iy + 1) + fx * sample(ix + 1, iy + 1));
      out[i * width + j] = Math.round(Math.min(5200, Math.max(0, h)));
    }
  }
  return out;
}
function deltas(data, width, base = 0) {
  for (let i = data.length - 1; i >= 0; i--)
    data[i] -= i % width ? data[i - 1] : base;
  return data.buffer;
}
// Keep the near DEMs intact. A separate 120 m grid covers all bearings
// to 60 km, including cameras using the precomputed Swiss terrain.
export async function terrain(p, progress) {
  const outer = { width: 1024, height: 1024, x: 512, y: 512, dx: 0.12 };
  const [land, far] = await Promise.all([
    nearby(p, progress),
    raster(p, 9, outer, () => {}).catch((e) => {
      console.warn("Distant terrain unavailable", e);
      return null;
    }),
  ]);
  if (far) land.far = deltas(far, outer.width);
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
    peak: deltas(fine, patch.width, base),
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
      if (!worker) worker = new Worker("./terrain.js", { type: "module" });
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

if (typeof document === "undefined" && typeof self !== "undefined") {
  self.onmessage = async ({ data: { p, x, y } }) => {
    const patch = {
      width: 1024,
      height: 1024,
      x: 512 - x / 2,
      y: 512 - y / 2,
      dx: 0.002,
    };
    try {
      const bits = await raster(p, 15, patch, () => {});
      self.postMessage({ patch, bits }, [bits.buffer]);
    } catch {
      self.postMessage({ error: true });
    }
  };
}
