// Local wind sea. All distances on the CPU are metres, all winds m/s.
// Evaluate recent winds from the timeline, never from time spent viewing.
const tau=2*Math.PI, side=32, dx=500;
export const vectors=3+30+side*side/4+162;
const limit=(a,l,h)=>Math.max(l,Math.min(h,a));
function at(rows,x){
 const a=rows[Math.floor(x)],b=rows[Math.ceil(x)]||a;
 if(!a||![a[1],a[2],b[1],b[2]].every(Number.isFinite))return null;
 return [1,2].map(i=>a[i]+(b[i]-a[i])*(x%1));
}
export function history(rows,x,minutes,home){
 const w=at(rows,x);
 if(!w)return null;
 let [u,v]=w;
 const speed=Math.hypot(u,v);
 // About 45 minutes of directional memory, sampled every 10 minutes.
 // Stop at missing data. Counter-winds cancel and shorten the growth window.
 let a=0,b=0,sum=0,age=0,valid=0;
 for(let t=0;t<=240;t+=10){
   const i=x-t/minutes;
   if(i<0)break;
   const prev=at(rows,i);
   if(!prev)break;
   const [east,north]=prev,weight=Math.exp(-t/45);
   a+=weight*east;b+=weight*north;sum+=weight;
   const along=(east*u+north*v)/Math.max(1,speed*speed);
   age+=limit((along-.2)/.7,0,1)*10*Math.exp(-t/220);
   valid+=10;
 }
 // Use a modest prior when the run starts with no wind history.
 age+=Math.max(0,35-valid)*.6;
 a=.55*u+.45*a/sum;b=.55*v+.45*b/sum;
 const developed=Math.hypot(a,b);
 const angle=home*tau/360, sn=Math.sin(angle),cs=Math.cos(angle);
 const dir=Math.atan2(-a*cs+b*sn,a*sn+b*cs);
 // Approximate group velocity bounds how much upwind water can matter.
 return {dir,speed,currentX:u*sn+v*cs,currentY:-u*cs+v*sn,developed,reach:Math.max(50,age*60*.31*developed)};
}
// Deterministic, fixed world directions. Wind changes adjust energy rather
// than rotating every crest about the camera. omega^2 = g k, deep water.
const components=Array.from({length:30},(_,i)=>{
 const band=Math.floor(i/6);
 const angle=(i%6+band*.431+.17*Math.sin(i*8.549))*Math.PI/6;
 const length=[24,10,4.5,1.9,.73][band]*(.81+.38*((i*.618+.38)%1));
 const k=tau/length;
 return {x:Math.cos(angle),y:Math.sin(angle),k,length,omega:Math.sqrt(9.81*k),offset:tau*((i*.382049+i*i*.0362)%1)};
});
export function trace(wet,x,y,angle){
 const u=-Math.cos(angle),v=-Math.sin(angle);
 let last=0;
 for(let r=30;r<=30000;r+=Math.min(260,30+r*.095)){
   const valid=wet(x+u*r,y+v*r);
   if(valid===false)return (last+r)*.5;
   if(valid==null)return last||1200;
   last=r;
 }
 return last;
}
// If the top corners intersect sea level inside the surveyed dry area,
// a distant lake cannot be visible. Use the diagonal and allow for flight
// between grid updates (8 km half extent, at most 1 km offset per axis).
export function groundOnly(msl,pitch,fov,aspect){
 const half=Math.atan(Math.tan(fov*Math.PI/360)*Math.hypot(1,aspect));
 const depression=-pitch*Math.PI/180-half;
 return depression>0 && Math.max(0,msl)+100 < 6500*Math.tan(depression);
}
export function windSea(scene={},refresh=()=>{},slots=vectors){
 let lastClock=0,driftX=0,driftY=0;
 let nearby=false,mask=null,priorDEM,originX,originY,rev;
 const out=new Float32Array(4*slots);
 function lakes(mask4,n){
   // One bit for each lake sample in each of the two wider rings.
   mask={n,bits:new Uint8Array(n*n/4)};
   for(let i=0;i<n*n;i++){
     const pair=+(mask4[4*i+1]>127)+2*(mask4[4*i+2]>127);
     mask.bits[i>>2]|=pair<<((i&3)*2);
   }
   priorDEM=null;
 }
 function wetAt(bits,cx,cy,x,y,ocean=false){
   if(!ocean&&mask){
     const {bits:water,n}=mask;
     const inner=Math.max(Math.abs(x),Math.abs(y))<20000;
     const span=inner?40000:160000;
     const i=Math.floor(n*(.5+x/span))+n*Math.floor(n*(.5+y/span));
     if((water[i>>2]>>((i&3)*2))&(inner?1:2))return true;
   }
   const ix=1024+Math.round((x-cx)/18),iy=1024+Math.round((y-cy)/18);
   if(ix<0||iy<0||ix>=2048||iy>=2048||!bits)return null;
   // Regional half-float heights in km, 0.65 m sea-level tolerance.
   return (bits[iy*2048+ix]&32767)<4436;
 }
 // An 8 km radius of surface samples. Keep the lattice fixed while flying.
 let samples=new Map(),batch,sequence=0,locations,ready=[],lastIndex,peak=0,loaded=0;
 const rays=new Float32Array(1024*36);
 const water=(x,y)=>wetAt(priorDEM,rx,ry,x,y);
 let rx,ry;
 function request(x0,y0){
   const seq=++sequence;
   if(locations!==scene.locations)samples=new Map();
   locations=scene.locations;
   ready=[];loaded=0;lastIndex=null;
   if(!nearby||!locations?.length){batch=null;return}
   const spacing=scene.km||scene.spacingKm||1, cells=new Map(), links=[];
   const available=locations.filter(c=>Math.abs(c.x-x0/1000-8)<9+spacing*1.5&&Math.abs(c.y-y0/1000-8)<9+spacing*1.5);
   const marine=available.filter(c=>water(c.x*1000,c.y*1000));
   for(let i=0;i<81;i++){
     const x=x0/1000+i%9*2,y=y0/1000+Math.floor(i/9)*2;
     let best,dist=(spacing*1.45)**2;
     for(const list of [marine,available]){
       for(const c of list){
         const d=(x-c.x)**2+(y-c.y)**2;
         if(d<dist){best=c;dist=d}
       }
       if(best)break;
     }
     links.push(best);
     if(best)cells.set(best,null);
   }
   // Reuse overlap on 2 km recentres. Bound retained rows to two footprints.
   const next=new Map();
   for(const c of cells.keys())if(samples.has(c))next.set(c,samples.get(c));
   samples=next;
   ready=links.map(c=>next.get(c));
   const queue=[...cells.keys()].filter(c=>!next.has(c));
   async function load(){
     while(queue.length&&seq===sequence){
       const c=queue.pop();
       try{next.set(c,await scene.seaRows(c,scene.model))}catch{}
     }
   }
   batch=Promise.all(Array.from({length:4},load)).then(()=>{
     if(seq!==sequence)return;
     ready=links.map(c=>next.get(c));loaded=ready.filter(Boolean).length;
     lastIndex=null;refresh();
   });
 }
 function sampleField(index,minutes,home,fallback,rowsRef,dt){
   const used=new Map();
   const changed=lastIndex!==index||rowsRef!==previous;
   if(changed){
     previous=rowsRef;lastIndex=index;peak=0;
     for(let i=0;i<81;i++){
       const rows=ready[i];
       if(rows&&!used.has(rows))used.set(rows,history(rows,index,minutes,home));
       const v=used.get(rows)||fallback;
       peak=Math.max(peak,v.speed);
       const j=1156+i*4;
       out[j]=v.currentX;out[j+1]=v.currentY;
       out[j+2]=Math.cos(v.dir)*v.developed;out[j+3]=Math.sin(v.dir)*v.developed;
       out[1480+i*4]=v.reach;
     }
     const ray=(k,a)=>{
       const bin=(a+36)%36,id=k*36+bin;
       if(rays[id])return rays[id];
       const x=originX+k%32*dx,y=originY+(k>>5)*dx,r=bin*tau/36;
       return rays[id]=.5*trace(water,x,y,r)+.25*trace(water,x,y,r-.22)+.25*trace(water,x,y,r+.22);
     };
     for(let k=0;k<1024;k++){
       const x=(k%32)/4,y=(k>>5)/4,j=Math.floor(x)+Math.floor(y)*9;
       const u=x%1,v=y%1;
       const mix=n=>{const b=1156+j*4+n;return (out[b]*(1-u)+out[b+4]*u)*(1-v)+(out[b+36]*(1-u)+out[b+40]*u)*v};
       const z=Math.atan2(mix(3),mix(2))*36/tau,a=Math.floor(z);
       out[128+k]=ray(k,a)*(1-z+a)+ray(k,a+1)*(z-a);
     }
   }
   // One common displacement avoids stretching noise across wind gradients.
   // Average over wet nodes instead of taking the wind at the inland camera.
   let sx=0,sy=0,n=0;
   for(let i=0;i<81;i++)if(wetNodes[i]){
     sx+=out[1156+4*i];sy+=out[1157+4*i];n++;
   }
   driftX+=dt*(n?sx/n:fallback.currentX);
   driftY+=dt*(n?sy/n:fallback.currentY);
   out.set([driftX,driftY,0,0],1152);
 }
 // Keep the old near-water animation guard. Beyond that, only tick
 // when water is in the forward sector, with margin for the coarse grid.
 let surfaceRevision;
 let previous,wetNodes=[],close=false,distant=false;
 function visible(flight,heading,fov){
   if(!nearby||close)return nearby;
   const u=Math.cos(heading),v=Math.sin(heading);
   const edge=Math.cos(Math.min(110,fov*.5+20)*Math.PI/180);
   return wetNodes.some((wet,i)=>{
     if(!wet)return false;
     const x=originX+(i%9)*2000-flight.x,y=originY+Math.floor(i/9)*2000-flight.y;
     return u*x+v*y>edge*Math.hypot(x,y);
   });
 }
 function frame(rows,index,minutes,home,flight,region,bits,revision,clock){
   const cx=Math.round(flight.x/2000)*2000-8000,cy=Math.round(flight.y/2000)*2000-8000;
   if(priorDEM!==bits||originX!==cx||originY!==cy||rev!==revision||locations!==scene.locations||rx!==region.x||ry!==region.y){
     priorDEM=bits;originX=cx;originY=cy;rev=revision;rx=region.x;ry=region.y;
     rays.fill(0);nearby=false;
     wetNodes=Array.from({length:81},(_,i)=>water(cx+i%9*2000,cy+Math.floor(i/9)*2000));
     close=false;
     for(let y=5000;y<=11000&&!close;y+=100)
       for(let x=5000;x<=11000;x+=100)if(water(cx+x,cy+y)){close=true;break}
     nearby=close||wetNodes.some(Boolean);
     for(let y=0;y<=16000&&!nearby;y+=200)
       for(let x=0;x<=16000;x+=200)if(water(cx+x,cy+y)){nearby=true;break}
     if(nearby&&!wetNodes.some(Boolean))close=true;
     // Preserve distant coasts outside the wind grid. Scan only when the
     // DEM, lake mask or grid centre changes, never on a camera rotation.
     distant=false;
     if(!nearby){
       for(let y=-18000;y<=18000&&!distant;y+=360)
         for(let x=-18000;x<=18000;x+=360)
           if(water(region.x+x,region.y+y)){distant=true;break}
     }
     request(cx,cy);
   }
   const dt=Math.max(0,clock-lastClock);
   if(clock<lastClock)driftX=driftY=0;
   lastClock=clock;
   // ERA5 updates the camera readings in place, even when the timeline is paused.
   if(surfaceRevision!==scene.era?.surfaceRevision){surfaceRevision=scene.era?.surfaceRevision;lastIndex=null}
   const wind=history(rows,index,minutes,home)||history(ready.find(Boolean)||[],index,minutes,home);
   out[0]=0;
   if(!wind)return out;
   if(nearby)sampleField(index,minutes,home,wind,rows,dt);
   else if(lastIndex!==index||previous!==rows){
     // Distant views inland require no ray grid or extra model reads.
     lastIndex=index;previous=rows;peak=wind.speed;
     out.fill(1200,128,1152);
     for(let k=0;k<81;k++){
       out.set([wind.currentX,wind.currentY,Math.cos(wind.dir)*wind.developed,Math.sin(wind.dir)*wind.developed],1156+4*k);
       out[1480+k*4]=wind.reach;
     }
   }
   out.set([1+clock,peak,wind.developed,wind.reach,cx/1000,cy/1000,0,0]);
   // Fixed compass directions expressed in the terrain coordinate basis.
   // The view matrix supplies current camera bearing and position exactly once.
   const angle=home*tau/360,sn=Math.sin(angle),cs=Math.cos(angle);
   let j=8;
   for(const c of components){
     const x=c.x*sn+c.y*cs,y=-c.x*cs+c.y*sn;

     out[j++]=c.k*x;
     out[j++]=c.k*y;
     out[j++]=c.offset-(clock*c.omega)%tau;
     out[j++]=1/c.k;
   }
   return out;
 }
 let oceanKey,hasOcean=false;
 function ocean(flight){
   const x=Math.round(flight.x/500)*500,y=Math.round(flight.y/500)*500;
   if(!priorDEM)return false;
   if(oceanKey&&oceanKey.x===x&&oceanKey.y===y&&oceanKey.rev===rev&&oceanKey.bits===priorDEM)return hasOcean;
   oceanKey={x,y,rev,bits:priorDEM};hasOcean=false;
   if(!nearby&&!distant)return false;
   let n=0;
   for(let j=-4500;j<=4500;j+=300)for(let i=-4500;i<=4500;i+=300){
     if(wetAt(priorDEM,rx,ry,x+i,y+j,true)&&++n>=6)return hasOcean=true;
   }
   return false;
 }
 // Only used before a marine request. Allow a margin around the visible
 // sector. A sea-level height sample cannot account for every occluding ridge.
 function oceanAhead(flight,heading,pitch,fov,msl){
   if(!ocean(flight)||pitch>fov*.65+8)return false;
   for(let j=-5;j<=5;j++){
     const th=heading+j*(fov*.55+6)*Math.PI/900;
     for(let r=35;r<=5800;r*=1.32){
       if(Math.abs(pitch+Math.atan2(msl,r)*180/Math.PI)>fov*.65+8)continue;
       if(wetAt(priorDEM,rx,ry,flight.x+r*Math.cos(th),flight.y+r*Math.sin(th),true))return true;
     }
   }
   return false;
 }
 return {ocean,oceanAhead,wet:water,frame,lakes,visible,distantWater:()=>distant,wait:()=>batch,loaded:()=>loaded,nearby:()=>nearby};
}
// Reflection and slope shading at the actual terrain intersection. No
// displacement of shorelines, depth buffers, sea ice or silhouettes.
const source=`


fn upwindMetres(ij:vec2u)->f32 {
 let j=ij.y*32u+ij.x;
 return s.upwind[j>>2u][j&3u];
}
// At low viewing angles even a nearby pixel spans several crests.
// Keep their average light and foam, and resolve larger groups only.
fn waveShape(p:vec2f)->vec4f {
 let wide=vec2f(noise(vec3f(p*2.41,.33)),noise(vec3f(p*2.41,.74)));
 let fine=vec2f(noise(vec3f(p*9.2,.04)),noise(vec3f(p*9.2,.53)));
 return vec4f(wide,fine);
}
fn waveTrain(i:u32,dir:vec2f)->vec4f {
 let v=s.trains[i];
 let alignment=dot(v.xy,dir)*v.w;
 let a=abs(alignment);
 return vec4f(v.xy*select(-1.,1.,alignment>=0.),v.z,a*a*sqrt(a)*select(1.,a,i<18u));
}
fn distantSea(dir:vec2f,wind:f32,reach:f32,shape:vec4f,base:vec3f,p:vec2f,d:vec3f,t:f32,day:f32,beam:f32,lakeWater:bool,area:f32)->vec3f {

 let time=s.windSea.x-1.;
 let q=p-.00021*s.transport.xy;
 let groups=noise(vec3f(q*vec2f(.21,.29),.006*time))*(1.-smoothstep(90.,380.,area));
 let foamGroup=noise(vec3f(q*1.07,.03*time+.54))*(1.-smoothstep(22.,95.,area));
 let bands=noise(vec3f(q*1.85,.038*time));
 let visibility=inverseSqrt(1.+area*.018)*(1.-smoothstep(110.,480.,area));
 // Foam persists in narrow clusters. The radial footprint grows much
 // faster than the transverse one, so attenuate the two axes separately.
 let pixel=t*1000.*s.cam.z/s.screen.x;
 let fleckVisibility=(1.-smoothstep(4.,16.,pixel))*inverseSqrt(1.+area*.046);
 let eddies=noise(vec3f(q*5.7,.073*time+.37));
 let ripple=noise(vec3f(q*7.5,.14*time));
 let mottling=eddies+.62*ripple;
 let chop=smoothstep(.4,8.,wind);
 let whitecaps=smoothstep(3.8,12.,wind)*(.12+.88*sqrt(reach/(reach+2500.)));
 let illum=clamp(beam/max(.035,s.sun.z),0.,1.);
 let white=day*vec3f(.715,.782,.82)*(.52+.48*illum);
 let grazing=pow(1.-clamp(abs(d.z),0.,1.),5.);
 let sky=mix(vec3f(.205,.245,.295),vec3f(.31,.45,.57),illum)*day*(.63+.37*illum);
 let sea=mix(base,sky,(.025+.33*grazing)*(.7+.3*chop));
 // Carry the same six longest waves through the resolution transition.
 // Filter along each wave vector, retaining side-on crests for longer.
 var carrier=0.;
 var power=.0001;
 if(area<160. && t<5. && wind>1.){
   let warped=p*1000.+shape.xy*15.+shape.zw*3.2+smoothstep(5.,32.,area)*vec2f(groups,foamGroup)*18.;
   for(var i=0u;i<6u;i++){
     let c=waveTrain(i,dir);
     let span=length(vec2f(area*dot(c.xy,d.xy),pixel*dot(c.xy,vec2f(-d.y,d.x))))+pixel*length(c.xy)*abs(d.z);
     let w=c.w*(1.-smoothstep(.8,3.4,span));
     carrier+=w*sin(dot(warped,c.xy)+c.z);
     power+=c.w*c.w;
   }
 }
 let resolved=(1.-smoothstep(45.,160.,area))*(1.-smoothstep(2.,5.,t));
 let ridge=carrier*inverseSqrt(power)*resolved;
 if(s.sun.z<.025){
   let amount=chop*(.46+.54*sqrt(reach/(reach+2500.)));
   let crossSea=vec2f(-dir.y,dir.x);
   let slope=dir*(.025*ridge+.024*bands*visibility)+crossSea*.026*fleckVisibility*mottling;
   waveMirror=vec4f(amount*slope,amount,.038*amount);
 }
 let rough=sea*(1.+chop*(.23*groups+.29*foamGroup+.39*visibility*bands+.43*fleckVisibility*mottling+.085*ridge));
 // Thresholding the six crossing carriers creates regular dots. Keep
 // their slopes for light, but let irregular groups decide where foam breaks.
 let flecks=smoothstep(.19,.57,1.03*mottling+.36*bands+.32*foamGroup+.17*groups)*fleckVisibility+
            .29*smoothstep(.17,.42,bands+.51*foamGroup+.31*groups)*visibility;
 let foam=whitecaps*(.015+.062*smoothstep(11.,25.,wind)+.06*groups+.09*foamGroup+.69*flecks);
 // Integrate unresolved slopes around the mirror direction. At low
 // sun angles the reflected path is narrower across than along the view.
 var glitter=vec3f(0.);
 let sun=s.sun.xyz;
 let alignment=dot(vec3f(d.xy,-d.z),sun);
 if(sun.z>0. && illum>0. && alignment>.68){
   let tint=mix(vec3f(1.,.96,.83),vec3f(1.,.46,.19),exp(-7.*sun.z));
   let lateral=d.x*sun.y-d.y*sun.x;
   let spread=.003+chop*(.008+.014*sqrt(reach/(reach+2500.)));
   let response=exp((min(1.,alignment)-1.-1.5*grazing*lateral*lateral)/spread);
   let sparkle=clamp(1.+.38*groups+.38*foamGroup+.24*ridge+visibility*1.1*bands+fleckVisibility*2.1*mottling,.06,2.7);
   glitter=tint*illum*smoothstep(0.,.06,sun.z)*response*(.14+.86*(.025+.71*grazing))*.021/spread*sparkle;
 }
 return mix(base,mix(rough+glitter,white,clamp(foam,0.,.8)),smoothstep(.1,2.,wind)*select(.96,.76,lakeWater));
}
fn localWaves(base:vec3f,p:vec2f,d:vec3f,t:f32,day:f32,beam:f32,lakeWater:bool)->vec3f{
 // Extend along the offshore bearing beyond the outer grid.
 let rel=(p-s.seaGrid.xy)*2.-16.;
 let coord=vec2f(16.)+rel*min(1.,14.999/max(.01,max(abs(rel.x),abs(rel.y))));
 let a=vec2u(coord);
 let f=fract(coord);
 let fetchLength=mix(mix(upwindMetres(a),upwindMetres(a+vec2u(1,0)),f.x),
                mix(upwindMetres(a+vec2u(0,1)),upwindMetres(a+vec2u(1,1)),f.x),f.y);
 let uv=coord*.25;
 let ij=vec2u(uv);
 let offset=ij.x+9u*ij.y;
 let b=fract(uv);
 let flow4=mix(mix(s.ocean[offset],s.ocean[offset+1u],b.x),mix(s.ocean[offset+9u],s.ocean[offset+10u],b.x),b.y);
 let duration=mix(mix(s.durationGrid[offset].x,s.durationGrid[offset+1u].x,b.x),mix(s.durationGrid[offset+9u].x,s.durationGrid[offset+10u].x,b.x),b.y);
 let vel=length(flow4.xy);
 let meanSpeed=length(flow4.zw);
 let wind=min(vel,28.);
 let developed=min(meanSpeed,26.);
 let dir=flow4.zw/max(.001,meanSpeed);
 let localDown=flow4.xy/max(.001,vel);
 let reach=min(fetchLength,duration);
 let projected=t*1000.*s.cam.z/s.screen.x/max(.012,abs(d.z));
 let coarse=max(smoothstep(1.15,2.8,t),smoothstep(3.,15.,projected));
 var shape=vec4f(0.);
 if(projected<160. && t<5.){shape=waveShape(p);}
 var distant=base;
 if(coarse>0.){distant=distantSea(dir,min(wind,developed*1.35),reach,shape,base,p,d,t,day,beam,lakeWater,projected);}
 if(coarse>=1.){return distant;}
 let growth=sqrt(max(0.,reach)/(reach+2500.));
 let cap=min(75.,.6+developed*developed*(.032+.57*growth));
 let breaking=smoothstep(3.8,12.,min(wind,developed*1.35))*(.22+.78*growth);
 let time=s.windSea.x-1.;
 let spindrift=smoothstep(10.,20.,wind)*growth;
 var oldCrest=0.;
 var plume=0.;
 var wavePower=.0001;
 let windChop=smoothstep(.25,7.5,wind);
 let steepness=(.117*sqrt(windChop)+.033*spindrift)*(.46+.54*growth);
 let footprint=max(.001,t*1000.*s.cam.z/s.screen.x);
 let grazing=1./max(.045,abs(d.z));
 var grad=vec2f(0.);
 var crest=0.;
 var foamCrest=0.;
 var variance=0.;
 let metres=p*1000.;
 // Modulate phase and amplitude over different distances to break up
 // long parallel crests. The existing 64³ weather texture is world fixed.
 let wide=shape.xy;let fine=shape.zw;let warp=wide*15.+fine*3.2;
 let textureStrength=clamp(.95+.49*wide.x+.32*fine.y,.55,1.4);
 for(var i=0u;i<30u;i++){
    let c=waveTrain(i,dir);
    let k=length(c.xy);
    let ka=k*cap;
    let energy=smoothstep(1.9,7.2,ka);
    let slope=steepness*c.w*energy;
    // Project one pixel along the wave vector. Short unresolved waves
    // broaden highlights instead of aliasing into moving stripes.
    let area=footprint*length(vec2f(dot(c.xy,d.xy)*grazing,dot(c.xy,vec2f(-d.y,d.x))))+footprint*k*abs(d.z);
    let vis=1.-smoothstep(.65,3.5,area);
    variance+=slope*slope*(1.-vis*vis);
    if(vis*slope>.0002){
      let phase=dot(metres,c.xy)+c.z+dot(warp,c.xy)*min(1.,1.4/k);

      let w=slope*vis;
      grad+=c.xy*(w*cos(phase)/k);
      let rise=sin(phase);
      crest+=w*rise;
      // Suppress repeated long-wave intersections as short waves disappear.
      let foamWeight=w*mix(.42,1.,smoothstep(.31,.64,k));
      foamCrest+=foamWeight*rise;
      wavePower+=w*w;
      // Re-evaluate crests a fraction of a second earlier to leave
      // foam behind them. Spindrift comes from a source upwind.
      if(breaking>.04){
        let omega=sqrt(9.81*k);
        oldCrest+=foamWeight*sin(phase+.44*omega);
        if(spindrift>.005){
          plume+=w*sin(phase+.31*(omega-dot(c.xy,localDown)*wind*.63));
        }
      }
    }
 }
 let compression=clamp(.98-crest*1.3,.53,1.42);
 let n=normalize(vec3f(-grad*textureStrength/compression,1.));
 if(s.sun.z<.025){
   let detailMirror=vec4f(n.xy/max(.5,n.z),windChop*(.46+.54*growth),sqrt(variance));
   waveMirror=mix(detailMirror,waveMirror,coarse);
 }
 let eyeDot=clamp(dot(n,-d),.0,1.);
 let reflected=reflect(d,n);
 let viewZ=max(.0,reflected.z);
 let fresnel=.025+.71*pow(1.-eyeDot,5.);
 let sun=s.sun.xyz;
 let direct=clamp(beam/max(.035,sun.z),0.,1.);
 let glow=exp(-abs(sun.z)*7.);
 let colour=mix(vec3f(1.,.96,.83),vec3f(1.,.46,.19),glow);
 let skyTint=mix(vec3f(.31,.45,.57),vec3f(.12,.29,.48),smoothstep(.05,.8,viewZ));
 let skyAmbient=mix(vec3f(.205,.245,.295),skyTint,direct);
 let sunset=glow*smoothstep(-.14,.06,sun.z)*pow(max(0.,dot(reflected,sun)),6.);
 let skylightRef=day*(skyAmbient*(.63+.37*direct)+sunset*vec3f(.38,.17,.055));
 let spread=.0025+.005*windChop+.29*variance;
 let spec=exp((min(1.,dot(reflected,sun))-1.)/spread);
 let lunar=exp((min(1.,dot(reflected,s.moon.xyz))-1.)/spread)*pow(s.lunarSun.w,4.)*
            smoothstep(.01,.2,s.moon.z)*(1.-smoothstep(-.13,-.03,sun.z));
 let reflection=(colour*direct*spec*smoothstep(.0,.08,sun.z)*.033+
             vec3f(.0016,.0019,.0024)*lunar)/spread;
 let tint=select(vec3f(.011,.046,.065),vec3f(.011,.064,.083),lakeWater);
 let depth=mix(base,tint*day*(.46+.65*direct),select(.4,.76,lakeWater));
 let modulated=depth*clamp(.95+1.7*dot(n.xy,sun.xy)+.8*crest,.43,1.63);
 let lit=mix(modulated,skylightRef,fresnel)+reflection*(.14+.86*fresnel);
 var waterColour=lit;
 if(wind>3.8 && breaking>.001){
   let gain=inverseSqrt(wavePower+.0025)*(.98+wide.y*.39+fine.x*.55);
   let threshold=mix(1.64,.63,sqrt(breaking));
   let front=smoothstep(threshold,threshold+.46,foamCrest*gain);
   let trail=smoothstep(threshold-.09,threshold+.48,oldCrest*gain);
   let fade=1.-smoothstep(.7,2.35,footprint*grazing*.16);
   let foam=(front+.39*trail)*smoothstep(0.,.15,breaking)*min(1.,wavePower*180.);
   let white=vec3f(.715,.782,.82)*day*(.52+.48*direct);
   waterColour=mix(lit,white,clamp(foam*fade,0.,.95));
   if(wind>9.){
     // Short, evolving foam ribbons and faster spindrift. The broad gust
     // bends each patch and finer eddies shear its edges. Sample in world
     // metres so the streaks stay on the water when the camera moves.
     let down=localDown;
     let crossWind=vec2f(-down.y,down.x);
     let tearing=smoothstep(8.7,14.,wind)*growth*fade;
     var spray=0.;
     var stream=0.;
     if(spindrift>.005 && footprint<1.9){
       // World-space noise travels downwind. Elongate a local patch
       // by filtering either side of it, never rotate world coordinates.
       let flow=metres-.30*s.transport.xy;
       let gust=noise(vec3f(flow*.0042,.021*time));
       let eddy=noise(vec3f((metres-.43*s.transport.xy)*.010,.038*time+.51));
       let bend=crossWind*(3.8*gust+1.35*eddy);
       let mistUV=(metres-.60*s.transport.xy+bend)*.017;
       let frothUV=(flow+bend)*.013;
       let mist=.5*noise(vec3f(mistUV,.043*time))+
         .32*(noise(vec3f(mistUV-down*.015,.043*time))+noise(vec3f(mistUV+down*.015,.043*time)));
       let froth=.5*noise(vec3f(frothUV,.029*time+.23))+
         .32*(noise(vec3f(frothUV-down*.016,.029*time+.23))+noise(vec3f(frothUV+down*.016,.029*time+.23)));
       let plumeSource=smoothstep(.34,1.5,plume*gain+mist*1.7);
       let breakup=clamp(.61+1.05*eddy+.87*gust,.10,1.);
       spray=plumeSource*spindrift*breakup*(1.-smoothstep(.8,1.9,footprint));
       let fragments=smoothstep(.085,.38,froth+.5*mist+.28*eddy);
       let sourceWeight=clamp(.22+.57*trail+.56*plumeSource+.19*front,.22,1.);
       stream=fragments*sourceWeight*smoothstep(13.,22.,wind)*growth;
     }
     let veil=smoothstep(17.,32.,wind)*growth*smoothstep(.018,.35,t);
     waterColour=mix(waterColour,white,clamp(.20*tearing*front+.54*spray*fade+
                 stream*.53*(1.-smoothstep(.45,1.9,footprint))+.62*veil,0.,.91));
   }
 }
 return mix(mix(base,waterColour,.94),distant,coarse);
}
`;
export function compose(code){
 const settings='localSnow:vec4f }',sea='let pos=eye.xy+d.xy*stop;',land='+moonlight(hit,n));';
 if(![settings,sea,land].every(part=>code.includes(part)))throw Error('Water shader changed');
 // Standalone shader checks may omit night lighting.
 if(!code.includes("var<private> waveMirror:")) code+="\nvar<private> waveMirror:vec4f;";
 return code.replace(settings,'localSnow:vec4f,windSea:vec4f,seaGrid:vec4f,trains:array<vec4f,30>,upwind:array<vec4f,256>,transport:vec4f,ocean:array<vec4f,81>,durationGrid:array<vec4f,81> }')
  .replaceAll(land,land+`
   waveMirror=vec4f(0.,0.,-1.,0.);
   if(s.windSea.x>0. && lake>.001 && surface<1.){
     bg=mix(bg,localWaves(bg,x,d,stop,day,directSun,true),lake);
   }`)
  .replaceAll(sea,sea+`
  waveMirror=vec4f(0.,0.,-1.,0.);
  if(s.windSea.x>0.){water=localWaves(water,pos,d,stop,day,seaLight,false);}`)+source;
}
