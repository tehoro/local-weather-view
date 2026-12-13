// Swiss Web Mercator JPEG tiles, packed without recompression. ©swisstopo.
async function upload(dev, texture, z, layer, scene) {
  const url = new URL(
    "./grindelwald/swissimage-" + z + ".bin",
    import.meta.url,
  );
  const response = await fetch(url);
  if (!response.ok) throw Error("Missing SWISSIMAGE layer");
  const data = await response.arrayBuffer();
  const [zoom, west, north, ...sizes] = new Uint32Array(data, 0, 67);
  if (zoom !== z || sizes.reduce((s, n) => s + n, 268) !== data.byteLength)
    throw Error("Invalid imagery");
  const canvas = new OffscreenCanvas(2048, 2048);
  const ctx = canvas.getContext("2d", { alpha: false });
  let offset = 268;
  for (let row = 0; row < 8; row++) {
    const images = await Promise.all(
      sizes.slice(row * 8, row * 8 + 8).map((size) => {
        const bytes = new Uint8Array(data, offset, size);
        offset += size;
        return createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
      }),
    );
    images.forEach((image, col) => {
      ctx.drawImage(image, col * 256, row * 256);
      image.close();
    });
  }
  let source = canvas;
  for (let mipLevel = 0; mipLevel < 5; mipLevel++) {
    const width = 2048 >> mipLevel;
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
  const phi = (scene.lat * Math.PI) / 180,
    n = 2 ** z;
  const x = (0.5 + scene.lon / 360) * n - west;
  const y = (0.5 - Math.asinh(Math.tan(phi)) / (2 * Math.PI)) * n - north;
  // Coordinates within the 8 x 8 tile mosaic and UV change per km.
  return [
    x / 8,
    y / 8,
    n / (8 * 360 * 111.32 * Math.cos(phi)),
    n / (8 * 360 * 111.16 * Math.cos(phi)),
  ];
}
export async function loadAerial(dev, texture, scene) {
  const result = [];
  for (const [index, z] of [13, 15, 16].entries()) {
    result.push(...(await upload(dev, texture, z, index, scene)));
  }
  return result;
}
