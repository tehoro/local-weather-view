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

// SkyCity heights above street level and the pod section in D. Turkington,
// Sky Tower (Engineering NZ). Cladding, bracing and antenna details are
// illustrative. Keep the same centre in the survey and the rotating view.
export function skyTower(x, y, base) {
  const out = [];
  const concrete=40, silver=41, glass=42, dark=43, white=44, red=45;
  const tau = 2*Math.PI;
  const polar = (r,a,z) => [r*Math.cos(a),r*Math.sin(a),z];
  function face(a,b,c,d,material) {
    for(const p of [a,b,c,a,c,d]) out.push(x+p[0],y+p[1],base+p[2],material);
  }
  // Each row gives the upper rim height, radius and finish of a band.
  function turn(profile, sides=64) {
    for(let j=1;j<profile.length;j++) {
      const [z,r]=profile[j-1], [h,s,m]=profile[j];
      for(let i=0;i<sides;i++) {
        const a=tau*i/sides, b=tau*(i+1)/sides;
        face(polar(r,a,z),polar(r,b,z),polar(s,b,h),polar(s,a,h),m);
      }
    }
  }
  // Round sloping members between horizontal cross sections.
  function rod(a,b,r,m,sides=6) {
    const rim=(p,i)=>[p[0]+r*Math.cos(tau*i/sides),p[1]+r*Math.sin(tau*i/sides),p[2]];
    for(let i=0;i<sides;i++) face(rim(a,i),rim(a,i+1),rim(b,i+1),rim(b,i),m);
  }
  turn([[-6,6],[140,6,concrete]]);
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8;
    rod(polar(11,a,-5),polar(6.55,a,42),1.22,concrete,12);
    rod(polar(5.86,a,44),polar(5.86,a,138),.32,silver);
  }
  turn([[36,6],[38,8.15,concrete],[42,8.15,concrete],[45,6,concrete]]);
  // Vertical lift glazing and fins beneath the equipment floors.
  for(let i=0;i<3;i++) {
    const a=tau*i/3;
    face(polar(6.12,a-.13,45),polar(6.12,a+.13,45),
         polar(6.12,a+.13,140),polar(6.12,a-.13,140),glass);
  }
  for(let i=0;i<16;i++) {
    const a=tau*i/16;
    for(const side of [-.02,.02])
      face(polar(5.94,a+side,108),polar(6.1,a+side,108),
           polar(9.5,a+side,140),polar(5.94,a+side,140),concrete);
    face(polar(6.1,a-.02,108),polar(6.1,a+.02,108),
         polar(9.5,a+.02,140),polar(9.5,a-.02,140),silver);
  }
  turn([[139,6],[140,9.55,dark],[141,9.6,silver],[157,10.35,silver],
    [157,10.45,dark],[165,10.65,dark],[165,10.7,silver],[176,11.2,silver],
    [180,12.5,dark],[181,13.2,white],[185.7,15.3,glass],[186,16.2,silver],
    [186.4,16.25,white],[187,15.5,dark],[191,17.2,glass],[191.45,18,silver],
    [192,17.35,dark],[195.2,18.9,glass],[195.55,20.1,white],[196,20.1,silver],
    [196,13.1,dark],[199,11.4,dark],[201,9.1,silver],[215.5,7.65,silver],
    [216,9.4,dark],[217,9.5,white],[221.8,10.8,glass],[222,11.9,white],
    [222.6,11.9,silver],[223,7.3,dark],[233.8,5.45,silver],[234,7.2,dark],
    [235.4,7.2,white],[235.4,2,silver]]);
  // Mullions and the external observation ring.
  for(const [z,r,h,s,count] of [[181,13.2,185.7,15.3,48],[187,15.5,191,17.2,56],
      [192,17.35,195.2,18.9,64],[217,9.5,221.8,10.8,40]]) {
    for(let i=0;i<count;i++) {
      const a=tau*i/count;
      rod(polar(r,a,z),polar(s,a,h),.11,silver,4);
    }
  }
  for(let i=0;i<32;i++) {
    const a=tau*i/32;
    rod(polar(17.8,a,191.4),polar(20,a,195.5),.105,white);
    rod(polar(19.8,a,196),polar(19.8,a,197.2),.065,silver,4);
  }
  turn([[197.1,19.8],[197.25,19.8,silver]]);
  // Five mast sections, service platforms and warning lights.
  turn([[235.4,2],[251,2,white],[251,1.7,silver],[273,1.7,dark],
    [273,1.4,silver],[288,1.4,silver],[288,1,white],[303,1,white],
    [303,.45,silver],[327.5,.25,white],[327.5,.45,red],[328,.45,red],[328,0,red]],24);
  for(const [z,r] of [[251,3.5],[273,4.7],[288,3.5],[303,2.4]]) {
    turn([[z-.6,.4],[z,r,dark],[z+.5,r,silver],[z+.5,.4,silver]],24);
    for(let i=0;i<6;i++) {
      const a=tau*i/6;
      rod(polar(r-.25,a,z),polar(r-.25,a,z+2.3),.13,white);
    }
  }
  for(let i=0;i<8;i++) {
    const a=tau*i/8;
    rod(polar(1.82,a,252),polar(1.82,a,273),.22,silver);
  }
  return new Float32Array(out);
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

