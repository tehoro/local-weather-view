// Loaded only when the coordinator cannot serve the requested day from cache.
export function verifyDay(){
 return new Promise((resolve,reject)=>{
  const dialog=document.createElement('dialog');
  dialog.id='archiveVerify';
  dialog.setAttribute('aria-labelledby','archiveVerifyTitle');
  dialog.style.cssText='margin:auto;background:#102838;color:white;padding:18px;border:1px solid #6593aa;border-radius:16px;max-width:94vw';
  dialog.innerHTML='<strong id="archiveVerifyTitle">Opening a new weather day</strong><p role="status">Checking this request…</p><div></div><button type="button">Cancel</button>';
  document.body.append(dialog);
  let id,finished=false;
  const timer=setTimeout(()=>finish(null,'Verification timed out. Check your connection and retry.'),110000);
  function finish(token,message='Weather request stopped.'){
    if(finished)return;
    finished=true;clearTimeout(timer);
    try{if(id!==undefined)window.turnstile?.remove(id)}catch{}
    dialog.close();dialog.remove();
    if(token)resolve(token);else reject(Error(message));
  }
  const failed=()=>finish(null,'Verification could not load. Check your connection and retry.');
  dialog.querySelector('button').onclick=()=>finish();
  dialog.oncancel=()=>finish();
  function render(){
   if(finished)return;
   try{
    dialog.querySelector('p').textContent='Complete the check below if asked.';
    id=window.turnstile.render(dialog.querySelector('div'),{
     sitekey:'0x4AAAAAAHDVTm1lwjs57Nzj',action:'new_day',theme:'dark',size:innerWidth<380?'compact':'normal',
     callback:finish,'expired-callback':()=>finish(null,'Verification expired. Please retry.'),
     'error-callback':()=>{failed();return true}
    });
   }catch{failed()}
  }
  // Turnstile needs a visible, laid-out container even for an automatic check.
  dialog.showModal();
  if(window.turnstile)return render();
  const script=document.createElement('script');
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onload=render;script.onerror=failed;document.head.append(script);
 });
}
