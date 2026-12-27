// Local Pages + real terrain. Emulate a cached archive response with the bundled Wahine data.
import {chromium} from 'playwright-core';
import {readFileSync,existsSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('dist/site'),origin='https://viewer.test/';
const d=JSON.parse(readFileSync(root+'/era-trial/wahine.json'));
const buf=gunzipSync(readFileSync(root+'/era-trial/wahine.bin')),size=4096*375;
const frames=d.records.map((values,hour)=>({values,hour,surface:d.surfaces[hour],
 data:gzipSync(Buffer.concat([buf.subarray(hour*size,(hour+1)*size),Buffer.from(new Int16Array(d.profiles[hour]).buffer)])).toString('base64')}));
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']});
try{
 const page=await browser.newPage({viewport:{width:1180,height:810},hasTouch:true});
 page.on('pageerror',e=>console.error(e.message.slice(0,200)));
 page.on('console',m=>{if(/GPUValidationError|invalid bind group|Error:/.test(m.text()))console.warn(m.text().slice(0,180))});
 await page.route('https://lwv-counts.neilgordon.workers.dev/**',r=>r.fulfill({status:204}));
 await page.route(origin+'**',r=>{
   const path=new URL(r.request().url()).pathname;
   if(path.endsWith('/api3/day'))return r.fulfill({json:{key:'test',ticket:'fixture'}});
   if(path.endsWith('/test/0'))return r.fulfill({json:{state:'cached',run:'fixture',parts:[['0',frames.map(x=>x.hour)]]}});
   if(path==='/replay/test/fixture/0')return r.fulfill({json:frames});
   const file=resolve(root,path.slice(1));
   return file.startsWith(root+sep)&&existsSync(file)?r.fulfill({path:file}):r.fulfill({status:404});
 });
 // Reproduce a cache miss without contacting the real challenge service.
 let verified=false;
 await page.route(origin+'time-machine/api3/day',r=>{
   verified=r.request().headers()['x-turnstile-response']==='fixture';
   return r.fulfill({json:{key:'test',ticket:'fixture'}});
 });
 await page.route(origin+'time-machine/api3/test/0',r=>verified?r.fallback():r.fulfill({json:{state:'verify'}}));
 await page.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'text/javascript',
   body:`window.turnstile={render(e,o){
     const b=document.createElement('button');
     b.textContent=e.offsetWidth?'Complete test check':'Invisible';
     b.onclick=()=>o.callback('fixture');e.append(b);return 1;
   },remove(){}}`}));
 const ny=origin+'view.html?global=1&era=archive&day=2001-09-11&lat=40.705&lon=-74.013&axis=25';
 await page.goto(ny);
 const check=page.getByRole('button',{name:'Complete test check'});
 await check.waitFor({state:'visible',timeout:12000});
 await page.locator('#archiveVerify > button').click();
 const retry=page.locator('#msg a').first();
 await retry.waitFor();assert.equal(await retry.getAttribute('href'),ny);
 await retry.click();
 await check.click();
 await page.waitForFunction(()=>!document.querySelector('#archiveVerify')&&document.body.classList.contains('rendered'),null,{timeout:60000});
 assert(verified);
 await page.unroute(origin+"time-machine/api3/day");
 await page.unroute(origin+"time-machine/api3/test/0");
 console.log('PASS visible New York verification, cancel, retry and successful handoff');
 for(const [era,stamp] of [['wahine','9:00'],['wahine','10:54'],['archive','10:54']]){
  const q=era==='wahine'?'era=wahine'+(stamp==='9:00'?'':'&step=10&minute=54'):'global=1&era=archive&day=1968-04-10&lat=-41.296&lon=174.836&axis=199&step=10&minute=54';
  await page.goto(origin+'view.html?'+q);
  for(let i=0;i<2;i++){
   await page.waitForFunction(()=>document.body.classList.contains('rendered')&&document.querySelector('.saved form') && !window.localPack?.era?.pending,null,{timeout:45000})
    .catch(async e=>{console.log((await page.locator('#msg').textContent()).slice(0,240));throw e});
   assert.equal(await page.locator('#saveStudy').count(),0);
   await page.waitForFunction(t=>document.querySelector('#clock').textContent.includes(t),stamp,{timeout:8000});
   const record=await page.evaluate(()=>{
     document.querySelector('.saved form').requestSubmit();
     return JSON.parse(localStorage.getItem('lwv.views.1'))[0];
   });
   const saved=new URLSearchParams(record.params);
   console.log(era,i,saved.toString());
   assert.equal(saved.get('day'),'1968-04-10');assert.equal(saved.get('era'),era);
   assert.equal(Number(saved.get('step')),Number(stamp.split(':')[0]));assert.equal(Number(saved.get('minute')),Number(stamp.split(':')[1]));
   if(i===0)await Promise.all([page.waitForEvent('load'),page.evaluate(()=>document.querySelector('.saved .entries button').click())]);
  }
 }
}finally{await browser.close()}
