import {field} from "./fields.js?v=5e04abed2851";
import {destination} from "./terrain.js?v=5e04abed2851";
export async function surface(p,manifest){
 const response=await field(manifest.base+"ground.bin",true,{signal:AbortSignal.timeout(18000)});
 if(!response.ok) throw Error("Ross Island surface unavailable");
 const raw=new Uint8Array(await response.arrayBuffer());
 if(raw.length!==601*601*2)throw Error("Incomplete Ross Island surface");
 const angle=p.bearing*Math.PI/180,a=Math.sin(angle),b=Math.cos(angle);
 const n=129*129,out=new Float32Array(7*n);
 for(let i=0;i<n;i++){
  const u=(i%129-64)*3,v=(Math.floor(i/129)-64)*3;
  const [lat,lon]=destination(p.lat,p.lon,u*a-v*b,u*b+v*a);
  const x=Math.round((lon-155)*25),y=Math.round((lat+80.5)*100);
  if(x<0||x>600||y<0||y>600)continue;
  const j=2*(y*601+x);
  out[i]=raw[j]/255;
  out[i+6*n]=raw[j+1]/255;
 }
 return out;
}

export const viewpoints=[
["Scott Base","From Pram Point towards the Hillary Field Centre",-77.85065,166.764,22,56,-12],
["McMurdo Station","Over the Crary Lab towards Building 155",-77.8505,166.669,355,116,-15],
["Mount Erebus","Above the summit, looking south",-77.53,167.16,181,430,-9],
["Cape Royds","East towards Mount Erebus",-77.55,166.16,87,80,6],
["Cape Crozier","Across the Ross Ice Shelf",-77.46,169.22,163,250,-4],
["Erebus from the north","South across the northern slopes",-77.318,167.53,193,3200,-2],
["Ross Ice Shelf","Looking north to Ross Island",-78.18,167.2,357,650,0]];
