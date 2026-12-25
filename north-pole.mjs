// Loaded only on a visit to Santa. The forecast viewer and this little story
// share a snow renderer, including its close-up particles and camera model.
import {makeFlakes} from "./precipitation.mjs?v=e825e61a36d3";
import {flakeAmount,snowAppearance} from "./view.mjs?v=e825e61a36d3";
import {departure} from "./sleigh-flight.mjs?v=e825e61a36d3";

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(x,y,f)=>x+(y-x)*f;
function ease(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
function asset(path){
  const url=new URL(path,import.meta.url);
  url.search=new URL(import.meta.url).search;
  return url
}

// Seconds, plate, optical centre and focal length at either end of the shot.
// Compose for tall screens separately where the action moves across the frame.
const shots=[
  [0,'haven',   [.516,.492,1.045],[.583,.473,2.52]],
  [4.55,'mill', [.5,.51,1.045],[.423,.524,1.64]],
  [8.7,'train', [.525,.42,1.045],[.474,.57,1.32]],
  [12.35,'boarding',[.51,.46,1.05],[.46,.39,1.21]],
  [15.65,'ready',[.55,.43,1.04],[.535,.36,1.16]],
  [17.95,'rush',[.66,.42,1.14],[.74,.435,1.045]],
  [20.22,'flight',[.43,.57,1.25],[.674,.441,1.06]]
];
function compose(i,t,aspect,photo){
  const [start,,a,b]=shots[i];
  const u=clamp((t-start)/((shots[i+1]?.[0]??30)-start+.4));
  const f=mix(u,ease(0,1,u),.46);
  const zoom=a[2]*(b[2]/a[2])**f;
  const ratio=aspect*photo.height/photo.width;
  const w=Math.min(1,ratio)/zoom, h=Math.min(1,1/ratio)/zoom;
  let x=mix(a[0],b[0],f);
  if(i===5)x+=.14*clamp(1-ratio);
  if(i===6)x=.794+.032*f-.27*w;
  const y=i===6?.216-.009*f+.252*h:mix(a[1],b[1],f);
  return {x:clamp(x,w/2+.014,.986-w/2),y:clamp(y,h/2+.014,.986-h/2),w,h,f,zoom}
}

// Project each photographic set onto a depth grid. Move a perspective
// camera through the lit doorway and over the valley. Keep faces rigid.
const stageShader=`
struct Shot {crop:vec4f, camera:vec4f}
@group(0) @binding(0) var<uniform> s:Shot;
@group(0) @binding(1) var plate:texture_2d<f32>;
@group(0) @binding(2) var linearSampler:sampler;
struct Vertex {@builtin(position) position:vec4f, @location(0) uv:vec2f}

@vertex fn vs(@builtin(vertex_index) idx:u32)->Vertex {
  let corner=array(vec2f(0,0),vec2f(1,0),vec2f(1,1),vec2f(0,0),vec2f(1,1),vec2f(0,1))[idx%6u];
  let uv=(vec2f(f32((idx/6u)%128u),f32(idx/768u))+corner)/vec2f(128,80);
  let kind=u32(s.camera.x);
  let progress=s.camera.y;
  let edge=abs(uv.x-.5);
  var eye=vec3f(.006,-.004,.009)*progress;
  var z=1.;
  if(kind==0u){
    let pines=smoothstep(.27,.49,edge)*smoothstep(.32,.72,uv.y);
    z=1.+4.*(1.-smoothstep(.24,.41,uv.y))-.46*smoothstep(.58,1.,uv.y);
    z=mix(z,.54,pines);
    eye=vec3f(.024,-.013,.102)*progress;
  }else if(kind==1u){
    let doors=smoothstep(.219,.34,edge);
    z=1.-.43*max(doors,smoothstep(.64,.96,uv.y))+.4*(1.-doors)*(1.-smoothstep(.3,.54,uv.y));
    eye=vec3f(-.017,.012,.098)*progress;
  }else if(kind==6u){
    z=1.+5.*(1.-smoothstep(.60,.97,uv.y));
    eye=vec3f(.038,-.009,-.054)*progress;
  }else{
    z=1.+.6*smoothstep(.29,.48,edge)*(1.-smoothstep(.4,.72,uv.y));
    if(kind==5u){eye=vec3f(.032,.003,.018)*progress;z=1.+1.7*(1.-smoothstep(.08,.71,uv.x));}
  }
  let d=z-eye.z;
  let p=((uv-.5)*z-eye.xy)/d;
  let centre=(s.crop.xy-.5-eye.xy)/(1.-eye.z);
  return Vertex(vec4f(vec2f(2,-2)*(p-centre)*d/s.crop.zw,.5*d,d),uv);
}
@fragment fn fs(v:Vertex)->@location(0) vec4f {
  let t=s.camera.z;
  var c=textureSample(plate,linearSampler,v.uv).rgb;
  let phase=t*4.1+v.uv.x*15.;
  let flicker=.038*sin(phase)+.018*sin(phase*2.83)+.01*sin(phase*4.2);
  c+=vec3f(1.,.66,.24)*flicker*smoothstep(.11,.48,c.r-c.b);
  if(s.camera.x==6. || s.camera.x==0.){
    let curtain=sin(9.*v.uv.x+2.*sin(7.*v.uv.y+t*.46)-t*.72);
    c.g+=.26*curtain*max(0.,c.g-c.r*1.24)*(1.-smoothstep(.32,.6,v.uv.y));
  }
  // The plume is fixed to the chimney in set space, before projection.
  if(s.camera.x==0. && v.uv.y<.288 && v.uv.x>.52 && v.uv.x<.73){
    let a=(.288-v.uv.y)*8.;
    let x=(v.uv.x-.682+.057*a+.007*sin(7.*a-2.*t)*a)/(.009+.029*a);
    let billow=sin(12.*a-3.4*t+.6*sin(x*3.1+t));
    let smoke=exp(-x*x)*(.14+.036*billow)*smoothstep(0.,.08,a)*(1.-smoothstep(.12,1.,a));
    c=mix(c,vec3f(.79,.83,.92),smoke);
  }
  return vec4f(c,s.camera.w);
}`;
function project(canvas,device,fmt,photos){
  if(!device){
    const c=canvas.getContext('2d');
    return frames=>{
      for(const {i,x,y,w,h,alpha} of frames){
        const p=photos[i];
        c.globalAlpha=alpha;
        c.drawImage(p,(x-w/2)*p.width,(y-h/2)*p.height,w*p.width,h*p.height,0,0,canvas.width,canvas.height)
      }
    }
  }
  const context=canvas.getContext('webgpu');
  context.configure({device,format:fmt,alphaMode:'opaque'});
  const module=device.createShaderModule({code:stageShader});
  const pipeline=device.createRenderPipeline({
    layout:'auto',vertex:{module,entryPoint:'vs'},
    fragment:{module,entryPoint:'fs',targets:[{format:fmt,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
      alpha:{srcFactor:'one',dstFactor:'zero'}
    }}]}
  });
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear'});
  const plates=photos.map(photo=>{
    const size=[photo.width,photo.height];
    const texture=device.createTexture({format:'rgba8unorm',size,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
    device.queue.copyExternalImageToTexture({source:photo},{texture},size);
    photo.close();
    const buffer=device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer}},{binding:1,resource:texture.createView()},{binding:2,resource:sampler}
    ]});
    return {bind,buffer}
  });
  return (frames,t)=>{
    const cmd=device.createCommandEncoder();
    const pass=cmd.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),
      loadOp:'clear',clearValue:[.025,.05,.1,1],storeOp:'store'}]});
    pass.setPipeline(pipeline);
    for(const {i,x,y,w,h,f,alpha} of frames){
      const {bind,buffer}=plates[i];
      device.queue.writeBuffer(buffer,0,new Float32Array([x,y,w,h,i,f,t,alpha]));
      pass.setBindGroup(0,bind);
      pass.draw(128*80*6)
    }
    pass.end();
    device.queue.submit([cmd.finish()])
  }
}

