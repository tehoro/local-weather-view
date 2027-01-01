const key='lwv.views.1';
export const snapshot=async()=>({format:'LWV1',views:JSON.parse(localStorage.getItem(key)||'[]')});
function canonical(x){
 if(Array.isArray(x))return x.map(canonical);
 if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
 return x
}
async function hash(obj){
 const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(obj))));
 return Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('')
}
export async function identity(r){
 const p=new URLSearchParams(r.params);
 for(const k of ['name','v','step','minute','preview'])p.delete(k);
 if(p.get('cycle')!=='2026121300')p.delete('cycle');
 p.sort();return hash([p.toString(),r.offset])
}
export function validate(data){
 if(data?.format!=='LWV1'||!Array.isArray(data.views))throw Error('Choose a Local Weather View export.');
 const fail=()=>{throw Error('Invalid saved view. Nothing imported.')};
 for(const r of data.views)if(!r||typeof r.name!=='string'||r.name.length>180)fail();
 for(const r of data.views){
  if(typeof r.params!=='string'||!Number.isFinite(r.offset)||r.image)fail();
  const q=new URLSearchParams(r.params);
  if(!q.has('lat')||!q.has('lon')||!(Math.abs(+q.get('lat'))<=85&&Math.abs(+q.get('lon'))<=180))fail();
  if(q.has('era') && (!q.has('day') || !['archive','wahine','nyc','omaha','smoke','gabrielle','dunedin','fairbanks'].includes(q.get('era'))))fail();
  if(q.has('day') && (q.get('global')!=='1'||!/^\d{4}-\d{2}-\d{2}$/.test(q.get('day'))))fail();
  for(const [key,max] of [['step',52],['minute',59]])if(q.has(key)&&(!q.has('day')||!/^\d+$/.test(q.get(key))||Number(q.get(key))>max))fail();
  for(const k of q.keys())if(!'name lat lon nz global model icon pair preview cycle axis bearing pitch height flyX flyY fov photo haze buildings day era step minute'.split(' ').includes(k))fail()
 }
 return data
}
export async function combine(a,b){
 validate(b);let n=0;
 for(const k of ['views']){
  const existing=new Set(await Promise.all(a[k].map(identity)));
  for(const item of b[k]){
   const h=await identity(item);if(existing.has(h))continue;
   const r={name:item.name,params:item.params,offset:item.offset};
   if(a[k].some(x=>x.name===r.name))r.name=r.name.slice(0,160)+' (variant)';
   a[k].push(r);existing.add(h);n++
  }
 }
 return n
}
export async function merge(data){
 const a=await snapshot(),n=await combine(a,data);
 if(n){localStorage.setItem(key,JSON.stringify(a.views));window.dispatchEvent(new Event('librarydraw'))}
 return n
}

const $=id=>document.getElementById(id);
export function library(d,viewer=false){
 const box=document.createElement('div');box.id='transfer';
 box.innerHTML='<div class="pair"><button id="exportAll">Export views</button><button id="importAll">Import &amp; merge</button></div><input type="file" id="backup" hidden accept=".json,application/json"><small id="result" role="status"></small><p>Exports include locations and view settings. Save the file to iCloud Drive or another folder you trust.</p><div id="sync"></div>';
 if(viewer)box.querySelector("#sync").remove();
 d.append(box);
 const say=s=>$('result').textContent=s;
 $('exportAll').onclick=async()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(await snapshot())],{type:'application/json'}));a.download='Weather views.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 };
 $('importAll').onclick=()=>$('backup').click();
 $('backup').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const n=await merge(JSON.parse(await f.text()));say(n+' added. Duplicates skipped.');if(n)dispatchEvent(new Event('librarychange'))}catch(err){say('Import failed. '+err.message)}
 };
 if(!viewer)import('./sync.mjs?v=75c0c1cf55ab').then(m=>m.init($('sync')))
}
