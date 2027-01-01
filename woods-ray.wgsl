struct Settings { sun:vec4f, cam:vec4f, screen:vec4f, geo:vec4f, maps:array<vec4f,5>, options:vec4f, drift:array<vec4f,3>, beam:array<vec4f,33>, flight:vec4f, jet:vec4f, spray:vec4f, aerosol:vec4f, solarBeam:vec3f, hideHaze:f32, moon:vec4f, lunarSun:vec4f, pole:vec4f, prime:vec4f, region:vec4f, forecast:vec4f, thermal:array<vec4f,4>, ceiling:vec4f, localSnow:vec4f }
@group(0) @binding(15) var moving:texture_2d<f32>;
@group(0) @binding(14) var distant:texture_2d<f32>;
@group(0) @binding(13) var buildings:texture_2d<f32>;
@group(0) @binding(0) var<uniform> s:Settings;
@group(0) @binding(1) var lin:sampler;
@group(0) @binding(2) var rep:sampler;
@group(0) @binding(3) var alps:texture_2d<f32>;
@group(0) @binding(4) var peak:texture_2d<f32>;
@group(0) @binding(5) var tex:texture_3d<f32>;
@group(0) @binding(6) var atm:texture_3d<f32>;
@group(0) @binding(7) var ground:texture_3d<f32>;
@group(0) @binding(8) var aerial:texture_2d_array<f32>;
@group(0) @binding(9) var blendedAir:texture_3d<f32>;
@group(0) @binding(10) var nextGround:texture_3d<f32>;
@group(0) @binding(11) var rain:texture_3d<f32>;
@group(0) @binding(12) var nextRain:texture_3d<f32>;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
 let p=array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));return vec4f(p[i],0,1);
}
override spacing:f32=.0025;
override originX:f32=2048.;
override originY:f32=2048.;
override baseHeight:f32=1.605;
override eyeHeight:f32=1.609;
fn horizonRange()->f32 {
 let size=textureDimensions(distant);
 return select(17.8,select(75.,160.,size.y>size.x),size.x>1u);
}
// Differencing filtered half floats on high terrain amplifies rounding into
// contour bands. Interpolate in f32 for shading, keeping fast ray traversal.
fn elevation(grid:texture_2d<f32>,uv:vec2f,accurate:bool)->f32 {
 if(!accurate){return textureSampleLevel(grid,lin,uv,0.).x;}
 let size=vec2f(textureDimensions(grid));
 let p=uv*size-.5;
 let f=fract(p);
 let v=textureGather(0,grid,lin,(floor(p)+1.)/size);
 return mix(mix(v.w,v.z,f.x),mix(v.x,v.y,f.x),f.y);
}
fn regionalSample(p:vec2f, accurate:bool)->f32 {
 let local=p-s.region.xy;
 let margin=max(abs(local.x),abs(local.y));
 let size=vec2f(textureDimensions(distant));
 let uv=(local/.018+1024.5)/2048.;
 if(margin<=16. || size.x<=1.){return elevation(alps,uv,accurate);}
 // Both horizon bands stay registered to the original viewpoint.
 let edge=max(abs(p.x),abs(p.y));
 var h=elevation(distant,(p/.12+640.5)/size,accurate);
 if(edge>70. && size.y>size.x){
  let outer=elevation(distant,(p/.288+vec2f(640.5,1920.5))/size,accurate);
  h=mix(h,outer,smoothstep(70.,75.,edge));
 }
 if(margin>=18.){return h;}
 return mix(elevation(alps,uv,accurate),h,smoothstep(16.,18.,margin));
}
fn terrainSample(p:vec2f, accurate:bool)->f32 {
 // Filter in f32 when the eye is far above or below a patch's reference.
 // Near the reference even half-float filtering preserves centimetres.
 // These conditions are constant across the frame, including shadow rays.
 let eyeZ=eyeHeight+s.screen.w;
 var v=regionalSample(p,accurate);
 let size=vec2f(textureDimensions(peak));
 let pos=p/spacing+vec2f(originX,originY);
 let edge=min(pos,size-1.-pos);
 let a=select(min(edge.x,edge.y)*spacing,-1.,spacing>.01);
 if(a<.15){
   let cell=(p-s.flight.zw)/.002+512.;
   let margin=min(cell,1023.-cell);
   let m=min(margin.x,margin.y)*.002;
   // Streamed reference in km. A negative value means no patch.
   if(m>0. && s.region.z>=0.){
     let h=elevation(moving,(cell+.5)/1024.,accurate || abs(eyeZ-s.region.z)>=.25)+s.region.z;
     v=mix(v,h,smoothstep(0.,.15,m));
   }
 }
 if(a<0.){return v;}
 let h=elevation(peak,(pos+.5)/size,accurate || abs(eyeZ-baseHeight)>=.25)+baseHeight;
 return mix(v,h,smoothstep(0.,.15,a));
}
fn regional(p:vec2f)->f32 {return regionalSample(p,false);}
fn height(p:vec2f)->f32 {return canopyElevation(p,terrainSample(p,false));}
fn relief(p:vec2f)->f32 {return terrainSample(p,true);}
fn weatherEdge(p:vec3f)->f32{
 let d=abs(p.xy-s.forecast.xy);
 return max(d.x,d.y);
}
fn coverage(p:vec3f, field:texture_3d<f32>)->f32 {
 let layers=f32(textureDimensions(field).z);
 if(layers==2.){return 0.;}
 let uv=select((p.xy-s.forecast.xy+32.5)/64.,(p.xy/3.+64.5)/129.,layers==7.);
 let base=textureSampleLevel(field,lin,vec3f(uv,.5/layers),0.).x;
 let line=textureSampleLevel(field,lin,vec3f(uv,1.5/layers),0.).x;
 let w=textureSampleLevel(field,lin,vec3f(uv,2.5/layers),0.).x;
 let local=line/max(.0001,w);
 let cover=mix(base,smoothstep(local-.15,local+.15,p.z)*max(base,.65),w);
 let c=textureSampleLevel(field,lin,vec3f(uv,4.5/layers),0.).x;
 let reg=textureSampleLevel(field,lin,vec3f(uv,3.5/layers),0.).x/max(.0001,c);
 let z=textureSampleLevel(field,lin,vec3f(uv,5.5/layers),0.).x;
 let e=.15+.2*(1.-c);
 return mix(cover,max(cover,smoothstep(reg-e,reg+e,p.z)),smoothstep(.3,.6,p.z-z)*smoothstep(0.,.3,c)*(1.-w));
}
fn seaIce(p:vec2f)->f32 {
 if(textureDimensions(ground).z!=7u){return 0.;}
 let uv=vec3f((p/3.+64.5)/129.,6.5/7.);
 let a=textureSampleLevel(ground,lin,uv,0.).x;
 return mix(a,textureSampleLevel(nextGround,lin,uv,0.).x,s.geo.w);
}
fn snow(p:vec3f)->f32 {
 let a=coverage(p,ground);
 if(s.geo.w==0.){return a;}
 return mix(a,coverage(p,nextGround),s.geo.w);
}
fn noise(p:vec3f)->f32{return textureSampleLevel(tex,rep,p,0.).x-.5;}
// Texture follows representative layer winds. Keep the model volume fixed.
fn drift(z:f32)->vec3f{
 let a=s.drift[0];let b=s.drift[1];let c=s.drift[2];
 return vec3f(mix(mix(a.xy,b.xy,smoothstep(a.z,b.z,z)),c.xy,smoothstep(b.z,c.z,z)),0.);
}
// Coarse local ridge shadows for low-angle cloud illumination.
fn ridgeClearance(p:vec3f)->f32{
 let edge=max(abs(p.x),abs(p.y));
 if(edge>=horizonRange()){return 1.;}
 let terrain=regional(p.xy);
 return mix(smoothstep(-.075,.075,p.z-terrain),1.,smoothstep(horizonRange()-1.,horizonRange(),edge));
}
fn cloudLight(z:f32,original:vec3f)->vec3f{
 if(s.options.y==0.){return original;}
 let h=clamp(z*2.,0.,32.);
 let i=min(31u,u32(h));
 let beam=mix(s.beam[i].xyz,s.beam[i+1u].xyz,h-f32(i));
 return mix(beam*1.35,original,smoothstep(.08,.32,s.sun.z));
}
fn coordinates(p:vec3f)->vec3f{
 let z=min(p.z,8.)*10.+max(0.,p.z-8.)*5.;
 return vec3f((p.xy-s.forecast.xy+32.5)/64.,(z+.5)/121.);
}
// Rainwater content in g/m³. Extinction in km^-1 using the
// Stoelinga and Warner (1999) rain parameterisation.
fn rainExtinction(p:vec3f)->f32{
 if((s.options.x%4.)==0.){return 0.;}
 let point=coordinates(p);
 var mass=textureSampleLevel(rain,lin,point,0.).x;
 if(s.geo.w>0.){mass=mix(mass,textureSampleLevel(nextRain,lin,point,0.).x,s.geo.w);}
 return 2.24*pow(max(0.,mass),.75);
}
// Between forecast samples, blendedAir holds this frame's time-interpolated
// volume, prepared once per frame by the blend pass in app.js.
fn volume(p:vec3f)->vec2f{
 let point=coordinates(p);
 if(s.geo.w==0.){return textureSampleLevel(atm,lin,point,0.).xy*s.sun.w;}
 return textureSampleLevel(blendedAir,lin,point,0.).xy*s.sun.w;
}
fn cloud(p:vec3f)->f32{
 let q=volume(p);return q.x+.11*q.y*s.screen.z;
}
fn hazeExt(z:f32,warm:f32)->f32{
 if(s.aerosol.w==0.){return (.014+.019*warm)*exp(-z*.57);}
 let air=.009*exp(-max(0.,z)/8.);
 // A zero scale marks an MSL profile in the spare beam channel.
 if(s.aerosol.y==0.){
  let h=clamp(z*2.,0.,32.);
  let i=min(31u,u32(h));
  return air+mix(s.beam[i].w,s.beam[i+1u].w,h-f32(i))*exp(-max(0.,z-16.));
 }
 return air+s.aerosol.z*exp(-max(0.,z-s.aerosol.x)/s.aerosol.y);
}
// Diffuse skylight remains in terrain shadows. Probe overhead independently
// of the path to the sun, which may be behind a mountain.
fn skylight(hit:vec3f,direct:f32)->vec3f{
 let exposure=smoothstep(.015,.18,s.sun.z)*(1.-smoothstep(.04,.35,direct));
 let base=vec3f(.18,.26,.41);
 if(exposure==0.){return base;}
 var overcast=0.;
 if(s.sun.w>0.){
  let edge=weatherEdge(hit);
  var cloudWater=0.;
  for(var i=0;i<18;i++){
   let k=f32(i);
   let dz=.12+.24*k+.026*k*k;
   if(hit.z+dz>15.9){break;}
   cloudWater+=cloud(hit+vec3f(0.,0.,dz))*(.24+.052*k);
  }
  overcast=(1.-exp(-cloudWater*15.))*(1.-smoothstep(27.,31.5,edge));
 }
 let clear=(1.-smoothstep(.02,.16,hazeExt(hit.z,0.)));
 let alpine=smoothstep(.3,3.5,hit.z);
 let blue=mix(base,vec3f(.078,.147,.32),clear*(.48+.52*alpine));
 return mix(base,mix(blue,vec3f(.235,.263,.315),overcast),exposure);
}
// Approximate the antisolar twilight arch in clear air. At a representative
// scattering distance, compare the solar ray's tangent altitude with Earth.
// Distances in km. The broad transition represents the spread of scattering
// distances and extinction along grazing solar rays, not a hard shadow edge.
fn twilightSky(base:vec3f,d:vec3f,eyeZ:f32)->vec3f{
 let sun=s.sun.xyz;
 let away=-dot(sun.xy,d.xy);
 let strength=smoothstep(-.135,-.055,sun.z)*(1.-smoothstep(-.012,.015,sun.z))
   *smoothstep(.12,.94,away)*(1.-smoothstep(.15,.38,d.z));
 if(strength<=0.){return base;}
 let range=155.;
 let altitude=eyeZ+range*d.z+dot(d.xy,d.xy)*range*range/12742.;
 let localSun=min(0.,sun.z-away*range/6371.);
 let clearance=altitude-3185.5*localSun*localSun;
 let shadow=1.-smoothstep(-4.,4.,clearance);
 let offset=(clearance-5.)/7.;
 let belt=exp(-.5*offset*offset);
 let blue=vec3f(.20,.42,.86);
 let pink=vec3f(1.15,.62,.86);
 let dusk=mix(mix(base,vec3f(.56,.67,1.08),.68),pink,.85*belt);
 return mix(base,mix(dusk,blue,shadow),strength);
}
// Use the same angular scale as the lunar limb. Narrow the transition
// before the very bright direct beam goes through the highlight curve.
fn solarDisc(d:vec3f)->f32{
 let radius=s.prime.w;
 let pixel=s.cam.z/s.screen.x;
 let edge=min(radius,pixel*.72);
 return 1.-smoothstep(radius-edge,radius+edge*.14,length(d-s.sun.xyz));
}
fn sky(d:vec3f,day:f32,warm:f32,diffuseOnly:bool,h:f32,eyeZ:f32)->vec3f {
 let mu=clamp(dot(d,s.sun.xyz),0.,1.);
 var b=mix(vec3f(.62,.81,1.1),vec3f(.009,.15,.46),1.-exp(-5.*h));
 b=mix(b,vec3f(.96,.485,.234)*(.47+.6*mu)+vec3f(.1,.06,.09),exp(-abs(s.sun.z)*6.-5.*h));
 if(!diffuseOnly){b=twilightSky(b,d,eyeZ);}
 var glow=mix(vec3f(1.,.97,.86),vec3f(1.,.42,.125),warm);
 if(s.aerosol.w>0.){glow=s.solarBeam.rgb;}
 // Haze takes its colour from the horizon, but scattering follows the
 // actual ray. Only directly visible sky contributes a disc and tight halo.
 if(diffuseOnly){return day*(b+glow*(.14*pow(mu,5.)+.44*pow(mu,45.)));}
 return day*(b+glow*(.14*pow(mu,5.)+.44*pow(mu,45.)+1.1*pow(mu,600.)+mix(.62,5.,smoothstep(.015,.16,s.sun.z))*pow(mu,7800.)))+glow*(1.-s.aerosol.w)*30.*solarDisc(d)*smoothstep(-.012,.004,s.sun.z);
}
// Project the terrain intersection back into the north-up SWISSIMAGE mosaics.
// Correct Mercator scale with latitude and feather the boundaries of each layer.
fn retention(normal:vec3f)->f32 {
 // A DEM slope averages over shelves and gullies. Retain more snow on
 // broken faces around 45–65 degrees, tapering back to rock on cliffs.
 return .23+.77*smoothstep(.14,.68,normal.z);
}
// A separate lake mask supplies water where photographs fade or are
// unavailable. Lake colour follows the same lighting as surrounding land.
fn lakeCoverage(p:vec2f)->f32 {
 let mask=textureNumLayers(aerial)-1u;
 if(mask<5u){return 0.;}
 let edge=max(abs(p.x),abs(p.y));
 if(edge<2.99){return textureSampleLevel(aerial,lin,.5+p/6.,mask,0.).r;}
 if(edge<19.95){return textureSampleLevel(aerial,lin,.5+p/40.,mask,0.).g;}
 if(edge<79.8){return textureSampleLevel(aerial,lin,.5+p/160.,mask,0.).b;}
 return textureSampleLevel(aerial,lin,.5+p/360.,mask,0.).a;
}
fn photograph(p:vec2f,dist:f32,normal:vec3f,cover:f32,original:vec3f)->vec3f {
 let east=dot(p,vec2f(s.geo.x,-s.geo.y));
 let north=dot(p,vec2f(s.geo.y,s.geo.x));
 let curve=s.ceiling.yzw;
 let en=vec2f(east,-north*(1.+north*(curve.x+north*(curve.y+north*curve.z))));
 var rgb=vec3f(0.);
 var weight=0.;
 let nz=textureNumLayers(aerial)==6u;
 let layers=select(3,5,nz);
 // An opaque fine layer fully replaces the underlying imagery. Keep
 // the original arithmetic for fades, holes and partial coverage.
 var samples:array<vec4f,5>;
 var coarse=0;
 for(var i=layers-1;i>=0;i--){
   let m=s.maps[i];
   if(m.z==0.){continue;}
   let uv=m.xy+en*m.zw;
   let edge=.5-max(abs(uv.x-.5),abs(uv.y-.5));
   if(edge<=0.){continue;}
   // A rounded, broad fade on the outer LINZ layer avoids a straight
   // boundary across the hills. Finer layers blend into the one below.
   var blend=smoothstep(0.,select(.07,.14,nz),edge);
   if(nz && i==0){blend=1.-smoothstep(.30,.50,length(uv-.5));}
   let footprint=dist*s.cam.z/s.screen.x*f32(textureDimensions(aerial,0).x)*m.z;
   let sample=textureSampleLevel(aerial,lin,uv,i,clamp(log2(max(1.,footprint)),0.,4.));
   let opacity=blend*sample.a;
   samples[i]=vec4f(sample.rgb,opacity);
   if(opacity==1.){coarse=i;break;}
 }
 for(var i=coarse;i<layers;i++){
   let sample=samples[i];
   let opacity=sample.a;
   if(opacity==0.){continue;}
   let sum=opacity+weight*(1.-opacity);
   rgb=mix(rgb,sample.rgb,opacity/max(.00001,sum));
   weight=sum;
 }
 // Keep the original channel colours for terrain lighting. Luminance and
 // vegetation affect the simulated snow overlay only.
 let luma=dot(rgb,vec3f(.25,.65,.10));
 let green=smoothstep(.005,.075,rgb.g-.5*(rgb.r+rgb.b));
 // Dark summer imagery can be shaded rock. On steep faces rely more
 // on greenness for trees and let the current sky supply the shading.
 let steep=1.-smoothstep(.60,.91,normal.z);
 let forest=(1.-smoothstep(.16,.39,luma))*mix(.5+.5*green,green,steep);
 let base=vec3f(.004)+.72*pow(rgb,vec3f(1.65));
 let snowFloor=mix(.31,.77,steep);
 let snowLight=mix(snowFloor,1.,smoothstep(.08,.64,luma))*(1.-.63*forest);
 let whitened=vec3f(.89,.94,.98)*snowLight;
 let snowMix=clamp(cover,0.,1.)*retention(normal)*(.96-.38*forest);
 return mix(original,mix(base,whitened,snowMix),weight);
}
// Distance in km to the near intersection with a sea-level sphere.
// Rationalize the smaller root to retain precision close to the water.
fn seaDistance(h:f32, dz:f32)->f32 {
 let drop=h*(12742.+h);
 let along=-(6371.+h)*dz;
 let disc=along*along-drop;
 if(dz>=0. || disc<0.){return -1.;}
 return drop/(along+sqrt(disc));
}
// Geneva. Closest approach to short sections of a rising jet and falling spray.
// Metres in the same horizontal basis as the camera. Stop at solid surfaces.
fn fountain(origin:vec3f,d:vec3f,limit:f32)->vec2f {
 let p=origin*1000.-s.jet.xyz;
 let centre=vec3f(0.,0.,70.)-p;
 let near=clamp(dot(centre,d),0.,limit);
 if(length(centre-d*near)>110.){return vec2f(0.);}
 let t=s.spray.z;
 let wind=s.spray.xy*min(1.,12./max(.01,length(s.spray.xy)));
 var result=vec2f(0.);
 var a=vec3f(0.,0.,-2.);
 for(var i=1;i<=20;i++){
  let q=f32(i)*.1-1.;
  let fall=max(q,0.);
  let h=1.-q*q;
  let offset=wind*(.42*h*h+fall*4.5)+fall*vec2f(sin(4.*q-t),cos(7.*q-t))*1.7;
  let b=vec3f(offset,140.*h);
  let axis=b-a;
  let lateral=axis-d*dot(axis,d);
  let f=clamp(dot(p-a,lateral)/max(.00001,dot(lateral,lateral)),0.,1.);
  let c=a+axis*f;
  let range=clamp(dot(c-p,d),0.,limit);
  let delta=p+d*range-c;
  let r=length(delta);
  let age=(f32(i)-1.+f)*.1;
  let down=smoothstep(.79,1.08,age);
  let width=.28+4.5*pow(min(age,1.),3.)+max(0.,age-1.)*8.;
  let pixel=range*s.cam.z/s.screen.x;
  let scale=max(width,pixel*.45);
  if(r<scale*2.5){
   let flow=vec3f(delta.xy,c.z)+vec3f(0.,0.,select(-15.,9.,age>1.)*t);
   let n=noise(flow*.009)+.58*noise(flow*.032)+.25*noise(flow*.089);
   let density=exp(-1.5*r*r/(scale*scale))*min(1.,width/scale);
   let opacity=clamp(density*mix(1.45,.76/(1.+fall),down)*(1.+n*mix(1.1,2.3,down)),0.,1.);
   if(opacity>result.x){result=vec2f(opacity,range);}
  }
  a=b;
 }
 return result;
}
// Break up straight sight lines through the repeating 64³ noise tile.
// Use different orientations per octave and a longer, non-repeating bend
// across the local volume. Keep both extinction and shadow coordinates fixed
// in the scene as the camera turns.
fn cloudBasis(p:vec3f)->vec3f{
 return vec3f(dot(p,vec3f(.36,.48,-.8)),dot(p,vec3f(-.8,.6,0.)),dot(p,vec3f(.48,.64,.6)));
}
// Passive condensate only. Accumulate overlapping Gaussian parcels analytically
// along the ray so a small source is still resolved from across McMurdo Sound.
// Units are kilometres except for wind (m/s) and parcel age (seconds).
fn erebus(eye:vec3f,d:vec3f,limit:f32,day:f32,light:vec3f)->vec4f {
 let wind=s.spray.xy*.001;
 let speed=length(wind);
 let lifetime=s.spray.w;
 let origin=s.jet.xyz-eye;
 let centre=origin+vec3f(wind*lifetime*.46,.23);
 let offset=centre-d*clamp(dot(centre,d),0.,limit);
 let bound=.8+.56*lifetime*speed;
 if(dot(offset,offset)>bound*bound){return vec4f(0.);}
 var tau=0.;var lit=0.;
 let rise=.54/(1.+speed*92.);
 let time=s.spray.z;
 let count=select(52,30,s.cam.w>0.);
 for(var i=0;i<count;i++){
  let f=(f32(i)+.5)/f32(count);
  let age=f*f*lifetime;
  let dt=2.*f*lifetime/f32(count);
  // Warm gas rises inside the crater, then entrains the ambient wind.
  let z=.126*(1.-exp(-age*.091))+rise*(1.-exp(-age*.012));
  let drift=age-15.*(1.-exp(-age/15.));
  let width=.031+.0004*age+.042*speed*drift;
  let phase=(age-time)*.091;
  let curl=vec3f(sin(phase),sin(phase*.68+1.),cos(phase*1.4));
  let c=origin+vec3f(wind*drift,z)+width*curl*.52*smoothstep(2.,36.,age);
  let point=c-vec3f(0.,0.,dot(c.xy,c.xy)/12742.);
  let t=dot(point,d);
  let delta=d*t-point;
  let rad=max(width,.55*t*s.cam.z/s.screen.x);
  if(t< -2.*rad || t>limit+2.*rad || dot(delta,delta)>6.25*rad*rad){continue;}
  let local=delta/rad;
  let flow=cloudBasis(local*.089+vec3f(.024*phase,.007*phase,-.015*phase));
  let texture=noise(flow)+.50*noise(flow.yzx*2.74)+.22*noise(flow.zxy*6.3);
  let radius=max(0.,length(local)-1.04*texture);
  let edge=smoothstep(-1.,1.,t/rad)*smoothstep(-1.,1.,(limit-t)/rad);
  // Fade by elapsed lifetime. The sampling coordinate f concentrates parcels near the vent.
  let fade=(1.-smoothstep(.25,1.,f*f))*smoothstep(0.,8.,age);
  let mass=dt*.108*fade*edge*pow(.038/rad,1.32);
  let weight=mass*exp(-1.45*radius*radius)*max(0.,1.+2.45*texture);
  lit+=weight*clamp(.71+.38*dot(local,s.sun.xyz)+.55*texture,.15,1.3);
  tau+=weight;
 }
 if(tau<=.0001){return vec4f(0.);}

 let tint=vec3f(.32,.38,.48)*day+cloudLight(3.9,light)*lit/tau;
 // Negative flag doubles as opacity scale. Return colour times opacity.
 let alpha=1.-exp(tau*s.jet.w);
 return vec4f(tint*alpha,alpha);
}