// Small, short-lived sparks from the painted train, harness and taps.
function glow(c,x,y,r,a=1){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,'rgba(255,249,192,'+a+')');
  g.addColorStop(.16,'rgba(255,192,81,'+a*.57+')');
  g.addColorStop(1,'rgba(255,153,39,0)');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
}
function spark(c,x,y,r){
  glow(c,x,y,r*1.3);
  c.beginPath();
  for(let j=0;j<8;j++){
    const size=j%2?r*.133:r;
    c.lineTo(x+.73*size*Math.cos(Math.PI*j/4),y+size*Math.sin(Math.PI*j/4))
  }
  c.fillStyle='#fffde7';c.fill()
}
async function theatre(panel,signal){
  const [canvas,fx,layer]=panel.querySelectorAll('canvas');
  const title=panel.querySelector('header'),greeting=panel.querySelector('h2');
  const c=fx.getContext('2d');
  const bursts=[];
  const photos=[];
  let device;
  function dispose(){
    for(const p of photos)p?.close();
    if(device){
      for(const el of [canvas,layer])el.getContext('webgpu')?.unconfigure();
      device.destroy()
    }
    for(const el of [canvas,fx,layer])el.width=el.height=0
  }
  signal.addEventListener('abort',dispose,{once:true});
  async function gpu(){
    try{
      const adapter=await navigator.gpu?.requestAdapter();
      const dev=await adapter?.requestDevice();
      if(signal.aborted)dev?.destroy();else device=dev
    }catch{/* The photographic camera can also play without WebGPU. */}
  }
  await Promise.all([gpu(),...shots.map(async([,name],i)=>{
    const res=await fetch(asset('./pole/'+name+'.webp'),{signal});
    if(!res.ok)throw Error('Missing scenery: '+name);
    const photo=await createImageBitmap(await res.blob());
    if(signal.aborted)photo.close();else photos[i]=photo
  })]);
  if(signal.aborted)return;
  const sizes=photos.map(({width,height})=>({width,height}));
  const fmt=device&&navigator.gpu.getPreferredCanvasFormat();
  const render=project(canvas,device,fmt,photos);
  let prev=0,dt=0,pitch=0,fov=75,width,height,scale;
  // A fictional Christmas Eve, with a light breeze. The movie clock keeps
  // both snow volumes in step with pause, backgrounding and replay.
  const temp=-9,solid=.071;
  const weather={temperature:{value:temp},solid,amount:flakeAmount(solid,temp),rain:0,x:-1.4,y:1.2};
  const flakes=device&&makeFlakes(device,fmt,layer,canvas,()=>weather,snowAppearance,
    ()=>({ready:true,show:true,air:true,scene:{base:0},altitude:1.6,groundOffset:0,
      busy:false,captureFrame:true,failed:false,paused:!dt,movieDelta:dt,
      home:0,az:0,deg:Math.PI/180,pitch,fov}));
  function resize(){
    width=Math.max(1,canvas.clientWidth);height=Math.max(1,canvas.clientHeight);
    scale=Math.min(devicePixelRatio,2048/Math.max(width,height));
    for(const el of [canvas,fx]){
      el.width=Math.round(width*scale);el.height=Math.round(height*scale)
    }
  }
  resize();
  function tap(x,y){
    if(bursts.length>=8)bursts.shift();
    bursts.push({x:x/width,y:y/height,start:prev})
  }
  function draw(seconds){
    const t=Math.min(30,seconds);
    if(t<prev)bursts.length=0;
    dt=clamp(t-prev,0,.1);prev=t;
    const i=shots.findLastIndex(([time])=>time<=t);
    const frames=[];
    const alpha=i?ease(shots[i][0],shots[i][0]+(i===6?.48:.32),t):1;
    function add(j,a){frames.push({i:j,...compose(j,t,width/height,sizes[j]),alpha:a})}
    if(alpha<1)add(i-1,1);
    add(i,alpha);
    render(frames,t);
    const shot=frames.at(-1);
    const snow=1-ease(4.5,5.35,t)+ease(12.38,12.87,t)-.75*ease(20.3,22.8,t);
    layer.style.opacity=snow;
    if(flakes&&snow>0){
      pitch=-6+6*ease(0,4.55,t)+14*ease(18,22,t);
      fov=2*Math.atan(.84*Math.min(1,width/height)/shot.zoom)*180/Math.PI;
      weather.x=-1.4-5*ease(17.95,20,t)+4*ease(20,24,t);
      weather.y=1.2+5*ease(17.95,20,t)-4*ease(20,24,t);
      flakes(true)
    }
    title.style.opacity=1-ease(2.5,4,t);
    panel.classList.toggle('passing',t>25.85&&t<29.25);
    greeting.style.opacity=ease(25.15,27.6,t);
    c.setTransform(scale,0,0,scale,0,0);
    c.clearRect(0,0,width,height);
    const unit=Math.min(width,height)/750;
    if(i===6){
      c.save();c.globalAlpha=alpha;
      departure(c,t-shots[i][0],width,height,glow,spark);
      c.restore()
    }
    c.save();c.globalCompositeOperation='lighter';
    if(i===1||i===2){
      // Dust drifting through the warm light above the workbenches.
      c.globalAlpha=.24*ease(5.1,6,t)*(1-ease(11.6,12.3,t));
      for(let n=0;n<46;n++){
        const x=width*((n*.618+1)%1)+unit*14*Math.sin(t*.47+n);
        const y=height*((n*.357+t*.028)%1);
        const r=unit*(.8+3.2*(.5+.5*Math.sin(n+t)))**1.4;
        glow(c,x,y,r,.66)
      }
      c.globalAlpha=1
    }
    if(i===2||i===5){
      const p=i===2?[.482,.595,10.62]:[.744,.55,18.98];
      const x=width*(.5+(p[0]-shot.x)/shot.w),y=height*(.5+(p[1]-shot.y)/shot.h);
      const radius=unit*24*Math.exp(-12*(t-p[2])**2);
      if(radius>.25)spark(c,x,y,radius)
    }
    for(let j=bursts.length-1;j>=0;j--){
      const b=bursts[j],age=t-b.start;
      if(age>1.55){bursts.splice(j,1);continue}
      for(let k=0;k<24;k++){
        const a=k*2.4,r=(1-Math.exp(-age*2.9))*(30+70*(k%7)/7);
        const x=b.x*width+unit*r*Math.cos(a),y=b.y*height+unit*(r*Math.sin(a)+46*age*age);
        spark(c,x,y,unit*(3+k%6)*(1-ease(.13,1.55,age))*(.8+.2*Math.cos(15*age+k)))
      }
    }
    c.restore()
  }
  return {draw,tap,resize}
}

