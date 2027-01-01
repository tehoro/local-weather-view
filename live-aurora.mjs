import {shader} from './aurora.mjs?v=75c0c1cf55ab';
const rad=Math.PI/180,clip=(v,l=0,h=1)=>Math.min(h,Math.max(l,v)),mix=(a,b,t)=>a+(b-a)*t;
const YEAR=ms=>new Date(ms).getUTCFullYear(),hr=3600000,day=hr*24,base=Date.UTC(1939,0);
const N=180*91,W=96,H=100,grid=N*3,area=W*H;
export const size=4*(grid+2*area+16);
export async function prepare(start,lat,load=async file=>{
 const r=await fetch('./aur-data/'+file+'.bin',{signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error(file);return r.arrayBuffer()
}){
 const files={},fetchOne=(name,type,n,optional=false)=>files[name]??=(async()=>{
  try{const a=new type(await load(name));if(a.length<n)throw Error(name);return a}catch(e){if(!optional)throw e;return null}
 })();
 const Y=YEAR(start+12*hr),epoch=clip(Math.floor(Y/5)*5,1940,2025),hemi=+(lat>=0);
 fetchOne('zp',Uint8Array,28*area*2);
 for(const year of [2025,2030])fetchOne('mag'+year,Int16Array,6*N);
 for(const yr of [2026,2027])fetchOne('mlt'+yr,Uint16Array,2921);
 const keys=Object.keys(files),vals=await Promise.all(Object.values(files));keys.forEach((k,i)=>files[k]=vals[i]);
 const main=files['mag'+epoch],next=files['mag'+(epoch+5)],alpha=clip((start-Date.UTC(epoch,0))/(Date.UTC(epoch+5,0)-Date.UTC(epoch,0)));
 const mag=Int16Array.from(main,(v,i)=>Math.round(mix(v,next[i],alpha)));
 const read=(a,i)=>(a[i]/63.75)**2;
 function conditions(ms,kp){
  const y=YEAR(ms),u=(ms-Date.UTC(y,0))/hr;
  const m=files['mlt'+y];if(!m)return {mlt:NaN,kp:NaN};const i=Math.floor(u/3),m0=m[i]/2400,m1=m[i+1]/2400;
  const mlt=(m0+((m1-m0+36)%24-12)*(u/3-i)+24)%24;
  return {mlt,kp,source:0,edge:0}
 }
 function oval(ms,k){
  const {kp,mlt}=conditions(ms,k);
  const row=new Uint32Array(area);if(!Number.isFinite(kp)||kp>9)return {row,weight:0};
  {const z=files.zp,zi=Math.round(kp*3)*2*area;
  for(let offset=0;offset<area;offset++){
    const h=offset%H,b=zi+2*offset;
    let q=read(z,b),energy=read(z,b+1),fraction=.45;
    const strength=clip((Math.sqrt(q)-.28)/2.25)*clip((h+1)/4);
    const green=strength*(.46+.54*clip(energy/2.8));
    const red=strength*(.075+.25*Math.exp(-energy/1.5)+.95*clip((kp-5)/3.5)**2);
    row[offset]=Math.round(green*255)|(Math.round(clip(red)*255)<<8)|(Math.round(clip(fraction)*255)<<16)|(Math.round(clip(energy/12)*255)<<24)
   }
  }
  return {row}
 }
 return {mag,conditions,oval,hemi}
}
export async function install(start,latitude,api){
 const state={on:true,move:true};
 let model,controller,buffer,prev,enabled=false,clock=0,then=0;
 return {shader,size,get active(){return enabled&&state.move},
 mount(fn){
  prepare(start,latitude).then(m=>{
   controller=planner(m,api,state,fn);model=m;fn()
  }).catch(err=>console.warn('Aurora guidance unavailable',err))
 },
 write(q,buf,ms,pos,home,height,night,sun){
  const base=buf.size-size;
  if(!model){q.writeBuffer(buf,base,new Float32Array(4));return}
  if(buf!==buffer){buffer=buf;q.writeBuffer(buf,base+64,model.mag);prev=null}

  const c=controller?.current(ms,pos);
  enabled=!!(night&&sun<-.055&&state.on&&c);
  const now=performance.now();
  if(state.move)clock+=Math.min(.25,(now-then)/1000);then=now;
  if(!enabled){q.writeBuffer(buf,base,new Float32Array(4));return}
  const key=c.row||c.kp;
  if(prev!==key){
   const row=c.row||model.oval(ms,c.kp).row;
   q.writeBuffer(buf,base+64+grid*4,row);
   q.writeBuffer(buf,base+64+(grid+area)*4,row);prev=key
  }
  const {mlt}=model.conditions(ms,c.kp),lon=magnetic(model,pos).lon*rad;
  q.writeBuffer(buf,base,new Float32Array([1,clock,height,c.row?-1:c.kp,Math.sin(home),Math.cos(home),Math.sin(pos.lat*rad),Math.cos(pos.lat*rad),pos.lon*rad,mlt,0,Math.cos(lon),Math.sin(lon),0,0,0]))
 }}
}
function magnetic(model,p){
 const x=(p.lon+540)%360/2,y=clip((p.lat+90)/2,0,89.999);
 const mag=[0,1,2].map(ch=>{
  const get=(i,j)=>model.mag[6*(180*(Math.floor(y)+j)+(Math.floor(x)+i)%180)+ch]/32767;
  return mix(mix(get(0,0),get(1,0),x%1),mix(get(0,1),get(1,1),x%1),y%1)
 });
 return {lon:Math.atan2(mag[1],mag[0])/rad,lat:Math.atan2(mag[2],Math.hypot(...mag.slice(0,2)))/rad}
}
import {lunarSky} from './moon.mjs?v=75c0c1cf55ab';
import {sunAt} from './sky-day.mjs?v=75c0c1cf55ab';
const minute=60000,quarter=15*minute;
const distancePoint=(p,b,d)=>{
 const a=b*rad,f=p.lat*rad,s=d/6371;
 const l=Math.asin(clip(Math.sin(f)*Math.cos(s)+Math.cos(f)*Math.sin(s)*Math.cos(a),-1,1));
 return {lat:l/rad,lon:(p.lon+540+Math.atan2(Math.sin(a)*Math.sin(s)*Math.cos(f),Math.cos(s)-Math.sin(f)*Math.sin(l))/rad)%360-180}
};
export function geoRow(source,sign){
 // Smooth the source 1-degree grid before mapping to the display texture.
 const row=new Uint32Array(area);
 for(let x=0;x<W;x++)for(let y=0;y<H;y++){
  const i=Math.round(360*x/W),j=90+sign*Math.round(15+y/1.32);
  let sum=0,n=0;
  for(let dx=-2;dx<=2;dx++)for(let dy=-1;dy<=1;dy++){
   const weight=(3-Math.abs(dx))*(2-Math.abs(dy));
   sum+=source[((i+dx+360)%360)*181+clip(j+dy,0,180)]*weight;n+=weight;
  }
  const light=clip(sum/n/70);
  row[x*H+y]=Math.round(255*light)|(Math.round(255*light*(.19+.65*clip((58-Math.abs(j-90))/9)))<<8)|(140<<16)|(76<<24)
 }
 return row
}
export function samplePoints(model,p,terrain){
 const points=[];
 for(let b=0;b<360;b+=15){
  const horizon=Math.max(2,terrain?.(b)||0);
  for(const d of [0,80,170,270,400,550,725,925,1150,1400,1650,1900]){
   if(d===0&&b!==0)continue;
   const g=distancePoint(p,b,d),m=magnetic(model,g);
   if(Math.abs(m.lat)<40||m.lat*p.lat<0)continue;
   const alt=h=>Math.atan2((6371+h)*Math.cos(d/6371)-6371,(6371+h)*Math.sin(d/6371))/rad;
   const green=alt(114),red=alt(235);
   if(red<horizon)continue;
   const trans=e=>e<horizon?0:Math.exp(-.115/Math.max(.01,Math.sin(e*rad)));
   points.push({b,green,red,tg:trans(green),tr:trans(red),x:m.lon/15,y:clip(Math.round((Math.abs(m.lat)-40)*2),0,99),geo:Math.round((g.lon+360)%360/3.75)%96*100+clip(Math.round((Math.abs(g.lat)-15)*1.32),0,99)})
  }
 }
 return points
}
const gridCache=new Map();
function geomagnetic(model,kp){
 const k=Math.round(kp*3)/3;
 if(!gridCache.has(k))gridCache.set(k,model.oval(Date.UTC(2026,0),k).row);
 return gridCache.get(k)
}
export function assess(model,p,points,ms,kp,row){
 const sun=sunAt(ms,p.lat,p.lon,0)[2];
 if(sun>=-.105||!points.length||(!row&&!Number.isFinite(kp)))return null;
 const moon=lunarSky(ms,p,0,0);
 const dark=clip((-sun-.105)/.15)*(1-.44*Math.max(0,moon[2])*moon[7]);
 const mlt=model.conditions(ms,kp).mlt;if(!Number.isFinite(mlt))return null;const oval=row||geomagnetic(model,kp);
 let score=0,bearing=0,elevation=0;
 for(const a of points){
  const v=oval[row?a.geo:Math.round((mlt+a.x+24)%24*4)%96*100+a.y];
  const g=(v&255)*a.tg/255,r=((v>>>8)&255)*a.tr/255;
  const value=(Math.max(g,r)+.24*Math.min(g,r))*dark;
  if(value>score){score=value;bearing=a.b;elevation=g>=r?a.green:a.red}
 }
 return {ms,kp,row,score,bearing,elevation};
}
const threshold=.115;
const strength=s=>s>=.55?'Very favourable':s>=.28?'Favourable':s>=threshold?'Possible':'Unlikely';
async function weather(points){
 const q=new URLSearchParams({latitude:points.map(p=>p.lat.toFixed(2)).join(','),longitude:points.map(p=>p.lon.toFixed(2)).join(','),hourly:'cloud_cover,visibility,precipitation',timeformat:'unixtime',timezone:'UTC',forecast_days:5});
 const r=await fetch('https://api.open-meteo.com/v1/forecast?'+q,{signal:AbortSignal.timeout(8500)});
 if(!r.ok)throw Error('Cloud guidance unavailable');
 const result=await r.json();
 const list=Array.isArray(result)?result:[result];
 if(list.length!==points.length)throw Error();
 return list.map(({hourly:h})=>ms=>{
  const i=h.time.indexOf(Math.round(ms/hr)*3600),cloud=h.cloud_cover[i],vis=h.visibility[i],rain=h.precipitation[i];
  if(!Number.isFinite(cloud))return null;
  return {cloud,vis,trans:(1-.96*cloud/100)*clip((vis??30000)/18000,.12,1)/(1+(rain||0)*.6)}
 })
}
function planner(model,api,state,refresh){
 const {scene,bar,endMinute,horizon}=api;
 const start=api.origin,end=start+endMinute*minute;
 const format=new Intl.DateTimeFormat('en-GB',{timeZone:scene.zone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const time=ms=>format.format(ms);
 const ui=document.createElement('details');
 ui.id='forecastAu';ui.hidden=true;
 ui.innerHTML=`<summary>Aurora</summary>
 <div class="inside"><strong></strong><p class="forecast"></p>
 <div class="actions"><button id="pointAu">Find aurora</button><button id="bestAu">Best time</button><button id="nearAu">Nearby</button></div>
 <div class="appearance"><button data-mode="eye">Naked eye</button><button data-mode="photo">Camera</button></div>
 <label><input type="checkbox" checked> Aurora</label> <label><input type="checkbox" checked> Motion</label>
 <label id="clearAurora" hidden><input type="checkbox"> Show clear-sky potential</label>
 <div class="places" role="status"></div>
 <small></small>
 <footer><a href="./about.html#live-aurora" target="_blank">Sources</a> · <a href="https://www.swpc.noaa.gov/products/aurora-30-minute-forecast" target="_blank">NOAA</a> · <a href="https://open-meteo.com/" target="_blank">Open-Meteo</a></footer></div>`;
 document.body.append(ui);
 const sel=s=>ui.querySelector(s),title=sel('summary'),message=sel('.forecast'),best=sel('#bestAu'),find=sel('#pointAu'),near=sel('#nearAu'),out=sel('.places');
 const [on,move]=ui.querySelectorAll('input'),mode=document.getElementById('nightMode'),stars=document.getElementById('nightSky');
 const override=sel('#clearAurora input');
 sel('#clearAurora').hidden=!scene.global;
 override.onchange=()=>{cursor=null;refresh()};
 const track=document.createElement('div');track.id='auTrack';bar.after(track);
 const position=()=>{
  track.style.left=bar.offsetLeft+'px';track.style.width=bar.offsetWidth+'px';track.style.top=(bar.offsetTop+bar.offsetHeight/2+10)+'px'
 };
 new ResizeObserver(position).observe(bar);position();
 function sync(){for(const b of ui.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode.value))}
 for(const b of ui.querySelectorAll('[data-mode]'))b.onclick=()=>{mode.value=b.dataset.mode;mode.dispatchEvent(new Event('change',{bubbles:true}))};
 mode.addEventListener('change',sync);sync();
 on.onchange=()=>{state.on=on.checked;refresh()};
 move.onchange=()=>{state.move=move.checked;refresh()};
 let cloudTime=0,rows=[],checked=0,oval,gridTime=0,lastFetch=0,weatherFor,weatherKey='',cursor,point,points,slots=[],winner,locationKey='',revision=0,latest,job,ready=false;
 const nearKey=p=>[p.lat.toFixed(2),p.lon.toFixed(2)].join(',');
 function local(ms){
  const now=Date.now();
  if(ms<now-quarter||ms>now+72*hr||ms<start||ms>end)return {};
  const row=oval&&now-gridTime<15*minute&&Math.abs(oval.valid-ms)<=quarter&&now<=oval.valid+quarter?oval.row:null;
  const item=now-checked<45*minute&&rows.find(([t])=>t<=ms&&ms<t+3*hr);
  return {row,kp:item?.[1],kind:item?.[2]}
 }
 function visibility(ms,p=point,samples=points,weather=weatherFor){
  const {kp,row,kind}=local(ms);
  if(!row&&!Number.isFinite(kp))return;
  const v=assess(model,p,samples,ms,kp,row);
  if(!v||v.score<threshold)return;
  const wx=weather?.(ms);
  return {...v,kind,wx,rank:v.score*(wx?.trans??1)}
 }
 function scan(){
  if(!point||!ready)return;
  cursor=null;slots=[];winner=null;
  const now=Date.now();
  const marks=[];
  for(let ms=start;ms<=end;ms+=quarter){
   if(ms<now-quarter)continue;
   const v=visibility(ms);if(!v)continue;
   slots.push(v);
   if(ms>=now&&(!winner||v.rank>winner.rank))winner=v;
   const x=(ms-start)/(end-start)*100,dx=quarter/(end-start)*50;
   marks.push('<i style="left:'+Math.max(0,x-dx)+'%;width:'+Math.min(100-x+Math.min(dx,x),2*dx)+'%;opacity:'+(v.rank<threshold?.4:1)+'"></i>');
  }
  track.innerHTML=marks.join('');position();
  if(slots.length&&weatherKey!==nearKey(point)){
   const key=weatherKey=nearKey(point);cloudTime=Date.now();
   weather([point]).then(([fn])=>{if(key===weatherKey){weatherFor=fn;scan();refresh()}}).catch(()=>{if(key===weatherKey){cloudTime=0;weatherFor=null;cursor=null;refresh()}})
  }
 }
 function show(ms,v){
  ui.hidden=!v&&!winner;
  if(ui.hidden)return;
  const label=!state.on?'Off':!stars.checked?'Stars off':v?(v.wx?strength(v.rank):'Clear-sky potential'):'Later';
  const txt='Aurora · '+label;
  if(title.textContent!==txt)title.textContent=txt;
  const a=v||winner;
  const modelName=a.row?'NOAA OVATION · valid '+time(oval.valid):'NOAA Kp '+a.kp.toFixed(1)+' · '+(a.kind==='predicted'?'3-hour outlook':a.kind);
  const sky=a.wx?.local?'Local model · '+(a.wx.trans<.15?'Obscured':a.wx.trans<.7?'Partly obscured':'Little cloud in this direction'):v&&!scene.global?'Local cloud unavailable':a.wx?'Open-Meteo · Cloud '+a.wx.cloud+'%'+(a.wx.vis!=null?' · Visibility '+(a.wx.vis/1000).toFixed(0)+' km':''):weatherFor===null?'Cloud guidance unavailable':'Checking clouds…';
  const where=a.elevation>75?'Overhead':a.bearing+'° · '+Math.round(a.elevation)+'° up';
  const text=(v?'Selected · ':'Next best · ')+time(a.ms)+' · '+where;
  if(sel('strong').textContent!==text)sel('strong').textContent=text;
  const d=modelName+'\n'+sky+(winner&&v?'\nBest remaining · '+time(winner.ms):'');
  if(message.textContent!==d)message.textContent=d;
  if(best.disabled===!!winner)best.disabled=!winner;if(find.disabled===!!v)find.disabled=!v;
  const info=(!stars.checked?'Turn Stars on in Layers. ':'')+(scene.global?'Clear-sky terrain. ':'')+'Illustrative curtains. '+(a.wx?.local?'Best time and Nearby use Open-Meteo. ':a.wx?'Open-Meteo guidance is separate from the scene. ':'Clear-sky potential only. ')+(a.rank<threshold?(scene.global?'Poor visibility expected.':'Poor visibility expected. Turn Clouds off to inspect the clear-sky view.'):'');
  if(sel('small').textContent!==info)sel('small').textContent=info;
 }
 find.onclick=()=>{if(latest){if(!stars.checked)stars.click();if(!state.on)on.click();api.aim(latest.bearing,Math.min(74,latest.elevation+5));ui.open=false}};
 best.onclick=()=>{if(!winner)return;api.aim(winner.bearing,Math.min(74,winner.elevation+5));api.seek(Math.round((winner.ms-start)/minute));ui.open=false};
 near.onclick=async()=>{
  const a=latest||winner;if(!a)return;
  const rev=revision;near.disabled=true;out.textContent='Checking cloud within 40 km…';
  try{
   const ps=[point,...Array.from({length:8},(_,j)=>distancePoint(point,j*45,40))];
   const forecasts=await weather(ps);
   if(rev!==revision)return;
   const vals=ps.map((p,i)=>{
    const v=visibility(a.ms,p,samplePoints(model,p),forecasts[i]);
    return v?.wx?{...v,p,i}:null
   }).filter(Boolean).sort((x,y)=>y.rank-x.rank);
   const here=vals.find(v=>!v.i);
   out.textContent=time(a.ms)+' · Open-Meteo, terrain unchecked. ';
   const results=vals.filter(v=>v.i&&v.rank>=threshold&&(!here||v.rank>here.rank*1.08)).slice(0,3);
   if(!results.length)out.textContent+=vals.length?'No clear improvement nearby.':'No usable nearby guidance.';
   for(const v of results){
    const l=document.createElement('a'),u=new URL(location.href);
    for(const k of ['flyX','flyY','night','name','cycle'])u.searchParams.delete(k);
    const minutes=Math.round((a.ms-start)/minute);
    const params={lat:v.p.lat.toFixed(4),lon:v.p.lon.toFixed(4),axis:v.bearing,bearing:v.bearing,pitch:Math.min(74,Math.round(v.elevation+5)),step:Math.floor(minutes/api.interval)+api.first,minute:minutes%api.interval,spacing:api.interval};
    if(scene.global)params.start=start;else params.cycle=scene.run.replace(/\D/g,'').slice(0,10);
    for(const [k,x] of Object.entries(params))u.searchParams.set(k,x);
    l.href=u.href;l.textContent='40 km '+['N','NE','E','SE','S','SW','W','NW'][v.i-1]+' · '+v.wx.cloud+'% cloud · '+params.lat+', '+params.lon+' ↗';out.append(l)
   }
  }catch{out.textContent='Nearby guidance unavailable. Try again later.'}
  finally{near.disabled=false}
 };
 async function fetchSpace(){
  if(document.hidden||!point)return;
  const now=Date.now();
  if(Math.abs(magnetic(model,point).lat)<18||end<now-quarter||start>now+72*hr)return;
  if(weatherKey && now-cloudTime>30*minute)weatherKey='';
  if(now-lastFetch>14*minute){
   try{
    const r=await fetch('https://lwv-aurora.neilgordon.workers.dev/kp',{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error();
    const d=await r.json();rows=d.rows;checked=d.checked;lastFetch=now;
   }catch{if(now-checked>45*minute)rows=[]}
  }
  const nightSoon=[0,30,60,90].some(n=>sunAt(now+n*minute,point.lat,point.lon,0)[2]<-.105);
  if(nightSoon&&Math.abs(magnetic(model,point).lat)>19&&end>now-quarter){
   try{
    const r=await fetch('https://lwv-aurora.neilgordon.workers.dev/oval',{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error();
    const data=new Uint8Array(await r.arrayBuffer());if(data.length!==65160)throw Error();
    oval={valid:+r.headers.get('X-Valid'),row:geoRow(data,Math.sign(latitude))};gridTime=now;
   }catch{if(now-gridTime>15*minute)oval=null}
  }
  ready=true;scan();refresh();
 }
 let busy=false;
 async function load(){if(busy)return;busy=true;try{await fetchSpace()}finally{busy=false}}
 setInterval(load,300000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()});
 return {current(ms,pos){

  const key=[pos.lat.toFixed(3),pos.lon.toFixed(3),Math.round(api.altitude()/25)].join(',');
  if(locationKey!==key){
   const initial=!point;locationKey=key;revision++;cursor=null;winner=null;track.replaceChildren();point={lat:pos.lat,lon:pos.lon};out.textContent='';
   if(nearKey(point)!==weatherKey){weatherFor=undefined;weatherKey=''}
   points=samplePoints(model,point,horizon);
   clearTimeout(job);job=setTimeout(()=>{scan();refresh()},500);
   if(initial||!ready&&!busy)load()
  }
  if(!ready)return;
  const tick=Math.floor(ms/minute);
  if(cursor!==tick){cursor=tick;latest=visibility(ms,point,points,scene.global?weatherFor:null);
   if(latest&&!scene.global){
    latest.wx=sightline(api.cloudPath(latest.bearing),latest.elevation);
    latest.rank=latest.score*(latest.wx?.trans??1);
   }}
  show(ms,latest)
  if(latest?.wx&&latest.rank<threshold&&(scene.global?!override.checked:document.getElementById('clouds')?.checked))return;
  return latest
 }}
}


// Sample the same packed cloud and snow fields as ray.wgsl along the
// predicted viewing direction. This estimates attenuation, not cloud cover.
const density=Float32Array.from({length:256},(_,n)=>Math.expm1(n/20)/1e4);
export function sightline({a,b,f,x,y,z,angle},elevation){
 if(!a||!Number.isFinite(elevation))return null;
 const dx=Math.cos(angle)*Math.cos(elevation*rad),dy=Math.sin(angle)*Math.cos(elevation*rad),dz=Math.sin(elevation*rad);
 const mass=(r,i)=>density[r[i]]+.11*density[r[i+1]];
 let depth=0;
 for(let t=.05;t<=64;t+=.1){
  const u=32+x/1000+t*dx,v=32+y/1000+t*dy,h=z/1000+t*dz;
  if(h>=16||Math.min(u,v)<0||Math.max(u,v)>=63)break;
  if(h<0)continue;
  const w=h<=8?h*10:80+(h-8)*5;
  for(let j=0;j<8;j++){
   const X=j&1,Y=(j>>1)&1,Z=j>>2;
   const i=2*(Math.floor(u)+X+64*(Math.floor(v)+Y+64*(Math.floor(w)+Z)));
   const weight=(X?u%1:1-u%1)*(Y?v%1:1-v%1)*(Z?w%1:1-w%1);
   depth+=.9*weight*(b&&f?mix(mass(a,i),mass(b,i),f):mass(a,i));
  }
  if(depth>8)break;
 }
 return {local:true,trans:Math.exp(-depth)}
}
