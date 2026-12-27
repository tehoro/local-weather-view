const enc=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function sign(raw,s) {
  const k=await crypto.subtle.importKey('raw',typeof raw==='string'?enc.encode(raw):raw,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return crypto.subtle.sign('HMAC',k,enc.encode(s));
}
const reply=(doc,status=200)=>Response.json(doc,{status,headers:{'Cache-Control':'private, no-store'}});
async function ticket(secret,key,op){
  const exp=Math.floor(Date.now()/1000)+600;
  return exp+'.'+hex(await sign(secret,op+'/'+key+'/'+exp));
}
function decimal(x){
  if(Number.isInteger(x))return x.toFixed(1);
  if(Math.abs(x)<.0001)return x.toExponential().replace('e-5','e-05');
  return String(x);
}
export async function normal(q){
  const {start,count,minutes,first}=q;
  if(![start,count,minutes,first].every(Number.isSafeInteger)||![30,60].includes(minutes)||
     count*minutes<1380||count*minutes>1500||(minutes===30&&count%2===0)||first<0||first>count||
     start%60000||start< -946746000000||start+count*minutes*60000>1788242400000)throw Error();
  if(![q.lat,q.lon,q.axis].every(Number.isFinite)||Math.abs(q.lat)>85||Math.abs(q.lon)>180||q.axis<0||q.axis>360)throw Error();
  const [lat,lon,axis]=[q.lat,q.lon,q.axis].map(x=>Number(x.toFixed(5)));
  // Same serialization as the original Python replay cache.
  const text=(q.surface===1?'surface1':'v2')+'{"axis": '+decimal(axis)+', "count": '+count+', "lat": '+decimal(lat)+', "lon": '+decimal(lon)+', "minutes": '+minutes+', "start": '+start+'}';
  return [{lat,lon,axis,start,count,minutes},await sha(text),first];
}
export function batches(n,first){
  const h=Array.from({length:n},(_,i)=>i).filter(i=>i!==first);
  const sets=[[first]];
  while(h.length)sets.push(h.splice(0,6));
  return sets;
}
// The only permitted AWS request is synchronous invocation of this function.
async function invoke(aws,event){
  const {id,secret,name}=aws;
  const host='lambda.us-west-2.amazonaws.com',path='/2015-03-31/functions/'+name+'/invocations';
  const date=new Date().toISOString().replace(/[:-]|\.\d{3}/g,''),day=date.slice(0,8),body=JSON.stringify(event);
  const payload=await sha(body);
  const headers={'content-type':'application/json',host,'x-amz-content-sha256':payload,'x-amz-date':date,'x-amz-log-type':'Tail'};
  if(!event)headers['x-amz-invocation-type']='DryRun';
  const list=Object.keys(headers).sort();
  const names=list.join(';');
  const canonical=['POST',path,'',list.map(k=>k+':'+headers[k]+'\n').join(''),names,payload].join('\n');
  const stages=[day,'us-west-2','lambda','aws4_request'],scope=stages.join('/');
  let k='AWS4'+secret;
  for(const stage of stages)k=await sign(k,stage);
  const sig=hex(await sign(k,['AWS4-HMAC-SHA256',date,scope,await sha(canonical)].join('\n')));
  headers.authorization='AWS4-HMAC-SHA256 Credential='+id+'/'+scope+', SignedHeaders='+names+', Signature='+sig;
  const r=await fetch('https://'+host+path,{method:'POST',headers,body,redirect:'manual',signal:AbortSignal.timeout(191000)});
  if(!r.ok){
    const kind=r.headers.get('x-amzn-errortype')?.split(':')[0];
    throw Error('lambda-'+r.status+(/^[a-zA-Z]+$/.test(kind)?'-'+kind:''));
  }
  if(!event)return r.status;
  const result=await r.json();
  if(result.state!=='ready'||result.part!==event.part||String(result.hours)!==String(event.hours))throw Error('extract');
  const log=atob(r.headers.get('x-amz-log-result')||'');
  const bill=Number(/Billed Duration:\s*([0-9]+) ms/.exec(log)?.[1]);
  return bill||0;
}

// One serial admission point. Reserve worst-case time before any invocations.
// If an invocation or the coordinator dies the unused reservation stays charged.
export const limits={browser:10,network:20,perDay:50,monthGBs:180000,perCallGBs:370,active:2};
export function reserve(meter,day,calls){
  const volume=calls*limits.perCallGBs;
  if((meter.days[day]||0)>=limits.perDay)return 'limit';
  if(meter.GBs+volume>limits.monthGBs)return 'monthly';
  meter.GBs+=volume;
  meter.days[day]=(meter.days[day]||0)+1;
  meter.calls+=calls;
  return 'ok';
}
import {SlidingDays} from './cache.mjs';
export class ReplayDays {
  constructor(state,env){
    this.ctx=state;this.env=env;this.jobs=new Map();
    this.db=state.storage.kv;this.cache=new SlidingDays(state,env.REPLAYS);
  }
  alarm(){return this.cache.alarm()}
  month(){return new Date().toISOString().slice(0,7)}
  meter(m){
    // Carry the original private trial's daily count and conservative startup allowance into the new ledger.
    const legacy=m==='2026-12'&&this.env.GATE;
    return this.db.get(m)||{GBs:legacy?12000:0,days:legacy?{'2026-12-25':23}:{},calls:0,cached:0,failures:0,timed:0}
  }
  async fetch(req){
    const command=new URL(req.url).pathname.slice(9);
    if(command==='usage')return reply({coordinator:8,month:this.month(),...this.meter(this.month()),limits,active:this.active()});
    if(command==='preflight'){
      try{return reply({status:await invoke(JSON.parse(this.env.INVOKE),null)})}
      catch(e){return reply({problem:e.name+' '+e.message.slice(0,95).replace(/[a-zA-Z0-9+/=]{12,}/g,'…')})}
    }
    if(command!=='day'){
      const [key,offset]=command.split('/'),j=this.jobs.get(key);
      if(!j)return reply({state:'error'});
      return reply({state:j.state,run:j.run,parts:j.parts.slice(+offset)});
    }
    let info;
    try{info=await normal(await req.json())}catch{return reply({},400)}
    const [p,key,first]=info;
    for(const [id,j] of this.jobs)if((j.until||Infinity)<Date.now())this.jobs.delete(id);
    // Share cache lookup and admitted work only. An unverified visitor
    // cannot consume another reader's reservation or inherit their refusal.
    let job=this.jobs.get(key);
    if(!job){
      if(this.jobs.size>=128)return reply({state:'busy'});
      job={run:crypto.randomUUID().replaceAll('-','').slice(0,16),parts:[],state:'checking'};
      this.jobs.set(key,job);
      job.lookup=this.lookup(job,p,key);
    }else if(job.state==='cached'||job.state==='ready'){
      await this.cache.touch(key,job.run,job.uploaded);
    }
    if(job.state==='checking')await job.lookup;
    // Refuse a cache miss before challenging the visitor during maintenance.
    if(job.state==='verify' && this.env.PAUSE_NEW==='1')return reply({state:'paused'});
    if(job.state==='verify' && req.headers.get('x-day-verified')==='1'){
      const identity=h=>{const v=req.headers.get(h);return /^[a-f0-9]{32}$/.test(v)?v:'legacy'};
      const owner={reader:identity('x-reader'),net:identity('x-network')};
      const day=new Date().toISOString().slice(0,10),m=day.slice(0,7);
      const groups=batches(p.count+1,first),meter=this.meter(m);
      const verdict=this.admit(owner,meter,day,groups.length);
      if(verdict!=='ok')return reply({state:verdict});
      Object.assign(job,owner,{state:'loading',until:Infinity});
      this.db.put(m,meter);
      this.ctx.waitUntil(this.load(job,p,key,groups,m));
    }
    return reply({key,ticket:await ticket(this.env.KEY,key,'read'),state:job.state});
  }
  async lookup(job,p,key){
    try{
      const hit=await this.cache.lookup(key,p.count+1);
      if(!hit){job.state='verify';return}
      job.parts=hit.parts;job.run=hit.run;job.state='cached';
      job.uploaded=hit.renewed??hit.created*1000;
      const m=this.month(),meter=this.meter(m);
      meter.cached++;this.db.put(m,meter);
    }catch{job.state='error'}
    finally{job.until=Date.now()+(job.state==='cached'?300000:4000)}
  }
  // This runs synchronously between the cache check and the global
  // reservation. Pending duplicate requests share the same job.
  admit(job,meter,day,calls){
    if(this.env.PAUSE_NEW==='1')return 'paused';
    const counts=this.db.get('visitors');
    const today=counts?.day===day?counts:{day,readers:{},nets:{}};
    const {reader,net}=job;
    if((today.readers[reader]||0)>=limits.browser)return 'personal';
    if((today.nets[net]||0)>=limits.network)return 'network';
    if([...this.jobs.values()].some(j=>j.state==='loading'&&j.reader===reader))return 'pending';
    if(this.active()>=limits.active)return 'busy';
    const result=reserve(meter,day,calls);
    if(result==='ok'){
      today.readers[reader]=(today.readers[reader]||0)+1;
      today.nets[net]=(today.nets[net]||0)+1;
      this.db.put('visitors',today);
    }
    return result;
  }
  active(){return [...this.jobs.values()].filter(j=>j.state==='loading').length}
  async load(job,p,key,groups,m){
    try{
      const base='day/'+key,aws=JSON.parse(this.env.INVOKE);
      await this.ctx.storage.sync();
      const created=Date.now()/1000,run=job.run;
      const destination={key,run,grant:await ticket(this.env.KEY,key,'write')};
      let failed=false;
      const work=async()=>{
        for(;;){
          const i=groups.findIndex(Boolean);
          if(i<0||failed)return;
          const hours=groups[i];groups[i]=null;
          try{
            const billedMs=await invoke(aws,{...p,part:i,hours,destination});
            if(billedMs>0){
              const current=this.meter(m);
              current.GBs+=Math.ceil(2*billedMs/1000)-limits.perCallGBs;
              current.timed++;
              this.db.put(m,current);
            }
            job.parts.push([String(i),hours]);
          }catch(e){failed=true;job.error=/^(lambda-[0-9A-Za-z-]+|extract)$/.test(e.message)?e.message:e.name+' '+e.message.slice(0,95).replace(/[a-zA-Z0-9+/=]{12,}/g,'…')}
        }
      };
      await Promise.all(Array.from({length:Math.min(4,groups.length)},work));
      if(failed)throw Error(job.error);
      await this.env.REPLAYS.put(base+'/index',JSON.stringify({run,parts:job.parts,created}));
      job.uploaded=created*1000;job.state='ready';
    }catch(e){
      job.state='error';
      if(m){const current=this.meter(m);current.failures++;current.last=job.error||e.name;this.db.put(m,current)}
    }finally{job.until=Date.now()+(['cached','ready'].includes(job.state)?300000:4000)}
  }
}
