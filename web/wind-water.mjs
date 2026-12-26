// Local wind sea. All distances on the CPU are metres, all winds m/s.
// Evaluate recent winds from the timeline, never from time spent viewing.
const tau=2*Math.PI, side=32, dx=100;
export const vectors=2+30+side*side/4;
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
 return {dir,speed,developed,reach:Math.max(50,age*60*.31*developed)};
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
export function windSea(){
 let nearby=false,mask=null,grid=new Map(),priorDEM,originX,originY,rev;
 const out=new Float32Array(4*vectors);
 function lakes(mask4,n){
   // One bit for each lake sample in each of the two wider rings.
   mask={n,bits:new Uint8Array(n*n/4)};
   for(let i=0;i<n*n;i++){
     const pair=+(mask4[4*i+1]>127)+2*(mask4[4*i+2]>127);
     mask.bits[i>>2]|=pair<<((i&3)*2);
   }
   grid.clear();priorDEM=null;
 }
 function wetAt(bits,cx,cy,x,y){
   if(mask){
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
 function field(dir,x0,y0,bits,region){
   const key=((dir%36)+36)%36;
   if(grid.has(key))return grid.get(key);
   const values=new Float32Array(side*side);
   const wet=(x,y)=>wetAt(bits,region.x,region.y,x,y);
   const angle=key*tau/36;
   for(let i=0;i<values.length;i++){
     const x=x0+i%side*dx,y=y0+Math.floor(i/side)*dx;
     // Integrate three rays across the upwind sector. Short fetch near
     // a headland is local to the water point, not the drone's location.
     values[i]=.5*trace(wet,x,y,angle)+.25*(trace(wet,x,y,angle-.22)+trace(wet,x,y,angle+.22));
   }
   if(grid.size>=4)grid.delete(grid.keys().next().value);
   grid.set(key,values);
   return values;
 }
 function frame(rows,index,minutes,home,flight,region,bits,revision,clock){
   const wind=history(rows,index,minutes,home);
   out[0]=0;
   if(!wind)return out;
   const {speed,developed,dir,reach}=wind;
   const cx=Math.round(flight.x/(4*dx))*4*dx-16*dx;
   const cy=Math.round(flight.y/(4*dx))*4*dx-16*dx;
   if(priorDEM!==bits||originX!==cx||originY!==cy||rev!==revision){
     // Only animate near potential water. Cache the check with the fetch grid.
     nearby=false;
     for(let y=-3000;y<=3000&&!nearby;y+=100)
       for(let x=-3000;x<=3000;x+=100)
         if(wetAt(bits,region.x,region.y,cx+1600+x,cy+1600+y)){nearby=true;break}
     priorDEM=bits;originX=cx;originY=cy;rev=revision;grid.clear();
   }
   const z=dir*36/tau,i=Math.floor(z);
   const left=field(i,cx,cy,bits,region),right=field(i+1,cx,cy,bits,region);
   out.set([1+clock,speed,developed,reach,cx/1000,cy/1000,Math.cos(dir),Math.sin(dir)]);
   let j=8;
   for(const c of components){
     const alignment=c.x*out[6]+c.y*out[7];
     const sign=alignment<0?-1:1;
     out[j++]=c.k*c.x*sign;
     out[j++]=c.k*c.y*sign;
     out[j++]=c.offset-(clock*c.omega)%tau;
     out[j++]=Math.pow(Math.abs(alignment),c.length>3?3.4:2.5);
   }
   for(let k=0;k<left.length;k++)out[j++]=left[k]+(z-i)*(right[k]-left[k]);
   return out;
 }
 return {frame,lakes,nearby:()=>nearby};
}
// Reflection and slope shading at the actual terrain intersection. No
// displacement of shorelines, depth buffers, sea ice or silhouettes.
const source=`
fn upwindMetres(ij:vec2u)->f32 {
 let j=ij.y*32u+ij.x;
 return s.upwind[j>>2u][j&3u];
}
fn localWaves(base:vec3f,p:vec2f,d:vec3f,t:f32,day:f32,beam:f32,lakeWater:bool)->vec3f{
 let coord=clamp((p-s.seaGrid.xy)*10.,vec2f(0.),vec2f(30.999));
 let a=vec2u(coord);
 let f=fract(coord);
 let fetchLength=mix(mix(upwindMetres(a),upwindMetres(a+vec2u(1,0)),f.x),
                mix(upwindMetres(a+vec2u(0,1)),upwindMetres(a+vec2u(1,1)),f.x),f.y);
 let wind=min(s.windSea.y,28.);
 let developed=min(s.windSea.z,26.);
 let reach=min(fetchLength,s.windSea.w);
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
 var variance=0.;
 let metres=p*1000.;
 // Modulate phase and amplitude over different distances to break up
 // long parallel crests. The existing 64³ weather texture is world fixed.
 let wide=vec2f(noise(vec3f(p*2.41,.33)),noise(vec3f(p*2.41,.74)));
 let fine=vec2f(noise(vec3f(p*9.2,.04)),noise(vec3f(p*9.2,.53)));
 let warp=wide*15.+fine*3.2;
 let textureStrength=clamp(.95+.49*wide.x+.32*fine.y,.55,1.4);
 for(var i=0u;i<30u;i++){
    let c=s.trains[i];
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
      crest+=w*sin(phase);
      wavePower+=w*w;
      // Re-evaluate crests a fraction of a second earlier to leave
      // foam behind them. Spindrift comes from a source upwind.
      if(breaking>.04){
        let omega=sqrt(9.81*k);
        oldCrest+=w*sin(phase+.44*omega);
        if(spindrift>.005){
          plume+=w*sin(phase+.31*(omega-dot(c.xy,s.seaGrid.zw)*wind*.63));
        }
      }
    }
 }
 let compression=clamp(.98-crest*1.3,.53,1.42);
 let n=normalize(vec3f(-grad*textureStrength/compression,1.));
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
   let front=smoothstep(threshold,threshold+.46,crest*gain);
   let trail=smoothstep(threshold-.09,threshold+.48,oldCrest*gain);
   let fade=1.-smoothstep(.7,2.35,footprint*grazing*.16);
   let foam=(front+.39*trail)*smoothstep(0.,.15,breaking)*min(1.,wavePower*180.);
   let white=vec3f(.715,.782,.82)*day*(.52+.48*direct);
   waterColour=mix(lit,white,clamp(foam*fade,0.,.95));
   if(wind>9.){
     // Short, evolving foam ribbons and faster spindrift. The broad gust
     // bends each patch and finer eddies shear its edges. Sample in world
     // metres so the streaks stay on the water when the camera moves.
     let along=dot(metres,s.seaGrid.zw);
     let across=dot(metres,vec2f(-s.seaGrid.w,s.seaGrid.z));
     let tearing=smoothstep(8.7,14.,wind)*growth*fade;
     var spray=0.;
     var stream=0.;
     if(spindrift>.005 && footprint<1.9){
       // Fixed transport speeds for the gale textures avoid artificial
       // acceleration from multiplying a changing forecast wind by time.
       let flow=along-6.2*time;
       let gust=noise(vec3f(flow*.0038,across*.0049,.021*time));
       let eddy=noise(vec3f((flow-2.8*time)*.009,across*.012,.038*time+.51));
       let bend=across+6.6*gust+1.75*eddy;
       let mist=noise(vec3f((along-12.4*time)*.008,(bend+eddy)*.024,.043*time));
       let froth=noise(vec3f((flow+1.8*gust)*.0056,bend*.021,.029*time+.23));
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
 return mix(base,waterColour,
            (1.-smoothstep(1.15,2.8,t))*.94);
}
`;
export function compose(code){
 const settings='localSnow:vec4f }',sea='let pos=eye.xy+d.xy*stop;',land='+moonlight(hit,n));';
 if(![settings,sea,land].every(part=>code.includes(part)))throw Error('Water shader changed');
 return code.replace(settings,'localSnow:vec4f,windSea:vec4f,seaGrid:vec4f,trains:array<vec4f,30>,upwind:array<vec4f,256> }')
  .replaceAll(land,land+`
   if(s.windSea.x>0. && lake>.001 && surface<1. && stop<2.8){
     bg=mix(bg,localWaves(bg,x,d,stop,day,directSun,true),lake);
   }`)
  .replaceAll(sea,sea+`
  if(s.windSea.x>0. && stop<2.8){water=localWaves(water,pos,d,stop,day,seaLight,false);}`)+source;
}
