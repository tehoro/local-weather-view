import {windSea,vectors} from '../web/wind-water.mjs';
import assert from 'node:assert/strict';
const cells=[];
for(let y=-12;y<=12;y++)for(let x=-12;x<=12;x++)cells.push({x,y});
const wind=(u,v)=>Array.from({length:5},()=>[15,u,v]);
const land=wind(0,0),bits=new Uint16Array(2048**2).fill(15000);
let calls=0;
const scene={locations:cells,km:1,seaRows:async c=>{
 calls++;return c.x<1?land:wind(0,8+c.x*.5)
}};
const sea=windSea(scene,()=>{});
const frame=(x,revision,clock)=>sea.frame(land,3.5,60,0,{x,y:0},{x:0,y:0},bits,revision,clock);
let a=frame(0,1,0);
assert.equal(calls,0);assert(!sea.visible({x:0,y:0},0,82));
for(let y=0;y<2048;y++)bits.fill(0,y*2048+1080,(y+1)*2048);
frame(0,2,0);await sea.wait();
a=frame(0,2,1);
assert.equal(a.length,vectors*4);
assert.equal(sea.loaded(),81);
assert(a[1]>10);
assert(a[1156+43*4]>a[1156+41*4]);
const reach=i=>a[128+16*32+i];
assert(reach(28)>reach(22)&&reach(22)>reach(18));
const first=calls;
for(let i=0;i<60;i++)frame(300,2,1+i/60);
assert.equal(calls,first);
frame(2050,2,3);await sea.wait();frame(2050,2,4);
assert(calls-first<=9);