const controls=`
<style>
#northPole {position:fixed;inset:0;box-sizing:border-box;margin:0;border:0;padding:0;width:100%;max-width:none;height:100%;max-height:none;overflow:hidden;background:#081535;color:white;touch-action:none;user-select:none;-webkit-user-select:none}
#northPole::backdrop{background:#081535}
#northPole canvas{display:block;width:100%;height:100%;cursor:pointer}
#northPole canvas+canvas{position:absolute;inset:0;pointer-events:none}
#northPole header,#northPole h2,#northPole .opening{position:absolute;margin:0;pointer-events:none;color:white;text-shadow:0 2px 9px #04172a,0 0 20px #10244099}
#northPole header{display:block;left:max(4%,env(safe-area-inset-left));top:max(19px,env(safe-area-inset-top));font:650 clamp(20px,2vw,30px)/1.16 system-ui;letter-spacing:-.04em}
#northPole small{display:block;font:500 clamp(12px,1.15vw,18px)/1.8 system-ui;letter-spacing:0;color:#e6f3ff}
#northPole h2{left:0;right:0;text-align:center;top:52%;font:italic clamp(32px,7.5vw,12vh)/1.25 Georgia,serif;letter-spacing:-.045em;color:#fff6dd;opacity:0}
#northPole .opening{top:49%;left:0;right:0;text-align:center;font:italic 24px Georgia,serif}
@media(max-width:560px){#northPole header{top:82px}}
#northPole nav{display:flex;gap:8px;position:absolute;top:max(14px,env(safe-area-inset-top));right:max(14px,env(safe-area-inset-right))}
#northPole nav{transition:opacity .45s}
#northPole.passing nav:not(:hover):not(:focus-within){opacity:.24}
#northPole button{display:flex;align-items:center;justify-content:center;box-sizing:border-box;gap:8px;font:600 16px system-ui;color:#fff8dc;background:#061632aa;border:1px solid #ffffee77;border-radius:28px;width:auto;min-width:46px;height:46px;padding:0 12px;cursor:pointer;touch-action:manipulation}
#northPole button:focus-visible{outline:3px solid #ffda83}
#northPole button[hidden]{display:none}
#northPole svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#northPole .replay{position:absolute;left:50%;bottom:max(9%,env(safe-area-inset-bottom));transform:translateX(-50%);background:#04172ada;white-space:nowrap;padding:0 22px}
#northPole output{pointer-events:none;border-radius:18px;padding:5px 13px;background:#091732ab;color:white;position:absolute;bottom:5%;left:50%;transform:translateX(-50%);font:600 clamp(16px,2vw,26px) system-ui;white-space:nowrap}
#northPole output:empty{display:none}
</style>
<canvas role="img" aria-label="Snow falls on Santa’s workshop. Elves make toys. Santa climbs into his sleigh and the reindeer carry him over the village."></canvas>
<canvas aria-hidden="true"></canvas>
<canvas aria-hidden="true"></canvas>
<header>North Pole<small>90° N · Christmas Eve</small></header>
<div class="opening">Flying north…</div>
<h2>Merry Christmas!</h2>
<nav aria-label="Christmas card controls">
<button aria-label="Sound"><svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 4q8 8 0 16"/></svg></button>
<button aria-label="Pause"><svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg></button>
<button aria-label="Back to map" autofocus><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
</nav>
<output aria-live="polite"></output>
<button class="replay" hidden><svg viewBox="0 0 24 24"><path d="M4 11a8 8 0 1 1 1 6M4 4v7h7"/></svg>Play again</button>`;