export function mesh(data, tile, ground) {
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
    const hip=hips?.get(i);
    const top = Math.max(sum / n + height - (hip ? hip.rise*.35 : 0), high + Math.min(1.5, height * 0.4));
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

function girder(out) {
  // Closed rectangular beams with horizontal transverse and vertical axes.
  return function beam(a,b,width,depth,kind) {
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
  };
}

// Approximate California landmarks. Road alignment from US Census
// TIGER/Line 2025 Primary Roads. Deck and cable elevations are schematic.
export function california(name, scene, ground) {
  const scale = 111320 * Math.cos(scene.lat * rad);
  const xy = (lat,lon) => [(lon-scene.lon)*scale,(lat-scene.lat)*111160];
  const out = [], beam = girder(out);
  if (name === "la") {
    // Individual letters follow the hillside. Coordinates are in a 10 x 14 m cell.
    const [x,y] = xy(34.1341,-118.32155);
    const glyphs = {
      H:[[0,0,0,14],[10,0,10,14],[0,7,10,7]],
      O:[[2,0,8,0],[8,0,10,2],[10,2,10,12],[10,12,8,14],[8,14,2,14],[2,14,0,12],[0,12,0,2],[0,2,2,0]],
      L:[[0,14,0,0],[0,0,9,0]], Y:[[0,14,5,7],[10,14,5,7],[5,7,5,0]],
      W:[[0,14,2.5,0],[2.5,0,5,9],[5,9,7.5,0],[7.5,0,10,14]],
      D:[[0,0,0,14],[0,14,6,14],[6,14,10,11],[10,11,10,3],[10,3,6,0],[6,0,0,0]]
    };
    [..."HOLLYWOOD"].forEach((letter,i)=>{
      const u=x+(i-4)*14.4, v=y-(i-4)*2.1;
      const base=Math.max(...[-5,0,5].map(t=>ground(u+t,v)))+1;
      const point=(a,b)=>[u+a-5,v,base+b];
      for(const a of [2,8]) beam(point(a,-9),point(a,13),.35,.35,31);
      for(const [a,b,c,d] of glyphs[letter]) {
        const len=Math.hypot(c-a,d-b), dx=(b-d)*1.12/len, dz=(c-a)*1.12/len;
        for(const [s,t,k] of [[a,b,1],[a,b,-1],[c,d,-1],[a,b,1],[c,d,-1],[c,d,1]])
          out.push(...point(s+k*dx,t+k*dz),44);
      }
    });
    return new Float32Array(out);
  }
  // A solid extrusion of the Sutro Tower footprint would hide the sky.
  const [tx,ty]=xy(37.755241,-122.452853), foot=ground(tx,ty);
  const leg=(i,h)=>{
    const r=8+Math.abs(h-125)*.15;
    return [tx+r*Math.cos(i*2*Math.PI/3),ty+r*Math.sin(i*2*Math.PI/3),foot+h];
  };
  for(let i=0;i<3;i++){
    for(let j=0;j<10;j++){
      const z=23*j, k=j%2 ? 44 : 47;
      beam(leg(i,z),leg(i,z+23),3,3,k);
      beam(leg(i,z),leg(i+1,z+23),1,1,k);
      beam(leg(i,z),leg(i+1,z),2,2,k);
    }
    const a=leg(i,230);
    beam(a,leg(i+1,230),5,5,47);
    beam(a,[a[0],a[1],foot+298],2,2,44);
  }
  const [x,y]=xy(37.795166,-122.402786), base=ground(x,y);
  function ring(h,r) {
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>
      [x+r*(.98*a+.2*b),y+r*(.98*b-.2*a),base+h]);
  }
  let lower=ring(-7,25);
  for(let i=0;i<=48;i++){
    const h=i*4.3, r=25-19*i/48;
    const edge=ring(h,r);
    for(let j=0;j<4;j++){
      const t=(j+1)%4;
      for(const p of [lower[j],lower[t],edge[t],lower[j],edge[t],edge[j]])out.push(...p,44);
      // Window ribbons need a separate material from bridge steel.
      if(i>2)beam(edge[j],edge[t],.36,1.35,72);
    }
    lower=edge;
  }
  for(const sign of [-1,1]){
    const a=x+sign*12;
    beam([a,y,base+107],[a,y,base+203],6,10,44);
  }
  const cap=ring(249,6*11/(260-48*4.3));
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    for(const p of [lower[i],lower[j],cap[j],lower[i],cap[j],cap[i]])out.push(...p,44);
    for(const p of [cap[i],cap[j],[x,y,base+260]])out.push(...p,73);
  }

  function crossing(start,end,width,z,top,k,towers){
    const [a,b]=start, dx=end[0]-a,dy=end[1]-b,L=Math.hypot(dx,dy);
    const p=(t,w,h)=>[a+t*dx+w*dy/L,b+t*dy-w*dx/L,h];
    beam(p(0,0,z),p(1,0,z),2*width,4,30);
    if(k===31) beam(p(0,0,z-9),p(1,0,z-9),2*width,3,31);
    for(const t of towers) {
      beam(p(t,0,-6),p(t,0,10),2*width+11,22,32);
      for(const w of [-width,width])beam(p(t,w,5),p(t,w,top),7,10,k);
      for(let i=0;i<=6;i++){
        const h=top-4-i*(top-z)/6;
        beam(p(t,-width,h),p(t,width,h),7,5,k);
        if(k===31 && i)for(const w of [-width,width])
          beam(p(t,w,h),p(t,-w,h+(top-z)/6),2,2,k);
      }
    }
    const stops=[0,...towers,1];
    for(const w of [-width,width]){
      beam(p(0,w,z-3),p(1,w,z-3),2,7,k);
      for(let j=1;j<stops.length;j++){
        const l=stops[j-1],r=stops[j],n=Math.ceil((r-l)*L/19);
        let last;
        for(let i=0;i<=n;i++){
          const u=i/n,t=l+u*(r-l);
          const sag=l===0?u*u:r===1?(1-u)**2:(2*u-1)**2;
          const tip=p(t,w,z+5+(top-z-5)*sag);
          if(last)beam(last,tip,1.45,1.45,k);
          if(i&&i<n)beam(p(t,w,z),tip,.95,.95,k);
          last=tip;
        }
      }
    }
  }
  const south=xy(37.81002,-122.47743),north=xy(37.82765,-122.47936);
  crossing(south,north,14,75,227,47,[.174,.826]);
  for(const [a,b] of [[south,xy(37.80753,-122.47615)],[north,xy(37.8321,-122.48064)]]) {
    beam([...a,75],[...b,ground(...b)+2],27,5,47);
    beam([...a,-4],[...a,75],22,15,32);
  }
  const west=xy(37.78931,-122.38735),centre=xy(37.79877,-122.37706),island=xy(37.80809,-122.36712);
  crossing(west,centre,13,68,160,31,[.23,.77]);
  crossing(centre,island,13,68,160,31,[.23,.77]);
  beam([...centre,-5],[...centre,83],41,49,32);
  const east=xy(37.81555,-122.3581),hinge=xy(37.81834,-122.35283);
  crossing(east,hinge,31,58,160,44,[.28]);
  let prev=[...hinge,58];
  for(const [lat,lon,h] of [[37.819,-122.3497,55],[37.8216,-122.3321,17],[37.82197,-122.325,7],[37.8228,-122.318,5]]){
    const next=[...xy(lat,lon),h], n=Math.ceil(Math.hypot(next[0]-prev[0],next[1]-prev[1])/130);
    beam(prev,next,60,5,32);
    for(let i=0;i<n;i++){
      const q=prev.map((a,j)=>a+(next[j]-a)*i/n);
      beam([q[0],q[1],-5],q,12,24,32);
    }
    prev=next;
  }
  return new Float32Array(out);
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
  const beam = girder(out);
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

// Approximate present-day silhouettes. Coordinates in east/north metres.
// Sample the perimeter because the DEM already contains parts of the pyramids.
export function giza(scene,ground) {
  const out=[];
  const east=lon=>(lon-scene.lon)*111320*Math.cos(scene.lat*rad);
  const north=lat=>(lat-scene.lat)*111160;
  function join(a,b,k){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      out.push(...a[i],k,...a[j],k,...b[i],k,...b[i],k,...a[j],k,...b[j],k);
    }
  }
  function pyramid(lon,lat,width,h,original,cap=2,granite=0){
    const x=east(lon), y=north(lat);
    const ring=(r,z)=>[[x-r,y-r,z],[x+r,y-r,z],[x+r,y+r,z],[x-r,y+r,z]];
    const levels=ring(.55*width,0).map(([a,b])=>ground(a,b)).sort((a,b)=>a-b);
    const z=(levels[1]+levels[2])/2+2;
    let edge=ring(width/2,z);
    join(ring(width/2,z-14),edge,50);
    // Keep distant faces continuous. The shader resolves individual courses
    // only when close enough to avoid shimmer at sub-pixel spacing.
    for (const fraction of [granite,cap,1].filter(t=>t>0&&t<=1)){
      const next=ring(width/2*(1-fraction*h/original),z+fraction*h);
      join(edge,next,fraction<=granite?52:fraction>cap?51:50);
      edge=next;
    }
    out.push(...edge[0],50,...edge[1],50,...edge[2],50,...edge[0],50,...edge[2],50,...edge[3],50);
  }
  pyramid(31.134212,29.97917,230.3,138.5,146.6);
  pyramid(31.130736,29.975992,215.3,136.4,143.5,.82);
  pyramid(31.128262,29.97251,104.6,61,65,2,.18);
  for(let i=0;i<3;i++) pyramid(31.13621-i*.00001,29.97835-i*.00049,46,27,31);

  // Great Sphinx facing east. Each cross-section gives height, centre
  // along the body, half-length and half-width.
  const x=east(31.13760), y=north(29.97528), z=ground(x,y);
  function loft(rows,offset=0,k=53){
    let last;
    for(const [h,c,a,b] of rows){
      const ring=Array.from({length:32},(_,i)=>{
        const t=i*Math.PI/16;
        return [x+c+a*Math.cos(t),y+offset+b*Math.sin(t),z+h];
      });
      if(last)join(last,ring,k);
      last=ring;
    }
  }
  loft([[-5,-8,28,9],[2,-8,28,8.8],[5,-7,26,7],[7,-6,24,6.5],[8,-4,20,5],[8.5,0,0,0]]);
  for(const sign of [-1,1]){
    loft([[-4,-24,12,4],[2,-24,12,4],[5,-24,10,3.8],[7,-25,7,3],[8,-25,0,0]],sign*5.5);
    loft([[-4,21,15,2.7],[1,21,15,2.7],[2.6,20,14,2.4],[4,14,6,2],[5,12,0,0]],sign*5);
    for(let i=-1;i<=1;i++)loft([[-2,34,2.5,.88],[1,34,2.5,.88],[2.3,34,1,.7],[2.6,33,0,0]],sign*5+i*1.65);
  }
  loft([[-3,11,9,7],[6,11,8,7],[10,12,6,5],[12,12,4.2,3.5],[15,12,3.5,3]]);
  loft([[9,11,4,5],[11,11,4,4],[15,11,4,6.7],[18,11,4.5,5.8],[20,11,3,3.3],[20.2,11,0,0]]);
  loft([[12,15,1,1],[12.5,15,2.4,1.8],[14,15,2.7,2.5],[16,15,2.9,3],[17,15,2.7,3],[18.5,14,3.4,3],[19,14,0,0]],0,54);
  for(const sign of [-1,1]){
    loft([[7,15,2,2],[10,15,1.7,1.8],[15.5,14,1.7,2.6],[17,13,0,0]],sign*4);
    loft([[15.6,17.5,0,0],[15.9,17.5,.45,.76],[16.1,17.5,0,0]],sign*1.15,52);
    loft([[16.1,17.5,0,0],[16.45,17.5,.66,1.15],[16.8,17.5,0,0]],sign*1.15,54);
  }
  loft([[14.6,17.6,.35,.55],[15,17.6,.85,.48],[16.5,17.6,.32,.28]],0,54);
  loft([[13.35,17.4,0,0],[13.7,17.4,.6,1.1],[14,17.4,0,0]],0,54);
  return new Float32Array(out);
}

