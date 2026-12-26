// Raw ERA5 nodes are north to south and west to east. Keep aerosol fields
// from the original records as the saved examples use a separate source.
export function localSurface(data){
 const grids=[],fields=[0,1,2,3,4,5,8,9];
 let point;
 function sample(i){
   const {x,y,w,h,values}=grids[i];
   const u=Math.max(0,Math.min(w-1,((4*point.lon-x+2160)%1440)-720));
   const v=Math.max(0,Math.min(h-1,y-4*point.lat));
   const a=Math.min(w-2,Math.floor(u)),b=Math.min(h-2,Math.floor(v));
   const fx=u-a,fy=v-b,j=(a+w*b)*8,k=j+w*8;
   const row=data.records[i];
   for(let n=0;n<8;n++){
     const north=values[j+n]*(1-fx)+values[j+n+8]*fx;
     const south=values[k+n]*(1-fx)+values[k+n+8]*fx;
     row[fields[n]]=north*(1-fy)+south*fy;
   }
 }
 data.addSurface=(i,{x,y,w,h,data:encoded})=>{
   if(![x,y,w,h].every(Number.isInteger)||w<2||w>51||h!==7||encoded.length>16000)throw Error('Invalid ERA5 surface grid');
   const values=new Float32Array(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer);
   if(values.length!==w*h*8||!values.every(Number.isFinite))throw Error('Incomplete ERA5 surface grid');
   data.surfaceRevision=(data.surfaceRevision||0)+1;
   grids[i]={x,y,w,h,values};
   if(point)sample(i);
 };
 data.locate=p=>{
   if(point?.lat===p.lat&&point.lon===p.lon)return false;
   data.surfaceRevision=(data.surfaceRevision||0)+1;
   point={lat:p.lat,lon:p.lon};
   grids.forEach((_,i)=>sample(i));
   return true;
 };
 return data;
}
