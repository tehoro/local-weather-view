import {localSurface} from './local-surface.mjs?v=3b0a981d28a1';
import {civilDay} from './civil.mjs?v=3b0a981d28a1';
import {zone,localClock} from './global.js?v=3b0a981d28a1';
import {profileTemperature} from './era.mjs?v=3b0a981d28a1';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const startUTC=Date.parse('1940-01-01T07:00Z'), stopUTC=Date.parse('2026-09-01T06:00Z');
export function bounds(tz){
  function edge(start,delta){
    for(let d=0;d<6;d++){
      const key=new Date(start+delta*d*86400000).toISOString().slice(0,10);
      try{const info=civilDay(key,tz);if(info.start>=startUTC&&info.start+info.length*60000<=stopUTC)return key}catch{}
    }
  }
  return [edge(startUTC-86400000,1),edge(stopUTC,-1)];
}
// Hosted trials and local tests use their own authenticated origin.
const service=()=>location.origin==='https://localweatherview.neilgordon.me'
 ? 'https://history-api.neilgordon.me' : '';
async function request(path,params){
 const res=await fetch(service()+'/time-machine/api3/'+path,{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(30000),...params});
 if(!res.ok)throw Error(res.status===400?'That date or location is outside the available archive.':'Could not reach the weather archive. Reopen Time Machine and retry.');
 const doc=await res.json();
 const reasons={
   invalidProof:'Verification failed. Reload to retry, or open a saved example.',
   personal:'This browser has used its four new days. Try a saved example or a cached view, or return after midnight UTC.',
   network:'This network has used its ten new days. Cached views and saved examples are still available. New days reset at midnight UTC.',
   pending:'Another day is loading in this browser. Wait for it to finish, then try again.',
   paused:'New requests are temporarily paused. Cached views and saved examples are available.',
   slow:'Too many requests at once. Please wait a minute before trying again.'
 };
 if(Object.hasOwn(reasons,doc.state))throw Error(reasons[doc.state]);
 if(doc.state==='busy')throw Error('Two days are already loading. Please try again shortly.');
 if(doc.state==='monthly')throw Error('The monthly processing limit has been reached. Try a cached day or a saved example.');
 if(doc.state==='limit')throw Error('The weather archive has reached its daily limit of 30 new days. Try a cached day or a saved example.');
 if(doc.state==='error')throw Error('Some weather fields were unavailable. Retry or choose a different date.');
 return doc;
}
export async function openDay(q,status,prepare){
 const lat=Number(q.get('lat')),lon=Number(q.get('lon')),axis=Number(q.get('axis'));
 if(!q.has('lat')||!q.has('lon')||!(Math.abs(lat)<=85&&Math.abs(lon)<=180&&axis>=0&&axis<=360))throw Error('Choose a point between 85° S and 85° N.');
 const tz=zone(lat,lon),d=civilDay(q.get('day'),tz),count=d.length/d.minutes;
 if(d.start<startUTC||d.start+d.length*60000>stopUTC||d.length<1380||d.length>1500)throw Error('That local day is outside the available ERA5 archive.');
 const first=q.has('step')?Number(q.get('step')):Math.floor(d.noon/d.minutes);
 if(!Number.isInteger(first)||first<0||first>count)throw Error('Choose another local hour.');
 q.set('step',first);q.set('global','1');
 const clock=localClock(tz),instant=d.start+first*d.minutes*60000;
 const label=clock.formatTime(instant)+' '+clock.zoneAt(instant);
 const title=new Intl.DateTimeFormat('en-NZ',{timeZone:tz,dateStyle:'medium'}).format(instant)+' · '+label;
 status('Checking for saved weather…\nERA5 · '+title);
 prepare({lat,lon,bearing:axis,global:true,fine:true,step:first,name:q.get('name')});
 const options={method:'POST',headers:{'Content-Type':'application/json','X-Replay':'3'},body:JSON.stringify({surface:1,lat,lon,axis,first,count,minutes:d.minutes,start:d.start})};
 let {key,ticket}=await request('day',options);
 status('Loading ERA5 weather…\n'+title);
 let challenged=false;

 const frames=[],profiles=[],records=[],size=4096*375;
 let got=0,done=false,cursor=0;
 const data={start:d.start,bounds:bounds(tz),count,profiles,records,loaded:new Set(),pending:true,archive:true,
  temperature:(...a)=>profileTemperature(data,...a),
  hour(i){const b=frames[i];if(!b)throw Error('Missing ERA5 hour');return b},
  at(x){if(data.pending)return records[first];x=Math.max(0,Math.min(count,x));const i=Math.floor(x),f=x-i;return f?records[i].map((v,j)=>v+(records[i+1][j]-v)*f):records[i]},
 };
 localSurface(data).locate({lat,lon});
 const tip=document.createElement('div');
 tip.id='archiveLoad';tip.role='status';
 const text=document.createElement('span');tip.append(text);document.body.append(tip);
 const mark=performance.now();
 const load=async()=>{
   while(!done){
     if(performance.now()-mark>250000)throw Error('Loading this day took too long.');
     await delay(got?1200:900);
     const doc=await request(key+'/'+cursor);
     if(doc.state==='verify'){
       if(challenged)throw Error('Verification expired. Reopen the day to try again.');
       challenged=true;
       status('Waiting for verification…');
       const {verifyDay}=await import('./verify-day.mjs?v=3b0a981d28a1');
       options.headers['X-Turnstile-Response']=await verifyDay();
       status('Requesting ERA5 weather…\n'+title);
       const retry=await request('day',options);
       if(retry.key!==key)throw Error('Weather request changed. Please retry.');
       ticket=retry.ticket;
       continue;
     }
     const received=await Promise.all(doc.parts.map(async ([id,hours])=>{
       const part=id==='legacy'?'legacy':doc.run+'/'+id;
       const url=service()+'/replay/'+key+'/'+part;
       for(let attempt=0;attempt<3;attempt++){
         try {
           const res=await fetch(url,{headers:{Authorization:'Bearer '+ticket},signal:AbortSignal.timeout(35000)});
           if(!res.ok)throw Error('Historical weather download failed.');
           const batch=await res.json();
           if(!Array.isArray(batch)||batch.length!==hours.length||!batch.every(f=>hours.includes(f.hour)))throw Error('Incomplete weather download.');
           return batch;
         } catch(e){
           if(attempt===2)throw e;
           await delay(600*(attempt+1));
         }
       }
     }));
     cursor+=doc.parts.length;
     const list=received.flat();
     list.sort((a,b)=>(b.hour===first)-(a.hour===first));
     for(const frame of list){
       const i=frame.hour;
       if(!Number.isInteger(i)||i<0||i>count||frames[i]||frame.values.length!==10||!frame.values.every(Number.isFinite))throw Error('Incomplete ERA5 readings.');
       const binary=atob(frame.data),bytes=new Uint8Array(binary.length);
       for(let j=0;j<binary.length;j++)bytes[j]=binary.charCodeAt(j);
       const raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
       if(raw.byteLength!==size+19602)throw Error('Incomplete ERA5 volume.');
       profiles[i]=new Int16Array(raw.slice(size));records[i]=frame.values;data.addSurface(i,frame.surface);
       frames[i]=raw.slice(0,size);
       got++;data.loaded.add(i);data.changed?.();
       if(i===first)resolveFirst(data);
     }
     if(!frames[first])status('ERA5 · '+title+' · '+Math.floor((performance.now()-mark)/1000)+' s');
     text.textContent='Loading the ERA-5 weather for the day · '+Math.round(got*100/(count+1))+'%';
     done=got===count+1;
     if(!done&&['ready','cached'].includes(doc.state))throw Error('Incomplete archive day.');
   }
 };
 let resolveFirst,rejectFirst;
 const selected=new Promise((ok,no)=>{resolveFirst=ok;rejectFirst=no});
 data.complete=load().then(()=>true).catch(e=>{
   if(!frames[first]){tip.remove();rejectFirst(e)}
   else{
     text.textContent=e.message;
     const retry=document.createElement('button');retry.textContent='Retry';retry.onclick=()=>location.reload();tip.append(retry);
   }
   return false;
 });
 data.finish=()=>{data.pending=false;tip.remove();frames.length=0};
 return selected;
}
