import {MeshoptDecoder as decoder} from 'meshoptimizer/decoder';
import earcut from 'earcut';
import proj4 from 'proj4';
import {unzipSync,gunzipSync,strFromU8} from 'fflate';
const root='https://3dbag.fsn1.your-objectstorage.com/v20250903/cesium3dtiles/lod22/';
const indexes=new Map(),resident=new Map(),retry=new Map();
const DEG=Math.PI/180,cos=Math.cos,sin=Math.sin;
let lat,lon,kind,origin,xx,yy,position,busy=false,version=0;
const bytes=async url=>{
 const cache=await self.caches?.open('streets-v2').catch(()=>null);
 const old=await cache?.match(url);
 if(old&&Date.now()-Number(old.headers.get('saved'))<604800000)return old.arrayBuffer();
 let res;
 for(let i=0;i<2;i++){
  try{res=await fetch(url,{signal:AbortSignal.timeout(148000)});if(res.ok||res.status===404)break}catch(e){if(i)throw e}
 }
 if(!res?.ok)throw Error('Unavailable '+url);
 const buf=await res.arrayBuffer();if(buf.byteLength<32)throw Error('Empty');
 if(buf.byteLength<16000000&&cache)try{
   const keys=await cache.keys();
   for(let i=0;i<=keys.length-12;i++)await cache.delete(keys[i]);
   await cache.put(url,new Response(buf,{headers:{saved:String(Date.now())}}))
 }catch{}
 return buf;
};
async function index(name){
 if(!indexes.has(name)){
  const t=JSON.parse(strFromU8(new Uint8Array(await bytes(root+name))));
  if(indexes.size>12)indexes.clear();indexes.set(name,t.root)
 }
 return indexes.get(name)
}
function ecef(a,b){
 const s=sin(a),r=6378137/Math.sqrt(1-.00669437999014*s*s);
 return [r*cos(a)*cos(b),r*cos(a)*sin(b),r*.99330562000986*s]
}
async function list(e,n){
 const a=lat+n/111160,b=lon+e/xx, jobs=[];
 if(kind==='osm')return osmTiles(a,b);
 if(kind==='nl'){
  const p=ecef(a*DEG,b*DEG);
  async function search(t){
   const v=t.boundingVolume.box,d=p.map((s,i)=>s-v[i]);let dist=0;
   for(let j of [3,6]){
    const m=Math.hypot(v[j],v[j+1],v[j+2]);
    const h=Math.abs(d[0]*v[j]+d[1]*v[j+1]+d[2]*v[j+2])/m;
    dist+=Math.max(0,h-m)**2
   }
   if(dist>430**2)return;
   if(t.children?.length){for(const k of t.children)await search(k);return}
   const f=t.content?.uri;
   if(!f||!/^[a-z0-9_./-]+$/.test(f)||f.includes('..'))return;
   if(f.endsWith('.json'))await search(await index(f));
   else jobs.push({id:root+f,dist})
  }
  await search(await index('tileset.json'))
 }else{
  const [u,v]=projection.forward([b,a]),[sx,sy,step]=kind==='wi'? [50000,300000,500]:kind==='by'?[0,0,2000]:[-67000,-342000,1000];
  const x=(u+sx)/step,y=(v-(kind==='wi'?sy:-sy))/step;
  for(let i=Math.floor(x)-1;i<=Math.floor(x)+1;i++)for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++){
   const dist=Math.hypot(Math.max(0,Math.abs(x-i-.5)-.5),Math.max(0,Math.abs(y-j-.5)-.5))*step;
   if(dist>360)continue;
   for(let k of kind==='li'?['lx','li']:[kind])jobs.push({id:'https://lwv-euro-roofs.neilgordon.workers.dev/survey/'+k+'/'+(kind==='by'?i*2:i)+'_'+(kind==='by'?j*2:j),dist})
  }
 }
 return jobs.sort((a,b)=>a.dist-b.dist).slice(0,kind==='nl'?6:kind==='by'?2:6)
}
function add(out,vs){
 let x=Infinity,y=x,z=x,X=-x,Y=X,Z=X;
 for(let i=0;i<vs.length;i+=3){
  x=Math.min(vs[i],x);X=Math.max(vs[i],X);y=Math.min(vs[i+1],y);Y=Math.max(vs[i+1],Y);z=Math.min(vs[i+2],z);Z=Math.max(vs[i+2],Z)
 }
 if(!(Z-z>.45&&Z-z<600&&X-x<900&&Y-y<900))return;
 const data=new Float32Array(vs.length/3*4);let m=0;
 for(let j=0;j<vs.length;j+=9){
  const A=vs[j+3]-vs[j],B=vs[j+4]-vs[j+1],C=vs[j+6]-vs[j],D=vs[j+7]-vs[j+1];
  const nz=A*D-B*C;
  const u=vs[j+5]-vs[j+2],v=vs[j+8]-vs[j+2];
  const wall=Math.abs(nz)<.12*Math.hypot(B*v-u*D,u*C-A*v);
  if(!wall&&nz<0)continue;
  const roof=!wall&&nz>.001?1:0;
  for(let k=j;k<j+9;k+=3){data[m++]=vs[k];data[m++]=vs[k+1];data[m++]=vs[k+2]-z;data[m++]=roof}
 }
 if(m)out.push({x:(x+X)/2,y:(y+Y)/2,data:data.subarray(0,m)})
}
async function glb(buf){
 await decoder.ready;
 const l=new DataView(buf).getUint32(12,true),g=JSON.parse(strFromU8(new Uint8Array(buf,20,l))),bin=28+l;
 const out=[],views=new Map();
 function read(id){
  const a=g.accessors[id],v=g.bufferViews[a.bufferView],c=v.extensions?.EXT_meshopt_compression;
  if(!views.has(v)){
   const b=new Uint8Array(v.byteLength);
   if(c)decoder.decodeGltfBuffer(b,c.count,c.byteStride,new Uint8Array(buf,bin+(c.byteOffset||0),c.byteLength),c.mode,c.filter);
   else b.set(new Uint8Array(buf,bin+(v.byteOffset||0),v.byteLength));
   views.set(v,new DataView(b.buffer))
  }
  const dv=views.get(v),[method,size]=({5126:['getFloat32',4],5125:['getUint32',4],5123:['getUint16',2],5122:['getInt16',2],5121:['getUint8',1]})[a.componentType];
  return (i,k=0)=>dv[method]((a.byteOffset||0)+i*(v.byteStride||size*(a.type==='VEC3'?3:1))+k*size,true)/(a.normalized?32767:1)
 }
 const A=lat*DEG,B=lon*DEG;
 for(const node of g.nodes)if(node.mesh!=null)for(const p of g.meshes[node.mesh].primitives){
  const m=node.matrix,f=read(p.attributes._FEATURE_ID_0),pt=read(p.attributes.POSITION),idx=read(p.indices),buckets=new Map();
  for(let j=0;j<g.accessors[p.indices].count;j++){
   const i=idx(j),key=f(i);if(!buckets.has(key))buckets.set(key,[]);
   const x=m[0]*pt(i)+m[12]-origin[0],y=-m[6]*pt(i,1)-m[14]-origin[1],z=m[9]*pt(i,2)+m[13]-origin[2];
   const h=x*cos(B)+y*sin(B);
   buckets.get(key).push(-sin(B)*x+cos(B)*y,-sin(A)*h+cos(A)*z,cos(A)*h+sin(A)*z)
  }
  for(const v of buckets.values())add(out,v)
 }
 return out
}
let projection;
function projectAt(base){
 const [a,b]=projection.inverse(base),[c,d]=projection.inverse([base[0]+100,base[1]]),[f,g]=projection.inverse([base[0],base[1]+100]);
 return (x,y,z)=>[(a-lon+(c-a)*(x-base[0])*.01+(f-a)*(y-base[1])*.01)*xx,(b-lat+(d-b)*(x-base[0])*.01+(g-b)*(y-base[1])*.01)*111160,z]
}
function gml(buf){
 const out=[];let text;
 if(kind==='wi'){
  const files=unzipSync(new Uint8Array(buf),{filter:v=>v.name.endsWith('.gml')&&v.originalSize<120e6});
  text=strFromU8(Object.values(files)[0]);
 }else text=strFromU8(gunzipSync(new Uint8Array(buf)));
 let project;
 function process(parts){
  const vertices=[];
  for(const part of parts){
   if(!part)continue;
   const points=[],holes=[];
   let dim,largest=0;
   for(const ring of part.split('|')){
    const nums=ring.trim().split(/\s+/).map(Number);
    if(nums.length<12||nums.length%3)continue;
    if(!project)project=projectAt(nums.slice(0,2));
    if(points.length)holes.push(points.length);
    for(let j=0;j<nums.length-3;j+=3)points.push(project(nums[j],nums[j+1],nums[j+2]))
   }
   if(points.length<3)continue;
   const n=[0,0,0];
   for(let j=0;j<points.length;j++){
    const a=points[j],b=points[(j+1)%points.length];
    for(let k=0;k<3;k++)n[k]+=(a[(k+1)%3]-b[(k+1)%3])*(a[(k+2)%3]+b[(k+2)%3]);
   }
   for(let k=0;k<3;k++)if(Math.abs(n[k])>largest){dim=k;largest=Math.abs(n[k])}
   if(!largest)continue;
   const flat=[];for(const p of points)flat.push(p[(dim+1)%3],p[(dim+2)%3]);
   const idx=earcut(flat,holes);if(n[dim]<0)idx.reverse();
   for(const i of idx)vertices.push(...points[i])
  }
  add(out,vertices)
 }
 if(kind==='wi'){
  for(const solid of text.matchAll(/<bldg:lod2Solid>([\s\S]*?)<\/bldg:lod2Solid>/g)){
   process(Array.from(solid[1].matchAll(/<gml:Polygon\b[^>]*>([\s\S]*?)<\/gml:Polygon>/g),p=>Array.from(p[1].matchAll(/<gml:posList[^>]*>([^<]+)</g),r=>r[1]).join('|')))
  }
 }else for(const line of text.split('\n'))if(line)process(line.split(';'));
 return out
}
function render(jobs,done){
 const [x,y]=position,near=[];
 for(const {id} of jobs)for(const p of resident.get(id)||[]){
  p.dist=Math.hypot(p.x-x,p.y-y);if(p.dist<(kind==='osm'?1550:580))near.push(p)
 }
 near.sort((a,b)=>a.dist-b.dist);
 let words=0,count=0;
 for(const b of near){if(words+b.data.length+3>2800000)break;words+=b.data.length+3;count++}
 const data=new Float32Array(words);let k=0;
 for(let i=0;i<count;i++){
  const b=near[i];data[k++]=b.x;data[k++]=b.y;data[k++]=b.data.length;data.set(b.data,k);k+=b.data.length
 }
 const mask=new Uint8Array(1280*1280),left=Math.round(x)-640,bottom=Math.round(y)-640;
 for(let i=0;i<count;i++){
  const a=near[i].data;
  for(let j=0;j<a.length;j+=12){
   if(!a[j+3])continue;
   const ax=a[j]-left,ay=a[j+1]-bottom,bx=a[j+4]-left,by=a[j+5]-bottom,cx=a[j+8]-left,cy=a[j+9]-bottom;
   const L=Math.max(0,Math.floor(Math.min(ax,bx,cx))),R=Math.min(1279,Math.max(ax,bx,cx)),T=Math.min(1279,Math.max(ay,by,cy));
   for(let v=Math.max(0,Math.floor(Math.min(ay,by,cy)));v<=T;v++)for(let u=L;u<=R;u++){
    if((bx-ax)*(v+.5-ay)>=(by-ay)*(u+.5-ax)&&(cx-bx)*(v+.5-by)>=(cy-by)*(u+.5-bx)&&(ax-cx)*(v+.5-cy)>=(ay-cy)*(u+.5-cx))mask[v*1280+u]=1
   }
  }
 }
 postMessage({data,mask,x:left,y:bottom,count,done,version,tiles:jobs.filter(j=>resident.has(j.id)).length,total:jobs.length},[data.buffer,mask.buffer])
}
async function run(){
 busy=true;
 while(true){
  const v=version;
  try{
   const jobs=await list(...position);if(v!==version)continue;
   let first=true;
   const todo=jobs.filter(({id})=>!resident.has(id)&&!(retry.get(id)>Date.now()));
   if(todo.length&&todo.length<jobs.length&&v===version){render(jobs,false);first=false}
   async function batch(){
   for(let task;task=todo.shift();){
    const {id}=task;
    if(v!==version)break;
    if(resident.has(id)||retry.get(id)>Date.now())continue;
    try{
     const buf=await bytes(id);
     const parts=kind==='osm'?extrude(buf,id):kind==='nl'?await glb(buf):gml(buf);
     resident.set(id,parts);
     if(first&&parts.length&&v===version){render(jobs,false);first=false}
    }catch(e){console.warn('Roof tile',id,e.message);retry.set(id,Date.now()+90000);await self.caches?.open('streets-v2').then(c=>c.delete(id)).catch(()=>{})}
   }
   }
   await Promise.all(Array.from({length:kind==='by'?1:2},batch));
   for(const key of resident.keys())if(!jobs.some(j=>j.id===key))resident.delete(key);
   if(v===version)render(jobs,true)
  }catch(e){postMessage({error:String(e),version:v})}
  if(v===version)break
 }
 busy=false
}
self.onmessage=({data:d})=>{
 if(!kind){
  ({lat,lon,kind}=d);xx=111320*cos(lat*DEG);origin=ecef(lat*DEG,lon*DEG);
  if(kind!=='nl')projection=proj4('EPSG:4326',kind==='by'?'+proj=utm +zone=32 +ellps=GRS80 +units=m':'+proj=tmerc +lat_0=0 +lon_0='+(kind==='wi'?16.3333333333333:13.3333333333333)+' +k=1 +x_0=0 +y_0=-5000000 +ellps=bessel +towgs84=577.326,90.129,463.919,5.137,1.474,5.297,2.4232 +units=m')
 }
 position=d.position;version=d.version;if(!busy)run()
}
import {VectorTile,classifyRings} from '@mapbox/vector-tile';
import PbfReader from 'pbf';
let pattern;
async function osmTiles(a,b){
 if(!pattern){
  const doc=await fetch('https://tiles.openfreemap.org/planet',{signal:AbortSignal.timeout(12000)}).then(r=>r.json());
  const url=doc.tiles[0];if(!url.startsWith('https://tiles.openfreemap.org/planet/'))throw Error('Unexpected tiles');
  pattern=url
 }
 const n=16384,x=(b/360+.5)*n,y=(.5-Math.asinh(Math.tan(a*DEG))/(2*Math.PI))*n,jobs=[];
 for(let i=Math.floor(x)-1;i<=Math.floor(x)+1;i++)for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++){
  const dist=Math.hypot(Math.max(0,Math.abs(x-i-.5)-.5),Math.max(0,Math.abs(y-j-.5)-.5))*40075016/n*cos(a*DEG);
  if(dist<1590)jobs.push({id:pattern.replace('{z}',14).replace('{x}',i).replace('{y}',j),dist})
 }
 return jobs.sort((a,b)=>a.dist-b.dist)
}
function cut(ring,k,value,dir){
 let last=ring.at(-1),out=[];
 for(const next of ring){
  const a=dir*(last[k]-value),b=dir*(next[k]-value);
  if((a>=0)!==(b>=0))out.push([0,1].map(i=>last[i]+(next[i]-last[i])*a/(a-b)));
  if(b>=0)out.push(next);last=next
 }
 return out
}
function extrude(buf,id){
 const layer=new VectorTile(new PbfReader(new Uint8Array(buf))).layers.building,parts=[];
 if(!layer)return parts;
 const [i,j]=id.split('/').slice(-2).map(parseFloat),extent=layer.extent,n=16384;
 const X=(i/n*360-180-lon)*xx,Y=(Math.atan(Math.sinh(Math.PI*(1-2*j/n)))/DEG-lat)*111160,scale=360/(n*extent)*xx;
 for(let k=0;k<layer.length;k++){
  const f=layer.feature(k),pr=f.properties;
  if(pr.hide_3d)continue;
  const z=Math.min(550,Number(pr.render_height)||6),base=Math.max(0,Number(pr.render_min_height)||0);
  if(z<=base)continue;
  for(const poly of classifyRings(f.loadGeometry())){
   const flat=[],holes=[],v=[];
   for(const r of poly){
    let ring=r.slice(0,-1).map(p=>[p.x,p.y]);
    for(let h of [0,1])ring=cut(cut(ring,h,0,1),h,extent,-1);
    if(ring.length<3){if(r===poly[0])break;continue}
    if(flat.length)holes.push(flat.length/2);
    let last=ring.at(-1);
    for(const p of ring){
     const x=X+scale*p[0],y=Y-scale*p[1],u=X+scale*last[0],w=Y-scale*last[1];
     flat.push(x,y);
     if(![0,1].some(h=>p[h]===last[h]&&(p[h]===0||p[h]===extent)))v.push(u,w,base,x,y,z,x,y,base,u,w,base,u,w,z,x,y,z);
     last=p
    }
   }
   if(flat.length<6)continue;
   for(const a of earcut(flat,holes))v.push(flat[2*a],flat[2*a+1],z);
   const old=parts.length;add(parts,v);
   if(base&&parts.length>old){const data=parts.at(-1).data;for(let t=2;t<data.length;t+=4)data[t]+=base}
  }
 }
 return parts
}
