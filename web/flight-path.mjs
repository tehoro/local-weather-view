// Camera coordinates use the viewer's local axes and metres above the launch ground.
const rad = Math.PI / 180;
const clamp = (x,l,h) => Math.min(h,Math.max(l,x));
const delta = (a,b) => ((b-a)%360+540)%360-180;
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
export const heading = (from,to,home) => home-Math.atan2(to.y-from.y,to.x-from.x)/rad;

// Invert the perspective used in ray.wgsl, including the horizontal FOV on portrait screens.
export function groundPick(camera, home, u, v, terrain) {
  const scale=2*Math.tan(camera.fov*rad/2);
  const a=(home-camera.az)*rad, p=camera.pitch*rad;
  const forward=Math.cos(p)+v*scale*Math.sin(p);
  const dx=forward*Math.cos(a)+u*scale*Math.sin(a);
  const dy=forward*Math.sin(a)-u*scale*Math.cos(a);
  const dz=Math.sin(p)-v*scale*Math.cos(p);
  function at(t){
    const x=camera.x+t*dx, y=camera.y+t*dy;
    return {x,y,z:terrain(x,y)};
  }
  let lo=0;
  for(let hi=1;hi<=6000;hi+=Math.min(6,1+hi*.003)){
    const point=at(hi);
    if(point.z>=camera.z+hi*dz){
      for(let i=0;i<12;i++){
        const m=(lo+hi)/2;
        if(at(m).z>=camera.z+m*dz)hi=m;else lo=m;
      }
      return at(hi);
    }
    lo=hi;
  }
  return null;
}
export function project(camera,home,target){
  const a=(home-camera.az)*rad,p=camera.pitch*rad;
  const x=target.x-camera.x,y=target.y-camera.y,z=target.z-camera.z;
  const f=x*Math.cos(a)+y*Math.sin(a);
  const depth=f*Math.cos(p)+z*Math.sin(p);
  if(depth<=0)return null;
  const size=2*depth*Math.tan(camera.fov*rad/2);
  return [(x*Math.sin(a)-y*Math.cos(a))/size,(f*Math.sin(p)-z*Math.cos(p))/size];
}
export function orbit(start,point,home,radius,sweep){
  const angle=Math.atan2(start.y-point.y,start.x-point.x);
  return t=>{
    const a=angle-t*sweep*rad;
    return {x:point.x+radius*Math.cos(a),y:point.y+radius*Math.sin(a),z:start.z,
      az:heading(start,point,home)+sweep*t,pitch:Math.atan2(point.z-start.z,radius)/rad,fov:start.fov};
  };
}
// Monotone cubic segments avoid overshooting a waypoint's altitude or framing.
// Time each leg by both translation and camera rotation, including pans in place.
export function spline(views){
  const points=views.map(v=>({...v}));
  const marks=[0], fields=['x','y','z','az','pitch','fov'];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    b.az=a.az+delta(a.az,b.az);
    marks.push(marks[i-1]+Math.max(20,Math.hypot(distance(a,b),b.z-a.z,2*(b.az-a.az),2*(b.pitch-a.pitch),2*(b.fov-a.fov))));
  }
  const slope=(k,i)=>(points[i+1][k]-points[i][k])/(marks[i+1]-marks[i]);
  function tangent(k,i){
    if(!i)return slope(k,0);
    if(i===points.length-1)return slope(k,i-1);
    const a=slope(k,i-1),b=slope(k,i);
    return a*b>0?2*a*b/(a+b):0;
  }
  return t=>{
    const d=t*marks.at(-1);
    let i=0;
    while(i<points.length-2 && d>marks[i+1])i++;
    const length=marks[i+1]-marks[i], u=(d-marks[i])/length, v=1-u;
    const out={};
    for(const k of fields)out[k]=points[i][k]*v*v*(1+2*u)+points[i+1][k]*u*u*(1+2*v)
      +length*u*v*(v*tangent(k,i)-u*tangent(k,i+1));
    return out;
  };
}
export function makeFlight(plan,home,terrain,allowed){
  const circle=plan.mode==='orbit', {point,start,radius,arc,sign,views}=plan;
  if(circle && !point || !circle && views.length<2)return null;
  const path=circle?orbit(start,point,home,radius,arc*sign):spline(views);
  let length=0, prev=path(0),lift=0;
  const route=[prev];
  for(let i=1;i<=128;i++){
    const q=path(i/128);
    length+=distance(prev,q);
    route.push(q);
    prev=q;
  }
  // Preflight once. Raise the whole orbit or route if needed, avoiding bumps over terrain.
  const n=Math.min(16384,Math.max(256,Math.ceil(length/3)));
  for(let i=0;i<=n;i++){
    const q=path(i/n);
    if(!allowed(q))throw Error("Outside flight limits. Check Limits on the drone map.");
    lift=Math.max(lift,terrain(q.x,q.y)+3-q.z);
  }
  return {route,length,lift,at(t){
    // Short acceleration ramps, with uniform camera speed in between.
    const u=clamp(t,0,1), r=.12;
    const s=u<r?u*u/(2*r):u>1-r?1-r-(1-u)**2/(2*r):u-r/2;
    const q=path(s/(1-r));
    q.z+=lift;
    if(circle)q.pitch=Math.atan2(point.z-q.z,radius)/rad;
    q.pitch=clamp(q.pitch,-89,77);
    q.az=(q.az%360+360)%360;
    return q;
  }};
}
