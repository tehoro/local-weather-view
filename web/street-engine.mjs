// NZ street data © OpenStreetMap contributors via Geofabrik, ODbL 1.0.
// Coordinates are z18 world pixels. A z13 cell spans 8192 of those pixels.
export function decode(bytes,id){
  const [cx,cy]=id.split('_').map(Number);
  let i=0;
  function uint(){
    let n=0;
    for(let shift=0;shift<=28 && i<bytes.length;shift+=7){
      const b=bytes[i++];
      n+=(b&127)*2**shift;
      if(b<128)return n;
    }
    throw Error('Invalid street coordinate');
  }
  function delta(){const v=uint();return (v>>>1)^-(v&1)}
  const lines=[];
  while(i<bytes.length){
    const kind=[null,'road','service','path'][bytes[i++]];
    const width=bytes[i++]/10;
    i++; // reserved mapping flags
    const length=uint();
    if(!kind||width<1||width>14||length<2||length*2>bytes.length-i)throw Error('Invalid street geometry');
    const xy=new Int32Array(length*2);
    let x=cx*8192,y=cy*8192,l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
    for(let j=0;j<xy.length;){
      x+=delta();y+=delta();
      xy[j++]=x;xy[j++]=y;
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    }
    lines.push({kind,width,xy,l,r,t,b});
  }
  return lines;
}
export function keys(x,y,span){
  const ids=[];
  for(let i=Math.floor(x/8192);i<=Math.floor((x+span-1)/8192);i++)
    for(let j=Math.floor(y/8192);j<=Math.floor((y+span-1)/8192);j++)
      ids.push(i+'_'+j);
  return ids;
}
let index;
const cache=new Map();
async function fetchBytes(id,stats){
  const url=id==='index' ? new URL('./nz-streets-v1.bin',import.meta.url)
    : 'https://lwv-nz-residential.neilgordon.workers.dev/streets-v1/'+id;
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Street data unavailable '+response.status);
  const blob=await response.blob();
  stats.size+=blob.size;
  if(id!=='index')stats.tiles++;
  const data=blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(data).arrayBuffer());
}
async function tile(id,stats){
  let job=cache.get(id);
  if(job)cache.delete(id);
  else job=fetchBytes(id,stats).then(bytes=>decode(bytes,id)).catch(e=>{
    if(cache.get(id)===job)cache.delete(id);
    throw e;
  });
  cache.set(id,job);
  while(cache.size>10)cache.delete(cache.keys().next().value);
  return job;
}
// Small regional extract of © swisstopo swissTLM3D. Keep it independent
// of the national NZ index so neither region downloads the other's data.
let marchissy;
async function swissLines(stats){
  const r=await fetch(new URL("./marchissy-streets.bin",import.meta.url),{signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error("Missing street extract");
  const blob=await r.blob();
  stats.tiles++;stats.size+=blob.size;
  const rows=await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).json();
  return rows.map(([kind,width,xy])=>{
    let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
    for(let j=0;j<xy.length;j+=2){
      l=Math.min(l,xy[j]);r=Math.max(r,xy[j]);t=Math.min(t,xy[j+1]);b=Math.max(b,xy[j+1]);
    }
    return {kind,width,xy,l,r,t,b};
  });
}
export async function paint(canvas,lat,z,west,north,side,region="nz"){
  const stats={size:0,tiles:0,changed:false};
  const unit=2**(18-z), x=west*256*unit,y=north*256*unit, span=side*256*unit;
  let batches;
  if(region==="marchissy"){
    marchissy??=swissLines(stats).catch(e=>{marchissy=null;throw e});
    batches=[await marchissy];
  }else{
  index??=fetchBytes('index',stats).then(bytes=>new Set(JSON.parse(new TextDecoder().decode(bytes))))
    .catch(e=>{index=null;throw e});
  const available=await index;
  const ids=keys(x,y,span).filter(id=>available.has(id));
  batches=await Promise.all(ids.map(id=>tile(id,stats)));
  }
  const visible=[];
  for(const lines of batches)for(const p of lines){
    if(p.r>=x-32&&p.l<x+span+32&&p.b>=y-32&&p.t<y+span+32)visible.push(p);
  }
  if(!visible.length)return stats;
  const scale=canvas.width/span, px=scale*2**26/(40075016.69*Math.cos(lat*Math.PI/180));
  const mask=new OffscreenCanvas(canvas.width,canvas.height);
  const ctx=mask.getContext('2d',{willReadFrequently:true});
  ctx.lineJoin=ctx.lineCap='round';
  const pens = new Map();
  for(const {kind,width,xy} of visible){
    const k=kind+'-'+width;
    if(!pens.has(k))pens.set(k,{kind,width,path:new Path2D()});
    const {path}=pens.get(k);
    path.moveTo((xy[0]-x)*scale,(xy[1]-y)*scale);
    for(let i=2;i<xy.length;i+=2)path.lineTo((xy[i]-x)*scale,(xy[i+1]-y)*scale);
  }
  // Paint the outer verge, then actual mapped paths, then road surfaces.
  // This joins intersections without drawing lines across the junctions.
  for(const [category,colour,extra] of [['road','#00ff00',5],['path','#0000ff',0],['service','#8a0000',0],['road','#ff0000',0]]){
    ctx.strokeStyle=colour;
    for(const {kind,width,path} of pens.values())if(kind===category){
      ctx.lineWidth=(width+extra)*px;ctx.stroke(path);
    }
  }
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const ground=canvas.getContext('2d');
  const photo=ground.getImageData(0,0,canvas.width,canvas.height),data=photo.data;
  const strength=z===18?1:0.58;
  for(let i=0;i<data.length;i+=4){
    if(!pixels[i+3]||!data[i+3])continue;
    const r=data[i],g=data[i+1],b=data[i+2],light=(r+g*2+b)*.25;
    const green=Math.max(0,Math.min(1,(g-(r+b)*.5-1)/14));
    const neutral=Math.max(0,Math.min(1,(50-(Math.max(r,g,b)-Math.min(r,g,b)))/30));
    const alpha=strength*pixels[i+3]/65025;
    // Preserve painted white lines and deep shadows. Only tint a verge
    // where the original aerial image actually shows vegetation.
    const road=alpha*pixels[i]*neutral*(1-green)*Math.min(1,Math.max(0,(206-light)/46));
    const path=alpha*pixels[i+2]*neutral*(1-green);
    const grass=alpha*pixels[i+1]*green;
    const delta= -road*light*.28+path*Math.max(0,167-light)*.50*Math.min(1,light/90);
    data[i]=r+delta-grass*17;
    data[i+1]=g+delta-grass*4;
    data[i+2]=b+delta-grass*18;
  }
  ground.putImageData(photo,0,0);
  stats.changed=true;return stats;
}