fn cloudWarp(p:vec3f)->vec3f{
 let r=cloudBasis(p);
 return vec3f(noise(r*.047),noise(p.yzx*.061+.341),noise(r.zxy*.073+.587));
}
fn cloudExtinction(p:vec3f,q:f32,warp:vec3f,shift:vec3f)->f32{
   let w=cloudBasis(p-shift+warp*.64);
   // A warped sample can be dense even when the local cell is clear.
   // Fade its weight to zero at the empty-space cutoff to avoid a visible
   // plane through the camera as the ray crosses a grid boundary.
   let detailWeight=.78*smoothstep(.00001,.00025,q);
   let qq=mix(q,volume(p+warp*vec3f(.98,.98,.79)).x,detailWeight);
   let f=noise(w*.48)+.5*noise(cloudBasis(w.zxy)*1.41)+.21*noise(cloudBasis(w.yxz)*4.2);
   let c=max(0.,qq*(.72+f*1.65)-.055+f*.27)*smoothstep(.0004,.026,qq);
   let st=(p-shift)*vec3f(.009,.084,.38);
   let ice=q*clamp(.51+.61*(noise(st)+.38*noise(st*2.27)),.18,.89);
   return mix(c,ice,smoothstep(6.4,8.6,p.z))*27.;
}
// NASA LROC equirectangular map, east positive and centred at longitude zero.
@group(0) @binding(21) var<storage,read> lunarMap:array<u32>;
fn lunarAlbedo(p:vec2i)->f32{
 let offset=u32(clamp(p.y,0,255)*512+(p.x&511));
 return f32((lunarMap[offset>>2u]>>((offset&3u)*8u))&255u)/255.;
}
fn lunarSurface(n:vec3f)->f32{
 let east=cross(s.pole.xyz,s.prime.xyz);
 let lon=atan2(dot(n,east),dot(n,s.prime.xyz));
 let lat=asin(clamp(dot(n,s.pole.xyz),-1.,1.));
 let uv=vec2f(lon,-lat)*(256./3.14159265)+vec2f(255.5,127.5);
 let p=vec2i(floor(uv));let f=fract(uv);
 let a=mix(lunarAlbedo(p),lunarAlbedo(p+vec2i(1,0)),f.x);
 let b=mix(lunarAlbedo(p+vec2i(0,1)),lunarAlbedo(p+vec2i(1,1)),f.x);
 let albedo=mix(a,b,f.y);
 return albedo*albedo;
}
fn moonDisc(d:vec3f)->vec3f{
 let pixel=s.cam.z/s.screen.x;
 let delta=d-s.moon.xyz;
 let limit=10.*s.moon.w+pixel;
 if(dot(delta,delta)>limit*limit || s.lunarSun.w<.0001){return vec3f(0.);}
 // Low-light bloom from the illuminated fraction. The same sky path
 // lets foreground ridges and cloud extinguish the disc and glow together.
 let night=1.-smoothstep(-.08,.15,s.sun.z);
 let tint=mix(vec3f(1.,.49,.21),vec3f(1.,.97,.91),smoothstep(0.,.18,d.z));
 let r=length(delta)/s.moon.w;
 let glow=tint*night*sqrt(s.lunarSun.w)*(.24*exp(-.45*r*r)+.046*exp(-.058*r*r));
 if(length(delta)>s.moon.w+pixel){return glow;}
 // Tangent-plane offsets avoid cancellation in the small angular disc.
 let p=delta/s.moon.w;
 // Subpixel coverage of the limb and terminator together. Softening
 // them separately would leave a bright ring even at new Moon.
 let step=pixel/(4.*s.moon.w);
 let dx=normalize(cross(d,select(vec3f(0.,0.,1.),vec3f(1.,0.,0.),abs(d.z)>.95)));
 let dy=cross(dx,d);
 var radiance=0.;
 for(var i=0;i<16;i++){
  let q=p+step*((f32(i%4)-1.5)*dx+(f32(i/4)-1.5)*dy);
  let r2=dot(q,q);
  if(r2>=1.){continue;}
  let normal=normalize(q-s.moon.xyz*sqrt(1.-r2));
  let incidence=dot(normal,s.lunarSun.xyz);
  if(incidence>0.){radiance+=(.65+.35*incidence)*lunarSurface(normal);}
 }
 return glow+tint*(radiance/16.*mix(1.3,7.,night));
}
// Modest fill on moon-facing slopes. Keep the existing ambient floor and
// suppress the added light under cloud without a second terrain shadow pass.
fn moonlight(hit:vec3f,n:vec3f)->vec3f{
 let night=1.-smoothstep(-.16,-.025,s.sun.z);
 let elevation=smoothstep(0.,.38,s.moon.z);
 var strength=night*elevation*pow(s.lunarSun.w,4.)*max(0.,dot(n,s.moon.xyz));
 if(strength<.0001){return vec3f(0.);}
 if(s.sun.w>0.){
  for(var i=0;i<12;i++){
   let k=f32(i);
   let p=hit+s.moon.xyz*(.15+.36*k+.075*k*k);
   if(p.z>16. || weatherEdge(p)>31.5){break;}
   strength*=exp(-cloud(p)*(.36+.15*k));
  }
 }
 return strength*vec3f(.026,.033,.042);
}
// Common sun path for the terrain and individual crowns.
fn forestSunPath(hit:vec3f,sun:vec3f,extent:f32,low:bool)->vec2f{
    var shade=0.;
    var transmission=1.;
    for(var k=.025;k<14.;k+=select(.027,.06,low)+k*.028){
     let q=hit+sun*k;
     if(q.z>9. || max(abs(q.x),abs(q.y))>extent){break;}
     if(q.z<height(q.xy)-.007){transmission=.025;break;}
    }
    if(s.sun.w>0. && weatherEdge(hit)<51.){
     for(var k=.2;k<19.;k+=.48){
      let sample=hit+sun*k;
      if(weatherEdge(sample)<31.5){shade+=cloud(sample);}
     }
    }
    return vec2f(transmission,shade);
}
// Radius about the antisolar direction, in degrees. Broad RGB responses
// approximate dispersion convolved with the solar disc and pixel footprint.
fn bowSpectrum(angle:f32, centres:vec3f, width:f32)->vec3f{
 let delta=(vec3f(angle)-centres)/width;
 return exp(-.5*delta*delta);
}
// Approximate minimum deviation through 60-degree ice prisms. Evaluate the
// phase once per ray. The cloud march supplies local opacity and shadow.
struct IcePhase { ring:vec3f, dog:vec3f }
fn icePhase(d:vec3f)->IcePhase{
 if((u32(s.options.x)&16u)==0u || s.thermal[0].x>90. || s.sun.w<=0.){return IcePhase();}
 let lunar=s.sun.z<-.06;
 let src=select(s.sun.xyz,s.moon.xyz,lunar);
 let mu=dot(d,src);
 if(src.z<=0. || mu>.945 || mu<.77 || d.z<0.){return IcePhase();}
 let angle=degrees(acos(clamp(mu,-1.,1.)));
 // The red edge is nearest the source. Broaden the outer edge for the
 // range of ray paths through randomly oriented crystals.
 let inner=vec3f(21.55,21.97,22.45);
 let x=(angle-inner)/select(vec3f(.43),vec3f(1.25),vec3f(angle)>inner);
 let band=exp(-x*x);
 let fade=smoothstep(.01,.17,src.z);
 if(lunar){
   let phase=pow(s.lunarSun.w,4.)*fade*(1.-smoothstep(-.17,-.06,s.sun.z));
   // A pale inner rim and a gradual outward falloff in low light.
   let offset=(angle-22.)/select(.85,2.45,angle>22.);
   let pale=mix(vec3f(exp(-offset*offset)),band,.035);
   return IcePhase(pale*phase*.014,vec3f(0.));
 }
 var dog=vec3f(0.);
 // Skew rays through near-horizontal plates have an effective refractive
 // index that increases with solar altitude. Their azimuth moves outwards.
 if(src.z<.82 && abs(d.z-src.z)<.08){
   let cos2=1.-src.z*src.z;
   let n=sqrt((1.31*1.31-src.z*src.z)/cos2);
   let deviation=2.*asin(min(.999,n*.5))-1.04719755;
   let sep=acos(clamp(dot(d.xy,src.xy)*inverseSqrt(max(.001,(1.-d.z*d.z)*cos2)),-1.,1.));
   let dx=degrees(sep-deviation)*sqrt(cos2);
   let dy=degrees(d.z-src.z)/sqrt(cos2);
   let tint=mix(vec3f(1.,.33,.095),vec3f(.76,.91,1.),smoothstep(-.35,1.15,dx));
   dog=tint*exp(-pow(abs(dy)/1.36,2.)-pow(abs(dx)/select(.64,2.7,dx>0.),2.))
       *(1.-smoothstep(.38,.82,src.z))*fade;
 }
 return IcePhase(band*fade*1.24,dog);
}
fn coldCloud(z:f32)->f32{
 let h=clamp(z,0.,14.99);
 let i=u32(h);
 let t=mix(s.thermal[i/4u][i%4u],s.thermal[(i+1u)/4u][(i+1u)%4u],fract(h));
 return 1.-smoothstep(-25.,-7.,t);
}
fn moonTransmission(p:vec3f)->f32{
   // Follow the actual moonbeam only for cold cloud on the ring.
   var optical=0.;
   var prev=0.;
   for(var r=.1;r<30.;r=r*1.7+.12){
     let pt=p+s.moon.xyz*r;
     if(pt.z>16. || weatherEdge(pt)>31.){break;}
     optical+=cloud(pt)*(r-prev)*9.;
     if(optical>6.){return 0.;}
     prev=r;
   }
   return exp(-optical);
 }
