import {removals} from "./scenery-fixes.mjs?v=70624ab96c65";
import {roadFootprints} from "./road-footprints.mjs?v=70624ab96c65";
import { wmo, skyTower, california, harbourBridge, giza, colorado, easternLandmarks, windWand, modelAreas } from "./landmark-meshes.js?v=70624ab96c65";
export { skyTower, california, harbourBridge, giza, colorado, easternLandmarks, windWand };
// Overture Maps buildings, ODbL. See tools/buildings.py for the tile layout.
export const attribution =
  "© OpenStreetMap contributors, Overture Maps Foundation";
const rad = Math.PI / 180;
export function district(areas, scene) {
  // Include launches outside the survey that can fly into it.
  const distance = a => Math.hypot((a.lat-scene.lat)*111.16,
    (a.lon-scene.lon)*111.32*Math.cos(scene.lat*rad));
  return areas.filter(
    (a) =>
      Math.abs(a.lat - scene.lat) * 111.16 < a.radius + 24 &&
      Math.abs(a.lon - scene.lon) * 111.32 * Math.cos(scene.lat * rad) <
        a.radius + 24,
  ).sort((a,b) => distance(a)-distance(b))[0];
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

let roofKeys;
async function hasRoof(key){
  if(!key.startsWith("b_"))return false;
  roofKeys??=fetch("./nz-roofs-v1.bin",{signal:AbortSignal.timeout(8000)})
    .then(async r=>{
      if(!r.ok)throw Error("Missing roof index");
      return new Set(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json());
    }).catch(e=>{
      console.warn("Roof index unavailable",e);
      return new Set();
    });
  return (await roofKeys).has(key);
}
export function roofTile(bytes){
  const length=new DataView(bytes).getUint32(0,true);
  const data=new Int16Array(bytes,4,length/2), models=new Map();
  for(let pos=4+length;pos<bytes.byteLength;){
    const index=new DataView(bytes).getUint32(pos,true);
    const [cx,cy,n,w]=new Int16Array(bytes,pos+4,4);
    if(index>=data.length||n<=0||n%3||w<=0||w%2)throw Error("Invalid roof section");
    const xyz=new Int16Array(bytes,pos+12,3*(n+w));
    models.set(index,{cx:cx*.1,cy:cy*.1,n,w,xyz});
    pos+=12+xyz.byteLength;
  }
  return {data,models};
}

// Cache geometry once. Only repack a tile when a roof crosses a distance band.
export function roofLevels(data,tile,ground){
  const starts=new Map(), ends=new Map();
  const base=mesh(data,{...tile,starts,roofs:null},ground);
  const fine=mesh(data,{...tile,starts:ends},ground);
  const [xx,yx,xy,yy]=tile.basis||[tile.scale,0,0,1];
  const parts=[];
  let cursor=0,capacity=base.length;
  for(const [i,m] of [...tile.roofs].sort((a,b)=>a[0]-b[0])){
    const next=i+5+data[i]+2*data[i+1]+data[i+2];
    const far=base.subarray(starts.get(i),starts.get(next));
    const near=fine.subarray(ends.get(i),ends.get(next));
    if(!near.length && !far.length)continue;
    const x=tile.x+xx*m.cx+xy*m.cy,y=tile.y+yx*m.cx+yy*m.cy;
    let mid=near;
    if(near.length>=far.length*1.2){
      mid=far.slice();
      // Keep the cheap hip on rectangles. Otherwise use the largest
      // measured facet, limiting its rise over the whole footprint.
      const v=m.xyz;
      let area=0,gx=0,gy=0;
      for(let j=0;j<m.n*3;j+=9){
        const a=v[j+3]-v[j],b=v[j+4]-v[j+1],c=v[j+5]-v[j+2];
        const d=v[j+6]-v[j],e=v[j+7]-v[j+1],f=v[j+8]-v[j+2];
        const det=a*e-b*d;
        if(Math.abs(det)>area){
          area=Math.abs(det);gx=(c*e-b*f)/det;gy=(a*f-c*d)/det;
        }
      }
      const slope=j=>(mid[j]-x)*(xx*gx+xy*gy)+(mid[j+1]-y)*(yx*gx+yy*gy);
      const hip=far.length>4*(6*data[i+1]+data[i+2]);
      let span=1.2;
      for(let j=0;j<mid.length;j+=4)span=Math.max(span,Math.abs(slope(j)));
      for(let j=0;j<mid.length;j+=4){
        if(mid[j+3]>0)mid[j+3]=near[3];
        if(!hip && mid[j+2]>far[2])mid[j+2]+=slope(j)*1.2/span;
      }
    }
    parts.push({prefix:base.subarray(cursor,starts.get(i)),x,y,levels:[near,mid,far],level:-1});
    capacity+=Math.max(0,near.length-far.length);
    cursor=starts.get(next);
  }
  const vertices=new Float32Array(capacity);
  return {vertices,length:0,pick(east,north,full){
    let changed=!this.length;
    for(const p of parts){
      const d=(east-p.x)**2+(north-p.y)**2;
      const level=full||d<(p.level===0?325:300)**2?0:d<(p.level===1?840:800)**2?1:2;
      if(level!==p.level){changed=true;p.level=level}
    }
    if(!changed)return false;
    let pos=0;
    for(const p of parts){
      vertices.set(p.prefix,pos);pos+=p.prefix.length;
      const chunk=p.levels[p.level];vertices.set(chunk,pos);pos+=chunk.length;
    }
    vertices.set(base.subarray(cursor),pos);
    this.length=pos+base.length-cursor;
    return true;
  }};
}

// Old Ōtaki expressway footprints checked against 1 m LiDAR and aerial
// imagery. Match by tile, first point in decimetres and vertex count so
// record order can change. A fitted roof always takes precedence.
const retiredFootprints = new Map([
  // Rāhui Road
  ["b_1782_5485", new Set([
    "3115/5876/4","2860/5684/4","2869/5977/4","2815/5119/4",
    "2831/5303/8","2581/5534/4","2556/5232/4","2682/4884/7",
    "2872/4817/4","2796/5099/4","3169/5012/8","3032/5352/4",
    "3135/5556/4","2530/5081/4","2293/5075/12",
  ])],
  // South of the Ōtaki River bridge
  ["b_1780_5484", new Set([
    "9883/1693/10","9622/1138/8","10099/901/4",
  ])],
  ["b_1781_5484", new Set([
    "166/1095/16","242/1110/8","560/969/4","769/804/6",
    "700/746/4","769/735/10","424/86/8",
  ])],
  ["b_1780_5483", new Set([
    "9925/9627/4","9785/9364/4","9890/9211/6","9733/9098/4",
    "9955/9133/4","9840/9008/4","9265/8869/8","8137/8670/6",
    "8316/8088/8","8722/7989/4","8744/7910/4","8789/7707/4",
  ])],
]);

export function mesh(data, tile, ground) {
  const excluded=retiredFootprints.get(tile.key);
  const conflicts=roadFootprints.get(tile.key);
  const extra=tile.refine && removals.get(tile.key);
  const legacy=excluded || extra || conflicts || tile.crossingRecords ? new Set() : null;
  // Coordinates are in metres relative to the launch, heights in metres MSL.
  // Each wall meets the lowest sampled ground, including on steep streets.
  // Simple pitched roofs on near-rectangular low buildings only.
  const hips = tile.hipped ? new Map() : null;
  let size = 0, landmark = -1, tower;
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
    // Only suppress reviewed structures matching the complete source footprint
    // and header, on both the measured roof and low-detail paths.
    const approved=tile.crossingRecords?.[i];
    if(approved && approved===data.slice(i,i+5+rings+2*n).join(",")){
      legacy.add(i);
      i+=5+rings+2*n+indices;
      continue;
    }
    if(legacy && !tile.roofs?.has(i)){
      const p=i+5+rings;
      if(excluded?.has(data[p]+"/"+data[p+1]+"/"+n) ||
         ((conflicts || extra) && !data[i+4] && (()=>{
           const sig=(data.subarray ? data.subarray(i,p+2*n) : data.slice(i,p+2*n)).join(",");
           return conflicts?.has(sig) || (extra && extra.includes(sig));
         })())){
        legacy.add(i);
        i+=5+rings+2*n+indices;
        continue;
      }
    }
    // Replace only the Auckland footprint whose first point falls on
    // the pod rim. Do so before allocating either level of detail.
    if (tile.tower && (data[i+3] === 3280 || tile.key==="b_1757_5920")) {
      const {x,y} = tile.tower;
      const first = i + 5 + rings;
      // The national footprint has an estimated height. Identify it in NZTM.
      let match=Math.hypot(tile.x + data[first]*.1*tile.scale - x,
                           tile.y + data[first+1]*.1 - y) < 24;
      if(tile.basis){
        let dx=0,dy=0;
        for(let j=0;j<n;j++){dx+=data[first+2*j];dy+=data[first+2*j+1]}
        match=Math.hypot(dx/(10*n)-109.816,dy/(10*n)-488.418)<10;
      }
      if (match) {
        landmark = i;
        tower = skyTower(x,y,ground(x,y));
      }
    }
    const model=tile.roofs?.get(i);
    if(model){
      size+=4*(model.n+3*model.w);
      i+=5+rings+2*n+indices;
      continue;
    }
    if(hips && n===4 && rings===1 && indices===6 && data[i+3]>=25 && data[i+3]<=72){
      const p=i+6;
      const side=(j,k)=>Math.hypot(data[p+j]-data[p+k],data[p+j+1]-data[p+k+1])*.1;
      const l=side(0,2), w=side(2,4), span=Math.min(l,w);
      if(span>3 && span<18 && Math.max(l,w)<34 && Math.abs(l-side(4,6))<.7 &&
          Math.abs(w-side(6,0))<.7 && Math.abs(side(0,4)-side(2,6))<.9){
        hips.set(i,{start:l>w?0:1, inset:.42*span/Math.max(l,w), rise:Math.min(2,span*.16)});
        size+=4*12;
      }
    }
    size += i === landmark ? tower.length : 4 * (6 * n + indices);
    i += 5 + rings + 2 * n + indices;
  }
  const out = new Float32Array(size);
  let offset = 0;
  for (let i = 0; i < data.length;) {
    const rings = data[i],
      n = data[i + 1],
      indices = data[i + 2],
      height = data[i + 3] / 10;
    tile.starts?.set(i,offset);
    const ends = i + 5,
      xy = ends + rings,
      roof = xy + 2 * n;
    if(tile.omit?.has(i)||legacy?.has(i)){i=roof+indices;continue}
    if (i === landmark) {
      out.set(tower,offset);
      offset += tower.length;
      i = roof + indices;
      continue;
    }
    const [xx,yx,xyNorth,yy]=tile.basis || [tile.scale,0,0,1];
    const x = (k) => tile.x + (xx*data[xy+2*k]+xyNorth*data[xy+2*k+1])*.1;
    const y = (k) => tile.y + (yx*data[xy+2*k]+yy*data[xy+2*k+1])*.1;
    let low = Infinity,
      high = -Infinity,
      sum = 0;
    for (let k = 0; k < n; k++) {
      const z = ground(x(k), y(k));
      low = Math.min(low, z);
      high = Math.max(high, z);
      sum += z;
    }
    // On sloping sites sample long wall runs as well as corners so a
    // retaining wall reaches the downhill surface. Preserve surveyed roofs.
    let foot=low;
    if(tile.refine && high-low>.65){
      for(let r=0,first=0;r<rings;r++){
        const last=data[ends+r];
        for(let k=first;k<last;k++){
          const j=k+1===last?first:k+1;
          const dx=x(j)-x(k),dy=y(j)-y(k);
          const count=Math.min(8,Math.ceil(Math.hypot(dx,dy)/5));
          for(let a=1;a<count;a++)foot=Math.min(foot,ground(x(k)+dx*a/count,y(k)+dy*a/count));
        }
        first=last;
      }
    }
    const hip=hips?.get(i);
    const top = Math.max(sum / n + height - (hip ? hip.rise*.35 : 0), high + Math.min(1.5, height * 0.4));
    const bottom = foot - 3;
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
    const model=tile.roofs?.get(i);
    if(model){
      const {cx,cy,n:count,w,xyz}=model;
      const base=Math.max(sum/n,high+Math.min(1.5,height*.4)-height);
      const material=[0x59616a,0x8d938e,0x616964,0x855f52,0xb8b8b2,0x454b50,0x67786f][seed%7];
      function point(k,kind,foot=false){
        const u=cx+xyz[k*3]*.01,v=cy+xyz[k*3+1]*.01;
        out[offset++]=tile.x+xx*u+xyNorth*v;
        out[offset++]=tile.y+yx*u+yy*v;
        out[offset++]=foot?bottom:base+xyz[k*3+2]*.01;
        out[offset++]=kind;
      }
      for(let j=0;j<count;j++)point(j,material);
      for(let j=count;j<count+w;j+=2){
        point(j,shade,true);point(j+1,shade,true);point(j,shade);
        point(j,shade);point(j+1,shade,true);point(j+1,shade);
      }
      i=roof+indices;continue;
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
    if(hip){
      const corners=Array.from({length:4},(_,j)=>(j+hip.start)%4);
      const [a,b,c,d]=corners;
      const ridge=(f,t)=>((1-t)*(f(a)+f(d))+t*(f(b)+f(c)))*.5;
      const material=[0x59616a,0x8d938e,0x616964,0x855f52,0xb8b8b2,0x454b50,0x67786f][seed%7];
      for(const v of [a,b,5,a,5,4,b,c,5,c,d,4,c,4,5,d,a,4]){
        if(v<4)vertex(v,top,material);
        else{
          const t=v===4?hip.inset:1-hip.inset;
          out.set([ridge(x,t),ridge(y,t),top+hip.rise,material],offset);
          offset+=4;
        }
      }
    }else for (let k = 0; k < indices; k++) vertex(data[roof + k], top, 10 + seed % 7);
    i = roof + indices;
  }
  tile.starts?.set(data.length,offset);
  return tile.omit?out.subarray(0,offset):out;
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
    // City skyline sections and NZTM detail tiles have different origins.
    // Regroup by footprint centre once so the draw pass skips loaded tiles.
    if(tile.nationalKey){
      const groups=new Map();
      const ox=tile.x+x*1000*tile.scale,oy=tile.y+y*1000;
      for(let j=i;j<i+words;){
        const n=data[j+1],start=j+5+data[j],end=start+2*n+data[j+2];
        if(!n || end>i+words || end<=j)throw Error("Invalid skyline footprint");
        let dx=0,dy=0;
        for(let k=start;k<start+2*n;k+=2){dx+=data[k];dy+=data[k+1]}
        const key=tile.nationalKey(ox+dx*.1*tile.scale/n,oy+dy*.1/n);
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(data.subarray(j,end));
        j=end;
      }
      for(const [key,rows] of groups){
        const merged=new Int16Array(rows.reduce((len,r)=>len+r.length,0));
        let at=0;
        for(const row of rows){merged.set(row,at);at+=row.length}
        const part=mesh(merged,{x:ox,y:oy,scale:tile.scale,tower:tile.tower},ground);
        parts.push(part);
        ranges.push({key,first:count,count:part.length/4});
        count+=part.length/4;
      }
      i+=words;
      continue;
    }
    const part = mesh(data.subarray(i, i+words), {
      x: tile.x + x * 1000 * tile.scale, y: tile.y + y * 1000, scale: tile.scale, tower: tile.tower,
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

// Only replace the original WMO footprint in Geneva's detailed tile.
// Its 14 m block falls below the 22 m skyline threshold.
export function withoutWmo(data) {
  for(let i=0;i<data.length;){
    const start=i+5+data[i],n=data[i+1],end=start+2*n+data[i+2];
    if(!n || end>data.length || end<=i)throw Error("Invalid Geneva tile");
    if(n===17 && data[i+3]===140){
      let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity;
      for(let j=start;j<start+2*n;j+=2){
        l=Math.min(l,data[j]);r=Math.max(r,data[j]);
        b=Math.min(b,data[j+1]);t=Math.max(t,data[j+1]);
      }
      if(Math.abs((l+r)*.05-95)<5 && Math.abs((b+t)*.05-250)<5 && r-l>1150){
        const rest=new Int16Array(data.length-end+i);
        rest.set(data.subarray(0,i));rest.set(data.subarray(end),i);
        return rest;
      }
    }
    i=end;
  }
  return data;
}
const headquarters={lat:46.2232583,lon:6.1462425};
function stations(data,scene,ground,area){
 const scale=Math.cos(scene.lat*rad)/Math.cos(area.lat*rad);
 const x=(area.lon-scene.lon)*111320*Math.cos(scene.lat*rad),y=(area.lat-scene.lat)*111160;
 const vertices=new Float32Array(data.reduce((s,g)=>s+g[2].length,0));
 let j=0;
 for(const [cx,cy,v] of data){
   const z=ground(x+cx*.01*scale,y+cy*.01);
   for(let i=0;i<v.length;i+=4){
     vertices[j++]=x+v[i]*.01*scale;
     vertices[j++]=y+v[i+1]*.01;
     const base=area.name==="ross" && cx===0 && cy===0 ? ground(vertices[j-2],vertices[j-1]) : z;
     vertices[j++]=base+v[i+2]*.01;
     vertices[j++]=v[i+3];
   }
 }
 return vertices;
}
export function stream(device, area, scene, ground, redraw, status, areas = [area]) {
  const group = [["boulder","denver"],["la","santamonica"],["wellington","lowerhutt"]].find(g=>g.includes(area.name));
  const districtGroup = areas.filter(a => group?.includes(a.name));
  const inColorado = group?.includes("boulder");
  let lastPack,model,modelTerrain,followDetail;
  const loaded = new Map(),
    pending = new Map(),
    retries = new Map();
  let queue = [],
    last,
    epoch = 0,
    terrainVersion = 0;
  const tower = area.name === "auckland" ? {
    x: (174.762184 - scene.lon) * 111320 * Math.cos(scene.lat * rad),
    y: (-36.848466 - scene.lat) * 111160,
  } : undefined;
  let eye=[0,0,true], pendingRoofs=[],settleRoof=0;
  function repack(entry){
    const l=entry.lod;
    if(l?.pick(...eye)){
      device.queue.writeBuffer(entry.buffer,0,l.vertices,0,l.length);
      entry.count=l.length/4;
      entry.revision=(entry.revision||0)+1;
    }
  }
  function upload(tile, data) {
    tile.tower = tower;
    tile.hipped = tile.key.startsWith("b_");
    tile.refine=!!tile.hipped;
    tile.crossingRecords=tile.refine && scene.crossings?.records[tile.key];
    const lod=tile.roofs?.size?roofLevels(data,tile,ground):null;
    lod?.pick(...eye);
    const omit=area.survey && liveDetail(data,tile,ground,area);
    const bonn=area.bonnRoofs && improved(data,tile,ground,area);
    const { vertices, ranges } = bonn ? {vertices:bonn} : omit ? {vertices:mesh(data,{...tile,omit},ground)} : lod || (tile.key==="wmo" ? {vertices:stations(data,scene,ground,headquarters)} : tile.key==="stations" ? {vertices:stations(data,scene,ground,area.nationalTiles ? areas.find(a=>a.name==="otakicamp") : area)} : tile.key === "wand" ? {vertices:windWand(scene,ground,...data)} : tile.key === "east" ? {vertices:easternLandmarks(area.name,scene,ground,area.anchor)} : tile.key === "california" ? {vertices:california(area.name,scene,ground)} : tile.key === "colorado" ? {vertices:colorado(area.name,scene,ground)} : tile.key === "giza" ? {vertices:giza(scene,ground)} : tile.key === "bridge"
      ? { vertices: harbourBridge(scene, ground) }
      : tile.key === "skyline"
      ? skylineMesh(data, tile, ground) : { vertices: mesh(data, tile, ground) });
    const buffer = device.createBuffer({
      size: Math.max(16,vertices.byteLength),
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    if(vertices.byteLength)device.queue.writeBuffer(buffer, 0, vertices);
    loaded.get(tile.key)?.buffer.destroy();
    loaded.set(tile.key, {
      buffer,
      lod, count: (lod?.length ?? vertices.length) / 4,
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
      if(await hasRoof(key)){
        try{
          const r=await fetch("https://lwv-nz-residential.neilgordon.workers.dev/roofs-v1/"+key,{signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(8000)])});
          if(!r.ok)throw Error("missing roof tile");
          const {data,models}=roofTile(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
          if(ctl.signal.aborted)return;
          tile.roofs=models;
          upload(tile,data);
          retries.delete(key);redraw();return;
        }catch(e){
          if(ctl.signal.aborted)return;
          tile.roofs=null;console.warn("Roof fallback",key,e);
        }
      }
      const response = await fetch(
        key.startsWith("b_") ? "https://lwv-nz-residential.neilgordon.workers.dev/v1/"+key : "./buildings-v1/" + (key==="stations" && area.nationalTiles ? "otakicamp" : area.name) + "/" + key + ".bin" +
          (area.revision ? "?v="+area.revision : area.name === "boulder" && (key === "skyline" || key === "-2_-4") ? "?v=2" : ""),
        {
          signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(12000)]),
        },
      );
      if (!response.ok) throw Error("Missing building tile");
      const bytes = await new Response(
        response.body.pipeThrough(new DecompressionStream("gzip")),
      ).arrayBuffer();
      if (ctl.signal.aborted) return;
      const data=key==="stations" ? JSON.parse(new TextDecoder().decode(bytes)) : new Int16Array(bytes);
      upload(tile,area.name==="geneva" && key==="0_2" ? withoutWmo(data) : data);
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
        queue.push(last.tiles.find(t => t.key === key));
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
    follow(east, north, height, enabled, detail, wind=[0,0], full=true, capture=false, settled=false) {
      if(enabled){
        if(full!==eye[2] || Math.hypot(east-eye[0],north-eye[1])>=32){
          eye=[east,north,full];
          pendingRoofs=[...loaded.values()].filter(entry=>entry.lod);
          clearTimeout(settleRoof);
          // The adaptive camera can already have waited for release. Keep the tile budget.
          settleRoof=full && !settled && !capture && pendingRoofs.length ?
            setTimeout(()=>{settleRoof=0;redraw()},100):0;
        }
        if(capture){clearTimeout(settleRoof);settleRoof=0}
        if(!settleRoof && pendingRoofs.length){
          let limit=capture ? Infinity : 3;
          while(pendingRoofs.length && limit-->0){
            const item=pendingRoofs.pop();
            if(loaded.get(item.tile.key)===item)repack(item);
          }
          if(pendingRoofs.length)requestAnimationFrame(()=>redraw());
        }
      }
      if (districtGroup.length > 1) {
        const next = district(districtGroup, {
          lat: scene.lat + north/111160,
          lon: scene.lon + east/(111320*Math.cos(scene.lat*rad)),
        });
        if (next && next !== area && Math.hypot(
            (scene.lat + north/111160 - area.lat)*111160,
            (scene.lon-area.lon)*111320*Math.cos(scene.lat*rad)+east) > area.radius*1000) {
          for (const ctl of pending.values()) ctl.abort();
          for (const entry of loaded.values()) entry.buffer.destroy();
          loaded.clear();
          retries.clear();
          area = next;
          last = null;
        }
      }
      const active = enabled && height <= 1800;
      if(area.survey){
        if(active){
          followDetail ??= streamSurvey(area,scene,redraw);
          followDetail(east,north);
        }
        if(lastPack!==area.live || modelTerrain!==detail){
          const changed=lastPack!==area.live;
          lastPack=area.live;
          modelTerrain=detail;
          model?.buffer.destroy();
          model=lastPack?detailedBuffer(lastPack,device,ground):null;
          if(changed){
            for(const entry of [...loaded.values()]){
              if(/^[-0-9]+_[-0-9]+$/.test(entry.tile?.key))upload(entry.tile,entry.data);
            }
            last=null;
          }
        }
        if(active&&model)loaded.set('survey',model);
        else loaded.delete('survey');
      }
      const skyline = enabled && area.skyline && height <= 10000;
      const wand = skyline && area.name === "newplymouth";
      if (wand) {
        const prev=loaded.get("wand")?.data;
        if(!prev || Math.hypot(wind[0]-prev[0],wind[1]-prev[1])>.03)
          upload({key:"wand"},wind);
      }
      if (
        last &&
        last.active === active && last.skyline === skyline &&
        last.detail === detail &&
        Math.hypot(east - last.east, north - last.north) < 150
      )
        return;
      const tiles = !active ? [] : area.nationalTiles ? area.nationalTiles(area,scene,east,north) : nearby(area,scene,east,north,height);
      if(skyline && area.name==="geneva"){
        const tile={key:"wmo"};
        if(!loaded.has(tile.key))upload(tile,wmo());
        tiles.push(tile);
      }
      if((area.name==="ross" || area.name==="otakicamp" || area.name==="marchissy") && active && Math.hypot((scene.lon-area.lon)*111320*Math.cos(scene.lat*rad)+east,(scene.lat-area.lat)*111160+north)<5500) tiles.push({key:"stations"});
      if(area.nationalTiles && area.name!=="otakicamp" && active){
        const camp=areas.find(a=>a.name==="otakicamp");
        if(camp && Math.hypot((scene.lon-camp.lon)*111320*Math.cos(scene.lat*rad)+east,(scene.lat-camp.lat)*111160+north)<2400)
          tiles.push({key:"stations"});
      }
      if (skyline) {
        const cos = Math.cos(scene.lat * rad);
        tiles.unshift({
          key: "skyline", nationalKey:area.nationalKey,
          x: (area.lon - scene.lon) * 111320 * cos,
          y: (area.lat - scene.lat) * 111160,
          scale: cos / Math.cos(area.lat * rad),
        });
      }
      if (skyline && (area.anchor?.length || modelAreas.includes(area.name) || ["sf","la"].includes(area.name))) {
        const tile = {key:["sf","la"].includes(area.name) ? "california" : "east"};
        if (!loaded.has(tile.key)) upload(tile);
        tiles.push(tile);
      }
      if (skyline && area.name === "auckland") {
        const bridge = { key: "bridge" };
        if (!loaded.has(bridge.key)) upload(bridge);
        tiles.push(bridge);
      }
      if (skyline && (inColorado || area.name === "cairo")) {
        const tile={key:inColorado ? "colorado" : "giza"};
        if(!loaded.has(tile.key)) upload(tile);
        tiles.push(tile);
      }
      if (wand) tiles.push({key:"wand"});
      const wanted = new Set(tiles.map((t) => t.key));
      for (const [key, ctl] of pending) if (!wanted.has(key)) ctl.abort();
      if (last?.detail !== detail) terrainVersion++;
      const version = ++epoch;
      const refresh = [];
      for (const [key, entry] of loaded) {
        if(key==="survey")continue;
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

// Only the local catalogue determines the survey source.
export function surveyAt(scene){
 const {lat:a,lon:b}=scene;
 if(a>=48.10&&a<=48.33&&b>16.15&&b<16.61)return 'wi';
 if(a>=48.20&&a<=48.39&&b>14.21&&b<14.43)return 'li';
 if(!scene.regionalChoice)return;
 return scene.regionalChoice
}
function streamSurvey(area,scene,redraw){
 const worker=new Worker("./roof-worker.js?v=70624ab96c65"),kind=area.survey;
 let previous,version=0;
 worker.onerror=()=>{area.live=null;redraw()};
 worker.onmessage=({data:r})=>{
  if(r.version!==version)return;
  if(r.error||!r.count){
    if(r.done||r.error){area.live=null;area.notify('No local roof detail',false,true);redraw()}
    return
  }
  area.live={data:r.data,mask:r.mask,x:r.x,y:r.y};
  area.notify(r.count.toLocaleString()+' parts'+(r.done?(r.tiles<r.total?' · partial':''):' · loading…'),true,r.done);
  redraw()
 };
 return (x,y)=>{
  if(previous&&Math.hypot(previous[0]-x,previous[1]-y)<175)return;
  previous=[x,y];area.notify('Loading roofs…',!!area.live,false);
  worker.postMessage({lat:scene.lat,lon:scene.lon,position:previous,kind,version:++version})
 }
}
function covered(data,tile,i,live){
 const n=data[i+1],xy=i+5+data[i],end=xy+2*n,stop=end+data[i+2];
 let sum=0,hit=0;
 for(let j=end;j<stop;j+=3){
  const a=xy+data[j]*2,b=xy+data[j+1]*2,c=xy+data[j+2]*2;
  const size=Math.abs((data[b]-data[a])*(data[c+1]-data[a+1])-(data[c]-data[a])*(data[b+1]-data[a+1]));
  const x=Math.floor(tile.x+tile.scale*(data[a]+data[b]+data[c])/30-live.x);
  const y=Math.floor(tile.y+(data[a+1]+data[b+1]+data[c+1])/30-live.y);
  if(x>=0&&y>=0&&x<1280&&y<1280&&live.mask[y*1280+x])hit+=size;
  sum+=size
 }
 return hit>sum*.32
}
function liveDetail(data,tile,ground,area){
 const live=area.live;
 if(!live||!/^[-0-9]+_[-0-9]+$/.test(tile.key)||tile.x>live.x+1280||tile.x+tile.scale*1000<live.x||tile.y>live.y+1280||tile.y+1000<live.y)return;
 const omit=new Set();
 for(let i=0;i<data.length;i+=5+data[i]+2*data[i+1]+data[i+2])if(covered(data,tile,i,live))omit.add(i);
 if(omit.size)return omit
}
function detailedBuffer(live,device,ground){
 const out=new Float32Array(live.data.length),a=live.data;let k=0;
 for(let i=0;i<a.length;){
  const x=a[i++],y=a[i++],n=a[i++],z=ground(x,y);
  const seed=(Math.round(x*7+y*13)>>>0)%127;
  const roof=[0x705759,0x75645d,0x864f3b,0x616665,0x985947,0x666064][seed%6],wall=-1-(128+seed);
  for(const end=i+n;i<end;i+=4){
   out[k++]=a[i];out[k++]=a[i+1];out[k++]=z+(a[i+2]<.06?-3:a[i+2]);out[k++]=a[i+3]?roof:wall
  }
 }
 const buffer=device.createBuffer({size:Math.max(16,k*4),usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 if(k)device.queue.writeBuffer(buffer,0,out.subarray(0,k));
 return {buffer,count:k/4,tile:{key:"survey"}}
}

import {centers,match} from './bonn-match.mjs?v=70624ab96c65';
export async function loadPack(area,scene){
 if(!centers[area.name])return;
 const [lat,lon]=centers[area.name],dx=(lon-scene.lon)*111320*Math.cos(scene.lat*rad),dy=(lat-scene.lat)*111160;
 if(Math.hypot(dx,dy)>1600)return;
 const r=await fetch('./'+area.name+'.bin',{signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('Missing roof survey');
 const raw=new Int16Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
 const scale=Math.cos(scene.lat*rad)/Math.cos(lat*rad);
 const byKey=new Map();
 for(let i=0;i<raw.length;){
  let n=raw[i]&65535,cx=raw[i+2]/50*scale+dx,cy=raw[i+3]/50+dy;i+=4;
  if(!n||n%3||i+n*4>raw.length)throw Error('Bad roof geometry');
  let ix=Math.floor(((cx-dx)/scale+(lon-area.lon)*111320*Math.cos(lat*rad))*Math.cos(area.lat*rad)/Math.cos(lat*rad)/1000);
  let iy=Math.floor(((cy-dy)+(lat-area.lat)*111160)/1000),key=ix+'_'+iy;
  if(!byKey.has(key))byKey.set(key,[]);
  byKey.get(key).push({cx,cy,i,n});i+=4*n;
 }
 area.bonnRoofs={byKey,raw,scale,dx,dy};
}
function improved(data,tile,ground,area){
 const p=area.bonnRoofs;if(!p||!/^[-0-9]+_[-0-9]+$/.test(tile.key))return;
 const {raw,byKey,scale,dx,dy}=p,items=byKey.get(tile.key)||[];
 const [len,skip]=match[area.name][tile.key]||[];
 if(!items.length&&!skip)return;
 if(skip&&len!==data.length)return;
 const base=mesh(data,{...tile,omit:new Set(skip)},ground);
 const out=new Float32Array(base.length+items.reduce((s,v)=>s+v.n*4,0));
 out.set(base);let k=base.length;
 for(const {i,n,cx,cy} of items){
  const level=ground(cx,cy),seed=(i>>2)%127;
  const roof=[0x705759,0x75645d,0x864f3b,0x616665,0x985947,0x666064][seed%6];
  const wall=-1-(128+seed);
  for(let j=i;j<i+n*4;j+=4){
   out[k++]=raw[j]/50*scale+dx;out[k++]=raw[j+1]/50+dy;
   out[k++]=level+(raw[j+2]===0?-3:raw[j+2]/50);
   out[k++]=raw[j+3]?roof:wall;
  }
 }
 return out;
}
