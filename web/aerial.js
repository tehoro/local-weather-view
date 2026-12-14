// SWISSIMAGE ©swisstopo. See about.html for source details.
import rings from "./border.js";
const rad = Math.PI / 180;
const mercator = (lat) => 0.5 - Math.asinh(Math.tan(lat * rad)) / (2 * Math.PI);
export function inSwitzerland({ lat, lon }) {
  let inside = false;
  for (const ring of rings) {
    let [x, y] = ring.at(-1);
    for (const [u, v] of ring) {
      if (y > lat != v > lat && lon < x + ((u - x) * (lat - y)) / (v - y))
        inside = !inside;
      x = u;
      y = v;
    }
  }
  return inside;
}
function mask(z, west, north, size) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.beginPath();
  for (const ring of rings) {
    for (const [i, [lon, lat]] of ring.entries()) {
      const x = 256 * ((0.5 + lon / 360) * 2 ** z - west),
        y = 256 * (mercator(lat) * 2 ** z - north);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  ctx.fill("evenodd");
  return canvas;
}
async function packed(z, paris) {
  const url = new URL(
    (paris ? "./paris/ign-" : "./grindelwald/swissimage-") + z + ".bin",
    import.meta.url,
  );
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw Error("Missing aerial image pack");
  const data = await response.arrayBuffer();
  const length = paris ? 39 : 67;
  const [zoom, west, north, ...sizes] = new Uint32Array(data, 0, length);
  if (
    zoom !== z ||
    sizes.reduce((s, n) => s + n, length * 4) !== data.byteLength
  )
    throw Error("Invalid imagery");
  let offset = length * 4;
  const tiles = sizes.map((size) => {
    const bytes = new Uint8Array(data, offset, size);
    offset += size;
    return new Blob([bytes], { type: "image/jpeg" });
  });
  return { west, north, tiles };
}
function upload(dev, texture, layer, canvas) {
  let source = canvas;
  for (let mipLevel = 0; mipLevel < 5; mipLevel++) {
    const width = canvas.width >> mipLevel;
    if (mipLevel) {
      const smaller = new OffscreenCanvas(width, width);
      smaller.getContext("2d").drawImage(source, 0, 0, width, width);
      source = smaller;
    }
    dev.queue.copyExternalImageToTexture(
      { source },
      { texture, mipLevel, origin: [0, 0, layer] },
      [width, width],
    );
  }
}
// Dunedin's 512 px files each cover a 2 x 2 square of standard XYZ tiles.
// Composite the regional mosaic under the outer layer to fill survey gaps.
export function inDunedin({ lat, lon }) {
  return Math.abs(lat + 45.87416) < 0.04 && Math.abs(lon - 170.50362) < 0.057;
}
async function dunedin(dev, texture, scene, progress, signal, tile, target) {
  const base =
    (location.hostname === "localweatherview.neilgordon.me"
      ? "https://tehoro.github.io"
      : "") + "/local-weather-view-nz/dunedin-v1/";
  const maps = Array(12).fill(0);
  let failures = 0,
    total = 0,
    detailed = 0;
  async function get(file) {
    const response = await fetch(base + file, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
    });
    if (!response.ok) throw Error("Dunedin imagery unavailable");
    return response;
  }
  let index;
  try {
    index = await (await get("tiles.json")).json();
  } catch {
    signal.throwIfAborted();
    failures++;
  }
  for (const [layer, z] of [14, 16, 18].entries()) {
    const n = 2 ** z,
      x = (0.5 + scene.lon / 360) * n,
      y = mercator(scene.lat) * n;
    const shift = n / (360 * Math.cos(scene.lat * rad));
    const west = 2 * Math.round((x + (target.east * shift) / 111.32) / 2) - 4,
      north =
        2 *
          Math.round(
            (y -
              (target.north * (1 + target.north * 0.000083) * shift) / 111.16) /
              2,
          ) -
        4;
    const canvas = new OffscreenCanvas(2048, 2048),
      ctx = canvas.getContext("2d");
    const jobs = [];
    let count = 0;
    for (let i = 0; i < 16; i++) {
      const col = i % 4,
        row = i >> 2,
        tx = west + 2 * col,
        ty = north + 2 * row;
      const name = tx + "-" + ty;
      const available = index?.[z]?.includes(name);
      if (layer && !available) continue;
      jobs.push(async () => {
        async function paint(source, isSurvey) {
          try {
            const img = await createImageBitmap(await source());
            ctx.drawImage(img, 512 * col, 512 * row, 512, 512);
            img.close();
            count++;
            if (isSurvey) detailed++;
          } catch {
            signal.throwIfAborted();
            failures++;
          }
        }
        if (!layer) await paint(() => tile(13, tx / 2, ty / 2), false);
        if (available)
          await paint(
            async () => (await get(z + "/" + name + ".webp")).blob(),
            true,
          );
      });
    }
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (jobs.length) {
          signal.throwIfAborted();
          await jobs.pop()();
        }
      }),
    );
    signal.throwIfAborted();
    if (!count) continue;
    total += count;
    // The nationwide fallback uses a smaller texture than the original survey.
    if (texture.width < canvas.width) {
      const reduced = new OffscreenCanvas(texture.width, texture.width);
      reduced
        .getContext("2d")
        .drawImage(canvas, 0, 0, texture.width, texture.width);
      upload(dev, texture, layer, reduced);
    } else upload(dev, texture, layer, canvas);
    const scale = n / (8 * 360 * Math.cos(scene.lat * rad));
    maps.splice(
      4 * layer,
      4,
      (x - west) / 8,
      (y - north) / 8,
      scale / 111.32,
      scale / 111.16,
    );
    progress([...maps], layer, !!detailed);
  }
  if (!total) throw Error("No aerial tiles available");
  return failures;
}