fn iceScatter(phase:IcePhase,p:vec3f,depth:f32,direct:vec3f)->vec3f{
 let h=clamp(p.z,0.,14.99);
 let i=u32(h);
 let t=mix(s.thermal[i/4u][i%4u],s.thermal[(i+1u)/4u][(i+1u)%4u],fract(h));
 let ice=1.-smoothstep(-25.,-7.,t);
 let plate=smoothstep(-40.,-16.,t)*(1.-smoothstep(-14.,-7.,t));
 return (phase.ring*ice+phase.dog*plate*6.)*direct*exp(-1.5*depth);
}
fn rainbowPhase(d:vec3f,sun:vec3f)->vec3f{
 let ca=-dot(d,sun);
 if((s.options.x%4.)<1.5 || sun.z<=0. || ca<.55){return vec3f(0.);}
 let angle=degrees(acos(clamp(ca,-1.,1.)));
 let blur=min(.65,degrees(s.cam.z/s.screen.x)*.45);
 let primary=bowSpectrum(angle,vec3f(42.0,41.22,40.38),.39+blur);
 let secondary=bowSpectrum(angle,vec3f(50.95,52.20,53.50),.68+blur);
 // The inner glow and Alexander's band modify only sunlit rain.
 let inside=1.-smoothstep(39.,42.,angle);
 let band=smoothstep(42.,43.,angle)*(1.-smoothstep(50.,51.,angle));
 return (primary*1.1+secondary*.235+vec3f(.088*inside-.068*band))*smoothstep(0.,.06,sun.z);
}
// Probe along the solar beam from the drops, not from the observer.
// Reuse each estimate over a short stretch of the viewing ray.
fn mistPhase(c:f32)->vec3f{
 if(c<.68){return vec3f(0.);}
 let a=degrees(acos(min(c,1.)));
 if(a>7. && a<30.){return vec3f(0.);}
 let f=select(a*4.,a-1.,a>7.);
 switch(u32(f)){
  case 0:{return mix(vec3f(0.5259,0.4881,0.4755),vec3f(0.4804,0.4352,0.4104),fract(f));}
  case 1:{return mix(vec3f(0.4804,0.4352,0.4104),vec3f(0.3782,0.3266,0.2908),fract(f));}
  case 2:{return mix(vec3f(0.3782,0.3266,0.2908),vec3f(0.2699,0.2377,0.2242),fract(f));}
  case 3:{return mix(vec3f(0.2699,0.2377,0.2242),vec3f(0.2103,0.2305,0.2651),fract(f));}
  case 4:{return mix(vec3f(0.2103,0.2305,0.2651),vec3f(0.2256,0.3052,0.3611),fract(f));}
  case 5:{return mix(vec3f(0.2256,0.3052,0.3611),vec3f(0.3002,0.4025,0.4084),fract(f));}
  case 6:{return mix(vec3f(0.3002,0.4025,0.4084),vec3f(0.3875,0.4484,0.3504),fract(f));}
  case 7:{return mix(vec3f(0.3875,0.4484,0.3504),vec3f(0.4362,0.4054,0.2198),fract(f));}
  case 8:{return mix(vec3f(0.4362,0.4054,0.2198),vec3f(0.4169,0.2922,0.0970),fract(f));}
  case 9:{return mix(vec3f(0.4169,0.2922,0.0970),vec3f(0.3339,0.1635,0.0381),fract(f));}
  case 10:{return mix(vec3f(0.3339,0.1635,0.0381),vec3f(0.2187,0.0711,0.0408),fract(f));}
  case 11:{return mix(vec3f(0.2187,0.0711,0.0408),vec3f(0.1119,0.0353,0.0657),fract(f));}
  case 12:{return mix(vec3f(0.1119,0.0353,0.0657),vec3f(0.0429,0.0434,0.0768),fract(f));}
  case 13:{return mix(vec3f(0.0429,0.0434,0.0768),vec3f(0.0203,0.0672,0.0646),fract(f));}
  case 14:{return mix(vec3f(0.0203,0.0672,0.0646),vec3f(0.0330,0.0830,0.0408),fract(f));}
  case 15:{return mix(vec3f(0.0330,0.0830,0.0408),vec3f(0.0597,0.0816,0.0202),fract(f));}
  case 16:{return mix(vec3f(0.0597,0.0816,0.0202),vec3f(0.0810,0.0667,0.0094),fract(f));}
  case 17:{return mix(vec3f(0.0810,0.0667,0.0094),vec3f(0.0863,0.0466,0.0059),fract(f));}
  case 18:{return mix(vec3f(0.0863,0.0466,0.0059),vec3f(0.0752,0.0289,0.0050),fract(f));}
  case 19:{return mix(vec3f(0.0752,0.0289,0.0050),vec3f(0.0547,0.0170,0.0045),fract(f));}
  case 20:{return mix(vec3f(0.0547,0.0170,0.0045),vec3f(0.0335,0.0115,0.0038),fract(f));}
  case 21:{return mix(vec3f(0.0335,0.0115,0.0038),vec3f(0.0182,0.0107,0.0027),fract(f));}
  case 22:{return mix(vec3f(0.0182,0.0107,0.0027),vec3f(0.0111,0.0122,0.0002),fract(f));}
  case 23:{return mix(vec3f(0.0111,0.0122,0.0002),vec3f(0.0104,0.0135,0.0000),fract(f));}
  case 24:{return mix(vec3f(0.0104,0.0135,0.0000),vec3f(0.0123,0.0127,0.0000),fract(f));}
  case 25:{return mix(vec3f(0.0123,0.0127,0.0000),vec3f(0.0132,0.0092,0.0000),fract(f));}
  case 26:{return mix(vec3f(0.0132,0.0092,0.0000),vec3f(0.0116,0.0037,0.0000),fract(f));}
  case 27:{return mix(vec3f(0.0116,0.0037,0.0000),vec3f(0.0078,0.0000,0.0000),fract(f));}
  case 28:{return mix(vec3f(0.0078,0.0000,0.0000),vec3f(0.0035,0.0000,0.0000),fract(f));}
  case 29:{return mix(vec3f(0.0036,0.0176,0.0566),vec3f(0.0000,0.0000,0.0043),fract(f));}
  case 30:{return mix(vec3f(0.0000,0.0000,0.0043),vec3f(0.0000,0.0000,0.0000),fract(f));}
  case 31:{return mix(vec3f(0.0000,0.0000,0.0000),vec3f(0.0291,0.0000,0.0000),fract(f));}
  case 32:{return mix(vec3f(0.0291,0.0000,0.0000),vec3f(0.0910,0.0761,0.0614),fract(f));}
  case 33:{return mix(vec3f(0.0910,0.0761,0.0614),vec3f(0.1855,0.1646,0.1735),fract(f));}
  case 34:{return mix(vec3f(0.1855,0.1646,0.1735),vec3f(0.2674,0.2629,0.2770),fract(f));}
  case 35:{return mix(vec3f(0.2674,0.2629,0.2770),vec3f(0.3081,0.3216,0.3533),fract(f));}
  case 36:{return mix(vec3f(0.3081,0.3216,0.3533),vec3f(0.3180,0.3343,0.3466),fract(f));}
  case 37:{return mix(vec3f(0.3180,0.3343,0.3466),vec3f(0.2927,0.2992,0.2989),fract(f));}
  case 38:{return mix(vec3f(0.2927,0.2992,0.2989),vec3f(0.2538,0.2361,0.2091),fract(f));}
  case 39:{return mix(vec3f(0.2538,0.2361,0.2091),vec3f(0.1891,0.1554,0.1054),fract(f));}
  case 40:{return mix(vec3f(0.1891,0.1554,0.1054),vec3f(0.1047,0.0792,0.0231),fract(f));}
  case 41:{return mix(vec3f(0.1047,0.0792,0.0231),vec3f(0.0359,0.0000,0.0000),fract(f));}
  case 42:{return mix(vec3f(0.0359,0.0000,0.0000),vec3f(0.0000,0.0000,0.0000),fract(f));}
  case 43:{return mix(vec3f(0.0000,0.0000,0.0000),vec3f(0.0000,0.0000,0.0000),fract(f));}
  case 44:{return mix(vec3f(0.0000,0.0000,0.0000),vec3f(0.0000,0.0000,0.0000),fract(f));}
  case 45:{return mix(vec3f(0.0000,0.0000,0.0000),vec3f(0.0000,0.0000,0.0000),fract(f));}
  case 46:{return mix(vec3f(0.0000,0.0000,0.0000),vec3f(0.0000,0.0000,0.0000),fract(f));}
  default:{return vec3f(0.);}
 }
}
fn humanShade(delta:vec3f,sun:vec3f)->f32{
 let side=normalize(vec3f(-sun.y,sun.x,0.));
 let up=cross(sun,side);
 let m=1000.*length(delta);
 let xy=vec2f(abs(dot(delta,side)),dot(delta,up))*1000.;
 let y=xy.y/max(.1,up.z);
 let head=length(vec2f(xy.x,y+.035))-.132;
 let torso=length(vec2f(xy.x,y+clamp(-y,.39,.89)))-.226;
 let arms=length(vec2f(xy.x-.245,y+clamp(-y,.32,.94)))-.074;
 let legs=length(vec2f(xy.x-.11,y+clamp(-y,.98,1.88)))-.096;
 let pen=.035+.00465*m;
 let shape=min(min(head,torso),min(arms,legs));
 return (1.-smoothstep(-pen,pen,shape))*(1.-smoothstep(12.,72.,m));
}

