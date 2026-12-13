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
export async function loadAerial(
  dev,
  texture,
  scene,
  usePack,
  progress,
  signal,
) {
  const swiss = scene.imagery === "Swiss",
    french = scene.imagery === "IGN";
  const side = usePack ? 8 : 6,
    width = side * 256;
  const maps = Array(12).fill(0);
  let next = 0,
    total = 0,
    failures = 0;
  // Keep request starts below the WMTS fair-use rate, including near tile boundaries.
  async function tile(z, x, y) {
    const start = Math.max(performance.now(), next);
    next = start + 70;
    await new Promise((resolve) =>
      setTimeout(resolve, start - performance.now()),
    );
    signal.throwIfAborted();
    const r = await fetch(
      french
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
    if (!r.ok) throw Error("Imagery " + r.status);
    return r.blob();
  }
  for (const [layer, z] of (swiss || french ? [13, 15, 16] : [13]).entries()) {
    signal.throwIfAborted();
    const n = 2 ** z,
      x = (0.5 + scene.lon / 360) * n,
      y = mercator(scene.lat) * n;
    const paris = french && scene.lat === 48.86255 && scene.lon === 2.288;
    const pack =
      usePack || paris ? await packed(z, paris).catch(() => null) : null;
    const west = pack?.west ?? Math.round(x) - side / 2,
      north = pack?.north ?? Math.round(y) - side / 2;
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
            const blob =
              pack?.tiles[i] ?? (await tile(z, west + col, north + row));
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
      const scale = n / (side * 360 * Math.cos(scene.lat * rad));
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
