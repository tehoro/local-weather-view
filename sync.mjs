import config from './cloudkit-config.mjs?v=517d1846d0ce';
import {identity,merge,snapshot} from './library.mjs?v=517d1846d0ce';
const enabled='lwv.sync', index='weather-views-v1';
const missing=e=>['NOT_FOUND','UNKNOWN_ITEM'].includes(e.ckErrorCode||e.serverErrorCode);
async function read(db,key){
 const result=await db.fetchRecords({recordName:key});
 if(result.errors?.length){
  if(result.errors.every(missing))return null;
  throw result.errors[0]
 }
 return result.records[0]||null
}
async function write(db,key,text,old){
 const record={recordName:key,recordType:'WeatherLibrary',fields:{payload:{value:text}}};
 if(old)record.recordChangeTag=old.recordChangeTag;
 const res=await db.saveRecords(record);
 if(res.errors?.length)throw res.errors[0];
 if(!res.records?.length)throw Error('No confirmation')
}
// Immutable parts first. Only expose complete items by conditional index update.
// Remember imports per account so local removals stay local.
export async function reconcile(db,account,active=()=>true){
 const cache='lwv.received.'+account;
 const known=new Set(JSON.parse(localStorage.getItem(cache)||'[]'));
 const old=await read(db,index);
 const list=old?JSON.parse(old.fields.payload.value):[];
 const remote=new Set(list.map(x=>x.key)),local=new Map();
 const snap=await snapshot();
 for(const group of ['views'])for(const v of snap[group])local.set(await identity(v),{group,v});
 const incoming={format:'LWV1',views:[]};
 for(const {key,count,group} of list){
  if(!/^[a-f0-9]{64}$/.test(key)||!['views'].includes(group)||!Number.isInteger(count)||count<1||count>80)throw Error('Invalid library');
  if(local.has(key)||known.has(key))continue;
  let text='';
  for(let i=0;i<count;i++){
   if(!active())return;
   const part=await read(db,'p-'+key+'-'+i);
   text+=part.fields.payload.value
  }
  const item=JSON.parse(text);
  if(await identity(item)!==key)throw Error('Incomplete view');
  incoming[group].push(item)
 }
 if(!active())return;
 await merge(incoming);
 let changed=false;
 for(const [key,{v,group}] of local){
  if(remote.has(key))continue;
  const data=JSON.stringify(v),size=220000,count=Math.ceil(data.length/size);
  if(count>80)throw Error('View too large');
  for(let i=0;i<count;i++){
   if(!active())return;
   const id='p-'+key+'-'+i;
   if(!await read(db,id))await write(db,id,data.slice(i*size,(i+1)*size))
  }
  list.push({key,count,group});changed=true
 }
 if(!active())return;
 if(changed)await write(db,index,JSON.stringify(list),old);
 localStorage.setItem(cache,JSON.stringify(list.map(x=>x.key)))
}
export function init(box){
 box.innerHTML='<button id="connectCloud">Sync with iCloud</button><p>Optional. Merge saved views, including locations, with your private iCloud library. Removing a view affects this device only.</p><div id="apple-sign-in-button"></div><div id="apple-sign-out-button"></div><small role="status"></small>';
 const button=box.firstElementChild,status=box.lastElementChild;
 let db,user,busy=false,again=false;
 const active=()=>localStorage.getItem(enabled)==='1';
 async function run(){
  if(!user||!active())return;
  if(busy){again=true;return}
  busy=true;status.textContent='Syncing saved views…';
  try{
   await reconcile(db,user,()=>active()&&!!user);
   if(active()&&user)status.textContent='Synced at '+new Date().toLocaleTimeString()
  }catch{status.textContent='Could not sync. Local views kept. Will retry.'}
  finally{busy=false;if(again){again=false;setTimeout(run,900)}}
 }
 async function start(){
  if(!config.apiToken){status.textContent='Apple developer setup pending. Export and import are available now.';return}
  button.textContent='Turn off iCloud sync';status.textContent='Connecting to Apple…';
  try{
   await new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.apple-cloudkit.com/ck/2/cloudkit.js';s.onload=ok;s.onerror=no;document.head.append(s)});
   const {apiToken,...container}=config;
   CloudKit.configure({containers:[{...container,apiTokenAuth:{apiToken,persist:true}}]});
   const c=CloudKit.getDefaultContainer();db=c.privateCloudDatabase;
   let auth=await c.setUpAuth();
   if(!auth){status.textContent='Sign in with Apple to sync.';auth=await c.whenUserSignsIn()}
   user=auth.userRecordName;
   if(!user)throw Error('No account');
   if(localStorage.getItem('lwv.cloudUser')!==user&&!confirm('Merge this browser’s saved locations and views with this Apple account?')){off();return}
   localStorage.setItem('lwv.cloudUser',user);
   c.whenUserSignsOut().then(off);run();
  }catch{user=null;status.textContent='Apple connection unavailable. Reopen the page to retry.'}
 }
 function off(){localStorage.removeItem(enabled);user=null;location.reload()}
 button.onclick=()=>{if(active())return off();if(config.apiToken)localStorage.setItem(enabled,'1');start()};
 if(active())start();
 addEventListener('librarychange',run);addEventListener('pageshow',run);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)run()});
 setInterval(()=>{if(!document.hidden)run()},120000)
}
