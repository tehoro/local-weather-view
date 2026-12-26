import {ends,joins} from "./scenery-fixes.mjs?v=1e3b83b6a825";
// New Zealand bridges. Input positions are 1e-7 degrees from 175 E, 41 S,
// absolute centimetres NZVD2016 and decimetres above the bare-earth model.

const rad=Math.PI/180;
const road=0x66696d, concrete=0x96958f, steel=0x565b5c;
const world=lat=>.5-Math.asinh(Math.tan(lat*rad))/(2*Math.PI);
export function projectDecks(scene,data){
 const scale=111320*Math.cos(scene.lat*rad);
 return data.map(([id,half,offset,lanes,dual,pair,piers,coords,kind=0,colour])=>{
   const adjustment=ends.get(id);
   if(adjustment){
     coords=coords.slice();
     if(adjustment[0])coords.splice(0,4,...adjustment[0]);
     if(adjustment[1])coords.splice(-4,4,...adjustment[1]);
   }
   const points=[];
   for(let i=0;i<coords.length;i+=4){
     const lon=175+coords[i]*1e-7,lat=-41+coords[i+1]*1e-7;
     points.push({x:(lon-scene.lon)*scale,y:(lat-scene.lat)*111160,z:coords[i+2]/100,
       gap:coords[i+3]/10,u:.5+lon/360,v:world(lat)});
   }
   for(let i=0;i<points.length;i++){
     const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
     const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
     points[i].nx=dy/len;points[i].ny=-dx/len;
   }
   // Some harbour spans have no mapped waterway centreline. Restrict
   // additional supports to long decks with a continuous tidal flat.
   if(!piers && kind<=2 && points.length>=13){
     let run=0,base;
     for(const p of points){
       const ground=p.z-p.gap;
       if(p.gap<=2.5 || Math.abs(ground)>2.5){run=0;continue}
       if(!run || Math.abs(ground-base)>.25){base=ground;run=0}
       if(++run>=7){piers=2;break}
     }
   }
   return {id,half,offset,lanes,dual,pair,piers,kind,colour,points};
 });
}

