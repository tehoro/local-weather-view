import {lunarAstro as A} from './moon-data.mjs?v=e55042a7fbd7';
const rad=Math.PI/180, sin=Math.sin,cos=Math.cos;
function frame(ms,p,z=0){
  const o=new A.Observer(p.lat,p.lon,z),t=new Date(ms);
  const rot=A.Rotation_EQJ_HOR(t,o);
  return {rot,body(name){
    const g=A.GeoVector(name,t,true),v=A.ObserverVector(g.t,o,false);
    const d=A.RotateVector(rot,new A.Vector(g.x-v.x,g.y-v.y,g.z-v.z,g.t));
    const az=Math.atan2(-d.y,d.x),el=Math.asin(d.z/d.Length())/rad;
    return [az,el+A.Refraction('normal',el)];
  }};
}
// Append a sky atlas and an observer-to-J2000 transform to the existing lunar
// storage buffer. The background is evaluated before any terrain or cloud.
// Approximate hydrostatic density from the temperature column. Water vapour
// is a fallback RH climatology, not another aerosol term on top of CAMS.
export function optics(z,temperature){
  let pressure=1013.25*Math.exp(-z/8400), column=0, surface=1;
  for(let i=0;i<32;i++){
    const h=z+i*500;
    const c=Math.max(-85,Math.min(50,temperature(h)??Math.max(-56,15-.0065*h)));
    const rh=.25+.5*Math.exp(-i/5);
    const vapour=Math.min(pressure*.08,rh*6.112*Math.exp(17.67*c/(243.5+c)));
    const rel=(pressure-.378*vapour)/1013.25*288.15/(273.15+c);
    if(!i)surface=rel;
    column+=rel*.5;
    pressure*=Math.exp(-rel*60.07/pressure);
  }
  return [surface,column+pressure*.0083];
}
export function nightControls(scene,option,refresh){
  const label=document.createElement('label');
  label.innerHTML='Sky appearance <select id="nightMode"><option value="eye">Naked eye</option><option value="photo">Astrophotography</option></select>';
  option.closest('label').after(label);
  const mode=label.querySelector('select');
  globalThis.viewerUI.rememberSetting('nightMode',mode);
  globalThis.viewerUI.bindLayer("starsSwitch",option);
  scene.night=()=>option.checked;
  scene.astroPhoto=()=>mode.value==='photo';
  const sync=()=>{label.style.display=option.checked?'':'none'};
  sync();
  option.onchange=()=>{sync();refresh()};
  mode.onchange=()=>refresh();
}