fn bowSun(p:vec3f,sun:vec3f)->f32{
 var depth=0.;
 var clear=1.;
 var last=0.;
 for(var k=.12;k<27.;k=k*1.44+.14){
  let pt=p+sun*k;
  if(pt.z>16. || weatherEdge(pt)>31.5){break;}
  if(pt.z<4.9){clear=min(clear,ridgeClearance(pt));}
  depth+=cloud(pt)*(k-last)*9.;
  if(depth>6. || clear<.01){return 0.;}
  last=k;
 }
 return clear*exp(-depth);
}
@fragment fn fs(@builtin(position) pix:vec4f)->@location(0) vec4f{
 let uv=(pix.xy-.5*s.screen.xy)/s.screen.x*s.cam.z;
 let dir=vec2f(cos(s.cam.x),sin(s.cam.x));
 let d=normalize(vec3f(dir*(cos(s.cam.y)+uv.y*sin(s.cam.y))+vec2f(dir.y,-dir.x)*uv.x,sin(s.cam.y)-uv.y*cos(s.cam.y)));
 let eye=vec3f(s.flight.xy,eyeHeight+s.screen.w);
 let sun=s.sun.xyz;
 // Diffuse twilight increases rapidly through civil dawn. Use a smooth
 // exposure envelope driven by solar elevation, independent of framing.
 // These are relative display levels, not calibrated illuminance in lux.
 let adapt=smoothstep(-.155,-.048,sun.z)*(1.-smoothstep(-.015,.12,sun.z));
 let day=.065+.935*smoothstep(-.105,.135,sun.z)+.25*adapt;
 let warm=exp(-max(0.,sun.z)*6.);
 let light=mix(vec3f(1.,.976,.92),vec3f(1.35,.57,.23),warm)*smoothstep(-.035,.16,sun.z);
 let mu=max(0.,dot(sun,d));
 let low=s.cam.w>0.;
 // Above the boundary layer the blue deepens closer to the horizon.
 let highClear=smoothstep(.5,3.5,eye.z)*(1.-smoothstep(.02,.10,hazeExt(eye.z,warm)))*smoothstep(.03,.22,sun.z);
 var bg=sky(d,day,warm,false,max(0.,d.z)*(1.+.85*highClear),eye.z)+moonDisc(d);
 // The spectral beam already includes the full aerosol and molecular path.
 // Only solid surfaces, spray and forecast hydrometeors should mask it again.
 var disc=s.aerosol.w*solarDisc(d);
 var cloudPath=0.;
 // Skip empty space above the forecast when looking down from high altitude.
 var entry=0.;
 if(eye.z>16. && d.z<0.){entry=(eye.z-16.)/(-d.z);}
 let airEnd=entry+30.;
 var stop=airEnd;
 var hitTerrain=false;
 var sampledAt=-1.;
 var solarPath=vec2f(1.,0.);
 var city=vec4f(0.);
 var coverage=1.;
 var roofShare=1.;
 if(textureDimensions(buildings).x>u32(s.screen.x)){
   // Resolve geometry before weather. Never average encoded leaf channels
   // or signed roof/wall distances. Preserve uncovered ground at edges.
   let corner=vec2i(pix.xy)*2;
   var sum=vec3f(0.);var nearest=1e6;var walls=0.;var roofs=0.;
   var foliage=vec4f(0.);var leaves=0.;
   for(var i=0;i<4;i++){
     let q=textureLoad(buildings,corner+vec2i(i%2,i/2),0);
     if(q.r<0.){foliage=q;leaves+=1.;}
     else if(q.w!=0.){
       sum+=q.rgb;nearest=min(nearest,abs(q.w));
       if(q.w<0.){roofs+=1.;}else{walls+=1.;}
     }
   }
   let hits=walls+roofs;
   if(hits>0. && hits>=leaves){
     city=vec4f(sum/hits,select(nearest,-nearest,roofs>0.));
     roofShare=roofs/hits;coverage=hits*.25;
   }else{city=foliage;coverage=leaves*.25;}
 }else if(textureDimensions(buildings).x>1u){city=textureLoad(buildings,vec2i(pix.xy),0);}
 let deck=city.r<0. && city.g<0.;
 let tree=city.r<0. && !deck;
 let opaqueCrown=coverage==1. && tree && city.w>0. && city.w<=.33;

 var surface=0.;
 var seaLight=max(0.,sun.z);
 var t=entry+.003;
 var last=entry;
 // On an upward ray the valley floor can be hundreds of metres below
 // a narrow crest. A gap-based stride alone can leap across the ridge.
 var prevGap=0.;
 let cliff=d.z>.18 && s.localSnow.y>eye.z+.15;
 let cliffRange=select(0.,min(5.,(s.localSnow.y-eye.z)/max(.18,d.z)),cliff);
 let radius=horizonRange();
 let extent=select(radius,182.,radius>100.);
 // Grazing rays over valleys and lakes must be able to reach the far shore.
 for(var i=0;i<1600;i++){
  let p=eye+t*d;
  if(max(abs(p.x),abs(p.y))>extent || t-entry>radius || (p.z+dot(t*d.xy,t*d.xy)/12742.>s.ceiling.x && d.z>=0.)){break;}
  let gap=p.z-height(p.xy)+dot(t*d.xy,t*d.xy)/12742.;
  if(gap<0.){
   for(var j=0;j<7;j++){
    let mid=(last+t)*.5;
    let a=eye+d*mid;
    if(a.z<height(a.xy)-dot(mid*d.xy,mid*d.xy)/12742.){t=mid;}else{last=mid;}
   }
   stop=t;
   hitTerrain=true;
   // Restore physical altitude on the curved surface for snow and shadows.
   let point=eye+d*t;
   let hit=vec3f(point.xy,height(point.xy));
   let x=hit.xy;
   // Imagery may end offshore in opaque white pixels. Use the same water
   // as the horizon on flat sea-level DEM samples, including near the eye.
   // Limit the mask to sea level so inland depressions retain their imagery.
   let shore=1.-smoothstep(.00015,.00065,abs(hit.z));
   let delta=mix(.005,.016,smoothstep(.25,2.,t))+.06*smoothstep(16.,18.,max(abs(x.x-s.region.x),abs(x.y-s.region.y)));
   let e=vec2f(delta,0.);
   let n=normalize(vec3f(relief(x-e)-relief(x+e),relief(x-e.yx)-relief(x+e.yx),2.*delta));
   surface=shore*smoothstep(.985,.9999,n.z);
   // Alpine slopes can see the solar disc below the horizontal. Trace
   // shadows for the entire direct-light interval, including that part of
   // twilight. Switching them on at zero elevation flashes whole valleys.
   let altitude=max(0.,hit.z);
   let dip=sqrt(altitude*(12742.+altitude))/(6371.+altitude);
   let visible=smoothstep(-.00465,.00465,sun.z+dip);
   var bright=max(0.,dot(n,sun))*visible;
   var shade=0.;
   if(bright>0. && light.x>0.){
    if(!opaqueCrown || city.w>=t){
      solarPath=forestSunPath(hit,sun,extent,low);
      bright*=solarPath.x;
      shade=solarPath.y;
      sampledAt=t;
    }
    // The city shadow atlas is available only above the horizontal.
    let receiver=vec3f(hit.xy-eye.xy,hit.z);
    var cityVisibility=citySun(receiver,n);
    if(grove.centre.z!=0. && t<1.2){
      // Match the near cascade blend. Sample the canopy towards the sun
      // for continuous shade in gaps beyond the detailed shadow pass.
      let local=sunClip(receiver,true);
      let fade=smoothstep(.74,.99,max(abs(local.x),abs(local.y)));
      let wood=stand(x);
      let reach=.009/max(.22,sun.z);
      let upstream=stand(x+sun.xy*reach);
      let cover=mix(wood.y,upstream.y,.58);
      let canopyShade=.76*cover*(1.-smoothstep(.35,1.2,t));
      let diffuse=.78*smoothstep(.16,.72,cover)*smoothstep(.025,.095,t);
      cityVisibility=mix(cityVisibility,1.-canopyShade,diffuse*(1.-fade));
      cityVisibility*=1.-fade*canopyShade;
    }
    bright*=mix(1.,cityVisibility,smoothstep(0.,.0093,sun.z));
    // Do not project the last forecast cell over distant ranges.

   }
   seaLight=mix(bright*exp(-shade*10.),seaLight,smoothstep(.25,.7,t/60.));
   let rough=noise(hit*1.8)+.46*noise(hit*7.)+.17*noise(hit*24.);
   let rock=mix(vec3f(.066,.078,.062),vec3f(.22,.20,.18),smoothstep(2.,2.6,hit.z+rough*.25));
   let cover=snow(hit);
   var albedo=mix(rock*(.88+.63*rough),vec3f(.86,.91,.94)*(.93+.12*rough),.92*cover*retention(n));
   let lake=lakeCoverage(x);
   let lakeColour=vec3f(.015,.055,.088);
   albedo=mix(albedo,lakeColour,lake);
   if(s.geo.z>0.){
     let photographed=photograph(x,stop,n,cover*(1.-lake),albedo);
     // Retain nearby boats and shoreline detail, soften distant tile seams.
     albedo=mix(photographed,albedo,lake*.85*smoothstep(.6,2.3,stop));
   }
   albedo=forestColour(x,stop,albedo,max(cover,lake));
   let directSun=bright*exp(-shade*10.);
   bg=albedo*(day*skylight(hit,directSun)*(.38+.72*n.z)+light*directSun*1.42+moonlight(hit,n));
   break;
  }
  var stride=clamp(gap*.35,min(.28,select(.003,.007,low)+.0036*t),select(.29,.010+.0036*t,t<cliffRange));
  // Estimate uphill gradient along this ray, removing the camera slope.
  // Limit steps near low coastal crags and when approaching steep faces.
  if(t<5. && gap<.32){
    // Only guard against unseen narrow rocks when zoomed in.
    let steep=prevGap-gap>(.55-d.z)*(t-last);
    if(steep || t<cliffRange){
      stride=min(stride,max(.00045+.00085*t,gap*.082));
    } else if(s.cam.z<1.15 && t<1.1 && gap<.11 && d.z>-.6){
      stride=min(stride,.006);
    }
  }
  prevGap=gap;
  last=t;
  t+=stride;
 }
 // The planet continues behind the DEM even where the last sample is
 // land. Only tint the distant surface with the edge elevation. A binary
 // land/sea visibility test cuts vertical slots of sky into the horizon.
 var landTint=0.;
 if(!hitTerrain && d.z<0.){
  let sea=seaDistance(eye.z,d.z);
  if(sea>0.){
   let reach=horizonRange();
   let limits=(vec2f(reach)-sign(d.xy)*eye.xy)/max(abs(d.xy),vec2f(.000001));
   let edge=eye.xy+d.xy*min(min(limits.x,limits.y),reach);
   stop=sea;
   surface=1.;
   landTint=smoothstep(0.,.15,regional(edge));
  }
 }
 if(surface>0.){
  var water=day*vec3f(.015,.036,.057)+light*seaLight*vec3f(.014,.026,.032);
  let pos=eye.xy+d.xy*stop;
  // Beyond the terrain, carry the edge tint into the existing horizon
  // haze instead of drawing an artificial ice boundary at the grid edge.
  let ice=seaIce(pos*(192./max(192.,max(abs(pos.x),abs(pos.y)))));
  if(ice>0.){
   let white=vec3f(.72,.84,.89)*(1.+.12*noise(vec3f(pos*1.8,0.)));
   water=mix(water,white*(day*vec3f(.20,.29,.45)+light*seaLight*1.42),ice*.92);
  }
  let land=day*vec3f(.028,.038,.043)+light*max(0.,sun.z)*vec3f(.045,.052,.039);
  bg=mix(bg,mix(water,land,landTint),surface);
 }
 // March distance is capped at 30 km or reset when haze is disabled.
 // Track the actual visible sky separately, including subpixel geometry.
 var skyShare=select(1.,0.,hitTerrain || surface>0.);
 disc*=skyShare;
 // Draw only a city surface that is closer than the terrain. The volume
 // march then integrates the same haze, clouds and precipitation up to it.
 if(textureDimensions(buildings).x>1u){
  if(deck && city.w<stop){
    let root=eye+d*city.w;
    let packed=pack2x16float(vec2f(-city.b,0.))-1024u;
    let asphalt=vec3f(-city.rg-.001,f32(packed&127u)/127.);
    var direct=f32(packed>>7u)/127.;
    if(direct>0. && light.x>0.){
      if(abs(sampledAt-city.w)>.035){solarPath=forestSunPath(root,sun,extent,low);}
      direct*=solarPath.x*exp(-solarPath.y*10.);
    }
    let diffuse=day*skylight(root,direct)*1.1;
    city=vec4f(asphalt*(diffuse+light*direct*1.42+moonlight(root,vec3f(0.,0.,1.))),city.w);
  }
  if(tree && city.w<stop){
    city.r=-city.r-.001;
    let root=eye+d*city.w;
    var base=vec3f(.07,.127,.043);
    if(s.geo.z>0.){base=photograph(root.xy,city.w,vec3f(0.,0.,1.),0.,base);}
    let tint=crownTone(base)/vec3f(.103,.17,.055);
    if(city.b<0.){
      let packed=pack2x16float(vec2f(-city.b,0.))-1024u;
      let albedo=vec3f(city.rg,f32(packed&127u)/508.)*tint;
      var direct=f32(packed>>7u)/127.;
      if(direct>0. && light.x>0.){
        // During the canopy fade reuse nearby ground samples only.
        if(abs(sampledAt-city.w)>.035){solarPath=forestSunPath(root,sun,extent,low);}
        direct*=solarPath.x*exp(-solarPath.y*10.);
      }
      let diffuse=day*skylight(root,direct)*.94;
      city=vec4f(albedo*(diffuse+light*direct*1.42),city.w);
    }else{city=vec4f(city.rgb*tint,city.w);}
  }
  // Negative distance marks a streamed roof. Reproject the aerial
  // texture at the roof intersection and retain some neutral material
  // for registration errors, especially near tall buildings.
  if(city.w!=0. && abs(city.w)<stop){
   let behind=bg;let behindDisc=disc;let behindSurface=surface;
   let blendTree=select(1.,1.-smoothstep(.33,.81,city.w),tree);
   skyShare*=1.-blendTree*coverage;
   disc*=1.-blendTree;bg=mix(bg,city.xyz,blendTree);stop=mix(stop,abs(city.w),blendTree);surface*=1.-blendTree;
   if(city.w<0. && s.geo.z>0.){
    let roofPoint=eye+d*stop;
    let roof=photograph(roofPoint.xy,stop,vec3f(0.,0.,1.),snow(roofPoint),vec3f(.24));
    let roofSun=citySun(vec3f(roofPoint.xy-eye.xy,roofPoint.z),vec3f(0.,0.,1.));
    let lighting=day*vec3f(.20,.28,.44)+light*max(0.,sun.z)*1.42*roofSun;
    bg=mix(bg,roof*lighting,.76*roofShare);
   }
   bg=mix(behind,bg,coverage);
   disc=mix(behindDisc,disc,coverage);surface=mix(behindSurface,surface,coverage);
  }
 }
 if(s.jet.w>0.){
  let water=fountain(eye,d,stop*1000.);
  let white=vec3f(.71,.81,.94)*day+light*.43;
  bg=mix(bg,white,water.x);disc*=1.-water.x;skyShare*=1.-water.x;
  stop=mix(stop,water.y*.001,water.x);
 }
 var plume=vec4f(0.);
 var plumeDist=0.;
 if(s.jet.w<0. && s.sun.w>0.){
  let limit=select(180.,stop,hitTerrain || surface>0. || stop!=airEnd);
  plume=erebus(eye,d,limit,day,light);
  plumeDist=dot(s.jet.xyz-eye,d);
  disc*=1.-plume.w;skyShare*=1.-plume.w;
 }
 let haze=sky(d,day,warm,true,.055,eye.z);
 // Clear air already scatters the adapted horizon colour. Keep the extra
 // twilight exposure for cloud and precipitation alone.
 let weatherExposure=1.+(2.6-1.85*adapt)*(1.-smoothstep(-.1,.04,sun.z));
 // Keep the forecast march within its original 30 km volume. Beyond it
 // attenuate distant terrain with clear-air haze only.
 if(stop>airEnd && s.hideHaze==0.){
  let meanZ=eye.z+d.z*(airEnd+stop)*.5;
  var density=hazeExt(meanZ,warm);
  if(surface>0. || hitTerrain){
   // The sphere falls below the local tangent plane. Evaluate the haze
   // above that surface, especially for long, grazing lines of sight.
   var sum=0.;
   for(var j=0;j<6;j++){
    let r=mix(airEnd,stop,(f32(j)+.5)/6.);
    let z=eye.z+d.z*r+dot(d.xy,d.xy)*r*r/12742.;
    sum+=hazeExt(max(0.,z),warm);
   }
   density=sum/6.;
  }
  bg=mix(haze,bg,exp(-density*(stop-airEnd)));
  if(surface>0.){
   // Let the distant surface approach the horizon colour without
   // reflecting the solar disc or drawing a hard line at tangency.
   let limb=sqrt(max(0.,eye.z*(12742.+eye.z)));
   let distantHaze=sky(d,day,warm,true,0.,eye.z);
   bg=mix(bg,distantHaze,surface*.9*smoothstep(.35,1.,stop/max(.001,limb))*smoothstep(30.,85.,stop));
  }
 }
 // Keep the weather volume bounded even with clear-air scattering off.
 stop=min(stop,airEnd);
 if(s.hideHaze>0. && s.sun.w==0.){stop=0.;}
 var col=vec3f(0.);var tr=1.;let flags=u32(s.options.x);

 let optics=(flags&4u)!=0u && s.thermal[0].x<90. && s.sun.w>0. && sun.z>.005;
 let caFog=-dot(d,sun);
 let groundMist=f32(flags>>5u)/31.;
 let person=optics && (flags&8u)!=0u && caFog>.95;
 var haloFog=vec3f(0.);
 if(optics){haloFog=mistPhase(caFog);}
 var dist=entry+.03; if(groundMist>0. && optics){dist=entry+mix(.03,.002,groundMist);}
 let iceOptics=icePhase(d);
 let lunarRing=s.sun.z<-.06 && iceOptics.ring.x>.00008;
 var sheet=vec3f(0.);
 // Horizontal tangent to the ring. Sample the forecast sheet without
 // procedural billows, retaining real breaks and foreground attenuation.
 let tangent=cross(d,s.moon.xyz)*.17;
 let bow=rainbowPhase(d,sun);
 let bowActive=any(bow!=vec3f(0.));
 var nextBeam=0.;
 var beamVisibility=0.;
 let twilightAir=sun.z>-.1 && sun.z<.34;
 var lowOpacity=0.;
 // Sample the entire interval. Restricting jitter to the middle third
 // leaves coherent gaps where shallow cloud crosses the view ray.
 let jitter=fract(52.982*fract(dot(pix.xy,vec2f(.06711056,.00583715))));
 for(var i=0;i<440;i++){
  if(dist>=stop || (tr<.006 && (disc==0. || cloudPath>10.))){break;}
  if(plume.w>0. && dist>=plumeDist){
   col+=tr*plume.xyz*weatherExposure;
   tr*=1.-plume.w;
   plume=vec4f(0.);
  }
  // Resolve nearby cloud edges at 9–36 m, reverting to normal spacing
  // after one kilometre. Keep the faster flight preview bounded too.
  let spacing=min(.185,min(.009+dist*.027,.029+dist*.007));
  let step=min(stop-dist,select(spacing*select(1.,2.3,low),.004,dist<.05 && groundMist>0. && optics));
  let p=eye+d*(dist+step*jitter);
  if(p.z>16. || (s.sun.w>0. && weatherEdge(p)>31.5)){break;}
  let sampleAir=volume(p);let q=sampleAir.x;
  if(lunarRing && p.z>1. && q>.00001){
    let cold=coldCloud(p.z);
    if(cold>.0){
      let side=tangent*dist;
      let neighbours=.5*(volume(p-side).x+volume(p+side).x);
      let tau=9.*step*min(.09,mix(q,neighbours,.55))*cold;
      sheet+=tau*vec3f(1.,dist,tr);
    }
  }
  var ext=0.;var scatter=vec3f(0.);
  if(q>.00001){
   let warp=cloudWarp(p);
   let shift=drift(p.z);
   ext=cloudExtinction(p,q,warp,shift);
   if(dist<.12 && groundMist>0. && optics){
     let fraction=groundMist*(1.-coldCloud(p.z))*(1.-smoothstep(.025,.12,dist));
     ext=mix(ext,176.47*q,fraction);
   }
   if(ext>.0002){
    var depth=0.;var above=0.;var ds=.075;
    let grazing=s.options.y*(1.-smoothstep(.02,.12,sun.z));
    var clearance=1.;
    for(var k=0;k<7;k++){
     let pt=p+sun*ds;
     let oc=cloud(pt);
     if(grazing>0. && pt.z<4.9 && k>=3){
      clearance=min(clearance,ridgeClearance(pt));
     }
     let detail=noise(cloudBasis(pt-shift+warp*.64)*.48);
     depth+=mix(max(0.,oc*(.78+detail*1.3)-.033+.21*detail),oc*.51,smoothstep(6.4,8.6,pt.z))*ds*9.;
     above+=cloud(p+vec3f(0,0,ds))*ds*5.;
     ds*=1.91;
    }
    if(!low && sun.z>.02 && depth<6.){
     for(var k=max(6.,(7.5-p.z)/sun.z);k<29.;k+=1.75){
      let a=p+sun*k;
      if(a.z>16. || weatherEdge(a)>31.){break;}
      depth+=cloud(a)*12.*(1.-grazing)*smoothstep(7.5,8.5,a.z);
     }
    }
    // At twilight, check for intervening cloud even along descending rays.
    let direct=cloudLight(p.z,light);
    if(grazing>0. && depth<6. && direct.x>.001){
     for(var k=6.;k<29.;k+=3.5){
      let a=p+sun*k;
      if(a.z>16. || weatherEdge(a)>31.){break;}
      if(a.z<4.9){clearance=min(clearance,ridgeClearance(a));}
      depth+=cloud(a)*3.5*grazing;
     }
    }
    let rim=exp(-depth*1.5);
    scatter=day*(vec3f(.057,.076,.11)+vec3f(.195,.225,.27)*exp(-above*.68))
      +direct*mix(1.,clearance,grazing)*((.62+.61*pow(mu,12.))*rim+.41*exp(-depth*.18)+pow(mu,100.)*2.*rim);
    if(optics && caFog>.68){
     let beam=rim*clearance*(1.-coldCloud(p.z));
     scatter+=haloFog*direct*beam;
     if(person && dist<.15){scatter*=1.-.62*beam*humanShade(p-eye,sun);}
    }
    if(s.sun.z>=-.06 && any(iceOptics.ring+iceOptics.dog>vec3f(.0001)) && p.z>1.){
     scatter+=iceScatter(iceOptics,p,depth,direct);
    }
   }
  }
  let fog=select(hazeExt(p.z+dot(d.xy,d.xy)*dist*dist/12742.,warm),0.,s.hideHaze>0.);
  // Approximate scattering by falling snow in g/m3, integrated over distance in km.
  var snowExt=sampleAir.y*s.screen.z*3.0;
  if(s.localSnow.x>0. && dist<2.4){
    let falloff=max(0.,1.-dist*.41666667);
    snowExt+=s.localSnow.x*falloff*falloff;
  }
  let snowLight=day*vec3f(.37,.43,.52)+light*.18;
  let rainExt=rainExtinction(p);
  let rainLight=day*vec3f(.24,.29,.35)+light*.12;
  var dropLight=rainLight;
  if(bowActive && rainExt>.0005){
   if(dist>=nextBeam){
    beamVisibility=bowSun(p,sun);
    nextBeam=dist+select(.32,.65,low);
   }
   dropLight=max(vec3f(0.),rainLight+bow*light*beamVisibility);
  }
  let total=ext+fog+snowExt+rainExt;
  // Without haze a cloud-free sample has no extinction.
  if(total<=0.){dist+=step;continue;}
  cloudPath+=(ext+snowExt+rainExt)*step;
  let op=1.-exp(-total*step);
  col+=tr*op*(fog*haze+weatherExposure*(ext*scatter+snowExt*snowLight+rainExt*dropLight))/total;
  // Weight the visible part of the low atmosphere, including mist.
  if(twilightAir){lowOpacity+=tr*op*(1.-smoothstep(1.2,3.,p.z-eyeHeight));}
  tr*=1.-op;
  dist+=step;
 }
 // One beam estimate per sightline at the cold layer's optical centroid.
 // Thin sheets saturate gently. Thick cloud masks the halo.
 if(lunarRing && sheet.x>.0001){
   let source=eye+d*(sheet.y/sheet.x);
   let visible=sheet.z/sheet.x;
   let strength=(1.-exp(-3.*sheet.x))*exp(-.47*sheet.x);
   col+=iceOptics.ring*weatherExposure*strength*visible*moonTransmission(source);
 }
 // Reduce cool lavender in dense overcast around twilight. Work on the
 // accumulated air only, preserving direct light, warm sunsets and terrain.
 if(lowOpacity>.08){
   let grey=dot(col,vec3f(.2126,.7152,.0722));
   let cool=1.-smoothstep(.02,.22,(col.r-col.b)/max(.001,grey));
   let twilight=smoothstep(-.10,-.025,sun.z)*(1.-smoothstep(.18,.34,sun.z));
   col=mix(col,vec3f(grey),.62*cool*twilight*smoothstep(.08,.7,lowOpacity));
 }
 if(plume.w>0.){
  let extra=max(0.,plumeDist-airEnd);
  let visibility=select(exp(-extra*hazeExt(3.9,warm)),1.,s.hideHaze>0.);
  let colour=mix(haze*plume.w,plume.xyz*weatherExposure,visibility);
  bg=colour+(1.-plume.w)*bg;
 }
 // Diffuse lunar aureole. Apply the full-resolution sky fraction after
 // upsampling the weather so a neighbouring sky ray cannot light a ridge.
 if((u32(s.options.x)&16u)!=0u && skyShare>0. && s.sun.z<-.06 && s.thermal[0].x<90. && s.moon.z>0. && d.z>0.){
   let a=max(0.,1.-dot(d,s.moon.xyz));
   let aureole=.107*exp(-840.*a)+.023*exp(-105.*a);
   let veil=.48+.52*(1.-exp(-3.*cloudPath));
   col+=vec3f(1.,.98,.94)*aureole*veil*skyShare*tr*pow(s.lunarSun.w,3.)*
       (1.-smoothstep(-.17,-.06,s.sun.z))*smoothstep(0.,.13,s.moon.z);
 }
 // Lift midtones before the filmic shoulder so illuminated clouds keep detail.
 col=pow(max(vec3f(0.),(col+tr*bg+disc*100.*s.solarBeam.rgb*exp(-cloudPath))*(1.04-.125*dot(uv,uv))),vec3f(1.13-.24*adapt));
 col=col*(1.+col*.16)/(1.+col*.89);
 return vec4f(pow(clamp(col,vec3f(0.),vec3f(1.)),vec3f(.4545)),1.);
}

