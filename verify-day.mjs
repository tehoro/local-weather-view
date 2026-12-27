// Loaded only when the coordinator cannot serve the requested day from cache.
export function verifyDay(){
 return new Promise((resolve,reject)=>{
  const dialog=document.createElement('dialog');
  dialog.style.cssText='margin:auto;background:#102838;color:white;padding:18px;border:1px solid #6593aa;border-radius:16px;max-width:94vw';
  dialog.innerHTML='<strong>Opening a new weather day</strong><p>Checking this request…</p><div></div><button type="button">Cancel</button>';
  document.body.append(dialog);
  let id,finished=false;
  const timer=setTimeout(()=>finish(),110000);
  function finish(token){
    if(finished)return;
    finished=true;clearTimeout(timer);
    if(id!==undefined)window.turnstile.remove(id);
    dialog.close();dialog.remove();
    if(token)resolve(token);else reject(Error('Weather request stopped. Retry or choose a saved example.'));
  }
  dialog.querySelector('button').onclick=()=>finish();
  dialog.oncancel=()=>finish();
  const show=setTimeout(()=>{if(!finished)dialog.showModal()},800);
  function render(){
   if(finished)return;
   try{id=window.turnstile.render(dialog.querySelector('div'),{
    sitekey:'0x4AAAAAAHDVTm1lwjs57Nzj',action:'new_day',theme:'dark',size:innerWidth<380?'compact':'normal',
    callback:finish,'expired-callback':()=>finish(),'error-callback':()=>{finish();return true}
   })}catch{finish()}
  }
  if(window.turnstile)return render();
  const script=document.createElement('script');
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onload=render;script.onerror=()=>finish();document.head.append(script);
 });
}
