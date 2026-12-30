import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nearRain,rainBins} from '../web/precipitation.mjs';
import {regionalChoice} from '../pages/roof-regions.mjs';
import {surveyAt} from '../pages/buildings.js';
import worker from '../worker/euro-roofs.mjs';

test('Hourly liquid fallback for Innsbruck leaves strong rain, snow, dry air aloft and missing values alone',()=>{
 const raw=0.000034986;
 const at=(h,r=2.385,t=13,s=0,m=0)=>nearRain(raw,r,h,t,s,m);
 assert.deepEqual(rainBins(raw,2.385,145),[]);
 assert.ok(rainBins(at(145),2.385,145).some(n=>n>0));
 for(let h=0;h<601;h++)assert.ok(at(h)>=at(h+1));
 for(const v of [at(500),at(20,0),at(10,2,-1),at(20,2,5,2),at(60,2,6,0,.02),at(100,NaN)])assert.equal(v,raw);
 assert.equal(nearRain(.6,9,60,10,0,0),.6);
});
test('Buildings use the regional survey or retain existing districts',()=>{
 for(const [lat,lon,k] of [[52.37,4.89,'nl'],[52.556,4.845,'nl'],[48.137,11.575,'by'],[48.209,16.369,'wi'],[48.305,14.286,'li'],[47.267,11.395,'osm'],[50.735,7.097,'osm'],[47.37,8.54,undefined]]){
  const scene={lat,lon};scene.regionalChoice=regionalChoice(scene);
  assert.equal(surveyAt(scene),k);
 }
 const bonn={lat:50.735,lon:7.097,radius:4};
 assert.equal(regionalChoice(bonn,bonn),undefined);
});
test('Survey service rejects unknown sheets or origins before fetching',async()=>{
 for(const [path,origin='https://localweatherview.neilgordon.me'] of [['by/691_5334'],['wi/0_0'],['li/3_10?q=1'],['lx/3_10','https://example.com']]){
  const r=await worker.fetch(new Request('https://example.com/survey/'+path,{headers:{origin}}),{},{});
  assert.equal(r.status,404);
 }
});

import {nearAerialSurvey,tileURL,credits} from '../web/aerial.js';
import {extra} from '../web/orthoborders.js';
import {existsSync} from 'node:fs';
test('Regional aerial masks have credits and usable tile coordinates',()=>{
 for(const k of Object.keys(extra)){
  assert.ok(credits[k]?.[1].startsWith("https://"));
  const url=tileURL(k,18,135535,89342);
  if(k==='LU')assert.ok(existsSync('pages/'+url));
  else assert.ok(url.startsWith('https://')&&!url.includes('{bbox}'));
 }
 assert.match(tileURL('NL',18,123,456),/3857\/18\/123\/456.jpeg$/);
 assert.match(tileURL('VL',18,123,456),/TILEROW=456&TILECOL=123/);
 for(const [lat,lon] of [[52.37,4.89],[48.14,11.57],[51.054,3.722],[49.611,6.131]])
  assert.ok(nearAerialSurvey({lat,lon,imagery:'Europe'},{east:0,north:0}));
});
test('Belgium and Luxembourg fill building gaps and preserve city districts',()=>{
 for(const [lat,lon] of [[51.054,3.722],[50.464,4.866],[49.611,6.131],[50.85,4.35]]){
  assert.equal(regionalChoice({lat,lon}),'osm');
  assert.equal(regionalChoice({lat,lon},{lat,lon,radius:4}),undefined);
 }
});