struct Grove { centre:vec4f, axes:vec4f }
@group(0) @binding(22) var canopyMap:texture_2d<f32>;
@group(0) @binding(23) var<uniform> grove:Grove;
fn stand(p:vec2f)->vec2f{
 let q=p-s.flight.xy;
 if(grove.centre.z==0. || dot(q,q)>121.){return vec2f(0.);}
 let en=vec2f(dot(q,vec2f(s.geo.x,-s.geo.y)),dot(q,vec2f(s.geo.y,s.geo.x)));
 let xy=grove.centre.xy+1000.*(en.x*grove.axes.xy+en.y*grove.axes.zw)+vec2f(.136*en.x*en.y,-.068*en.x*en.x);
 return textureSampleLevel(canopyMap,rep,xy/30000.,0.).rg;
}
fn canopyElevation(p:vec2f,z:f32)->f32{
 let q=p-s.flight.xy;
 if(grove.centre.z==0. || dot(q,q)>121. || z<.0005){return z;}
 let dist=length(vec3f(q,z-eyeHeight-s.screen.w));
 let fade=smoothstep(.24,.81,dist)*(1.-smoothstep(2.5,7.,dist));
 if(fade<=0.){return z;}
 let wood=stand(p);
 return z+wood.x*.111*smoothstep(.09,.92,wood.y)*fade;
}
fn crownTone(base:vec3f)->vec3f{
 // Retain local variations in hue and brightness while damping bright holes in the imagery.
 let local=clamp(base,vec3f(.018,.040,.016),vec3f(.16,.225,.12));
 return mix(vec3f(.070,.127,.043),local,.53);
}
// Smooth crown-sized lobes at irregularly offset world positions.
fn grain(k:vec2f)->vec2f{
 var v=fract(vec3f(k.xyx)*vec3f(.1031,.1030,.0973));
 v+=dot(v,v.yzx+33.33);
 return fract((v.xx+v.yz)*v.zy);
}
fn tuft(q:vec2f,light:vec2f)->f32{
 let cell=floor(q);
 let f=fract(q);
 var v=-1.;
 for(var i=0;i<4;i++){
  let corner=vec2f(f32(i%2),f32(i/2));
  let r=grain(cell+corner);
  let d=f-corner-.68*(r-.5);
  let h=1.-dot(d,d)*2.4;
  v=max(v,h+.58*dot(d,light)+.22*r.x);
 }
 return clamp(v-.63,-.80,.58);
}

