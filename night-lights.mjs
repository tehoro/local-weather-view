// NASA Earth Observatory Black Marble 2016, grayscale VIIRS mosaic.
// These are display intensities. The scattering weights are illustrative.
const N=960, tile=720, bins=72, header=4+2*bins;
const upwardOffset=header*4+N*N, streetOffset=upwardOffset+N*N/16;
const waterOffset=streetOffset+16+2048*2048;
const nearOffset=waterOffset+16+2048*2048/8;
export const lightBytes=nearOffset+16+1024*1024;
const base=32800+8910420/4;
const km=111.32/240;
// The surface rows used by the forecast strip contain 10 m east/north
// wind in m/s. Interpolate the vector before taking its magnitude.
export function surfaceSpeed(rows,i,f){
  const a=rows?.[i],b=rows?.[i+1]??a;
  if(!a)return 3;
  const speed=Math.hypot(a[1]+f*(b[1]-a[1]),a[2]+f*(b[2]-a[2]));
  return Number.isFinite(speed)?speed:3;
}
export function skyBins(field,x,y,cosLat){
  const sources=new Float32Array(bins),far=new Float32Array(bins);
  let ambient=0;
  // Combine 4x4 samples before summing the contribution of each source.
  const radius=Math.min(140,158*cosLat);
  for(let j=0;j<N;j+=4)for(let i=0;i<N;i+=4){
    const east=(i+2-x)*km*cosLat,north=(y-j-2)*km;
    const d2=east*east+north*north;
    if(d2>radius*radius)continue;
    let flux=0;
    for(let b=0;b<4;b++){
      const k=(j+b)*N+i;
      for(let a=k;a<k+4;a++)flux+=field[a]*field[a];
    }
    if(!flux)continue;
    const d=Math.sqrt(d2);
    const power=flux*km*km*cosLat/(255*255)*(1-Math.pow(d/radius,4))*Math.exp(-d/85)/(5+d2);
    const near=power*5/(5+d);
    ambient+=near;
    const sector=Math.round(bins*Math.atan2(east,north)/(2*Math.PI));
    const at=(sector+bins)%bins;
    sources[at]+=power-near;
    far[at]+=power*Math.min(1,Math.max(0,(d-5)/10))*Math.min(9,d/6);
  }
  const sky=new Float32Array(2*bins);
  for(let i=0;i<bins;i++)for(let j=0;j<bins;j++){
    const k=Math.min(Math.abs(j-i),bins-Math.abs(j-i));
    sky[bins+i]+=far[j]*Math.exp(-k*k/6);
    sky[i]+=sources[j]*(.06+Math.exp(-k*k/26));
  }
  return {ambient,sky};
}
// Keep one ~7 km square around the camera and reuse adjacent tiles in flight.
function streets(dev,buffer,offset,refresh){
  let index,active,pending,retry=0,shown=false;
  const cache=new Map();
  async function read(key){
    if(!index.has(key))return;
    if(!cache.has(key)){
      const r=await fetch('./streets/'+key+'.bin');
      if(!r.ok)throw Error('Street lights '+r.status);
      const bytes=new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      if(bytes.length!==1024*1024)throw Error('Incomplete street lights');
      cache.set(key,bytes);
      if(cache.size>16)cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }
  async function assemble(x,y){
    if(!index){
      const r=await fetch('./streets/index.json');
      if(!r.ok)throw Error('Street light index '+r.status);
      index=new Set(await r.json());
    }
    const left=Math.round(x)-1024,top=Math.round(y)-1024;
    const field=new Uint8Array(2048*2048),tasks=[];
    for(let i=Math.floor(left/1024);i*1024<left+2048;i++)
      for(let j=Math.floor(top/1024);j*1024<top+2048;j++){
        tasks.push(read(i+'-'+j).then(src=>{
          if(!src)return;
          const u=i*1024-left,v=j*1024-top;
          const start=Math.max(0,-u),end=Math.min(1024,2048-u);
          for(let r=Math.max(0,-v);r<Math.min(1024,2048-v);r++)
            field.set(src.subarray(r*1024+start,r*1024+end),(v+r)*2048+u+start);
        }));
      }
    await Promise.all(tasks);
    const available=field.some(Boolean);
    if(available)dev.queue.writeBuffer(buffer(),offset+16,field);
    active={left,top,available};
  }
  return (pos,on)=>{
    const x=pos.lon*24000,y=-pos.lat*31200;
    const u=x-active?.left,v=y-active?.top;
    const dist=Math.max(Math.abs(u-1024),Math.abs(v-1024));
    const region=(pos.lon>174.4 && pos.lon<175.5 && ((pos.lat<-40.45 && pos.lat>-41.55) ||
      (pos.lat<-36.48 && pos.lat>-37.3))) ||
      (pos.lon>172.3 && pos.lon<172.96 && pos.lat<-43.29 && pos.lat>-43.8);
    if(on && region &&
       (!active || dist>320) && !pending && performance.now()>=retry){
      pending=assemble(x,y).catch(e=>{retry=performance.now()+30000;console.warn(e)})
        .finally(()=>{pending=null;refresh()});
    }
    if(on && active?.available && dist<1024){
      if(shown && u===active.u && v===active.v)return;
      active.u=u;active.v=v;
      dev.queue.writeBuffer(buffer(),offset,new Float32Array([u,v,24000/(111.32*Math.cos(pos.lat*Math.PI/180)),-31200/111.16]));
      shown=true;
    }else if(shown){
      dev.queue.writeBuffer(buffer(),offset,new Float32Array(4));
      shown=false;
    }
  };
}

// Smooth upward flux over neighbourhoods before marching through the air.
export function upward(field){
  const side=N/4,out=new Uint8Array(side*side);
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    let flux=0;
    for(let y=j*4;y<j*4+4;y++)for(let x=i*4;x<i*4+4;x++)flux+=field[y*N+x]**2;
    out[j*side+i]=Math.round(Math.sqrt(flux/16));
  }
  return out;
}