// Combine confirmed spans only after cell deduplication. Never mutate
// resident decks, which can arrive or drop out in any order.
export function connect(spans){
 const result=new Map(spans);
 for(const [id,next] of joins){
   const left=result.get(id),right=result.get(next);
   if(!left || !right || left.kind!==right.kind)continue;
   const head=left.points.slice(0,-1),tail=right.points.slice(1);
   const a=head.at(-1),b=tail[0],pieces=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/5);
   for(let j=1;j<pieces;j++){
     const q={};
     for(const k of ['x','y','z','gap','u','v'])q[k]=a[k]+j*(b[k]-a[k])/pieces;
     head.push(q);
   }
   const points=head.concat(tail).map(p=>({...p}));
   for(let j=0;j<points.length;j++){
     const p=points[Math.max(0,j-1)],q=points[Math.min(points.length-1,j+1)];
     const dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy);
     points[j].nx=dy/len;points[j].ny=-dx/len;
   }
   result.set(id,{...left,points,revision:next});result.delete(next);
 }
 // The Ōtaki shared path runs ON the same slab. Its outer edges were
 // checked across the LINZ surface. One continuous photo avoids two
 // conflicting sets of barriers and overlapping horizontal surfaces.
 const road=result.get(462276036),walk=result.get(1123824421);
 if(road?.revision===462276039){
   result.set(road.id,{...road,half:7.65,offset:.65});
   if(walk?.revision===957399307)result.delete(walk.id);
 }
 return result;
}
const groupKey=spans=>spans.map(d=>d.revision?d.id+'+'+d.revision:d.id).join(',');
// Keep the existing four-float vertex format. Use reserved material
// values for road UVs so paint is filtered on the deck itself.
// Two 9-bit lengths in 2 cm units, lane count and corner (22 bits).
function paintedRoad(half,edge,lanes,corner,approach){
 const bits=(Math.round(half*50)<<13)|(Math.round(edge*50)<<4)|(lanes<<2)|corner;
 return (approach?192:128)+bits/65536;
}
// The surveyed approach can end over a hollow in the bare-earth DEM.
// Probe outwards only until a road-width bench meets the deck grade.
// Leave the span and photo repair coordinates in their original positions.
export function fitRoadEnds({points,half,offset,kind},ground){
 if(!ground || kind || points.length<4)return points;
 let fitted=points;
 for(const [end,inner] of [[0,1],[points.length-1,points.length-2]]){
   const q=points[end],a=points[inner];
   const dx=q.x-a.x,dy=q.y-a.y,len=Math.hypot(dx,dy);
   if(!(len>0))continue;
   const at=(x,y,t)=>ground(x+(offset+t)*q.nx,y+(offset+t)*q.ny);
   const start=at(q.x,q.y,0);
   if(!(q.z-start>.25))continue;
   // Require rising ground, avoiding ramps down to a water surface,
   // another road below, or a long viaduct continuing across a junction.
   for(let d=2;d<=24;d+=2){
     const x=q.x+dx*d/len,y=q.y+dy*d/len;
     const mid=at(x,y,0);
     if(!Number.isFinite(mid)||mid<start-1 || mid>q.z+1)break;
     if(mid<start+.2 || mid<q.z-.55)continue;
     const low=Math.min(mid,at(x,y,-half),at(x,y,half),at(x,y,-half*.5),at(x,y,half*.5));
     // Sink the last edge just inside the terrain. Limit both crossfall
     // and longitudinal grade so a hillside can't pull the road down.
     const z=Math.min(q.z,low-.18);
     if(!(mid-low<.85 && Math.abs(z-a.z)<.075*(len+d)))continue;
     if(fitted===points)fitted=points.slice();
     fitted[end]={...q,x,y,z,joined:true};
     break;
   }
 }
 return fitted;
}
export function geometry(decks,ground){
 const out=[];
 function face(a,b,c,d,k){
   for(const p of [a,b,c,a,c,d])out.push(...p,k);
 }
 for(const deck of decks){
   const {half,offset,lanes,dual,piers,kind,colour}=deck;
   const p=fitRoadEnds(deck,ground);
   const thick=kind>=2?(kind===4?.14:.24):kind===1?.78:Math.min(1.3,.38+half*.13),walk=dual?0:Math.min(1.45,Math.max(.16,half-1.55*lanes-.32));
   const laneEdge=half-walk-.35;
   function point(i,t,h){
     const q=p[i],r=offset+t;
     return [q.x+r*q.nx,q.y+r*q.ny,q.z+h];
   }
   for(let i=1;i<p.length;i++){
     const a=i-1,b=i;
     const strip=(t,h,u,z,k)=>face(point(a,t,h),point(a,u,z),point(b,u,z),point(b,t,h),k);
     const interior=i!==1 && i!==p.length-1;
     const approach=p[a].joined || p[b].joined;
     if(kind===1){
       // Two muted rails set into the ballast. Adjacent faces share edges.
       const bounds=[-half,-.62,-.45,.45,.62,half];
       for(let j=0;j<5;j++)strip(bounds[j],0,bounds[j+1],0,j%2?0x484849:0x776e62);
     }else if(kind>=2){
       strip(-half,0,half,0,colour??(kind===3?0x988675:kind===4?0x807363:0x918c83));
     }else if((interior || approach) && half>3){
       const corners=[point(a,-half,0),point(a,half,0),point(b,-half,0),point(b,half,0)];
       // Run the paint fade from abutment to bank at either end.
       for(const j of [0,1,3,0,3,2]){
         out.push(...corners[j],paintedRoad(half,laneEdge,lanes,p[a].joined?j^2:j,approach));
       }
     }else strip(-half,0,half,0,road);
     if(!approach)strip(half,-thick,-half,-thick,concrete);
     for(const sign of [-1,1]){
       const edge=half*sign, inner=(half-walk)*sign;
       if(approach){
         // Fill from the abutment to below the bank on each side.
         const depth=j=>-Math.max(thick+1,p[j].gap+1);
         face(point(a,edge,0),point(a,edge,depth(a)),point(b,edge,depth(b)),point(b,edge,0),concrete);
       }else strip(edge,0,edge,-thick,concrete);
       if(!interior)continue;
       if(kind){
         if(kind===1)strip(edge,0,edge,.22,steel);
         else if(kind===3)strip(edge,0,edge,.11,0x786857);
         else {
           strip(edge,.87,edge,1.01,steel);
           strip(edge,.04,edge,.16,steel);
           const post=(j,h)=>face(point(j,edge,0),point(j,edge,h),point(j,edge-sign*.12,h),point(j,edge-sign*.12,0),steel);
           if(kind===4){
             const cable=j=>1.04+Math.min(4,(p.length-3)*.25)*(2*(j-1)/(p.length-3)-1)**2;
             face(point(a,edge,cable(a)),point(a,edge,cable(a)+.11),point(b,edge,cable(b)+.11),point(b,edge,cable(b)),steel);
             post(a,cable(a));if(i===p.length-2)post(b,cable(b));
           }else {post(a,1);if(i===p.length-2)post(b,1)}
         }
         continue;
       }
         // Resolve the open rail and posts as a single muted fascia.
         // Avoid isolated bright top caps and slots along the silhouette.
         if(walk){
           strip(edge,.14,inner,.14,0x858585);
           strip(inner,0,inner,.14,0x787b7d);
         }
         strip(edge,0,edge,dual?.98:.91,0x85898b);
     }
     // Supports for boardwalks, river crossings and high viaducts.
     if(i>1 && i<p.length-2 && ((kind===3 && p[i].gap>.4) || (piers && (piers!==2 || Math.abs(p[i].z-p[i].gap)<=2.5) && (i-1)%4===0 && p[i].gap>thick+1))){
       const q=p[i],bottom=-q.gap-1.5;
       const pier=(u,v,h)=>[q.x+(offset+u)*q.nx-v*q.ny,q.y+(offset+u)*q.ny+v*q.nx,q.z+h];
       const w=half*.68,t=kind>=2?.2:.65,base=[[-w,-t],[w,-t],[w,t],[-w,t]];
       base.forEach((s,k)=>{
         const t=base[(k+1)%4];
         face(pier(...s,-thick+.02),pier(...t,-thick+.02),pier(...t,bottom),pier(...s,bottom),concrete);
       });
     }
   }
   // On joined spans the first/last survey points lie over the lower
   // carriageway. Keep the abutments at the embankments instead.
   for(const i of (deck.revision?[0,p.length-1]:[1,p.length-2])){
     const foot=-Math.max(thick+1,p[i].gap+1);
     face(point(i,-half,0),point(i,half,0),point(i,half,foot),point(i,-half,foot),concrete);
   }
 }
 return new Float32Array(out);
}