fn forestColour(p:vec2f,t:f32,albedo:vec3f,cover:f32)->vec3f{
 if(grove.centre.z==0. || t>=10.5){return albedo;}
 let wood=stand(p);
 if(wood.y<.01){return albedo;}
 let pixel=t*s.cam.z/s.screen.x;
 let a=vec3f(p,3.7);
 let coarse=noise(a*.68);
 let fine=1.-smoothstep(.001,.005,pixel);
 let crown=noise(a*2.25);
 let lightSide=noise((a+vec3f(s.sun.xy*.003,0.))*2.25);
 let dapple=noise(a*5.8)*fine;
 let depth=clamp((crown-lightSide)*1.3+.62*crown+.46*dapple,-.55,.61);
 let warp=vec2f(coarse,noise(a*.75+vec3f(.17,.23,.53)));
 let broad=tuft(vec2f(p.x*.82-p.y*.57,p.x*.57+p.y*.82)*61.+warp*.96,vec2f(.82*s.sun.x-.57*s.sun.y,.57*s.sun.x+.82*s.sun.y));
 let small=tuft(p*138.+warp*1.42,s.sun.xy);
 let grainAmount=.42*broad*(1.-smoothstep(.004,.012,pixel))+.54*small*(1.-smoothstep(.0015,.006,pixel));
 let shade=clamp(.88+grainAmount+coarse*.56+depth*(1.-smoothstep(.003,.009,pixel))+.12*(wood.x-.1),.22,1.65);
 let strength=smoothstep(.04,.84,wood.y+coarse*.23)*(1.-smoothstep(3.,10.5,t))*(1.-.85*cover);
 return mix(albedo,crownTone(albedo)*shade,strength);
}

