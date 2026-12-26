import {windSea} from '../web/wind-water.mjs';
import assert from 'node:assert/strict';
const rows=[[10,7,19],[10,14,14],[10,-10,15]];
const bits=new Uint16Array(2048*2048).fill(15000);
function trial(axis,x,y){
 const sea=windSea(),a=axis*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
 const en=(u,v)=>[s*u-c*v,c*u+s*v];
 const result=[];
 for(let k=0;k<=300;k++){
  const t=k/30;
  const w=sea.frame(rows,k/150,60,axis,{x:x+t*s*40,y:y-t*c*40},{x:0,y:0},bits,1,t);
  const [e,n]=en(...w.slice(1152,1154));
  const [ue,un]=en(...w.slice(1156,1158));
  const phase=[];
  for(let i=8;i<128;i+=4)phase.push(...en(w[i],w[i+1]),w[i+2],w[i+3]);
  for(const az of [0,130,270,k]){
    const r=az*Math.PI/180;
    result.push(e*Math.cos(r)-n*Math.sin(r),e*Math.sin(r)+n*Math.cos(r),ue,un,...phase);
  }
 }
 return result;
}
const ref=trial(0,0,0);
for(const pose of [[114,5735,-1340],[270,-6000,8000],[37,500,-100]]){
 const test=trial(...pose);
 const err=test.reduce((max,v,i)=>Math.max(max,Math.abs(ref[i]-v)),0);
 console.log(pose,err);assert(err<.00005)
}
