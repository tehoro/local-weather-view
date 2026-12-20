// Ōtaki Children's Health Camp. Approximate plan adapted from LINZ Basemaps
// aerial imagery (CC BY 4.0). Roof details from otakirotunda.org.nz/about
// and Heritage NZ listing 4098. Heights and window spacing are illustrative.
// Return the same centre + centimetre mesh groups used by Ross Island.
export function camp(){
  const groups=[], angle=16.3*Math.PI/180, c=Math.cos(angle),s=Math.sin(angle);
  const wall=0xe5dfca, trim=0xf8f5ea, green=0x52756a, glass=0x354a51;
  const xy=(x,y)=>[Math.round(100*(x*c+y*s)),Math.round(100*(y*c-x*s))];
  let vertices;
  function start(x,y){
    vertices=[];
    groups.push([...xy(x,y),vertices]);
  }
  function quad(a,b,c,d,k){
    for(const [x,y,z] of [a,b,c,a,c,d]) vertices.push(...xy(x,y),Math.round(z*100),k);
  }
  function facade(a,b,lo,hi,k,bays=0){
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
    const p=(t,h,r=0)=>[a[0]+dx*t+dy*r/length,a[1]+dy*t-dx*r/length,h];
    quad(p(0,lo),p(1,lo),p(1,hi),p(0,hi),k);
    for(let i=0;i<bays;i++){
      const l=(i+.09)/bays,r=(i+.91)/bays;
      const sill=Math.max(.88,lo+.15);
      quad(p(l,sill,.04),p(r,sill,.04),p(r,hi-.24,.04),p(l,hi-.24,.04),glass);
      quad(p(l,hi-.63,.06),p(r,hi-.63,.06),p(r,hi-.56,.06),p(l,hi-.56,.06),trim);
    }
  }
  function ring(n,r,z,offset=0){
    return Array.from({length:n},(_,i)=>{
      const a=(i+offset)*2*Math.PI/n;
      return [r*Math.cos(a),r*Math.sin(a),z];
    });
  }
  function round(x,y,n,r,h,top,rise,k,bays=0,base=-2){
    const offset=n===8?.5:0;
    const at=(radius,z)=>ring(n,radius,z,offset).map(([u,v])=>[x+u,y+v,z]);
    const sides=at(r,h),eave=at(r+.28,h),cap=at(top,h+rise);
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      facade(sides[i],sides[j],base,h,wall,bays);
      quad(eave[i],eave[j],cap[j],cap[i],k);
      quad(sides[i],sides[j],eave[j],eave[i],trim);
      if(n===8){
        const rib=(p,q)=>p.map((v,t)=>t===2?v+.035:v+.037*(q[t]-v));
        quad(rib(eave[i],eave[j]),rib(cap[i],cap[j]),rib(cap[i],cap[(i+n-1)%n]),rib(eave[i],eave[(i+n-1)%n]),trim);
      }
    }
  }
  start(0,0);
  round(0,0,8,13.45,3.95,3.1,3.65,0x999c9f,6);
  round(0,0,8,3.1,8.9,0,1.25,0xe4dfd8,3,7.6);
  for(const x of [15.7,25]){
    start(x,-39);
    round(x,-39,24,x<20?4.65:3.7,3,0,.65,0xdedbd0);
  }
  // Long axis follows the east-west covered way. Rotate cross wings 90°.
  function wing(x,y,len,w,h=3.1,rise=1.3,k=green,cross=false,walk=false){
    start(x,y);
    const p=(u,v,z)=>cross?[x-v,y+u,z]:[x+u,y+v,z];
    const a=len/2,b=w/2;
    for(const sign of [-1,1]){
      const end=(v,z)=>p(sign*a,sign*v,z);
      if(!walk){
        facade(p(-sign*a,-sign*b,h),p(sign*a,-sign*b,h),-2,h,wall,Math.floor(len/2.35));
        facade(end(-b,h),end(b,h),-2,h,wall,Math.floor(w/2.5));
        if(rise)quad(end(-b,h),end(b,h),end(0,h+rise),end(0,h+rise),wall);
      }else{
        for(let i=-a;i<=a;i+=3)facade(p(i-.07,sign*b,0),p(i+.07,sign*b,0),-.7,h,trim);
      }
      const edge=(u,z)=>p(sign*u,-sign*(b+.22),z);
      quad(edge(-a-.22,h),edge(a+.22,h),p(sign*(a+.22),0,h+rise),p(-sign*(a+.22),0,h+rise),k);
      facade(edge(-a-.22,h),edge(a+.22,h),h-.18,h,trim);
    }
  }
  wing(-34.6,8.6,35,12,3.5,1.7,0xe8e5dc);
  wing(-7,-14,16,5,2.8,.45,0xb8aaa0);
  wing(5,19,8,5,2.8,.55);
  wing(18.6,-4,7,5,2.6,.55,0x656963);
  wing(41.6,13.3,27,11,3.5,1.45);
  wing(66.1,12.7,17,13,3.3,1);
  for(const x of [57.8,71])wing(x,30,15.5,8.4,3,1.1,green,true);
  for(const x of [56.6,69.6])wing(x,-3.1,15.5,8.4,3,1.1,green,true);
  for(const y of [5.8,19.2])wing(84.6,y,15,8,3,1.1);
  wing(31.9,-14.8,27,14,4,2,0x46665e,true);
  wing(45.1,-24.4,14,10,3.5,1.5);
  wing(53.8,-55.1,14,7,2.7,.8,0x626765,true);
  wing(20.4,51.5,6,3,2.3,.4,0xeeeeea);
  for(const [x,y,len,cross] of [[-9,13,17,false],[13,14,31,false],[32,2,7,true],[56,13,17,true],[76,13,17,true],[66,20.5,20,false],[66,5,20,false]]){
    wing(x,y,len,2,2.65,.09,trim,cross,true);
  }
  return groups;
}
