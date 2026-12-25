import test from 'node:test';
import assert from 'node:assert/strict';
import {groundPick,project,makeFlight,spline} from '../web/flight-path.mjs';

const start={x:20,y:80,z:180,pitch:-35,az:291,fov:72};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' vs '+b);
const home=149;
const flat=()=>0, allowed=()=>true;
const point=groundPick(start,home,.12,.05,flat);
const plan={mode:'orbit',point,start,sign:1,radius:500,arc:360};

test('Off-axis tap projects back to the selected screen point and rejects sky',()=>{
  for(const [u,v] of [[.12,.05],[-.31,.18],[.06,.53]]){
    const p=groundPick(start,home,u,v,(x,y)=>.12*x+.07*y);
    const [a,b]=project(start,home,p);
    near(a,u);near(b,v);
  }
  assert.equal(groundPick({...start,pitch:5},home,0,0,flat),null);
});

test('A full orbit closes and centres the subject in both directions',()=>{
  for(const sign of [-1,1]){
    const flight=makeFlight({...plan,sign},home,flat,allowed);
    for(let i=0;i<=100;i++){
      const q=flight.at(i/100);
      const [u,v]=project(q,home,point);
      near(u,0);near(v,0);
      near(Math.hypot(q.x-point.x,q.y-point.y),plan.radius);
      near(q.z,start.z);
    }
    near(flight.at(0).x,flight.at(1).x);
    near(flight.at(0).y,flight.at(1).y);
    assert.equal(Math.sign(flight.at(.1).az-flight.at(0).az),sign);
  }
});

test('Waypoints follow the short turn across north, preserve endpoints and support pans',()=>{
  const path=spline([{...start,az:350},{...start,az:10,fov:49}]);
  near(path(.5).az,360);
  near(path(1).fov,49);
  near(path(0).x,path(1).x);
  assert.equal(makeFlight({mode:'path',views:[start]},home,flat,allowed),null);
});

test('Flight clearance is smooth over a ridge and coverage limits reject unsafe plans',()=>{
  const path={mode:'path',views:[start,{...start,x:800,y:80}]};
  const flight=makeFlight(path,home,x=>x>300&&x<320?260:0,allowed);
  near(flight.at(0).z,263);
  near(flight.at(.5).z,263);
  near(flight.at(1).x,800);
  assert.throws(()=>makeFlight(path,home,flat,p=>p.x<500),/Outside/);
  assert.throws(()=>makeFlight(plan,home,flat,p=>p.y>point.y-300),/Outside/);
});

test('A 37 km flight keeps the requested altitude across rolling terrain regions',()=>{
  const views=[start,{...start,x:-8194,y:-18102},{...start,x:-11634,y:-34593}];
  const route={mode:'path',views};
  const limits=p=>Math.max(Math.abs(p.x),Math.abs(p.y))<=54000;
  const flight=makeFlight(route,home,(_x,y)=>100+50*Math.sin(y/1000),limits);
  assert.ok(flight.length>36000);
  for(let t=0;t<=100;t++)near(flight.at(t/100).z,start.z);
  near(flight.at(1).y,views[2].y);
  const raised=makeFlight(route,home,(_x,y)=>y<-29000?300:10,limits);
  near(raised.at(.5).z,303);
  assert.throws(()=>makeFlight({...route,views:[start,{...start,x:55000}]},home,flat,limits),/flight limits/);
});
