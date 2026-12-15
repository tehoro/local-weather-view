// Overture Maps buildings, ODbL. See tools/buildings.py for the tile layout.
export const attribution =
  "© OpenStreetMap contributors, Overture Maps Foundation";
const rad = Math.PI / 180;
export function district(areas, scene) {
  // Include launches outside the survey that can fly into it.
  return areas.find(
    (a) =>
      Math.abs(a.lat - scene.lat) * 111.16 < a.radius + 24 &&
      Math.abs(a.lon - scene.lon) * 111.32 * Math.cos(scene.lat * rad) <
        a.radius + 24,
  );
}
export function nearby(area, scene, east, north, height) {
  if (height > 1800) return [];
  const scale = Math.cos(scene.lat * rad) / Math.cos(area.lat * rad);
  const ox = (area.lon - scene.lon) * 111320 * Math.cos(scene.lat * rad);
  const oy = (area.lat - scene.lat) * 111160;
  const cx = (east - ox) / (1000 * scale),
    cy = (north - oy) / 1000;
  const tiles = [];
  for (let i = Math.floor(cx) - 2; i <= Math.floor(cx) + 2; i++) {
    for (let j = Math.floor(cy) - 2; j <= Math.floor(cy) + 2; j++) {
      const key = i + "_" + j;
      const distance = Math.hypot(i + 0.5 - cx, j + 0.5 - cy);
      if (distance <= 2.15 && area.tiles.includes(key))
        tiles.push({
          key,
          x: ox + i * 1000 * scale,
          y: oy + j * 1000,
          scale,
          distance,
        });
    }
  }
  return tiles.sort((a, b) => a.distance - b.distance);
}

export function mesh(data, tile, ground) {
  // Coordinates are in metres relative to the launch, heights in metres MSL.
  // Each wall meets the lowest sampled ground, including on steep streets.
  let size = 0;
  for (let i = 0; i < data.length;) {
    const rings = data[i],
      n = data[i + 1],
      indices = data[i + 2];
    if (
      !rings ||
      !n ||
      !indices ||
      i + 5 + rings + n * 2 + indices > data.length
    )
      throw Error("Invalid building tile");
    size += 4 * (6 * n + indices);
    i += 5 + rings + 2 * n + indices;
  }
  const out = new Float32Array(size);
  let offset = 0;
  for (let i = 0; i < data.length;) {
    const rings = data[i],
      n = data[i + 1],
      indices = data[i + 2],
      height = data[i + 3] / 10;
    const ends = i + 5,
      xy = ends + rings,
      roof = xy + 2 * n;
    const x = (k) => tile.x + data[xy + 2 * k] * 0.1 * tile.scale;
    const y = (k) => tile.y + data[xy + 2 * k + 1] * 0.1;
    let low = Infinity,
      high = -Infinity,
      sum = 0;
    for (let k = 0; k < n; k++) {
      const z = ground(x(k), y(k));
      low = Math.min(low, z);
      high = Math.max(high, z);
      sum += z;
    }
    const top = Math.max(sum / n + height, high + Math.min(1.5, height * 0.4));
    const bottom = low - 3;
    // Identical seed for skyline and detailed meshes. Negative kinds encode
    // facade RGB, material, height class and seed exactly in a float32.
    const seed = (data[xy]*31 + data[xy+1]*17 + data[i+3]*13) & 127;
    const tier = height >= 100 ? 3 : height >= 50 ? 2 : height >= 22 ? 1 : 0;
    const shade = -1 - (((data[i+4] & 65535) >>> 2)*512 + tier*128 + seed);
    function vertex(k, z, kind) {
      out[offset++] = x(k);
      out[offset++] = y(k);
      out[offset++] = z;
      out[offset++] = kind;
    }
    let a = 0;
    for (let r = 0; r < rings; r++) {
      const end = data[ends + r];
      for (let k = a; k < end; k++) {
        const j = k + 1 === end ? a : k + 1;
        vertex(k, bottom, shade);
        vertex(j, bottom, shade);
        vertex(k, top, shade);
        vertex(k, top, shade);
        vertex(j, bottom, shade);
        vertex(j, top, shade);
      }
      a = end;
    }
    for (let k = 0; k < indices; k++) vertex(data[roof + k], top, 10 + seed % 7);
    i = roof + indices;
  }
  return out;
}

