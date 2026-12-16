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
