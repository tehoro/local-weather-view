// D3 Celestial XHIP and constellation lines. See stars-LICENSE.txt.
import {project,sightEntries} from './landmarks.js?v=fbf917aba90b';
const planets=['Mercury','Venus','Mars','Jupiter','Saturn'];
const rad=Math.PI/180,cos=Math.cos,sin=Math.sin;
function vector([a,b,m]){
  const x=cos(a*rad)*cos(b*rad),y=sin(a*rad)*cos(b*rad),z=sin(b*rad);
  return [x,y,z,m];
}
export function direction(star,sky){
  return rotate(vector(star),sky,false);
}
function rotate([x,y,z,m],sky,cull=true){
  const w=x*sky[2]+y*sky[6]+z*sky[10];
  if(cull&&w<-.02)return null;
  const u=x*sky[0]+y*sky[4]+z*sky[8],v=x*sky[1]+y*sky[5]+z*sky[9];
  // Invert the same refraction correction as the stellar atlas.
  const trueEl=Math.atan2(w,Math.hypot(u,v));
  let el=trueEl;
  for(let i=0;i<4;i++){
    const h=Math.max(-.5,el/rad);
    el=trueEl+.000290888*sky[7]/Math.tan(rad*Math.min(90,h+7.31/(h+4.4)));
  }
  const k=cos(el)/Math.max(1e-9,Math.hypot(u,v));
  return [u*k,v*k,sin(el),m];
}
const shader=`
@group(0) @binding(20) var<storage,read_write> guides:array<vec4f>;
@compute @workgroup_size(64)
fn guideSight(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 if(i>=arrayLength(&guides)){return;}
 let d=guides[i].xyz;
 let mag=guides[i].w;
 guides[i].w=0.;
 if(d.z<=0. || distance(d,s.moon.xyz)<s.moon.w){return;}
 let el=asin(clamp(d.z,0.,1.))*57.29578;
 let am=1./max(.025,d.z+.50572*pow(el+6.07995,-1.6364));
 let glare=pow(s.lunarSun.w,3.)*smoothstep(-.01,.25,s.moon.z)*(1.35+2.4*exp(-3.2*distance(d,s.moon.xyz)));
 let limit=6.4-cityPenalty(d)-1.086*.012*skyRow(2u).w*am-glare-10.9*smoothstep(-.29,.01,s.sun.z);
 if(mag>limit+.15){return;}
 let f=dot(d.xy,vec2f(cos(s.cam.x),sin(s.cam.x)));
 let scale=s.screen.x/(s.cam.z*(f*cos(s.cam.y)+d.z*sin(s.cam.y)));
 let uv=.5*s.screen.xy+scale*vec2f(dot(d.xy,vec2f(sin(s.cam.x),-cos(s.cam.x))),f*sin(s.cam.y)-d.z*cos(s.cam.y));
 let dims=textureDimensions(buildings);
 if(dims.x>1u && textureLoad(buildings,vec2i(uv*vec2f(dims)/s.screen.xy),0).w!=0.){return;}
 let eye=vec3f(s.flight.xy,eyeHeight+s.screen.w);
 var t=.004;
 var tau=0.;
 for(var j=0;j<680;j++){
   if(t>horizonRange()){break;}
   let p=eye+t*d;
   if(p.z+t*t/12742.<height(p.xy)){return;}
   if(p.z>16. || (p.z>9. && (s.sun.w==0. || t>50.))){break;}
   let step=min(.35,.012+t*.012);
   if(s.sun.w>0. && weatherEdge(p)<31.5){
     let q=volume(p).x;
     if(q>.00001){tau+=step*cloudExtinction(p,q,cloudWarp(p),drift(p.z));}
     if(tau>1.35){return;}
   }
   t+=step;
 }
 let haze=max(0.,abs(skyRow(0u).w)-1.)*am;
 guides[i].w=(1.-smoothstep(limit-.65,limit+.2,mag))*exp(-tau-.55*haze)
             *smoothstep(0.,.045,d.z)*(1.-smoothstep(-.095,.003,s.sun.z));
}`;
export function candidates(figures,sky,view){
 return frameFor(prepare(figures),sky,view);
}
function prepare(figures){
 return figures.map(([name,stars,edges])=>[name,stars.map(vector),edges]);
}
function frameFor(figures,sky,view){
 const points=[],groups=[];
 function add(d,key){
  if(!d||d[2]<=0)return null;
  const xy=project({x:d[0],y:d[1],z:d[2]},view);
  if(!xy||xy.x<0||xy.x>view.w||xy.y<0||xy.y>view.h)return null;
  points.push(d);
  return {x:xy.x,y:xy.y,i:points.length-1,m:d[3],key};
 }
 planets.forEach((name,j)=>{
  const p=add(sky.subarray(12+4*j,16+4*j),name);
  if(p)groups.push({name,planet:true,anchors:[p],lines:[]});
 });
 for(const [name,stars,edges] of figures){
  const anchors=stars.map(s=>add(rotate(s,sky),s));
  const lines=[];
  for(const key of edges){
   const [i,j]=key;
   const a=anchors[i],b=anchors[j];
   if(!a||!b)continue;
   lines.push({a,b,key});
  }
  if(lines.length)groups.push({name,anchors:anchors.filter(Boolean),lines});
 }
 return {points,groups};
}
// Only transmission is asynchronous. Keys refer to the catalogue, never
// to positions in a cropped frame, which change as stars enter or leave.
export function sampleFrame({points,groups}){
 const rays=points.slice(),keys=Array(points.length);
 for(const g of groups){
  for(const p of g.anchors)keys[p.i]=p.key;
  for(const {a,b,key} of g.lines){
   const u=points[a.i],v=points[b.i];
   const n=Math.max(2,Math.min(12,Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/24)));
   for(let k=1;k<n;k++){
    const xyz=[0,1,2].map(t=>u[t]*(n-k)+v[t]*k),r=Math.hypot(...xyz);
    rays.push([...xyz.map(t=>t/r),Math.min(a.m,b.m)]);
    keys.push(key);
   }
  }
 }
 return {rays,keys};
}
export function visibility(keys,values){
 const opacity=new Map();
 keys.forEach((key,i)=>{
  if(key!==undefined)opacity.set(key,Math.min(opacity.get(key)??1,values[4*i+3]));
 });
 return opacity;
}
function draw(layer,{groups},values,view,placements){
 const ctx=layer.getContext('2d'),ratio=Math.min(2,devicePixelRatio);
 const {w,h}=view;
 if(layer.width!==Math.round(w*ratio)||layer.height!==Math.round(h*ratio)){
  layer.width=Math.round(w*ratio);layer.height=Math.round(h*ratio);
 }
 ctx.setTransform(ratio,0,0,ratio,0,0);
 ctx.clearRect(0,0,w,h);
 const alpha=p=>values.get(p.key)??0,names=[],strokes=[];
 ctx.lineWidth=1.15;ctx.lineCap='round';ctx.setLineDash([1,5]);
 ctx.strokeStyle='#add9fa';
 for(const g of groups){
  const visible=new Set();
  if(g.planet&&alpha(g.anchors[0])>.15)visible.add(g.anchors[0]);
  for(const line of g.lines){
   const {a,b}=line;
   const opacity=Math.min(alpha(a),alpha(b),alpha(line));
   if(opacity<.11)continue;

   visible.add(a);visible.add(b);
   const dx=b.x-a.x,dy=b.y-a.y,r=Math.hypot(dx,dy);
   if(r<9)continue;
   strokes.push([a,b]);
   ctx.globalAlpha=.55*opacity;
   ctx.beginPath();ctx.moveTo(a.x+4*dx/r,a.y+4*dy/r);ctx.lineTo(b.x-4*dx/r,b.y-4*dy/r);ctx.stroke();
  }
  if(visible.size<(g.planet?1:Math.min(3,g.anchors.length)))continue;
  const pts=[...visible].sort((a,b)=>a.m-b.m);
  names.push({...g,pts,score:(g.planet?100:0)+(g.name==='Southern Cross'?20:0)+Math.min(6,pts.length)-pts[0].m});
 }
 const bounds=layer.getBoundingClientRect(),avoid=[...document.querySelectorAll('#top .orb,#titleBlock,.flightDeck,#transport,#strip,#buildingCredit,#linzCredit,#aerialCredit,#waterCredit,#landmarks span')].filter(e=>e.getClientRects().length).map(e=>{
   const r=e.getBoundingClientRect();return [r.left-bounds.left,r.top-bounds.top,r.right-bounds.left,r.bottom-bounds.top];
 });
 ctx.setLineDash([]);ctx.textBaseline='middle';ctx.textAlign='center';
 const used=new Set();
 for(const {name,pts,planet} of names.sort((a,b)=>b.score-a.score)){
  if(used.has(name)||(!planet&&used.size>=Math.max(4,Math.floor(w/135))))continue;
  ctx.font=planet?'600 15px system-ui':'500 14px system-ui';
  const half=ctx.measureText(name).width/2+7;
  const prev=placements.get(name);
  if(prev)pts.sort((a,b)=>Number(b.key===prev.key)-Number(a.key===prev.key));
  const offsets=[[half+8,0],[-half-8,0],[0,-21],[0,21]];
  outer:for(const p of pts){
   if(alpha(p)<.22)continue;
   for(let i=0;i<4;i++){
    const side=(i+(prev?.key===p.key?prev.side:0))%4;
    const [dx,dy]=offsets[side];
    const x=p.x+dx,y=p.y+dy;
    if(x-half<5||x+half>w-5||y<15||y>h-15||
      avoid.some(([l,t,r,b])=>x+half>l&&x-half<r&&y+13>t&&y-13<b)||
      groups.some(g=>g.anchors.some(a=>alpha(a)>.15&&Math.abs(x-a.x)<half&&Math.abs(y-a.y)<10)))continue;
    // Prefer space beside the figure over a name printed across a line.
    if(!planet && strokes.some(([a,b])=>{
      const dx=(b.x-a.x)/half,dy=(b.y-a.y)/11;
      const u=(x-a.x)/half,v=(y-a.y)/11;
      const t=Math.max(0,Math.min(1,(u*dx+v*dy)/(dx*dx+dy*dy)));
      return Math.hypot(u-t*dx,v-t*dy)<1;
    }))continue;
    placements.set(name,{key:p.key,side});
    ctx.globalAlpha=alpha(p);
    ctx.lineWidth=3;ctx.strokeStyle='rgba(4,15,32,.7)';
    ctx.strokeText(name,x,y);ctx.fillStyle=planet?'#ffda94':'#cae8ff';ctx.fillText(name,x,y);
    if(planet){ctx.strokeStyle='#ffda94';ctx.lineWidth=1;ctx.beginPath();ctx.arc(p.x,p.y,7,0,Math.PI*2);ctx.stroke()}
    avoid.push([x-half-12,y-18,x+half+12,y+18]);used.add(name);break outer;
   }
  }
 }
 const listing=[...used].join(', ');
 if(layer.dataset.labels!==listing)layer.dataset.labels=listing;
 layer.hidden=false;
}
export async function createGuide(dev,code,constants,layer){
 const [figures,pipe]=await Promise.all([
   fetch('./sky-figures.json').then(r=>r.json()),
   dev.createComputePipelineAsync({layout:'auto',compute:{module:dev.createShaderModule({code:code+shader}),entryPoint:'guideSight',constants}})
 ]);
 const size=16*16384, data=dev.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC}),
 read=dev.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
 const catalogue=prepare(figures),placements=new Map();
 let serial=0,active=false,next,last=-Infinity,timer,opacity=new Map();
 async function run(){
  timer=null;
  if(!next||active)return;
  active=true;
  const {frame,view,entries}=next,token=serial;next=null;last=performance.now();
  try{
   const {rays,keys}=sampleFrame(frame),n=rays.length;
   if(!n){layer.hidden=true;layer.dataset.labels="";return}
   const input=new Float32Array(n*4);
   rays.forEach((p,i)=>input.set(p,i*4));
   const bindings=sightEntries(entries,data);
   bindings.push(...entries.filter(e=>[13,21].includes(e.binding)));
   bindings.find(e=>e.binding===20).resource.size=input.byteLength;
   dev.pushErrorScope('validation');
   const group=dev.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:bindings});
   const cmd=dev.createCommandEncoder(),pass=cmd.beginComputePass();
   pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.dispatchWorkgroups(Math.ceil(n/64));pass.end();
   cmd.copyBufferToBuffer(data,0,read,0,input.byteLength);
   dev.queue.writeBuffer(data,0,input);dev.queue.submit([cmd.finish()]);
   const error=await dev.popErrorScope();if(error)throw Error(error.message);
   await read.mapAsync(GPUMapMode.READ,0,input.byteLength);
   if(token===serial){
    opacity=visibility(keys,new Float32Array(read.getMappedRange(0,input.byteLength)));
    // During motion the next submit paints. Repaint here only if this is
    // still the displayed frame (including the last frame after a pause).
    if(!next)draw(layer,frame,opacity,view,placements);
   }
  }catch(e){
   console.warn('Sky labels unavailable',e);layer.hidden=true;next=null;
   const box=document.getElementById('skyLabels');if(box.checked)box.click();
   globalThis.viewerUI.feedback('Sky labels unavailable');
  }finally{
   if(read.mapState==='mapped')read.unmap();
   active=false;if(next)schedule();
  }
 }
 function schedule(){if(!timer&&!active)timer=setTimeout(run,Math.max(0,120-performance.now()+last))}
 return (sky,view,entries)=>{
   if(!sky){
    serial++;layer.hidden=true;next=null;opacity.clear();placements.clear();
    clearTimeout(timer);timer=null;last=-Infinity;return;
   }
   const frame=frameFor(catalogue,sky,view);
   next={frame,view,entries};
   // Paint in the same task as the matching WebGPU canvas submission.
   draw(layer,frame,opacity,view,placements);
   schedule();
 };
}
