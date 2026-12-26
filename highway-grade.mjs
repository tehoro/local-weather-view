// NZ road and rail elevations. All heights are metres. Only called at DEM preparation
// time, before computing the camera base, terrain normals and shadow maps.
import {sizes} from "./scenery-index.mjs?v=704265eee056";
const rad=Math.PI/180;
const recent=new Map();
const stride=13;
export function needed(p,patch,available=sizes){
  const {x,y,width,height,dx}=patch;
  if(dx!==.002 || p.roadGrade===false)return [];
  const a=Math.sin(p.bearing*rad), b=Math.cos(p.bearing*rad);
  const eastScale=111320*Math.cos(p.lat*rad);
  const ex=(width/2-x)*2, ey=(height/2-y)*2;
  const lon=p.lon+(a*ex-b*ey)/eastScale,lat=p.lat+(b*ex+a*ey)/111160;
  // Cells own segments by midpoint. Include the bank and half a segment.
  const du=(width*Math.abs(a)+height*Math.abs(b)+25)/eastScale;
  const dv=(width*Math.abs(b)+height*Math.abs(a)+25)/111160;
  if(lon+du<165 || lon-du>179.99 || lat-dv>-34 || lat+dv< -48)return [];
  const list=[];
  for(let u=Math.floor((lon-du)*16);u<=Math.floor((lon+du)*16);u++){
    for(let v=Math.floor((lat-dv)*24);v<=Math.floor((lat+dv)*24);v++){
      const key=u*10000-v;
      if(available.has(key))list.push(key);
    }
  }
  return list;
}
async function load(key,size){
  const id=key;
  let tile=recent.get(id);
  if(!tile){
    const response=await fetch('https://lwv-nz-residential.neilgordon.workers.dev/grades-v1/'+key,
      {signal:AbortSignal.timeout(3500)});
    if(!response.ok)throw Error('NZ road data '+response.status);
    const compressed=await response.blob();
    if(size && compressed.size!==size)throw Error("Incomplete scenery tile");
    const raw=await new Response(compressed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if(!raw.byteLength || raw.byteLength%(stride*2))throw Error('Incomplete NZ road data');
    tile=new Int16Array(raw);
  }
  recent.delete(id);
  recent.set(id,tile);
  if(recent.size>16)recent.delete(recent.keys().next().value);
  return [key,tile];
}
export async function profiles(p,patch){
  const keys=needed(p,patch);
  const result=[];
  let next=0;
  await Promise.all(Array.from({length:Math.min(3,keys.length)},async()=>{
    while(next<keys.length){
      const i=next++;
      result[i]=await load(keys[i],sizes.get(keys[i]));
    }
  }));
  if(p.roadGrade!==false && patch.dx===.002){
    try{result.dips=(await import("./road-dips.mjs?v=704265eee056")).dips}
    catch(error){console.warn("Using standard crossing heights",error)}
  }
  return result;
}
const smooth=t=>t*t*(3-2*t);
export function applyGrades(out,p,patch,tiles){
  if((!tiles.length && !tiles.dips) || patch.dx!==.002 || p.roadGrade===false)return 0;
  const {width,height,x,y}=patch;
  const a=Math.sin(p.bearing*rad), b=Math.cos(p.bearing*rad);
  const sx=111320*Math.cos(p.lat*rad)/2, sy=111160/2;
  // Sparse scratch space. Pick the nearest carriageway once at each pixel
  // to prevent two overlapping shoulders from accumulating height offsets.
  const mask=new Uint8Array(Math.ceil(width*height/8));
  const pages=[],cols=Math.ceil(width/64);
  for(const [key,data] of tiles){
    const east=((Math.floor(key/10000)+.5)/16-p.lon)*sx;
    const north=((.5-key%10000)/24-p.lat)*sy;
    for(let i=0;i<data.length;i+=stride){
      const e=east+data[i]*sx/800000, n=north+data[i+1]*sy/800000;
      const u=x+e*a+n*b, v=y+n*a-e*b;
      if(u < -14 || v < -14 || u>width+14 || v>height+14)continue;
      const de=(data[i+6]-data[i])*sx/800000,dn=(data[i+7]-data[i+1])*sy/800000;
      const du=de*a+dn*b,dv=dn*a-de*b,len2=du*du+dv*dv;
      if(len2<.01 || len2>29)continue;
      const across=2/Math.sqrt(len2);
      const half=Math.abs(data[i+12])/10;
      const shoulder=half<3.5 ? 4 : 8;
      const radius=half+shoulder,span=radius/2;
      const l=Math.max(0,Math.ceil(u+Math.min(du,0)-span)),r=Math.min(width-1,Math.floor(u+Math.max(du,0)+span));
      const top=Math.max(0,Math.ceil(v+Math.min(dv,0)-span)),bot=Math.min(height-1,Math.floor(v+Math.max(dv,0)+span));
      for(let row=top;row<=bot;row++)for(let col=l;col<=r;col++){
        const dx=col-u,dy=row-v;
        const t=Math.max(0,Math.min(1,(dx*du+dy*dv)/len2));
        const d2=(dx-du*t)**2+(dy-dv*t)**2;
        if(4*d2>=radius*radius)continue;
        const distance=2*Math.sqrt(d2);
        const page=(row>>6)*cols+(col>>6);
        const scratch=pages[page]??=new Float32Array(8192);
        const slot=((row&63)*64+(col&63))*2;
        const w=((1-t)*data[i+5]+t*data[i+11])*.01;
        const score=(17-distance)*w;
        if(score<=scratch[slot])continue;
        // Unsigned 2 cm heights avoid introducing steps on gentle grades.
        const z=((1-t)*(data[i+2]&65535)+t*(data[i+8]&65535))*.02;
        const old=out[row*width+col];
        const gap=Math.abs(z-old);
        // A large disagreement may be a different level of an interchange.
        if(gap>=12 || old<=0)continue;
        if(w>.2 && gap<8 && distance<=half-.85){
          const pixel=row*width+col;
          mask[pixel>>3]|=1<<(pixel&7);
        }
        const lateral=(dy*du-dx*dv)*across;
        const side=lateral>0 ? 4 : 3;
        const bank=((1-t)*data[i+side]+t*data[i+6+side])*.1;
        const edge=Math.max(0,distance-half);
        const target=z+bank*Math.min(1,Math.max(0,Math.abs(lateral)-half)/(12-half));
        const weight=w*smooth(1-edge/shoulder)*smooth(Math.min(1,(12-gap)/4));
        scratch[slot]=score;
        scratch[slot+1]=old+weight*(target-old);
      }
    }
  }
  let changed=0;
  for(let i=0;i<pages.length;i++){
    const scratch=pages[i];if(!scratch)continue;
    const base=(i%cols)*64+Math.floor(i/cols)*64*width;
    for(let k=0;k<4096;k++)if(scratch[2*k]){
      out[base+(k&63)+(k>>6)*width]=scratch[2*k+1];changed++;
    }
  }
  // At short underpasses the bare-earth raster follows the lower path.
  // Restore the upper road only in strips independently verified on the DSM.
  if(tiles.dips){
    for(const [lon,lat,angle,z,slope,start,end,left,right] of tiles.dips){
      const e=(lon-p.lon)*sx, n=(lat-p.lat)*sy;
      const u=x+e*a+n*b, v=y+n*a-e*b;
      if(u< -32 || u>width+32 || v< -32 || v>height+32)continue;
      const along=Math.cos(angle-p.bearing*rad),side=-Math.sin(angle-p.bearing*rad);
      const reach=Math.max(-start,end)+6, lateral=Math.max(left,right)+5;
      const rx=(Math.abs(along)*reach+Math.abs(side)*lateral)/2;
      const ry=(Math.abs(side)*reach+Math.abs(along)*lateral)/2;
      const top=Math.max(0,Math.ceil(v-ry)),bottom=Math.min(height-1,Math.floor(v+ry));
      const l=Math.max(0,Math.ceil(u-rx)),r=Math.min(width-1,Math.floor(u+rx));
      for(let row=top;row<=bottom;row++)for(let col=l;col<=r;col++){
        const dx=(col-u)*2,dy=(row-v)*2;
        const d=along*dx+side*dy, rightward=side*dx-along*dy;
        const edge=Math.max(0,rightward-right,-rightward-left);
        const taper=Math.max(0,start-d,d-end);
        if(edge>=5 || taper>=6)continue;
        const i=row*width+col,old=out[i],rise=z+slope*d-old;
        if(!(old>0 && rise>0 && rise<20))continue;
        out[i]=old+rise*smooth(1-edge/5)*smooth(1-taper/6);
        if(!edge && !taper)mask[i>>3]|=1<<(i&7);
        changed++;
      }
    }
  }
  patch.corridors=mask;
  return changed;
}
