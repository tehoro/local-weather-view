// DWD ICON. One compressed tile for the timeline, three binary16 fields
// per hour (kg/m² instantaneous rain, hourly grid and convective rain in mm).
const cache = new Map();
export async function rainInputs(m, name, n, load) {
  const path = m.base + "200/" + name;
  if (!cache.has(path)) {
    if (cache.size >= 24) cache.delete(cache.keys().next().value);
    cache.set(path, load(path).then(bytes => {
      if (bytes.byteLength !== n * 6 * m.steps.length)
        throw Error("Incomplete ICON rain columns");
      return new Uint16Array(bytes);
    }).catch(e => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}

// Top-down ICON grid. Preserve the instantaneous grid-scale column mass.
// Approximate melting and evaporation with dry-bulb temperature and the
// surface constraint. A preceding hour of rain alone cannot generate a bow.
export function profile(z, temp, cloud, ground, n, i, mass, rate, conv, out, weights) {
  const L = z.length / n;
  if (!(mass > 0.00001 || conv > 0.01)) return;
  let source = 0, total = 0, surface = 0;
  for (let k = 0; k < L; ++k) {
    const j = i + k*n, h = z[j] - ground;
    // Taper precipitation above its source. Cold cloud ice can seed rain.
    source = Math.max(source, Math.min(1,cloud[j]/100));
    const melt = temp[j] === 255 ? 0 : Math.min(1, Math.max(0,(temp[j]-146)/8));
    const dz = k === L-1 ? h + (z[j-n]-z[j])/2 :
      (k ? z[j-n]-z[j+n] : 2*(z[j]-z[j+n]))/2;
    const w = h < 0 ? 0 : melt * Math.max(source, mass > 0 ? 0.25*Math.exp(-h/1400) : 0);
    weights[k] = w;
    total += w * Math.max(0,dz);
    if (k === L-1) surface = w;
  }
  if (total <= 0 || !Number.isFinite(total)) return;
  // 4 m/s bulk fall speed. For virga, reduce near-ground rain gradually.
  const fraction = mass > 0 && surface > 0 ?
    Math.min(1, rate * total / (14400 * mass * surface)) : 1;
  let adjusted = 0;
  for (let k = 0; k < L; k++) {
    const j = k*n+i, h = Math.max(0,z[j]-ground);
    const dz = k === L-1 ? h + (z[j-n]-z[j])/2 :
      (k ? z[j-n]-z[j+n] : 2*(z[j]-z[j+n]))/2;
    weights[k] *= 1 - (1-fraction)*Math.exp(-h/450);
    adjusted += weights[k]*Math.max(0,dz);
  }
  // Parameterised convection is an hourly mean. Only admit a conservative
  // component with supporting cloud and a warm layer down to the ground.
  const extra = source > .5 && surface > .3 ? Math.min(conv, 10)/14.4 * .35 : 0;
  if (adjusted < 1) return;
  for (let k = 0; k < L; ++k) {
    const q = mass * 1000 * weights[k] / adjusted + extra * weights[k];
    out[k*n+i] = Math.min(255,Math.round(20*Math.log1p(1e4*q)));
  }
}
export function estimatedRain(grid, frame, columns, t, n, L, halves) {
  if (t < 0 || frame.byteLength !== n*(16+3*L)) throw Error("Missing ICON temperature");
  const z = new Uint16Array(grid.slice(11*n)), ground = new Int16Array(grid,8*n,n);
  const cloud = new Uint8Array(frame,16*n,L*n), temp = new Uint8Array(frame,(16+2*L)*n,L*n);
  const out = new Uint8Array(n*L), weights = new Float64Array(L);
  for (let i = 0; i < n; ++i) {
    const j = (3*t)*n+i;
    profile(z,temp,cloud,ground[i],n,i,halves[columns[j]],halves[columns[j+n]],halves[columns[j+2*n]],out,weights);
  }
  return out;
}
