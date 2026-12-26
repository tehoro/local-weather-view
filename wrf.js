import { field, volumeRoot, surfaceRoot } from "./fields.js?v=517d1846d0ce";
// One worker per camera. Keep the time series and only two chunks of volumes.
let grid, series, geometry;
const chunks = new Map();
// Share in-flight requests between scrubbing, playback and background work.
// Keep compressed bytes separately from the two decoded worker chunks.
const packed = new Map();
let bytes = 0;
const transfers=new Map();
export function prioritizeChunks(keep){
 for(const [chunk,ctrl] of transfers)if(!keep.has(chunk))ctrl.abort();
}
async function download(base, name, signal) {
  for (let attempt=0; attempt<3; attempt++) {
    try {
      const r = await field(base + name + ".bin", true, {signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});
      if (r.ok) return await r.blob();
      if (r.status===404) break;
    } catch(e){if(signal?.aborted)throw e;}
    if (attempt<2) await new Promise(resolve=>setTimeout(resolve,400*2**attempt));
  }
  throw Error("NZ forecast tile unavailable. Reopen the map to load the latest run.");
}
async function inflate(blob) {
  return new Response(
    blob.stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}
async function read(base, name) {
  return inflate(await download(base, name));
}
// Each plane stores a single byte of a surface field across all times.
// An open tab may request a prefix of the most recent surface series.
export function surfaceBytes(buffer, count, steps, available) {
  if (steps > available || buffer.byteLength !== available * count * 40)
    throw Error("Incomplete WRF series");
  const src = new Uint8Array(buffer),
    dst = new Uint8Array(steps * count * 40);
  for (let plane = 0; plane < 40; plane++) {
    let j = plane * available * count;
    for (let k = 0; k < steps; k++) {
      let i = (k * 40 + (plane & ~1)) * count + (plane & 1);
      for (let cell = 0; cell < count; cell++, i += 2) dst[i] = src[j++];
    }
  }
  return dst.buffer;
}
export function restoreHeights(buffer, width, n, length) {
  if (buffer.byteLength !== 294 * n * length)
    throw Error("Incomplete WRF volume");
  const bytes = new Uint8Array(buffer);
  for (let k = 0; k < length; k++) {
    const start = k * 245 * n;
    for (let row = start; row < start + 49 * n; row += width)
      for (let i = row + 1; i < row + width; i++) bytes[i] += bytes[i - 1];
  }
  return buffer;
}
function reportPacked() {
  self.postMessage({
    packed: [...packed].filter(([, v]) => v.bytes).map(([k]) => k),
  });
}
export function pack(m, chunk) {
  if (packed.has(chunk)) {
    const hit = packed.get(chunk);
    packed.delete(chunk);
    packed.set(chunk, hit);
    return hit;
  }
  const ctrl=new AbortController();
  transfers.set(chunk,ctrl);
  const dir = volumeRoot(m, chunk);
  const task = Promise.all(
    [...geometry.keys()].map(async (key) => [
      key,
      await download(dir, chunk + "-" + key,ctrl.signal),
    ]),
  )
    .then((parts) => {
      const size = parts.reduce((sum, [, blob]) => sum + blob.size, 0);
      task.bytes = size;
      bytes += size;
      for (const [key, item] of packed) {
        if (bytes <= 112 * 1024 * 1024) break;
        if (!item.bytes || key === chunk) continue;
        packed.delete(key);
        bytes -= item.bytes;
      }
      reportPacked();
      return parts;
    })
    .catch((e) => {
      packed.delete(chunk);
      throw e;
    });
  const done=()=>transfers.delete(chunk);
  task.then(done,done);
  packed.set(chunk, task);
  return task;
}
export async function wrf(p, m, a, b, bins, halves) {
  const { nx, ny, size, interval, base, km } = m;
  const count = nx * ny;
  grid ??= new Float32Array(await read(base, "grid"));
  if (grid.length !== 3 * count) throw Error("Incomplete WRF grid");
  if (!geometry) {
    geometry = new Map();
    const scale = 111.32 * Math.cos((p.lat * Math.PI) / 180);
    for (let id = 0; id < count; id++) {
      const e = (((grid[count + id] - p.lon + 540) % 360) - 180) * scale,
        v = (grid[id] - p.lat) * 111.16;
      // Keep the launch projection so the overlap samples identical columns.
      const x = e * a + v * b - (p.center?.x ?? 0) / 1000,
        y = -e * b + v * a - (p.center?.y ?? 0) / 1000;
      if (Math.max(Math.abs(x), Math.abs(y)) > 32 + 1.5 * km) continue;
      const col = id % nx,
        row = Math.floor(id / nx),
        left = col - (col % size),
        top = row - (row % size);
      const key = left + "_" + top,
        width = Math.min(size, nx - left);
      if (!geometry.has(key)) geometry.set(key, []);
      geometry.get(key).push({
        key,
        x,
        y,
        z: Math.round(grid[id + 2 * count]),
        width,
        i: (row % size) * width + (col % size),
        n: width * Math.min(size, ny - top),
      });
    }
  }
  const chunk = Math.floor(p.step / interval);
  series ??= new Map(
    await Promise.all(
      [...geometry.keys()].map(async (key) => [
        key,
        m.surfaceHours
          ? surfaceBytes(
              await read(
                surfaceRoot(m),
                "s-" + key,
              ),
              geometry.get(key)[0].n,
              m.steps.length,
              1 + (m.surfaceHours * 60) / m.minutes,
            )
          : await read(base, "s-" + key),
      ]),
    ),
  );
  if (!chunks.has(chunk)) {
    const source = pack(m, chunk);
    const task = source
      .then(
        async (parts) =>
          new Map(
            await Promise.all(
              parts.map(async ([key, blob]) => {
                const data = await inflate(blob);
                const { width, n } = geometry.get(key)[0];
                if (m.deltaHeight)
                  restoreHeights(
                    data,
                    width,
                    n,
                    Math.min(interval, m.steps.length - chunk * interval),
                  );
                return [key, data];
              }),
            ),
          ),
      )
      .catch((e) => {
        if (chunks.get(chunk) === task) chunks.delete(chunk);
        // Do not keep corrupt compressed bytes after a decode error.
        if (packed.get(chunk) === source) {
          bytes -= source.bytes;
          packed.delete(chunk);
          reportPacked();
        }
        throw e;
      });
    chunks.set(chunk, task);
    if (chunks.size > 2) chunks.delete(chunks.keys().next().value);
  }
  const decoded = await chunks.get(chunk);
  for (const [key, points] of geometry) {
    const n = points[0].n;
    const surface = new Uint16Array(series.get(key));
    const data = decoded.get(key);
    const length = Math.min(interval, m.steps.length - chunk * interval);
    if (data.byteLength !== length * n * (m.temperature ? 294 : 245))
      throw Error("Incomplete WRF volume");
    const temperature = m.temperature
      ? new Uint8Array(
          data,
          (245 * length + 49 * (p.step % interval)) * n,
          49 * n,
        )
      : null;
    const volume = new Uint8Array(data, (p.step % interval) * 245 * n, 245 * n);
    if (surface.length !== 20 * n * m.steps.length)
      throw Error("Incomplete WRF series");
    const levels = new Uint16Array(49 * n);
    for (let j = 0; j < levels.length; j++)
      levels[j] = volume[j] + 256 * volume[j + levels.length];
    const cloud = volume.subarray(98 * n),
      rain = volume.subarray(196 * n);
    for (const point of points) {
      const { x, y, i } = point;
      const val = (j, k = p.step) => halves[surface[(k * 20 + j) * n + i]];
      const cell = {
        ...point,
        levels,
        temperature,
        cloud,
        rain,
        val,
        s: [val(0), val(1), val(2), val(5), val(6) * 100, 0, val(9), val(10)],
      };
      const bin = Math.floor(x / km) * 100 + Math.floor(y / km);
      if (!bins.has(bin)) bins.set(bin, []);
      bins.get(bin).push(cell);
    }
  }
}
export function readings(c, m) {
  const windProfile = [17, 18, 19].map((j) => c.val(j, 0));
  const rows = m.steps.map((k) => {
    for (let j = 11; j < 17; j++) windProfile.push(c.val(j, k));
    return [0, 1, 2, 3, 4].map((j) => (k === 0 && j >= 3 ? null : c.val(j, k)));
  });
  const heights = m.steps.map((k) => [17, 18, 19].map((j) => c.val(j, k)));
  return { rows, windProfile, heights };
}

// Share only the requested surface fields with the expanded map. Never
// transfer the flight worker's own grid or its multi-hour backing buffers.
export function mapSurface(step, manifest, includeGrid=true) {
  if (!series || !grid || !manifest.steps.includes(step)) return null;
  const tiles = new Map();
  for (const [key, bytes] of series) {
    const n = bytes.byteLength / (40 * manifest.steps.length);
    tiles.set(key, new Uint16Array(bytes, step * 40 * n, 5 * n).slice());
  }
  return {grid:includeGrid ? grid : null, tiles};
}

// Surface packs already cover all forecast times and the entire flight area.
export function wrfSurface({ tile, index, count }, manifest, halves) {
  const fields = new Uint16Array(series.get(tile));
  if (fields.length !== 20 * manifest.steps.length * count)
    throw Error("Incomplete surface series");
  return readings(
    { val: (j, k) => halves[fields[(k * 20 + j) * count + index]] },
    manifest,
  );
}
