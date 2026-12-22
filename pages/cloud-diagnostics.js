// Diagnostic reconstruction for the ICON forecasts. All distances in km.
const clamp=x=>Math.min(1,Math.max(0,x)), mix=(a,b,t)=>a+(b-a)*t;
const levels=[115,110,106,100,96,90,84,78,72,66];
const cache=new Map();
function cached(url,read){
 if(!cache.has(url)){
   if(cache.size>240)cache.delete(cache.keys().next().value);
   cache.set(url,read().catch(e=>{cache.delete(url);throw e}));
 }
 return cache.get(url);
}
const decode=Float32Array.from({length:256},(_,i)=>Math.expm1(i/25)/1000);
const Z=Array.from({length:121},(_,i)=>i*.1+Math.max(0,i-80)*.1);
function hash(x,y){
 let v=Math.imul(x,1597334677)^Math.imul(y,3812015801);
 v=Math.imul(v^(v>>>16),0x45d9f3b);
 return ((v^(v>>>16))>>>0)/4294967296;
}
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;
 return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b);
}
function cell(c,data,w,h){
 const {i,n,levels:l}=c, val=j=>data[j*n+i],height=j=>((data[j*n+2*i]+256*data[j*n+2*i+1])<<16>>16)*.005;
 const base=height(13),top=height(15),H=top-base;
 let liquid=decode[val(17)],ice=decode[val(18)];
 const rain=decode[val(20)];
 const resolvedIce=ice;
 // EU has no diagnostic column condensate. These are illustrative optical
 // targets in kg/m². Only supplement the part missing from resolved QC/QI.
 if(c.eu){
   const low=val(0)*.01,mid=val(1)*.01,high=val(2)*.01;
   liquid=Math.max(0,.09*low*low+.055*mid*mid-liquid);
   ice=Math.max(0,.045*high*high+.018*mid*mid-ice);
 }
 const deep=base>=0&&H>3, share=deep ? .12+.2*clamp(rain) : 0;
 const d={base,top,H,liquid,ice,rain,share,data,c,w,h};
 // Require diagnosed depth plus either convective rainfall or cloud
 // fraction in the active layer. A resolved cloudy column may also contain
 // an embedded convective core. Merge its opacity by maximum below.
 let optical=liquid+.23*ice;
 if(c.eu && deep){
   let fraction=0;
   for(let k=0;k<levels.length;k++){
     const z=l[(levels[k]-47)*n+i]*.001;
     if(z>=base && z<=top)fraction=Math.max(fraction,val(3+k)*.01);
   }
   if(rain<.05 && fraction<.15)return d;
   optical=.17*clamp(.72*clamp(rain/1.2)+.42*fraction+.14*clamp((H-4)/4));
 }
 if(share*optical<=.0001)return d;
 const strength=clamp(optical/.17)**.65;
 const scale=Math.max(.34,Math.min(1.2,H/10))*(.69+.31*strength)*(c.eu ? .82 : 1);
 const [u,v,m,r,U,V]=w, speed=Math.hypot(U-m,V-r);
 const ax=speed>.1?(U-m)/speed:1,ay=speed>.1?(V-r)/speed:0;
 const drift=[];
 let x=0,y=0,px=0,py=0,prev=base;
 for(let j=0;j<=100;j++){
   const z=base+H*j/100,k=z<h[1]?0:1,t=clamp((z-h[k])/(h[k+1]-h[k]));
   const vx=mix(w[k*2],w[k*2+2],t)-m,vy=mix(w[k*2+1],w[k*2+3],t)-r;
   x+=(vx+px)*.5*(z-prev)/(9+15*strength);y+=(vy+py)*.5*(z-prev)/(9+15*strength);
   const f=1/Math.hypot(1,Math.hypot(x,y)/(.7*H));
   drift.push([x*f,y*f]);px=vx;py=vy;prev=z;
 }
 d.tower={drift,strength,scale,ax,ay};
 if(top>7.5&&H>5&&(c.eu ? resolvedIce>.003 || rain>.1 : decode[val(19)]>.01)&&val(2)>30)
   d.cap=[c.e+drift[89][0],c.v+drift[89][1],U,V,U-m,V-r,scale,strength,top,H];
 return d;
}
function decks(d){
 const {c,liquid,ice,share,data}=d;
 if(!liquid&&!ice)return;
 const heights=[c.z*.001+.06,...levels.map(l=>c.levels[(l-47)*c.n+c.i]*.001),16];
 const f=[0,...levels.map((_,j)=>data[(3+j)*c.n+c.i]*.01),0];
 const occ=new Float32Array(121);
 let j=1;
 for(const [k,lo,hi,mid,width] of [[0,0,21,.95,2.07],[1,21,75,4.2,5.43],[2,75,121,10.5,8.5]]){
   const cover=data[k*c.n+c.i]*.01;
   let max=.001;
   for(let z=lo;z<hi;z++){
     while(j<11&&Z[z]>heights[j])j++;
     if(Z[z]<heights[0])continue;
     const a=mix(f[j-1],f[j],clamp((Z[z]-heights[j-1])/Math.max(.001,heights[j]-heights[j-1])));
     max=Math.max(max,occ[z]=Math.max(a,.14*cover*Math.exp(-(((Z[z]-mid)/(width*.24))**2))));
   }
   for(let z=lo;z<hi;z++)occ[z]*=Math.min(2.5,cover/max);
 }
 let water=0,frozen=0;
 for(let z=0;z<121;z++){
   const warm=clamp((7.2-Z[z])/3.3),weight=occ[z]*(z>80?.2:.1);
   water+=weight*warm;frozen+=weight*(1-warm);
 }
 d.occ=occ;d.L=liquid*(1-share)/Math.max(.18,water);d.I=.23*ice*(1-share)/Math.max(.18,frozen);
}
function plume(d,e,n,q,estimatedRain){
 const {base,top,H,tower:{drift,strength,scale:s,ax,ay},rain,w,c}=d;
 const dx=e-c.e,dy=n-c.v;
 if(dx*dx+dy*dy>256)return;
 const wind=Math.max(1,Math.hypot(w[0],w[1])/11);
 const seed=c.seed;
 for(let k=0;k<=120&&Z[k]<=top;k++){
   const z=Z[k];
   if(z<base){
     if(!estimatedRain && rain>=.05){
       const t=(base-z)/(6*wind),radius=s*(1.22+.75*Math.sqrt(Math.min(2,rain)));
       const r=((dx-w[0]*t)**2+((dy-w[1]*t)/1.14)**2)/radius**2;
       q[242+k]+=1e4*Math.exp(-(r**1.28))*rain/21.6*Math.min(12,151/(3.34*radius**2));
     }
     continue;
   }
   const t=(z-base)/H,[a,b]=drift[Math.round(t*100)],x=(dx-a)*ax+(dy-b)*ay,y=(dy-b)*ax-(dx-a)*ay;
   const r=Math.hypot(x,y);
   if(r>5.8*s+.6)continue;
   let body=clamp(.5+(s*(1.65+1.82*Math.exp(-10*t)+.4*Math.sin(8*t+seed%6)+.92*t**3)-r)/.73)*clamp((1-t)*12);
   if(d.cap)body=Math.max(body,clamp((1-((x+.72*s)/(2.75*s))**2-(y/(2.65*s))**2-((t-.86)/.156)**2)*3));
   for(const [a,b,z0,r0] of d.lobes){
     if(body===1)break;
     const dist=(t-z0)*H*.82;
     if(Math.abs(dist)<r0+.42)body=Math.max(body,clamp(.5+(r0-Math.sqrt((x-a)**2+(y-b)**2+dist*dist))/.83));
   }
   body=Math.max(body,clamp((3.7-Math.hypot(x/1.15,y)/s)*1.45)*clamp(1-(t/.155)**2));
   q[k*2]=Math.max(q[k*2],1e4*body*clamp((1-t)*36)*strength*(d.tower.opacity??1)*(.52+.29*clamp(rain)));
 }
}
// Advect detached ice at the upper wind. Extend its lifetime only where
// the native QI profile intersects the drifting shelf, not on total cover.
function support(cells,x,y,z){
 let best=19**2,amount=0;
 for(const {c,data} of cells){
   const r=(c.e-x)**2+(c.v-y)**2;
   if(r>=best)continue;
   best=r;amount=0;
   for(let j=0;j<11;j++){
     const h=c.levels[(41-3*j)*c.n+c.i]*.001;
     const qi=decode[data[(21+j)*c.n+c.i]]*1e-4;
     amount=Math.max(amount,clamp(qi/2e-5)*clamp((1.7-Math.abs(h-z))/.95));
   }
 }
 return amount;
}
function paint(buf,offset,cap,age,free,gain,ice){
 const [x0,y0,U,V,u,v,s,strength,top,H]=cap;
 const tx=U*free*.06,ty=V*free*.06;
 const t=clamp(free/42),release=t*t*(3-2*t);
 const x=x0+tx*release,y=y0+ty*release;
 const ax=u*age*.06+tx*(1-release),ay=v*age*.06+ty*(1-release);
 const length=Math.hypot(ax,ay),A=length>.1?ax/length:1,B=length>.1?ay/length:0;
 const radius=s*5.4+free*.042,bias=clamp(Math.hypot(u,v)/8),stretch=1+bias*Math.min(1.35,length/24);
 const decay=Math.exp(-free/34)*clamp((110-free)/30);
 const sustained=Math.exp(-free/105)*clamp((240-free)/45);
 const opacity=mix(decay,sustained,ice);
 if(!opacity)return;
 const R=radius*2.1;
 for(let i=Math.max(0,Math.floor((56+Math.min(x,x+ax)-R)/2));i<=Math.min(56,(56+Math.max(x,x+ax)+R)/2);i++)
 for(let j=Math.max(0,Math.floor((56+Math.min(y,y+ay)-R)/2));j<=Math.min(56,(56+Math.max(y,y+ay)+R)/2);j++){
   const dx=i*2-56-x,dy=j*2-56-y,a=dx*A+dy*B,b=dy*A-dx*B;
   const f=clamp(a/Math.max(.1,length)),width=radius*(1+.55*f*clamp(length/15));
   const d=Math.hypot(b,a-length*f)/width;
   if(d>=1.23)continue;
   const edge=clamp((1.13-d)/(.31+.38*f)),half=Math.max(.52,Math.min(1.14,H*.084))*(1-.6*f)+free*.003;
   const centre=top-.108*H+f*.03*H-Math.min(1,free*.009);
   const fade=clamp(Math.min(i,j,56-i,56-j)*2/9);
   for(let k=Math.max(0,Math.floor((top-.68*H-4.6)*2.5));k<31&&4+k*.4<=top;k++){
     const z=4+k*.4;
     let density=clamp((half+.22-Math.abs(z-centre))/.44)*edge*(.21*(1-f)**1.9+.009)*strength*gain*opacity;
     if(release<1){
       const depth=(top-z)/H,r=clamp((depth-.11)/.52),lag=r*release*(1-release)*.85;
       const X=a+lag*(tx*A+ty*B)-bias*(.40-.47*r)*radius,Y=b+lag*(ty*A-tx*B);
       const shape=Math.hypot(X>0?X/stretch:X,Y)/(radius*(.26+.96*(1-r)**1.25));
       density=Math.max(density,.245*strength*gain*(1-release)*clamp((depth-.04)*16)*clamp((.68-.39*release-depth)*10)*clamp((1.12-shape)*3.5)*(1-.66*r));
     }
     const pos=offset+k*3249+j*57+i;
     buf[pos]=Math.max(buf[pos],Math.min(255,Math.round(Math.sqrt(fade*density)*510)));
   }
 }
}
function anvils(history,step,axis){
 if(!Object.values(history).some(cells=>cells.some(d=>d.cap)))
   return {bytes:new Uint8Array(0),axis:[0,0,0,0]};
 const bytes=new Uint8Array(57*57*31*13);
 let active=false;
 for(let frame=0;frame<13;frame++){
   const time=Math.min(36,step+frame/12),h=Math.floor(time),f=time-h;
   const draw=(cap,age,free,gain,ice=0)=>{
     active=true;paint(bytes,frame*100719,cap,age,free,gain,ice);
   };
   for(let j=Math.max(1,h-4);j<=Math.min(36,h+1,step+1);j++){
     for(const [i,{cap}] of history[j].entries()){
       if(!cap)continue;
       const prev=history[j-1]?.[i].cap,next=history[j+1]?.[i].cap;
       const mins=(time-j)*60;
       if(mins<0){
         if(!prev&&mins> -45)draw(cap,18*(1+mins/45)**2,0,(1+mins/45)**2);
       }else if(next){
         if(j===h)draw(cap.map((x,k)=>mix(x,next[k],f)),Math.min(36,(prev?36:18)+mins*.3),0,1);
       }else{
         const free=Math.max(0,mins-40);
         if(free>=240)continue;
         let ice=0;
         if(free>0){
           const [x,y,U,V,,,,,top,H]=cap;
           const at=k=>support(history[k],x+U*free*.06,y+V*free*.06,top-.108*H-Math.min(1,free*.009));
           ice=f?mix(at(h),at(Math.min(36,h+1)),f):at(h);
         }
         draw(cap,Math.min(36,(prev?36:18)+Math.min(40,mins)*.3),free,Math.max(.38,1-Math.min(40,mins)/65),ice);
       }
     }
   }
 }
 return {bytes:active?bytes:new Uint8Array(0),axis:active?axis:[0,0,0,0]};
}
export async function diagnostics({base,estimatedRain=false,eu=false,step,tiles,gridTile,unpack,halves,field,tileLat,tileLon,scale,a,b}){
 const history={},start=Math.max(1,step-5),end=Math.min(36,step+1);
 for(let h=start;h<=end;h++)history[h]=[];
 const packs=await Promise.all(tiles.map(async name=>{
   const windURL=base+"wind/"+name+".bin";
   const [grid,wind,...days]=await Promise.all([
     gridTile(base,name),cached(windURL,async()=>{
       const r=await field(windURL);
       if(!r.ok)throw Error("ICON wind unavailable");
       const bytes=await r.arrayBuffer();
       if(typeof document==="undefined")self.postMessage({windTile:{name,bytes}});
       return new Uint16Array(bytes);
     }),...Object.keys(history).map(h=>{
       const url=base+(100+Number(h))+"/"+name;
       return cached(url,async()=>new Uint8Array(await unpack(url)));
     })]);
   return {name,grid,wind,days};
 }));
 for(const {name,grid,wind,days} of packs){
   const n=grid.byteLength/159;
   if(!Number.isInteger(n)||days.some(d=>d.length!==n*32)||!wind.length||wind.length%220)throw Error("Invalid cloud diagnostics");
   const coords=new Float32Array(grid,0,2*n),levels=new Uint16Array(grid.slice(11*n)),ground=new Int16Array(grid,8*n,n);
   const [west,south]=name.split("_").map(Number);
   const rows=new Map();
   for(let r=0;r<wind.length;r+=220)rows.set(wind[r],r);
   for(let i=0;i<n;i++){
     const lat=coords[i],lon=coords[i+n],e=(lon-tileLon)*scale,v=(lat-tileLat)*111.16;
     if(Math.abs(e)>95||Math.abs(v)>95)continue;
     const c={eu,e,v,n,i,levels,z:ground[i],seed:Math.abs(Math.round(lat*10000)*65537+Math.round(lon*10000))};
     const row=rows.get(Math.floor(Math.fround((lat-south)*10))*20+Math.floor(Math.fround((lon-west)*10)));
     if(row==null)throw Error("ICON wind grid mismatch");
     const heights=[1,2,3].map(k=>wind[row+k]/1000);
     for(let j=0;j<days.length;j++){
       const h=start+j,w=[0,1,2,3,4,5].map(k=>halves[wind[row+4+6*(h-1)+k]]);
       const d=cell(c,days[j],w,heights);history[h].push(d);
     }
   }
 }
 // Use neighbourhood prominence to soften weaker cells around the core
 // of a storm. Keep parallel cores along a line and preserve the rain field.
 if(eu)for(const cells of Object.values(history)){
   const active=cells.filter(d=>d.tower);
   for(const d of active)d.score=clamp(d.H/10)+Math.log1p(d.rain)*.75+.28*d.tower.strength;
   for(const d of active){
     let excess=0;
     for(const o of active){
       if(o.score<=d.score)continue;
       const r2=(o.c.e-d.c.e)**2+(o.c.v-d.c.v)**2;
       if(r2<144)excess=Math.max(excess,(o.score-d.score)*clamp((144-r2)/90));
     }
     const core=1/(1+6*excess**2);
     d.tower.opacity=core**2;
     d.tower.scale*=.68+.32*core;
     if(d.cap){
       d.cap[6]=d.tower.scale;
       d.cap[7]*=core;
     }
   }
 }
 for(const d of history[step]){
       const {c}=d;
       if(c.e*c.e+c.v*c.v<66*66){
         decks(d);d.lobes=[];
         if(d.tower)for(let m=0;m<14;m++){
           const angle=m*2.4+c.seed%13,s=d.tower.scale,r=s*(1.15+1.18*hash(c.seed,m));
           for(const [size,offset,lift] of [[r,1.75,0],[.64*r,2.72,.058],[.43*r,3.18,.10]])
             d.lobes.push([Math.cos(angle)*offset*s,Math.sin(angle)*offset*s,.04+.87*m/13+lift,size]);
         }
       }
 }
 const local=history[step].filter(({c})=>c.e*c.e+c.v*c.v<66*66);
 // Preselect contributors for 8 km observer blocks in the rotated lattice.
 const blocks=Array.from({length:64},(_,i)=>{
   const x=(i%8)*8-28.5,y=(i>>3)*8-28.5;
   const near=local.filter(d=>(d.c.e-x*a+y*b)**2+(d.c.v-x*b-y*a)**2<=(eu?21:25)**2);
   return {near,towers:near.filter(d=>d.tower)};
 });

 const q=new Float32Array(363);
 const reach2=eu?100:400;
 const clear=!local.some(d=>d.tower)&&!local.some(d=>d.occ);
 return {ice:anvils(history,step,[0,0,a,b]),add(x,y,profile,sum){
   if(clear)return;
   q.fill(0);
   const e=x*a-y*b,v=x*b+y*a;
   let weight=0;
   const {near,towers}=blocks[((y+32)>>3)*8+((x+32)>>3)];
   for(const d of near){
     const r=(e-d.c.e)**2+(v-d.c.v)**2;
     if(r>reach2)continue;
     const w=clamp((reach2-r)/(.55*reach2))/(r+.025*reach2);weight+=w;
     if(!d.occ)continue;
     let last=-1,xx,yy,broad;
     for(let k=0;k<121;k++){
       const p=d.occ[k];if(!p)continue;
       const layer=k<21?0:k<75?1:2;
       if(last!==layer){
         xx=tileLon*scale+e-d.w[layer*2]*.18*step;
         yy=tileLat*111.16+v-d.w[layer*2+1]*.18*step;
         broad=.7*noise(xx/6+layer*81,yy/6);last=layer;
       }
       const N=broad+.3*noise(xx/2+Z[k]*.25,yy/2);
       const mask=clamp((p-clamp((N-.5)*1.8+.5)+.08)/.16);
       q[2*k]+=w*mask*mix(d.I,d.L,clamp((7.2-Z[k])/3.3))*1e4;
     }
   }
   if(weight)for(let k=0;k<121;k++)q[k*2]/=weight;
   // Add only the missing layer water, then take the maximum with core
   // opacity so a resolved part of a tower is never counted twice.
   if(eu)for(let k=0;k<121;k++){profile[k*2]+=q[k*2]*sum;q[k*2]=0;}
   for(const d of towers)if((e-d.c.e)**2+(v-d.c.v)**2<=256)plume(d,e,v,q,estimatedRain);
   if(eu){
     for(let k=0;k<121;k++){
       profile[2*k]=Math.max(profile[2*k],q[2*k]*sum);
       profile[242+k]+=q[242+k]*sum;
     }
   }else for(let k=0;k<363;k++)profile[k]+=q[k]*sum;
 }};
}