// Store compressed source blobs only. A moving mosaic mostly reuses its
// neighbours, including tiles from the initial Swiss and Paris packs.
const recent = new Map();
let bytes = 0;
function remember(key, blob) {
  if (recent.has(key)) {
    bytes -= recent.get(key).size;
    recent.delete(key);
  }
  recent.set(key, blob);
  bytes += blob.size;
  while (recent.size > 240 || bytes > 16 * 1024 * 1024) {
    const oldest = recent.keys().next().value;
    bytes -= recent.get(oldest).size;
    recent.delete(oldest);
  }
  return blob;
}
function centred(maps, layer, target) {
  const i = layer * 4;
  if (!maps?.[i + 2]) return false;
  const x = maps[i] + target.east * maps[i + 2],
    y =
      maps[i + 1] - target.north * (1 + target.north * 0.000083) * maps[i + 3];
  return Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) < 0.22;
}
export function needsAerial(scene, maps, target) {
  return ![0, 1, 2]
    .slice(0, scene.imagery === "EOX" ? 1 : 3)
    .every((i) => centred(maps, i, target));
}

export async function loadAerial(
  dev,
  texture,
  scene,
  usePack,
  progress,
  signal,
  target = { east: 0, north: 0 },
  previous = null,
) {
  const swiss = scene.imagery === "Swiss",
    french = scene.imagery === "IGN";
  const basemaps = scene.imagery === "Basemaps";
  const side = texture.width / 256,
    width = side * 256;
  const maps = previous ? [...previous] : Array(12).fill(0);
  let next = 0,
    total = 0,
    failures = 0;
  // Keep request starts below the WMTS fair-use rate, including near tile boundaries.
  async function tile(z, x, y) {
    const key = [scene.imagery, z, x, y].join("/");
    if (recent.has(key)) return remember(key, recent.get(key));
    const start = Math.max(performance.now(), next);
    next = start + 70;
    await new Promise((resolve) =>
      setTimeout(resolve, start - performance.now()),
    );
    signal.throwIfAborted();
    if (basemaps && failures >= 10) throw Error("LINZ unavailable");
    const r = await fetch(
      basemaps
        ? `https://lwv-linz.neilgordon.workers.dev/aerial/${z}/${x}/${y}.webp`
        : french
          ? `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILECOL=${x}&TILEROW=${y}`
          : !swiss
            ? `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`
            : "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/" +
              z +
              "/" +
              x +
              "/" +
              y +
              ".jpeg",
      { signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]) },
    );
    if (basemaps && [400, 401, 403, 429].includes(r.status)) failures = 10;
    if (!r.ok) throw Error("Imagery " + r.status);
    return remember(key, await r.blob());
  }
  if (scene.imagery === "LINZ")
    return dunedin(dev, texture, scene, progress, signal, tile, target);
  for (const [layer, z] of (basemaps
    ? [14, 16, 18]
    : swiss || french
      ? [13, 15, 16]
      : [13]
  ).entries()) {
    signal.throwIfAborted();
    const n = 2 ** z,
      x = (0.5 + scene.lon / 360) * n,
      y = mercator(scene.lat) * n;
    if (centred(previous, layer, target)) continue;
    const scale = n / (side * 360 * Math.cos(scene.lat * rad));
    const cx = x + (target.east * side * scale) / 111.32,
      cy =
        y -
        (target.north * (1 + target.north * 0.000083) * side * scale) / 111.16;
    const paris = french && scene.lat === 48.86255 && scene.lon === 2.288;
    const pack =
      (usePack || paris) &&
      !previous &&
      Math.max(Math.abs(cx - x), Math.abs(cy - y)) < 1
        ? await packed(z, paris).catch(() => null)
        : null;
    const west = pack?.west ?? Math.round(cx) - side / 2,
      north = pack?.north ?? Math.round(cy) - side / 2;
    const coverage = swiss
      ? mask(z, west, north, width)
      : new OffscreenCanvas(width, width);
    if (!swiss) coverage.getContext("2d").fillRect(0, 0, width, width);
    const small = new OffscreenCanvas(16, 16);
    const probe = small.getContext("2d", { willReadFrequently: true });
    // Test each tile against the national boundary before requesting it.
    const canvas = new OffscreenCanvas(width, width),
      ctx = canvas.getContext("2d");
    const queue = [];
    for (let i = 0; i < side * side; i++) {
      const col = i % side,
        row = Math.floor(i / side);
      probe.clearRect(0, 0, 16, 16);
      probe.drawImage(coverage, col * 256, row * 256, 256, 256, 0, 0, 16, 16);
      if (probe.getImageData(0, 0, 16, 16).data.some((v) => v))
        queue.push({ i, col, row });
    }
    let count = 0;
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (queue.length && failures < 10 && !signal.aborted) {
          const { i, col, row } = queue.shift();
          try {
            const blob = pack
              ? remember(
                  [scene.imagery, z, west + col, north + row].join("/"),
                  pack.tiles[i],
                )
              : await tile(z, west + col, north + row);
            const image = await createImageBitmap(blob);
            ctx.drawImage(image, col * 256, row * 256);
            image.close();
            count++;
          } catch {
            failures++;
          }
        }
      }),
    );
    signal.throwIfAborted();
    if (count) {
      ctx.globalCompositeOperation = "destination-in";
      ctx.filter = "blur(12px)";
      ctx.drawImage(coverage, 0, 0);
      ctx.filter = "none";
      ctx.drawImage(coverage, 0, 0);
      upload(dev, texture, layer, canvas);

      maps.splice(
        4 * layer,
        4,
        (x - west) / side,
        (y - north) / side,
        scale / 111.32,
        scale / 111.16,
      );
      total += count;
      progress([...maps], layer);
    }
    if (failures >= 10) break;
  }
  if (!total) throw Error("No imagery available");
  return failures;
}
