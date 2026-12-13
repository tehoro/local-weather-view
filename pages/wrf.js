// One worker per camera. Keep the time series and only two chunks of volumes.
let grid, series, geometry;
const chunks = new Map();
async function read(base, name) {
  const r = await fetch(base + name + ".bin");
  if (!r.ok) throw Error("NZ forecast tile unavailable. Try reloading.");
  return new Response(
    r.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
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
      const x = e * a + v * b,
        y = -e * b + v * a;
      if (Math.max(Math.abs(x), Math.abs(y)) > 32 + 1.5 * km) continue;
      const col = id % nx,
        row = Math.floor(id / nx),
        left = col - (col % size),
        top = row - (row % size);
      const key = left + "_" + top,
        width = Math.min(size, nx - left);
      if (!geometry.has(key)) geometry.set(key, []);
      geometry.get(key).push({
        x,
        y,
        z: Math.round(grid[id + 2 * count]),
        i: (row % size) * width + (col % size),
        n: width * Math.min(size, ny - top),
      });
    }
  }
  const chunk = Math.floor(p.step / interval);
  async function load(prefix) {
    const result = new Map();
    // Completed three-frame chunks have immutable URLs across extensions.
    // The partial tail and surface readings belong to this exact horizon.
    const dir =
      m.rolling &&
      typeof prefix === "number" &&
      (prefix + 1) * interval <= m.steps.length
        ? new URL("../../chunks/" + km + "/", base).href
        : base;
    await Promise.all(
      [...geometry.keys()].map(async (key) =>
        result.set(key, await read(dir, prefix + "-" + key)),
      ),
    );
    return result;
  }
  series ??= await load("s");
  if (!chunks.has(chunk)) {
    chunks.set(chunk, await load(chunk));
    if (chunks.size > 2) chunks.delete(chunks.keys().next().value);
  }
  for (const [key, points] of geometry) {
    const n = points[0].n;
    const surface = new Uint16Array(series.get(key));
    const volume = new Uint8Array(
      chunks.get(chunk).get(key),
      (p.step % interval) * 245 * n,
      245 * n,
    );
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
  return { rows, windProfile };
}
