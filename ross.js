import {field} from "./fields.js?v=90ceff3d4fbe";
import {destination} from "./terrain.js?v=90ceff3d4fbe";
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
["Erebus crater","Across the active crater from the south",-77.545,167.16,0,880,0],
["Mount Erebus","Above the summit, looking south",-77.53,167.16,181,430,-9],
["Cape Royds","East towards Mount Erebus",-77.55,166.16,87,80,6],
["Cape Crozier","Across the Ross Ice Shelf",-77.46,169.22,163,250,-4],
["Erebus from the north","South across the northern slopes",-77.318,167.53,193,3200,-2],
["Ross Ice Shelf","Looking north to Ross Island",-78.18,167.2,357,650,0]];

// Map the inner crater to the same great-circle projection as the terrain.
// The 600 hPa column is sampled once at the vent, never at the drone.
export function erebus(p, manifest) {
  const rows = manifest.erebus600;
  if (!Array.isArray(rows) || rows.length !== manifest.steps.length ||
      !rows.every(row=>Array.isArray(row) && row.length===5 && row.every(Number.isFinite))) return null;
  const rad=Math.PI/180, a=p.lat*rad, b=-77.527*rad, dl=(167.16-p.lon)*rad;
  const e=Math.cos(b)*Math.sin(dl);
  const n=Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(dl);
  const r=Math.hypot(e,n);
  const scale=r ? 6371*Math.asin(r)/r : 6371;
  const angle=p.bearing*rad;
  const x=scale*(e*Math.sin(angle)+n*Math.cos(angle));
  const y=scale*(n*Math.sin(angle)-e*Math.cos(angle));
  // Rotate true wind at the summit into the launch frame, including meridian convergence.
  const heading=angle+Math.atan2(Math.sin(dl)*Math.sin(a),Math.cos(dl));
  const sn=Math.sin(heading),cs=Math.cos(heading);
  return {x,y, at(step,f,seconds) {
    const i=manifest.steps.indexOf(step);
    if(i<0) return [0,0,0,0,0,0,0,0];
    const next=rows[i+1]??rows[i];
    const [u,v,t,rh]=rows[i].map((a,k)=>a+(next[k]-a)*f);
    // Approximate saturation deficit (hPa) controls dilution of a steady
    // vapour source. Optical depth and lifetime are illustrative, not fluxes.
    const deficit=6.112*Math.exp(17.67*t/(243.5+t))*Math.max(0,1-rh/100);
    const persistence=Math.exp(-1.65*deficit);
    const speed=Math.hypot(u,v);
    const opacity=(.35+1.15*persistence)/(1+.035*speed);
    return [x,y,3.68,-opacity,u*sn+v*cs,v*sn-u*cs,seconds,150+290*persistence];
  }};
}
