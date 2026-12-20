// North increases with row number, matching eastNorth in the lighting shader.
import Pbf from 'pbf';
import {VectorTile} from '@mapbox/vector-tile';
const rad=Math.PI/180;
export function region(lat,lon,near=false){
  const size=near?1024:2048, radius=near?1.25:20;
  const scale=111.32*Math.cos(lat*rad);
  const n=2**Math.min(near?14:11,Math.floor(Math.log2(360*scale/radius)));
  const x=l=>(l+180)*n/360;
  const y=l=>n*(1-Math.asinh(Math.tan(l*rad))/Math.PI)/2;
  const tiles=[];
  for(let i=Math.floor(x(lon-radius/scale));i<=x(lon+radius/scale);i++)
    for(let j=Math.floor(y(lat+radius/111.16));j<=y(lat-radius/111.16);j++)
      tiles.push({i,j,path:[Math.log2(n),(i+n)%n,j].join('/')});
  return {size,tiles,project(x,y){
    return [size*(.5+(360*x/n-180-lon)*scale/(2*radius)),
            size*(.5+(Math.atan(Math.sinh(Math.PI*(1-2*y/n)))/rad-lat)*111.16/(2*radius))];
  }};
}
export function pack(data){
  const words=new Uint32Array(data.length/128);
  for(let i=0;i<data.length/4;i++)if(data[4*i+3]>=128)words[i>>5]|=1<<(i&31);
  return words;
}
async function request(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('Water map '+response.status);
  return response;
}
async function draw({lat,lon,near}){
  const {size,tiles,project}=region(lat,lon,near);
  const meta=await (await request('https://tiles.openfreemap.org/planet')).json();
  const template=meta.tiles[0];
  if(!template.startsWith('https://tiles.openfreemap.org/planet/')||!template.includes('{z}/{x}/{y}'))throw Error('Unknown water source');
  const ctx=new OffscreenCanvas(size,size).getContext('2d',{willReadFrequently:true});
  async function next(){
    while(tiles.length){
      const {i,j,path}=tiles.pop();
      const bytes=await (await request(template.replace('{z}/{x}/{y}',path))).arrayBuffer();
      const layer=new VectorTile(new Pbf(new Uint8Array(bytes))).layers.water;
      if(!layer)continue;
      for(let k=0;k<layer.length;k++){
        const feature=layer.feature(k);
        if(feature.type!==3 || feature.properties.intermittent===1)continue;
        ctx.beginPath();
        for(const ring of feature.loadGeometry()){
          for(const [index,p] of ring.entries()){
            const [x,y]=project(i+p.x/layer.extent,j+p.y/layer.extent);
            if(index)ctx.lineTo(x,y);
            else ctx.moveTo(x,y);
          }
          ctx.closePath();
        }
        ctx.fill('evenodd');
      }
    }
  }
  await Promise.all([next(),next(),next()]);
  const pixels=ctx.getImageData(0,0,size,size).data;
  return near?coverage(pixels):pack(pixels);
}
// Retain subpixel shoreline coverage in the close view.
export function coverage(pixels){
  const alpha=new Uint8Array(pixels.length/4);
  for(let i=0;i<alpha.length;i++)alpha[i]=pixels[4*i+3];
  return new Uint32Array(alpha.buffer);
}
if(typeof WorkerGlobalScope!=='undefined')self.onmessage=async ({data})=>{
  try{
    const words=await draw(data);
    self.postMessage(words,[words.buffer]);
  }catch(e){self.postMessage(String(e));}
};
