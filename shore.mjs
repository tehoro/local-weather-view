import {shelf} from './shelf.mjs?v=75c0c1cf55ab';
import {depthTiles,targetCoast} from './depths.mjs?v=75c0c1cf55ab';
// Shore grid in terrain coordinates. Rebuilt only after translation or terrain changes.
// CE17, Dunedin coastal LiDAR DEM 2025, LINZ CC BY 4.0. 2 m averaged to 6 m, NZVD2016.
const N=224,L=N*N;
// z = deep-water wavenumber times depth. Solve x tanh x = z,
// then integrate excess wavenumber towards shore. The phase correction
// on a plane beach is integral(z)/bottom slope, in radians.
export function dispersionTable(){
 const table=new Float32Array(1025*4);
 let integral=0,previous=0;
 for(let i=1024;i>=0;i--){
   const root=Math.max(i/512,1e-5),z=root*root;
   let x=Math.max(z,root);
   for(let j=0;j<5;j++){
     const t=Math.tanh(x);
     x-=(x*t-z)/(t+x*(1-t*t));
   }
   const ratio=x/z,derivative=2*root*(ratio-1);
   if(i<1024)integral+=(previous+derivative)/1024;
   previous=derivative;
   table.set([ratio,integral,.5*(1+2*x/Math.sinh(2*x)),0],4*i);
 }
 return table;
}
export function coast(dev,refresh){
 const table=dispersionTable();
 const buffer=dev.createBuffer({size:64*L+table.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
 dev.queue.writeBuffer(buffer,64*L,table);
 const nz=depthTiles(refresh),other=depthTiles(refresh,true),sat=shelf(refresh);
 let tiles=nz;
 const near=ring(10,0),wide=ring(30,32*L);
 let ground;
 return {buffer,set ground(fn){ground=fn},prepare(...args){
   tiles=targetCoast(args[1])?other:nz;
   if(tiles===other)sat.follow(args[1]);
   tiles.follow(args[1]);
   const result=near(...args);
   wide(...args);
   if(tiles.loading||(tiles===other&&sat.loading))result[3]='Loading depths…';
   else if(wide.hits||near.hits)result[3]=tiles===nz?'LINZ + estimated':'Regional depths + estimates';
   else if(near.coarse||wide.coarse)result[3]='Copernicus + estimates';
   return result;
 }};
 function ring(step,offset){
 // A separable binomial filter. Only used on shore grid rebuilds.
 const scratch=new Float32Array(L);
 function soften(arr){
   for(let i=0;i<L;i++){
     const x=i%N;
     scratch[i]=x<2||x>=N-2?arr[i]:(arr[i-2]+4*arr[i-1]+6*arr[i]+4*arr[i+1]+arr[i+2])/16;
   }
   for(let i=2*N;i<L-2*N;i++)arr[i]=(scratch[i-2*N]+4*scratch[i-N]+6*scratch[i]+4*scratch[i+N]+scratch[i+2*N])/16;
 }
 const sums=new Int32Array((N+1)*(N+1));
 const field=new Float32Array(4*L),dist=new Float32Array(L),land=new Uint8Array(L);
 let tile,loading,revision,cx,cy,prevBits,angle,open=0,kind='',version=0,last=-1;
 // Propagation delay follows the bed. The ray trace only controls shelter.
 const path=new Float32Array(4*L),work=new Float32Array(L),lee=new Float32Array(L),slow=new Float32Array(L);
 let cachedPeriod;
 function traceWave(theta,period){
   const ex=Math.cos(theta),ey=-Math.sin(theta);
   const sx=ex<0?1:-1,sy=ey<0?1:-1;
   const ax=Math.abs(ex),ay=Math.abs(ey);
   const a=ax/(ax+ay),b=1-a,h=step/(ax+ay);
   for(let j=0;j<N;j++)for(let l=0;l<N;l++){
     const x=sx>0?l:N-1-l,y=sy>0?j:N-1-j,i=x+N*y;
     const f=l?i-sx:i,g=j?i-sy*N:i;
     lee[i]=0;
     lee[i]=land[i]?1:(lee[f]*a+lee[g]*b)*Math.exp(-h/130);
   }
   for(let i=N+1;i<L-N-1;i++){
     path[4*i+3]=lee[i];
     if(!land[i]&&lee[i]>.02&&i>=3*N&&i<L-3*N&&i%N>=3&&i%N<N-3){
       // Finite angular spread allows a little energy past a headland.
       const side=Math.round(ey*3)-Math.round(ex*3)*N;
       const spill=Math.min(lee[i],lee[i+side],lee[i-side]);
       path[4*i+3]=.68*lee[i]+.32*spill;
     }
   }
   {
     // Bound both partial derivatives of the distance correction to 0.46.
     // Even at diagonal incidence the projected gradient stays below one.
     // Bound the offset to 38 m so crossfading over 260 m also stays monotonic.
     for(let i=0;i<L;i++){

       // Keep the delay fixed to the bed. Updating direction or period
       // must not move the entire nearshore phase map on a single frame.
       // Depth and shore distance both shorten the incoming wavelength.
       const distance=Math.max(0,field[4*i+1]),depth=Math.max(0,field[4*i]);
       slow[i]=5*Math.log1p(Math.exp((37.9-.435*distance-1.2*depth)/5));
     }
     soften(slow);
     const delta=step*.46;
     for(let i=0;i<L;i++){
       if(i%N)slow[i]=Math.min(slow[i],slow[i-1]+delta);
       if(i>=N)slow[i]=Math.min(slow[i],slow[i-N]+delta);
     }
     for(let i=L-1;i>=0;i--){
       if(i%N<N-1)slow[i]=Math.min(slow[i],slow[i+1]+delta);
       if(i<L-N)slow[i]=Math.min(slow[i],slow[i+N]+delta);
       path[4*i]=slow[i];
     }
   }
   for(let i=2*N+2;i<L-2*N-2;i++){
     path[4*i+1]=(path[4*i+8]-path[4*i-8])/(4*step);
     path[4*i+2]=(path[4*i+8*N]-path[4*i-8*N])/(4*step);
   }
   dev.queue.writeBuffer(buffer,offset+16*L,path);
 }
 function prepare(sea,pos,home,flight,bits,rev,from,period){
   const rad=Math.PI/180;
   const east=(pos.lon-170.504)*77570,north=(pos.lat+45.9098)*111150;
   const local=!offset&&Math.max(Math.abs(east),Math.abs(north))<2700;
   if(local&&!loading){
     loading=fetch('./surf-ce17.bin').then(async r=>{
       if(!r.ok)throw Error();
       const a=new Int16Array(await r.arrayBuffer());
       if(a.length!==512*512)throw Error();
       tile=a;version++;refresh();
     }).catch(()=>{tile=null;version++;refresh()});
   }
   const X=Math.round(flight.x/320)*320,Y=Math.round(flight.y/320)*320;
   const sn=Math.sin(home*rad),cs=Math.cos(home*rad);
   if(prepare.store!==tiles||prepare.sat!==sat.version||prepare.tiles!==tiles.version||X!==cx||Y!==cy||bits!==prevBits||rev!==revision||version!==last){
     prepare.store=tiles;prepare.sat=sat.version;prepare.tiles=tiles.version;cx=X;cy=Y;prevBits=bits;revision=rev;last=version;angle=null;
     const sample=tiles.sampler(pos,sn,cs);
     const blend=tiles===other?sat.sampler(pos,sn,cs):null;prepare.coarse=0;
     let hits=0;
     for(let y=0,i=0;y<N;y++)for(let x=0;x<N;x++,i++){
       const wx=X+(x-N/2)*step,wy=Y+(y-N/2)*step;
       const dry=sea.wet(wx,wy)===false;
       // Same blended, bilinear DEM as the rendered ground. Use the regional
       // mask outside the near grid and when a detail patch isn't ready.
       const z=!offset&&ground?ground(wx,wy):NaN;
       land[i]=Number.isFinite(z)?Number(z>.24):Number(dry);
       dist[i]=land[i]?0:5000;
       field[i*4]=sample&&!land[i]?sample(wx-flight.x,wy-flight.y):-1;
       if(field[i*4]>0)hits++;
       if(tile&&local){
         const dx=wx-flight.x,dy=wy-flight.y;
         const e=east+dx*sn-dy*cs,n=north+dx*cs+dy*sn;
         const u=Math.floor(256+(e*.99951-n*.0312)/6),v=Math.floor(256-(n*.99951+e*.0312)/6);
         if(u>=0&&u<512&&v>=0&&v<512&&tile[v*512+u]<0&&tile[v*512+u]>-32768&&!land[i]){
           field[4*i]=-tile[v*512+u]*.1;hits++;
         }
       }
     }
     // A small rock has little contiguous land around it. Use a gentler
     // estimated shelf at broad coasts only, preserving measured depths.
     const stride=N+1,r=Math.round(210/step);
     for(let y=0;y<N;y++){
       let row=0;
       for(let x=0;x<N;x++){
         row+=land[y*N+x];
         sums[(y+1)*stride+x+1]=row+sums[y*stride+x+1];
       }
     }
     for(const s of [1,-1])for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++){
       const i=s===1?y*N+x:L-1-y*N-x;
       dist[i]=Math.min(dist[i],step+Math.min(dist[i-s],dist[i-s*N]),step*1.4142+Math.min(dist[i-s*N-1],dist[i-s*N+1]));
     }
     if(!offset){
       // Signed distance inland for the short run-up on low beaches.
       for(let i=0;i<L;i++)work[i]=land[i]?50:0;
       for(const dir of [1,-1])for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++){
         const i=dir===1?y*N+x:L-1-y*N-x;
         if(land[i])work[i]=Math.min(work[i],step+Math.min(work[i-dir],work[i-dir*N]),step*1.4142+Math.min(work[i-dir*N-1],work[i-dir*N+1]));
       }
     }
     for(let i=0;i<L;i++)dist[i]=land[i]?(offset?-step*.5:-work[i]):dist[i];
     soften(dist);
     for(let i=0;i<L;i++){
       const j=i*4,d=Math.max(0,dist[i]-.5*step);
       // Smooth the shore normal over 80 m to avoid DEM stairsteps.
       const gx=dist[i+4]-dist[i-4],gy=dist[i+4*N]-dist[i-4*N],g=Math.max(25,Math.sqrt(gx*gx+gy*gy))||1;
       field[j+1]=dist[i]-.5*step;
       field[j+2]=(gx/g)||0;field[j+3]=(gy/g)||0;
       if(field[j]<0){
         let slope=.024;
         if(d<240){
           const x=i%N,y=(i/N)|0;
           const a=Math.max(0,x-r),b=Math.min(N,x+r+1),c=Math.max(0,y-r)*stride,e=Math.min(N,y+r+1)*stride;
           const area=(sums[e+b]+sums[c+a]-sums[e+a]-sums[c+b])/((b-a)*(e-c)/stride);
           slope-=.008*Math.min(1,Math.max(0,(area-.09)/.17));
         }
         const estimated=d*slope;
         field[j]=estimated;
         if(blend&&!land[i]){
           const x=X+(i%N-N/2)*step-flight.x,y=Y+(Math.floor(i/N)-N/2)*step-flight.y;
           field[j]=blend(x,y,d,estimated);
           if(Math.abs(field[j]-estimated)>.001)prepare.coarse++;
         }
       }
     }
     {
       for(let i=0;i<L;i++)slow[i]=field[i*4];
       soften(slow);
       for(let i=0;i<L;i++){
         const j=4*i, r=Math.max(0,field[j+1]);
         const blend=.7*Math.max(0,1-r/350);
         field[j]+=blend*(slow[i]-field[j]);
       }
     }
     dev.queue.writeBuffer(buffer,offset,field);
     prepare.hits=hits;kind=hits?'LINZ + estimated':local&&!tile&&tile!==null?'Loading depths…':'Estimated depths';
   }
   if(angle===null||Math.abs(from-angle)>2||Math.abs(period-cachedPeriod)>.25){
     angle=from;open=0;cachedPeriod=period;traceWave((from-home)*rad,period);
     if(offset)return;
     // Start in nearby water. Never count a second coast beyond a land barrier.
     let sx=X,sy=Y,waterFound=sea.wet(X,Y)===true;
     if(!waterFound){
       outer:for(let radius=60;radius<=4500;radius+=60)for(let n=0;n<32;n++){
         const a=n*Math.PI/16,x=X+radius*Math.cos(a),y=Y+radius*Math.sin(a);
         if(sea.wet(x,y)&&sea.wet(x+40,y)&&sea.wet(x-40,y)&&sea.wet(x,y+40)&&sea.wet(x,y-40)){
           sx=x;sy=y;waterFound=true;break outer;
         }
       }
     }
     // Offshore exposure, with the marine cell screened by upwind land.
     for(let a=-4;waterFound&&a<=4;a++){
       const th=(from-home+a*5)*rad;
       let free=0;
       for(let m=100;m<17000;m+=m<2000?60:170){
         const wet=sea.wet(sx+m*Math.cos(th),sy-m*Math.sin(th));
         if(wet!==true)break;
         if(wet)free+=m<2000?60:170;
       }
       open+=Math.min(1,Math.max(0,(free-2500)/9500))/9;
     }
   }
   return [X,Y,open,kind];
 }
 return prepare;
 }
}
