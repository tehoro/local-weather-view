// All distances in metres, velocity east/north in m/s. Evaluate from forecast
// time so a seek, paused frame and recording share exactly the same display.
const local=new Intl.DateTimeFormat('en-GB',{timeZone:'Pacific/Auckland',year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
export function midnight(ms) {
 const fields=Object.fromEntries(local.formatToParts(ms).map(p=>[p.type,+p.value]));
 let t=Date.UTC(fields.year+(fields.month>6),0,1);
 for(let i=0;i<2;i++){
  const d=Object.fromEntries(local.formatToParts(t).map(p=>[p.type,+p.value]));
  t+=Date.UTC(fields.year+(fields.month>6),0,1)-Date.UTC(d.year,d.month-1,d.day,d.hour,d.minute,d.second);
 }
 return t;
}
const tau=2*Math.PI,clamp=x=>Math.min(1,Math.max(0,x));
const colours=[[1,.65,.24],[1,.12,.13],[.13,.86,1],[1,.91,.76],[.28,1,.45],[1,.23,.64]];
const levels=[[196,20],[223,12],[238,7]];
export function score(){
 let seed=1879;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const shots=[];
 for(let t=0,beat=0;t<298.7;beat++){
  const finale=t>=272,phrase=Math.floor(t/24)%5,full=beat%6===0||finale;
  const count=full?24:phrase===2?8:12;
  const phase=beat*.47,ink=finale?0:[0,1,2,4,5][phrase];
  for(let j=0;j<count;j++){
   const k=full?j%3:(beat+Math.floor(j/4))%3;
   const [z,r]=levels[k],a=tau*j/count+phase+.035*rand(),ca=Math.cos(a),sa=Math.sin(a);
   const start=t+(full?0:phrase===2?j*.09:j*.012);
   const speed=25+rand()*13+(2-k)*5,up=13+k*11+rand()*8;
   const colour=colours[(j+beat)%5===0?3:ink];
   const burst=1.15+rand()*.75;
   const stars=[];
   if((j+beat)%6===0){
    for(let l=0;l<38;l++){
     const b=tau*rand(),v=rand()*2-1,u=Math.sqrt(1-v*v),s=10+rand()*13;
     stars.push([s*u*Math.cos(b),s*u*Math.sin(b),s*v,.82+.89*rand()]);
    }
   }
   shots.push({start,z,x:r*ca,y:r*sa,vx:speed*ca,vy:speed*sa,up,colour,burst,stars,j});
  }
  t+=finale?.62:full?1.82:phrase===2?1.05:1.43;
 }
 return shots.sort((a,b)=>a.start-b.start);
}
const shader=`
struct V{@builtin(position) pos:vec4f,@location(0) uv:vec2f,@location(1) ink:vec4f,@location(2) range:f32};
@group(0) @binding(0) var city:texture_2d<f32>;
@group(0) @binding(1) var<uniform> size:vec2f;
@vertex fn vs(@builtin(vertex_index) i:u32,@location(0) p:vec4f,@location(1) ink:vec4f)->V{
 let d=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1))[i];
 return V(vec4f(p.xy+d*p.z*2./size,0.,1.),d,ink,p.w);
}
@fragment fn fs(in:V)->@location(0) vec4f{
 let rr=dot(in.uv,in.uv);
 if(rr>1.){discard;}
 let uv=in.pos.xy/size;
 let dist=abs(textureLoad(city,vec2i(uv*vec2f(textureDimensions(city))),0).w);
 if(dist>0. && dist<in.range-.001){discard;}
 if(in.ink.a<0.){
  let a=-in.ink.a*(1.-rr)*(1.-rr);
  return vec4f(in.ink.rgb*a,a);
 }
 return vec4f(in.ink.rgb*in.ink.a*(exp(-rr*7.)+.075*(1.-rr)),0.);
}`;
export function display(dev,fmt,mirror=false){
 const events=score(),points=new Float32Array(8*20000);
 const buffer=dev.createBuffer({size:points.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
 const size=dev.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const module=dev.createShaderModule({code:shader});
 const pipe=dev.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs',buffers:[{arrayStride:32,stepMode:'instance',attributes:[0,1].map(i=>({shaderLocation:i,offset:i*16,format:'float32x4'}))}]},fragment:{module,entryPoint:'fs',targets:[{format:fmt,blend:{color:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'zero',dstFactor:'one'}}}]}});
 let old,group;
 return (cmd,image,city,w,h,time,e,n,z,az,pitch,fov,wind,msl)=>{
  if(time<0||time>=300)return;
  const sa=Math.sin(az),ca=Math.cos(az),sp=Math.sin(pitch),cp=Math.cos(pitch),f=w/(2*Math.tan(fov/2)),end=clamp((300-time)*1.55);
  let count=0;
  function dot(x,y,b,r,c,energy){
   const E=e+x,N=n+y,Z=mirror?-(z+b+2*msl):z+b,D=E*sa+N*ca,depth=D*cp+Z*sp;
   if(depth<=2||count>=points.length)return;
   const px=f/depth,X=(E*ca-N*sa)*px*2/w,Y=(Z*cp-D*sp)*px*2/h;
   if(Math.abs(X)>1.45||Math.abs(Y)>1.45)return;
   points[count++]=X;points[count++]=Y;points[count++]=mirror?Math.max(2.7,px*(r+3.4)):Math.max(1.65,px*r);points[count++]=Math.hypot(E,N,Z)*.001;
   points[count++]=c[0];points[count++]=c[1];points[count++]=c[2];points[count++]=energy*end*Math.min(1,px*8);
  }
  let lo=0,hi=events.length;
  while(lo<hi){const m=(lo+hi)>>1;if(events[m].start<time-40)lo=m+1;else hi=m}
  for(let layer=mirror?1:0;layer<2;layer++)for(let i=lo;i<events.length&&events[i].start<=time;i++){
   const s=events[i],a=time-s.start,c=s.colour;
   if(layer&&a>4.2)continue;
   const [u,v]=wind(s.z);
   if(!layer){
    if(s.j%2)continue;
    for(let j=0;j<3;j++){
     const t=.49*j,age=a-t;
     if(age<0)continue;
     const l=4*(1-Math.exp(-t/4)),rise=s.up*l-4.9*t*t;
     const [U,V]=wind(s.z+rise+age*.55);
     const light=Math.exp(-age*.35);
     const size=(6.8+age*1.04)*(.86+.23*Math.sin(41*i+j));
     const grey=.58+.12*Math.sin(i*78.11+j);
     const shade=[grey+.38*c[0]*light,grey+.34*c[1]*light,grey+.04+.28*c[2]*light];
     const opacity=.285*(1-age/40)**1.65/(1+.067*age);
     const X=s.x+s.vx*l+U*age,Y=s.y+s.vy*l+V*age,B=s.z+rise+age*1.1;
     dot(X,Y,B,size,shade,-opacity);
     dot(X+size*.48*Math.sin(i*8),Y+size*.43*Math.cos(i*33),B+.53*size*Math.cos(i*65+j),size*.62,shade,-opacity*.76);
    }
    continue;
   }
   const life=s.stars.length?s.burst:2.15+.52*Math.sin(i);
   for(let j=0;j<48;j++){
    const t=a-j*.026;
    if(t<0)break;
    if(t>life)continue;
    const l=4*(1-Math.exp(-t/4)),lag=t-l;
    const x=s.x+s.vx*l+u*lag,y=s.y+s.vy*l+v*lag,b=s.z+s.up*l-4.9*t*t;
    const power=(1-j/48)**1.17*clamp((life-t)*4);
    dot(x,y,b,j?2.25:3.5,c,power*(j?.95:2.6));
    if(!j){dot(x,y,b,13,c,.24*power);dot(x,y,b,1.85,[1,1,.94],1.65*power)}
    if(a<.24&&!j)dot(s.x,s.y,s.z,19,c,.32*(1-a/.24));
   }
   const dt=a-s.burst;
   if(dt<0||!s.stars.length)continue;
   const l=4*(1-Math.exp(-s.burst/4)),x=s.x+s.vx*l+u*(s.burst-l),y=s.y+s.vy*l+v*(s.burst-l),b=s.z+s.up*l-4.9*s.burst**2;
   if(dt<.25)dot(x,y,b,24,c,.83*(1-dt*4));
   for(const [vx,vy,vz,life]of s.stars){
    if(dt>life)continue;
    const d=1-Math.exp(-dt),p=clamp((life-dt)*1.7);
    dot(x+vx*d+u*(dt-d),y+vy*d+v*(dt-d),b+vz*d-4.9*dt*dt,2.35,c,p*(.92+.39*Math.cos(18*dt+vx)));
   }
  }
  if(!count)return;
  dev.queue.writeBuffer(buffer,0,points,0,count);
  dev.queue.writeBuffer(size,0,new Float32Array([w,h]));
  if(old!==city){
   old=city;group=dev.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:[{binding:0,resource:city},{binding:1,resource:{buffer:size}}]});
  }
  const pass=cmd.beginRenderPass({colorAttachments:[{view:image,loadOp:mirror?'clear':'load',clearValue:[0,0,0,0],storeOp:'store'}]});
  pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.setVertexBuffer(0,buffer);pass.draw(6,count/8);pass.end();
 };
}

// The building loader may still be waiting for the Auckland mesh. Initialise
// from the forecast window so the first playback can reuse the skyline.
export async function prepareFireworks(coastal,nyScene,idleToggle,waveSwitch,log=console){
  if(!coastal || !nyScene || !waveSwitch)return false;
  try {
    await idleToggle(true);
    waveSwitch.setAttribute("aria-pressed","false");
    return true;
  } catch(error) {
    log.warn("Using adaptive fireworks playback without water reflections",error);
    return false;
  }
}

// Resolve the shared link against the available WRF cycle, never a fixed step.
export function fireworksStep({run,minutes,steps}){
  const start=Date.UTC(+run.slice(0,4),+run.slice(4,6)-1,+run.slice(6,8),+run.slice(8));
  const step=(midnight(start)-start)/(minutes*60000);
  return [step-1,step,step+1].every(k=>steps.includes(k)) ? step : null;
}
export function harbourPitch(width,height){
  return width<=600 && height>width ? -11 : 3.5;
}