// Illustrative massing in local metres aligned with the survey footprints.
// Each complex has one level datum, with foundations sunk into the slope.
export function colorado(name, scene, ground) {
  const mesa = name === "boulder";
  const east = ((mesa ? -105.275 : -104.99665) - scene.lon) * 111320 * Math.cos(scene.lat * rad);
  const north = ((mesa ? 39.978 : 39.7424) - scene.lat) * 111160;
  const base = ground(east, north);
  const angle = (mesa ? 37 : 45) * rad, c = Math.cos(angle), s = Math.sin(angle);
  const out = [];
  function quad(a,b,d,e,k) {
    for (const [x,y,z] of [a,b,d,a,d,e])
      out.push(east+c*x-s*y,north+s*x+c*y,base+z,k);
  }
  function box(x,y,u,v,z,h,k) {
    const bottom = [[x,y,z],[u,y,z],[u,v,z],[x,v,z]];
    const top = bottom.map(([a,b])=>[a,b,h]);
    quad(...top,k);
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(bottom[i],bottom[j],top[j],top[i],k);
    }
  }
  if (mesa) {
    // Mesa Lab: buff concrete piers, narrow vertical glazing, inset
    // mechanical penthouses and bridges around the open courts.
    function wing(x,y,u,v,h) {
      box(x,y,u,v,-24,h,46);
      box(x+1,y+1,u-1,v-1,h,h+.25,40);
      for (let i=x+2;i<u-2;i+=3.3)
        for (const j of [y-.08,v+.08])
          quad([i,j,3],[i+1.2,j,3],[i+1.2,j,h-1.4],[i,j,h-1.4],43);
      for (let j=y+2;j<v-2;j+=3.3)
        for (const i of [x-.08,u+.08])
          quad([i,j,3],[i,j+1.2,3],[i,j+1.2,h-1.4],[i,j,h-1.4],43);
      if (h>14) {
        box(x+3,y+3,u-3,v-3,h,h+2.5,46);
        box(x-1,y-1,x+3,y+4,-12,h+1,46);
        box(u-3,v-4,u+1,v+1,-12,h+1,46);
      }
    }
    wing(-40,-33,-12,0,19);
    wing(-32,-41,3,-30,10);
    wing(-31,0,-13,23,12);
    wing(-38,21,-12,41,23);
    wing(-13,28,4,43,16);
    wing(-12,-9,25,3,9);
    wing(15,-46,30,-8,13);
    wing(21,-51,34,-34,20);
    wing(35,-31,75,1,8);
    box(24,-18,37,-8,4,8,46);
    box(23,-6,42,1,3,7,46);
    box(75,-5,86,1,-14,5,46);
  } else {
    // Denver: exhibition halls, projecting entrance canopy, glazed
    // concourse, curved Bellco auditorium and upper ballroom terrace.
    box(-141,-86,145,147,-10,23,40);
    box(-117,-143,142,-86,-10,17,41);
    box(-141,-144,165,-111,15,19,41);
    box(-148,-83,-136,106,-10,21,42);
    const arc = t=>[-142-72*Math.sin(t),-35+66*Math.cos(t)];
    for(let i=0;i<24;i++) {
      const a=arc(i*Math.PI/24), b=arc((i+1)*Math.PI/24);
      quad([...a,-10],[...b,-10],[...b,19],[...a,19],41);
      quad([-142,-35,19],[...a,19],[...b,19],[-142,-35,19],32);
    }
    box(145,-89,162,144,-10,24,42);
    for(let y=-88;y<144;y+=5) box(162,y,162.4,y+.25,0,24,41);
    for(let z=4;z<24;z+=4) box(162,-89,162.5,144,z,z+.25,41);
    for(let y=-66;y<135;y+=14) box(168,y,169,y+1,-8,24,44);
    quad([143,-90,24],[189,-73,24],[170,144,24],[143,144,24],44);
    quad([189,-73,23],[170,144,23],[170,144,24],[189,-73,24],41);
    box(-139,-85,143,145,23,24,32);
    for(let x=-124;x<135;x+=22) box(x,16,x+9,23,24,26,41);
    box(-113,65,116,140,24,25,40);
    box(-113,65,116,108,25,35,42);
    box(-116,63,119,111,35,36,41);
    for(let x=-112;x<116;x+=8) box(x,108,x+.7,110,25,35,44);
    box(-113,139,116,140,25,26,41);
  }
  return new Float32Array(out);
}

// Local coordinates in metres. These are illustrative silhouettes, with the
// same material codes as the other landmarks in paris.js.
const modelAreas = [
  "sydney","melbourne","brisbane","perth","adelaide","canberra","hobart","darwin","goldcoast","newcastle",
  "boston","toronto","ottawa","halifax","dc","london","reading","exeter","bonn","bologna","wellington","newplymouth","dunedin","christchurch"];