function waterMap(dev,buffer,offset,refresh){
  const badge=document.createElement('a');
  badge.id='waterCredit';
  badge.href='./about.html#world-water';
  badge.target='_blank';
  badge.rel='noopener';
  badge.textContent='Water © OpenStreetMap · OpenMapTiles · OpenFreeMap';
  badge.hidden=true;
  document.getElementById('view').parentElement.append(badge);
  const wide=waterGrid(dev,buffer,offset,refresh,false);
  const close=waterGrid(dev,buffer,offset+nearOffset-waterOffset,refresh,true);
  return (pos,on,flight)=>{
    const farReady=wide(pos,on,flight);
    const nearReady=close(pos,on,flight);
    badge.hidden=!on || !(farReady || nearReady);
  };
}
// Refresh the small grid independently while flying.
function waterGrid(dev,buffer,offset,refresh,near){
  let center,worker,retry=0;
  return (pos,on,flight)=>{
    if(!on || worker || Math.abs(pos.lat)>84.5 || performance.now()<retry)return !!center;
    const [east,north]=flight;
    if(center && Math.max(Math.abs(center[0]-east),Math.abs(center[1]-north))<(near ? .55 : 8))return true;
    function fail(e){
      console.warn('Water mask unavailable',e);
      worker?.terminate();
      worker=null;
      retry=performance.now()+60000;
      if(!center){
        dev.queue.writeBuffer(buffer(),offset+8,new Float32Array([0]));
        refresh();
      }
    }
    try{
      // Avoid flashing synthetic lights across lakes on the first frame.
      if(!center && !retry)dev.queue.writeBuffer(buffer(),offset+8,new Float32Array([-1]));
      worker=new Worker('./water.mjs?v=1e3b83b6a825',{type:'module'});
      worker.onerror=e=>fail(e.message);
      worker.onmessage=({data})=>{
        if(!(data instanceof Uint32Array))return fail(data);
        worker.terminate();
        worker=null;
        center=[east,north];
        dev.queue.writeBuffer(buffer(),offset,new Float32Array([east,north,1,0]));
        dev.queue.writeBuffer(buffer(),offset+16,data);
        refresh();
      };
      worker.postMessage({lat:pos.lat,lon:pos.lon,near});
    }catch(e){fail(e);}
    return !!center;
  };
}
export function lights(dev,buffer,offset,refresh){
  const water=waterMap(dev,buffer,offset+waterOffset,refresh);
  const local=streets(dev,buffer,offset+streetOffset,refresh);
  const option=document.createElement('label');
  option.innerHTML='<input id="artificialLights" type="checkbox" checked> Artificial lighting';
  document.getElementById('landGroup').append(option);
  const toggle=option.firstElementChild;
  globalThis.viewerUI.rememberSetting('artificialLights',toggle);
  toggle.onchange=()=>refresh();
  globalThis.viewerUI.bindLayer("lightsSwitch",toggle);
  const cache=new Map();
  let active,loading,retry=0,enabled=false;
  async function read(i,j){
    if(j<0||j>=60)return null;
    const key=((i%120+120)%120)+'-'+j;
    if(!cache.has(key)){
      cache.set(key,(async()=>{
        const r=await fetch('./night2016/'+key+'.bin');
        if(!r.ok)throw Error('Night lights '+r.status);
        const bytes=new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        if(bytes.length!==tile*tile)throw Error('Incomplete night lights');
        return bytes;
      })().catch(e=>{cache.delete(key);throw e}));
      if(cache.size>12)cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }
  let density;
  async function fillStreets(field,left,top){
    if(left+N<352*240 || left>356*240 || top+N<126*240 || top>134*240)return;
    if(!density){
      const r=await fetch('./streets/density.bin');
      if(!r.ok)throw Error('Street density '+r.status);
      const bytes=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      density=new Uint16Array(bytes);
    }
    for(let i=0;i<density.length;i+=3){
      const x=180*240+density[i]-left,y=90*240+density[i+1]-top;
      if(x>=0 && x<N && y>=0 && y<N)field[y*N+x]=Math.max(field[y*N+x],density[i+2]);
    }
  }
  async function assemble(cx,cy){
    const left=Math.round(cx)-N/2,top=Math.round(cy)-N/2;
    const field=new Uint8Array(N*N),work=[];
    for(let j=Math.floor(top/tile);j*tile<top+N;j++)
      for(let i=Math.floor(left/tile);i*tile<left+N;i++){
        work.push(read(i,j).then(src=>{
          if(!src)return;
          const x=i*tile-left,y=j*tile-top;
          const lo=Math.max(-x,0),hi=Math.min(tile,N-x);
          for(let r=Math.max(0,-y);r<Math.min(tile,N-y);r++)
            field.set(src.subarray(r*tile+lo,r*tile+hi),(y+r)*N+x+lo);
        }));
      }
    await Promise.all(work);
    await fillStreets(field,left,top).catch(e=>console.warn(e));
    dev.queue.writeBuffer(buffer(),offset+4*header,field);
    dev.queue.writeBuffer(buffer(),offset+upwardOffset,upward(field));
    active={left,top,field};
  }
  function follow(pos,sun,flight){
    const x=(pos.lon+180)*240,y=(90-pos.lat)*240;
    const u=x-active?.left,v=y-active?.top;
    const dist=Math.max(Math.abs(u-N/2),Math.abs(v-N/2));
    const on=toggle.checked && sun<.04;
    water(pos,on,flight);
    local(pos,on);
    if(on && (!active||dist>120) && !loading && performance.now()>=retry){
      loading=assemble(x,y).catch(e=>{
        retry=performance.now()+30000;
        console.warn(e);
        globalThis.viewerUI.feedback('Night lighting unavailable');
      }).finally(()=>{loading=null;refresh()});
    }
    if(!on || !active || dist>=N/2){
      if(enabled)dev.queue.writeBuffer(buffer(),offset,new Float32Array(4));
      enabled=false;
      return;
    }
    // Stationary playback reuses the maps, azimuth bins and GPU offsets.
    if(enabled && active.u===u && active.v===v)return;
    active.u=u;active.v=v;
    const c=Math.cos(pos.lat*Math.PI/180);
    if(!active.sky || Math.hypot((u-active.x)*c,v-active.y)>1.5){
      Object.assign(active,skyBins(active.field,u,v,c),{x:u,y:v});
      dev.queue.writeBuffer(buffer(),offset+16,active.sky);
    }
    dev.queue.writeBuffer(buffer(),offset,new Float32Array([u,v,1/(km*c),active.ambient]));
    enabled=true;
  }
  return {follow,on:()=>enabled};
}
export function withLights(code,fast=true){
  return code.replaceAll('+starlight(d);','+starlight(d)+cityGlow(d);')
    .replaceAll('+moonlight(hit,n));',`+moonlight(hit,n));
      if(s.sun.z<.025 && lightData(2u)>0. && surface<1.){
        let wet=max(lake,mappedWater(hit.xy));
        if(wet<1.){
          bg+=nightGround(hit.xy,stop,false)*(1.-wet)*smoothstep(.87,.985,n.z)*(1.+cover*.65);
        }
        if(wet>0.){bg+=wet*nightWater(hit.xy,d,stop);}
      }`)
    .replaceAll('if(city.w<0. && s.geo.z>0.){','bg+=nightGround(eye.xy+d.xy*stop,stop,true);if(city.w<0. && s.geo.z>0.){')
    .replaceAll('let haze=sky(d,day,warm,true,.055,eye.z);','let haze=sky(d,day,warm,true,.055,eye.z)+cityGlow(d)*.6;')
    .replaceAll('let pos=eye.xy+d.xy*stop;', 'let pos=eye.xy+d.xy*stop;water+=nightWater(pos,d,stop);')
    .replaceAll('var dist=entry+.03;', `var dist=entry+.03;
 // The neighbourhood map has ~1.5 km pixels. Interpolate along the ray
 // instead of looking up four map samples at every 9–185 metre step.
 let lightStep=select(.38,${fast?"1.55":".82"},low);
 let litAir=s.sun.z<.025 && lightData(2u)>0.;
 var fluxStart=vec3f(0.);var fluxEnd=vec3f(0.);var nextLight=-1.;`)
    .replaceAll('col+=tr*op*(fog*haze+', `
  var bounce=vec3f(0.);
  if(litAir && p.z<eyeHeight+8. && ext+snowExt+rainExt+fog>.0001){
    if(dist>nextLight){
      let anchor=floor(dist/lightStep)*lightStep;
      fluxStart=fluxEnd;
      if(abs(anchor-nextLight)>.001){fluxStart=neighbourhoodLight(eye.xy+d.xy*anchor);}
      nextLight=anchor+lightStep;
      fluxEnd=neighbourhoodLight(eye.xy+d.xy*nextLight);
    }
    let localFlux=mix(fluxEnd,fluxStart,clamp((nextLight-dist)/lightStep,0.,1.));
    bounce=cloudBounce(p,cloudPath,localFlux)*(ext+snowExt*.92+rainExt*.45+fog*.31);
  }
  col+=tr*op*(bounce+fog*haze+`)
    .replace('let limit=6.4-', 'let pollution=cityPenalty(d);let limit=6.4-pollution-')
    .replace('let diffuseLimit=6.4-', 'let diffuseLimit=6.4-1.4*pollution-')+`
// Per fragment, in terrain coordinates. xy slope, z roughness, w unresolved slope.
// Negative z means no wind surface was sampled for this water pixel.
var<private> waveMirror:vec4f=vec4f(0.,0.,-1.,0.);
fn lightData(i:u32)->f32{return bitcast<f32>(lunarMap[${base}u+i]);}
fn darkness()->f32{return 1.-smoothstep(-.105,.025,s.sun.z);}
fn lightPixel(x:i32,y:i32)->f32{
 let i=u32(y*960+x);
 return f32((lunarMap[${base+header}u+(i>>2u)]>>((i&3u)*8u))&255u)/255.;
}
fn eastNorth(d:vec2f)->vec2f{
 return vec2f(d.x*s.geo.x-d.y*s.geo.y,d.x*s.geo.y+d.y*s.geo.x);
}
fn waterBit(i:u32)->f32{
 return f32((lunarMap[${base+waterOffset/4+4}u+(i>>5u)]>>(i&31u))&1u);
}
fn mappedWater(p:vec2f)->f32{
 let en=eastNorth(p);
 let local=${nearOffset/4}u;
 var weight=0.;
 var detail=0.;
 if(lightData(local+2u)>0.){
   let q=en-vec2f(lightData(local),lightData(local+1u));
   weight=1.-smoothstep(1.,1.24,max(abs(q.x),abs(q.y)));
   if(weight>0.){
     detail=litMap(${base+nearOffset/4+4}u,1024u,q*(1024./2.5)+vec2f(511.5));
     if(weight>=1.){return detail;}
   }
 }
 let start=${waterOffset/4}u;
 if(lightData(start+2u)<=0.){return detail;}
 let rel=en-vec2f(lightData(start),lightData(start+1u));
 let uv=rel*(2048./40.)+vec2f(1023.5);
 if(any(uv<vec2f(0.)) || any(uv>=vec2f(2047.))){return detail;}
 let i=u32(uv.y)*2048u+u32(uv.x);
 let f=fract(uv);
 let wide=mix(mix(waterBit(i),waterBit(i+1u),f.x),
              mix(waterBit(i+2048u),waterBit(i+2049u),f.x),f.y);
 return mix(wide,detail,weight);
}
// Bilinear reconstruction of packed 8 bit street and neighbourhood maps.
fn emitted(start:u32,idx:u32)->f32{
 return f32((lunarMap[start+(idx>>2u)]>>((idx&3u)*8u))&255u)/255.;
}
fn litMap(start:u32,side:u32,uv:vec2f)->f32{
 if(any(uv<vec2f(0.))||any(uv>=vec2f(f32(side-1u)))){return 0.;}
 let i=u32(uv.y)*side+u32(uv.x);
 let f=fract(uv);
 return mix(mix(emitted(start,i),emitted(start,i+1u),f.x),
            mix(emitted(start,i+side),emitted(start,i+side+1u),f.x),f.y);
}
fn streetUV(en:vec2f)->vec2f{
 let o=${streetOffset/4}u;
 return vec2f(lightData(o),lightData(o+1u))+en*vec2f(lightData(o+2u),lightData(o+3u))-.5;
}
fn upFlux(p:vec2f)->f32{
 let en=eastNorth(p-s.flight.xy);
 let xy=vec2f(lightData(0u),lightData(1u))+en*vec2f(lightData(2u),-${1/km});
 return litMap(${base+upwardOffset/4}u,240u,xy*.25-.5);
}
// Blend local and neighbourhood radiance at march anchors only.
// VIIRS is greyscale. Lamp colours are illustrative and fixed in map space.
fn neighbourhoodLight(p:vec2f)->vec3f{
 let en=eastNorth(p-s.flight.xy);
 let xy=vec2f(lightData(0u),lightData(1u))+en*vec2f(lightData(2u),-${1/km});
 let local=litMap(${base+header}u,960u,xy-.5);
 let broad=litMap(${base+upwardOffset/4}u,240u,xy*.25-.5);
 let strength=mix(broad,local,.46);
 let white=clamp(.16+.20*local+.54*noise(vec3f(eastNorth(p)*1.45,1.27)),0.,1.);
 let tint=mix(vec3f(1.08,.54,.20),vec3f(.91,.88,.81),white);
 return tint*strength*strength;
}
fn cloudBounce(p:vec3f,path:f32,flux:vec3f)->vec3f{
 // Treat each neighbourhood as a broad emitter. Suppress the far side
 // of an opaque cloud and let high, thin clouds remain dark.
 let h=max(0.,p.z-eyeHeight);
 return flux*darkness()*(.29/(1.+.48*h*h))/(1.+.65*path);
}
// Project a reflected sightline back into the existing city colour/depth
// texture. The observer sits above the water so flipping screen Y alone
// would put the foot of every building at the distant horizon.
fn wallAt(dir:vec2f,slope:f32)->vec4f{
 let axis=vec2f(cos(s.cam.x),sin(s.cam.x));
 let along=dot(dir,axis);
 let z=along*cos(s.cam.y)+slope*sin(s.cam.y);
 if(z<=0.){return vec4f(0.);}
 let xy=vec2f(dot(dir,vec2f(axis.y,-axis.x)),along*sin(s.cam.y)-slope*cos(s.cam.y));
 let uv=.5*s.screen.xy+xy*(s.screen.x/(z*s.cam.z));
 if(any(uv<vec2f(0.)) || any(uv>=s.screen.xy)){return vec4f(0.);}
 let wall=textureLoad(buildings,vec2i(uv),0);
 if(wall.r<0. || wall.w<=0.){return vec4f(0.);}
 return vec4f(wall.rgb,wall.w*inverseSqrt(1.+slope*slope));
}
fn reflectedCity(dir:vec2f,d:vec3f,t:f32,chop:f32,wave:f32,fine:f32)->vec3f{
 let horizontal=max(.001,length(d.xy));
 let range=t*horizontal;
 let down=-d.z/horizontal;
 let spread=.0008+chop*.064;
 let sharedSea=waveMirror.z>=0.;
 let bend=select((wave+fine*.7)*spread,clamp(wave*(.18+.6*abs(d.z)),-.09,.09),sharedSea);
 let sight=normalize(dir+vec2f(-dir.y,dir.x)*bend);
 // Estimate facade range at the waterline, then intersect its mirrored
 // elevation. Keep the tilt in world angles, independent of zoom.
 var wall=wallAt(sight,0.);
 if(wall.w<=range){wall=wallAt(sight,-down*.61);}
 if(wall.w<=range){wall=wallAt(sight,down*.45);}
 if(wall.w<=range){return vec3f(0.);}
 let src=down*(1.-2.*range/wall.w)+select((wave*.6+fine)*spread*2.6,clamp(fine*.72,-.08,.08)*max(0.,1.-range/wall.w),sharedSea);
 let dy=max(s.cam.z/s.screen.x,.0006)+select(.014*chop,min(.024,.24*waveMirror.w),sharedSea);
 var colour=vec3f(0.);
 // A single projected sample during motion. Retain wind displacement.
 let radius=select(1,0,${fast} && s.cam.w>0.);
 for(var i=-radius;i<=radius;i++){
   let v=wallAt(sight,src+f32(i)*dy);
   if(v.w>range && abs(v.w-wall.w)<.24*wall.w+.04){
     colour+=max(vec3f(0.),v.rgb-.004)*select(select(.25,.50,i==0),1.,radius==0);
   }
 }
 // Wind scatters bright windows into short patches across the water.
 let scatter=chop*max(vec3f(0.),wall.rgb-.004)*.24*smoothstep(.04,.41,select(wave+fine,abs(fine)*2.2+waveMirror.w,sharedSea));
 return (colour*(.89-.16*chop)+scatter)*exp(-wall.w*.16);
}
fn nightWater(p:vec2f,d:vec3f,t:f32)->vec3f{
 if(s.sun.z>=.025 || lightData(2u)==0.){return vec3f(0.);}
 let dir=d.xy/max(length(d.xy),.001);
 // Approximate reflections of bright shorelines along the sightline.
 let flux=max(upFlux(p+.55*dir),.78*upFlux(p+1.65*dir));
 let angle=eastNorth(dir);
 // Fixed angular frequencies keep wavelets coherent while scrubbing.
 // Broaden highlights and break long streaks into shorter, dimmer runs.
 if(waveMirror.z>=0.){
   let side=vec2f(-dir.y,dir.x);
   let chop=waveMirror.z;
   let along=dot(dir,waveMirror.xy);
   let across=dot(side,waveMirror.xy);
   let rough=clamp(waveMirror.w*6.,0.,1.);
   let bend=clamp(across*(.18+.6*abs(d.z)),-.09,.09);
   let displaced=angle+vec2f(angle.y,-angle.x)*bend;
   let column=noise(vec3f(displaced*2.35,.72))+.38*noise(vec3f(displaced*.44,.19));
   let glint=smoothstep(.12,.44,column+clamp(along*4.,-.45,.45));
   let highlight=mix(glint,.16,max(smoothstep(3.,12.,t),rough*.55));
   var light=vec3f(1.,.62,.34)*flux*flux*(.008+.007*chop+mix(.32,.105,chop)*highlight);
   if(textureDimensions(buildings).x>1u && d.z<0. && t<8.){
     light=reflectedCity(dir,d,t,chop,across,along)+vec3f(1.,.62,.34)*flux*flux*(.003+.018*highlight);
   }
   return light*darkness()*(1.-smoothstep(.18,.84,abs(d.z)));
 }
 let chop=smoothstep(.35,10.,s.region.w);
 let chopFine=smoothstep(3.,15.,s.region.w);
 let elevation=abs(d.z);
 let wave=noise(vec3f(angle*1.6,elevation*14.));
 let fine=noise(vec3f(angle*3.2,elevation*49.));
 let bend=(.002+.067*chop)*wave+.034*chopFine*fine;
 let warped=angle+vec2f(angle.y,-angle.x)*bend;
 let column=noise(vec3f(warped*2.35,.72))+.38*noise(vec3f(warped*.44,.19));
 let smoothWater=smoothstep(.12,.44,column+.22*wave);
 let roughWater=smoothstep(.05,.64,column*.55+wave*.8+fine*1.16);
 let mask=mix(smoothWater,roughWater,chop);
 let glint=mix(mask,.10,smoothstep(3.,12.,t));
 let energy=.008+.007*chop+mix(.32,.105,chop)*glint;
 var diffuse=vec3f(1.,.62,.34)*flux*flux*energy;
 var mirror=vec3f(0.);
 if(textureDimensions(buildings).x>1u && d.z<0. && t<8.){
   mirror=reflectedCity(dir,d,t,chop,wave,fine);
   diffuse=vec3f(1.,.62,.34)*flux*flux*(.003+.018*roughWater);
 }
 return (mirror+diffuse)*darkness()*(1.-smoothstep(.18,.84,elevation));
}
// Stable, irregular emission inside a satellite pixel. Fade unresolved
// highlights into their area average to avoid flicker in flight.
fn townDetail(q:vec2f,footprint:f32,lum:f32)->f32{
 let cell=floor(q);
 var seed=fract(vec3f(cell.xyx)*vec3f(.1031,.103,.0973));
 seed+=dot(seed,seed.yzx+33.33);
 let rnd=fract((seed.xxy+seed.yzz)*seed.zyx);
 let off=fract(q)-(.17+.66*rnd.xy);
 let r2=dot(off,off);
 let variance=.002+footprint*footprint*.33;
 let peak=exp(-r2/variance)*(.002/variance);
 let halo=exp(-r2/.033);
 let light=(.24*halo+5.7*peak)*smoothstep(.8-.52*lum,1.-.23*lum,rnd.z);
 return mix(light,.012+.018*lum,smoothstep(.24,.69,footprint));
}
fn nightGround(p:vec2f,t:f32,object:bool)->vec3f{
 if(s.sun.z>=.025 || lightData(2u)==0.){return vec3f(0.);}
 if(!object && lightData(${waterOffset/4+2}u)<0.){return vec3f(0.);}
 let en=eastNorth(p-s.flight.xy);
 let xy=vec2f(lightData(0u),lightData(1u))+en*vec2f(lightData(2u),-${1/km})-.5;
 if(any(xy<vec2f(0.))||any(xy>=vec2f(959.))){return vec3f(0.);}
 let ij=vec2i(xy);let x=ij.x;let y=ij.y;let f=fract(xy);
 let lum=mix(mix(lightPixel(x,y),lightPixel(x+1,y),f.x),mix(lightPixel(x,y+1),lightPixel(x+1,y+1),f.x),f.y);
 let uv=streetUV(en);
 var road=0.;
 if(!object && lightData(${streetOffset/4+2}u)>0.){road=litMap(${base+streetOffset/4+4}u,2048u,uv);}
 if(lum<.02 && road==0.){return vec3f(0.);}
 let enLocal=eastNorth(p);
 let footprint=t*s.cam.z/s.screen.x;
 let warm=vec3f(1.,.56,.24);
 let cool=vec3f(.92,.88,.73);
 let tint=mix(warm,cool,smoothstep(-.28,.48,noise(vec3f(p*1.71,.37))));
 if(object){return tint*.012*lum*darkness();}
 let grain=noise(vec3f(p*2.34,.42))+.55*noise(vec3f(p*.97,.73));
 let first=townDetail(enLocal*23.,footprint*23.,lum);
 let second=townDetail(vec2f(enLocal.x*.8+enLocal.y*.6,enLocal.y*.8-enLocal.x*.6)*12.,footprint*12.,lum);
 let intensity=(.018+.98*first+.55*second)*(.34+1.02*smoothstep(-.27,.26,grain));
 let edge=1.-smoothstep(410.,479.,max(abs(xy.x-480.),abs(xy.y-480.)));
 let blend=(1.-smoothstep(810.,1020.,max(abs(uv.x-1024.),abs(uv.y-1024.))))*(1.-smoothstep(.003,.009,footprint));
 let mapped=road*(.29+.38*road)*blend;
 let coarse=pow(lum,1.38)*smoothstep(.055,.28,lum)*intensity*(1.-.78*blend);
 return tint*(coarse+mapped)*darkness()*edge;
}
fn cityScatter(d:vec3f)->f32{
 if(s.sun.z>=.025 || lightData(2u)==0.){return 0.;}
 let en=eastNorth(d.xy);
 let az=atan2(en.x,en.y)*11.4591559+72.;
 let i=u32(floor(az));
 let sector=mix(lightData(4u+i%72u),lightData(4u+(i+1u)%72u),fract(az));
 let distant=mix(lightData(76u+i%72u),lightData(76u+(i+1u)%72u),fract(az));
 let up=max(0.,d.z);
 let above=exp(-max(0.,s.screen.w)*.32);
 return darkness()*above*(12.*distant*exp(-up*9.)+lightData(3u)*(.28+.72*exp(-up*3.))+sector*(.04+1.9*exp(-up*5.)));
}
fn cityPenalty(d:vec3f)->f32{return 1.6*log(1.+3.*cityScatter(d));}
fn cityGlow(d:vec3f)->vec3f{
 let power=cityScatter(d);
 return vec3f(1.,.74,.53)*.058*power/(1.+.5*power);
}`;
}

// Stable room and floor decisions in facade coordinates, shared by both city passes.
export const windowShader=`
fn rooms(grid:vec2f,seed:f32,glass:bool,range:f32)->vec3f{
 if(s.forecast.z==0. || s.sun.z>=.025){return vec3f(0.);}
 let cell=floor(grid);
 var h=fract(vec3f(cell,seed)*vec3f(.1031,.11369,.13787));
 h+=dot(h,h.yzx+19.19);
 let r=fract((h.xxy+h.yzz)*h.zyx);
 let occupancy=s.forecast.w*(.17+.5*fract(seed*.739+cell.y*.382));
 let warm=mix(vec3f(1.,.48,.18),vec3f(.84,.87,1.),r.y*r.y);
 let win=abs(fract(grid)-.5);
 let halfWidth=select(vec2f(.19,.26),vec2f(.38,.37),glass);
 let mask=1.-smoothstep(-.055,.055,max(win.x-halfWidth.x,win.y-halfWidth.y));
 let lit=select(0.,.17+.67*r.z,r.x<occupancy);
 let average=4.*halfWidth.x*halfWidth.y*occupancy*.5;
 let blur=smoothstep(.28,1.,range*s.cam.z*320./s.screen.x);
 return (1.-smoothstep(-.10,.025,s.sun.z))*mix(lit*mask*warm,average*vec3f(.95,.63,.45),blur);
}
fn landmarkLight(k:f32,pos:vec3f,n:vec3f,color:vec3f,range:f32)->vec3f{
 if(s.forecast.z==0. || s.sun.z>=.025){return vec3f(0.);}
 let night=1.-smoothstep(-.10,.025,s.sun.z);
 if(k==73.){return night*vec3f(.82,.73,.56);}
 if(k==72. || k==42.){
   if(abs(n.z)>.68){return vec3f(0.);}
   let xy=pos.xy+vec2f(dot(s.options.zw,s.geo.xy),dot(s.options.zw,vec2f(-s.geo.y,s.geo.x)));
   let along=dot(normalize(vec2f(n.y,-n.x)),xy);
   // Each explicit Pyramid ribbon carries one row of offices.
   let band=k==72.;
   let floorY=select(pos.z*275.,floor(pos.z/.0043+.5)+.5,band);
   return rooms(vec2f(along*330.,floorY),select(37.,19.,band),true,range)*select(.78,1.25,band)
     +night*vec3f(.012,.010,.008);
 }
 return color*vec3f(.085,.066,.045)*night;
}`;

// One retained colour/depth surface per renderer. Streaming can replace
// a tile without changing the count, so compare actual buffers in draw order.
export function nightSurfaceCache(){
  let key=null, previous=[];
  return (next,tiles)=>{
    if(next==null){key=null;previous=[];return false}
    let same=next===key, i=0;
    for(const {buffer,count,ranges} of tiles.values()){
      if(previous[i]!==buffer || previous[i+1]!==count || previous[i+2]!==ranges)same=false;
      previous[i++]=buffer;previous[i++]=count;previous[i++]=ranges;
    }
    if(i!==previous.length)same=false;
    previous.length=i;
    key=next;
    return same;
  };
}

// Check both the full and motion passes. A shader edit that silently loses
// a single occurrence would otherwise change the sky while the camera moves.
export function composeSky(source, withStars) {
  function expect(text, marker, count) {
    if (text.split(marker).length !== count + 1)
      throw Error("Unexpected sky shader section " + marker + ". Reload to refresh the viewer.");
  }
  expect(source, "+moonDisc(d);", 2);
  const stars = withStars(source);
  expect(stars, "+starlight(d);", 2);
  const lit = withLights(stars);
  for (const [marker, count] of [
    ["+starlight(d)+cityGlow(d);", 2], ["bg+=nightGround(hit.xy", 2],
    ["bg+=nightGround(eye.xy", 2], ["cityGlow(d)*.6", 3],
    ["water+=nightWater", 2], ["let lightStep=", 2],
    ["col+=tr*op*(bounce", 2], ["let pollution=cityPenalty(d)", 1],
    ["let diffuseLimit=6.4-1.4*pollution", 1],
  ]) expect(lit, marker, count);
  return lit;
}