export async function visit(ctx){
  const panel=document.createElement('dialog');
  panel.id='northPole';panel.setAttribute('aria-label','Christmas at the North Pole');
  panel.innerHTML=controls;document.body.append(panel);
  const [sound,pause,close,replay]=panel.querySelectorAll('button');
  const canvas=panel.querySelector('canvas'),caption=panel.querySelector('output');
  const cleanup=new AbortController(), options={signal:cleanup.signal};
  let frame,track,source,paused=false,muted=false,elapsed=0,last,done=false;
  function silence(){if(source){source.stop();source.disconnect();source=null}}
  function speaker(){
    const locked=ctx?.state!=='running';
    const off=muted||locked;
    sound.setAttribute('aria-label',off?'Turn on sound':'Mute');
    sound.querySelector('path').setAttribute('d','M3 9h4l5-5v16l-5-5H3z '+(off?'M16 9l6 6m0-6l-6 6':'M16 8q4 4 0 8 M19 4q8 8 0 16'));
    sound.querySelector('span')?.remove();
    if(locked&&!muted){const help=document.createElement('span');help.textContent='Tap for sound';sound.append(help)}
    sound.hidden=!ctx||done
  }
  function sync(){
    silence();speaker();
    if(!track||muted||paused||done||ctx.state!=='running'||elapsed>=track.duration||cleanup.signal.aborted)return;
    source=ctx.createBufferSource();source.buffer=track;source.connect(ctx.destination);source.start(0,elapsed)
  }
  try {
    panel.showModal();
    if(document.activeElement===close)close.blur();
    const closed=new Promise(resolve=>panel.onclose=resolve);
    close.onclick=()=>panel.close();
    pause.hidden=sound.hidden=true;
    const set=await Promise.race([theatre(panel,cleanup.signal),closed.then(()=>null)]);
    if(!set||!panel.open)return;
    panel.querySelector('.opening').remove();
    pause.hidden=false;
    function update(now){
      if(paused||done)return;
      if(last!=null)elapsed+=(now-last)/1000;
      last=now;
      if(elapsed>=30&&!done){
        done=true;pause.hidden=true;replay.hidden=false;sync()
      }
      set.draw(elapsed);
      const line=elapsed>16&&elapsed<18?'Ready, everyone?':elapsed>=19&&elapsed<21.6?'Ho, ho, ho!':
        elapsed>=21.6&&elapsed<24.9?'Merry Christmas to you all!':'';
      if(caption.textContent!==line)caption.textContent=line;
      if(!done)frame=requestAnimationFrame(update)
    }
    function toggle(){
      paused=!paused;last=null;
      pause.setAttribute('aria-label',paused?'Play':'Pause');
      pause.querySelector('path').setAttribute('d',paused?'M6 4l13 8-13 8z':'M8 5v14M16 5v14');
      if(paused) cancelAnimationFrame(frame);else frame=requestAnimationFrame(update);
      sync()
    }
    pause.onclick=toggle;
    replay.onclick=()=>{
      elapsed=0;last=null;done=false;frame=requestAnimationFrame(update);replay.hidden=true;pause.hidden=false;
      if(!muted)ctx?.resume().catch(()=>{});
      sync()
    };
    canvas.onpointerdown=e=>{
      if(!muted&&ctx?.state==='suspended')ctx.resume().catch(()=>{});
      if(!done&&!paused)set.tap(e.offsetX,e.offsetY)
    };
    sound.onclick=()=>{
      muted=!muted&&ctx?.state==='running';
      if(!muted)ctx?.resume().catch(()=>{});
      sync()
    };
    window.addEventListener('resize',()=>{set.resize();set.draw(elapsed)},options);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&!paused&&!done)toggle();
      last=null
    },options);
    speaker();set.draw(0);frame=requestAnimationFrame(update);
    if(document.hidden)toggle();
    if(ctx){
      ctx.addEventListener('statechange',sync,options);
      const url=asset('./sleigh.mp3');
      fetch(url,options).then(r=>r.arrayBuffer()).then(data=>ctx.decodeAudioData(data))
        .then(buffer=>{track=buffer;sync()}).catch(()=>{sound.hidden=true})
    }
    await closed
  } finally {
    cleanup.abort();cancelAnimationFrame(frame);silence();panel.remove();
    canvas.width=canvas.height=0
  }
}
