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

// Approximate Auckland Harbour Bridge in metres MSL. The motorway centreline
// follows Overture transportation. Span layout follows NZTA's 2025 assessment,
// figure 1-1. The deck profile and truss details are illustrative.
export function harbourBridge(scene, ground) {
  const scale = 111320 * Math.cos(scene.lat * rad);
  const route = [
    [174.74235,-36.835646],[174.74972,-36.82449],[174.75007,-36.82383],
    [174.75027,-36.82332],[174.750345,-36.822766],
  ].map(([lon,lat]) => [(lon-scene.lon)*scale,(lat-scene.lat)*111160]);
  const stations = [0];
  for (let i=1; i<route.length; i++) {
    stations.push(stations[i-1]+Math.hypot(route[i][0]-route[i-1][0],route[i][1]-route[i-1][1]));
  }
  const length=stations.at(-1);
  const south=ground(...route[0]), north=ground(...route.at(-1));
  function point(d, offset, z) {
    let i=1;
    while (i<stations.length-1 && stations[i]<d) i++;
    const [x,y]=route[i-1], span=stations[i]-stations[i-1];
    const dx=(route[i][0]-x)/span, dy=(route[i][1]-y)/span;
    return [x+dx*(d-stations[i-1])+dy*offset,y+dy*(d-stations[i-1])-dx*offset,z];
  }
  function deck(d) {
    return 51 - (51-(d<820?south:north)) * ((d-820)/(d<820?820:length-820))**2;
  }
  const out=[];
  // Closed rectangular beams with horizontal transverse and vertical axes.
  function beam(a,b,width,depth,kind) {
    const [x,y,z]=a, dx=b[0]-x, dy=b[1]-y, dz=b[2]-z;
    const len=Math.hypot(dx,dy,dz), flat=Math.hypot(dx,dy);
    const u=flat ? -dy/flat : 1, v=flat ? dx/flat : 0;
    const corners=[];
    for (const c of [a,b]) for(const i of [-width/2,width/2]) for(const j of [-depth/2,depth/2])
      corners.push([c[0]+u*i-v*dz*j/len,c[1]+v*i+u*dz*j/len,c[2]+flat*j/len,kind]);
    function quad(i,j,k,l) {
      for (const q of [i,j,k,i,k,l]) out.push(...corners[q]);
    }
    quad(0,1,3,2);quad(4,5,7,6);quad(0,4,5,1);quad(2,6,7,3);quad(0,4,6,2);quad(1,5,7,3);
  }
  // 30 asphalt, 31 steel, 32 concrete, 33 road markings.
  for(let d=0;d<length;d+=12){
    const e=Math.min(length,d+12);
    function strip(y,h,w,t,k){
      beam(point(d-.15,y,deck(d)+h),point(e+.15,y,deck(e)+h),w,t,k);
    }
    strip(0,-.6,33,1.2,30);
    for(const side of [-1,1]){
      strip(side*12,-2.1,8,2.1,31);
      strip(side*16,.45,.48,1,32);
      strip(side*7.9,.48,.48,1,32);
      for(const lane of [4,12])
        beam(point(d,side*lane,deck(d)+.035),point(d+4,side*lane,deck(d+4)+.035),.16,.05,33);
    }
    strip(0,.35,.44,.85,32);
  }
  const supports=[108,208,308,408,508,696,939.8,1128];
  function pier(d,main){
    const h=deck(d)-3;
    if(h<1)return;
    for (const side of [-1,1]){
      const y=side*(main?6:9);
      beam(point(d,y,-4),point(d,y,h),main?7:3,main?8:3,32);
    }
    beam(point(d,-15,h-.8),point(d,15,h-.8),main?7:3,2.4,32);
    if(main)beam(point(d,-11,.4),point(d,11,.4),10,3.6,32);
  }
  for(const d of supports)pier(d,true);
  for(let d=25;d<108;d+=24)pier(d,false);
  for(let d=1158;d<length;d+=30)pier(d,false);
  for(let i=1;i<supports.length;i++){
    const a=supports[i-1], b=supports[i], panels=Math.ceil((b-a)/12);
    function chord(j,side,top){
      const d=a+(b-a)*j/panels;
      const arch=Math.max(0,1-((d-818)/288)**2);
      const z=top ? deck(d)-1+34*arch : deck(d)-9+5*arch-5*Math.abs(2*j/panels-1)**3;
      return point(d,side*7.9,z);
    }
    for(let j=0;j<panels;j++){
      for(const side of [-1,1]){
        const lo=chord(j,side,false),hi=chord(j,side,true);
        beam(hi,chord(j+1,side,true),1.15,1.28,31);
        beam(lo,chord(j+1,side,false),1.05,1.1,31);
        beam(lo,hi,.73,.8,31);
        beam(j%2?hi:lo,chord(j+1,side,!(j%2)),.76,.86,31);
      }
      if(chord(j,1,true)[2]>deck(a+(b-a)*j/panels)+7){
        beam(chord(j,-1,true),chord(j,1,true),.7,.8,31);
        beam(chord(j,-1,true),chord(j+1,1,true),.46,.5,31);
      }
    }
  }
  return new Float32Array(out);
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
    const { vertices, ranges } = tile.key === "bridge"
      ? { vertices: harbourBridge(scene, ground) }
      : tile.key === "skyline"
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
      const skyline = enabled && area.skyline && height <= 10000;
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
      if (skyline && area.name === "auckland") {
        const bridge = { key: "bridge" };
        if (!loaded.has(bridge.key)) upload(bridge);
        tiles.push(bridge);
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
