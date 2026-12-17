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

export function mesh(data, tile, ground) {
  // Coordinates are in metres relative to the launch, heights in metres MSL.
  // Each wall meets the lowest sampled ground, including on steep streets.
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
    if (tile.tower && data[i+3] === 3280) {
      const {x,y} = tile.tower;
      const first = i + 5 + rings;
      if (Math.hypot(tile.x + data[first]*.1*tile.scale - x,
                     tile.y + data[first+1]*.1 - y) < 24) {
        landmark = i;
        tower = skyTower(x,y,ground(x,y));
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
    const ends = i + 5,
      xy = ends + rings,
      roof = xy + 2 * n;
    if (i === landmark) {
      out.set(tower,offset);
      offset += tower.length;
      i = roof + indices;
      continue;
    }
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
      if(i>2)beam(edge[j],edge[t],.36,1.35,31);
    }
    lower=edge;
  }
  for(const sign of [-1,1]){
    const a=x+sign*12;
    beam([a,y,base+107],[a,y,base+203],6,10,44);
  }
  for(let i=0;i<4;i++)for(const p of [lower[i],lower[(i+1)%4],[x,y,base+260]])out.push(...p,44);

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

export function stream(device, area, scene, ground, redraw, status, areas = [area]) {
  const frontRange = areas.filter(a => ["boulder","denver"].includes(a.name));
  const inColorado = frontRange.includes(area);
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
  function upload(tile, data) {
    tile.tower = tower;
    const { vertices, ranges } = tile.key === "california" ? {vertices:california(area.name,scene,ground)} : tile.key === "colorado" ? {vertices:colorado(area.name,scene,ground)} : tile.key === "giza" ? {vertices:giza(scene,ground)} : tile.key === "bridge"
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
        "./buildings-v1/" + area.name + "/" + key + ".bin" +
          (area.name === "boulder" && (key === "skyline" || key === "-2_-4") ? "?v=2" : ""),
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
    follow(east, north, height, enabled, detail) {
      if (inColorado) {
        const next = district(frontRange, {
          lat: scene.lat + north/111160,
          lon: scene.lon + east/(111320*Math.cos(scene.lat*rad)),
        });
        if (next && next !== area) {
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
      if (skyline && ["sf","la"].includes(area.name)) {
        const tile = {key:"california"};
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
