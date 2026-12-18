const button=document.createElement('button');
button.type='button';
button.id='updateApp';
button.innerHTML='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4v6h-6M21 10a9 9 0 1 0 0 5"/></svg> Update app';
const row=document.querySelector('#library .studyOpen');
(row||document.querySelector('#library')).append(button);
const note=document.createElement('small');
note.id='updateNote';note.setAttribute('role','status');
button.after(note);
const version=document.querySelector('meta[name="viewer-build"]').content;
const previous='lwv.refreshFrom';
try{
 const from=sessionStorage.getItem(previous);
 sessionStorage.removeItem(previous);
 if(from){
  const message=document.createElement('div');
  message.id='updateNotice';message.setAttribute('role','status');
  message.textContent=from===version?'App refreshed · up to date':'App updated';
  document.body.append(message);setTimeout(()=>message.remove(),4000)
 }
}catch{}
let checking=false;
async function check(manual){
 if(checking)return;
 checking=true;
 if(manual){button.disabled=true;note.textContent='Checking for updates…'}
 try{
  const res=await fetch('./index.html',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error();
  const latest=(await res.text()).match(/<meta name="viewer-build" content="([a-f0-9]+)">/)?.[1];
  if(!latest)throw Error();
  if(!manual){
   if(latest!==version){button.classList.add('available');note.textContent='New version available'}
   return
  }
  if(!document.querySelector('#selection').hidden){
   note.textContent='Finish choosing the location before refreshing.';return
  }
  try{sessionStorage.setItem(previous,version)}catch{}
  location.reload()
 }catch{if(manual)note.textContent='Could not reach the app. Check your connection and try again.'}
 finally{checking=false;button.disabled=false}
}
button.onclick=()=>check(true);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check(false)});
window.addEventListener('pageshow',e=>{if(e.persisted)check(false)});
