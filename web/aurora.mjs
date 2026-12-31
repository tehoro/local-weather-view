const rad=Math.PI/180,clip=(v,l=0,h=1)=>Math.min(h,Math.max(l,v)),mix=(a,b,t)=>a+(b-a)*t;
const YEAR=ms=>new Date(ms).getUTCFullYear(),hr=3600000,day=hr*24,base=Date.UTC(1939,0);
const N=180*91,W=96,H=100,grid=N*3,area=W*H;
export const size=4*(grid+2*area+16);
const seasons=['winter','spring','summer','fall','winter','spring'];
function season(ms){
 const doy=(ms-Date.UTC(YEAR(ms),0))/day+1,a=doy<79?doy+365:doy,b=[-11,79,171,263,354,444];
 const i=b.findIndex(v=>v>a)-1;
 return [seasons[i],seasons[i+1],(a-b[i])/(b[i+1]-b[i])];
}
export async function prepare(start,lat,load=async file=>{
 const r=await fetch('./aur-data/'+file+'.bin',{signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error(file);return r.arrayBuffer()
}){
 const files={},fetchOne=(name,type,n,optional=false)=>files[name]??=(async()=>{
  try{const a=new type(await load(name));if(a.length<n)throw Error(name);return a}catch(e){if(!optional)throw e;return null}
 })();
 const Y=YEAR(start+12*hr),epoch=clip(Math.floor(Y/5)*5,1940,2025),hemi=+(lat>=0);
 fetchOne('kp',Uint8Array,250000);fetchOne('zp',Uint8Array,28*area*2);
 for(const year of [epoch,epoch+5])fetchOne('mag'+year,Int16Array,6*N);
 for(const year of new Set([YEAR(start),YEAR(start+26*hr)])){
  fetchOne('mlt'+year,Uint16Array,2921);
  if(year>=1963){fetchOne('wind'+year,Uint8Array,70080,true);fetchOne('edge'+year,Uint8Array,8760,true)}
 }
 if(Y>=1963)for(const t of [start,start+26*hr])for(const s of season(t).slice(0,2))fetchOne(s+hemi,Uint8Array,17*3*96*80,true);
 const keys=Object.keys(files),vals=await Promise.all(Object.values(files));keys.forEach((k,i)=>files[k]=vals[i]);
 const main=files['mag'+epoch],next=files['mag'+(epoch+5)],alpha=clip((start-Date.UTC(epoch,0))/(Date.UTC(epoch+5,0)-Date.UTC(epoch,0)));
 const mag=Int16Array.from(main,(v,i)=>Math.round(mix(v,next[i],alpha)));
 const read=(a,i)=>(a[i]/63.75)**2;
 function conditions(ms){
  const y=YEAR(ms),u=(ms-Date.UTC(y,0))/hr,kp=files.kp[Math.floor((ms-base)/(3*hr))]/3;
  const m=files['mlt'+y],i=Math.floor(u/3),m0=m[i]/2400,m1=m[i+1]/2400;
  const mlt=(m0+((m1-m0+36)%24-12)*(u/3-i)+24)%24;
  const wind=files['wind'+y],j=2*Math.floor(u*4),ec=wind?.[j]*200;
  const [s,e,f]=season(ms),first=files[s+hemi],second=files[e+hemi];
  const source=first&&second?wind?.[j+1]||0:0;
  const edge=(files['edge'+y]?.[Math.floor(u)]||0)/3;
  return {mlt,kp,ec,first,second,f,source,edge}
 }
 function oval(ms){
  const {kp,source,ec,first,second,f,edge}=conditions(ms);
  const row=new Uint32Array(area);if(!Number.isFinite(kp)||kp>9)return {row,weight:0};
  const weight=source?clip((7.67-kp)/2.34)*clip((22500-ec)/7000):0;
  const z=files.zp,zi=Math.round(kp*3)*2*area;
  const c=source?clip(ec/1105.25,0,15.9999):0,ecBase=Math.floor(c),part=c-ecBase,stride=96*80*3;
  function ov(i,ch){
   i+=ch+ecBase*stride;
   const a=mix(first[i],second[i],f),b=mix(first[i+stride],second[i+stride],f);
   const val=mix(a,b,part);return ch===2?val/255:(val/63.75)**2
  }
  for(let k=0;k<96;k++){
   let start=0;
   while(start<70&&read(z,zi+2*(k*H+start))<.5)start++;
   const midnight=clip(Math.cos(k*Math.PI/48));
   const shift=edge&&kp>=5?clip(40+start/2-edge,0,12)*midnight**2*clip((kp-5)/2):0;
   for(let h=0;h<H;h++){
    const offset=k*H+h,b=zi+2*offset,oi=(k*80+h-20)*3;
    let q=read(z,b),energy=read(z,b+1),fraction=.45;
    if(weight>0){
     const weightHere=weight*clip((h-16)/5);
     if(h>=20){const eq=ov(oi,0);energy=mix(energy,ov(oi,1),weightHere);fraction=mix(.45,ov(oi,2),weightHere);q=mix(q,eq,weightHere)}
     else q*=1-weight;
    }
    if(shift>0){
     const off=Math.min(99,h+Math.round(shift*2));
     const s=zi+2*(k*H+off);
     const w=clip((76-(40+h*.5))/15);
     q=mix(q,read(z,s),w);energy=mix(energy,read(z,s+1),w)
    }
    const strength=clip((Math.sqrt(q)-.28)/2.25)*clip((h+1)/4);
    const green=strength*(.46+.54*clip(energy/2.8));
    const red=strength*(.075+.25*Math.exp(-energy/1.5)+.95*clip((kp-5)/3.5)**2);
    row[offset]=Math.round(green*255)|(Math.round(clip(red)*255)<<8)|(Math.round(clip(fraction)*255)<<16)|(Math.round(clip(energy/12)*255)<<24)
   }
  }
  return {row,weight}
 }
 return {mag,conditions,oval,hemi}
}
export async function install(start,latitude){
 const model=await prepare(start,latitude);
 let last,buf,visible=false,then=0,clock=0;
 const ui=document.createElement('details');
 ui.id='polar';
 ui.innerHTML=`<style>body>details#polar{display:block!important;pointer-events:auto;position:fixed;top:clamp(85px,14vh,132px);left:50%;transform:translateX(-50%);z-index:19;background:#0a1f31eb;color:#edf9ff;font:13px/1.5 system-ui;border-radius:18px;padding:8px 14px;max-width:88vw;width:max-content}#polar .modes{display:flex;gap:4px;margin:2px 0 8px}#polar .modes button{flex:1;min-height:44px;border:0;border-radius:12px;background:#233e54;color:white;font:600 14px system-ui;cursor:pointer}#polar .modes button[aria-pressed=true]{background:#9de6ff;color:#062235}#polar summary{cursor:pointer;text-align:center;color:#aff7de;font-weight:600}#polar a{color:#a3e6ff}#polar label{display:inline-flex;align-items:center;padding:6px 5px}#polar input{width:18px;height:18px}#polar p{margin:4px auto;max-width:310px}@media(max-width:620px){#polar{top:132px}}</style><summary>Aurora</summary><label><input type=checkbox checked> Aurora</label><label><input type=checkbox checked> Motion</label><div class="modes" role="group" aria-label="Sky appearance"><button type="button" data-mode="eye">Naked eye</button><button type="button" data-mode="photo">Camera</button></div><p></p><p>Illustrative curtains. Clouds and twilight can obscure them.</p><a href="./about.html#aurora" target="_blank">Science and sources</a>`;
 const [enable,motion]=ui.querySelectorAll('input');
 const caption=ui.querySelector('p');
 let a,b,reach;
 return {size,shader,get active(){return visible&&motion.checked&&enable.checked},
 mount(refresh){
  document.body.append(ui);
  ui.onchange=refresh;
  const mode=document.getElementById('nightMode');
  const buttons=ui.querySelectorAll('[data-mode]');
  function sync(){
   for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.mode===mode.value));
  }
  for(const b of buttons)b.onclick=()=>{
   mode.value=b.dataset.mode;
   mode.dispatchEvent(new Event('change',{bubbles:true}));
  };
  mode.addEventListener('change',sync);
  ui.addEventListener('toggle',sync);
  sync();
 },
 write(q,buffer,ms,pos,home,height,night,sun){
  const tick=900000,bin=Math.floor(ms/tick),offset=buffer.size-size;
  if(buffer!==buf){buf=buffer;q.writeBuffer(buf,offset+64,model.mag);last=null}
  const {mlt,kp,source,edge}=model.conditions(ms);
  if(last!==bin){
   a=last===bin-1?b:model.oval(bin*tick);
   b=model.oval((bin+1)*tick);
   q.writeBuffer(buf,offset+64+grid*4,a.row);
   q.writeBuffer(buf,offset+64+grid*4+area*4,b.row);
   // Skip animation when even the upper red layer is well below the horizon.
   reach=91;
   for(let j=0;j<area;j++){
    const h=j%100,level=40+h/2;
    for(const val of [a.row[j],b.row[j]]){
     if((val&255)>6)reach=Math.min(reach,level-15);
     if(((val>>>8)&255)>4)reach=Math.min(reach,level-22);
    }
   }
   last=bin;
  }
  const x=(pos.lon+540)%360/2,y=clip((pos.lat+90)/2,0,89.999);
  const mag=[0,1,2].map(ch=>{
   const get=(i,j)=>model.mag[6*(180*(Math.floor(y)+j)+(Math.floor(x)+i)%180)+ch]/32767;
   return mix(mix(get(0,0),get(1,0),x%1),mix(get(0,1),get(1,1),x%1),y%1)
  });
  const lon=Math.atan2(mag[1],mag[0]),lat=Math.atan2(mag[2],Math.hypot(...mag.slice(0,2)))/rad;
  const valid=Number.isFinite(kp)&&kp<=9;
  visible=valid&&night&&sun<-.055&&Math.abs(lat)>=reach;
  const now=performance.now();
  if(motion.checked)clock+=Math.min(.25,(now-then)/1000);then=now;
  q.writeBuffer(buf,offset,new Float32Array([+(visible&&enable.checked),clock,height,kp,Math.sin(home),Math.cos(home),Math.sin(pos.lat*rad),Math.cos(pos.lat*rad),pos.lon*rad,mlt,ms/tick-bin,Math.cos(lon),Math.sin(lon),0,0,0]));
  const method=(a.weight>0?(a.weight<1?'Blended':'OVATION-based')+' · '+['','hourly','mixed','5 min'][source]+' OMNI':'GUVI-based')+(edge&&kp>5?' · Dst input':'');
  const text=valid?'Aurora · Kp '+kp.toFixed(1)+(enable.checked?'':' · Off'):'Aurora · Data unavailable';
  if(ui.firstElementChild.nextElementSibling.textContent!==text)ui.querySelector('summary').textContent=text;
  const place=Math.hypot(...mag)>.8?lat.toFixed(1)+'° AACGM · '+((mlt+lon/rad/15+24)%24).toFixed(1)+' h magnetic local time':'Outside magnetic grid';
  const detail=valid?method+' · '+place+(!night?' · Check Stars and daylight':sun>=-.055?' · Bright sky':!visible?' · Outside estimated range':''):'No reconstruction for this interval.';
  if(caption.textContent!==detail)caption.textContent=detail;
 }}
}