struct Backdrop{bg:vec3f,disc:f32,stop:f32,skyShare:f32}
fn backdrop(pix:vec2f)->Backdrop{
 let uv=(pix.xy-.5*s.screen.xy)/s.screen.x*s.cam.z;
 let dir=vec2f(cos(s.cam.x),sin(s.cam.x));
 let d=normalize(vec3f(dir*(cos(s.cam.y)+uv.y*sin(s.cam.y))+vec2f(dir.y,-dir.x)*uv.x,sin(s.cam.y)-uv.y*cos(s.cam.y)));
 let eye=vec3f(s.flight.xy,eyeHeight+s.screen.w);
 let sun=s.sun.xyz;
 // Diffuse twilight increases rapidly through civil dawn. Use a smooth
 // exposure envelope driven by solar elevation, independent of framing.
 // These are relative display levels, not calibrated illuminance in lux.
 let adapt=smoothstep(-.155,-.048,sun.z)*(1.-smoothstep(-.015,.12,sun.z));
 let day=.065+.935*smoothstep(-.105,.135,sun.z)+.25*adapt;
 let warm=exp(-max(0.,sun.z)*6.);
 let light=mix(vec3f(1.,.976,.92),vec3f(1.35,.57,.23),warm)*smoothstep(-.035,.16,sun.z);
 let mu=max(0.,dot(sun,d));
 let low=s.cam.w>0.;
 // Above the boundary layer the blue deepens closer to the horizon.
 let highClear=smoothstep(.5,3.5,eye.z)*(1.-smoothstep(.02,.10,hazeExt(eye.z,warm)))*smoothstep(.03,.22,sun.z);
 var bg=sky(d,day,warm,false,max(0.,d.z)*(1.+.85*highClear),eye.z)+moonDisc(d);
 // The spectral beam already includes the full aerosol and molecular path.
 // Only solid surfaces, spray and forecast hydrometeors should mask it again.
 var disc=s.aerosol.w*solarDisc(d);
 var cloudPath=0.;
 // Skip empty space above the forecast when looking down from high altitude.
 var entry=0.;
 if(eye.z>16. && d.z<0.){entry=(eye.z-16.)/(-d.z);}
 let airEnd=entry+30.;
 var stop=airEnd;
 var hitTerrain=false;
 var sampledAt=-1.;
 var solarPath=vec2f(1.,0.);
 var city=vec4f(0.);
 var coverage=1.;
 var roofShare=1.;
 if(textureDimensions(buildings).x>u32(s.screen.x)){
   // Resolve geometry before weather. Never average encoded leaf channels
   // or signed roof/wall distances. Preserve uncovered ground at edges.
   let corner=vec2i(pix.xy)*2;
   var sum=vec3f(0.);var nearest=1e6;var walls=0.;var roofs=0.;
   var foliage=vec4f(0.);var leaves=0.;
   for(var i=0;i<4;i++){
     let q=textureLoad(buildings,corner+vec2i(i%2,i/2),0);
     if(q.r<0.){foliage=q;leaves+=1.;}
     else if(q.w!=0.){
       sum+=q.rgb;nearest=min(nearest,abs(q.w));
       if(q.w<0.){roofs+=1.;}else{walls+=1.;}
     }
   }
   let hits=walls+roofs;
   if(hits>0. && hits>=leaves){
     city=vec4f(sum/hits,select(nearest,-nearest,roofs>0.));
     roofShare=roofs/hits;coverage=hits*.25;
   }else{city=foliage;coverage=leaves*.25;}
 }else if(textureDimensions(buildings).x>1u){city=textureLoad(buildings,vec2i(pix.xy),0);}
 let deck=city.r<0. && city.g<0.;
 let tree=city.r<0. && !deck;
 let opaqueCrown=coverage==1. && tree && city.w>0. && city.w<=.33;

 var surface=0.;
 var seaLight=max(0.,sun.z);
 var t=entry+.003;
 var last=entry;
 // On an upward ray the valley floor can be hundreds of metres below
 // a narrow crest. A gap-based stride alone can leap across the ridge.
 var prevGap=0.;
 let cliff=d.z>.18 && s.localSnow.y>eye.z+.15;
 let cliffRange=select(0.,min(5.,(s.localSnow.y-eye.z)/max(.18,d.z)),cliff);
 let radius=horizonRange();
 let extent=select(radius,182.,radius>100.);
 // Grazing rays over valleys and lakes must be able to reach the far shore.
 for(var i=0;i<1600;i++){
  let p=eye+t*d;
  if(max(abs(p.x),abs(p.y))>extent || t-entry>radius || (p.z+dot(t*d.xy,t*d.xy)/12742.>s.ceiling.x && d.z>=0.)){break;}
  let gap=p.z-height(p.xy)+dot(t*d.xy,t*d.xy)/12742.;
  if(gap<0.){
   for(var j=0;j<7;j++){
    let mid=(last+t)*.5;
    let a=eye+d*mid;
    if(a.z<height(a.xy)-dot(mid*d.xy,mid*d.xy)/12742.){t=mid;}else{last=mid;}
   }
   stop=t;
   hitTerrain=true;
   // Restore physical altitude on the curved surface for snow and shadows.
   let point=eye+d*t;
   let hit=vec3f(point.xy,height(point.xy));
   let x=hit.xy;
   // Imagery may end offshore in opaque white pixels. Use the same water
   // as the horizon on flat sea-level DEM samples, including near the eye.
   // Limit the mask to sea level so inland depressions retain their imagery.
   let shore=1.-smoothstep(.00015,.00065,abs(hit.z));
   let delta=mix(.005,.016,smoothstep(.25,2.,t))+.06*smoothstep(16.,18.,max(abs(x.x-s.region.x),abs(x.y-s.region.y)));
   let e=vec2f(delta,0.);
   let n=normalize(vec3f(relief(x-e)-relief(x+e),relief(x-e.yx)-relief(x+e.yx),2.*delta));
   surface=shore*smoothstep(.985,.9999,n.z);
   // Alpine slopes can see the solar disc below the horizontal. Trace
   // shadows for the entire direct-light interval, including that part of
   // twilight. Switching them on at zero elevation flashes whole valleys.
   let altitude=max(0.,hit.z);
   let dip=sqrt(altitude*(12742.+altitude))/(6371.+altitude);
   let visible=smoothstep(-.00465,.00465,sun.z+dip);
   var bright=max(0.,dot(n,sun))*visible;
   var shade=0.;
   if(bright>0. && light.x>0.){
    if(!opaqueCrown || city.w>=t){
      solarPath=forestSunPath(hit,sun,extent,low);
      bright*=solarPath.x;
      shade=solarPath.y;
      sampledAt=t;
    }
    // The city shadow atlas is available only above the horizontal.
    let receiver=vec3f(hit.xy-eye.xy,hit.z);
    var cityVisibility=citySun(receiver,n);
    if(grove.centre.z!=0. && t<1.2){
      // Match the near cascade blend. Sample the canopy towards the sun
      // for continuous shade in gaps beyond the detailed shadow pass.
      let local=sunClip(receiver,true);
      let fade=smoothstep(.74,.99,max(abs(local.x),abs(local.y)));
      let wood=stand(x);
      let reach=.009/max(.22,sun.z);
      let upstream=stand(x+sun.xy*reach);
      let cover=mix(wood.y,upstream.y,.58);
      let canopyShade=.76*cover*(1.-smoothstep(.35,1.2,t));
      let diffuse=.78*smoothstep(.16,.72,cover)*smoothstep(.025,.095,t);
      cityVisibility=mix(cityVisibility,1.-canopyShade,diffuse*(1.-fade));
      cityVisibility*=1.-fade*canopyShade;
    }
    bright*=mix(1.,cityVisibility,smoothstep(0.,.0093,sun.z));
    // Do not project the last forecast cell over distant ranges.

   }
   seaLight=mix(bright*exp(-shade*10.),seaLight,smoothstep(.25,.7,t/60.));
   let rough=noise(hit*1.8)+.46*noise(hit*7.)+.17*noise(hit*24.);
   let rock=mix(vec3f(.066,.078,.062),vec3f(.22,.20,.18),smoothstep(2.,2.6,hit.z+rough*.25));
   let cover=snow(hit);
   var albedo=mix(rock*(.88+.63*rough),vec3f(.86,.91,.94)*(.93+.12*rough),.92*cover*retention(n));
   let lake=lakeCoverage(x);
   let lakeColour=vec3f(.015,.055,.088);
   albedo=mix(albedo,lakeColour,lake);
   if(s.geo.z>0.){
     let photographed=photograph(x,stop,n,cover*(1.-lake),albedo);
     // Retain nearby boats and shoreline detail, soften distant tile seams.
     albedo=mix(photographed,albedo,lake*.85*smoothstep(.6,2.3,stop));
   }
   albedo=forestColour(x,stop,albedo,max(cover,lake));
   let directSun=bright*exp(-shade*10.);
   bg=albedo*(day*skylight(hit,directSun)*(.38+.72*n.z)+light*directSun*1.42+moonlight(hit,n));
   break;
  }
  var stride=clamp(gap*.35,min(.28,select(.003,.007,low)+.0036*t),select(.29,.010+.0036*t,t<cliffRange));
  // Estimate uphill gradient along this ray, removing the camera slope.
  // Limit steps near low coastal crags and when approaching steep faces.
  if(t<5. && gap<.32){
    // Only guard against unseen narrow rocks when zoomed in.
    let steep=prevGap-gap>(.55-d.z)*(t-last);
    if(steep || t<cliffRange){
      stride=min(stride,max(.00045+.00085*t,gap*.082));
    } else if(s.cam.z<1.15 && t<1.1 && gap<.11 && d.z>-.6){
      stride=min(stride,.006);
    }
  }
  prevGap=gap;
  last=t;
  t+=stride;
 }
 // The planet continues behind the DEM even where the last sample is
 // land. Only tint the distant surface with the edge elevation. A binary
 // land/sea visibility test cuts vertical slots of sky into the horizon.
 var landTint=0.;
 if(!hitTerrain && d.z<0.){
  let sea=seaDistance(eye.z,d.z);
  if(sea>0.){
   let reach=horizonRange();
   let limits=(vec2f(reach)-sign(d.xy)*eye.xy)/max(abs(d.xy),vec2f(.000001));
   let edge=eye.xy+d.xy*min(min(limits.x,limits.y),reach);
   stop=sea;
   surface=1.;
   landTint=smoothstep(0.,.15,regional(edge));
  }
 }
 if(surface>0.){
  var water=day*vec3f(.015,.036,.057)+light*seaLight*vec3f(.014,.026,.032);
  let pos=eye.xy+d.xy*stop;
  // Beyond the terrain, carry the edge tint into the existing horizon
  // haze instead of drawing an artificial ice boundary at the grid edge.
  let ice=seaIce(pos*(192./max(192.,max(abs(pos.x),abs(pos.y)))));
  if(ice>0.){
   let white=vec3f(.72,.84,.89)*(1.+.12*noise(vec3f(pos*1.8,0.)));
   water=mix(water,white*(day*vec3f(.20,.29,.45)+light*seaLight*1.42),ice*.92);
  }
  let land=day*vec3f(.028,.038,.043)+light*max(0.,sun.z)*vec3f(.045,.052,.039);
  bg=mix(bg,mix(water,land,landTint),surface);
 }
 // March distance is capped at 30 km or reset when haze is disabled.
 // Track the actual visible sky separately, including subpixel geometry.
 var skyShare=select(1.,0.,hitTerrain || surface>0.);
 disc*=skyShare;
 // Draw only a city surface that is closer than the terrain. The volume
 // march then integrates the same haze, clouds and precipitation up to it.
 if(textureDimensions(buildings).x>1u){
  if(deck && city.w<stop){
    let root=eye+d*city.w;
    let packed=pack2x16float(vec2f(-city.b,0.))-1024u;
    let asphalt=vec3f(-city.rg-.001,f32(packed&127u)/127.);
    var direct=f32(packed>>7u)/127.;
    if(direct>0. && light.x>0.){
      if(abs(sampledAt-city.w)>.035){solarPath=forestSunPath(root,sun,extent,low);}
      direct*=solarPath.x*exp(-solarPath.y*10.);
    }
    let diffuse=day*skylight(root,direct)*1.1;
    city=vec4f(asphalt*(diffuse+light*direct*1.42+moonlight(root,vec3f(0.,0.,1.))),city.w);
  }
  if(tree && city.w<stop){
    city.r=-city.r-.001;
    let root=eye+d*city.w;
    var base=vec3f(.07,.127,.043);
    if(s.geo.z>0.){base=photograph(root.xy,city.w,vec3f(0.,0.,1.),0.,base);}
    let tint=crownTone(base)/vec3f(.103,.17,.055);
    if(city.b<0.){
      let packed=pack2x16float(vec2f(-city.b,0.))-1024u;
      let albedo=vec3f(city.rg,f32(packed&127u)/508.)*tint;
      var direct=f32(packed>>7u)/127.;
      if(direct>0. && light.x>0.){
        // During the canopy fade reuse nearby ground samples only.
        if(abs(sampledAt-city.w)>.035){solarPath=forestSunPath(root,sun,extent,low);}
        direct*=solarPath.x*exp(-solarPath.y*10.);
      }
      let diffuse=day*skylight(root,direct)*.94;
      city=vec4f(albedo*(diffuse+light*direct*1.42),city.w);
    }else{city=vec4f(city.rgb*tint,city.w);}
  }
  // Negative distance marks a streamed roof. Reproject the aerial
  // texture at the roof intersection and retain some neutral material
  // for registration errors, especially near tall buildings.
  if(city.w!=0. && abs(city.w)<stop){
   let behind=bg;let behindDisc=disc;let behindSurface=surface;
   let blendTree=select(1.,1.-smoothstep(.33,.81,city.w),tree);
   skyShare*=1.-blendTree*coverage;
   disc*=1.-blendTree;bg=mix(bg,city.xyz,blendTree);stop=mix(stop,abs(city.w),blendTree);surface*=1.-blendTree;
   if(city.w<0. && s.geo.z>0.){
    let roofPoint=eye+d*stop;
    let roof=photograph(roofPoint.xy,stop,vec3f(0.,0.,1.),snow(roofPoint),vec3f(.24));
    let roofSun=citySun(vec3f(roofPoint.xy-eye.xy,roofPoint.z),vec3f(0.,0.,1.));
    let lighting=day*vec3f(.20,.28,.44)+light*max(0.,sun.z)*1.42*roofSun;
    bg=mix(bg,roof*lighting,.76*roofShare);
   }
   bg=mix(behind,bg,coverage);
   disc=mix(behindDisc,disc,coverage);surface=mix(behindSurface,surface,coverage);
  }
 }
 if(s.jet.w>0.){
  let water=fountain(eye,d,stop*1000.);
  let white=vec3f(.71,.81,.94)*day+light*.43;
  bg=mix(bg,white,water.x);disc*=1.-water.x;skyShare*=1.-water.x;
  stop=mix(stop,water.y*.001,water.x);
 }
 var plume=vec4f(0.);
 var plumeDist=0.;
 if(s.jet.w<0. && s.sun.w>0.){
  let limit=select(180.,stop,hitTerrain || surface>0. || stop!=airEnd);
  plume=erebus(eye,d,limit,day,light);
  plumeDist=dot(s.jet.xyz-eye,d);
  disc*=1.-plume.w;skyShare*=1.-plume.w;
 }
 let haze=sky(d,day,warm,true,.055,eye.z);
 // Clear air already scatters the adapted horizon colour. Keep the extra
 // twilight exposure for cloud and precipitation alone.
 let weatherExposure=1.+(2.6-1.85*adapt)*(1.-smoothstep(-.1,.04,sun.z));
 // Keep the forecast march within its original 30 km volume. Beyond it
 // attenuate distant terrain with clear-air haze only.
 if(stop>airEnd && s.hideHaze==0.){
  let meanZ=eye.z+d.z*(airEnd+stop)*.5;
  var density=hazeExt(meanZ,warm);
  if(surface>0. || hitTerrain){
   // The sphere falls below the local tangent plane. Evaluate the haze
   // above that surface, especially for long, grazing lines of sight.
   var sum=0.;
   for(var j=0;j<6;j++){
    let r=mix(airEnd,stop,(f32(j)+.5)/6.);
    let z=eye.z+d.z*r+dot(d.xy,d.xy)*r*r/12742.;
    sum+=hazeExt(max(0.,z),warm);
   }
   density=sum/6.;
  }
  bg=mix(haze,bg,exp(-density*(stop-airEnd)));
  if(surface>0.){
   // Let the distant surface approach the horizon colour without
   // reflecting the solar disc or drawing a hard line at tangency.
   let limb=sqrt(max(0.,eye.z*(12742.+eye.z)));
   let distantHaze=sky(d,day,warm,true,0.,eye.z);
   bg=mix(bg,distantHaze,surface*.9*smoothstep(.35,1.,stop/max(.001,limb))*smoothstep(30.,85.,stop));
  }
 }
 // Keep the weather volume bounded even with clear-air scattering off.
 stop=min(stop,airEnd);
 if(s.hideHaze>0. && s.sun.w==0.){stop=0.;}
 return Backdrop(bg,disc,stop,skyShare);
}
struct Air{col:vec3f,tr:f32,path:f32}
fn march(pix:vec2f,stop:f32,disc:f32)->Air{
 let uv=(pix.xy-.5*s.screen.xy)/s.screen.x*s.cam.z;
 let dir=vec2f(cos(s.cam.x),sin(s.cam.x));
 let d=normalize(vec3f(dir*(cos(s.cam.y)+uv.y*sin(s.cam.y))+vec2f(dir.y,-dir.x)*uv.x,sin(s.cam.y)-uv.y*cos(s.cam.y)));
 let eye=vec3f(s.flight.xy,eyeHeight+s.screen.w);
 let sun=s.sun.xyz;
 // Diffuse twilight increases rapidly through civil dawn. Use a smooth
 // exposure envelope driven by solar elevation, independent of framing.
 // These are relative display levels, not calibrated illuminance in lux.
 let adapt=smoothstep(-.155,-.048,sun.z)*(1.-smoothstep(-.015,.12,sun.z));
 let day=.065+.935*smoothstep(-.105,.135,sun.z)+.25*adapt;
 let warm=exp(-max(0.,sun.z)*6.);
 let light=mix(vec3f(1.,.976,.92),vec3f(1.35,.57,.23),warm)*smoothstep(-.035,.16,sun.z);
 let mu=max(0.,dot(sun,d));
 let low=s.cam.w>0.;
 var cloudPath=0.;
 // Skip empty space above the forecast when looking down from high altitude.
 var entry=0.;
 if(eye.z>16. && d.z<0.){entry=(eye.z-16.)/(-d.z);}
 let haze=sky(d,day,warm,true,.055,eye.z);
 // Clear air already scatters the adapted horizon colour. Keep the extra
 // twilight exposure for cloud and precipitation alone.
 let weatherExposure=1.+(2.6-1.85*adapt)*(1.-smoothstep(-.1,.04,sun.z));
 var col=vec3f(0.);var tr=1.;let flags=u32(s.options.x);

 let optics=(flags&4u)!=0u && s.thermal[0].x<90. && s.sun.w>0. && sun.z>.005;
 let caFog=-dot(d,sun);
 let groundMist=f32(flags>>5u)/31.;
 let person=optics && (flags&8u)!=0u && caFog>.95;
 var haloFog=vec3f(0.);
 if(optics){haloFog=mistPhase(caFog);}
 var dist=entry+.03; if(groundMist>0. && optics){dist=entry+mix(.03,.002,groundMist);}
 let iceOptics=icePhase(d);
 let lunarRing=s.sun.z<-.06 && iceOptics.ring.x>.00008;
 var sheet=vec3f(0.);
 // Horizontal tangent to the ring. Sample the forecast sheet without
 // procedural billows, retaining real breaks and foreground attenuation.
 let tangent=cross(d,s.moon.xyz)*.17;
 let bow=rainbowPhase(d,sun);
 let bowActive=any(bow!=vec3f(0.));
 var nextBeam=0.;
 var beamVisibility=0.;
 let twilightAir=sun.z>-.1 && sun.z<.34;
 var lowOpacity=0.;
 // Sample the entire interval. Restricting jitter to the middle third
 // leaves coherent gaps where shallow cloud crosses the view ray.
 let jitter=fract(52.982*fract(dot(pix.xy,vec2f(.06711056,.00583715))));
 for(var i=0;i<440;i++){
  if(dist>=stop || (tr<.006 && (disc==0. || cloudPath>10.))){break;}

  // Resolve nearby cloud edges at 9–36 m, reverting to normal spacing
  // after one kilometre. Keep the faster flight preview bounded too.
  let spacing=min(.185,min(.009+dist*.027,.029+dist*.007));
  let step=min(stop-dist,select(spacing*select(1.,2.3,low),.004,dist<.05 && groundMist>0. && optics));
  let p=eye+d*(dist+step*jitter);
  if(p.z>16. || (s.sun.w>0. && weatherEdge(p)>31.5)){break;}
  let sampleAir=volume(p);let q=sampleAir.x;
  if(lunarRing && p.z>1. && q>.00001){
    let cold=coldCloud(p.z);
    if(cold>.0){
      let side=tangent*dist;
      let neighbours=.5*(volume(p-side).x+volume(p+side).x);
      let tau=9.*step*min(.09,mix(q,neighbours,.55))*cold;
      sheet+=tau*vec3f(1.,dist,tr);
    }
  }
  var ext=0.;var scatter=vec3f(0.);
  if(q>.00001){
   let warp=cloudWarp(p);
   let shift=drift(p.z);
   ext=cloudExtinction(p,q,warp,shift);
   if(dist<.12 && groundMist>0. && optics){
     let fraction=groundMist*(1.-coldCloud(p.z))*(1.-smoothstep(.025,.12,dist));
     ext=mix(ext,176.47*q,fraction);
   }
   if(ext>.0002){
    var depth=0.;var above=0.;var ds=.075;
    let grazing=s.options.y*(1.-smoothstep(.02,.12,sun.z));
    var clearance=1.;
    for(var k=0;k<7;k++){
     let pt=p+sun*ds;
     let oc=cloud(pt);
     if(grazing>0. && pt.z<4.9 && k>=3){
      clearance=min(clearance,ridgeClearance(pt));
     }
     let detail=noise(cloudBasis(pt-shift+warp*.64)*.48);
     depth+=mix(max(0.,oc*(.78+detail*1.3)-.033+.21*detail),oc*.51,smoothstep(6.4,8.6,pt.z))*ds*9.;
     above+=cloud(p+vec3f(0,0,ds))*ds*5.;
     ds*=1.91;
    }
    if(!low && sun.z>.02 && depth<6.){
     for(var k=max(6.,(7.5-p.z)/sun.z);k<29.;k+=1.75){
      let a=p+sun*k;
      if(a.z>16. || weatherEdge(a)>31.){break;}
      depth+=cloud(a)*12.*(1.-grazing)*smoothstep(7.5,8.5,a.z);
     }
    }
    // At twilight, check for intervening cloud even along descending rays.
    let direct=cloudLight(p.z,light);
    if(grazing>0. && depth<6. && direct.x>.001){
     for(var k=6.;k<29.;k+=3.5){
      let a=p+sun*k;
      if(a.z>16. || weatherEdge(a)>31.){break;}
      if(a.z<4.9){clearance=min(clearance,ridgeClearance(a));}
      depth+=cloud(a)*3.5*grazing;
     }
    }
    let rim=exp(-depth*1.5);
    scatter=day*(vec3f(.057,.076,.11)+vec3f(.195,.225,.27)*exp(-above*.68))
      +direct*mix(1.,clearance,grazing)*((.62+.61*pow(mu,12.))*rim+.41*exp(-depth*.18)+pow(mu,100.)*2.*rim);
    if(optics && caFog>.68){
     let beam=rim*clearance*(1.-coldCloud(p.z));
     scatter+=haloFog*direct*beam;
     if(person && dist<.15){scatter*=1.-.62*beam*humanShade(p-eye,sun);}
    }
    if(s.sun.z>=-.06 && any(iceOptics.ring+iceOptics.dog>vec3f(.0001)) && p.z>1.){
     scatter+=iceScatter(iceOptics,p,depth,direct);
    }
   }
  }
  let fog=select(hazeExt(p.z+dot(d.xy,d.xy)*dist*dist/12742.,warm),0.,s.hideHaze>0.);
  // Approximate scattering by falling snow in g/m3, integrated over distance in km.
  var snowExt=sampleAir.y*s.screen.z*3.0;
  if(s.localSnow.x>0. && dist<2.4){
    let falloff=max(0.,1.-dist*.41666667);
    snowExt+=s.localSnow.x*falloff*falloff;
  }
  let snowLight=day*vec3f(.37,.43,.52)+light*.18;
  let rainExt=rainExtinction(p);
  let rainLight=day*vec3f(.24,.29,.35)+light*.12;
  var dropLight=rainLight;
  if(bowActive && rainExt>.0005){
   if(dist>=nextBeam){
    beamVisibility=bowSun(p,sun);
    nextBeam=dist+select(.32,.65,low);
   }
   dropLight=max(vec3f(0.),rainLight+bow*light*beamVisibility);
  }
  let total=ext+fog+snowExt+rainExt;
  // Without haze a cloud-free sample has no extinction.
  if(total<=0.){dist+=step;continue;}
  cloudPath+=(ext+snowExt+rainExt)*step;
  let op=1.-exp(-total*step);
  col+=tr*op*(fog*haze+weatherExposure*(ext*scatter+snowExt*snowLight+rainExt*dropLight))/total;
  // Weight the visible part of the low atmosphere, including mist.
  if(twilightAir){lowOpacity+=tr*op*(1.-smoothstep(1.2,3.,p.z-eyeHeight));}
  tr*=1.-op;
  dist+=step;
 }
 // One beam estimate per sightline at the cold layer's optical centroid.
 // Thin sheets saturate gently. Thick cloud masks the halo.
 if(lunarRing && sheet.x>.0001){
   let source=eye+d*(sheet.y/sheet.x);
   let visible=sheet.z/sheet.x;
   let strength=(1.-exp(-3.*sheet.x))*exp(-.47*sheet.x);
   col+=iceOptics.ring*weatherExposure*strength*visible*moonTransmission(source);
 }
 // Reduce cool lavender in dense overcast around twilight. Work on the
 // accumulated air only, preserving direct light, warm sunsets and terrain.
 if(lowOpacity>.08){
   let grey=dot(col,vec3f(.2126,.7152,.0722));
   let cool=1.-smoothstep(.02,.22,(col.r-col.b)/max(.001,grey));
   let twilight=smoothstep(-.10,-.025,sun.z)*(1.-smoothstep(.18,.34,sun.z));
   col=mix(col,vec3f(grey),.62*cool*twilight*smoothstep(.08,.7,lowOpacity));
 }
 return Air(col,tr,cloudPath);
}
fn finish(pix:vec2f,a:Air,bg:vec3f,disc:f32,skyShare:f32)->vec4f{
 let uv=(pix.xy-.5*s.screen.xy)/s.screen.x*s.cam.z;
 let dir=vec2f(cos(s.cam.x),sin(s.cam.x));
 let d=normalize(vec3f(dir*(cos(s.cam.y)+uv.y*sin(s.cam.y))+vec2f(dir.y,-dir.x)*uv.x,sin(s.cam.y)-uv.y*cos(s.cam.y)));
 let eye=vec3f(s.flight.xy,eyeHeight+s.screen.w);
 let sun=s.sun.xyz;
 // Diffuse twilight increases rapidly through civil dawn. Use a smooth
 // exposure envelope driven by solar elevation, independent of framing.
 // These are relative display levels, not calibrated illuminance in lux.
 let adapt=smoothstep(-.155,-.048,sun.z)*(1.-smoothstep(-.015,.12,sun.z));
 let day=.065+.935*smoothstep(-.105,.135,sun.z)+.25*adapt;
 let warm=exp(-max(0.,sun.z)*6.);
 let light=mix(vec3f(1.,.976,.92),vec3f(1.35,.57,.23),warm)*smoothstep(-.035,.16,sun.z);
 let mu=max(0.,dot(sun,d));
 let low=s.cam.w>0.;
 var col=a.col;
 let tr=a.tr;let cloudPath=a.path;
 // Diffuse lunar aureole. Apply the full-resolution sky fraction after
 // upsampling the weather so a neighbouring sky ray cannot light a ridge.
 if((u32(s.options.x)&16u)!=0u && skyShare>0. && s.sun.z<-.06 && s.thermal[0].x<90. && s.moon.z>0. && d.z>0.){
   let a=max(0.,1.-dot(d,s.moon.xyz));
   let aureole=.107*exp(-840.*a)+.023*exp(-105.*a);
   let veil=.48+.52*(1.-exp(-3.*cloudPath));
   col+=vec3f(1.,.98,.94)*aureole*veil*skyShare*tr*pow(s.lunarSun.w,3.)*
       (1.-smoothstep(-.17,-.06,s.sun.z))*smoothstep(0.,.13,s.moon.z);
 }
 // Lift midtones before the filmic shoulder so illuminated clouds keep detail.
 col=pow(max(vec3f(0.),(col+tr*bg+disc*100.*s.solarBeam.rgb*exp(-cloudPath))*(1.04-.125*dot(uv,uv))),vec3f(1.13-.24*adapt));
 col=col*(1.+col*.16)/(1.+col*.89);
 return vec4f(pow(clamp(col,vec3f(0.),vec3f(1.)),vec3f(.4545)),1.);
}
// Interactive frames march the volume at half resolution. The backdrop pass
// writes full-resolution colour and march distance, the air pass marches one
// full-resolution ray per 2×2 block, and the composite upsamples by distance.
// Each intermediate packs half floats and an exact distance into one texture
// to stay within the sampled-texture limit of a shader stage.
@group(1) @binding(0) var backdropTarget:texture_2d<u32>;
@group(1) @binding(1) var airTarget:texture_2d<u32>;
@fragment fn backdropPass(@builtin(position) pix:vec4f)->@location(0) vec4u{
 let b=backdrop(pix.xy);
 return vec4u(pack2x16float(b.bg.rg),pack2x16float(vec2f(b.bg.b,b.disc)),bitcast<u32>(b.stop),bitcast<u32>(b.skyShare));
}
fn backdropStop(p:vec2i)->f32{return bitcast<f32>(textureLoad(backdropTarget,p,0).z);}
@fragment fn airPass(@builtin(position) pix:vec4f)->@location(0) vec4u{
 // Alternate the nearest and farthest surface in a checkerboard so that
 // both sides of a silhouette appear among every pixel's neighbours.
 let block=vec2i(pix.xy);
 let size=vec2i(textureDimensions(backdropTarget));
 let far=((block.x+block.y)&1)==1;
 var pick=block*2;
 var best=backdropStop(pick);
 for(var k=1;k<4;k++){
  let q=block*2+vec2i(k&1,k>>1);
  if(any(q>=size)){continue;}
  let v=backdropStop(q);
  if(select((v<best),(v>best),far)){best=v;pick=q;}
 }
 let disc=unpack2x16float(textureLoad(backdropTarget,pick,0).y).y;
 let a=march(vec2f(pick)+.5,best,disc);
 return vec4u(pack2x16float(a.col.rg),pack2x16float(vec2f(a.col.b,a.tr)),bitcast<u32>(a.path),bitcast<u32>(best));
}
@fragment fn compositePass(@builtin(position) pix:vec4f)->@location(0) vec4f{
 let p=vec2i(pix.xy);
 let packed=textureLoad(backdropTarget,p,0);
 let rg=unpack2x16float(packed.x);
 let bd=unpack2x16float(packed.y);
 let bg=vec3f(rg,bd.x);
 let stop=bitcast<f32>(packed.z);
 let corner=vec2i(textureDimensions(airTarget))-1;
 let h=pix.xy*.5-.5;
 let base=vec2i(floor(h));
 let f=h-floor(h);
 var sum=vec4f(0.);var path=0.;var weight=0.;
 for(var k=0;k<4;k++){
  let o=vec2i(k&1,k>>1);
  let air=textureLoad(airTarget,clamp(base+o,vec2i(0),corner),0);
  // Only blend rays that end at about the same distance.
  let w=mix(1.-f.x,f.x,f32(o.x))*mix(1.-f.y,f.y,f32(o.y))*
    (1.-smoothstep(.015,.04,abs(bitcast<f32>(air.w)-stop)/max(stop,.03)));
  sum+=w*vec4f(unpack2x16float(air.x),unpack2x16float(air.y));
  path+=w*bitcast<f32>(air.z);
  weight+=w;
 }
 var a=Air(sum.rgb/max(weight,1e-6),sum.a/max(weight,1e-6),path/max(weight,1e-6));
 // Silhouettes with no matching neighbour march at full resolution.
 if(weight<.02){a=march(pix.xy,stop,bd.y);}
 return finish(pix.xy,a,bg,bd.y,bitcast<f32>(packed.w));
}