// Copy a narrow strip of adjacent ground into the photo only where an
// elevated deck is present. For twins take the outside of each carriageway.
// Do this at mosaic assembly, never in the per-pixel weather shader.
export function repair(canvas,decks,z,west,north,side,capture){
 const px=canvas.width/side,scale=px*2**z;
 let saved,ctx;
 for(const {points,offset,half,pair} of decks){
   const x=q=>(q.u*2**z-west)*px,y=q=>(q.v*2**z-north)*px;
   const mid=points[points.length>>1],ppm=scale*Math.cosh((.5-mid.v)*2*Math.PI)/40075017;
   const margin=ppm*(half+10);
   if(points.every(q=>x(q)<-margin)||points.every(q=>y(q)<-margin)||
     points.every(q=>x(q)>canvas.width+margin)||points.every(q=>y(q)>canvas.height+margin))continue;
   for(let i=2;i<points.length-1;i++){
     const a=points[i-1],b=points[i];
     if((a.gap+b.gap)<2.1)continue;
     const dx=x(b)-x(a),dy=y(b)-y(a),len=Math.hypot(dx,dy);
     if(len<.1)continue;
     const nx=-dy/len,ny=dx/len;
     const at=(q,t)=>[x(q)+nx*ppm*(offset+t),y(q)+ny*ppm*(offset+t)];
     // Bound each blit before clipping. Otherwise a CPU-backed mosaic can
     // read the entire image from the GPU once for every half-segment.
     const pad=(Math.abs(offset)+half+.5)*ppm+2;
     const left=Math.max(0,Math.floor(Math.min(x(a),x(b))-pad));
     const top=Math.max(0,Math.floor(Math.min(y(a),y(b))-pad));
     const w=Math.min(canvas.width,Math.ceil(Math.max(x(a),x(b))+pad))-left;
     const h=Math.min(canvas.height,Math.ceil(Math.max(y(a),y(b))+pad))-top;
     if(w<=0||h<=0)continue;
     if(!saved){
       ctx=canvas.getContext('2d');
       saved=new OffscreenCanvas(canvas.width,canvas.height);
       saved.getContext('2d',{willReadFrequently:true}).drawImage(canvas,0,0);
     }
     for(const sign of [-1,1]){
       const src=pair?-Math.sign(pair):sign;
       const shift=(sign*.5*half-src*(half*1.6+1.5))*ppm;
       ctx.save();ctx.beginPath();
       ctx.moveTo(...at(a,-.12*sign));ctx.lineTo(...at(b,-.12*sign));
       ctx.lineTo(...at(b,sign*(half+.5)));ctx.lineTo(...at(a,sign*(half+.5)));
       ctx.closePath();ctx.clip();ctx.drawImage(saved,left-nx*shift,top-ny*shift,w,h,left,top,w,h);ctx.restore();
     }
   }
 }
 if(saved && capture)capture(saved);
 return !!saved;
}

