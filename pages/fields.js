// Only model requests pass through this reader. Scenery stays online.
// WRF chunk and surface filenames are unique within a single grid and run.
const measured = new Map();
let files;
export function mountFields(entries) {
  files = entries;
}
export function fieldSizes() {
  return Object.fromEntries(measured);
}

export async function field(url, wrf = false, options) {
  const key = url
    .split("?")[0]
    .split("/")
    .slice(wrf ? -1 : -2)
    .join("/");
  if (files) {
    const data = files.get(key);
    if (!data) throw Error("Missing case study field " + key);
    return new Response(data);
  }
  const response = await fetch(url, options);
  if (response.ok) {
    const size = Number(response.headers?.get("content-length"));
    measured.set(key, size || 0);
  }
  return response;
}

export function volumeRoot(m, chunk) {
  return m.rolling && (chunk + 1) * m.interval <= m.steps.length
    ? new URL("../../chunks/" + m.km + "/", m.base).href
    : m.base;
}
export function surfaceRoot(m) {
  return m.surfaceHours
    ? new URL("../../h" + m.surfaceHours + "/" + m.km + "/", m.base).href
    : m.base;
}

// Cloud-wind rows: [cell, three heights in km, hourly U/V pairs in m/s].
// Runs without manifest.wind store float32. "f16" runs store 16-bit rows:
// uint16 cell, uint16 heights in metres and float16 winds. Decode either
// to the float32 layout. Safari lacks Float16Array, so convert the bits.
export function windRows(buffer, hours, format) {
  const stride = 4 + 6 * hours;
  if (format === undefined) {
    if (buffer.byteLength % (4 * stride)) throw Error("Incomplete cloud winds");
    return new Float32Array(buffer);
  }
  if (format !== "f16") throw Error("Unknown cloud wind format");
  if (buffer.byteLength % (2 * stride)) throw Error("Incomplete cloud winds");
  const bits = new Uint16Array(buffer),
    rows = new Float32Array(bits.length);
  for (let i = 0; i < bits.length; i++) {
    const n = bits[i],
      column = i % stride;
    if (column === 0) rows[i] = n;
    else if (column < 4) rows[i] = n / 1000;
    else {
      const e = (n >> 10) & 31,
        m = n & 1023,
        sign = n & 32768 ? -1 : 1;
      rows[i] =
        e === 31
          ? (m ? NaN : sign * Infinity)
          : sign * (e ? 1 + m / 1024 : m / 512) * 2 ** (e - 15);
    }
  }
  return rows;
}
