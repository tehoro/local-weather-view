// Only indexed tile IDs are public. East Cape eastings wrap into the
// otherwise unused 000–099 range of the fixed-width key.
function tilePath(key) {
 return "https://lwv-nz-trees.neilgordon.workers.dev/v1/" + key.slice(-8);
}
export async function openTrees(dev,scene,redraw) {
 const res=await fetch("./canopy-nz.json",{signal:AbortSignal.timeout(9000)});
 if(!res.ok)throw Error("Canopy coverage unavailable");
 const coverage=await res.json();
 if(!coverage.fine?.length || !coverage.coarse?.length)throw Error("Missing canopy tile list");
 const input=document.getElementById("showTrees"),status=document.getElementById("treeStatus");
 const pref="lwv.nz.showTrees";
 try{input.checked=localStorage.getItem(pref)!=="0"}catch{}
 const g={lat:scene.lat,lon:scene.lon,coverage,on:input.checked,
   refresh(){status.textContent=this.on?this.note||"Loading trees…":""}};
 g.atlas=forestAtlas(dev,g);
 {
   const label=document.createElement("label"),box=document.createElement("input");
   box.type="checkbox";
   box.id="gardens";
   box.checked=g.gardens=new URLSearchParams(location.search).get("gardens")!=="0";
   label.append(box," Residential greenery · NZ");
   document.getElementById("treeOption").after(label);
   box.onchange=()=>{g.gardens=box.checked;redraw()};
   try{
     const response=await fetch("./nz-residential-v1.bin",{signal:AbortSignal.timeout(10000)});
     if(!response.ok)throw Error('Residential index');
     const keys=await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
     g.gardenKeys=new Set(keys.filter(k=>k.startsWith('g_')).map(k=>k.slice(2)));
     g.national={keys:new Set(keys)};
   }catch{box.disabled=true;label.append(" · unavailable")}
 }
 input.onchange=()=>{
   g.on=input.checked;
   try{localStorage.setItem(pref,g.on?"1":"0")}catch{}
   g.refresh();redraw();
 };
 document.getElementById("treeOption").hidden=false;
 return g;
}
const [toGrid,fromGrid]=[[173,-41,8,8,[[[1599999.9999999988,1.0847077060791172e-09,-7.203883520753568e-08,-6.3678941413052e-08,4.864621743253716e-07,1.6353548808970692e-07,-8.620889024868461e-07,-1.000817064777948e-07,4.4266926124691963e-07],[672812.2483276742,81350.52338689071,-6589.968577574024,-257.47881040736684,11.162464443529643,0.19056388016906567,-0.00983833808277268,0.00016599579248577356,1.1213902325835079e-05],[-4.829416866414249e-10,-1.1437805369496346e-08,-4.483717930270359e-08,1.8137507140636444e-07,-4.7708454076200724e-08,-4.2909232433885336e-07,2.181332092732191e-07,2.8061913326382637e-07,-1.4922989066690207e-07],[309.03136822029774,644.2293388832586,58.72283693427198,-15.36657930813999,-0.998071297100978,0.13141670879849698,0.0059343899738451,-0.0005420643283287063,-2.2660922695649788e-05],[5.6421413319185376e-08,1.6321064322255552e-07,-6.208229024196044e-07,-1.7713027773424983e-06,4.701520083472133e-06,4.692694346886128e-06,-9.70961536950199e-06,-3.408321390452329e-06,6.001260771881789e-06],[-5.6315498904186825,1.489984232270217,1.2707580375881662,0.031563317050313344,-0.043446150971760744,-0.001990536809898913,0.0006360495913213526,2.3372464056592435e-05,4.205858886052738e-06],[-1.287794475501869e-07,-3.900963747582864e-07,1.6579238035774324e-06,4.251465725246817e-06,-1.1362248187651858e-05,-1.1243821063544601e-05,2.308576222276315e-05,8.158286163961748e-06,-1.4232629837351851e-05],[-0.037422047957079485,-0.01563744470331585,0.006669304839306278,0.002932273615442682,-0.00013599369412986562,-0.00013426317673292942,7.4725321610458195e-06,6.009351636748761e-06,-5.726478775613941e-06],[7.410562830045819e-08,2.3311258701141924e-07,-1.0320654837414622e-06,-2.5901299522956833e-06,6.882772140670568e-06,6.8355184339452535e-06,-1.3955104805063456e-05,-4.959567604601034e-06,8.613002137281e-06]],[[5461242.938202001,888075.8904644577,-618.2939503401503,8.56690128703849,4.003520671139995,-0.038867971340550866,-0.010254374494707008,0.00011156661457789596,1.4835153706371784e-05],[1.1692463885992765e-08,-9.14405973162502e-09,-2.586129994597286e-07,-1.3821409083902836e-07,1.2903146853204817e-06,5.209003575146198e-07,-2.3473512555938214e-06,-4.123430699110031e-07,1.378466549795121e-06],[-30815.850947228195,1223.7143820583296,1200.6897891129338,-16.450512664101552,-7.780236991413403,0.07263280771076097,0.019980779208708555,-0.0001969420409295708,-2.495109583833255e-05],[-3.404966264497489e-08,-1.7338334146188572e-07,1.0409976312075742e-06,2.2920285118743777e-06,-6.390328053385019e-06,-6.203772500157356e-06,1.2830571904487442e-05,4.501616331253899e-06,-7.934059794934e-06],[-122.01812116440124,-37.167666139863286,7.188677183712571,2.089720416082855,-0.10871950883665704,-0.03329101238887233,0.0008997357726912014,0.0002467228623572737,-4.311135853640735e-06],[3.370951162651181e-08,3.242737420805497e-07,-1.4554198060068302e-06,-3.618243681557942e-06,9.704647709440906e-06,9.564299944031518e-06,-1.9789311409112997e-05,-6.941159881534986e-06,1.2234451787662692e-05],[-0.1881292568457411,-0.3439183108130237,-0.0493931081800838,0.023660953678700025,0.004191568801616086,-0.0005544270552491071,-0.00010502035365789197,9.452800441067666e-06,-6.644550012424588e-07],[-1.2372765922918916e-08,-1.0626195035001729e-07,4.791418177774176e-07,1.182605956273619e-06,-3.1851559469942003e-06,-3.1290219340007752e-06,6.501044481410645e-06,2.2716913008480333e-06,-4.022032953798771e-06],[0.0014768574510526378,-0.001083767547243042,-0.0009995936925406568,-3.983514125138754e-05,7.546703636762686e-05,9.020415745908394e-06,-1.2207819963805377e-06,-8.087408787105232e-07,-5.290139597491361e-07]]]],[1600000,5450000,650000,850000,[[[172.99999999999977,-4.0703705357284435e-13,-7.879649865977384e-12,-1.8507518079785114e-12,5.5899244081189805e-11,8.638642356001695e-12,-1.0232928685753996e-10,-6.6619904037779065e-12,5.431388672150206e-11],[7.740614236785116,-0.8989969768521077,0.1732660410877868,-0.025413851087165096,0.004078480908272966,-0.0006295969282930081,9.857919294331552e-05,-1.623043513143685e-05,2.5492983691810522e-06],[-2.2757490336644537e-13,-2.0117241206207837e-12,5.068959141318885e-12,2.674305221717077e-11,-5.4650062253358556e-11,-6.784513922886148e-11,1.2082512768074594e-10,4.800071451427357e-11,-7.617301234219553e-11],[-0.033773876529819225,0.014861269063029925,-0.004769921169829355,0.0012284950653304039,-0.00028861772251165263,6.278434362949614e-05,-1.3061122338176023e-05,2.85358696033855e-06,-5.59981900474793e-07],[1.7006396291208148e-12,1.752935296917002e-11,-6.339825886492179e-11,-1.9129844930354523e-10,4.722510993371287e-10,5.005898612298054e-10,-9.867623298326356e-10,-3.616885914034529e-10,6.152159892636178e-10],[0.00027888566909298196,-0.00021544365773695784,0.00010120943458825915,-3.678831787212733e-05,1.1481839339518712e-05,-3.202297894799866e-06,8.308964761574722e-07,-2.3080561051269655e-07,5.4716602486751253e-08],[-4.1492365099315975e-12,-3.404009019103427e-11,1.3449186903047305e-10,3.709012073166429e-10,-9.381427960863942e-10,-9.71821111431237e-10,1.9287201835638257e-09,7.024673343014598e-10,-1.1966735449786547e-09],[-2.7526030604851925e-06,2.9813270558953775e-06,-1.8472363984556317e-06,8.57503649559499e-07,-3.3159152190709307e-07,1.1101619934450468e-07,-3.377548257743612e-08,1.177813085950774e-08,-3.4683312055694415e-09],[2.3678281557693026e-12,1.82602821752198e-11,-7.534872725756259e-11,-2.02297656057282e-10,5.133658498301941e-10,5.297696517581052e-10,-1.0506661374254378e-09,-3.8325412288209293e-10,6.515104011839412e-10]],[[-41.10127818319491,7.656868263225506,0.005104760822082041,-5.925291195656157e-05,-3.049077105072434e-05,1.5555995219046492e-07,7.383097271745909e-08,1.177633962567981e-10,-1.1366552143954323e-10],[-1.2076190741838744e-13,-4.4789345843287975e-13,3.4624594857923796e-12,4.409361764601272e-12,-2.01761385376642e-11,-1.2106760038932407e-11,3.8975364602400475e-11,9.278355861397358e-12,-2.3374968627365433e-11],[0.2600116781616651,-0.0696809446171529,0.007998212931924653,-0.0013484373635130886,0.0002047877832855871,-3.217055683202297e-05,4.9970003777044525e-06,-8.252448029377746e-07,1.2954413404486775e-07],[6.683265052487286e-13,5.816035153483057e-12,-2.562088735613699e-11,-6.26314555773888e-11,1.6533729940704234e-10,1.6415513393042147e-10,-3.352263328038063e-10,-1.1893606932655842e-10,2.0721331595030534e-10],[-0.0016305067233512716,0.000710151066203861,-0.00019244345581273525,4.936027933394316e-05,-1.1324731821471534e-05,2.4483309753048355e-06,-5.052605980548908e-07,1.103986223549569e-07,-2.2006555716602705e-08],[-1.3053447212030278e-12,-1.310609780424965e-11,5.846735595671504e-11,1.4625550076585725e-10,-3.8706954308409536e-10,-3.8576018768221587e-10,7.881743591120483e-10,2.7951176789775545e-10,-4.871623660029911e-10],[1.2007739252372501e-05,-8.21000791140225e-06,3.546380551826267e-06,-1.2555847505174578e-06,3.848272492612548e-07,-1.051605423296742e-07,2.5725760355310712e-08,-8.053733624446835e-09,2.7126756119155715e-09],[8.306688670245421e-13,8.330645201448661e-12,-3.717229302147018e-11,-9.296834829752854e-11,2.460538439663651e-10,2.4519100638720204e-10,-5.010361986412804e-10,-1.7766235010929776e-10,3.096919248823937e-10],[-1.0063038734242635e-07,9.809972273400192e-08,-5.744268485874393e-08,2.61252056724115e-08,-1.0290704371973547e-08,2.8158787246379546e-09,-8.043254950962364e-11,6.574853439467176e-10,-6.550998771226446e-10]]]]];
// EPSG:2193 polynomials evaluated in normalised coordinates.
function project([cx,cy,dx,dy,m],lon,lat){
 const x=(lon-cx)/dx,y=(lat-cy)/dy;
 return m.map(rows=>{
  let v=0;
  for(let i=8;i>=0;i--){
   let b=0;
   for(let j=8;j>=0;j--)b=b*y+rows[i][j];
   v=v*x+b;
  }
  return v;
 });
}
// Progressive, periodic Poisson-disc scatter in NZTM metres. The first pass
// survives at lower detail. Surface samples constrain heights, not spacing.
function scatterBush(){
 const side=500,blocks=Array.from({length:25},()=>[]),points=[];
 let state=73245317;
 const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
 for(const [target,bins] of [[2500,70],[10000,142]]){
  const r=side/bins,cells=new Array(bins*bins);
  function add(p){
   const k=Math.floor(p.x/r)+bins*Math.floor(p.y/r);
   (cells[k]??=[]).push(p);
  }
  for(const p of points)add(p);
  next:for(let attempt=0;points.length<target&&attempt<target*60;attempt++){
   const x=random()*side,y=random()*side,a=Math.floor(x/r),b=Math.floor(y/r);
   for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
    const list=cells[(i+bins)%bins+bins*((j+bins)%bins)];
    if(!list)continue;
    for(const p of list){
     const dx=Math.abs(x-p.x),dy=Math.abs(y-p.y);
     if(Math.min(dx,side-dx)**2+Math.min(dy,side-dy)**2<r*r)continue next;
    }
   }
   const p={x,y,id:points.length};
   points.push(p);add(p);
   blocks[Math.floor(x/100)+5*Math.floor(y/100)].push(p);
  }
 }
 return blocks;
}
function bushSeed(x,y,id){
 let v=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(id,83492791);
 v=Math.imul(v^(v>>>16),0x7feb352d);
 v=Math.imul(v^(v>>>15),0x846ca68b);
 return (v^(v>>>16))>>>0;
}
// The terrain shader blends flat water into land from 0.15 to 0.65 m.
// Check the root at chunk creation, including individual garden trees.
export function seaRoot(z){
 return Math.abs(z)<=.4;
}
export function regionalForest(dev,g,ground,redraw){
 const scatter=scatterBush();
 const tiles=new Map(),cache=new Map(),available=new Set(g.coverage.fine);
 const sx=111320*Math.cos(g.lat*Math.PI/180),sy=111160,conifers=false;
 function local(a,b){
  const [lon,lat]=project(fromGrid,a,b);
  return [(lon-g.lon)*sx,(lat-g.lat)*sy];
 }
 let refresh=0;
 function again(){
  if(!refresh)refresh=requestAnimationFrame(()=>{refresh=0;redraw()});
 }
 async function request(key){
  const entry={controller:new AbortController()};
  cache.set(key,entry);
  try{
   const r=await fetch(tilePath(key),{signal:entry.controller.signal});
   if(!r.ok)throw Error(r.status);
   const raw=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
   if(raw.byteLength!==160000)throw Error('Short tile');
   entry.data=new Uint8Array(raw);
  }catch(e){
   if(entry.controller.signal.aborted)return;
   entry.failed=true;
   setTimeout(()=>{if(cache.get(key)===entry){cache.delete(key);again()}},15000);
  }
  again();
 }
 // Stream sparse garden points separately so forest downloads never wait for them.
 const gardens=new Map();
 async function loadGarden(key){
   const entry={controller:new AbortController()};
   gardens.set(key,entry);
   try{
     const r=await fetch("https://lwv-nz-residential.neilgordon.workers.dev/v1/g_"+key,{signal:entry.controller.signal});
     if(!r.ok)throw Error(r.status);
     const bytes=await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
     const view=new DataView(bytes),blocks=new Map();
     for(let pos=0;pos<bytes.byteLength;){
       const id=view.getUint16(pos,true),count=view.getUint16(pos+2,true);
       pos+=4;
       const points=[];
       for(let k=0;k<count;k++,pos+=4){
         const x=view.getUint8(pos),y=view.getUint8(pos+1);
         points.push({x:x+.5,y:y+.5,id:x+y*100,h:view.getUint8(pos+2)/4,r:view.getUint8(pos+3)/20});
       }
       blocks.set(id,points);
     }
     entry.blocks=blocks;
   }catch(e){
     if(entry.controller.signal.aborted)return;
     entry.failed=true;
     setTimeout(()=>{if(gardens.get(key)===entry){gardens.delete(key);again()}},15000);
   }
   again();
 }
 function chunk(ix,iy,lod,data,points){
   const out=[],step=lod>=1?1:2;
   const [X,Y]=local(ix*100,iy*100),[U,V]=local(ix*100+100,iy*100),[W,Z0]=local(ix*100,iy*100+100);
   for(const p of points || scatter[ix%5+5*(iy%5)]){
     if(points && lod===0 && p.h<3.5)continue;
     if(!points && step===2 && p.id>=2500)break;
     let seed=bushSeed(ix,iy,p.id);
     const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
     // Vary each repeat without transferring trees over a block boundary.
     const u=points?p.x/100:Math.max(.00001,Math.min(.99999,(p.x%100+1.55*(rand()-.5))/100));
     const v=points?p.y/100:Math.max(.00001,Math.min(.99999,(p.y%100+1.55*(rand()-.5))/100));
     const col=ix%20*20+Math.floor(u*20),row=399-iy%20*20-Math.floor(v*20);
     const base=points?p.h:data[col+400*row]*.5;
     if(!base)continue;
     const x=X+u*(U-X)+v*(W-X),y=Y+u*(V-Y)+v*(Z0-Y);
     if(ground.corridor?.(x,y))continue;
     const z=ground(x,y),h=base*(.93+.14*rand()),r=points?p.r:Math.min(step===1?4.6:7.8,h*.52+(step===1?1.5:3.2))*(.90+.23*rand());
     if(seaRoot(z)||ground.overpass?.(x,y,z,h,r))continue;
     const pine=conifers && h>12 && rand()<.85;
     const tint=100+rand()*.8+(pine?1:0);
     // Encode a smooth crown normal and tree colour in the existing material float.
     function crown(X,Y,Z,H,R,N,k){
       const pack=(a,b,c)=>104+(Math.round((a+1)*15.5)+32*Math.round((b+1)*15.5)+1024*Math.round((c+1)*15.5)+32768*Math.round((k-100)*63))/131072;
       const tip=[X+R*(rand()-.5)*.48,Y+R*(rand()-.5)*.48,Z+H,pack(0,0,1)];
       const foot=[X,Y,Z,pack(0,0,-1)];
       const phase=rand()*6.28;
       let last;
       for(const [e,w,nz] of (lod===0?[[.49,.92,-.26],[.885,.75,.63]]:[[.26,.78,-.61],[.64,1,.07],[.90,.69,.69]])){
         const ring=[];
         for(let a=0;a<N;a++){
           const t=a*6.283185/N+phase+e*.73,rad=R*w*(.80+.40*rand());
           const dx=Math.sin(t),dy=Math.cos(t),flat=Math.sqrt(1-nz*nz);
           ring.push([X+dx*rad,Y+dy*rad,Z+H*(e+(rand()-.5)*.115),pack(dx*flat,dy*flat,nz)]);
         }
         for(let a=0;a<N;a++){
           const b=(a+1)%N;
           if(!last)tri(foot,ring[a],ring[b],k);
           else {tri(last[a],last[b],ring[b],k);tri(last[a],ring[b],ring[a],k)}
         }
         last=ring;
       }
       for(let a=0;a<N;a++)tri(last[a],last[(a+1)%N],tip,k);
     }
     function vertex(a,c){out.push(a[0],a[1],a[2],a[3]??c)}
     function tri(a,b,c,k){vertex(a,k);vertex(b,k);vertex(c,k)}
     if(points){
       // One compact crown per cluster. Shrubs and hedges reach the ground.
       const foot=h<3.5?-.12:-.02;
       crown(x,y,z+foot*h,h*(1-foot),r,lod===0?4:5,tint);
       continue;
     }
     const f=pine?.25:.18;
     if(lod===2){
       const w=.13+h*.009;
       for(let a=0;a<5;a++){
         const P=(k,m)=>[x+w*Math.cos(k*1.25664)*m,y+w*Math.sin(k*1.25664)*m,z+(m===1?h*.62:-2)];
         tri(P(a,2),P(a+1,2),P(a,1),102);tri(P(a,1),P(a+1,1),P(a+1,2),102);
       }
     }
     crown(x,y,z+(lod===0?-.15:f)*h,h*(lod===0?1.15:1-f),r,lod===2?7:lod===1?6:5,tint,pine);
     if(lod===2)for(let a=0;a<4;a++){
       const angle=a*1.57+rand(),lift=.28+rand()*.26;
       crown(x+Math.cos(angle)*r*.64,y+Math.sin(angle)*r*.64,z+h*lift,h*(.92-lift)*(.74+.24*rand()),r*.58,4,tint,pine);
     }
   }
   if(!out.length)return {lod,count:0};
   const vertices=new Float32Array(out);
   const buffer=dev.createBuffer({size:vertices.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
   dev.queue.writeBuffer(buffer,0,vertices);
   return {buffer,count:vertices.length/4,lod};
 }

 return {tiles,follow(e,n,detail,msl,zoom){
  const [a,b]=project(toGrid,g.lon+e/sx,g.lat+n/sy);
  const decksReady=ground.deckReady?.();
  const wanted=new Set(),near=new Set(),jobs=[];
  const layer=g.atlas.follow(a,b,e,n,again);
  let pending=layer.pending,failed=layer.failed,count=0;
  if(g.on){
   const cx=Math.floor(a/100),cy=Math.floor(b/100);
   for(let i=cx-11;i<=cx+11;i++)for(let j=cy-11;j<=cy+11;j++){
    const d=Math.hypot(i*100+50-a,j*100+50-b);
    if(d>1070)continue;
    const pack=Math.floor(i/20)+'_'+Math.floor(j/20);
    if(g.gardens && g.gardenKeys?.has(pack) && d<610){
      near.add(pack);
      if(!gardens.has(pack))loadGarden(pack);
      const garden=gardens.get(pack);
      if(garden.failed)failed=true;
      else if(!garden.blocks)pending=true;
      const points=garden.blocks?.get(i%20+20*(j%20));
      if(points){
        // Cache block elevation for both stationary playback and flight.
        if(points.elevation===undefined){
          const [x,y]=local(i*100+50,j*100+50);
          points.elevation=ground(x,y);
        }
        const distance=Math.hypot(d,msl-points.elevation)*zoom;
        const key="garden"+i+"_"+j,old=tiles.get(key);
        if(distance<(old?550:510)){
          const lod=distance<(old?.lod===1?265:235)?1:0;
          wanted.add(key);
          if(old?.lod!==lod || (decksReady && !old.decksReady))jobs.push({i,j,key,lod,d,points});
        }
      }
    }
    if(!available.has(pack))continue;
    near.add(pack);
    if(!cache.has(pack))request(pack);
    const entry=cache.get(pack);
    if(entry.failed){failed=true;continue}
    if(!entry.data){pending=true;continue}
    if(d>930)continue;
    const [gx,gy]=local(i*100+50,j*100+50);
    const range=Math.hypot(d,msl-ground(gx,gy)-9);
    if(range>925)continue;
    const apparent=range*zoom;
    const key=i+'_'+j,old=tiles.get(key);
    wanted.add(key);
    const lod=apparent<(old?.lod===2?158:133)?2:apparent<(old?.lod===1?280:245)?1:0;
    if(old?.lod===lod && old.detail===detail && (!decksReady||old.decksReady))continue;
    jobs.push({i,j,key,lod,d,data:entry.data});
   }
  }
  for(const [k,item] of gardens)if(!g.gardens || !near.has(k)){item.controller.abort();gardens.delete(k)}
  for(const [k,item] of cache)if(!near.has(k)){item.controller.abort();cache.delete(k)}
  for(const [k,item] of tiles)if(!wanted.has(k)){item.buffer?.destroy();tiles.delete(k)}
  if(!g.on)return;
  const start=performance.now();
  jobs.sort((a,b)=>a.d-b.d);
  for(const {i,j,key,lod,data,points} of jobs){
    const tile=chunk(i,j,lod,data,points);
    tile.decksReady=decksReady;
    tile.detail=detail;
    tiles.get(key)?.buffer?.destroy();
    tiles.set(key,tile);
    if(performance.now()-start>5){again();pending=true;break}
  }
  for(const item of tiles.values())count+=item.count;
  const status=failed?'Retrying tiles…':pending?'Loading trees…':count||layer.exists?'LiDAR canopy':'No canopy here';
  if(g.note!==status){g.note=status;g.refresh()}
 }};
}

// Five 6 km tiles per axis, with a wrapping atlas centred on the current flight.
export function forestAtlas(dev,g){
 const image=dev.createTexture({size:[1500,1500],format:"rg8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
 const params=dev.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const available=new Set(g.coverage.coarse),empty=new Uint8Array(180000),loaded=new Map();
 let last="";
 const sx=111320*Math.cos(g.lat*Math.PI/180);
 function put(item,data){
  g.groundRevision=(g.groundRevision||0)+1;
  dev.queue.writeTexture({texture:image,origin:[item.x%5*300,item.y%5*300]},data,{bytesPerRow:600},[300,300]);
 }
 let active=0;
 async function load(o,again){
  active++;o.busy=true;
  try{
   const r=await fetch(tilePath(o.key),{signal:o.ctrl.signal});
   if(!r.ok)throw Error(r.status);
   const bytes=new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
   if(bytes.length!==empty.length)throw Error('Invalid canopy');
   if(loaded.get(o.key)===o){
    // Source rows are north first. Atlas Y increases northward.
    const data=new Uint8Array(bytes.length);
    for(let j=0;j<300;j++)data.set(bytes.subarray(j*600,j*600+600),(299-j)*600);
    put(o,data);o.ready=true;
   }
  }catch(e){
   if(!o.ctrl.signal.aborted){
    o.failed=true;
    setTimeout(()=>{if(loaded.get(o.key)===o){o.failed=false;again()}},12000);
   }
  }finally{active--;o.busy=false;again()}
 }
 function follow(a,b,e,n,again){
  const x=Math.floor(a/6000),y=Math.floor(b/6000),key=g.on?x+','+y:'off';
  if(key!==last){
   last=key;
   for(const [k,o] of loaded)if(!g.on||Math.abs(x-o.x)>2||Math.abs(y-o.y)>2){
    o.ctrl.abort();loaded.delete(k);if(o.ready)put(o,empty);
   }
   if(g.on)for(let i=x-2;i<=x+2;i++)for(let j=y-2;j<=y+2;j++){
    const k=i+'_'+(j+1000);
    if(!available.has(k)||loaded.has(k))continue;
    const d=Math.hypot(Math.max(0,Math.abs(a-6000*i-3000)-3000),Math.max(0,Math.abs(b-6000*j-3000)-3000));
    loaded.set(k,{x:i,y:j,key:k,d,ctrl:new AbortController()});
   }
  }
  if(!g.on){dev.queue.writeBuffer(params,0,new Float32Array(8));return {}}
  const dx=project(toGrid,g.lon+(e+100)/sx,g.lat+n/111160);
  const dy=project(toGrid,g.lon+e/sx,g.lat+(n+100)/111160);
  dev.queue.writeBuffer(params,0,new Float32Array([a,b,1,0,(dx[0]-a)/100,(dx[1]-b)/100,(dy[0]-a)/100,(dy[1]-b)/100]));
  const queue=Array.from(loaded.values()).filter(o=>!o.ready&&!o.busy&&!o.failed).sort((a,b)=>a.d-b.d);
  for(const o of queue){if(active>=4)break;load(o,again)}
  return {pending:active||queue.length,failed:[...loaded.values()].some(o=>o.failed),exists:loaded.size};
 }
 return {follow,view:image.createView(),params};
}

// Project once per kilometre. Local affine bases retain NZTM grid convergence.
export function nationalKey(scene,e,n){
 const [x,y]=project(toGrid,scene.lon+e/(111320*Math.cos(scene.lat*Math.PI/180)),scene.lat+n/111160);
 return 'b_'+Math.floor(x/1000)+'_'+Math.floor(y/1000);
}
export function nationalTiles(area,scene,e,n){
 const sx=111320*Math.cos(scene.lat*Math.PI/180),sy=111160;
 const [a,b]=project(toGrid,scene.lon+e/sx,scene.lat+n/sy);
 const cx=Math.floor(a/1000),cy=Math.floor(b/1000),out=[];
 function pos(i,j){
   const [lon,lat]=project(fromGrid,i*1000,j*1000);
   return [(lon-scene.lon)*sx,(lat-scene.lat)*sy];
 }
 for(let i=cx-2;i<=cx+2;i++)for(let j=cy-2;j<=cy+2;j++){
   const key='b_'+i+'_'+j,distance=Math.hypot(i+.5-a/1000,j+.5-b/1000);
   if(distance>2.15||!area.keys.has(key))continue;
   const [x,y]=pos(i,j),[u,v]=pos(i+1,j),[w,z]=pos(i,j+1);
   out.push({key,distance,x,y,scale:1,basis:[(u-x)/1000,(v-y)/1000,(w-x)/1000,(z-y)/1000]});
 }
 return out.sort((a,b)=>a.distance-b.distance);
}
export function tileCentre(i,j){
 const [lon,lat]=project(fromGrid,1000*i+500,1000*j+500);
 return [lat,lon];
}