async function readCell(key){
 const url=key==='index' ? new URL('./nz-bridges-v1.bin',import.meta.url)
   : 'https://lwv-nz-residential.neilgordon.workers.dev/bridges-v1/'+key;
 const r=await fetch(url,{signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('Bridge cell '+key+' returned '+r.status);
 return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
}

// Build a local index only when the set of decks changes. The top of
// a crown must reach the underside to conflict with an elevated deck.
export function overpassIndex(decks,clearance=false){
 const map=new Map();
 for(const {points:p,offset,half} of decks){
   for(let i=1;i<p.length;i++){
     const a=p[i-1],b=p[i];
     const x=a.x+offset*a.nx,y=a.y+offset*a.ny;
     const dx=b.x+offset*b.nx-x,dy=b.y+offset*b.ny-y;
     const span=dx*dx+dy*dy;
     if(!(span>0))continue;
     const edge=half+(clearance?8:2);
     const segment={x,y,dx,dy,span,half,z:a.z,dz:b.z-a.z};
     for(let u=Math.floor((x+Math.min(0,dx)-edge)/64);u<=Math.floor((x+Math.max(0,dx)+edge)/64);u++)
       for(let v=Math.floor((y+Math.min(0,dy)-edge)/64);v<=Math.floor((y+Math.max(0,dy)+edge)/64);v++){
         const key=u*65536+v;
         if(!map.has(key))map.set(key,[]);
         map.get(key).push(segment);
       }
   }
 }
 return (x,y,z,h,r)=>{
   const list=map.get(Math.floor(x/64)*65536+Math.floor(y/64));
   if(!list)return false;
   for(const s of list){
     const a=x-s.x,b=y-s.y,t=Math.max(0,Math.min(1,(a*s.dx+b*s.dy)/s.span));
     // Horizontal crown clearance only where the tree reaches the deck.
     const limit=s.half+(clearance?Math.min(8,.45+r*1.05):Math.min(1.8,r*.55));
     const deck=s.z+t*s.dz;
     if(clearance && z>deck+1.6)continue;
     if((a-s.dx*t)**2+(b-s.dy*t)**2<limit*limit && z+h>=deck-(clearance?1.3:.85))return true;
   }
   return false;
 };
}
export function bridges(dev,scene,changed=()=>{},read=readCell){
 const loaded=new Map(),cells=new Map(),pending=new Set(),retry=new Map();
 const east=111320*Math.cos(scene.lat*rad);
 let index,baseKeys,prev,wanted=[],signature='',timer,terrain;
 const state={loaded,repair,decks:[],revision:0,ready:false,
   follow(x,y,visible,revision=terrain){
     if(terrain!==revision){
       terrain=revision;
       clear();prev=null;
     }
     const on=!!visible;
     if(prev && on===prev.on && Math.hypot(x-prev.x,y-prev.y)<130)return;
     prev={x,y,on};
     if(!on){clear();wanted=[];state.ready=false;clearTimeout(timer);return}
     if(!index){load('index');return}
     const lon=((scene.lon+x/east+360)%360)*20,lat=(-scene.lat-y/111160)*20;
     const next=[];
     for(let i=Math.floor(lon)-1;i<=Math.floor(lon)+1;i++){
       for(let j=Math.floor(lat)-1;j<=Math.floor(lat)+1;j++){
         const key=i+'_'+j;
         if(!index.has(key))continue;
         const dx=Math.max(0,Math.abs(i+.5-lon)-.5)*east/20;
         const dy=Math.max(0,Math.abs(j+.5-lat)-.5)*111160/20;
         if(Math.hypot(dx,dy)<3300)next.push(key);
       }
     }
     wanted=next;
     pump();refresh();
   }
 };
 function clear(){
   for(const tile of loaded.values())tile.buffer.destroy();
   loaded.clear();
 }
 function pump(){
   if(!prev?.on)return;
   for(const key of wanted){
     if(pending.size>=3)break;
     if(!cells.has(key))load(key);
   }
 }
 async function load(key){
   if(pending.has(key)||(retry.get(key)||0)>Date.now())return;
   pending.add(key);
   try{
     if(key==='index'){
       baseKeys=new Set(await read(key));
       index=scene.crossings?new Set([...baseKeys,...Object.keys(scene.crossings.ramps)]):baseKeys;
     }else{
       const data=baseKeys.has(key)?await read(key):[];
       const added=scene.crossings?.ramps[key];
       cells.set(key,projectDecks(scene,added?data.concat(added):data));
     }
     retry.delete(key);
   }catch(error){
     console.warn('Bridge coverage unavailable',error);
     retry.set(key,Date.now()+15000);
     clearTimeout(timer);
     timer=setTimeout(()=>{if(prev?.on){const {x,y}=prev;prev=null;state.follow(x,y,true)}},15500);
   }finally{
     pending.delete(key);
     if(prev?.on){
       if(key==='index'&&index){const {x,y}=prev;prev=null;state.follow(x,y,true)}
       else if(index){pump();refresh()}
       changed();
     }
   }
 }
 function refresh(){
   const {x,y}=prev;
   const keys=wanted.filter(k=>cells.has(k));
   state.ready=keys.length===wanted.length;
   const current=keys.join(',');
   if(signature!==current){
     signature=current;
     const unique=new Map();
     for(const key of keys)for(const d of cells.get(key))unique.set(d.id,d);
     state.decks=[...connect(unique).values()];
     state.crossing=overpassIndex(state.decks,true);
     state.revision++;
   }
   for(const key of cells.keys()){
     if(cells.size<=18)break;
     if(!wanted.includes(key))cells.delete(key);
   }
   const groups=new Map();
   for(const d of state.decks){
     const m=d.points[d.points.length>>1];
     const i=Math.floor(m.x/1000),j=Math.floor(m.y/1000);
     if(Math.hypot(x-i*1000-500,y-j*1000-500)>2050)continue;
     const key=i+'/'+j;
     if(!groups.has(key))groups.set(key,[]);
     groups.get(key).push(d);
   }
   for(const [key,tile] of loaded){
     if(!groups.has(key)||tile.ids!==groupKey(groups.get(key))){
       tile.buffer.destroy();loaded.delete(key);
     }
   }
   for(const [key,spans] of groups){
     if(loaded.has(key))continue;
     const vertices=geometry(spans,state.ground);
     const buffer=dev.createBuffer({size:vertices.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
     dev.queue.writeBuffer(buffer,0,vertices);
     loaded.set(key,{buffer,count:vertices.length/4,spans:spans.length,ids:groupKey(spans)});
   }
 }
 return state;
}