// A single skyline buffer spans the survey. Skip whole ranges when a
// detailed replacement arrives, and restore them as soon as it leaves.
export function skylineMesh(data, tile, ground) {
  const ranges = [], parts = [];
  let count = 0;
  for (let i = 0; i < data.length;) {
    const x = data[i], y = data[i+1];
    const words = (data[i+2] & 65535) + (data[i+3] & 65535) * 65536;
    i += 4;
    if (!words || i + words > data.length) throw Error("Invalid skyline section");
    const part = mesh(data.subarray(i, i+words), {
      x: tile.x + x * 1000 * tile.scale, y: tile.y + y * 1000, scale: tile.scale,
    }, ground);
    parts.push(part);
    ranges.push({ key: x+"_"+y, first: count, count: part.length/4 });
    count += part.length/4;
    i += words;
  }
  const vertices = new Float32Array(count*4);
  parts.forEach((part, i) => vertices.set(part, ranges[i].first*4));
  return { vertices, ranges };
}

export function stream(device, area, scene, ground, redraw, status) {
  const loaded = new Map(),
    pending = new Map(),
    retries = new Map();
  let queue = [],
    last,
    epoch = 0,
    terrainVersion = 0;
  function upload(tile, data) {
    const { vertices, ranges } = tile.key === "skyline"
      ? skylineMesh(data, tile, ground) : { vertices: mesh(data, tile, ground) };
    const buffer = device.createBuffer({
      size: vertices.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(buffer, 0, vertices);
    loaded.get(tile.key)?.buffer.destroy();
    loaded.set(tile.key, {
      buffer,
      count: vertices.length / 4,
      ranges,
      data,
      tile,
      terrainVersion,
    });
  }
  async function load(tile) {
    const { key } = tile;
    const ctl = new AbortController();
    pending.set(key, ctl);
    try {
      const response = await fetch(
        "./buildings-v1/" + area.name + "/" + key + ".bin",
        {
          signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(12000)]),
        },
      );
      if (!response.ok) throw Error("Missing building tile");
      const bytes = await new Response(
        response.body.pipeThrough(new DecompressionStream("gzip")),
      ).arrayBuffer();
      if (ctl.signal.aborted) return;
      upload(tile, new Int16Array(bytes));
      retries.delete(key);
      redraw();
    } catch (error) {
      if (!ctl.signal.aborted) {
        retries.set(key, Date.now() + 20000);
        console.warn("Building tile unavailable", key, error);
      }
    } finally {
      pending.delete(key);
      if (ctl.signal.aborted && last?.tiles.some((t) => t.key === key))
        queue.push(tile);
      pump();
    }
  }
  function pump() {
    while (queue.length && pending.size < 3) {
      const tile = queue.shift();
      if (
        !loaded.has(tile.key) &&
        !pending.has(tile.key) &&
        (retries.get(tile.key) || 0) <= Date.now()
      )
        load(tile);
    }
    status(
      loaded.size,
      pending.size,
      last?.tiles.some((t) => retries.has(t.key)),
    );
  }
  return {
    loaded,
    follow(east, north, height, enabled, detail) {
      const active = enabled && height <= 1800;
      const skyline = enabled && area.name === "nyc" && height <= 10000;
      if (
        last &&
        last.active === active && last.skyline === skyline &&
        last.detail === detail &&
        Math.hypot(east - last.east, north - last.north) < 150
      )
        return;
      const tiles = active ? nearby(area, scene, east, north, height) : [];
      if (skyline) {
        const cos = Math.cos(scene.lat * rad);
        tiles.unshift({
          key: "skyline",
          x: (area.lon - scene.lon) * 111320 * cos,
          y: (area.lat - scene.lat) * 111160,
          scale: cos / Math.cos(area.lat * rad),
        });
      }
      const wanted = new Set(tiles.map((t) => t.key));
      for (const [key, ctl] of pending) if (!wanted.has(key)) ctl.abort();
      if (last?.detail !== detail) terrainVersion++;
      const version = ++epoch;
      const refresh = [];
      for (const [key, entry] of loaded) {
        if (!wanted.has(key)) {
          entry.buffer.destroy();
          loaded.delete(key);
        } else if (!entry.ranges && entry.terrainVersion !== terrainVersion) refresh.push(entry);
      }
      last = { east, north, active, skyline, detail, tiles };
      // Spread re-grounding work over frames when flight terrain changes.
      function adjust() {
        if (epoch !== version || !refresh.length) return;
        const item = refresh.pop();
        upload(item.tile, item.data);
        redraw();
        if (refresh.length) requestAnimationFrame(adjust);
      }
      if (refresh.length) requestAnimationFrame(adjust);
      queue = tiles.slice();
      pump();
    },
  };
}