export function easternLandmarks(name, scene, ground, anchor) {
  const out = [];
  let X,Y,Z,c,s;
  function origin(lat,lon,rotation=0) {
    X=(lon-scene.lon)*111320*Math.cos(scene.lat*rad);
    Y=(lat-scene.lat)*111160;
    Z=ground(X,Y);
    c=Math.cos(rotation*rad); s=Math.sin(rotation*rad);
  }
  function face(a,b,d,e,k) {
    for(const [x,y,z] of [a,b,d,a,d,e])
      out.push(X+c*x-s*y,Y+s*x+c*y,Z+z,k);
  }
  function loft(bottom,top,k,cap=true) {
    for(let i=0;i<bottom.length;i++) {
      const j=(i+1)%bottom.length;
      face(bottom[i],bottom[j],top[j],top[i],k);
    }
    if(cap) for(let i=1;i<top.length-1;i++)
      face(top[0],top[i],top[i+1],top[0],k);
  }
  const rect=(x,y,w,d,z)=>[[x-w,y-d,z],[x+w,y-d,z],[x+w,y+d,z],[x-w,y+d,z]];
  function box(x,y,w,d,z,h,k=40) {
    loft(rect(x,y,w/2,d/2,z),rect(x,y,w/2,d/2,h),k);
  }
  function round(x,y,profile,n=20) {
    let prev;
    for(const [z,r,k=44] of profile) {
      const ring=Array.from({length:n},(_,i)=>{
        const a=(i+.5)*2*Math.PI/n;
        return [x+r*Math.cos(a),y+r*Math.sin(a),z];
      });
      if(prev) loft(prev,ring,k,false);
      prev=ring;
    }
  }
  function dome(x,y,z,r,h,start=0,k=44) {
    round(x,y,Array.from({length:14},(_,i)=>{
      const a=start+(Math.PI/2-start)*i/13;
      return [z+h*Math.sin(a),r*Math.cos(a),k];
    }),32);
  }
  function columns(x,y,dx,dy,count,r,z,h) {
    for(let i=0;i<count;i++){
      const t=i/(count-1);
      round(x+t*dx,y+t*dy,[[z,r*1.25],[z+.4,r],[h-.5,r*.84],[h,r*1.3]],8);
    }
  }
  function clock(offset,z,r) {
    for(let j=0;j<4;j++) {
      const point=(a,b,d)=>[a*Math.cos(j*Math.PI/2)+(offset+d)*Math.sin(j*Math.PI/2),
        a*Math.sin(j*Math.PI/2)-(offset+d)*Math.cos(j*Math.PI/2),z+b];
      for(let i=0;i<24;i++) {
        const p=(n,f)=>point(r*f*Math.cos(n*Math.PI/12),r*f*Math.sin(n*Math.PI/12),.04);
        face(p(i,1),p(i+1,1),p(i+1,.9),p(i,.9),43);
        face(p(i,.9),p(i+1,.9),point(0,0,.04),point(0,0,.04),44);
      }
      for(const a of [.55,2.6]) {
        const u=r*Math.cos(a)*.7,v=r*Math.sin(a)*.7;
        face(point(-v*.07,u*.07,.08),point(v*.07,-u*.07,.08),point(u+v*.07,v-u*.07,.08),point(u-v*.07,v+u*.07,.08),43);
      }
    }
  }
  if(name==="boston") {
    // 200 Clarendon. The glass tower has a skew plan and recessed seams.
    origin(42.34921,-71.075206);
    const plan=z=>[[-42,32,z],[-15,-42,z],[55,-17,z],[-9,44,z]];
    loft(plan(-6),plan(240.8),42);
    for(let i=0;i<4;i++) {
      const [x,y]=plan(0)[i], [u,v]=plan(0)[(i+1)%4];
      const p=(t,z)=>[x+(u-x)*t+(v-y)*.002,y+(v-y)*t-(u-x)*.002,z];
      for(const h of [4,83,163,236]) face(p(0,h),p(1,h),p(1,h+1),p(0,h+1),43);
      face(p(.49,0),p(.51,0),p(.51,240.8),p(.49,240.8),43);
    }
    origin(42.347172,-71.082507,20);
    box(0,0,51,54,-6,215,42);
    for(let z=18;z<214;z+=4.1) box(0,0,51.4,54.4,z,z+1,31);
    for(const side of [-1,1]) for(let i=-6;i<=6;i++){
      box(i*4,side*27.3,.65,.6,12,216,41);
      box(side*25.8,i*4.25,.6,.65,12,216,41);
    }
    box(0,0,52,55,215,224,41);box(0,0,46,49,224,228.6,43);
    round(0,0,[[228,3],[252,1.6,31],[264,1,44],[276,.8,47],[283,.5,44],[285,.1,45]],10);
    // MIT Building 54, open ground storey, concrete fins and rooftop radar.
    origin(42.360319,-71.08934,23);
    box(0,0,34,14,9,83,40);
    for(const sign of [-1,1]) {
      box(sign*15,0,3,13,-4,10);
      for(let i=0;i<18;i++) for(let j=0;j<9;j++)
        box((j-4)*3.5,sign*7,2.84,.24,11+i*3.85,13.6+i*3.85,43);
    }
    box(0,0,34.6,14.5,82,83.5);box(0,0,28,10,83,86,32);
    round(-8,0,[[86,3],[88,3,31]],12);dome(-8,0,91,5,5,-.94);
    round(8,0,[[86,1.6],[87,1.6,31]],12);dome(8,0,88,1.85,1.85,-.65);
    box(13,3,.28,.28,86,96,31);
  }
  if(name==="toronto") {
    origin(43.64259,-79.387087);
    round(0,0,[[-6,11],[320,6.4,40],[440,3.8,40]],32);
    for(let i=0;i<3;i++) {
      const a=i*2*Math.PI/3;
      const arm=(r,w,z)=>rect(r/2,0,r/2,w,z).map(([x,y])=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),z]);
      loft(arm(27,5,-6),arm(8,2,330),40);
    }
    round(0,0,[[316,7],[333,18,40],[337,21,43],[341,21,41],[346,22,42],[347,22,44],[352,21,42],[355,20,41],[359,9,40],
      [439,4,40],[445,7,41],[448,7,42],[451,5,44],[455,3,31],[490,2,44],[505,1.8,47],[521,1.5,44],[535,1,47],[552,.55,44],[553.33,0,45]],48);
  }
  if(name==="ottawa") {
    origin(45.424794,-75.699635,31);
    box(0,0,13,13,-5,64,40);
    for(const i of [-1,1]) for(const j of [-1,1]) {
      box(i*6,j*6,2,2,0,68,32);
      round(i*6,j*6,[[68,1.5],[76,0,42]],4);
    }
    for(const h of [24,46,61,64])box(0,0,14,14,h,h+1,32);
    for(const i of [-1,1])for(const j of [-3,0,3]) {
      box(j,i*6.5,1.7,.25,32,44,43);box(i*6.5,j,.25,1.7,32,44,43);
    }
    clock(6.5,54,2.7);
    loft(rect(0,0,7.2,7.2,65),rect(0,0,.6,.6,92.2),42);
    box(0,0,.2,.2,92,98,31);box(2,0,4,.15,95.7,98,47);
  }
  if(name==="halifax") {
    origin(44.647456,-63.577622,28);
    box(0,0,10,15,-5,4,44);
    for(const i of [-1,1]) for(const j of [-5,-2,2,5])box(i*5,j,.1,1,1,3,43);
    loft(rect(0,0,5.4,7.8,4),rect(0,0,3,4,6),42);
    round(0,0,[[5,3.6],[6,3.6],[6.4,3.2,42],[10,3.2],[10.4,3.6,42],[11,3],[15,3],[15.4,3.4,42],[16,2.3],[18,2.3,32]],8);
    clock(2.78,13,1.55);dome(0,0,18,2.6,2,0,42);box(0,0,.18,.18,19,22,31);
  }
  if(name==="dc") {
    origin(38.889475,-77.035243);
    loft(rect(0,0,8.45,8.45,-4),rect(0,0,5.25,5.25,152.4),44);
    loft(rect(0,0,5.25,5.25,152.4),rect(0,0,.04,.04,169.29),33);
    origin(38.88981,-77.00905);
    box(0,0,49,200,-7,22,33);box(0,0,75,62,-7,26,44);
    for(const i of [-1,1]){
      box(0,i*83,75,61,-6,25,44);box(0,i*83,46,38,25,29,32);
      for(const y of [-83,0,83]){
        columns(i*43,y-18,0,36,10,1.2,4,22);
        box(i*40,y,10,40,22,25,44);
      }
    }
    round(0,0,[[25,21],[29,21],[30,17],[46,17,32],[48,20],[50,16],[54,16]],36);
    for(let i=0;i<36;i++){
      const a=i*Math.PI/18;columns(18.7*Math.cos(a),18.7*Math.sin(a),0,0,2,.83,30,46);
    }
    dome(0,0,54,16,20);round(0,0,[[73,4],[75,4],[81,2.4],[82,3],[83,1.2],[87.8,.35,43]],16);
    origin(38.89768,-77.03655);
    box(0,0,51,26,-5,17,44);box(0,0,52,27,16,17.5,33);
    loft(rect(0,0,24,12,17.5),rect(0,0,18,7,20),31);
    for(const i of [-1,1]){
      columns(-9,i*17,18,0,6,.6,1,14);
      box(0,i*15,20,6,14,15.5,44);
      for(let x=-22;x<23;x+=4)for(const z of [3,9])box(x,i*13,1.65,.2,z,z+3.3,43);
      box(i*14,0,2,2,19,22,44);
    }
    origin(38.889272,-77.050172);
    box(0,0,38,58,-6,4,33);box(0,0,24,43,4,23,40);
    for(const i of [-1,1]){
      columns(i*16,-26,0,52,12,1.12,4,18);
      columns(-11.43,i*26,22.86,0,6,1.12,4,18);
    }
    box(0,0,36,56,18,22,44);box(0,0,32,52,22,25,33);
    origin(38.881405,-77.036554);
    round(0,0,[[-5,28],[4,28],[4,15],[18,15,40],[18,25],[21,25],[22,21]],48);
    for(let i=0;i<26;i++){
      const a=i*Math.PI/13;round(23*Math.cos(a),23*Math.sin(a),[[4,1.1],[18,.88]],10);
    }
    dome(0,0,22,21,10);columns(-15,26,30,0,8,1,4,18);box(0,23,33,8,18,21,44);
  }
  // Wheel radius, deck height and capsule count vary by pier.
  function wheel(r,z,count,kind) {
    const beam=girder(out), p=(t,y=0)=>[X+c*r*Math.cos(t)-s*y,Y+s*r*Math.cos(t)+c*y,Z+z+r*Math.sin(t)];
    const hub=[X,Y,Z+z];
    for(let i=0;i<count;i++){
      const t=i*2*Math.PI/count, end=(i+1)*2*Math.PI/count;
      for(const y of [-r*.022,r*.022]) {
        beam(p(t,y),p(end,y),r*.013,r*.013,kind);
        beam(p(t,y),hub,r*.004,r*.004,41);
      }
      const x=r*Math.cos(t),h=z+r*Math.sin(t);
      box(x,0,r*.085,r*.095,h-r*.025,h+r*.025,kind===44?42:47);
    }
    for(const side of [-1,1])beam(hub,[X+side*c*r*.45-s*r*.32,Y+side*s*r*.45+c*r*.32,Z+z-r*1.12],r*.045,r*.045,kind);
  }
  function spire(x,y,z,r,h,k=42,n=8) {
    round(x,y,[[z,r],[z+.16*(h-z),r*.79,k],[h,.12,k]],n);
  }
  function mast(h,w) {
    const beam=girder(out);
    const p=(i,j)=>[X+(i%2?1:-1)*w*(1-.84*j/10),Y+(i<2?1:-1)*w*(1-.84*j/10),Z+j*h*.084];
    for(let j=0;j<10;j++)for(const [i,l] of [[0,1],[1,3],[3,2],[2,0]]) {
      beam(p(i,j),p(i,j+1),.4,.4,31);
      beam(p(i,j),p(l,j+1),.18,.18,31);
      beam(p(i,j),p(l,j),.18,.18,31);
    }
    round(0,0,[[h*.83,1.1],[h*.94,.75,44],[h,.24,47]],8);
    for(const z of [.56,.71,.82])box(0,0,w,w,h*z,h*z+.8,31);
  }
  // Local metres. Both bridge decks use sea level as the vertical datum.
  const beamAU=girder(out);
  const local=([x,y,z])=>[X+c*x-s*y,Y+s*x+c*y,Z+z];
  const bar=(a,b,w,k=30)=>beamAU(local(a),local(b),w,w,k);
  if(name==="sydney"){
    origin(-33.85231,151.21079,-30);
    Z=0;
    box(0,0,49,1120,49,53,30);
    for(const x of [-15,15]) {
      const arch=(i,upper)=> {
        const t=i/14;
        return [x,251.5*t,upper?134-79*t*t:120-107*t*t];
      };
      for(let i=-14;i<=14;i++){
        const a=arch(i,false),b=arch(i,true);
        bar(a,b,1.5);
        if(i<14){
          bar(a,arch(i+1,false),3);
          bar(b,arch(i+1,true),3);
          bar(i<0?b:a,arch(i+1,i>=0),1.6);
          bar(b,[-x,...arch(i+1,true).slice(1)],.85);
        }
        if(a[2]>53)bar([x,a[1],53],a,.9);
      }
    }
    for(const sign of [-1,1]){
      for(const x of [-21,21]){
        const y=sign*274;
        loft(rect(x,y,11,17,-4),rect(x,y,8,13,87),40);
        box(x,y,18,28,85,89,32);
        for(const side of [-1,1])box(x+side*8.55,y,1,14,74,81,43);
      }
      for(let i=0;i<4;i++){
        const y=sign*(320+i*68);
        box(0,y,40,9,-4,50,40);
        for(const x of [-19,19]){
          bar([x,y,39],[x,y+sign*68,39],1.5);
          for(let j=0;j<6;j++)bar([x,y+sign*j*68/6,j%2?49:39],[x,y+sign*(j+1)*68/6,j%2?39:49],1);
        }
      }
    }
    origin(-33.85691,151.21525,-17);
    Z=0;
    box(0,0,112,176,-4,9,40);
    for(let i=0;i<10;i++)box(0,-89-i*2,106,2,0,9-i*.75,40);
    // Paired vaulted shells. Curved ribs converge at each sail's crown.
    function sail(x,y,w,len,h,dir){
      // Fan from a low springing point out to the high curved lip.
      function edge(t,u){
        const r=Math.cos(u*Math.PI/2), spread=Math.sin(t*1.571);
        return [x+w*u*(.1+.9*spread),y+dir*len*t*(.42+.58*r),
          9+(h-9)*spread*(.14+.86*r)];
      }
      for(let j=-16;j<16;j++){
        const u=j/16,v=(j+1)/16;
        for(let i=0;i<12;i++){
          const t=i/12,b=(i+1)/12;
          face(edge(t,u),edge(t,v),edge(b,v),edge(b,u),44);
        }
        const a=edge(1,u),b=edge(1,v);
        face([a[0],y+dir*len*.45,9],[b[0],y+dir*len*.45,9],b,a,42);
      }
    }
    for(const [x,y,w,h] of [[-24,0,26,67],[25,-12,21,54]]){
      box(x,y,1.8*w,112,8,17,42);
      sail(x,y-68,w,46,h*.74,1);
      sail(x,y-35,w,58,h,1);
      sail(x,y+60,w,28,h*.84,-1);
      sail(x,y+78,w,25,h*.57,-1);
    }
    sail(38,46,14,26,28,1);
    origin(-33.87045,151.20893);
    round(0,0,[[0,6],[220,4,41],[241,16,40],[245,16,42],[249,16,40],[253,16,42],[261,17,40],[268,6,41],[309,.4,47]],32);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      bar([23*Math.cos(a),23*Math.sin(a),30],[13*Math.cos(a),13*Math.sin(a),240],.42,41);
    }
  }
  if(name==="melbourne"){
    origin(-37.82167,144.96461,-20);
    box(0,0,42,36,0,265,42);box(0,0,42,36,265,297,46);
    for(let i=0;i<82;i++)box(0,0,43,37,20+i*3,21+i*3,41);
    box(14,0,7,38,20,297,47);box(-19,0,9,38,20,281,44);
  }
  if(name==="brisbane"){
    origin(-27.46345,153.035,17);Z=0;
    box(0,0,24,690,32,35,31);
    for(const y of [-141,141])box(0,y,24,13,-3,35,40);
    for(const x of [-11,11]){
      const top=i=>[x,14.1*i,41+33*Math.max(0,1-Math.abs(Math.abs(i)-10)/8)**2];
      for(let i=-20;i<20;i++){
        const a=top(i),b=top(i+1);
        bar(a,b,1.2,31);bar(a,[x,a[1],34],.8,31);
        bar(a,[x,b[1],34],.9,31);bar(a,[-x,a[1],a[2]],.8,31);
      }
    }
  }
  if(name==="perth"){
    origin(-31.958975,115.858221);
    spire(0,0,0,7,82,42,6);
    for(const i of [-1,1])loft(rect(i*6,0,4,10,0),rect(i*4,0,.3,1,48),46);
    for(let i=10;i<36;i+=5)round(0,0,[[i,8],[i+1,8,41]],12);
  }
  if(name==="canberra"){
    origin(-35.3081,149.12452,-35);
    box(0,0,210,166,-12,12,40);box(0,90,156,30,0,17,44);
    columns(-72,106,144,0,19,1.6,0,16);
    box(0,106,154,5,15,18,44);
    for(const x of [-45,45])for(const y of [-36,36])bar([x,y,12],[0,0,70],1.35,41);
    box(0,0,1,1,64,81,41);box(6,0,12,.3,74,80,42);
  }
  if(name==="adelaide"){
    origin(-34.91555,138.59615);
    for(const x of [-86,86])for(const y of [-97,97]){
      bar([x,y,0],[x,y,62],1.7,41);
      box(x,y,17,3,58,67,44);
    }
    for(let i=0;i<72;i++){
      if(i>8&&i<28)continue;
      const p=(j,r,z)=>[r*94*Math.cos(j*Math.PI/36),r*115*Math.sin(j*Math.PI/36),z];
      const z=j=>42+4*Math.cos(j*Math.PI/6);
      face(p(i,.8,33),p(i+1,.8,33),p(i+1,1.14,z(i+1)),p(i,1.14,z(i)),44);
    }
  }
  if(name==="hobart"){
    origin(-42.9027,147.336525);
    round(0,0,[[-4,15],[64,15,40],[68,16,42],[73,14,40],[73,0,40]],16);
    for(let i=8;i<64;i+=3)round(0,0,[[i,15.1],[i+1.7,15.1,42]],16);
  }
  if(name==="darwin"){
    origin(-12.46665,130.84285,28);
    box(0,0,74,57,-4,19,44);
    for(const z of [5,10,15])box(0,0,75,58,z,z+3,42);
    for(const i of [-1,1])columns(-36,i*30,72,0,13,1,0,21);
    loft(rect(0,0,43,34,20),rect(0,0,30,22,26),44);
  }
  if(name==="goldcoast"){
    origin(-28.0061,153.4294);
    loft(rect(0,0,25,23,0),rect(0,0,18,18,245),42);
    loft(rect(0,0,18,18,245),rect(11,0,1,9,275),41);
    box(11,0,1.6,1.6,242,323,41);
    for(const i of [-1,1])bar([i*24,0,0],[i*17,0,247],3,44);
  }
  if(name==="newcastle"){
    // Two small tower footprints on Nobbys Head otherwise extrude as high-rises.
    origin(-32.918475,151.798367);mast(25,1.6);
    origin(-32.918567,151.798404);mast(15,1.7);
    origin(-32.918711,151.798363);
    round(0,0,[[-2,3],[7,2.4,44],[7.5,3.2,43],[8,2,44],[10,2,42],[11,0,43]],16);
  }
  if(["reading","exeter","bonn","bologna"].includes(name)) {
    // Low-rise offices. Recess the ribbon glazing between projecting slab edges.
    function wing(x,y,w,d,floors,k=40) {
      box(x,y,w,d,-5,1,k);
      for(let i=0;i<floors;i++){
        const z=1+3.6*i;
        box(x,y,w-.45,d-.45,z,z+2.25,42);
        box(x,y,w,d,z+2.25,z+3.6,k);
      }
      const h=1+3.6*floors;
      box(x,y,w-1,d-1,h,h+.25,43);
    }
    if(name==="bonn"){
      // The ministry complex wraps around Robert-Schuman-Platz.
      origin(50.706824,7.138717,34);
      wing(-5,28,14,59,5);
      wing(-13,101,14,109,5);
      wing(8,105,96,14,5);
      wing(-30,-10,60,13,6);
      wing(-1,-34,13,60,6);
      wing(34,-7,56,14,6);
      wing(86,2,60,14,6);
      wing(110,-24,15,67,6);
      for(const [x,y] of [[-6,56],[-13,104],[54,109],[58,-4],[111,-49]]){
        box(x,y,9,10,-4,22,41);
        box(x,y,7,8,22,23,43);
      }
      box(0,0,17,17,-4,17,42);
      box(-8,8,18,15,4,4.6,41);
      for(let i=0;i<12;i++){
        const x=-21-i*2;
        box(x,7,.14,.14,-3,10,41);
        box(x,8, .1,2,8,9.8,[42,44,45,46][i%4]);
      }

      // Rheinaue campus, illustrative completed form on the construction site.
      origin(50.70927,7.13906,34);
      wing(-18,18,31,32,17,43);
      for(const sign of [-1,1])for(let i=-14;i<=14;i+=2){
        box(-18+i,18+sign*16,.18,.35,0,62.4,41);
        box(-18+sign*15.5,18+i,.35,.18,0,62.4,41);
      }
      box(-18,18,29,30,62.45,65,42);
      box(-18,18,22,23,65,68,41);
      wing(17,18,32,32,3,41);
      wing(17,-18,32,30,2,41);
      box(18,-21,32,24,5,13,40);
      box(0,0,33,12,-4,8,42);
      box(-9,-6,19,16,4,4.6,41);
      for(let i=0;i<6;i++)box(-30+i*5,2,.6,.65,-4,6,41);
    } else if(name==="bologna"){
      // Five parallel Botti. ECMWF occupies the three southern bays.
      // The east gables face Via Stalingrado. Build each barrel in strips.
      origin(44.520343,11.359865,-25);
      for(let i=0;i<5;i++){
        const y=(i-2)*29.4;
        box(0,y,112,29.35,-4,9,i<3?42:40);
        const arc=t=>9+6*(1-t*t);
        for(let j=0;j<20;j++){
          const t=j/10-1,u=t+.1;
          const a=y+t*14.7,b=y+u*14.7,h=arc(t),k=arc(u);
          face([-57,a,h],[57,a,h],[57,b,k],[-57,b,k],44);
          for(const s of [-1,1]){
            const x=s*56;
            face([x,a,9],[x,b,9],[x,b,k],[x,a,h],i<3?42:40);
            face([s*57,a,h-.6],[s*57,b,k-.6],[s*57,b,k],[s*57,a,h],41);
          }
        }
        if(i<3){
          for(let j=-6;j<=6;j++)box(56.15,y+j*2.2,.35,.18,-3,arc(j*2.2/14.7)-.25,43);
          for(const z of [4,8])box(56.14,y,.35,29,z,z+.22,43);
          box(56.3,y,1,5,-3,3.7,42);
          box(57,y,3,6,3.7,4,41);
        }
        box(56,y-14.4,1.2,.6,-3,9.3,41);
      }
      for(let i=0;i<18;i++){
        const y=-68+i*4.4;
        box(66,y,.13,.13,-3,9,41);
        box(67,y,2,.12,7.6,8.9,[44,42,45,46][i%4]);
      }
    } else if(name==="reading"){
      // Shinfield Park computer hall, link, projecting wing and office block.
      origin(51.41969,-.9503,8);
      box(-80,-4,61,43,-5,8.5,46);
      box(-80,-4,62,44,8.5,9,41);
      for(let i=0;i<6;i++)box(-104+i*9,-4,5,36,9,9.7,43);
      wing(-37,-4,26,9,2);
      wing(-34,-19,10,27,2);
      wing(-17,12,54,16,3);
      wing(-2,0,29,11,3);
      box(-8,9,18,6,11.8,13.6,41);
      box(10,7,3,10,-3,10,42);
      box(14,7,8,11,3.2,3.7);
      for(const y of [2,12])box(17,y,.35,.35,-2,3.2);
      for(let i=0;i<14;i++){
        const x=22+i*.65,y=15+i*1.65;
        box(x,y,.13,.13,-2,8,41);
        box(x+1,y,2,.09,6.6,7.9,[42,44,45,46][i%4]);
      }

      // Whiteknights proposal on the former TOB1 site. Local +y faces Earley Gate.
      origin(51.43971,-.93454,-34);
      wing(0,-9,44,62,3,41);
      for(const side of [-1,1]){
        const x=side*15;
        box(x,22,18,24,-5,4,40);
        box(x,22,19,25,4,16,46);
        for(let i=-3;i<=3;i++)for(let j=0;j<3;j++){
          const z=4.6+3.8*j;
          box(x+i*2.4,34.54,.85,.15,z,z+2.8,42);
        }
        for(let i=0;i<28;i++)box(side*22.15,-39+i*1.75,.9,.33,1,12,41);
        box(side*11,-10,9,23,12,13.6,41);
      }
      box(0,24,12,20,-4,16,42);
      box(0,34,12,9,4,19.5,42);
      box(0,34,12.5,9.5,3.8,4.2,41);
      for(let i=-5;i<=5;i++)box(i*1.18,38.6,.23,.55,4,19.7,41);
      for(let i=0;i<18;i++){
        const y=40+i*1.8;
        box(12,y,.12,.12,-3,9,41);
        box(13,y,2,.09,7.5,8.9,[44,45,42,46][i%4]);
      }
    } else {
      // FitzRoy Road. Glazed internal street, canopy and radiating office fingers.
      origin(50.727,-3.475);
      wing(-67,54,64,68,3);
      wing(-19,89,155,17,3,41);
      wing(-58,102,87,21,2);
      wing(-15,58,56,25,3);
      wing(-21,23,155,30,3,41);
      for(let i=0;i<4;i++){
        const x=-88+39*i, y=i===0?1:-7;
        wing(x,y,20,44,3);
        box(x,y-23,5,7,-5,13,41);
        for(let j=-2;j<=2;j++)box(x+j*4,y-22,.35,.7,-4,12,41);
      }
      loft([[28,-3,-5],[77,24,-5],[52,49,-5],[28,42,-5]],
           [[28,-3,13],[77,24,13],[52,49,13],[28,42,13]],42);
      for(let i=0;i<12;i++){
        box(28+4*i,-3+2.2*i,.42,.5,-4,14,41);
        box(76-2*i,25+2*i,.42,.5,-4,14,41);
      }
      box(-12,25,133,11,11.8,14,42);
      loft([[20,-9,13],[88,23,15],[55,54,14],[20,46,13]],
           [[20,-9,14],[88,23,16],[55,54,15],[20,46,14]],41);
      for(const y of [17,30])box(78,y,.65,.65,-4,15,41);
      box(45,21,4,4,15,17,41);
      dome(45,21,17,2.8,3,0,44);

      // Exeter Cathedral. Local x follows the nave eastwards.
      origin(50.72251,-3.5299,-7);
      function pitched(x,y,w,d,h,rise){
        box(x,y,w,d,-5,h);
        loft(rect(x,y,w/2+.2,d/2+.25,h),rect(x,y,w/2,.1,h+rise),43);
      }
      pitched(4,0,106,14,22,6);
      pitched(63,0,14,10,13,4);
      box(-49,0,2.5,26,-4,16);
      box(-49,0,2,15,16,24);
      function lancet(x,y,w,d,z,h){
        box(x,y,w,d,z,h,42);
        loft(rect(x,y,w/2,d/2,h),rect(x,y,.06,.06,h+1.5),42);
      }
      for(let j=-5;j<=5;j++)lancet(-50.1,j, .45,.78,13,21-.14*j*j);
      for(let j=-10;j<=10;j++)lancet(-50.3,j*1.2,.32,.8,1,9);
      for(const side of [-1,1]){
        pitched(4,side*9,106,6,11,3);
        for(let i=-47;i<56;i+=6){
          box(i,side*12,1.3,3,-4,15);
          box(i,side*7,.85,1,12,23);
          loft(rect(i,side*12,.48,.7,14),rect(i,side*7,.48,.7,20),40);
          for(const t of [-1,0,1]){
            lancet(i+3+t,side*7,.83,.35,15,20);
            lancet(i+3+t,side*12,.83,.35,3,9);
          }
        }
        const y=side*16;
        box(0,y,14,16,-5,41);
        for(const z of [15,24,32,40])box(0,y,14.6,16.6,z,z+.65);
        for(const a of [-1,1]){
          for(const b of [-1,1])box(a*6.6,y+b*7.6,1.7,1.7,-4,43);
          for(const z of [26,34])for(const t of [-3,0,3]){
            lancet(a*7,y+t,.4,1.8,z,z+4);
            lancet(t,y+a*8,1.8,.4,z,z+4);
          }
          for(let j=-6;j<=6;j+=2){
            box(j,y+a*7.8,1,.6,41,42);
            box(a*6.8,y+j,.6,1,41,42);
          }
        }
      }
    }
  }
  if(name==="wellington") {
    origin(-41.278437,174.776626);
    round(0,0,[[-7,26],[8,26,40],[9,24,31]],48);
    for(let i=0;i<8;i++){
      const z=9+4.6*i,r=24-1.28*i;
      round(0,0,[[z,r],[z+.8,r,40],[z+3.9,r-.8,42],[z+4.6,r-1.28,41]],48);
    }
    round(0,0,[[45,14],[49,12,42],[51,9,42],[51,0,42]],48);
    box(0,0,.4,.4,51,72,31);
    origin(-41.2778,174.77635,-17);
    box(30,0,12,39,0,5);columns(36,-16,0,32,8,1.15,5,19);
    box(32,0,12,37,19,22,33);box(0,0,60,78,20,22,32);
    for(const j of [-1,1])for(let i=0;i<6;i++)for(const z of [5,12])
      box(30,j*(21+i*3.6),1.2,1.7,z,z+4,43);
    origin(-41.283871,174.768481,19);
    box(0,0,32,17,-6,13,40);box(-9,-8,13,9,-5,12,40);
    for(const z of [3,6.4,9.8])box(0,0,32.3,17.3,z,z+1.8,42);
    box(2,0,11,8,13,15,32);dome(-9,0,14.5,2,2,-.65);
    origin(-41.28413,174.768386);mast(18,1.2);
    origin(-41.233525,174.779406);mast(104,6);
    origin(-41.296014,174.796628);mast(38,2.5);
    origin(-41.295756,174.795954);mast(26,1.4);
  }
  if(name==="newplymouth") {
    origin(-39.05735,174.027466);
    round(0,0,[[-8,13.7],[183,8.6,40],[197,8.5,32],[198,8.7,40],[198,0,43]],36);
    for(let i=0;i<5;i++)round(4.7*Math.cos(i*1.257),4.7*Math.sin(i*1.257),[[198,1.7],[199,1.7,32],[199,0,43]],10);
  }
  if(name==="dunedin"){
    origin(-45.8746,170.50786,18);box(0,0,12,14,4,22,46);clock(7,18,2.5);spire(0,0,22,9,37,43,4);
  }
  if(name==="christchurch"){
    origin(-43.53093,172.63706);
    loft(rect(0,0,35,11,29),rect(0,0,35,.2,36),31);
  }
  if(name==="santamonica"){
    origin(34.008227,-118.497834,90);
    wheel(13,22,20,47);
    origin(34.00857,-118.49818,41);
    Z=0;
    box(0,0,490,34,6,8,46);box(40,-44,181,66,6,8,46);
    for(let i=-240;i<=240;i+=10)for(const j of [-15,0,15])box(i,j,.8,.8,-2,6,32);
    for(const i of [-95,-72,6,95])box(i,0,18,14,8,14,40);
    for(let i=0;i<50;i++) {
      const a=i*2*Math.PI/50,x=44+72*Math.cos(a),y=-49+22*Math.sin(a);
      box(x,y,.65,.65,7,15+5*Math.sin(3*a),47);
      box(x,y,9,3,15+5*Math.sin(3*a),16+5*Math.sin(3*a),44);
    }
  }
  if(name==="london"){
    origin(51.503342,-.119677,78);wheel(60,73,32,44);
    origin(51.504408,-.086438,15);
    for(const [w,d,z,h] of [[32,21,-8,286],[22,29,-8,296],[15,17,170,309.6]]){
      loft(rect(0,0,w,d,z),rect(3,2,2,.8,h),42);
      for(const i of [-1,1])loft(rect(i*w,d,.5,.5,z),rect(3+i*2,1,.2,.2,h),41);
    }
    origin(51.514475,-.080333);
    const ring=(z,r,a)=>Array.from({length:24},(_,i)=>[r*Math.cos(a+i*Math.PI/12),r*Math.sin(a+i*Math.PI/12),z]);
    let prev=ring(-5,24,0);
    for(let j=0;j<=40;j++){
      const z=j*4.5, r=29*Math.sqrt(Math.max(.001,1-((z-63)/117)**2));
      const next=ring(z,r,j*Math.PI/48);
      for(let i=0;i<24;i++){
        const k=(i+1)%24;
        face(prev[i],prev[k],next[k],next[i],i%4===0?43:42);
      }
      prev=next;
    }
    origin(51.49932,-.12458,-12);
    box(38,0,17,245,0,24,40);box(38,0,18,245,24,26,32);
    for(let i=-119;i<120;i+=4){
      box(46.6,i,1,1.8,7,20,43);box(46.6,i+2,1.5,1,3,27,40);
      if((i+119)%16===0)spire(46,i+2,26,1.8,34,32,4);
    }
    for(const [lat,lon,w,h] of [[51.5007,-.124574,12,96],[51.498326,-.125361,21,98]]){
      origin(lat,lon,-12);
      const top=w===12?65:94;
      box(0,0,w,w,-5,top,40);
      for(let z=13;z<=top;z+=13)box(0,0,w+1,w+1,z,z+1,32);
      for(const i of [-1,1])for(const j of [-1,1]){
        box(i*w/2,j*w/2,1.6,1.6,0,top+3,40);spire(i*w/2,j*w/2,top+3,1.3,top+8,32,4);
      }
      if(w===12){clock(6,55,3.6);spire(0,0,66,9,h,43,4);}
      else box(0,0,.4,.4,94,111,31);
    }
  }
  if(anchor?.length===2){
    origin(...anchor);
    const pods={vancouver:[168,130,22],calgary:[191,154,16],lasvegas:[350,270,23],sanantonio:[229,177,20],rotterdam:[185,100,13]};
    if(pods[name]){
      const [h,z,r]=pods[name];
      round(0,0,[[0,r*.51],[z-14,r*.35,40],[z,r,41],[z+6,r,42],[z+8,r,44],[z+12,r*.83,42],[z+15,3,41],[h,.3,31]],32);
    }
    if(name==="seattle"){
      for(let i=0;i<3;i++){
        const leg=(r,z)=>[X+r*Math.cos(i*2.094),Y+r*Math.sin(i*2.094),Z+z];
        const beam=girder(out);
        beam(leg(20,-4),leg(6,113),4,3,44);beam(leg(6,113),leg(19,151),4,3,44);
      }
      round(0,0,[[-5,3],[139,3,31],[146,20],[149,15,42],[152,21,42],[154,21,44],[158,9,47],[160,1],[184,.2,44]],40);
    }
    if(name==="stlouis"){
      const beam=girder(out);
      let prev;
      for(let i=-50;i<=50;i++){
        const y=i/50, p=[X-y*31,Y+y*91,Z+192*(1-(Math.cosh(3*y)-1)/(Math.cosh(3)-1))];
        if(prev)beam(prev,p,5+9*y*y,5+9*y*y,41);
        prev=p;
      }
    }
    if(name==="chicago"){
      [200,275,345,345,442,275,200,442,345].forEach((h,i)=>{
        const x=23*(i%3-1),y=23*(Math.floor(i/3)-1);
        box(x,y,22.9,22.9,10,h,43);
        for(let z=26;z<h;z+=8)box(x,y,23,23,z,z+.65,31);
        if(h===442)spire(x,y,h,2,527,41);
      });
    }
    if(name==="detroit"){
      round(0,0,[[10,24],[215,24,42],[222,24,31],[222,0,31]],28);
      for(const i of [-1,1])for(const j of [-1,1])round(i*40,j*40,[[12,20],[151,20,42],[159,20,31],[159,0,31]],24);
    }
    if(name==="dallas"||name==="berlin"){
      const tv=name==="berlin",h=tv?207:155,r=tv?16:18;
      round(0,0,[[-4,10],[h,5,40],[h+r,5,41]],24);
      dome(0,0,h,r,r,-Math.PI/2,41);
      round(0,0,[[h-3,r+.2],[h+3,r+.2,42]],30);
      if(tv)for(let i=0;i<15;i++)round(0,0,[[222+i*9.75,3-i*.17],[222+(i+1)*9.75,2.83-i*.17,i%2?47:44]],10);
    }
    if(name==="prague"){
      for(const [x,y,h] of [[0,0,216],[13,0,133],[-5,10,133]])round(x,y,[[-2,3],[h,2,41]],14);
      for(const z of [62,90,119])box(0,0,32,22,z,z+9,42);
    }
    if(name==="birmingham"){
      box(0,0,10,10,-4,132,32);
      for(let z=105;z<145;z+=6)round(0,0,[[z,12],[z+2,12,41],[z+2,0,41]],20);
      spire(0,0,132,4,152,31);
    }
    if(name==="dublin")spire(0,0,-3,1.6,121,41,16);
    const glass={edmonton:251,minneapolis:241,houston:305,manchester:169,frankfurt:259};
    if(glass[name]){
      const h=glass[name],w=name==="manchester"?26:43;
      box(0,0,w,44,0,h,42);
      for(let i=12;i<h;i+=5)box(0,0,w+.3,44.3,i,i+.55,41);
      if(name==="frankfurt")spire(0,0,h,2,300,41);
      if(name==="manchester")box(4,0,w+8,44,85,90,31);
    }
    const domes={victoria:[17,75],winnipeg:[23,77],montreal:[24,124],baltimore:[19,69],atlanta:[29,83],
      austin:[35,94],saltlake:[27,87],belfast:[22,53],madrid:[25,73],budapest:[26,96],helsinki:[25,62],florence:[25,114]};
    if(domes[name]){
      const [z,h]=domes[name],r=(h-z)*.26;
      const k=["florence","austin"].includes(name)?46:name==="atlanta"?51:42;
      round(0,0,[[z-4,r],[h-r*2.1,r,40],[h-r*2,r+1,33],[h-r*1.8,r,40]],24);
      dome(0,0,h-r*1.8,r,r*1.4,0,k);
      spire(0,0,h-r*.48,r*.19,h,k);
      if(name==="budapest"||name==="helsinki"||name==="victoria")
        for(const x of [-1,1])for(const y of [-1,1])spire(1.6*r*x,1.6*r*y,z-3,5,z+22,k);
    }
    const halls={milwaukee:108,philadelphia:167,miami:78,sandiego:61,glasgow:70,cardiff:59,amsterdam:53,
      brussels:96,vienna:136,warsaw:237,copenhagen:106,stockholm:106,quebec:79};
    if(halls[name]){
      const h=halls[name],w=h>150?26:13;
      const x=name==="stockholm"?45:0,y=name==="philadelphia"?48:0;
      box(x,y,1.4*w,1.4*w,0,h*.52,32);
      box(x,y,w,w,h*.5,h*.73,40);
      if(!["vienna","brussels","quebec","amsterdam"].includes(name) && x===0 && y===0)
        clock(w/2,h*.63,w*.28);
      spire(x,y,h*.73,w*.73,h,42,4);
      if(name==="warsaw")box(0,0,58,58,20,95,40);
    }
    if(name==="edinburgh"||name==="barcelona"||name==="milan"){
      const h=name==="edinburgh"?61:name==="barcelona"?172:108;
      const k=name==="edinburgh"?43:40;
      spire(0,0,0,h*.13,h,k);
      const count=name==="edinburgh"?4:12;
      for(let j=0;j<count;j++){
        const a=j*2*Math.PI/count;
        spire(Math.cos(a)*h*.21,Math.sin(a)*h*.14,0,h*.043,h*(.6+.14*(j%2)),k);
      }
    }
    if(name==="munich"||name==="cologne"||name==="zurich"){
      const h=name==="cologne"?157:name==="munich"?99:62;
      for(const i of [-1,1]){
        const x=name==="zurich"?-9:-42,y=i*(name==="zurich"?9:16);
        box(x,y,16,16,0,h*.62,40);
        if(name==="cologne")spire(x,y,h*.62,12,h,32,8);
        else {box(x,y,13,13,h*.62,h-10,40);dome(x,y,h-10,7,10,0,42);}
      }
    }
    if(name==="liverpool"||name==="oslo"){
      for(const i of [-1,1]){
        if(name==="oslo")box(i*32,0,25,30,0,65+i,46);
        else {box(0,i*26,14,14,40,83,40);dome(0,i*26,83,7,10,0,42);spire(0,i*26,93,2,98,42);}
      }
    }
    if(name==="lisbon"||name==="portland"){
      const h=name==="lisbon"?30:16;
      box(0,0,14,15,0,h,40);
      for(const x of [-7,7])for(const y of [-7,7])spire(x,y,h-1,2,h+5,32);
    }
    if(name==="hamburg"){
      for(let i=0;i<50;i++)box(i*1.9-46,0,2,58,36,90+17*Math.cos(i*.24),42);
    }
  }
  return new Float32Array(out);
}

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
    const lod=tile.roofs?.size?roofLevels(data,tile,ground):null;
    lod?.pick(...eye);
    const { vertices, ranges } = lod || (tile.key==="stations" ? {vertices:stations(data,scene,ground,area.nationalTiles ? areas.find(a=>a.name==="otakicamp") : area)} : tile.key === "wand" ? {vertices:windWand(scene,ground,...data)} : tile.key === "east" ? {vertices:easternLandmarks(area.name,scene,ground,area.anchor)} : tile.key === "california" ? {vertices:california(area.name,scene,ground)} : tile.key === "colorado" ? {vertices:colorado(area.name,scene,ground)} : tile.key === "giza" ? {vertices:giza(scene,ground)} : tile.key === "bridge"
      ? { vertices: harbourBridge(scene, ground) }
      : tile.key === "skyline"
      ? skylineMesh(data, tile, ground) : { vertices: mesh(data, tile, ground) });
    const buffer = device.createBuffer({
      size: vertices.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(buffer, 0, vertices);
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
      upload(tile, key==="stations" ? JSON.parse(new TextDecoder().decode(bytes)) : new Int16Array(bytes));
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
    follow(east, north, height, enabled, detail, wind=[0,0], full=true, capture=false) {
      if(enabled){
        if(full!==eye[2] || Math.hypot(east-eye[0],north-eye[1])>=32){
          eye=[east,north,full];
          pendingRoofs=[...loaded.values()].filter(entry=>entry.lod);
          clearTimeout(settleRoof);
          settleRoof=full && !capture && pendingRoofs.length ?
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
      if((area.name==="ross" || area.name==="otakicamp") && active && Math.hypot((scene.lon-area.lon)*111320*Math.cos(scene.lat*rad)+east,(scene.lat-area.lat)*111160+north)<5500) tiles.push({key:"stations"});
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

// Illustrative cantilever bending. Integrate the tilt along a fixed 45 m
// tube so it cannot stretch. Inputs are surface wind towards east and north.
export function windWand(scene,ground,u,v) {
  const out=[];
  let x=(174.0719117-scene.lon)*111320*Math.cos(scene.lat*rad);
  let y=(-39.0560179-scene.lat)*111160,z=ground(x,y);
  const speed=Math.hypot(u,v);
  const bend=.74*(1-Math.exp(-(speed*speed)/175));
  // Share each ring between adjacent sections so no joints can open.
  // Codes 60..71 carry the radial direction for the screen-space minimum width.
  const ring=()=>Array.from({length:12},(_,j)=>[
    x+.1*Math.cos(j*Math.PI/6),y+.1*Math.sin(j*Math.PI/6),z,60+j]);
  let prev=ring();
  for(let i=0;i<48;i++) {
    const a=bend*(1-(1-(i+.5)/48)**2);
    const d=45/48*Math.sin(a)/(speed||1);
    x+=u*d;y+=v*d;z+=45/48*Math.cos(a);
    const next=ring();
    for(let j=0;j<12;j++){
      const k=(j+1)%12;
      out.push(...prev[j],...prev[k],...next[k],...prev[j],...next[k],...next[j]);
    }
    prev=next;
  }
  // Red globe at the free end.
  function point(i,j) {
    const a=i*Math.PI/6, b=j*Math.PI/6, r=.625*Math.cos(a);
    return [x+r*Math.cos(b),y+r*Math.sin(b),z+.625+.625*Math.sin(a),45];
  }
  for(let i=-3;i<3;i++) for(let j=0;j<12;j++) {
    if(i>-3) out.push(...point(i,j),...point(i,j+1),...point(i+1,j));
    if(i<2) out.push(...point(i+1,j),...point(i,j+1),...point(i+1,j+1));
  }
  return new Float32Array(out);
}
