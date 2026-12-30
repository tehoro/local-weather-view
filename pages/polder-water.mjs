import {VectorTile} from '@mapbox/vector-tile'
import PbfReader from 'pbf'
// Project vector water into a launch-centred east / north texture, independent of camera orientation.
export async function surface(device,texture,scene,size){
 const source=await fetch('https://tiles.openfreemap.org/planet',{signal:AbortSignal.timeout(10000)}).then(r=>r.json());
 const pattern=source.tiles[0];
 if(!pattern.startsWith('https://tiles.openfreemap.org/planet/'))return;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
 const c=canvas.getContext('2d'),n=4096,lat=scene.lat*Math.PI/180;
 const cx=(scene.lon/360+.5)*n,cy=(.5-Math.asinh(Math.tan(lat))/(2*Math.PI))*n;
 const s=40075016.686/n*Math.cos(lat)/16000*size;
 const jobs=[];
 for(let i=Math.floor(cx-size/2/s);i<=Math.floor(cx+size/2/s);i++)
 for(let j=Math.floor(cy-size/2/s);j<=Math.floor(cy+size/2/s);j++)jobs.push([i,j]);
 await Promise.all(Array.from({length:3},async()=>{
  while(jobs.length){
   const [i,j]=jobs.shift();
   try{
    const r=await fetch(pattern.replace('{x}',i).replace('{y}',j).replace('{z}',12),{signal:AbortSignal.timeout(12000)});
    if(!r.ok)continue;
    const layer=new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer()))).layers.water;
    if(!layer)continue;
    c.save();c.translate(size/2+(i-cx)*s,size/2+(j-cy)*s);c.beginPath();c.rect(0,0,s+.2,s+.2);c.clip();c.fillStyle='white';
    for(let k=0;k<layer.length;k++){
     const f=layer.feature(k);
     if(f.type!==3)continue;
     c.beginPath();
     for(const ring of f.loadGeometry()){
      for(let t=0;t<ring.length;t++){const p=ring[t];c[t?'lineTo':'moveTo'](p.x*s/f.extent,p.y*s/f.extent)}
      c.closePath()
     }
     c.fill('evenodd')
    }
    c.restore()
   }catch{}
  }
 }));
 device.queue.copyExternalImageToTexture({source:canvas},{texture,origin:[0,0,3]},[size,size])
}