export const shader=`
fn auVec(base:u32,idx:u32,w:f32)->vec3f{
 let i=base+3u*idx;
 let a=unpack2x16snorm(lunarMap[i]);
 let b=unpack2x16snorm(lunarMap[i+1u]);
 let c=unpack2x16snorm(lunarMap[i+2u]);
 return mix(vec3f(a,b.x),vec3f(b.y,c),w);
}
fn auField(base:u32,x:f32,y:f32,h:f32)->vec3f{
 let i=u32(x)%180u;let j=(i+1u)%180u;let k=min(u32(y),89u)*180u;
 let w=saturate((h-100.)/300.);
 return mix(mix(auVec(base,k+i,w),auVec(base,k+j,w),fract(x)),
 mix(auVec(base,k+i+180u,w),auVec(base,k+j+180u,w),fract(x)),min(1.,y-f32(k/180u)));
}
fn auOval(base:u32,x:f32,y:f32)->vec4f{
 let k=base+min(u32(y),98u);
 let i=k+100u*(u32(x)%96u);let j=k+100u*((u32(x)+1u)%96u);
 return mix(mix(unpack4x8unorm(lunarMap[i]),unpack4x8unorm(lunarMap[i+1u]),fract(y)),
 mix(unpack4x8unorm(lunarMap[j]),unpack4x8unorm(lunarMap[j+1u]),fract(y)),fract(x));
}
fn auBand(x:f32)->f32{return exp(-x*x);}
fn auLight(d:vec3f)->vec3f {
 let i=arrayLength(&lunarMap)-68356u;
 let cfg=bitcast<vec4f>(vec4u(lunarMap[i],lunarMap[i+1],lunarMap[i+2],lunarMap[i+3]));
 if(cfg.x<.5 || d.z< -.02 || s.sun.z> -.055 || skyRow(0u).w==0. || distance(d,s.moon.xyz)<s.moon.w){return vec3f(0.);}
 let pose=bitcast<vec4f>(vec4u(lunarMap[i+4],lunarMap[i+5],lunarMap[i+6],lunarMap[i+7]));
 let info=bitcast<vec4f>(vec4u(lunarMap[i+8],lunarMap[i+9],lunarMap[i+10],lunarMap[i+11]));
 let compass=bitcast<f32>(lunarMap[i+12]);
 let r=6371.+cfg.z;
 let ray=vec2f(dot(d.xy,vec2f(pose.x,-pose.y)),dot(d.xy,pose.yx));
 let len=max(.0001,length(ray));
 let t=cfg.y;
 var sum=vec3f(0.);
 // Fine parallel curtains in magnetic coordinates. Integrate through a thicker
 // volume than the basal arcs. Convergence comes from the ray path alone.
 let fine=smoothstep(.38,.72,d.z);
 let rate=mix(1.,2.,fine);
 let jitter=fract(52.982*fract(dot(d.xy,vec2f(54.27,8.27))));
 for(var j=0;j<i32(34.*rate);j++){
  let a=(f32(j)+.6*jitter)*.64/rate;
  let h=98.+a*5.+a*a*.424;
  let ds=sqrt(r*r*d.z*d.z+(6371.+h-r)*(6371.+h+r));
  let u=ds-r*d.z;
  let arc=atan2(u*len,r+u*d.z);let east=ray.x/len;let north=ray.y/len;
  let phi=asin(clamp(pose.z*cos(arc)+pose.w*sin(arc)*north,-1.,1.));
  let lam=info.x+atan2(east*sin(arc),pose.w*cos(arc)-pose.z*sin(arc)*north);
  let v0=auField(i+16u,fract(lam/6.2831853+.5)*180.,45.+degrees(phi)*.5,h);
  if(dot(v0,v0)<.25){continue;}
  let m=normalize(v0);let lat=abs(degrees(asin(clamp(m.z,-1.,1.))));
  if(lat<=40.){continue;}
  let lon=degrees(atan2(m.y,m.x));
  let nowcast=cfg.w<0.;let mx=select(fract((info.y+lon/15.)/24.)*96.,fract(lam/6.2831853)*96.,nowcast);
  let my=select(min(98.999,(lat-40.)*2.),clamp((abs(degrees(phi))-15.)*1.32,0.,98.999),nowcast);
  let oq=mix(auOval(i+49156u,mx,my),auOval(i+58756u,mx,my),info.z);
  if(oq.x+oq.y<.004){continue;}
  let l=degrees(atan2(m.y*info.w-m.x*compass,m.x*info.w+m.y*compass));
  let surge=.5+.5*sin(.23*t+.52*l+.76*sin(.17*t - .41*l));
  let ripple=l+.23*sin(1.26*l+.39*t)+.075*sin(3.7*l - .57*t);
  let fold=.48*sin(.83*l+.22*t)+.27*sin(2.11*ripple - .42*t)+.12*sin(4.2*ripple+.63*t);
  let b=sin(1.23*(lat-fold)+.82*sin(.91*lat+.18*l))*1.42;
  let train=ripple+.16*t+.18*sin(1.2*l - .53*t);
  let rays=sin(6.5*train+.7*sin(2.3*l))+.57*sin(10.3*train+.61*t+1.7*sin(3.73*l))+.3*sin(18.2*train - .48*t+sin(l*3.1));
  let flash=auBand((sin(1.38*l+.73*t+.8*sin(.38*t - l)) - .72)/.32);
  let power=(.62+.55*surge)*(.76+.28*rays+.12*rays*rays+.45*flash);
  let sharp=(.18+.82*oq.z)*(1.-smoothstep(84.,90.,lat));
  let sheet=mix(.42,auBand(b/.41)+.18,sharp);
  let altitude=clamp(114.+12.*log(4./max(.4,12.*oq.w)),106.,145.);
  let green=oq.x*(.8+.53*flash)*sheet*auBand((h-altitude)/18.);
  let red=oq.y*(.74+.35*surge)*(.38*sheet+.14)*auBand((h-235.)/76.);
  let pink=oq.x*sharp*sheet*auBand((h-altitude+10.)/7.);
  if(fine>0. && abs(b)<3.){
    let v=lat - 52.78;
    let x1=l*.68+.054*sin(4.*v+.22*t)+.025*t;
    let y1=v+.08*sin(3.8*l - .37*t)+.018*t;
    let w=sin(x1*31.+y1*13.)+.68*sin(34.*y1 - 17.*x1)+.55*sin(x1*49.+y1*36.+.42*t)+.36*sin(76.*x1 - y1*21.);
    let strand=pow(max(0.,w*.49),3.);
    let ribbon=b+.62+.24*sin(l*4.8+.27*t)+.09*sin(l*8.1 - .65*t);
    let env=(.17*auBand(ribbon/1.3)+1.15*auBand(ribbon/.37)+.56*auBand((ribbon - .94)/.26))*(.87+.32*sin(7.*l+.38*t));
    let tint=mix(vec3f(.18,1.,.54),vec3f(.91,.10,.56),smoothstep(136.,232.,h));
    sum+=fine*sharp*oq.x*env*strand*tint*auBand((h - 176.)/78.)*(5.+.848*a)*.64/rate*3.1;
  }
  sum+=(vec3f(.18,1.,.44)*green+vec3f(1.,.055,.27)*red*.73+vec3f(.9,.05,.65)*pink*.72)*power*.64/rate*(5.+.848*a)*min(4.,(6371.+h)/ds);
 }
 let tr=exp(-.078/max(.02,d.z+.027))*(1.-smoothstep(-.21,-.055,s.sun.z));
 let c=sum*tr*.012;
 let eye=mix(vec3f(dot(c,vec3f(.13,.6,.11))),c,.28)*.32;
 return select(eye,c,skyRow(0u).w<0.);
}
`;