// Optical depth above the observer, using the same vertical profile as hazeExt.
export function hazeColumn(z,aerosol){
  const h=Math.max(0,z/1000);
  if(!aerosol)return .033/.57*Math.exp(-.57*h);
  if(!aerosol.levels)return aerosol.tau[1]*Math.exp(-Math.max(0,h-aerosol.ground)/aerosol.scale);
  const a=aerosol.levels;
  let sum=a[32]*Math.exp(-Math.max(0,h-16));
  for(let i=Math.floor(2*h);i<32;i++){
    const width=(i+1)*.5-Math.max(h,i*.5);
    sum+=width*(a[i+1]+width*(a[i]-a[i+1]));
  }
  return Math.max(0,sum);
}
export function celestial(ms,p,home,enabled,opt,photo=false,haze=0){
  const out=new Float32Array(32);
  if(!enabled)return out;
  const {rot,body}=frame(ms,p);
  const c=cos(home*rad),s=sin(home*rad);
  rot.rot.forEach(([n,w,u],i)=>out.set([n*c-w*s,n*s+w*c,u,1],4*i));
  // Zero disables the sky. Sign selects appearance, magnitude carries haze.
  out[3]=(photo?-1:1)*(1+haze);
  out[7]=opt[0];out[11]=opt[1];
  for(const [i,name] of ['Mercury','Venus','Mars','Jupiter','Saturn'].entries()){
    const [a,h]=body(name);
    const mag=A.Illumination(name,new Date(ms)).mag;
    out.set([cos(home*rad-a)*cos(h*rad),sin(home*rad-a)*cos(h*rad),sin(h*rad),mag],12+i*4);
  }
  return out;
}
export function withStars(code){
  if(!code.includes('+moonDisc(d);'))throw Error('Missing sky pass');
  return code.replaceAll('+moonDisc(d);','+moonDisc(d)+starlight(d);')+`
fn atlasStar(p:vec2i)->f32{
 let i=u32(clamp(p.y,0,2047)*4096+(p.x&4095));
 let v=f32((lunarMap[32800u+(i>>2u)]>>((i&3u)*8u))&255u)/255.;
 return v*v;
}
fn skyRow(i:u32)->vec4f{
 let b=32768u+4u*i;
 return bitcast<vec4f>(vec4u(lunarMap[b],lunarMap[b+1u],lunarMap[b+2u],lunarMap[b+3u]));
}
fn pointLight(delta:vec3f,mag:f32,limit:f32)->f32{
 // Keep bright stars legible when their centres fall between pixels.
 let bright=1.-smoothstep(.5,3.5,mag);
 let width=clamp(s.cam.z/s.screen.x,.0005,.005)*(1.+.38*bright);
 let r2=dot(delta,delta)/(width*width);
 if(r2>16. || mag>limit+.6){return 0.;}
 let vis=1.-smoothstep(limit-.6,limit+.6,mag);
 return vis*min(4.,exp2(-.85*mag))*(exp(-r2*1.32)+.025*exp(-r2*.25));
}
fn starlight(d:vec3f)->vec3f{
 if(s.sun.z>.005 || skyRow(0u).w==0. || d.z<-.04 || distance(d,s.moon.xyz)<s.moon.w){return vec3f(0.);}
 let el=asin(clamp(d.z,-1.,1.))*57.29578;
 // Invert Bennett's apparent-altitude refraction before star lookup.
 let h=max(-.5,el);
 let bend=.000290888*skyRow(1u).w/tan(.01745329*min(90.,h+7.31/(h+4.4)));
 let ray=normalize(d-vec3f(0.,0.,bend/max(.01,length(d.xy))));
 let eq=vec3f(dot(ray,skyRow(0u).xyz),dot(ray,skyRow(1u).xyz),dot(ray,skyRow(2u).xyz));
 let at=vec2f(2047.5,1023.5)-651.89865*vec2f(atan2(eq.y,eq.x),asin(clamp(eq.z,-1.,1.)));
 let p=vec2i(floor(at));let f=fract(at);
 let a=mix(atlasStar(p),atlasStar(p+vec2i(1,0)),f.x);
 let b=mix(atlasStar(p+vec2i(0,1)),atlasStar(p+vec2i(1,1)),f.x);
 let flux=mix(a,b,f.y);
 // Contrast model for a dark-adapted viewer. Actual transmission is
 // applied once in the existing cloud, precipitation and CAMS ray march.
 let am=1./max(.025,d.z+.50572*pow(max(0.,el)+6.07995,-1.6364));
 let tau=.012*skyRow(2u).w;
 let moon=pow(s.lunarSun.w,3.)*smoothstep(-.01,.25,s.moon.z);
 let glare=moon*(1.35+2.4*exp(-3.2*distance(d,s.moon.xyz)));
 let twilight=smoothstep(-.29,.01,s.sun.z);
 let limit=6.4-1.086*tau*am-glare-10.9*twilight;
 // Model loss of low-contrast detail separately from direct attenuation.
 // Haze scatters moonlight and twilight into the sky background.
 let photo=skyRow(0u).w<0.;
 let haze=max(0.,abs(skyRow(0u).w)-1.)*am;
 let washout=(glare+10.9*twilight)*(1.+min(haze,1.));
 let diffuseLimit=6.4-1.086*tau*am-washout;
 let contrast=smoothstep(select(4.65,3.7,photo),6.3,diffuseLimit)
              *exp(-haze*select(1.65,.55,photo));
 var colour=vec3f(.87,.92,1.)*flux*select(.171,.57,photo)*contrast;
 let v=vec3u(clamp((eq+1.)*16.,vec3f(0.),vec3f(31.)));
 let idx=2129952u+v.x+32u*v.y+1024u*v.z;
 let end=lunarMap[idx+1u];
 for(var i=lunarMap[idx];i<end;i++){
   let n=2162721u+4u*i;
   let star=bitcast<vec4f>(vec4u(lunarMap[n],lunarMap[n+1u],lunarMap[n+2u],lunarMap[n+3u]));
   colour+=vec3f(.93,.96,1.)*pointLight(eq-star.xyz,star.w,limit);
 }
 for(var k=3u;k<8u;k++){
   let planet=skyRow(k);
   colour+=select(vec3f(1.,.93,.72),vec3f(1.,.46,.25),k==5u)*pointLight(d-planet.xyz,planet.w,limit);
 }
 return colour*smoothstep(-.04,.035,d.z)*(1.-smoothstep(-.035,.005,s.sun.z));
}`;
}
